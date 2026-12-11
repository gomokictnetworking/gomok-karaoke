"use client";

import { useEffect, useState } from "react";
import type { PromotionDTO, UpcomingSingerDTO, VenueBrandingDTO } from "@gomok/shared";
import { getApiBase } from "@/lib/apiBase";

function mediaUrl(url: string): string {
  return /^https?:\/\//.test(url) ? url : `${getApiBase()}${url}`;
}

/** Between songs: venue branding, who's up next, and the venue's promotions cross-fading on their own timers. */
export default function IdleScreen({
  branding,
  promotions,
  upNext,
}: {
  branding: VenueBrandingDTO | null;
  promotions: PromotionDTO[];
  upNext: UpcomingSingerDTO[];
}) {
  const [index, setIndex] = useState(0);
  const [showingPromo, setShowingPromo] = useState(false);
  const [time, setTime] = useState<string>("");

  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    tick();
    const t = setInterval(tick, 10_000);
    return () => clearInterval(t);
  }, []);

  // Alternate: branding (12s) -> promo (its own displaySeconds) -> branding -> next promo...
  useEffect(() => {
    if (promotions.length === 0) {
      setShowingPromo(false);
      return;
    }
    const current = promotions[index % promotions.length];
    const ms = showingPromo ? Math.max(4, current.displaySeconds) * 1000 : 12_000;
    const t = setTimeout(() => {
      if (showingPromo) setIndex((i) => (i + 1) % promotions.length);
      setShowingPromo((s) => !s);
    }, ms);
    return () => clearTimeout(t);
  }, [promotions, index, showingPromo]);

  const promo = promotions.length > 0 ? promotions[index % promotions.length] : null;

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <div className="absolute -inset-[25%] animate-[slow-drift_60s_ease-in-out_infinite] bg-[radial-gradient(circle_at_25%_35%,color-mix(in_srgb,var(--venue-accent)_22%,transparent),transparent_40%),radial-gradient(circle_at_80%_75%,color-mix(in_srgb,var(--venue-accent)_10%,transparent),transparent_45%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(0,0,0,0.9))]" />

      {/* Branding layer */}
      <div className={`absolute inset-0 flex flex-col items-center justify-center text-center transition-opacity duration-[1200ms] ${showingPromo ? "opacity-0" : "opacity-100"}`}>
        {branding?.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(branding.logoUrl)} alt="" className="mb-[5vh] h-[14vh] w-auto drop-shadow-2xl" />
        )}
        <p className="mb-[2vh] text-[1.2vw] font-semibold uppercase tracking-[0.6em] text-(--venue-accent)">Karaoke tonight</p>
        <h1 className="max-w-[80vw] text-[6.5vw] font-black leading-[0.95] tracking-tight text-white">{branding?.venueName ?? "GOMOK Karaoke"}</h1>
        {branding?.tagline && <p className="mt-[3vh] text-[2vw] font-light text-white/55">{branding.tagline}</p>}
        <div className="mt-[6vh] flex items-center gap-[1vw] text-[1.1vw] uppercase tracking-[0.35em] text-white/35">
          <span className="h-px w-[4vw] bg-white/20" />
          Scan the QR code on your table to request a song
          <span className="h-px w-[4vw] bg-white/20" />
        </div>
      </div>

      {/* Promotion layer */}
      {promo && (
        <div className={`absolute inset-0 transition-opacity duration-[1200ms] ${showingPromo ? "opacity-100" : "opacity-0"}`}>
          {promo.mediaType === "VIDEO" ? (
            <video key={promo.id} src={mediaUrl(promo.mediaUrl)} className="h-full w-full object-cover" autoPlay muted loop playsInline />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={promo.id} src={mediaUrl(promo.mediaUrl)} alt={promo.title} className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-x-0 bottom-0 h-[30vh] bg-gradient-to-t from-black/80 to-transparent" />
        </div>
      )}

      {/* Up next rail */}
      {upNext.length > 0 && (
        <div className="absolute bottom-[5vh] left-[4vw] right-[4vw] z-10 flex items-end gap-[1.2vw]">
          <p className="mb-[1vh] mr-[1vw] shrink-0 text-[1vw] font-semibold uppercase tracking-[0.35em] text-white/40">Up next</p>
          {upNext.map((u, i) => (
            <div
              key={u.queueEntryId}
              className={`min-w-0 animate-[rise-in_700ms_ease-out] rounded-2xl border px-[1.4vw] py-[1.4vh] backdrop-blur-md ${
                i === 0 ? "flex-[1.4] border-(--venue-accent)/40 bg-black/60" : "flex-1 border-white/10 bg-black/45"
              }`}
              style={{ animationDelay: `${i * 120}ms`, animationFillMode: "backwards" }}
            >
              <p className={`truncate font-semibold text-white ${i === 0 ? "text-[1.9vw]" : "text-[1.4vw]"}`}>
                {u.singerName || u.tableLabel || `Singer ${i + 1}`}
              </p>
              <p className="truncate text-[1vw] text-white/50">
                {u.songTitle} · {u.artist}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="absolute right-[3vw] top-[4vh] z-10 text-[1.4vw] tabular-nums text-white/40">{time}</div>
    </div>
  );
}
