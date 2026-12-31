// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CoverLoans, IPriceFeed} from "../src/CoverLoans.sol";
import {CoverPlans} from "../src/CoverPlans.sol";
import {IMockUSDC, IWrapper} from "./LiveRun.s.sol";

/// @notice Deploys both contracts to BNB Smart Chain testnet with Zama's cUSDCMock.
///         Public testnet settings: a check every 10 minutes, a one-day period and a one-day loan.
///         Product settings: a check every day, a 30-day period and a 30-day loan.
/// @dev BNB_USD_FEED must be a live 8-decimal BNB/USD feed on chain 97. The script reads it and stops if it is stale.
///      The deployer becomes the lender: it supplies the pool and receives BNB from overdue loans.
contract Deploy is Script {
    address constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external {
        require(block.chainid == 97, "BSC testnet only");
        uint64 interval = uint64(vm.envOr("CHECK_INTERVAL", uint256(10 minutes)));
        uint64 period = uint64(vm.envOr("PERIOD", uint256(1 days)));
        uint64 term = uint64(vm.envOr("LOAN_TERM", uint256(1 days)));
        uint64 maxPriceAge = uint64(vm.envOr("MAX_PRICE_AGE", uint256(1 days)));
        uint256 pool = vm.envOr("POOL", uint256(20_000e6));
        IPriceFeed feed = IPriceFeed(vm.envAddress("BNB_USD_FEED"));

        vm.startBroadcast();
        CoverPlans plans = new CoverPlans(IERC7984(CUSDC_MOCK), interval, period);
        CoverLoans loans = new CoverLoans(plans, feed, msg.sender, term, maxPriceAge);
        // Test dollars from the mock's open mint fill the lending pool.
        IMockUSDC usdc = IMockUSDC(IWrapper(CUSDC_MOCK).underlying());
        usdc.mint(msg.sender, pool);
        usdc.approve(address(loans), pool);
        loans.supply(pool);
        vm.stopBroadcast();

        console.log("CoverPlans", address(plans));
        console.log("CoverLoans", address(loans));
        console.log("0.1 BNB can borrow (6 decimals)", loans.limitFor(0.1 ether));
    }
}
