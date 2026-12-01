"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isAddress, type Address } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { explain, useReadyWallet } from "@/lib/hooks";
import { dateOf, day, feeTier, pl, pm, useFees, useMeta, usePositions } from "@/lib/locks";
import { Section } from "./ui";

const input = "num h-11 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60";

/** Lock a Uniswap v4 liquidity position (by its NFT id) and keep collecting its fees. */
export function LockPosition() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address, ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const { positionFee } = useFees();
  const [raw, setRaw] = useState("");
  const [days, setDays] = useState(365);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);

  const id = /^\d+$/.test(raw) ? BigInt(raw) : null;
  const ids = id != null ? [id] : [];
  const { info, refetch } = usePositions(ids);
  const p = id != null ? info(id) : undefined;
  const meta = useMeta(p ? [p.currency0, p.currency1] : []);
  const mine = !!p && !!address && p.owner?.toLowerCase() === address.toLowerCase();
  const unlockAt = Math.floor(Date.now() / 1000) + days * day;
  const ready = IS_LIVE && !!p && mine && p.liquidity > 0n && positionFee != null && (to === "" || isAddress(to)) && !busy;

  const submit = async () => {
    if (id == null || positionFee == null) return;
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      const approved = await pc!.readContract({ ...pm, functionName: "getApproved", args: [id] });
      if (approved.toLowerCase() !== pl.address.toLowerCase()) {
        setBusy("Approve the position in your wallet…");
        const h = await writeContractAsync({ ...pm, functionName: "approve", args: [pl.address, id] });
        setBusy("Approving…");
        await pc!.waitForTransactionReceipt({ hash: h });
      }
      setBusy("Confirm the lock in your wallet…");
      const owner = (isAddress(to) ? to : address) as Address;
      const hash = await writeContractAsync({ ...pl, functionName: "lock", args: [id, BigInt(unlockAt), owner], value: positionFee });
      setBusy("Locking…");
      await pc!.waitForTransactionReceipt({ hash });
      setMsg({ text: `Position #${id} is locked until ${dateOf(unlockAt)}. Collect its fees any time under My locks.`, tx: hash });
      await Promise.all([refetch(), qc.invalidateQueries()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  const pair = p ? `${meta(p.currency0)?.symbol ?? "…"} / ${meta(p.currency1)?.symbol ?? "…"}` : "";
  return (
    <Section id="lp" index="02" title="Lock a Uniswap v4 position">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <div>
            <span className="label">Position ID</span>
            <input value={raw} onChange={(e) => (setRaw(e.target.value.replace(/\D/g, "")), setMsg(null))} placeholder="e.g. 251026" inputMode="numeric" className={`${input} mt-2`} />
            <p className="num mt-1.5 text-[11.5px] leading-relaxed text-muted">
              The number of your liquidity position NFT (shown in the app you added liquidity with, or on the explorer under the &ldquo;Uniswap v4 Positions NFT&rdquo; token).
            </p>
          </div>
          {id != null && p === null && <p className="num text-[12.5px] text-amber">No position with that ID.</p>}
          {p && (
            <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b className="text-[15px]">{pair}</b>
                <span className="num text-[11.5px] text-muted">{feeTier(p.fee)}</span>
              </div>
              <p className="num mt-1.5 text-[12px] text-muted">
                {p.liquidity > 0n ? "Has liquidity" : "No liquidity"} · held by {p.owner ? short(p.owner) : "…"}
                {mine && <span className="text-gold"> (you)</span>}
              </p>
              {!mine && address && <p className="num mt-1.5 text-[12px] text-amber">Only the wallet holding this position can lock it.</p>}
              {p.liquidity === 0n && <p className="num mt-1.5 text-[12px] text-amber">This position has no liquidity.</p>}
            </div>
          )}
          <div>
            <span className="label">Owner · who gets the fees and the position back</span>
            <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="you · or another wallet 0x…" spellCheck={false} className={`${input} mt-2`} />
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <span className="label">Unlocks</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SITE.presets.map((d) => (
                <button key={d} onClick={() => setDays(d)} className={`chip ${days === d ? "border-gold/60 text-gold" : "text-muted"}`}>
                  {d >= 365 ? `${d / 365}y` : `${d}d`}
                </button>
              ))}
            </div>
            <p className="num mt-2 text-[12px] text-soft">The position comes back on {dateOf(unlockAt)}.</p>
          </div>
          <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
            Fee: {positionFee != null ? `${fmt(positionFee)} HYPE per lock` : IS_LIVE ? "…" : "set at launch"}
            <br />
            While it&apos;s locked, nobody can remove the liquidity. The trading fees it earns can be collected at any time and always go to the owner.
          </div>
          <button onClick={() => void submit()} disabled={!ready} className="btn btn-gold h-12 w-full">
            {busy ?? (IS_LIVE ? "Lock position" : "Opens at launch")}
          </button>
          {msg && (
            <p className="num text-[12.5px] text-soft">
              {msg.text}{" "}
              {msg.tx && (
                <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
                  tx ↗
                </a>
              )}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
