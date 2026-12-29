// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {CoverPlans} from "../src/CoverPlans.sol";

/// @notice Deploys to BNB Smart Chain testnet with Zama's cUSDCMock. Defaults are the public testnet settings.
///         The product settings are a check every day and a 30-day month.
contract DeployCoverPlans is Script {
    address constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external {
        require(block.chainid == 97, "BSC testnet only");
        uint64 interval = uint64(vm.envOr("CHECK_INTERVAL", uint256(10 minutes)));
        uint64 period = uint64(vm.envOr("PERIOD", uint256(1 days)));
        vm.startBroadcast();
        CoverPlans app = new CoverPlans(IERC7984(CUSDC_MOCK), interval, period);
        vm.stopBroadcast();
        console.log("CoverPlans", address(app));
    }
}
