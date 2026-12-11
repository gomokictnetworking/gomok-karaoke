"use client";

import { ApiError } from "@/lib/api";

export function errorMessage(err: unknown, fallback = "Action failed"): string {
  return err instanceof ApiError ? err.message : err instanceof Error && err.message ? err.message : fallback;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, "0")}`;
}

export function Panel({
  title,
  right,
  children,
  className = "",
}: {
  title: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-white/[0.015] p-4 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_20px_40px_-24px_rgba(0,0,0,0.8)] ${className}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/55">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function SmallButton({
  children,
  onClick,
  disabled,
  title,
  variant = "ghost",
  className = "",
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  variant?: "ghost" | "gold" | "danger" | "success";
  className?: string;
}) {
  const styles = {
    ghost: "border border-white/10 bg-white/[0.04] text-white/80 hover:border-white/20 hover:bg-white/[0.08] hover:text-white",
    gold: "bg-(--color-gold-500) text-black font-semibold hover:bg-(--color-gold-400)",
    danger: "border border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
    success: "border border-white/15 bg-white text-black font-semibold hover:bg-white/90",
  }[variant];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={`rounded-lg px-2.5 py-1.5 text-sm transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-30 disabled:active:scale-100 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "gold" | "green" | "rose" }) {
  const styles = {
    neutral: "bg-white/10 text-white/60",
    gold: "bg-(--color-gold-500)/15 text-(--color-gold-400)",
    green: "bg-emerald-400/10 text-emerald-300/90",
    rose: "bg-rose-500/10 text-rose-300/90",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ${styles}`}>{children}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-white/[0.06] ${className}`} />;
}

export function EmptyState({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-lg text-white/40">
        {icon}
      </div>
      <p className="text-sm font-medium text-white/60">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-xs text-white/35">{hint}</p>}
    </div>
  );
}

export function InlineError({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-sm text-rose-200">
      <span>{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="shrink-0 text-rose-200/50 transition-colors hover:text-rose-100" aria-label="Dismiss">
          ✕
        </button>
      )}
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 outline-none transition-colors duration-150 focus:border-(--color-gold-500)/50 focus:bg-white/[0.06] focus:ring-2 focus:ring-(--color-gold-500)/15";
