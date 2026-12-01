import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAddress, isAddress } from "viem";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { TokenView } from "@/components/token-view";
import { SITE } from "@/config/site";

export const metadata: Metadata = { title: `Token locks · ${SITE.brand.name}` };

export default async function TokenPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) notFound();
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1000px] px-4 py-8 pb-16 sm:px-6">
        <TokenView token={getAddress(address)} />
      </main>
      <Footer />
    </div>
  );
}
