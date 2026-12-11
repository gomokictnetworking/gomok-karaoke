"use client";

import { useEffect, useState } from "react";
import { votingApi } from "@/lib/votingApi";

/** A vote-page link with its QR code (rendered by the server's /api/voting/public/qr) and a copy button. */
export default function QrLink({ url, label }: { url: string; label: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setQr(null);
    setFailed(false);
    votingApi
      .qrFor(url)
      .then((d) => !cancelled && setQr(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/30 p-2.5">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={`QR code: ${label}`} className="h-full w-full" />
        ) : failed ? (
          <span className="px-1 text-center text-[10px] text-black/50">QR unavailable</span>
        ) : (
          <span className="h-full w-full animate-pulse bg-black/10" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">{label}</div>
        <a href={url} target="_blank" rel="noreferrer" className="block truncate text-sm text-white/75 underline-offset-2 hover:text-white hover:underline">
          {url.replace(/^https?:\/\//, "")}
        </a>
        <button
          onClick={() => {
            navigator.clipboard
              ?.writeText(url)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => undefined);
          }}
          className="mt-1 text-xs text-(--color-gold-400) transition-colors hover:text-(--color-gold-500)"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
