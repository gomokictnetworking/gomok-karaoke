"use client";

import { useEffect, useState } from "react";

/** Keeps children mounted while they fade out, so every state change on the TV is a cross-fade, never a cut. */
export default function Fade({
  show,
  children,
  durationMs = 700,
  className = "",
}: {
  show: boolean;
  children: React.ReactNode;
  durationMs?: number;
  className?: string;
}) {
  const [mounted, setMounted] = useState(show);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (show) {
      setMounted(true);
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const t = setTimeout(() => setMounted(false), durationMs);
    return () => clearTimeout(t);
  }, [show, durationMs]);

  if (!mounted) return null;
  return (
    <div className={`transition-opacity ease-out ${visible ? "opacity-100" : "opacity-0"} ${className}`} style={{ transitionDuration: `${durationMs}ms` }}>
      {children}
    </div>
  );
}

/** Keyframes used by the display, voting and vote screens (scoped here so globals.css stays untouched). */
export function BroadcastKeyframes() {
  return (
    <style>{`
@keyframes lyric-in { from { opacity: 0; transform: translateY(0.6em) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes lower-third-in { from { opacity: 0; transform: translateX(-4vw); clip-path: inset(0 100% 0 0); } to { opacity: 1; transform: none; clip-path: inset(0 0 0 0); } }
@keyframes rise-in { from { opacity: 0; transform: translateY(3vh); } to { opacity: 1; transform: none; } }
@keyframes slow-drift { 0% { transform: translate3d(-4%, -2%, 0) scale(1.05); } 50% { transform: translate3d(4%, 3%, 0) scale(1.12); } 100% { transform: translate3d(-4%, -2%, 0) scale(1.05); } }
@keyframes shimmer { from { background-position: -200% 0; } to { background-position: 200% 0; } }
@keyframes bar-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes winner-glow { 0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--venue-accent, #e6b800) 0%, transparent), 0 0 60px -10px color-mix(in srgb, var(--venue-accent, #e6b800) 50%, transparent); } 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--venue-accent, #e6b800) 25%, transparent), 0 0 120px 0 color-mix(in srgb, var(--venue-accent, #e6b800) 45%, transparent); } }
@keyframes countdown-ring { from { stroke-dashoffset: 0; } to { stroke-dashoffset: var(--ring-length); } }
`}</style>
  );
}
