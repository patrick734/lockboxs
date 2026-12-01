import { Check } from "@/components/check";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { LockPosition } from "@/components/lock-position";
import { LockTokens } from "@/components/lock-tokens";
import { Mine } from "@/components/mine";
import { Recent } from "@/components/recent";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Locks and vesting on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Lock it. Vest it. <span className="text-gold">Let anyone check it.</span>
          </h1>
          <p className="mt-4 max-w-[680px] text-[15px] leading-relaxed text-soft">
            Lock tokens until a date, vest them to a team over time, or lock Uniswap v4 liquidity and keep collecting its fees. Every token gets a public page showing what&apos;s locked and
            until when.
          </p>
          <Check />
        </div>
        <LockTokens />
        <LockPosition />
        <Mine />
        <Recent />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
