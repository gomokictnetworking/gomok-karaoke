"use client";

import Link from "next/link";

export const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder:text-white/30 outline-none focus:border-(--color-gold-500)/60";

export const labelClass = "mb-1 block text-xs font-medium uppercase tracking-wide text-white/40";

export const primaryButtonClass =
  "rounded-xl bg-(--color-gold-500) px-4 py-3 text-center font-semibold text-black disabled:opacity-50";

export const secondaryButtonClass =
  "rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-center text-sm font-medium text-white active:bg-white/10 disabled:opacity-50";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-white/10 bg-white/5 p-4 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-white/50">{children}</h2>
      {action}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-white/40">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-(--color-gold-500)" />
      {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-300">
      <p>{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-1 text-xs text-white/60 underline underline-offset-2">
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">{children}</div>
  );
}

export function Notice({ tone = "success", children }: { tone?: "success" | "info"; children: React.ReactNode }) {
  const cls =
    tone === "success"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
      : "border-(--color-gold-500)/30 bg-(--color-gold-500)/10 text-(--color-gold-400)";
  return (
    <div role="status" className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>
      {children}
    </div>
  );
}

export function ExplicitBadge() {
  return (
    <span
      title="Explicit lyrics"
      aria-label="Explicit lyrics"
      className="ml-1.5 inline-flex h-4 shrink-0 items-center rounded-sm bg-white/25 px-1 align-middle text-[10px] font-bold leading-none text-black"
    >
      E
    </span>
  );
}

export function Pill({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "gold" | "green" }) {
  const cls =
    tone === "gold"
      ? "bg-(--color-gold-500)/15 text-(--color-gold-400)"
      : tone === "green"
        ? "bg-emerald-400/15 text-emerald-300"
        : "bg-white/10 text-white/60";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm text-white/50 hover:text-white">
      <span aria-hidden>←</span> {children}
    </Link>
  );
}
