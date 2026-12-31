// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title CoverPlans
/// @notice A sponsor funds a pot. When the recipient's in-app pocket falls below a private floor, a scheduled
///         check refills it. Every check runs the same encrypted operations, so the chain does not show whether
///         a refill happened. Unaudited hackathon prototype: use test tokens only.
/// @dev Public: who sponsors whom, when checks, payments and deposits happen, and payment recipients. A check with no
///      payment, deposit or floor change since the last one is known to have moved nothing.
///      Encrypted: pot, pocket, floor, cap, refill amounts and payment amounts.
///      What each side can still work out: the sponsor learns totals from statements and from the pot returned by `close`.
///      Early on, before the recipient has spent anything, that total is the floor. A recipient left below their floor
///      knows that the cap or the pot ran out, and so its size.
///      Never send tokens straight to this contract. Only `fund` credits a pot, and anything else is lost.
contract CoverPlans is ZamaMultiChainConfig, ReentrancyGuard {
    enum Status {
        None,
        Invited,
        Active,
        Closed,
        Cancelled
    }

    struct Plan {
        address sponsor;
        address recipient;
        Status status;
        uint64 nextCheck;
        uint64 periodEnd;
        uint64 statementEnd; // when the period in `statement` was due to end
        euint64 pot; // sponsor money not yet refilled. Nobody can decrypt it.
        euint64 pocket; // recipient's spendable money. Recipient only.
        euint64 floor; // recipient only
        euint64 cap; // most that can be refilled this period. Sponsor only.
        euint64 nextCap; // replaces `cap` when the next period starts. Sponsor only.
        euint64 room; // cap left this period. Nobody can decrypt it once a check has run.
        euint64 statement; // total refilled in the last finished period. Sponsor only.
    }

    IERC7984 public immutable token;
    uint64 public immutable checkInterval;
    uint64 public immutable period;

    uint256 public planCount;
    mapping(uint256 planId => Plan) private _plans;
    mapping(address sponsor => uint256[]) private _sponsored;
    mapping(address recipient => uint256[]) private _received;

    event PlanCreated(uint256 indexed planId, address indexed sponsor, address indexed recipient);
    event PlanAccepted(uint256 indexed planId);
    event Funded(uint256 indexed planId, address indexed from);
    event FloorChanged(uint256 indexed planId);
    event CapChanged(uint256 indexed planId);
    event Checked(uint256 indexed planId);
    event PeriodClosed(uint256 indexed planId);
    event Paid(uint256 indexed planId, address indexed to, euint64 amount);
    event PlanClosed(uint256 indexed planId);

    error InvalidConfig();
    error InvalidAddress();
    error NotSponsor();
    error NotRecipient();
    error NotParticipant();
    error WrongStatus();
    error TooEarly(uint64 nextCheck);

    constructor(IERC7984 token_, uint64 checkInterval_, uint64 period_) {
        if (address(token_) == address(0) || checkInterval_ == 0 || period_ < checkInterval_) revert InvalidConfig();
        token = token_;
        checkInterval = checkInterval_;
        period = period_;
    }

    // ---------------------------------------------------------------- sponsor

    /// @notice Invite `recipient`. `encCap` is the most that can be refilled per period.
    function createPlan(address recipient, externalEuint64 encCap, bytes calldata proof)
        external
        returns (uint256 planId)
    {
        planId = _create(recipient, encCap, proof);
    }

    /// @notice Invite `recipient` and add the first money. Both amounts share one proof, so the sponsor encrypts once.
    ///         The sponsor must first call `token.setOperator(address(this), until)`.
    function createAndFund(address recipient, externalEuint64 encCap, externalEuint64 encAmount, bytes calldata proof)
        external
        nonReentrant
        returns (uint256 planId)
    {
        planId = _create(recipient, encCap, proof);
        _fund(planId, encAmount, proof);
    }

    /// @notice Add your own money to a pot. Anyone may, but only the sponsor ever gets the pot back.
    ///         The caller must first call `token.setOperator(address(this), until)`.
    /// @dev A contract that already holds an encrypted amount passes `FHE.toExternal(amount)` with an empty proof.
    /// @return moved What was really added. ERC-7984 moves zero when the caller is short.
    function fund(uint256 planId, externalEuint64 encAmount, bytes calldata proof)
        external
        nonReentrant
        returns (euint64 moved)
    {
        Status status = _plans[planId].status;
        if (status != Status.Invited && status != Status.Active) revert WrongStatus();
        moved = _fund(planId, encAmount, proof);
        FHE.allowTransient(moved, msg.sender);
    }

    /// @notice Change the cap from the next period onwards, or from the start if the plan is not accepted yet.
    function setNextCap(uint256 planId, externalEuint64 encCap, bytes calldata proof) external {
        Plan storage p = _plans[planId];
        if (msg.sender != p.sponsor) revert NotSponsor();
        if (p.status != Status.Invited && p.status != Status.Active) revert WrongStatus();
        p.nextCap = FHE.fromExternal(encCap, proof);
        FHE.allowThis(p.nextCap);
        FHE.allow(p.nextCap, msg.sender);
        emit CapChanged(planId);
    }

    // -------------------------------------------------------------- recipient

    /// @notice Accept an invitation and set the private floor.
    function accept(uint256 planId, externalEuint64 encFloor, bytes calldata proof) external {
        Plan storage p = _plans[planId];
        if (msg.sender != p.recipient) revert NotRecipient();
        if (p.status != Status.Invited) revert WrongStatus();
        p.status = Status.Active;
        p.cap = p.nextCap; // the sponsor may have changed it while waiting
        p.room = p.nextCap;
        p.nextCheck = uint64(block.timestamp);
        p.periodEnd = uint64(block.timestamp) + period;
        p.pocket = _zero();
        FHE.allow(p.pocket, msg.sender);
        _setFloor(p, encFloor, proof);
        emit PlanAccepted(planId);
    }

    function setFloor(uint256 planId, externalEuint64 encFloor, bytes calldata proof) external {
        Plan storage p = _plans[planId];
        if (msg.sender != p.recipient) revert NotRecipient();
        if (p.status != Status.Active) revert WrongStatus();
        _setFloor(p, encFloor, proof);
        emit FloorChanged(planId);
    }

    /// @notice Spend from the pocket. Still works after the plan is closed.
    /// @dev Asking for more than the pocket holds pays zero instead of reverting, because a revert would leak
    ///      information about the balance. The recipient can decrypt the amount in `Paid` to see what was sent.
    function pay(uint256 planId, address to, externalEuint64 encAmount, bytes calldata proof) external nonReentrant {
        Plan storage p = _plans[planId];
        if (msg.sender != p.recipient) revert NotRecipient();
        if (p.status != Status.Active && p.status != Status.Closed) revert WrongStatus();
        if (to == address(0) || to == address(this)) revert InvalidAddress();

        euint64 asked = FHE.fromExternal(encAmount, proof);
        euint64 amount = FHE.select(FHE.le(asked, p.pocket), asked, FHE.asEuint64(0));
        p.pocket = FHE.sub(p.pocket, amount);
        FHE.allowThis(p.pocket);
        FHE.allow(p.pocket, msg.sender);

        FHE.allowThis(amount); // reading a value takes permission for both the reader and this contract
        FHE.allow(amount, msg.sender);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(to, amount);
        emit Paid(planId, to, amount);
    }

    // ----------------------------------------------------------------- anyone

    /// @notice Run the scheduled check. Anyone may call it, at most once per interval.
    /// @dev refill = min(max(floor - pocket, 0), room, pot). No branch depends on an encrypted value.
    ///      Handles are derived from the operation and its inputs. Keep `room` a subtraction: a running total
    ///      (`0 + refill`) would get the same handle as the first `pocket` (`0 + refill`) and share its permissions.
    function check(uint256 planId) external {
        Plan storage p = _plans[planId];
        if (p.status != Status.Active) revert WrongStatus();
        if (block.timestamp < p.nextCheck) revert TooEarly(p.nextCheck);
        _check(planId, p);
    }

    /// @notice Check several plans in one transaction. Plans that are not active or not due are skipped, so one
    ///         closed plan cannot block the others.
    /// @dev The protocol caps encrypted work per transaction. See `test_batchOfTenFitsInOneTransaction`.
    function checkMany(uint256[] calldata planIds) external returns (uint256 checked) {
        for (uint256 i; i < planIds.length; ++i) {
            Plan storage p = _plans[planIds[i]];
            if (p.status != Status.Active || block.timestamp < p.nextCheck) continue;
            _check(planIds[i], p);
            ++checked;
        }
    }

    /// @notice Either side can end the plan. The pot returns to the sponsor; the pocket stays spendable.
    /// @dev The returned amount tells the sponsor how much has been refilled since the last statement.
    function close(uint256 planId) external nonReentrant {
        Plan storage p = _plans[planId];
        if (msg.sender != p.sponsor && msg.sender != p.recipient) revert NotParticipant();
        if (p.status != Status.Invited && p.status != Status.Active) revert WrongStatus();
        // Without an accepted invitation there is no pocket, so there is nothing to keep spending.
        p.status = p.status == Status.Active ? Status.Closed : Status.Cancelled;

        euint64 rest = p.pot;
        p.pot = _zero();
        FHE.allowTransient(rest, address(token));
        token.confidentialTransfer(p.sponsor, rest);
        emit PlanClosed(planId);
    }

    // ------------------------------------------------------------------ views

    function planInfo(uint256 planId)
        external
        view
        returns (
            address sponsor,
            address recipient,
            Status status,
            uint64 nextCheck,
            uint64 periodEnd,
            uint64 statementEnd
        )
    {
        Plan storage p = _plans[planId];
        return (p.sponsor, p.recipient, p.status, p.nextCheck, p.periodEnd, p.statementEnd);
    }

    /// @notice Every plan someone is part of, oldest first. Anyone can invite anyone, so `received` can hold strangers.
    function plansOf(address who) external view returns (uint256[] memory sponsored, uint256[] memory received) {
        return (_sponsored[who], _received[who]);
    }

    /// @notice Encrypted handles. Reading a handle is public; decrypting it needs permission.
    function handles(uint256 planId)
        external
        view
        returns (
            euint64 pot,
            euint64 pocket,
            euint64 floor,
            euint64 cap,
            euint64 nextCap,
            euint64 room,
            euint64 statement
        )
    {
        Plan storage p = _plans[planId];
        return (p.pot, p.pocket, p.floor, p.cap, p.nextCap, p.room, p.statement);
    }

    // --------------------------------------------------------------- internal

    function _create(address recipient, externalEuint64 encCap, bytes calldata proof) private returns (uint256 planId) {
        if (recipient == address(0) || recipient == msg.sender) revert InvalidAddress();
        planId = ++planCount;
        Plan storage p = _plans[planId];
        p.sponsor = msg.sender;
        p.recipient = recipient;
        p.status = Status.Invited;

        euint64 cap = FHE.fromExternal(encCap, proof);
        FHE.allowThis(cap);
        FHE.allow(cap, msg.sender);
        p.cap = cap;
        p.nextCap = cap;
        p.room = cap;
        p.pot = _zero();
        _sponsored[msg.sender].push(planId);
        _received[recipient].push(planId);
        emit PlanCreated(planId, msg.sender, recipient);
    }

    /// @dev Only ever pulls from `msg.sender`, and credits the amount that really moved.
    function _fund(uint256 planId, externalEuint64 encAmount, bytes calldata proof) private returns (euint64 moved) {
        euint64 amount = FHE.fromExternal(encAmount, proof);
        FHE.allowTransient(amount, address(token));
        moved = token.confidentialTransferFrom(msg.sender, address(this), amount);
        Plan storage p = _plans[planId];
        p.pot = FHE.add(p.pot, moved);
        FHE.allowThis(p.pot);
        emit Funded(planId, msg.sender);
    }

    function _check(uint256 planId, Plan storage p) private {
        // Stay on the fixed schedule. Missed checks are skipped, not repeated.
        p.nextCheck += (uint64(block.timestamp) - p.nextCheck) / checkInterval * checkInterval + checkInterval;
        if (block.timestamp >= p.periodEnd) _closePeriod(planId, p);

        euint64 refill = FHE.sub(p.floor, FHE.min(p.floor, p.pocket));
        refill = FHE.min(refill, p.room);
        refill = FHE.min(refill, p.pot);

        p.pot = FHE.sub(p.pot, refill);
        p.room = FHE.sub(p.room, refill);
        p.pocket = FHE.add(p.pocket, refill);
        FHE.allowThis(p.pot);
        FHE.allowThis(p.room);
        FHE.allowThis(p.pocket);
        FHE.allow(p.pocket, p.recipient);
        emit Checked(planId);
    }

    function _closePeriod(uint256 planId, Plan storage p) private {
        p.statement = FHE.sub(p.cap, p.room);
        FHE.allowThis(p.statement);
        FHE.allow(p.statement, p.sponsor);
        p.statementEnd = p.periodEnd;
        p.cap = p.nextCap;
        p.room = p.nextCap;
        p.periodEnd += (uint64(block.timestamp) - p.periodEnd) / period * period + period;
        emit PeriodClosed(planId);
    }

    function _setFloor(Plan storage p, externalEuint64 encFloor, bytes calldata proof) private {
        p.floor = FHE.fromExternal(encFloor, proof);
        FHE.allowThis(p.floor);
        FHE.allow(p.floor, msg.sender);
    }

    function _zero() private returns (euint64 z) {
        z = FHE.asEuint64(0);
        FHE.allowThis(z);
    }
}
