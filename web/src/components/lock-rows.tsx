"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { isAddress, type Address } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { ELYSIUM } from "@/config/site";
import { explorerAddress, explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { explain, useNow, useReadyWallet } from "@/lib/hooks";
import { dateOf, day, feeTier, isVesting, pl, released, tl, until, type Meta, type PositionInfo, type PositionLock, type TokenLock } from "@/lib/locks";

type Act = (label: string, write: () => Promise<`0x${string}`>, done: string) => Promise<void>;

/** Runs one transaction with a status line; used by every action button on a lock. */
function useAct(onDone: () => void) {
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);
  const act: Act = async (label, write, done) => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy(`${label}: confirm in wallet…`);
      const hash = await write();
      setBusy(`${label}…`);
      await pc!.waitForTransactionReceipt({ hash });
      setMsg({ text: done, tx: hash });
      onDone();
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };
  return { act, busy, msg };
}

function Status({ msg }: { msg: { text: string; tx?: string } | null }) {
  if (!msg) return null;
  return (
    <p className="num mt-2 text-[12px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

function Bar({ done, total }: { done: bigint; total: bigint }) {
  const pct = total > 0n ? Number((done * 1000n) / total) / 10 : 0;
  return (
    <div className="mt-2 h-1.5 w-full bg-line">
      <div className="h-full bg-gold" style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

/** Extend / hand over controls, shown only to the lock's owner. */
function OwnerTools({ canExtend, onExtend, onGive, busy }: { canExtend: boolean; onExtend: (t: number) => void; onGive: (to: Address) => void; busy: boolean }) {
  const [open, setOpen] = useState<"extend" | "give" | null>(null);
  const [days, setDays] = useState(90);
  const [to, setTo] = useState("");
  return (
    <>
      {canExtend && (
        <button onClick={() => setOpen(open === "extend" ? null : "extend")} className="chip text-muted hover:text-text">
          Extend
        </button>
      )}
      <button onClick={() => setOpen(open === "give" ? null : "give")} className="chip text-muted hover:text-text">
        Hand over
      </button>
      {open === "extend" && (
        <span className="flex w-full flex-wrap items-center gap-2 pt-1">
          <span className="num text-[12px] text-muted">by</span>
          <input value={days} onChange={(e) => setDays(Number(e.target.value.replace(/\D/g, "")) || 0)} className="num h-8 w-20 border border-line bg-panel-2 px-2 text-[12px]" />
          <span className="num text-[12px] text-muted">more days</span>
          <button onClick={() => onExtend(days)} disabled={busy || days <= 0} className="btn h-8">
            Extend
          </button>
        </span>
      )}
      {open === "give" && (
        <span className="flex w-full flex-wrap items-center gap-2 pt-1">
          <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="new owner 0x…" className="num h-8 min-w-0 flex-1 border border-line bg-panel-2 px-2 text-[12px]" />
          <button onClick={() => isAddress(to) && onGive(to)} disabled={busy || !isAddress(to)} className="btn h-8">
            Hand over
          </button>
        </span>
      )}
    </>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="px-3.5 py-3">{children}</div>;
}

/** One token lock: amount, schedule, progress, and the owner's actions. */
export function TokenLockRow({ l, meta, me, onChange, showToken = true }: { l: TokenLock; meta?: Meta; me?: Address; onChange: () => void; showToken?: boolean }) {
  const now = useNow();
  const { writeContractAsync } = useWriteContract();
  const { act, busy, msg } = useAct(onChange);
  const d = meta?.decimals ?? 18;
  const sym = meta?.symbol ?? "…";
  const rel = released(l, now);
  const free = rel - l.withdrawn;
  const left = l.amount - l.withdrawn;
  const owner = !!me && me.toLowerCase() === l.owner.toLowerCase();
  const done = left === 0n;
  const vest = isVesting(l);
  return (
    <Row>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <b className="num text-[15px]">
            {fmt(l.amount, d)} <span className="text-gold">{sym}</span>
          </b>
          {showToken && (
            <Link href={`/token/${l.token}`} className="num text-[11.5px] text-sea hover:underline">
              {meta?.name || short(l.token)} →
            </Link>
          )}
          <span className="num text-[11.5px] text-dim">#{String(l.id)}</span>
        </span>
        <span className={`num text-[12px] ${done ? "text-muted" : now >= l.end ? "text-amber" : "text-gold"}`}>
          {done ? "fully withdrawn" : vest ? (now < l.cliff ? `cliff ${dateOf(l.cliff)}` : now >= l.end ? "fully vested" : "vesting") : until(l.end, now)}
        </span>
      </div>
      <p className="num mt-1 text-[11.5px] text-muted">
        {vest ? `Vests ${dateOf(l.start)} → ${dateOf(l.end)}${l.cliff > l.start ? `, cliff ${dateOf(l.cliff)}` : ""}` : `Unlocks ${dateOf(l.end)}`} · owner{" "}
        <a href={explorerAddress(l.owner)} target="_blank" rel="noreferrer" className="hover:text-sea">
          {short(l.owner)}
        </a>
        {owner && <span className="text-gold"> (you)</span>} · withdrawn {fmt(l.withdrawn, d)}
      </p>
      {vest && <Bar done={rel} total={l.amount} />}
      {owner && !done && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void act("Withdrawing", () => writeContractAsync({ ...tl, functionName: "withdraw", args: [l.id] }), `${fmt(free, d)} ${sym} sent to your wallet.`)}
            disabled={!!busy || free === 0n}
            className="btn btn-gold h-8"
          >
            {busy ?? (free > 0n ? `Withdraw ${fmt(free, d)}` : "Nothing to withdraw yet")}
          </button>
          <OwnerTools
            busy={!!busy}
            canExtend={!vest}
            onExtend={(n) => void act("Extending", () => writeContractAsync({ ...tl, functionName: "extend", args: [l.id, BigInt(Math.max(l.end, now) + n * day)] }), "Unlock date moved.")}
            onGive={(to) => void act("Handing over", () => writeContractAsync({ ...tl, functionName: "transferLock", args: [l.id, to] }), `The lock now belongs to ${short(to)}.`)}
          />
        </div>
      )}
      <Status msg={msg} />
    </Row>
  );
}

/** One position lock: the pool, the date, and the owner's actions (anyone can collect fees for the owner). */
export function PositionLockRow({ l, info, meta, me, onChange }: { l: PositionLock; info?: PositionInfo | null; meta: (t: string) => Meta | undefined; me?: Address; onChange: () => void }) {
  const now = useNow();
  const { writeContractAsync } = useWriteContract();
  const { act, busy, msg } = useAct(onChange);
  const owner = !!me && me.toLowerCase() === l.owner.toLowerCase();
  const pair = info ? `${meta(info.currency0)?.symbol ?? "…"} / ${meta(info.currency1)?.symbol ?? "…"}` : "…";
  return (
    <Row>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <b className="num text-[15px]">
            <span className="text-sea">LP</span> {pair}
          </b>
          <span className="num text-[11.5px] text-muted">
            position #{String(l.tokenId)}
            {info ? ` · ${feeTier(info.fee)}` : ""}
          </span>
        </span>
        <span className={`num text-[12px] ${l.withdrawn ? "text-muted" : now >= l.unlockAt ? "text-amber" : "text-gold"}`}>{l.withdrawn ? "withdrawn" : until(l.unlockAt, now)}</span>
      </div>
      <p className="num mt-1 text-[11.5px] text-muted">
        Unlocks {dateOf(l.unlockAt)} · owner{" "}
        <a href={explorerAddress(l.owner)} target="_blank" rel="noreferrer" className="hover:text-sea">
          {short(l.owner)}
        </a>
        {owner && <span className="text-gold"> (you)</span>}
      </p>
      {!l.withdrawn && (owner || me) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void act("Collecting fees", () => writeContractAsync({ ...pl, functionName: "collect", args: [l.id] }), "Fees sent to the lock's owner.")}
            disabled={!!busy}
            className="btn h-8"
          >
            {busy ?? "Collect fees"}
          </button>
          {owner && (
            <>
              <button
                onClick={() => void act("Withdrawing", () => writeContractAsync({ ...pl, functionName: "withdraw", args: [l.id] }), "The position is back in your wallet.")}
                disabled={!!busy || now < l.unlockAt}
                className="btn btn-gold h-8"
              >
                {now < l.unlockAt ? "Locked" : "Withdraw position"}
              </button>
              <OwnerTools
                busy={!!busy}
                canExtend
                onExtend={(n) => void act("Extending", () => writeContractAsync({ ...pl, functionName: "extend", args: [l.id, BigInt(Math.max(l.unlockAt, now) + n * day)] }), "Unlock date moved.")}
                onGive={(to) => void act("Handing over", () => writeContractAsync({ ...pl, functionName: "transferLock", args: [l.id, to] }), `The lock now belongs to ${short(to)}.`)}
              />
            </>
          )}
        </div>
      )}
      <Status msg={msg} />
    </Row>
  );
}
