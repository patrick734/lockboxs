"use client";

import type { Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi, positionLockerAbi, positionManagerAbi, tokenLockerAbi } from "./abis";

export const ZERO = "0x0000000000000000000000000000000000000000" as Address;
export const tl = { address: SITE.addresses.tokenLocker as Address, abi: tokenLockerAbi, chainId: ELYSIUM.id } as const;
export const pl = { address: SITE.addresses.positionLocker as Address, abi: positionLockerAbi, chainId: ELYSIUM.id } as const;
export const pm = { address: SITE.addresses.positionManager, abi: positionManagerAbi, chainId: ELYSIUM.id } as const;

export type TokenLock = { id: bigint; token: Address; start: number; cliff: number; end: number; owner: Address; amount: bigint; withdrawn: bigint };
export type PositionLock = { id: bigint; tokenId: bigint; owner: Address; unlockAt: number; withdrawn: boolean };
export type Meta = { symbol: string; name: string; decimals: number; totalSupply?: bigint };

/** Released so far, the same formula the contract uses. */
export function released(l: TokenLock, now: number): bigint {
  if (now >= l.end) return l.amount;
  if (now < l.cliff) return 0n;
  return (l.amount * BigInt(now - l.start)) / BigInt(l.end - l.start);
}

export const isVesting = (l: TokenLock) => l.start !== l.end;

/** Reads token locks by id. */
export function useTokenLocks(ids: readonly bigint[] | undefined) {
  const q = useReadContracts({
    allowFailure: false,
    contracts: (ids ?? []).map((id) => ({ ...tl, functionName: "getLock" as const, args: [id] as const })),
    query: { enabled: IS_LIVE && !!ids?.length, refetchInterval: 20_000 },
  });
  const locks: TokenLock[] = (q.data ?? []).map((r, i) => {
    const l = r as { token: Address; start: bigint; cliff: bigint; end: bigint; owner: Address; amount: bigint; withdrawn: bigint };
    return { id: ids![i], token: l.token, start: Number(l.start), cliff: Number(l.cliff), end: Number(l.end), owner: l.owner, amount: l.amount, withdrawn: l.withdrawn };
  });
  return { locks, refetch: q.refetch, isLoading: q.isLoading && !!ids?.length };
}

/** Reads position locks by id. */
export function usePositionLocks(ids: readonly bigint[] | undefined) {
  const q = useReadContracts({
    allowFailure: false,
    contracts: (ids ?? []).map((id) => ({ ...pl, functionName: "getLock" as const, args: [id] as const })),
    query: { enabled: IS_LIVE && !!ids?.length, refetchInterval: 20_000 },
  });
  const locks: PositionLock[] = (q.data ?? []).map((r, i) => {
    const l = r as { tokenId: bigint; owner: Address; unlockAt: bigint; withdrawn: boolean };
    return { id: ids![i], tokenId: l.tokenId, owner: l.owner, unlockAt: Number(l.unlockAt), withdrawn: l.withdrawn };
  });
  return { locks, refetch: q.refetch, isLoading: q.isLoading && !!ids?.length };
}

/** Symbol, name, decimals and supply of each token (HYPE for address 0). */
export function useMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== ZERO) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) =>
      (["symbol", "name", "decimals", "totalSupply"] as const).map((functionName) => ({ address, abi: erc20Abi, functionName, chainId: ELYSIUM.id })),
    ),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  const meta: Record<string, Meta> = { [ZERO]: { symbol: "HYPE", name: "HYPE", decimals: 18 } };
  list.forEach((t, i) => {
    const r = q.data?.slice(i * 4, i * 4 + 4);
    if (!r) return;
    meta[t] = {
      symbol: (r[0]?.result as string) ?? "?",
      name: (r[1]?.result as string) ?? "",
      decimals: Number(r[2]?.result ?? 18),
      totalSupply: r[3]?.result as bigint | undefined,
    };
  });
  return (t: string): Meta | undefined => meta[t.toLowerCase()];
}

export type PositionInfo = { currency0: Address; currency1: Address; fee: number; hooks: Address; liquidity: bigint; owner?: Address };

/** Pool and liquidity of each position NFT. */
export function usePositions(tokenIds: readonly bigint[]) {
  const q = useReadContracts({
    allowFailure: true,
    contracts: tokenIds.flatMap((id) => [
      { ...pm, functionName: "getPoolAndPositionInfo" as const, args: [id] as const },
      { ...pm, functionName: "getPositionLiquidity" as const, args: [id] as const },
      { ...pm, functionName: "ownerOf" as const, args: [id] as const },
    ]),
    query: { enabled: tokenIds.length > 0, refetchInterval: 20_000 },
  });
  const out: Record<string, PositionInfo | null> = {};
  tokenIds.forEach((id, i) => {
    const info = q.data?.[i * 3]?.result as readonly [{ currency0: Address; currency1: Address; fee: number; hooks: Address }, bigint] | undefined;
    const liq = q.data?.[i * 3 + 1]?.result as bigint | undefined;
    const owner = q.data?.[i * 3 + 2]?.result as Address | undefined;
    if (!q.data) return;
    // A position id that was never minted has an empty pool key.
    out[String(id)] = info && info[0].currency1 !== ZERO ? { ...info[0], liquidity: liq ?? 0n, owner } : null;
  });
  return { info: (id: bigint) => out[String(id)], loading: q.isLoading, refetch: q.refetch };
}

/** The lock fees, in HYPE. */
export function useFees() {
  const a = useReadContract({ ...tl, functionName: "fee", query: { enabled: IS_LIVE } }).data as bigint | undefined;
  const b = useReadContract({ ...pl, functionName: "fee", query: { enabled: IS_LIVE } }).data as bigint | undefined;
  return { tokenFee: a, positionFee: b };
}

export const day = 86400;
export const dateOf = (t: number) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : "—");
export const dateTimeOf = (t: number) => (t ? `${new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : "—");

export function until(t: number, now: number) {
  const s = t - now;
  if (s <= 0) return "unlocked";
  const d = Math.floor(s / day);
  if (d >= 365) return `${(d / 365).toFixed(1)}y left`;
  if (d > 0) return `${d}d left`;
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}h left` : `${Math.ceil(s / 60)}m left`;
}

export const feeTier = (fee: number) => (fee === 8388608 ? "dynamic fee" : `${fee / 10000}%`);
