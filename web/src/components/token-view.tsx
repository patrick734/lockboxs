"use client";

import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { dateOf, tl, useMeta, useTokenLocks } from "@/lib/locks";
import { TokenLockRow } from "./lock-rows";
import { Stat } from "./ui";

/** A token's public lock page: how much of its supply is locked, until when, and by whom. */
export function TokenView({ token }: { token: Address }) {
  const { address } = useAccount();
  const now = useNow();
  const meta = useMeta([token])(token);
  const ids = useReadContract({ ...tl, functionName: "locksForToken", args: [token], query: { enabled: IS_LIVE, refetchInterval: 20_000 } });
  const total = useReadContract({ ...tl, functionName: "totalLocked", args: [token], query: { enabled: IS_LIVE, refetchInterval: 20_000 } }).data as bigint | undefined;
  const { locks, refetch, isLoading } = useTokenLocks((ids.data as bigint[] | undefined) ?? []);
  const d = meta?.decimals ?? 18;
  const active = locks.filter((l) => l.amount > l.withdrawn);
  const pct = total != null && meta?.totalSupply ? Number((total * 10000n) / meta.totalSupply) / 100 : null;
  const next = active.map((l) => l.end).filter((e) => e > now).sort((a, b) => a - b)[0];
  const sorted = [...[...active].sort((a, b) => a.end - b.end), ...locks.filter((l) => l.amount === l.withdrawn)];

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-[24px] font-semibold tracking-tight sm:text-[30px]">
            {meta?.name || "Token"} <span className="text-gold">{meta?.symbol ? `$${meta.symbol}` : ""}</span> locks
          </h1>
          <a href={explorerAddress(token)} target="_blank" rel="noreferrer" className="num text-[11.5px] text-sea hover:underline">
            {short(token)} ↗
          </a>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Locked now" accent="gold" value={total != null ? fmt(total, d) : "—"} sub={meta?.symbol || " "} />
          <Stat label="Of total supply" value={pct == null ? "—" : total! > 0n && pct < 0.01 ? "<0.01%" : `${pct.toFixed(2)}%`} />
          <Stat label="Active locks" value={IS_LIVE ? String(active.length) : "—"} sub={`${locks.length} ever`} />
          <Stat label="Next unlock" accent="sea" value={next ? dateOf(next) : "—"} />
        </div>
      </div>
      <div className="panel">
        {!IS_LIVE ? (
          <p className="p-5 text-sm text-muted">Locks show here once Lockbox is live.</p>
        ) : isLoading || ids.isLoading ? (
          <p className="p-5 text-sm text-muted">Loading…</p>
        ) : !locks.length ? (
          <p className="p-5 text-sm text-muted">No tokens of this kind are locked in Lockbox.</p>
        ) : (
          <div className="divide-y divide-line">
            {sorted.map((l) => (
              <TokenLockRow key={String(l.id)} l={l} meta={meta} me={address} onChange={() => void refetch()} showToken={false} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
