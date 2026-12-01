// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {LockFeeVault} from "../src/LockFeeVault.sol";
import {TokenLocker} from "../src/TokenLocker.sol";
import {PositionLocker, IPositionManager} from "../src/PositionLocker.sol";

/**
 * Deploys Lockbox on Elysium mainnet: the fee vault, the token locker and the Uniswap v4 position locker. Fees default
 * to 0.05 HYPE per lock.
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    /// Uniswap v4 PositionManager on Elysium.
    address constant POSITION_MANAGER = 0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518;

    function run() external returns (LockFeeVault vault, TokenLocker tokens, PositionLocker positions) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) revert("Not Elysium mainnet (chain 99901)");
        address pm = vm.envOr("POSITION_MANAGER", POSITION_MANAGER);
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new LockFeeVault(owner, treasury);
        tokens = new TokenLocker(owner, payable(address(vault)), vm.envOr("TOKEN_LOCK_FEE", uint256(0.05 ether)));
        positions = new PositionLocker(owner, IPositionManager(pm), payable(address(vault)), vm.envOr("POSITION_LOCK_FEE", uint256(0.05 ether)));
        vm.stopBroadcast();
        console2.log("LockFeeVault:  ", address(vault));
        console2.log("TokenLocker:   ", address(tokens));
        console2.log("PositionLocker:", address(positions));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
