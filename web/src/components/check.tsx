"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress } from "viem";

/** "Is this token's supply locked?": jumps to the token's public lock page. */
export function Check() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const ok = isAddress(q.trim());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) router.push(`/token/${q.trim()}`);
      }}
      className="mt-7 flex max-w-[760px] border border-line bg-panel focus-within:border-gold/60"
    >
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="check any token's locks · paste its address 0x…" spellCheck={false} className="num h-14 min-w-0 flex-1 bg-transparent px-4 text-[15px] outline-none" />
      <button disabled={!ok} className="btn btn-gold m-2 h-10">
        Check
      </button>
    </form>
  );
}
