// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

contract SeedCoin is ERC20 {
    constructor(address to) ERC20("Seed Coin", "SEED") {
        _mint(to, 1e27);
    }
}

interface IPermit2 {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

interface IPosM {
    function nextTokenId() external view returns (uint256);
    function modifyLiquidities(bytes calldata unlockData, uint256 deadline) external payable;
}

/// For local testing on a fork of Elysium only: a test token, a HYPE pool for it, and one LP position owned by the caller.
contract Seed is Script {
    function run() external {
        IPoolManager poolManager = IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1);
        IPosM posm = IPosM(0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518);
        address permit2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
        vm.startBroadcast();
        SeedCoin coin = new SeedCoin(msg.sender);
        PoolKey memory key = PoolKey({currency0: Currency.wrap(address(0)), currency1: Currency.wrap(address(coin)), fee: 3000, tickSpacing: 60, hooks: IHooks(address(0))});
        poolManager.initialize(key, TickMath.getSqrtPriceAtTick(0));
        coin.approve(permit2, type(uint256).max);
        IPermit2(permit2).approve(address(coin), address(posm), type(uint160).max, type(uint48).max);
        uint256 tokenId = posm.nextTokenId();
        bytes memory actions = abi.encodePacked(uint8(0x02), uint8(0x0d), uint8(0x14));
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(key, int24(-600), int24(600), uint256(1e21), type(uint128).max, type(uint128).max, msg.sender, bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1);
        params[2] = abi.encode(key.currency0, msg.sender);
        posm.modifyLiquidities{value: 100 ether}(abi.encode(actions, params), block.timestamp + 600);
        vm.stopBroadcast();
        console2.log("SeedCoin:", address(coin));
        console2.log("Position:", tokenId);
    }
}
