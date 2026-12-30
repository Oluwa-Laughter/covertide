// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoverLoans} from "../src/CoverLoans.sol";
import {IMockUSDC, IWrapper} from "./LiveRun.s.sol";

/// @notice The transactions of one real loan on BSC testnet. Started by `loan-run.mjs`, which encrypts the amounts and
///         decrypts between the steps. The amounts wrapped here and the BNB are public; the loan and repayments are not.
contract LoanLiveRun is Script {
    uint256 constant POOL = 100e6;
    uint256 constant FOR_REPAYING = 100e6; // the loan goes into a pot, so the sponsor repays from their own wallet

    CoverLoans loans;
    IWrapper token;
    address sponsor;

    function setUp() public {
        require(block.chainid == 97, "BSC testnet only");
        loans = CoverLoans(vm.envAddress("LOANS"));
        token = IWrapper(address(loans.token()));
        sponsor = vm.envAddress("SPONSOR");
    }

    function open() external {
        IMockUSDC usdc = IMockUSDC(token.underlying());
        vm.startBroadcast(sponsor);
        usdc.mint(sponsor, POOL + FOR_REPAYING);
        usdc.approve(address(token), POOL + FOR_REPAYING);
        token.wrap(address(loans), POOL);
        token.wrap(sponsor, FOR_REPAYING);
        loans.borrow{value: vm.envUint("COLLATERAL")}(vm.envUint("PLAN"), _amount(), vm.envBytes("PROOF"));
        vm.stopBroadcast();
    }

    function repay() external {
        vm.startBroadcast(sponsor);
        if (!token.isOperator(sponsor, address(loans))) {
            token.setOperator(address(loans), uint48(block.timestamp + 1 hours));
        }
        loans.repay(vm.envUint("LOAN"), _amount(), vm.envBytes("PROOF"));
        vm.stopBroadcast();
    }

    function release() external {
        vm.startBroadcast(sponsor); // anyone may call this
        loans.release(vm.envUint("LOAN"), vm.envBytes("PROOF"));
        vm.stopBroadcast();
    }

    function _amount() private view returns (externalEuint64) {
        return externalEuint64.wrap(vm.envBytes32("AMOUNT"));
    }
}
