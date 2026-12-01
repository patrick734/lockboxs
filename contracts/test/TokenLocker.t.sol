// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {LockFeeVault} from "../src/LockFeeVault.sol";
import {TokenLocker} from "../src/TokenLocker.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {
        _mint(msg.sender, 1e30);
    }
}

/// Takes 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {
        _mint(msg.sender, 1e30);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 cut = value / 100;
            super._update(from, address(0xdead), cut);
            value -= cut;
        }
        super._update(from, to, value);
    }
}

contract TokenLockerTest is Test {
    LockFeeVault vault;
    TokenLocker locker;
    Coin coin;
    address owner = makeAddr("owner");
    address treasury = makeAddr("treasury");
    address dev = makeAddr("dev");
    address bob = makeAddr("bob");
    uint256 constant FEE = 0.05 ether;

    function setUp() public {
        vm.warp(1_800_000_000);
        vault = new LockFeeVault(owner, treasury);
        locker = new TokenLocker(owner, payable(address(vault)), FEE);
        coin = new Coin();
        coin.transfer(dev, 1e24);
        vm.deal(dev, 100 ether);
        vm.prank(dev);
        coin.approve(address(locker), type(uint256).max);
    }

    function _lock(uint256 amount, uint64 unlockAt) internal returns (uint256) {
        vm.prank(dev);
        return locker.lock{value: FEE}(address(coin), amount, unlockAt, dev);
    }

    function test_lock_holdsTokensUntilTheDate() public {
        uint64 at = uint64(block.timestamp + 30 days);
        uint256 id = _lock(1000 ether, at);
        assertEq(coin.balanceOf(address(locker)), 1000 ether);
        assertEq(locker.totalLocked(address(coin)), 1000 ether);
        assertEq(address(vault).balance, FEE);
        assertEq(locker.withdrawable(id), 0);

        vm.warp(at - 1);
        vm.prank(dev);
        vm.expectRevert(TokenLocker.NothingToWithdraw.selector);
        locker.withdraw(id);

        vm.warp(at);
        vm.prank(bob);
        vm.expectRevert(TokenLocker.NotLockOwner.selector);
        locker.withdraw(id);

        uint256 before = coin.balanceOf(dev);
        vm.prank(dev);
        locker.withdraw(id);
        assertEq(coin.balanceOf(dev) - before, 1000 ether);
        assertEq(locker.totalLocked(address(coin)), 0);
        vm.prank(dev);
        vm.expectRevert(TokenLocker.NothingToWithdraw.selector);
        locker.withdraw(id);
    }

    function test_vesting_cliffThenStraightLine() public {
        uint64 s = uint64(block.timestamp);
        vm.prank(dev);
        uint256 id = locker.vest{value: FEE}(address(coin), 1200 ether, s, s + 90 days, s + 360 days, bob);
        vm.warp(s + 89 days);
        assertEq(locker.withdrawable(id), 0);
        vm.warp(s + 90 days);
        assertEq(locker.withdrawable(id), 300 ether); // a quarter of the way
        vm.prank(bob);
        locker.withdraw(id);
        assertEq(coin.balanceOf(bob), 300 ether);
        vm.warp(s + 180 days);
        assertEq(locker.withdrawable(id), 300 ether);
        vm.warp(s + 400 days);
        vm.prank(bob);
        locker.withdraw(id);
        assertEq(coin.balanceOf(bob), 1200 ether);
        assertEq(coin.balanceOf(address(locker)), 0);
    }

    function test_extend_onlyLater_andOnlyPlainLocks() public {
        uint64 at = uint64(block.timestamp + 30 days);
        uint256 id = _lock(10 ether, at);
        vm.startPrank(dev);
        vm.expectRevert(TokenLocker.BadLock.selector);
        locker.extend(id, at - 1);
        locker.extend(id, at + 60 days);
        vm.stopPrank();
        vm.warp(at + 1);
        assertEq(locker.withdrawable(id), 0);
        TokenLocker.Lock memory l = locker.getLock(id);
        assertEq(l.end, at + 60 days);

        uint64 s = uint64(block.timestamp);
        vm.prank(dev);
        uint256 v = locker.vest{value: FEE}(address(coin), 10 ether, s, s, s + 10 days, dev);
        vm.prank(dev);
        vm.expectRevert(TokenLocker.NotPlainLock.selector);
        locker.extend(v, s + 20 days);
    }

    function test_transferLock_movesWhoCanWithdraw() public {
        uint64 at = uint64(block.timestamp + 1 days);
        uint256 id = _lock(5 ether, at);
        vm.prank(dev);
        locker.transferLock(id, bob);
        vm.warp(at);
        vm.prank(dev);
        vm.expectRevert(TokenLocker.NotLockOwner.selector);
        locker.withdraw(id);
        vm.prank(bob);
        locker.withdraw(id);
        assertEq(coin.balanceOf(bob), 5 ether);
        assertEq(locker.locksOf(bob).length, 1);
    }

    function test_feeOnTransferToken_locksWhatArrived() public {
        TaxCoin tax = new TaxCoin();
        tax.transfer(dev, 1000 ether); // dev receives 990
        vm.startPrank(dev);
        tax.approve(address(locker), type(uint256).max);
        uint256 id = locker.lock{value: FEE}(address(tax), 500 ether, uint64(block.timestamp + 1 days), dev);
        vm.stopPrank();
        assertEq(locker.getLock(id).amount, 495 ether);
        assertEq(tax.balanceOf(address(locker)), 495 ether);
        vm.warp(block.timestamp + 1 days);
        vm.prank(dev);
        locker.withdraw(id); // never more than it holds
        assertEq(tax.balanceOf(address(locker)), 0);
    }

    function test_checks() public {
        vm.startPrank(dev);
        vm.expectRevert(abi.encodeWithSelector(TokenLocker.WrongFee.selector, FEE));
        locker.lock(address(coin), 1, uint64(block.timestamp + 1), dev);
        vm.expectRevert(TokenLocker.BadLock.selector);
        locker.lock{value: FEE}(address(coin), 1, uint64(block.timestamp), dev); // not in the future
        vm.expectRevert(TokenLocker.BadLock.selector);
        locker.lock{value: FEE}(address(coin), 0, uint64(block.timestamp + 1), dev);
        vm.expectRevert(TokenLocker.BadLock.selector);
        locker.lock{value: FEE}(address(coin), 1, uint64(block.timestamp + 21 * 365 days), dev);
        vm.expectRevert(TokenLocker.BadLock.selector);
        locker.vest{value: FEE}(address(coin), 1, uint64(block.timestamp), uint64(block.timestamp + 10), uint64(block.timestamp + 5), dev); // cliff after end
        vm.stopPrank();
        assertEq(locker.lockCount(), 0);
    }

    function test_listsAndFees() public {
        _lock(1 ether, uint64(block.timestamp + 1 days));
        _lock(2 ether, uint64(block.timestamp + 2 days));
        assertEq(locker.locksForToken(address(coin)).length, 2);
        assertEq(locker.locksOf(dev).length, 2);
        vault.withdraw();
        assertEq(treasury.balance, 2 * FEE);
        vm.prank(owner);
        vm.expectRevert(TokenLocker.InvalidConfig.selector);
        locker.setFee(1.1 ether);
        vm.expectRevert();
        locker.setFee(0);
        vm.prank(owner);
        locker.setFee(0);
        vm.prank(dev);
        locker.lock(address(coin), 1 ether, uint64(block.timestamp + 1 days), dev);
    }

    function testFuzz_vestingNeverReleasesMoreThanLocked(uint96 amount, uint32 dt1, uint32 dt2) public {
        amount = uint96(bound(amount, 1, 1e24));
        uint64 s = uint64(block.timestamp);
        vm.prank(dev);
        uint256 id = locker.vest{value: FEE}(address(coin), amount, s, s + 7 days, s + 365 days, dev);
        vm.warp(s + bound(dt1, 0, 400 days));
        if (locker.withdrawable(id) > 0) {
            vm.prank(dev);
            locker.withdraw(id);
        }
        vm.warp(block.timestamp + bound(dt2, 0, 400 days));
        if (locker.withdrawable(id) > 0) {
            vm.prank(dev);
            locker.withdraw(id);
        }
        TokenLocker.Lock memory l = locker.getLock(id);
        assertLe(l.withdrawn, l.amount);
        assertEq(coin.balanceOf(address(locker)), l.amount - l.withdrawn);
    }
}
