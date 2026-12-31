// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {console} from "forge-std/console.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {CoverPlans} from "../src/CoverPlans.sol";
import {TestConfidentialUSD} from "./mocks/TestConfidentialUSD.sol";

/// @dev Reads decryption permissions from the protocol's access list.
contract Permissions is ZamaMultiChainConfig {
    function can(euint64 h, address who) external view returns (bool) {
        return FHE.isAllowed(h, who);
    }
}

contract CoverPlansTest is TestFhevm {
    uint64 constant USD = 1e6;
    TestConfidentialUSD token;
    CoverPlans app;
    Permissions perms;
    Account mum;
    Account ada;
    address shop = address(0x5409);
    uint256 id;

    function setUp() public override {
        super.setUp();
        disableHCULimits(); // a whole test counts as one transaction; test_cost measures single calls
        vm.warp(1_800_000_000);
        token = new TestConfidentialUSD();
        app = new CoverPlans(token, 1 days, 30 days);
        perms = new Permissions();
        mum = makeAccount("mum");
        ada = makeAccount("ada");
        token.mint(mum.addr, 1_000 * USD);
        vm.prank(mum.addr);
        token.setOperator(address(app), uint48(block.timestamp + 3650 days));
    }

    // helpers
    function _plan(uint64 cap, uint64 pot, uint64 floor) internal {
        (externalEuint64 c, bytes memory cp) = encryptUint64(cap, address(app), mum.addr);
        vm.prank(mum.addr);
        id = app.createPlan(ada.addr, c, cp);
        _fund(pot);
        (externalEuint64 f, bytes memory fp) = encryptUint64(floor, address(app), ada.addr);
        vm.prank(ada.addr);
        app.accept(id, f, fp);
    }

    function _fund(uint64 amount) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(amount, address(app), mum.addr);
        vm.prank(mum.addr);
        app.fund(id, a, p);
    }

    function _pay(uint64 amount) internal {
        (externalEuint64 a, bytes memory p) = encryptUint64(amount, address(app), ada.addr);
        vm.prank(ada.addr);
        app.pay(id, shop, a, p);
    }

    function _day() internal {
        skip(1 days);
        app.check(id);
    }

    function _pot() internal returns (uint64) {
        (euint64 h,,,,,,) = app.handles(id);
        return uint64(plaintextOf(h));
    }

    function _pocket() internal returns (uint64) {
        (, euint64 h,,,,,) = app.handles(id);
        return uint64(plaintextOf(h));
    }

    function _bal(address who) internal returns (uint64) {
        return uint64(plaintextOf(token.confidentialBalanceOf(who)));
    }

    // refill rule
    function test_refillsUpToFloor() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        assertEq(_pocket(), 20 * USD);
        assertEq(_pot(), 180 * USD);
        _pay(15 * USD);
        assertEq(_bal(shop), 15 * USD);
        _day();
        assertEq(_pocket(), 20 * USD);
        assertEq(_pot(), 165 * USD);
    }

    function test_noRefillWhenAtFloor() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        _day();
        assertEq(_pocket(), 20 * USD);
        assertEq(_pot(), 180 * USD);
    }

    function test_capLimitsADrainingRecipient() public {
        _plan(50 * USD, 200 * USD, 20 * USD);
        app.check(id);
        for (uint256 i; i < 5; i++) {
            _pay(_pocket());
            _day();
        }
        assertEq(_pot(), 150 * USD, "never more than the cap");
        assertEq(_bal(shop) + _pocket(), 50 * USD);
    }

    function test_hugeFloorIsStillCapped() public {
        _plan(50 * USD, 200 * USD, type(uint64).max);
        app.check(id);
        assertEq(_pocket(), 50 * USD);
    }

    function test_emptyPotRefillsWhatIsLeft() public {
        _plan(100 * USD, 5 * USD, 20 * USD);
        app.check(id);
        assertEq(_pocket(), 5 * USD);
        assertEq(_pot(), 0);
    }

    function testFuzz_refillRule(uint64 cap, uint64 pot, uint64 floor, uint64 spend) public {
        pot = uint64(bound(pot, 0, 1_000 * USD));
        _plan(cap, pot, floor);
        app.check(id);
        uint64 first = _min(_min(floor, cap), pot);
        assertEq(_pocket(), first);
        spend = uint64(bound(spend, 0, first));
        _pay(spend);
        _day();
        uint64 left = first - spend;
        uint64 second = _min(_min(floor - left, cap - first), pot - first);
        assertEq(_pocket(), left + second);
        assertEq(_pot(), pot - first - second);
        // the contract always holds exactly what it owes
        assertEq(_bal(address(app)), _pot() + _pocket());
    }

    function _min(uint64 a, uint64 b) internal pure returns (uint64) {
        return a < b ? a : b;
    }

    // privacy
    function test_refillAndNoRefillLookTheSame() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        _pay(10 * USD);
        (bytes32 a, uint256 hcuA) = _trace(); // refills 10
        assertEq(_pot(), 170 * USD);
        (bytes32 b, uint256 hcuB) = _trace(); // refills 0
        assertEq(_pot(), 170 * USD);
        assertEq(a, b, "same events in the same order");
        assertEq(hcuA, hcuB, "same encrypted work");
    }

    /// Hash of emitter + event signature for every log. Handles differ every time, so data is left out.
    function _trace() internal returns (bytes32 h, uint256 hcu) {
        skip(1 days);
        vm.recordLogs();
        resetHCU();
        app.check(id);
        hcu = lastHCU().transaction;
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; i++) {
            h = keccak256(abi.encode(h, logs[i].emitter, logs[i].topics[0], logs[i].data.length));
        }
    }

    function test_whoCanDecryptWhat() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        (euint64 pot, euint64 pocket, euint64 floor, euint64 cap, euint64 nextCap, euint64 room,) = app.handles(id);
        address stranger = address(0xBAD);
        euint64[6] memory all = [pot, pocket, floor, cap, nextCap, room];
        for (uint256 i; i < 6; i++) {
            assertFalse(perms.can(all[i], stranger));
        }
        assertFalse(perms.can(pot, mum.addr));
        assertFalse(perms.can(pot, ada.addr));
        assertFalse(perms.can(room, mum.addr));
        assertFalse(perms.can(room, ada.addr));
        assertFalse(perms.can(pocket, mum.addr));
        assertFalse(perms.can(floor, mum.addr));
        assertFalse(perms.can(cap, ada.addr));
        assertEq(decrypt(pocket, address(app), ada.key), 20 * USD);
        assertEq(decrypt(cap, address(app), mum.key), 100 * USD);
    }

    function test_sponsorGetsOnlyAMonthlyTotal() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        _pay(12 * USD);
        _day();
        (,,,,,, euint64 none) = app.handles(id);
        assertEq(euint64.unwrap(none), bytes32(0), "nothing before the month ends");
        skip(30 days);
        app.check(id);
        (,,,,,, euint64 s) = app.handles(id);
        assertEq(decrypt(s, address(app), mum.key), 32 * USD);
        assertFalse(perms.can(s, ada.addr));
    }

    /// Handles come from the operation and its inputs, so two values built the same way in one transaction share a
    /// handle, and permission on one is permission on the other. An early version leaked the pocket this way.
    function test_statementDoesNotUnlockThePocket() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        (euint64 pot, euint64 pocket,,,, euint64 room,) = app.handles(id);
        assertTrue(euint64.unwrap(pocket) != euint64.unwrap(room), "pocket shares a handle");
        assertTrue(euint64.unwrap(pocket) != euint64.unwrap(pot));
        skip(31 days);
        app.check(id);
        assertFalse(perms.can(pocket, mum.addr), "sponsor can read an old pocket balance");
    }

    // money edge cases
    function test_overspendPaysZero() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        _pay(21 * USD);
        assertEq(_bal(shop), 0);
        assertEq(_pocket(), 20 * USD);
    }

    function test_unfundedSponsorIsNotCredited() public {
        _plan(100 * USD, 0, 20 * USD);
        _fund(5_000 * USD); // has only 1,000
        assertEq(_pot(), 0);
        assertEq(_bal(mum.addr), 1_000 * USD);
    }

    function test_createAndFundWithOneProof() public {
        EncryptedInput memory e = encryptValues(tvUint64(100 * USD), tvUint64(60 * USD), address(app), mum.addr);
        vm.prank(mum.addr);
        id = app.createAndFund(ada.addr, e.externalEuint64At(0), e.externalEuint64At(1), e.inputProof());
        assertEq(_pot(), 60 * USD);
        assertEq(_bal(mum.addr), 940 * USD);
        (,,, euint64 cap,,,) = app.handles(id);
        assertEq(decrypt(cap, address(app), mum.key), 100 * USD);
    }

    function test_anyoneCanAddMoneyButOnlyTheSponsorGetsItBack() public {
        _plan(100 * USD, 50 * USD, 20 * USD);
        Account memory uncle = makeAccount("uncle");
        token.mint(uncle.addr, 30 * USD);
        (externalEuint64 a, bytes memory p) = encryptUint64(30 * USD, address(app), uncle.addr);
        vm.startPrank(uncle.addr);
        token.setOperator(address(app), uint48(block.timestamp));
        app.fund(id, a, p);
        vm.expectRevert(CoverPlans.NotParticipant.selector);
        app.close(id);
        vm.stopPrank();
        assertEq(_pot(), 80 * USD);
        (euint64 pot,,,,,,) = app.handles(id);
        assertFalse(perms.can(pot, uncle.addr));
        vm.prank(mum.addr);
        app.close(id);
        assertEq(_bal(mum.addr), 1_030 * USD);
        assertEq(_bal(uncle.addr), 0);
    }

    function test_cannotFundWithAValueYouCannotRead() public {
        _plan(100 * USD, 50 * USD, 20 * USD);
        app.check(id);
        (, euint64 pocket,,,,,) = app.handles(id); // public on chain, but only Ada may use it
        vm.expectRevert();
        vm.prank(mum.addr); // approved the app and has money, so only the access check can stop her
        app.fund(id, externalEuint64.wrap(euint64.unwrap(pocket)), "");
    }

    function test_fundNeverPullsFromSomeoneElse() public {
        _plan(100 * USD, 0, 20 * USD); // mum has approved the app
        Account memory eve = makeAccount("eve");
        (externalEuint64 a, bytes memory p) = encryptUint64(30 * USD, address(app), eve.addr);
        vm.expectRevert(); // eve has not approved the app, and mum's approval is not hers to use
        vm.prank(eve.addr);
        app.fund(id, a, p);
        assertEq(_bal(mum.addr), 1_000 * USD);
    }

    // Review finding 5: a cap lowered before acceptance was ignored for the whole first period.
    function test_capChangedBeforeAcceptanceCountsFromTheStart() public {
        (externalEuint64 c, bytes memory p) = encryptUint64(500 * USD, address(app), mum.addr);
        vm.prank(mum.addr);
        id = app.createPlan(ada.addr, c, p);
        _fund(500 * USD);
        (c, p) = encryptUint64(50 * USD, address(app), mum.addr);
        vm.prank(mum.addr);
        app.setNextCap(id, c, p);
        (c, p) = encryptUint64(500 * USD, address(app), ada.addr);
        vm.prank(ada.addr);
        app.accept(id, c, p);
        app.check(id);
        assertEq(_pocket(), 50 * USD);
    }

    function test_statementSaysWhichPeriodItCovers() public {
        _plan(100 * USD, 100 * USD, 20 * USD);
        (,,,, uint64 firstEnd, uint64 none) = app.planInfo(id);
        assertEq(none, 0);
        skip(75 days); // two whole periods go by without a check
        app.check(id);
        (,,,, uint64 nextEnd, uint64 covered) = app.planInfo(id);
        assertEq(covered, firstEnd);
        assertGt(nextEnd, block.timestamp);
    }

    function test_recipientCanReadWhatTheyPaid() public {
        _plan(100 * USD, 100 * USD, 20 * USD);
        app.check(id);
        vm.recordLogs();
        _pay(5 * USD);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bool found;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] != CoverPlans.Paid.selector) continue;
            euint64 amount = euint64.wrap(abi.decode(logs[i].data, (bytes32)));
            assertEq(decrypt(amount, address(app), ada.key), 5 * USD);
            assertFalse(perms.can(amount, mum.addr));
            found = true;
        }
        assertTrue(found);
    }

    function test_listsPlansForBothSides() public {
        _plan(100 * USD, 0, 20 * USD);
        (uint256[] memory sponsored, uint256[] memory received) = app.plansOf(mum.addr);
        assertEq(sponsored.length, 1);
        assertEq(received.length, 0);
        (sponsored, received) = app.plansOf(ada.addr);
        assertEq(sponsored.length, 0);
        assertEq(received[0], id);
    }

    // schedule
    function test_oneCheckPerInterval() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        vm.expectRevert(abi.encodeWithSelector(CoverPlans.TooEarly.selector, uint64(block.timestamp + 1 days)));
        app.check(id);
    }

    function test_lateCheckKeepsTheSchedule() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        uint256 start = block.timestamp;
        app.check(id);
        skip(3 days + 5 hours);
        app.check(id);
        (,,, uint64 next,,) = app.planInfo(id);
        assertEq(next, start + 4 days);
    }

    function test_newCapWaitsForNextPeriodAndRoomResets() public {
        _plan(30 * USD, 500 * USD, 30 * USD);
        app.check(id);
        (externalEuint64 c, bytes memory p) = encryptUint64(10 * USD, address(app), mum.addr);
        vm.prank(mum.addr);
        app.setNextCap(id, c, p); // lower than already spent: must not underflow
        _pay(30 * USD);
        _day();
        assertEq(_pocket(), 0, "old cap used up");
        skip(75 days); // skips whole periods
        app.check(id);
        assertEq(_pocket(), 10 * USD, "new cap, once");
        (,,,, uint64 end,) = app.planInfo(id);
        assertGt(end, block.timestamp);
    }

    // closing and access
    function test_closeReturnsPotAndPocketStaysSpendable() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        vm.prank(mum.addr);
        app.close(id);
        assertEq(_bal(mum.addr), 980 * USD);
        _pay(20 * USD);
        assertEq(_bal(shop), 20 * USD);
        assertEq(_bal(address(app)), 0);
        skip(1 days);
        vm.expectRevert(CoverPlans.WrongStatus.selector);
        app.check(id);
        vm.expectRevert(CoverPlans.WrongStatus.selector);
        vm.prank(mum.addr);
        app.close(id);
    }

    function test_cancelledInvitationCannotBeAccepted() public {
        (externalEuint64 c, bytes memory cp) = encryptUint64(USD, address(app), mum.addr);
        vm.prank(mum.addr);
        id = app.createPlan(ada.addr, c, cp);
        _fund(50 * USD);
        vm.prank(mum.addr);
        app.close(id);
        assertEq(_bal(mum.addr), 1_000 * USD);
        (externalEuint64 f, bytes memory fp) = encryptUint64(USD, address(app), ada.addr);
        vm.expectRevert(CoverPlans.WrongStatus.selector);
        vm.prank(ada.addr);
        app.accept(id, f, fp);
    }

    function test_onlyTheRightPersonCanAct() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        address eve = address(0xE7E);
        (externalEuint64 a, bytes memory p) = encryptUint64(USD, address(app), eve);
        vm.startPrank(eve);
        vm.expectRevert(CoverPlans.NotSponsor.selector);
        app.setNextCap(id, a, p);
        vm.expectRevert(CoverPlans.NotRecipient.selector);
        app.setFloor(id, a, p);
        vm.expectRevert(CoverPlans.NotRecipient.selector);
        app.pay(id, eve, a, p);
        vm.expectRevert(CoverPlans.NotParticipant.selector);
        app.close(id);
        vm.stopPrank();
    }

    function test_stolenCiphertextIsRejected() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        (externalEuint64 a, bytes memory p) = encryptUint64(USD, address(app), mum.addr);
        vm.expectRevert(); // encrypted for mum, sent by ada
        vm.prank(ada.addr);
        app.setFloor(id, a, p);
    }

    function test_plansDoNotShareMoney() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        uint256 first = id;
        _plan(100 * USD, 0, 20 * USD);
        app.check(id);
        assertEq(_pocket(), 0);
        app.check(first);
        id = first;
        assertEq(_pocket(), 20 * USD);
    }

    // batches
    function _many(uint256 n) internal returns (uint256[] memory ids) {
        ids = new uint256[](n);
        for (uint256 i; i < n; i++) {
            _plan(100 * USD, 50 * USD, 20 * USD);
            ids[i] = id;
        }
    }

    function test_batchSkipsClosedNotDueRepeatedAndUnknownPlans() public {
        uint256[] memory ids = _many(3);
        app.check(ids[0]); // no longer due
        vm.prank(mum.addr);
        app.close(ids[1]);
        uint256[] memory batch = new uint256[](5);
        (batch[0], batch[1], batch[2], batch[3], batch[4]) = (ids[0], ids[1], ids[2], ids[2], 999);
        assertEq(app.checkMany(batch), 1);
        id = ids[2];
        assertEq(_pocket(), 20 * USD, "refilled once, not twice");
    }

    function test_batchedPlansNeverShareHandles() public {
        uint256[] memory ids = _many(4); // identical amounts on purpose
        app.checkMany(ids);
        for (uint256 i; i < 4; i++) {
            (euint64 potA, euint64 pocketA,,,, euint64 roomA,) = app.handles(ids[i]);
            for (uint256 j = i + 1; j < 4; j++) {
                (euint64 potB, euint64 pocketB,,,, euint64 roomB,) = app.handles(ids[j]);
                assertTrue(euint64.unwrap(potA) != euint64.unwrap(potB));
                assertTrue(euint64.unwrap(pocketA) != euint64.unwrap(pocketB));
                assertTrue(euint64.unwrap(roomA) != euint64.unwrap(roomB));
            }
        }
    }

    function test_batchOfTenFitsInOneTransaction() public {
        uint256[] memory ids = _many(10);
        app.checkMany(ids);
        skip(31 days); // the dearest case: every plan also closes a month
        resetHCU();
        uint256 g = gasleft();
        assertEq(app.checkMany(ids), 10);
        g -= gasleft();
        FhevmHCUMeter memory m = lastHCU();
        console.log("10 checks gas", g);
        console.log("10 checks HCU tx / depth", m.transaction, m.maxHandle);
        assertLt(m.transaction, 20_000_000);
        assertLt(m.maxHandle, 5_000_000);
    }

    // cost
    function test_cost() public {
        _plan(100 * USD, 200 * USD, 20 * USD);
        app.check(id);
        skip(1 days);
        resetHCU();
        uint256 g = gasleft();
        app.check(id);
        g -= gasleft();
        FhevmHCUMeter memory m = lastHCU();
        console.log("check gas", g);
        console.log("check HCU tx / depth", m.transaction, m.maxHandle);
        assertLt(m.transaction, 20_000_000);
        assertLt(m.maxHandle, 5_000_000);
    }
}
