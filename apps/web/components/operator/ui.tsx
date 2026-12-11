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
    <section className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-white">{title}</h2>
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
    ghost: "border border-white/10 bg-white/5 text-white/80 hover:bg-white/10",
    gold: "bg-(--color-gold-500) text-black font-semibold",
    danger: "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
    success: "bg-emerald-500 text-black font-semibold",
  }[variant];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={`rounded-lg px-2.5 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-30 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "gold" | "green" | "rose" | "sky" }) {
  const styles = {
    neutral: "bg-white/10 text-white/60",
    gold: "bg-(--color-gold-500)/15 text-(--color-gold-400)",
    green: "bg-emerald-500/15 text-emerald-300",
    rose: "bg-rose-500/15 text-rose-300",
    sky: "bg-sky-500/15 text-sky-300",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium ${styles}`}>{children}</span>;
}
