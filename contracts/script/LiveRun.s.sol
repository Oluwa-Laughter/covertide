// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {CoverPlans} from "../src/CoverPlans.sol";

interface IMockUSDC {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IWrapper {
    function underlying() external view returns (address);
    function wrap(address to, uint256 amount) external;
    function setOperator(address operator, uint48 until) external;
    function isOperator(address holder, address spender) external view returns (bool);
}

/// @notice One real plan on BSC testnet: get test cUSDC, create, fund, accept, check. Started by `live-run.mjs`, which
///         encrypts the amounts first. The wrapped amount is public; the cap, funding and floor are not.
contract LiveRun is Script {
    uint256 constant WRAP = 1_000e6;
    uint256 constant GAS_MONEY = 0.002 ether;

    function run() external {
        require(block.chainid == 97, "BSC testnet only");
        CoverPlans app = CoverPlans(vm.envAddress("APP"));
        address sponsor = vm.envAddress("SPONSOR");
        address recipient = vm.envAddress("RECIPIENT");
        IWrapper token = IWrapper(address(app.token()));
        IMockUSDC usdc = IMockUSDC(token.underlying());

        vm.startBroadcast(sponsor);
        if (recipient.balance < GAS_MONEY) payable(recipient).transfer(GAS_MONEY);
        usdc.mint(sponsor, WRAP);
        usdc.approve(address(token), WRAP);
        token.wrap(sponsor, WRAP);
        token.setOperator(address(app), uint48(block.timestamp + 1 hours));
        bytes memory proof = vm.envBytes("SPONSOR_PROOF");
        uint256 id = app.createAndFund(
            recipient, externalEuint64.wrap(vm.envBytes32("CAP")), externalEuint64.wrap(vm.envBytes32("AMOUNT")), proof
        );
        vm.stopBroadcast();

        vm.startBroadcast(recipient);
        app.accept(id, externalEuint64.wrap(vm.envBytes32("FLOOR")), vm.envBytes("RECIPIENT_PROOF"));
        vm.stopBroadcast();

        vm.startBroadcast(sponsor); // anyone may call this
        app.check(id);
        vm.stopBroadcast();
        console.log("Plan", id);
    }
}
