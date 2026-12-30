// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

/// @dev Puts Zama's cleartext test contracts on a running anvil node. Used by `local.sh`, skipped by `forge test`.
contract LocalStack is TestFhevm {
    function test_load() public {
        vm.skip(!vm.envOr("LOCAL_STACK", false));
        fhevm.createSelectFork(getFhevmChain("anvil"));
    }
}
