import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Lockbox does",
      body: (
        <p>
          Lockbox holds tokens or Uniswap v4 liquidity positions on Elysium (chain {ELYSIUM.id}) until a date, so a team can show its supply or liquidity can&apos;t be
          moved before then. Every token has a public page listing its locks, so anyone can check.
        </p>
      ),
    },
    {
      id: "lock",
      title: "Token locks",
      body: (
        <Bullets
          items={[
            <>Pick the token, the amount and the unlock date (a quick pick or a calendar date, 00:00 UTC). You approve the amount, then lock it.</>,
            <>Until the date, nobody can withdraw it. After it, only the lock&apos;s owner can, whenever they like.</>,
            <>The owner can move the date later (never earlier) and can hand the lock to another wallet.</>,
            <>The owner doesn&apos;t have to be you: you can lock tokens for a teammate or a multisig.</>,
          ]}
        />
      ),
    },
    {
      id: "vest",
      title: "Vesting",
      body: (
        <Bullets
          items={[
            <>A vesting lock starts a minute after you create it and runs for the length you choose. Before the cliff nothing is released; at the cliff, the share for the time so far is released at once; after that, a little more every second until everything is released at the end.</>,
            <>The owner withdraws whatever has been released, as often as they like.</>,
            <>A vesting schedule can&apos;t be changed by anyone once it&apos;s created.</>,
          ]}
        />
      ),
    },
    {
      id: "lp",
      title: "Liquidity (LP) locks",
      body: (
        <Bullets
          items={[
            <>
              Uniswap v4 liquidity positions are NFTs. Enter your position&apos;s ID, approve it, and pick an unlock date. The NFT moves into the position locker.
            </>,
            <>While it&apos;s locked, nobody can remove its liquidity. Its trading fees keep coming: press Collect fees (anyone can) and they go to the lock&apos;s owner in both tokens.</>,
            <>After the unlock date the owner takes the position back. The date can only be moved later, and the lock can be handed to another wallet.</>,
            <>Lockbox guarantees the position stays put. How the pool itself behaves (for example a pool with a hook) is up to that pool.</>,
          ]}
        />
      ),
    },
    {
      id: "check",
      title: "Checking a token",
      body: (
        <p>
          Paste a token&apos;s address in the box at the top of the home page. Its page shows how much is locked now, what share of the supply that is, each lock&apos;s owner and date,
          and how far each vesting lock has got. The numbers come straight from the contract.
        </p>
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: <p>Each lock costs a flat fee in HYPE. Fees go to the fee vault, which sends them only to the treasury. ${t} is Lockbox&apos;s token on Montra.</p>,
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Token locker", SITE.addresses.tokenLocker],
            ["Position locker", SITE.addresses.positionLocker],
            ["Fee vault", SITE.addresses.feeVault],
            ["Uniswap v4 PositionManager", SITE.addresses.positionManager],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          Read a token&apos;s locks with <span className="num">locksForToken(token)</span> and <span className="num">getLock(id)</span>, or the total with{" "}
          <span className="num">totalLocked(token)</span> on the token locker. On the position locker, <span className="num">lockOfPosition(tokenId)</span> says whether a
          position is locked and in which lock.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Lock tokens until a date, vest them over time, or lock Uniswap v4 liquidity and keep its fees. Anyone can check any token&apos;s locks.</p>}
      sections={sections}
    />
  );
}
