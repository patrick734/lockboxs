// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title TokenLocker
 * @notice Locks ERC-20 tokens until a date, or releases them gradually (vesting). A plain lock releases everything at
 *         `end`; a vesting lock releases nothing before `cliff` and then a straight-line share of the amount between
 *         `start` and `end`. Only the lock's owner can withdraw what has been released. Nobody, including the
 *         contract's owner, can take tokens out early or shorten a lock: a plain lock can only be extended, and a
 *         vesting schedule can't be changed at all.
 *
 *         Each lock records the amount the contract actually received, so tokens that take a fee on transfer are
 *         locked at their real amount. A flat fee in HYPE per lock goes to the fee vault; the contract's owner can
 *         change it (at most `MAX_FEE`) and nothing else.
 */
contract TokenLocker is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_FEE = 1 ether;
    /// @notice Locks can end at most this far in the future.
    uint256 public constant MAX_DURATION = 20 * 365 days;

    struct Lock {
        address token;
        uint64 start;
        uint64 cliff;
        uint64 end;
        address owner;
        uint256 amount;
        uint256 withdrawn;
    }

    address payable public immutable feeVault;
    uint256 public fee;
    Lock[] private _locks;
    mapping(address token => uint256[]) private _byToken;
    mapping(address owner => uint256[]) private _byOwner;
    /// @notice Tokens of each kind still held in locks.
    mapping(address token => uint256) public totalLocked;

    event Locked(uint256 indexed id, address indexed token, address indexed owner, uint256 amount, uint64 start, uint64 cliff, uint64 end);
    event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount);
    event Extended(uint256 indexed id, uint64 end);
    event LockTransferred(uint256 indexed id, address indexed from, address indexed to);
    event FeeSet(uint256 fee);

    error InvalidConfig();
    error BadLock();
    error WrongFee(uint256 fee);
    error NotLockOwner();
    error NothingToWithdraw();
    error NotPlainLock();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint256 fee_) Ownable(owner_) {
        if (feeVault_ == address(0) || fee_ > MAX_FEE) revert InvalidConfig();
        feeVault = feeVault_;
        fee = fee_;
        emit FeeSet(fee_);
    }

    // ------------------------------------------------------------------ create

    /// @notice Locks `amount` of `token` for `owner_` until `unlockAt`. Approve the amount first and send the fee.
    function lock(address token, uint256 amount, uint64 unlockAt, address owner_) external payable returns (uint256 id) {
        return _create(token, amount, unlockAt, unlockAt, unlockAt, owner_);
    }

    /**
     * @notice Vests `amount` of `token` for `owner_`: nothing before `cliff`, then released in a straight line from
     *         `start` to `end` (everything at `end`). Approve the amount first and send the fee.
     */
    function vest(address token, uint256 amount, uint64 start, uint64 cliff, uint64 end, address owner_) external payable returns (uint256 id) {
        if (start >= end) revert BadLock();
        return _create(token, amount, start, cliff, end, owner_);
    }

    function _create(address token, uint256 amount, uint64 start, uint64 cliff, uint64 end, address owner_) private nonReentrant returns (uint256 id) {
        if (msg.value != fee) revert WrongFee(fee);
        if (token == address(0) || owner_ == address(0) || amount == 0) revert BadLock();
        if (start > cliff || cliff > end || end <= block.timestamp || end > block.timestamp + MAX_DURATION) revert BadLock();

        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - before;
        if (received == 0) revert BadLock();

        id = _locks.length;
        _locks.push(Lock({token: token, start: start, cliff: cliff, end: end, owner: owner_, amount: received, withdrawn: 0}));
        _byToken[token].push(id);
        _byOwner[owner_].push(id);
        totalLocked[token] += received;
        _payFee();
        emit Locked(id, token, owner_, received, start, cliff, end);
    }

    // ------------------------------------------------------------------ manage

    /// @notice Sends the lock's owner everything released so far that they haven't withdrawn.
    function withdraw(uint256 id) external nonReentrant {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
        uint256 amount = _released(l) - l.withdrawn;
        if (amount == 0) revert NothingToWithdraw();
        l.withdrawn += amount;
        totalLocked[l.token] -= amount;
        IERC20(l.token).safeTransfer(l.owner, amount);
        emit Withdrawn(id, l.owner, amount);
    }

    /// @notice Moves a plain lock's unlock date later. Vesting schedules can't be changed.
    function extend(uint256 id, uint64 newEnd) external {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
        if (l.start != l.end) revert NotPlainLock();
        if (newEnd <= l.end || newEnd > block.timestamp + MAX_DURATION) revert BadLock();
        l.start = newEnd;
        l.cliff = newEnd;
        l.end = newEnd;
        emit Extended(id, newEnd);
    }

    /// @notice Hands the lock (and everything it will release) to another wallet.
    function transferLock(uint256 id, address to) external {
        Lock storage l = _locks[id];
        if (msg.sender != l.owner) revert NotLockOwner();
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

    /// @notice Released so far (withdrawn or not).
    function released(uint256 id) external view returns (uint256) {
        return _released(_locks[id]);
    }

    /// @notice What the owner can withdraw right now.
    function withdrawable(uint256 id) external view returns (uint256) {
        Lock storage l = _locks[id];
        return _released(l) - l.withdrawn;
    }

    /// @notice Every lock ever made for `token` (some may be fully withdrawn).
    function locksForToken(address token) external view returns (uint256[] memory) {
        return _byToken[token];
    }

    /// @notice Locks `owner_` has held; check `getLock(id).owner`, since a lock may have been handed on since.
    function locksOf(address owner_) external view returns (uint256[] memory) {
        return _byOwner[owner_];
    }

    // ------------------------------------------------------------------ owner

    function setFee(uint256 f) external onlyOwner {
        if (f > MAX_FEE) revert InvalidConfig();
        fee = f;
        emit FeeSet(f);
    }

    // ------------------------------------------------------------------ internal

    function _released(Lock storage l) private view returns (uint256) {
        if (block.timestamp >= l.end) return l.amount;
        if (block.timestamp < l.cliff) return 0;
        return (l.amount * (block.timestamp - l.start)) / (l.end - l.start);
    }

    function _payFee() private {
        if (msg.value == 0) return;
        (bool ok,) = feeVault.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
    }
}
