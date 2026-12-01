"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Token locker (locks & vesting)", a.tokenLocker],
    ["Position locker (Uniswap v4 LP)", a.positionLocker],
    ["Fee vault", a.feeVault],
    ["Uniswap v4 PositionManager", a.positionManager],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Nobody can take locked tokens or positions out early: not the owner, not the team. A plain lock's date can only be moved later; a vesting schedule can't be changed at all.",
    "Only the lock's owner can withdraw. An owner can hand a lock to another wallet, which then gets everything it releases.",
    "A locked position's liquidity can't be removed. Its trading fees can be collected at any time (anyone can trigger it) and always go to the lock's owner.",
    "Each lock records what actually arrived, so tokens with a transfer tax are locked at their real amount.",
    "The team can change the flat lock fees (each capped at 1 HYPE) and nothing else. Fees go to the fee vault, and from there only to the treasury.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
