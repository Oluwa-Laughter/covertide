// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {CoverLoans, IPriceFeed} from "../src/CoverLoans.sol";
import {CoverPlans} from "../src/CoverPlans.sol";
import {TestPriceFeed} from "../test/mocks/TestPriceFeed.sol";
import {TestUSD, TestWrappedUSD} from "../test/mocks/TestWrappedUSD.sol";

/// @notice Deploys everything to a fresh anvil node for app development. Never used on a public network.
contract DeployLocal is Script {
    function run() external {
        require(block.chainid == 31337, "local chain only");
        vm.startBroadcast();
        TestUSD usd = new TestUSD(); // nonce 0
        TestWrappedUSD token = new TestWrappedUSD(usd); // nonce 1
        CoverPlans plans = new CoverPlans(token, 1 minutes, 10 minutes); // nonce 2
        TestPriceFeed feed = new TestPriceFeed(); // nonce 3
        feed.set(600e8, block.timestamp); // nonce 4
        new CoverLoans(plans, IPriceFeed(address(feed)), msg.sender, 10 minutes, 3650 days); // nonce 5
        vm.stopBroadcast();
    }
}
