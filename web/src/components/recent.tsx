"use client";

import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { pl, tl, useMeta, usePositionLocks, usePositions, useTokenLocks } from "@/lib/locks";
import { PositionLockRow, TokenLockRow } from "./lock-rows";
import { Section } from "./ui";

const lastIds = (count: bigint | undefined, n: number) => {
  const c = Number(count ?? 0n);
  return Array.from({ length: Math.min(c, n) }, (_, i) => BigInt(c - 1 - i));
};

/** The latest locks of both kinds, straight from the contracts. */
export function Recent() {
  const { address } = useAccount();
  const tc = useReadContract({ ...tl, functionName: "lockCount", query: { enabled: IS_LIVE, refetchInterval: 20_000 } });
  const pc = useReadContract({ ...pl, functionName: "lockCount", query: { enabled: IS_LIVE, refetchInterval: 20_000 } });
  const t = useTokenLocks(lastIds(tc.data as bigint | undefined, SITE.recentCount));
  const p = usePositionLocks(lastIds(pc.data as bigint | undefined, Math.ceil(SITE.recentCount / 2)));
  const positions = usePositions(p.locks.map((l) => l.tokenId));
  const meta = useMeta([...t.locks.map((l) => l.token), ...p.locks.flatMap((l) => {
    const i = positions.info(l.tokenId);
    return i ? [i.currency0, i.currency1] : [];
  })]);
  const refresh = () => {
    void t.refetch();
    void p.refetch();
  };
  const counts = tc.data != null ? `${String(tc.data)} token locks · ${String(pc.data ?? 0n)} LP locks` : "";
  return (
    <Section id="recent" index="04" title="Recent locks" right={<span className="num text-[11px] text-muted">{counts}</span>}>
      {!IS_LIVE ? (
        <p className="text-sm text-muted">New locks show here once Lockbox is live.</p>
      ) : !t.locks.length && !p.locks.length ? (
        <p className="text-sm text-muted">{tc.isLoading ? "Loading…" : "No locks yet."}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <span className="label">Tokens</span>
            <div className="mt-2 divide-y divide-line border border-line">
              {t.locks.length ? t.locks.map((l) => <TokenLockRow key={String(l.id)} l={l} meta={meta(l.token)} me={address} onChange={refresh} />) : <p className="p-3.5 text-sm text-muted">None yet.</p>}
            </div>
          </div>
          <div>
            <span className="label">Liquidity positions</span>
            <div className="mt-2 divide-y divide-line border border-line">
              {p.locks.length ? (
                p.locks.map((l) => <PositionLockRow key={String(l.id)} l={l} info={positions.info(l.tokenId)} meta={meta} me={address} onChange={refresh} />)
              ) : (
                <p className="p-3.5 text-sm text-muted">None yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
