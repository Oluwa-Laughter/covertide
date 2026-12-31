// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {CoverPlans} from "./CoverPlans.sol";

interface IPriceFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @dev The part of an ERC-7984 wrapper that turns public dollars into confidential ones.
interface IWrapper {
    function underlying() external view returns (address);
    function wrap(address to, uint256 amount) external;
}

/// @title CoverLoans
/// @notice Lock BNB, borrow a hidden amount of confidential dollars, repay, and get the BNB back. A loan can go
///         straight into a family pot. Unaudited hackathon prototype: use test tokens only.
/// @dev Public: the borrower, the BNB, the most it allowed, the deadline, repayments happening, and whether a loan is
///      cleared. Encrypted: the loan, the debt and each repayment. If a loan is not repaid in time its remaining debt is
///      revealed, so that the borrower gets back everything above it.
///
///      Nobody can learn a loan's size from the pool. The pool's size is public, and each open loan sets aside its public
///      limit, not its hidden amount. So a loan inside its limit can never fail because the pool is short, and there is
///      nothing to probe. The lender only learns the total fees, and so the total lent, by calling `withdrawAll` once
///      every loan is closed.
///
///      The lender has no power over BNB behind a loan that is not overdue. Getting BNB back needs Zama's decryption
///      service. If that stopped for good, the BNB of open loans would stay here.
contract CoverLoans is ZamaMultiChainConfig, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Overdue, // the deadline passed and the debt is being revealed. Repaying is no longer possible.
        Settled
    }

    struct Loan {
        address borrower;
        uint64 dueAt;
        Status status;
        uint64 limit; // the most the BNB allowed. Set aside from the pool while the loan is open.
        uint256 collateral;
        uint256 price; // BNB price when the loan was called overdue
        euint64 debt; // borrower only, until the loan is overdue
        ebool cleared; // "is the debt zero?" for the current debt. Public once asked for.
    }

    uint256 public constant LTV_BPS = 4_000; // borrow up to 40% of the BNB's value
    uint64 public constant FEE_BPS = 200; // 2% flat
    uint256 public constant PENALTY_BPS = 500; // 5% on a debt that is taken from the BNB
    uint64 private constant BPS = 10_000;

    IERC7984 public immutable token; // 6 decimals
    CoverPlans public immutable plans;
    IPriceFeed public immutable feed; // BNB/USD, 8 decimals
    address public immutable lender;
    uint64 public immutable term;
    uint64 public immutable maxPriceAge;

    uint256 public loanCount;
    /// @notice Dollars supplied to the pool, less withdrawals and debts paid in BNB. Fees are not counted.
    uint256 public supplied;
    /// @notice The part of `supplied` set aside for open loans.
    uint256 public reserved;
    mapping(uint256 loanId => Loan) private _loans;
    mapping(address borrower => uint256[]) private _loansOf;
    /// @notice BNB that could not be delivered. Its owner collects it with `claim`.
    mapping(address owner => uint256 amount) public claimable;

    /// @param planId The pot that was filled, or 0 if the money went to the borrower's wallet.
    event Borrowed(
        uint256 indexed loanId,
        address indexed borrower,
        uint256 indexed planId,
        uint256 collateral,
        uint64 limit,
        uint64 dueAt
    );
    event Repaid(uint256 indexed loanId, euint64 amount);
    event ReleaseAsked(uint256 indexed loanId, ebool cleared);
    event Released(uint256 indexed loanId, uint256 collateral);
    event OverdueAsked(uint256 indexed loanId, euint64 debt);
    event Supplied(uint256 amount);
    event Withdrawn(uint256 amount);
    event OverdueSettled(uint256 indexed loanId, uint64 debt, uint256 toLender, uint256 toBorrower);

    error InvalidConfig();
    error NotBorrower();
    error NotLender();
    error NotSponsor();
    error WrongStatus();
    error NothingToBorrow();
    error PoolTooSmall(uint256 available);
    error LoansOpen();
    error NotAsked();
    error NotDue(uint64 dueAt);
    error BadPrice();
    error NothingToClaim();

    constructor(CoverPlans plans_, IPriceFeed feed_, address lender_, uint64 term_, uint64 maxPriceAge_) {
        if (lender_ == address(0) || term_ == 0 || maxPriceAge_ == 0 || feed_.decimals() != 8) revert InvalidConfig();
        plans = plans_;
        token = plans_.token();
        feed = feed_;
        lender = lender_;
        term = term_;
        maxPriceAge = maxPriceAge_;
        if (IERC20Metadata(IWrapper(address(token)).underlying()).decimals() != 6) revert InvalidConfig();
    }

    // --------------------------------------------------------------- borrower

    /// @notice Lock the BNB sent and borrow. `planId` is a pot you sponsor, or 0 for your own wallet.
    /// @dev Reverts if the pool cannot cover the limit, which is public. Asking for more than the limit lends zero, and
    ///      the BNB can then be taken back at once with `askRelease`. The debt is built from what really moved.
    function borrow(uint256 planId, externalEuint64 encAmount, bytes calldata proof)
        external
        payable
        nonReentrant
        returns (uint256 loanId)
    {
        uint64 limit = limitFor(msg.value);
        if (limit == 0) revert NothingToBorrow();
        if (limit > available()) revert PoolTooSmall(available());
        reserved += limit;
        if (planId != 0) {
            (address sponsor,,,,,) = plans.planInfo(planId);
            if (sponsor != msg.sender) revert NotSponsor();
        }

        loanId = ++loanCount;
        Loan storage l = _loans[loanId];
        l.borrower = msg.sender;
        l.dueAt = uint64(block.timestamp) + term;
        l.status = Status.Open;
        l.limit = limit;
        l.collateral = msg.value;
        _loansOf[msg.sender].push(loanId);

        euint64 asked = FHE.fromExternal(encAmount, proof);
        euint64 amount = FHE.select(FHE.le(asked, limit), asked, FHE.asEuint64(0));
        euint64 moved = _lend(planId, amount);
        l.debt = FHE.add(moved, FHE.mulDiv(moved, FEE_BPS, BPS));
        FHE.allowThis(l.debt);
        FHE.allow(l.debt, msg.sender);
        emit Borrowed(loanId, msg.sender, planId, msg.value, limit, l.dueAt);
    }

    /// @notice Repay some or all of a loan. The borrower must first call `token.setOperator(address(this), until)`.
    /// @dev Never takes more than the debt. Also asks whether the debt is now zero, which saves a transaction and makes
    ///      only that yes or no public.
    function repay(uint256 loanId, externalEuint64 encAmount, bytes calldata proof) external nonReentrant {
        Loan storage l = _loans[loanId];
        if (msg.sender != l.borrower) revert NotBorrower();
        if (l.status != Status.Open) revert WrongStatus();

        euint64 amount = FHE.min(FHE.fromExternal(encAmount, proof), l.debt);
        FHE.allowTransient(amount, address(token));
        euint64 moved = token.confidentialTransferFrom(msg.sender, address(this), amount);
        l.debt = FHE.sub(l.debt, moved);
        FHE.allowThis(l.debt);
        FHE.allow(l.debt, msg.sender);
        emit Repaid(loanId, moved);
        _askRelease(loanId, l);
    }

    /// @notice Ask whether the debt is zero without repaying, for a loan that lent nothing.
    function askRelease(uint256 loanId) external {
        Loan storage l = _loans[loanId];
        if (msg.sender != l.borrower) revert NotBorrower();
        if (l.status != Status.Open) revert WrongStatus();
        _askRelease(loanId, l);
    }

    // ----------------------------------------------------------------- anyone

    /// @notice Return the BNB of a cleared loan to its borrower.
    /// @param proof The public decryption proof for the answer `true` to the loan's latest question.
    function release(uint256 loanId, bytes calldata proof) external nonReentrant {
        Loan storage l = _loans[loanId];
        if (l.status != Status.Open) revert WrongStatus();
        if (!FHE.isInitialized(l.cleared)) revert NotAsked();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(l.cleared);
        FHE.checkSignatures(handles, abi.encode(true), proof);

        l.status = Status.Settled;
        reserved -= l.limit;
        emit Released(loanId, l.collateral);
        _send(l.borrower, l.collateral);
    }

    /// @notice After the deadline, stop repayments, fix the BNB price and reveal what is still owed.
    /// @dev Needs a working price, so nobody can stop repayments while a loan could not be settled.
    function askOverdue(uint256 loanId) external {
        Loan storage l = _loans[loanId];
        if (l.status != Status.Open) revert WrongStatus();
        if (block.timestamp < l.dueAt) revert NotDue(l.dueAt);
        l.status = Status.Overdue;
        l.price = _price();
        FHE.makePubliclyDecryptable(l.debt);
        emit OverdueAsked(loanId, l.debt);
    }

    /// @notice Settle an overdue loan. The lender gets the debt plus 5% in BNB at the price fixed by
    ///         `askOverdue`, and the borrower gets the rest. If the debt was in fact zero, the borrower gets everything.
    function settleOverdue(uint256 loanId, uint64 debt, bytes calldata proof) external nonReentrant {
        Loan storage l = _loans[loanId];
        if (l.status != Status.Overdue) revert WrongStatus();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint64.unwrap(l.debt);
        FHE.checkSignatures(handles, abi.encode(debt), proof);

        l.status = Status.Settled;
        reserved -= l.limit;
        supplied -= debt < supplied ? debt : supplied; // these dollars never come back to the pool
        uint256 toLender;
        if (debt != 0) {
            // dollars with 6 decimals to wei: debt / 1e6 * 1e18 / (price / 1e8), rounded up
            uint256 owed = uint256(debt) * (BPS + PENALTY_BPS);
            toLender = (owed * 1e20 - 1) / (l.price * BPS) + 1;
            if (toLender > l.collateral) toLender = l.collateral;
        }
        uint256 toBorrower = l.collateral - toLender;
        emit OverdueSettled(loanId, debt, toLender, toBorrower);
        _send(lender, toLender);
        _send(l.borrower, toBorrower);
    }

    /// @notice Collect BNB that could not be delivered to you.
    function claim(address payable to) external nonReentrant {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        (bool ok,) = to.call{value: amount}("");
        require(ok);
    }

    // ----------------------------------------------------------------- lender

    /// @notice Add public dollars to the pool and make them confidential. First approve this contract on the token's
    ///         underlying ERC-20.
    /// @dev Confidential tokens sent straight here are not counted, and only come out with `withdrawAll`.
    function supply(uint256 amount) external nonReentrant {
        if (msg.sender != lender) revert NotLender();
        supplied += amount;
        IERC20 dollars = IERC20(IWrapper(address(token)).underlying());
        dollars.safeTransferFrom(msg.sender, address(this), amount);
        dollars.forceApprove(address(token), amount);
        IWrapper(address(token)).wrap(address(this), amount);
        emit Supplied(amount);
    }

    /// @notice Take out dollars that are not set aside for a loan. The amount is public.
    function withdraw(uint64 amount) external nonReentrant {
        if (msg.sender != lender) revert NotLender();
        if (amount > available()) revert PoolTooSmall(available());
        supplied -= amount;
        euint64 sent = FHE.asEuint64(amount);
        FHE.allowTransient(sent, address(token));
        token.confidentialTransfer(lender, sent);
        emit Withdrawn(amount);
    }

    /// @notice Take out everything, fees included, once no loan is open.
    function withdrawAll() external nonReentrant {
        if (msg.sender != lender) revert NotLender();
        if (reserved != 0) revert LoansOpen();
        emit Withdrawn(supplied);
        supplied = 0;
        euint64 everything = token.confidentialBalanceOf(address(this));
        FHE.allowTransient(everything, address(token));
        token.confidentialTransfer(lender, everything);
    }

    // ------------------------------------------------------------------ views

    /// @notice Dollars that new loans can still use.
    function available() public view returns (uint256) {
        return supplied > reserved ? supplied - reserved : 0;
    }

    function loansOf(address borrower) external view returns (uint256[] memory) {
        return _loansOf[borrower];
    }

    /// @notice The most `collateral` wei can borrow now, with 6 decimals.
    function limitFor(uint256 collateral) public view returns (uint64) {
        uint256 limit = collateral * _price() * LTV_BPS / BPS / 1e20;
        return limit > type(uint64).max ? type(uint64).max : uint64(limit);
    }

    function loanInfo(uint256 loanId)
        external
        view
        returns (address borrower, uint64 dueAt, Status status, uint256 collateral, euint64 debt, ebool cleared)
    {
        Loan storage l = _loans[loanId];
        return (l.borrower, l.dueAt, l.status, l.collateral, l.debt, l.cleared);
    }

    // --------------------------------------------------------------- internal

    function _lend(uint256 planId, euint64 amount) private returns (euint64) {
        if (planId == 0) {
            FHE.allowTransient(amount, address(token));
            return token.confidentialTransfer(msg.sender, amount);
        }
        // The pot pulls the loan from this contract, in this transaction only.
        FHE.allowTransient(amount, address(plans));
        token.setOperator(address(plans), uint48(block.timestamp));
        return plans.fund(planId, FHE.toExternal(amount), "");
    }

    function _askRelease(uint256 loanId, Loan storage l) private {
        l.cleared = FHE.eq(l.debt, 0);
        FHE.allowThis(l.cleared);
        FHE.makePubliclyDecryptable(l.cleared);
        emit ReleaseAsked(loanId, l.cleared);
    }

    function _price() private view returns (uint256) {
        (, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        if (answer <= 0 || updatedAt > block.timestamp || block.timestamp - updatedAt > maxPriceAge) revert BadPrice();
        return uint256(answer);
    }

    /// @dev A receiver that refuses BNB must not block a settlement, so the amount waits for them instead.
    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok,) = to.call{value: amount, gas: 50_000}("");
        if (!ok) claimable[to] += amount;
    }
}
