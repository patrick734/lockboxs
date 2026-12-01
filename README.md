# Lockbox ($LOCK)

Locks and vesting on **Elysium mainnet** (chain 99901). Lock tokens until a date, vest them to a team over time, or
lock a Uniswap v4 liquidity position and keep collecting its trading fees. Every token gets a public page showing
what's locked, by whom and until when.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `TokenLocker`, `PositionLocker`, `LockFeeVault`, tests (incl. a fork test against Elysium's Uniswap v4), deploy and verify scripts |
| `web/` | Next.js site: lock / vest tokens, lock LP positions, my locks, recent locks, a public page per token, docs |
| `brand/` | Token image, X profile picture and banner |

## The contracts

- **TokenLocker** holds ERC-20s. A plain lock releases everything at its date; a vesting lock releases nothing before
  its cliff, then a straight-line share between start and end. Only the lock's owner withdraws what's released.
  Plain locks can only be extended; vesting schedules can't be changed. Owners can hand a lock to another wallet.
  Each lock records the amount actually received (fee-on-transfer tokens are locked at their real amount).
  `locksForToken`, `totalLocked`, `locksOf`, `getLock`, `withdrawable` make every lock readable on-chain.
- **PositionLocker** holds Uniswap v4 position NFTs (PositionManager `0x1d1C51b9…E518`) until a date. Their liquidity
  can't be removed; `collect` (callable by anyone) takes the earned fees to the lock's owner via a zero-liquidity
  decrease plus TAKE_PAIR. After the date the owner withdraws the NFT. Extend and hand over work as above.
- **LockFeeVault** collects the flat HYPE fee per lock (default 0.05 each, capped at 1); anyone can send it to the
  treasury.

The owner can change the two fees within their caps and the vault's treasury, nothing else. No one can take locked
tokens or positions out early.

## The site

Everything is read straight from the contracts in the browser: no server storage or API keys needed. `/token/<address>`
is the shareable "proof of lock" page for any token.

## Tests

```bash
cd contracts && npm install && forge test                                   # 8 unit tests incl. a fuzz test
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract Fork   # 2 tests on a fork of Elysium
cd ../web && npm install && npm run typecheck && npm run build
```

The fork test mints a real v4 position, trades against it, locks it, collects fees in both tokens with the liquidity
untouched, and withdraws it after the date. The site was also tested end to end on a local fork (lock, vest for
another wallet, LP lock, collect, withdraw after the date, token page).

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `TOKEN_LOCK_FEE`, `POSITION_LOCK_FEE` (wei).
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <token locker> <position locker>`.
3. **Fill in `web/src/config/site.ts`** (`tokenLocker`, `positionLocker`, `feeVault`) and put the site on Vercel
   (root `web`).
4. **After $LOCK launches**: set `addresses.token`.
