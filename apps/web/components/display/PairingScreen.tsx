"use client";

import { useState } from "react";

/** Shown when the TV has no (valid) pairing token: explains how to pair and accepts a pasted link or token. */
export default function PairingScreen({ reason, venueName, onPair }: { reason: string | null; venueName: string | null; onPair: (token: string) => void }) {
  const [value, setValue] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw) return;
    let token = raw;
    try {
      const url = new URL(raw);
      token = url.searchParams.get("token") ?? url.searchParams.get("displayToken") ?? raw;
    } catch {
      /* not a URL - treat as the bare token */
    }
    onPair(token);
  }

  return (
    <div className="absolute inset-0 z-[70] flex items-center justify-center bg-black p-8">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--venue-accent)_14%,transparent),transparent_60%)]" />
      <div className="relative w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.03] p-10 shadow-2xl backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.4em] text-(--venue-accent)">Display setup</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-white">Pair this screen</h1>
        <p className="mt-3 text-white/55">
          {venueName ? `Connect this TV to ${venueName}. ` : ""}A venue admin can open <span className="text-white/80">Admin → Displays</span> and launch
          the display&rsquo;s pairing link on this screen, or paste the link or token here.
        </p>
        {reason && <p className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-4 py-3 text-sm text-rose-200">{reason}</p>}
        <form onSubmit={submit} className="mt-6 flex gap-2">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Pairing link or token"
            className="flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-white outline-none transition focus:border-(--venue-accent)/60 focus:ring-2 focus:ring-(--venue-accent)/20"
          />
          <button type="submit" className="rounded-xl bg-(--venue-accent) px-5 font-semibold text-black transition hover:brightness-110 active:scale-[0.98]">
            Pair
          </button>
        </form>
      </div>
    </div>
  );
}
