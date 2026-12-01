// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";

/// @dev The parts of Uniswap v4's PositionManager the locker uses.
interface IPositionManager {
    function transferFrom(address from, address to, uint256 id) external;
    function ownerOf(uint256 id) external view returns (address);
    function modifyLiquidities(bytes calldata unlockData, uint256 deadline) external payable;
    function getPoolAndPositionInfo(uint256 tokenId) external view returns (PoolKey memory, uint256);
    function getPositionLiquidity(uint256 tokenId) external view returns (uint128);
}

/**
 * @title PositionLocker
 * @notice Locks Uniswap v4 liquidity positions (the PositionManager's NFTs) until a date. While a position is locked
 *         its liquidity can't be removed by anyone, but the trading fees it earns can be collected at any time and
 *         always go to the lock's owner. After the unlock date the owner takes the position back.
 *
 *         The locker only ever calls the PositionManager to collect fees (a zero-liquidity decrease followed by taking
 *         both currencies to the lock's owner) and to hand the NFT back. A flat fee in HYPE per lock goes to the fee
 *         vault; the contract's owner can change it (at most `MAX_FEE`) and nothing else.
 */
contract PositionLocker is Ownable2Step, ReentrancyGuard {
    uint256 public constant MAX_FEE = 1 ether;
    uint256 public constant MAX_DURATION = 20 * 365 days;

    // Uniswap v4 periphery action codes.
    uint8 internal constant DECREASE_LIQUIDITY = 0x01;
    uint8 internal constant TAKE_PAIR = 0x11;

    struct Lock {
        uint256 tokenId;
        address owner;
        uint64 unlockAt;
        bool withdrawn;
    }

    IPositionManager public immutable positionManager;
    address payable public immutable feeVault;
    uint256 public fee;
    Lock[] private _locks;
    mapping(address owner => uint256[]) private _byOwner;
    /// @notice The lock id holding a position NFT, plus one (0 = not locked here).
    mapping(uint256 tokenId => uint256) private _lockOf;

    event Locked(uint256 indexed id, uint256 indexed tokenId, address indexed owner, uint64 unlockAt);
    event FeesCollected(uint256 indexed id, address indexed owner);
    event Withdrawn(uint256 indexed id, uint256 indexed tokenId, address indexed owner);
    event Extended(uint256 indexed id, uint64 unlockAt);
    event LockTransferred(uint256 indexed id, address indexed from, address indexed to);
    event FeeSet(uint256 fee);

    error InvalidConfig();
    error BadLock();
    error WrongFee(uint256 fee);
    error NotLockOwner();
    error StillLocked();
    error AlreadyWithdrawn();
    error TransferFailed();

    constructor(address owner_, IPositionManager positionManager_, address payable feeVault_, uint256 fee_) Ownable(owner_) {
        if (address(positionManager_) == address(0) || feeVault_ == address(0) || fee_ > MAX_FEE) revert InvalidConfig();
        positionManager = positionManager_;
        feeVault = feeVault_;
        fee = fee_;
        emit FeeSet(fee_);
    }

    /// @notice Locks position `tokenId` for `owner_` until `unlockAt`. Approve this contract on the NFT and send the fee.
    function lock(uint256 tokenId, uint64 unlockAt, address owner_) external payable nonReentrant returns (uint256 id) {
        if (msg.value != fee) revert WrongFee(fee);
        if (owner_ == address(0) || unlockAt <= block.timestamp || unlockAt > block.timestamp + MAX_DURATION) revert BadLock();
        positionManager.transferFrom(msg.sender, address(this), tokenId);
        id = _locks.length;
        _locks.push(Lock({tokenId: tokenId, owner: owner_, unlockAt: unlockAt, withdrawn: false}));
        _byOwner[owner_].push(id);
        _lockOf[tokenId] = id + 1;
        if (msg.value != 0) {
            (bool ok,) = feeVault.call{value: msg.value}("");
            if (!ok) revert TransferFailed();
        }
        emit Locked(id, tokenId, owner_, unlockAt);
    }

    /// @notice Collects the position's trading fees to the lock's owner. Anyone can trigger it.
    function collect(uint256 id) external nonReentrant {
        Lock storage l = _locks[id];
        if (l.withdrawn) revert AlreadyWithdrawn();
        (PoolKey memory key,) = positionManager.getPoolAndPositionInfo(l.tokenId);
        bytes memory actions = abi.encodePacked(DECREASE_LIQUIDITY, TAKE_PAIR);
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(l.tokenId, uint256(0), uint128(0), uint128(0), bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1, l.owner);
        positionManager.modifyLiquidities(abi.encode(actions, params), block.timestamp);
        emit FeesCollected(id, l.owner);
    }

    /// @notice After the unlock date, sends the position back to the lock's owner.
    function withdraw(uint256 id) external nonReentrant {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (block.timestamp < l.unlockAt) revert StillLocked();
        l.withdrawn = true;
        delete _lockOf[l.tokenId];
        positionManager.transferFrom(address(this), l.owner, l.tokenId);
        emit Withdrawn(id, l.tokenId, l.owner);
    }

    function extend(uint256 id, uint64 newUnlockAt) external {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (newUnlockAt <= l.unlockAt || newUnlockAt > block.timestamp + MAX_DURATION) revert BadLock();
        l.unlockAt = newUnlockAt;
        emit Extended(id, newUnlockAt);
    }

    function transferLock(uint256 id, address to) external {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (to == address(0) || to == l.owner) revert BadLock();
        l.owner = to;
        _byOwner[to].push(id);
        emit LockTransferred(id, msg.sender, to);
    }

    // ------------------------------------------------------------------ views

    function lockCount() external view returns (uint256) {
        return _locks.length;
    }

    function getLock(uint256 id) external view returns (Lock memory) {
        return _locks[id];
    }

    /// @notice Locks `owner_` has held; check `getLock(id).owner`, since a lock may have been handed on since.
    function locksOf(address owner_) external view returns (uint256[] memory) {
        return _byOwner[owner_];
    }

    /// @notice Whether a position is locked here right now, and in which lock.
    function lockOfPosition(uint256 tokenId) external view returns (bool locked, uint256 id) {
        uint256 v = _lockOf[tokenId];
        return (v != 0, v == 0 ? 0 : v - 1);
    }

    function setFee(uint256 f) external onlyOwner {
        if (f > MAX_FEE) revert InvalidConfig();
        fee = f;
        emit FeeSet(f);
    }
}
