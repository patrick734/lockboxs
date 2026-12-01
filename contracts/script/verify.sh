#!/usr/bin/env bash
# Verifies Lockbox's contracts on the Elysium explorer (Blockscout).
#
#   OWNER=0x… ./script/verify.sh <vault> <token locker> <position locker>
# TREASURY, TOKEN_LOCK_FEE and POSITION_LOCK_FEE default to what the deploy script used (OWNER, 0.05 HYPE, 0.05 HYPE).
set -euo pipefail
cd "$(dirname "$0")/.."
VAULT=${1:?Usage: OWNER=0x… ./script/verify.sh <vault> <token locker> <position locker>}
TOKENS=${2:?}; POSITIONS=${3:?}
OWNER=${OWNER:?Set OWNER to the owner (the deployer by default)}
TREASURY=${TREASURY:-$OWNER}
PM=${POSITION_MANAGER:-0x1d1C51b9d07fD27d36412A2b66CC23D19Eb3E518}
V=(--chain 99901 --verifier blockscout --verifier-url https://elysium.kinetiq.xyz/api/ --watch)
forge verify-contract "$VAULT" src/LockFeeVault.sol:LockFeeVault "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address)' "$OWNER" "$TREASURY")"
forge verify-contract "$TOKENS" src/TokenLocker.sol:TokenLocker "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address,uint256)' "$OWNER" "$VAULT" "${TOKEN_LOCK_FEE:-50000000000000000}")"
forge verify-contract "$POSITIONS" src/PositionLocker.sol:PositionLocker "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address,address,uint256)' "$OWNER" "$PM" "$VAULT" "${POSITION_LOCK_FEE:-50000000000000000}")"
