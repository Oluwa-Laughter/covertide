// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {console} from "forge-std/console.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {CoverLoans, IPriceFeed} from "../src/CoverLoans.sol";
import {CoverPlans} from "../src/CoverPlans.sol";
import {TestPriceFeed} from "./mocks/TestPriceFeed.sol";
import {TestUSD, TestWrappedUSD} from "./mocks/TestWrappedUSD.sol";

contract LoanPermissions is ZamaMultiChainConfig {
    function can(euint64 h, address who) external view returns (bool) {
        return FHE.isAllowed(h, who);
    }

    function isPublic(euint64 h) external view returns (bool) {
        return FHE.isPubliclyDecryptable(h);
    }

    function isPublicBool(ebool h) external view returns (bool) {
        return FHE.isPubliclyDecryptable(h);
    }
}

/// @dev Test only. A borrower that refuses BNB until told otherwise.
contract Refuser {
    bool public open;

    function setOpen() external {
        open = true;
    }

    function borrow(CoverLoans loans, externalEuint64 a, bytes calldata p) external payable returns (uint256) {
        return loans.borrow{value: msg.value}(0, a, p);
    }

    function askRelease(CoverLoans loans, uint256 id) external {
        loans.askRelease(id);
    }

    function claim(CoverLoans loans) external {
        loans.claim(payable(address(this)));
    }

    receive() external payable {
        require(open);
    }
}

