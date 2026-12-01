"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { formatUnits, isAddress, parseEventLogs, parseUnits, type Address } from "viem";
import { usePublicClient, useReadContracts, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi, tokenLockerAbi } from "@/lib/abis";
import { explorerTx } from "@/lib/chain";
import { amount as fmt } from "@/lib/format";
import { explain, useReadyWallet } from "@/lib/hooks";
import { dateOf, day, tl, useFees } from "@/lib/locks";
import { Section } from "./ui";

const input = "num h-11 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60";

/** Lock tokens until a date, or vest them with a cliff. */
export function LockTokens() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address, ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const { tokenFee } = useFees();
  const [token, setToken] = useState("");
  const [amt, setAmt] = useState("");
  const [mode, setMode] = useState<"lock" | "vest">("lock");
  const [days, setDays] = useState(180);
  const [date, setDate] = useState("");
  const [cliffDays, setCliffDays] = useState(30);
  const [vestDays, setVestDays] = useState(365);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string; token?: string } | null>(null);

  const valid = isAddress(token);
  const t = { address: token as Address, abi: erc20Abi, chainId: ELYSIUM.id } as const;
  const reads = useReadContracts({
    allowFailure: true,
    contracts: [
      { ...t, functionName: "symbol" },
      { ...t, functionName: "decimals" },
      { ...t, functionName: "balanceOf", args: [address ?? "0x0000000000000000000000000000000000000000"] },
    ],
    query: { enabled: valid, refetchInterval: 15_000 },
  });
  const symbol = reads.data?.[0]?.result as string | undefined;
  const decimals = reads.data?.[1]?.result as number | undefined;
  const balance = address ? (reads.data?.[2]?.result as bigint | undefined) : undefined;
  const notToken = valid && reads.isFetched && decimals == null;

  let wei: bigint | null = null;
  try {
    wei = decimals != null && amt ? parseUnits(amt, decimals) : null;
  } catch {
    wei = null;
  }
  const now = Math.floor(Date.now() / 1000);
  const unlockAt = date ? Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 1000) : now + days * day;
  const beneficiary = (isAddress(to) ? to : address) as Address | undefined;
  const short = balance != null && wei != null && wei > balance;
  const ready = IS_LIVE && wei != null && wei > 0n && !short && tokenFee != null && (to === "" || isAddress(to)) && !busy && (mode === "vest" ? vestDays > 0 && cliffDays <= vestDays : unlockAt > now);

  const submit = async () => {
    if (wei == null || tokenFee == null) return;
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      const owner = beneficiary ?? address!;
      const allowed = await pc!.readContract({ ...t, functionName: "allowance", args: [address!, tl.address] });
      if (allowed < wei) {
        setBusy(`Approve ${symbol} in your wallet…`);
        const h = await writeContractAsync({ ...t, functionName: "approve", args: [tl.address, wei] });
        setBusy("Approving…");
        await pc!.waitForTransactionReceipt({ hash: h });
      }
      setBusy("Confirm the lock in your wallet…");
      const start = BigInt(Math.floor(Date.now() / 1000) + 60);
      const hash =
        mode === "lock"
          ? await writeContractAsync({ ...tl, functionName: "lock", args: [token as Address, wei, BigInt(unlockAt), owner], value: tokenFee })
          : await writeContractAsync({
              ...tl,
              functionName: "vest",
              args: [token as Address, wei, start, start + BigInt(cliffDays * day), start + BigInt(vestDays * day), owner],
              value: tokenFee,
            });
      setBusy("Locking…");
      const r = await pc!.waitForTransactionReceipt({ hash });
      const ev = parseEventLogs({ abi: tokenLockerAbi, logs: r.logs, eventName: "Locked" })[0];
      setMsg({ text: `Locked ${fmt(ev?.args.amount ?? wei, decimals)} ${symbol}${mode === "vest" ? " on a vesting schedule" : ` until ${dateOf(unlockAt)}`}.`, tx: hash, token });
      setAmt("");
      await Promise.all([reads.refetch(), qc.invalidateQueries()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section id="lock" index="01" title="Lock or vest tokens">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <div>
            <span className="label">Token</span>
            <input value={token} onChange={(e) => (setToken(e.target.value.trim()), setMsg(null))} placeholder="token address 0x…" spellCheck={false} className={`${input} mt-2`} />
            <p className="num mt-1.5 text-[11.5px] text-muted">
              {notToken ? (
                <span className="text-amber">That isn&apos;t a token on Elysium.</span>
              ) : symbol ? (
                <>
                  {symbol}
                  {balance != null && <> · you hold {fmt(balance, decimals)}</>}
                </>
              ) : (
                "Paste the token's address."
              )}
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="label">Amount</span>
              {balance != null && decimals != null && (
                <button type="button" onClick={() => setAmt(formatUnits(balance, decimals))} className="chip text-sea">
                  Max
                </button>
              )}
            </div>
            <input value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.0" inputMode="decimal" className={`${input} mt-2`} />
            {short && <p className="num mt-1.5 text-[11.5px] text-amber">More than you hold.</p>}
          </div>
          <div>
            <span className="label">Owner · who can withdraw</span>
            <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder={address ? `you (${address.slice(0, 6)}…${address.slice(-4)}) · or another wallet 0x…` : "you · or another wallet 0x…"} spellCheck={false} className={`${input} mt-2`} />
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex gap-1.5">
            {(["lock", "vest"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`chip ${mode === m ? "border-gold/60 text-gold" : "text-muted"}`}>
                {m === "lock" ? "Lock until a date" : "Vest over time"}
              </button>
            ))}
          </div>
          {mode === "lock" ? (
            <div>
              <span className="label">Unlocks</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SITE.presets.map((d) => (
                  <button key={d} onClick={() => (setDays(d), setDate(""))} className={`chip ${!date && days === d ? "border-gold/60 text-gold" : "text-muted"}`}>
                    {d >= 365 ? `${d / 365}y` : `${d}d`}
                  </button>
                ))}
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="num h-[26px] border border-line bg-panel-2 px-2 text-[11.5px] text-muted" />
              </div>
              <p className="num mt-2 text-[12px] text-soft">Everything unlocks on {dateOf(unlockAt)} (00:00 UTC for a picked date).</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="label">Cliff (days)</span>
                <input value={cliffDays} onChange={(e) => setCliffDays(Number(e.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" className={`${input} mt-2`} />
              </label>
              <label>
                <span className="label">Vesting length (days)</span>
                <input value={vestDays} onChange={(e) => setVestDays(Number(e.target.value.replace(/\D/g, "")) || 0)} inputMode="numeric" className={`${input} mt-2`} />
              </label>
              <p className="num col-span-2 text-[12px] leading-relaxed text-soft">
                {cliffDays > vestDays
                  ? "The cliff can't be longer than the vesting."
                  : `Nothing for ${cliffDays} days, then ${vestDays ? Math.round((cliffDays / vestDays) * 100) : 0}% at once and the rest released every second until day ${vestDays} (${dateOf(now + vestDays * day)}).`}
              </p>
            </div>
          )}
          <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
            Fee: {tokenFee != null ? `${fmt(tokenFee)} HYPE per lock` : IS_LIVE ? "…" : "set at launch"}
            <br />
            Nobody can take tokens out early, including the team. {mode === "lock" ? "You can only move the date later." : "The schedule can't be changed."}
          </div>
          <button onClick={() => void submit()} disabled={!ready} className="btn btn-gold h-12 w-full">
            {busy ?? (IS_LIVE ? (mode === "lock" ? "Lock tokens" : "Start vesting") : "Opens at launch")}
          </button>
          {msg && (
            <p className="num text-[12.5px] text-soft">
              {msg.text}{" "}
              {msg.tx && (
                <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
                  tx ↗
                </a>
              )}{" "}
              {msg.token && (
                <Link href={`/token/${msg.token}`} className="text-gold hover:underline">
                  Share the token&apos;s lock page →
                </Link>
              )}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
