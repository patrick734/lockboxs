"use client";

import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { pl, tl, useMeta, usePositionLocks, usePositions, useTokenLocks } from "@/lib/locks";
import { PositionLockRow, TokenLockRow } from "./lock-rows";
import { Section } from "./ui";

/** Every lock the connected wallet owns, with withdraw / extend / hand over / collect. */
export function Mine() {
  const { address } = useAccount();
  const on = IS_LIVE && !!address;
  const tIds = useReadContract({ ...tl, functionName: "locksOf", args: [address!], query: { enabled: on, refetchInterval: 20_000 } });
  const pIds = useReadContract({ ...pl, functionName: "locksOf", args: [address!], query: { enabled: on, refetchInterval: 20_000 } });
  const t = useTokenLocks([...new Set((tIds.data as bigint[] | undefined) ?? [])]);
  const p = usePositionLocks([...new Set((pIds.data as bigint[] | undefined) ?? [])]);
  const me = address?.toLowerCase();
  const tokenLocks = t.locks.filter((l) => l.owner.toLowerCase() === me).reverse();
  const posLocks = p.locks.filter((l) => l.owner.toLowerCase() === me).reverse();
  const positions = usePositions(posLocks.map((l) => l.tokenId));
  const tokens = [...tokenLocks.map((l) => l.token), ...posLocks.flatMap((l) => {
    const i = positions.info(l.tokenId);
    return i ? [i.currency0, i.currency1] : [];
  })];
  const meta = useMeta(tokens);
  const refresh = () => {
    void tIds.refetch();
    void pIds.refetch();
    void t.refetch();
    void p.refetch();
  };
  const empty = !tokenLocks.length && !posLocks.length;
  return (
    <Section id="mine" index="03" title="My locks">
      {!IS_LIVE ? (
        <p className="text-sm text-muted">Your locks show here once Lockbox is live.</p>
      ) : !address ? (
        <p className="text-sm text-muted">Connect your wallet to see the locks you own.</p>
      ) : t.isLoading || p.isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : empty ? (
        <p className="text-sm text-muted">You don&apos;t own any locks yet.</p>
      ) : (
        <div className="divide-y divide-line border border-line">
          {tokenLocks.map((l) => (
            <TokenLockRow key={`t${l.id}`} l={l} meta={meta(l.token)} me={address} onChange={refresh} />
          ))}
          {posLocks.map((l) => (
            <PositionLockRow key={`p${l.id}`} l={l} info={positions.info(l.tokenId)} meta={meta} me={address} onChange={refresh} />
          ))}
        </div>
      )}
    </Section>
  );
}