/// @dev BNB is $600 in these tests, so 1 BNB can borrow $240.
contract CoverLoansTest is TestFhevm {
    uint64 constant USD = 1e6;
    uint64 constant POOL = 10_000 * USD;
    TestUSD usd;
    TestWrappedUSD token;
    TestPriceFeed feed;
    CoverPlans plans;
    CoverLoans loans;
    LoanPermissions perms;
    Account mum;
    Account ada;
    Account eve;
    address lender = makeAddr("lender");

    function setUp() public override {
        super.setUp();
        disableHCULimits();
        vm.warp(1_800_000_000);
        usd = new TestUSD();
        token = new TestWrappedUSD(usd);
        feed = new TestPriceFeed();
        feed.set(600e8, block.timestamp);
        plans = new CoverPlans(token, 1 days, 30 days);
        loans = new CoverLoans(plans, IPriceFeed(address(feed)), lender, 30 days, 1 days);
        perms = new LoanPermissions();
        (mum, ada, eve) = (makeAccount("mum"), makeAccount("ada"), makeAccount("eve"));
        _supply(POOL);
        _give(mum.addr, 1_000 * USD);
        vm.deal(mum.addr, 10 ether);
        vm.prank(mum.addr);
        token.setOperator(address(loans), uint48(block.timestamp + 3650 days));
    }

    // helpers
    function _supply(uint256 amount) internal {
        usd.mint(lender, amount);
        vm.startPrank(lender);
        usd.approve(address(loans), amount);
        loans.supply(amount);
        vm.stopPrank();
    }

    function _give(address to, uint256 amount) internal {
        usd.mint(address(this), amount);
        usd.approve(address(token), amount);
        token.wrap(to, amount);
    }

    function _release(uint256 id) internal {
        (, bytes memory proof) = decryptPublicWithSignatures(_cleared(id));
        loans.release(id, proof);
    }

    function _borrow(uint256 bnb, uint64 amount, uint256 planId) internal returns (uint256 id) {
        (externalEuint64 a, bytes memory p) = encryptUint64(amount, address(loans), mum.addr);
        vm.prank(mum.addr);
        id = loans.borrow{value: bnb}(planId, a, p);
    }

    function _repay(uint256 id, uint64 amount) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(amount, address(loans), mum.addr);
        vm.prank(mum.addr);
        loans.repay(id, a, p);
    }

    function _debtHandle(uint256 id) internal view returns (euint64 debt) {
        (,,,, debt,) = loans.loanInfo(id);
    }

    function _cleared(uint256 id) internal view returns (ebool cleared) {
        (,,,,, cleared) = loans.loanInfo(id);
    }

    function _status(uint256 id) internal view returns (CoverLoans.Status status) {
        (,, status,,,) = loans.loanInfo(id);
    }

    function _debt(uint256 id) internal returns (uint64) {
        return uint64(plaintextOf(_debtHandle(id)));
    }

    function _bal(address who) internal returns (uint64) {
        return uint64(plaintextOf(token.confidentialBalanceOf(who)));
    }

    function _plan() internal returns (uint256 id) {
        (externalEuint64 c, bytes memory p) = encryptUint64(100 * USD, address(plans), mum.addr);
        vm.prank(mum.addr);
        id = plans.createPlan(ada.addr, c, p);
    }

    function _overdue(uint256 id) internal {
        skip(30 days);
        feed.set(600e8, block.timestamp);
        loans.askOverdue(id);
    }

    // borrowing
    function test_borrowsAndOwesTheFee() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        assertEq(_bal(mum.addr), 1_200 * USD);
        assertEq(_debt(id), 204 * USD);
        assertEq(address(loans).balance, 1 ether);
    }

    function test_limitIsFortyPercentAndInclusive() public {
        assertEq(loans.limitFor(1 ether), 240 * USD);
        assertEq(_debt(_borrow(1 ether, 240 * USD, 0)), 244_800_000);
        assertEq(_debt(_borrow(1 ether, 240 * USD + 1, 0)), 0);
        assertEq(_bal(mum.addr), 1_240 * USD);
    }

    function test_overLimitLendsZeroAndTheBnbComesBack() public {
        uint256 id = _borrow(1 ether, 5_000 * USD, 0);
        vm.prank(mum.addr);
        loans.askRelease(id);
        (, bytes memory proof) = decryptPublicWithSignatures(_cleared(id));
        loans.release(id, proof);
        assertEq(mum.addr.balance, 10 ether);
    }

    // Review finding 1: a borrower could learn what others borrowed by seeing whether their own loan came through.
    function test_aLoanInsideItsLimitNeverFailsForLackOfMoney() public {
        vm.deal(mum.addr, 100 ether);
        vm.deal(eve.addr, 100 ether);
        uint256 room = loans.available();
        _borrow(20 ether, 1 * USD, 0); // limit $4,800, borrows $1
        assertEq(loans.available(), room - 4_800 * USD); // what is set aside says nothing about the $1
        uint256 id = _borrow(21 ether, 5_040 * USD, 0); // everything the second limit allows
        assertEq(_debt(id), 5_140_800_000);
        // $160 is left by the public limits, whatever was borrowed. Asking past it reverts for a public reason.
        (externalEuint64 a, bytes memory p) = encryptUint64(1 * USD, address(loans), eve.addr);
        vm.expectRevert(abi.encodeWithSelector(CoverLoans.PoolTooSmall.selector, 160 * USD));
        vm.prank(eve.addr);
        loans.borrow{value: 1 ether}(0, a, p);
    }

    function test_closingALoanFreesItsLimit() public {
        uint256 paid = _borrow(1 ether, 200 * USD, 0);
        uint256 late = _borrow(1 ether, 100 * USD, 0);
        assertEq(loans.reserved(), 480 * USD);
        _repay(paid, 204 * USD);
        _release(paid);
        assertEq(loans.reserved(), 240 * USD);
        assertEq(loans.supplied(), POOL);
        _overdue(late);
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(late));
        loans.settleOverdue(late, debt, proof);
        assertEq(loans.reserved(), 0);
        assertEq(loans.supplied(), POOL - 102 * USD); // paid in BNB, so those dollars are gone
        assertGe(_bal(address(loans)), loans.supplied());
    }

    // Review finding 2: with no price, anyone could stop repayments on a loan that nobody could settle.
    function test_noPriceMeansALateLoanCanStillBeRepaid() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        skip(31 days); // the feed has not updated since
        vm.expectRevert(CoverLoans.BadPrice.selector);
        loans.askOverdue(id);
        _repay(id, 204 * USD);
        _release(id);
        assertEq(mum.addr.balance, 10 ether);
    }

    function test_settlingNeedsNoPrice() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        _overdue(id);
        feed.set(0, 0);
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(id));
        loans.settleOverdue(id, debt, proof);
        assertEq(lender.balance, 0.357 ether); // $214.20 at $600
    }

    function test_listsEachBorrowersLoans() public {
        uint256 a = _borrow(1 ether, 1 * USD, 0);
        uint256 b = _borrow(1 ether, 1 * USD, 0);
        uint256[] memory mine = loans.loansOf(mum.addr);
        assertEq(mine.length, 2);
        assertEq(mine[0], a);
        assertEq(mine[1], b);
        assertEq(loans.loansOf(eve.addr).length, 0);
    }

    function test_dustCollateralIsRefused() public {
        (externalEuint64 a, bytes memory p) = encryptUint64(1, address(loans), mum.addr);
        vm.expectRevert(CoverLoans.NothingToBorrow.selector);
        vm.prank(mum.addr);
        loans.borrow{value: 1}(0, a, p);
    }

    function test_badPricesStopBorrowing() public {
        feed.set(600e8, block.timestamp - 1 days - 1);
        vm.expectRevert(CoverLoans.BadPrice.selector);
        loans.limitFor(1 ether);
        feed.set(0, block.timestamp);
        vm.expectRevert(CoverLoans.BadPrice.selector);
        loans.limitFor(1 ether);
        feed.set(-1, block.timestamp);
        vm.expectRevert(CoverLoans.BadPrice.selector);
        loans.limitFor(1 ether);
        feed.set(600e8, block.timestamp + 1);
        vm.expectRevert(CoverLoans.BadPrice.selector);
        loans.limitFor(1 ether);
    }

    function test_constructorRefusesABadSetup() public {
        vm.expectRevert(CoverLoans.InvalidConfig.selector);
        new CoverLoans(plans, IPriceFeed(address(feed)), address(0), 30 days, 1 days);
        feed.setDecimals(18);
        vm.expectRevert(CoverLoans.InvalidConfig.selector);
        new CoverLoans(plans, IPriceFeed(address(feed)), lender, 30 days, 1 days);
    }

    // borrowing into a pot
    function test_borrowsStraightIntoAPot() public {
        uint256 planId = _plan();
        uint256 id = _borrow(1 ether, 200 * USD, planId);
        (euint64 pot,,,,,,) = plans.handles(planId);
        assertEq(plaintextOf(pot), 200 * USD);
        assertEq(_debt(id), 204 * USD);
        assertEq(_bal(mum.addr), 1_000 * USD);
        assertEq(_bal(address(plans)), 200 * USD);
        assertFalse(perms.can(pot, address(loans)));
        // closing pays the sponsor, not the loan contract
        vm.prank(mum.addr);
        plans.close(planId);
        assertEq(_bal(mum.addr), 1_200 * USD);
        assertEq(_debt(id), 204 * USD);
    }

    function test_onlyTheSponsorCanBorrowIntoAPot() public {
        uint256 planId = _plan();
        vm.deal(eve.addr, 1 ether);
        (externalEuint64 a, bytes memory p) = encryptUint64(1 * USD, address(loans), eve.addr);
        vm.expectRevert(CoverLoans.NotSponsor.selector);
        vm.prank(eve.addr);
        loans.borrow{value: 1 ether}(planId, a, p);
    }

    function test_cannotBorrowIntoAClosedPot() public {
        uint256 planId = _plan();
        vm.prank(mum.addr);
        plans.close(planId);
        (externalEuint64 a, bytes memory p) = encryptUint64(1 * USD, address(loans), mum.addr);
        vm.expectRevert(CoverPlans.WrongStatus.selector);
        vm.prank(mum.addr);
        loans.borrow{value: 1 ether}(planId, a, p);
    }

    function test_poolCannotBePulledIntoAPotByOthers() public {
        uint256 planId = _plan();
        _borrow(1 ether, 200 * USD, planId); // leaves a same-second approval of the plans contract
        (externalEuint64 a, bytes memory p) = encryptUint64(100 * USD, address(plans), eve.addr);
        vm.expectRevert();
        vm.prank(eve.addr);
        plans.fund(planId, a, p);
        assertEq(_bal(address(loans)), POOL - 200 * USD);
        skip(1);
        assertFalse(token.isOperator(address(loans), address(plans)));
    }

    // repaying
    function test_repayInPartsThenGetTheBnbBack() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        _repay(id, 100 * USD);
        assertEq(_debt(id), 104 * USD);
        (bool cleared, bytes memory proof) = decryptPublicWithSignatures(_cleared(id));
        assertFalse(cleared);
        vm.expectRevert(); // a true answer cannot be claimed with the proof of a false one
        loans.release(id, proof);

        _repay(id, 104 * USD);
        (cleared, proof) = decryptPublicWithSignatures(_cleared(id));
        assertTrue(cleared);
        vm.prank(eve.addr); // anyone may finish it, and the BNB still goes to the borrower
        loans.release(id, proof);
        assertEq(mum.addr.balance, 10 ether);
        assertEq(_bal(address(loans)), POOL + 4 * USD);
        vm.expectRevert(CoverLoans.WrongStatus.selector);
        loans.release(id, proof);
    }

    function test_repayNeverTakesMoreThanTheDebt() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        _repay(id, 900 * USD);
        assertEq(_debt(id), 0);
        assertEq(_bal(mum.addr), 996 * USD);
    }

    function test_repayingMoreThanYouHoldChangesNothing() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        (externalEuint64 a, bytes memory p) = encryptUint64(1_190 * USD, address(token), mum.addr);
        vm.prank(mum.addr);
        token.confidentialTransfer(ada.addr, a, p);
        _repay(id, 100 * USD);
        assertEq(_debt(id), 204 * USD);
        assertEq(_bal(mum.addr), 10 * USD);
    }

    function test_oneLoansProofDoesNotReleaseAnother() public {
        uint256 big = _borrow(2 ether, 400 * USD, 0);
        uint256 small = _borrow(0.1 ether, 10 * USD, 0);
        _repay(small, 11 * USD);
        (, bytes memory proof) = decryptPublicWithSignatures(_cleared(small));
        vm.expectRevert(CoverLoans.NotAsked.selector);
        loans.release(big, proof);
        vm.prank(mum.addr);
        loans.askRelease(big);
        vm.expectRevert();
        loans.release(big, proof);
    }

    function test_onlyTheBorrowerRepaysOrAsks() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        vm.startPrank(eve.addr);
        vm.expectRevert(CoverLoans.NotBorrower.selector);
        loans.askRelease(id);
        vm.expectRevert(CoverLoans.NotBorrower.selector);
        loans.repay(id, externalEuint64.wrap(0), "");
        vm.stopPrank();
    }

    // overdue
    function test_notOverdueBeforeTheDeadline() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        skip(30 days - 1);
        vm.expectRevert(abi.encodeWithSelector(CoverLoans.NotDue.selector, uint64(block.timestamp + 1)));
        loans.askOverdue(id);
        assertFalse(perms.isPublic(_debtHandle(id)));
    }

    function test_overdueTakesTheDebtPlusFivePercentAndReturnsTheRest() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        _repay(id, 104 * USD); // $100 left
        _overdue(id);
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(id));
        assertEq(debt, 100 * USD);
        vm.expectRevert(); // the amount must match the proof
        loans.settleOverdue(id, debt - 1, proof);
        loans.settleOverdue(id, debt, proof);
        assertEq(lender.balance, 0.175 ether); // $105 at $600
        assertEq(mum.addr.balance, 9.825 ether);
        assertEq(address(loans).balance, 0);
        vm.expectRevert(CoverLoans.WrongStatus.selector);
        loans.settleOverdue(id, debt, proof);
    }

    function test_overdueWithNothingOwedReturnsEverythingEvenWithoutAPrice() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        _repay(id, 204 * USD);
        _overdue(id);
        feed.set(0, 0);
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(id));
        loans.settleOverdue(id, debt, proof);
        assertEq(mum.addr.balance, 10 ether);
        assertEq(lender.balance, 0);
    }

    function test_priceCrashTakesAllTheBnbAndNoMore() public {
        _borrow(1 ether, 1 * USD, 0); // someone else's BNB in the contract
        uint256 id = _borrow(1 ether, 240 * USD, 0);
        skip(30 days);
        feed.set(100e8, block.timestamp);
        loans.askOverdue(id);
        feed.set(600e8, block.timestamp); // too late: the price is fixed when the loan is called overdue
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(id));
        loans.settleOverdue(id, debt, proof);
        assertEq(lender.balance, 1 ether);
        assertEq(address(loans).balance, 1 ether);
    }

    function test_lateRepaymentWorksUntilSomeoneAsks() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0);
        skip(31 days);
        feed.set(600e8, block.timestamp);
        _repay(id, 1 * USD);
        loans.askOverdue(id);
        (externalEuint64 a, bytes memory p) = encryptUint64(1 * USD, address(loans), mum.addr);
        vm.expectRevert(CoverLoans.WrongStatus.selector);
        vm.prank(mum.addr);
        loans.repay(id, a, p);
    }

    function test_aBorrowerThatRefusesBnbCollectsItLater() public {
        Refuser r = new Refuser();
        (externalEuint64 a, bytes memory p) = encryptUint64(5_000 * USD, address(loans), address(r));
        vm.deal(address(this), 1 ether);
        uint256 id = r.borrow{value: 1 ether}(loans, a, p);
        r.askRelease(loans, id);
        (, bytes memory proof) = decryptPublicWithSignatures(_cleared(id));
        loans.release(id, proof);
        assertEq(loans.claimable(address(r)), 1 ether);
        r.setOpen();
        r.claim(loans);
        assertEq(address(r).balance, 1 ether);
        vm.expectRevert(CoverLoans.NothingToClaim.selector);
        r.claim(loans);
    }

    // lender
    function test_onlyTheLenderMovesThePool() public {
        vm.startPrank(eve.addr);
        vm.expectRevert(CoverLoans.NotLender.selector);
        loans.supply(1);
        vm.expectRevert(CoverLoans.NotLender.selector);
        loans.withdraw(1);
        vm.expectRevert(CoverLoans.NotLender.selector);
        loans.withdrawAll();
        vm.stopPrank();
    }

    function test_lenderCannotTakeWhatIsSetAside() public {
        uint256 id = _borrow(1 ether, 200 * USD, 0); // sets aside $240
        vm.startPrank(lender);
        vm.expectRevert(abi.encodeWithSelector(CoverLoans.PoolTooSmall.selector, POOL - 240 * USD));
        loans.withdraw(POOL - 240 * USD + 1);
        loans.withdraw(POOL - 240 * USD);
        vm.expectRevert(CoverLoans.LoansOpen.selector);
        loans.withdrawAll();
        vm.stopPrank();
        assertEq(_bal(lender), POOL - 240 * USD);
        _repay(id, 204 * USD);
        _release(id);
        vm.prank(lender);
        loans.withdrawAll();
        assertEq(_bal(lender), POOL + 4 * USD); // with the fee
        assertEq(loans.supplied(), 0);
    }

    // who can decrypt what
    function test_onlyTheBorrowerReadsTheDebt() public {
        uint256 id = _borrow(1 ether, 200 * USD, _plan());
        address[4] memory others = [eve.addr, ada.addr, lender, address(plans)];
        for (uint256 round; round < 2; ++round) {
            euint64 debt = _debtHandle(id);
            assertTrue(perms.can(debt, mum.addr));
            for (uint256 i; i < others.length; ++i) {
                assertFalse(perms.can(debt, others[i]));
            }
            assertFalse(perms.isPublic(debt));
            assertEq(decrypt(debt, address(loans), mum.key), round == 0 ? 204 * USD : 104 * USD);
            _repay(id, 100 * USD);
        }
        assertTrue(perms.isPublicBool(_cleared(id)));
        assertFalse(perms.isPublic(_debtHandle(id)));
    }

    function test_handlesAreDistinct() public {
        uint256 planId = _plan();
        uint256 a = _borrow(1 ether, 200 * USD, planId);
        uint256 b = _borrow(1 ether, 200 * USD, planId);
        (euint64 pot,,, euint64 cap,,,) = plans.handles(planId);
        bytes32[5] memory h = [
            euint64.unwrap(_debtHandle(a)),
            euint64.unwrap(_debtHandle(b)),
            euint64.unwrap(pot),
            euint64.unwrap(cap),
            euint64.unwrap(token.confidentialBalanceOf(address(loans)))
        ];
        for (uint256 i; i < h.length; ++i) {
            for (uint256 j = i + 1; j < h.length; ++j) {
                assertNotEq(h[i], h[j]);
            }
        }
    }

    // money is never created or lost
    function testFuzz_dollarsAndBnbAddUp(uint64 ask, uint64 back, uint96 bnb, uint64 price) public {
        bnb = uint96(bound(bnb, 0.001 ether, 9 ether));
        ask = uint64(bound(ask, 0, 3_000 * USD));
        back = uint64(bound(back, 0, 3_000 * USD));
        uint256 id = _borrow(bnb, ask, 0);
        _repay(id, back);
        assertEq(uint256(_bal(mum.addr)) + _bal(address(loans)), uint256(POOL) + 1_000 * USD);
        skip(30 days);
        feed.set(int256(uint256(bound(price, 1e8, 5_000e8))), block.timestamp);
        loans.askOverdue(id);
        (uint64 debt, bytes memory proof) = decryptPublicWithSignatures(_debtHandle(id));
        loans.settleOverdue(id, debt, proof);
        assertEq(mum.addr.balance + lender.balance, 10 ether);
        assertGe(_bal(address(loans)), loans.supplied());
        assertEq(loans.reserved(), 0);
        if (debt == 0) assertEq(lender.balance, 0);
        assertEq(uint8(_status(id)), uint8(CoverLoans.Status.Settled));
    }

    function test_cost() public {
        uint256 planId = _plan();
        (externalEuint64 a, bytes memory p) = encryptUint64(200 * USD, address(loans), mum.addr);
        resetHCU();
        vm.prank(mum.addr);
        uint256 gas = gasleft();
        uint256 id = loans.borrow{value: 1 ether}(planId, a, p);
        gas -= gasleft();
        FhevmHCUMeter memory m = lastHCU();
        console.log("borrow into a pot", m.transaction, m.maxHandle, gas);
        assertLt(m.transaction, 20_000_000);
        assertLt(m.maxHandle, 5_000_000);
        (a, p) = encryptUint64(204 * USD, address(loans), mum.addr);
        resetHCU();
        vm.prank(mum.addr);
        loans.repay(id, a, p);
        m = lastHCU();
        console.log("repay", m.transaction, m.maxHandle);
        assertLt(m.maxHandle, 5_000_000);
    }
}
