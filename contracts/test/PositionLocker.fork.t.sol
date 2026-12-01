// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {LockFeeVault} from "../src/LockFeeVault.sol";
import {PositionLocker, IPositionManager} from "../src/PositionLocker.sol";

interface IPermit2 {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

interface IPM is IPositionManager {
    function nextTokenId() external view returns (uint256);
    function approve(address spender, uint256 id) external;
}

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {
        _mint(msg.sender, 1e30);
    }
}

/// Swaps on a native/token pool through the real PoolManager, to make a position earn fees.
contract Swapper is IUnlockCallback {
    IPoolManager immutable pm;
    PoolKey key;

    constructor(IPoolManager pm_, PoolKey memory key_) {
        pm = pm_;
        key = key_;
    }

    receive() external payable {}

    function swap(bool zeroForOne, uint256 amountIn) external {
        pm.unlock(abi.encode(zeroForOne, amountIn));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        (bool z, uint256 amountIn) = abi.decode(data, (bool, uint256));
        BalanceDelta d = pm.swap(
            key, SwapParams({zeroForOne: z, amountSpecified: -int256(amountIn), sqrtPriceLimitX96: z ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1}), ""
        );
        int128 a0 = d.amount0();
        int128 a1 = d.amount1();
        if (a0 < 0) pm.settle{value: uint128(-a0)}();
        if (a1 < 0) {
            pm.sync(key.currency1);
            ERC20(Currency.unwrap(key.currency1)).transfer(address(pm), uint128(-a1));
            pm.settle();
        }
        if (a0 > 0) pm.take(key.currency0, address(this), uint128(a0));
        if (a1 > 0) pm.take(key.currency1, address(this), uint128(a1));
        return "";
    }
}

/// Runs against Elysium's real Uniswap v4 contracts. Skipped unless ELYSIUM_RPC_URL is set.
contract PositionLockerForkTest is Test {
    IPoolManager constant POOL_MANAGER = IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1);
    IPM constant POSM = IPM(0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518);
    address constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    PositionLocker locker;
    LockFeeVault vault;
    Coin coin;
    PoolKey key;
    address dev = makeAddr("dev");
    bool noFork;

    function setUp() public {
        string memory rpc = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            noFork = true;
            return;
        }
        vm.createSelectFork(rpc);
        vault = new LockFeeVault(address(this), makeAddr("treasury"));
        locker = new PositionLocker(address(this), POSM, payable(address(vault)), 0.05 ether);
        coin = new Coin();
        key = PoolKey(Currency.wrap(address(0)), Currency.wrap(address(coin)), 3000, 60, IHooks(address(0)));
        POOL_MANAGER.initialize(key, TickMath.getSqrtPriceAtTick(0));
        coin.transfer(dev, 1e27);
        vm.deal(dev, 1_000 ether);
    }

    function _mint() internal returns (uint256 tokenId) {
        tokenId = POSM.nextTokenId();
        vm.startPrank(dev);
        coin.approve(PERMIT2, type(uint256).max);
        IPermit2(PERMIT2).approve(address(coin), address(POSM), type(uint160).max, type(uint48).max);
        bytes memory actions = abi.encodePacked(uint8(0x02), uint8(0x0d), uint8(0x14)); // MINT_POSITION, SETTLE_PAIR, SWEEP
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(key, int24(-600), int24(600), uint256(1e21), type(uint128).max, type(uint128).max, dev, bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1);
        params[2] = abi.encode(key.currency0, dev);
        POSM.modifyLiquidities{value: 200 ether}(abi.encode(actions, params), block.timestamp);
        vm.stopPrank();
        assertEq(POSM.ownerOf(tokenId), dev);
    }

    function _trade() internal {
        Swapper s = new Swapper(POOL_MANAGER, key);
        vm.deal(address(s), 10 ether);
        coin.transfer(address(s), 10 ether);
        s.swap(true, 5 ether); // HYPE in
        s.swap(false, 5 ether); // COIN in
    }

    function test_fork_lockCollectWithdraw() public {
        if (noFork) return;
        uint256 tokenId = _mint();
        uint128 liq = POSM.getPositionLiquidity(tokenId);

        vm.startPrank(dev);
        POSM.approve(address(locker), tokenId);
        uint64 at = uint64(block.timestamp + 90 days);
        uint256 id = locker.lock{value: 0.05 ether}(tokenId, at, dev);
        vm.stopPrank();
        assertEq(POSM.ownerOf(tokenId), address(locker));
        (bool locked, uint256 lid) = locker.lockOfPosition(tokenId);
        assertTrue(locked);
        assertEq(lid, id);

        _trade();
        uint256 h0 = dev.balance;
        uint256 c0 = coin.balanceOf(dev);
        vm.prank(makeAddr("anyone"));
        locker.collect(id); // anyone can trigger; fees go to the lock's owner
        assertGt(dev.balance, h0, "HYPE fees");
        assertGt(coin.balanceOf(dev), c0, "COIN fees");
        assertEq(POSM.getPositionLiquidity(tokenId), liq, "liquidity untouched");

        vm.prank(dev);
        vm.expectRevert(PositionLocker.StillLocked.selector);
        locker.withdraw(id);
        vm.warp(at);
        vm.prank(makeAddr("anyone"));
        vm.expectRevert(PositionLocker.NotLockOwner.selector);
        locker.withdraw(id);
        vm.prank(dev);
        locker.withdraw(id);
        assertEq(POSM.ownerOf(tokenId), dev);
        (locked,) = locker.lockOfPosition(tokenId);
        assertFalse(locked);
        assertEq(address(vault).balance, 0.05 ether);
    }

    function test_fork_onlyTheHolderCanLock_andTransferAndExtend() public {
        if (noFork) return;
        uint256 tokenId = _mint();
        vm.prank(makeAddr("thief"));
        vm.deal(makeAddr("thief"), 1 ether);
        vm.expectRevert();
        locker.lock{value: 0.05 ether}(tokenId, uint64(block.timestamp + 1 days), makeAddr("thief"));

        vm.startPrank(dev);
        POSM.approve(address(locker), tokenId);
        uint256 id = locker.lock{value: 0.05 ether}(tokenId, uint64(block.timestamp + 1 days), dev);
        vm.expectRevert(PositionLocker.BadLock.selector);
        locker.extend(id, uint64(block.timestamp + 1 hours));
        locker.extend(id, uint64(block.timestamp + 10 days));
        locker.transferLock(id, makeAddr("bob"));
        vm.stopPrank();
        vm.warp(block.timestamp + 10 days);
        vm.prank(makeAddr("bob"));
        locker.withdraw(id);
        assertEq(POSM.ownerOf(tokenId), makeAddr("bob"));
    }
}
