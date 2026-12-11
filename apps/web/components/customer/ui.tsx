"use client";

import Link from "next/link";
import { IconChevronLeft } from "./icons";

/*
 * Customer-side design primitives. One accent (gold), near-black surfaces,
 * white/10 hairlines, rounded-2xl, 150-200ms transitions and a visible gold
 * focus ring on every interactive element.
 */

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/70 focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-ink-950)";

export const inputClass = `w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-[15px] text-white placeholder:text-white/25 transition-colors duration-150 hover:border-white/20 focus:border-(--color-gold-500)/60 focus:bg-white/[0.06] ${focusRing}`;

export const labelClass = "mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-white/40";

export const primaryButtonClass = `inline-flex items-center justify-center gap-2 rounded-2xl bg-(--color-gold-500) px-5 py-3.5 text-center text-[15px] font-semibold text-black shadow-[0_8px_24px_-12px_rgba(230,184,0,0.6)] transition duration-150 hover:bg-(--color-gold-400) active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${focusRing}`;

export const secondaryButtonClass = `inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-center text-sm font-medium text-white/85 transition duration-150 hover:border-white/20 hover:bg-white/[0.08] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${focusRing}`;

export const ghostButtonClass = `inline-flex items-center gap-1.5 rounded-lg text-sm text-white/50 transition-colors duration-150 hover:text-white ${focusRing}`;

export const cardClass =
  "rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_20px_40px_-24px_rgba(0,0,0,0.8)]";

export const selectClass = `w-full appearance-none rounded-2xl border border-white/10 bg-white/[0.04] bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff66' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_14px_center] bg-no-repeat py-3 pl-4 pr-10 text-sm text-white transition-colors duration-150 hover:border-white/20 focus:border-(--color-gold-500)/60 ${focusRing}`;

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`${cardClass} p-5 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">{children}</h2>
      {action}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-xl bg-white/[0.06] ${className}`} />;
}

/** Skeleton list standing in for rows/cards while data loads. */
export function SkeletonList({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2.5">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`${cardClass} flex items-center gap-3 p-4`}>
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-2xl border border-rose-400/20 bg-rose-500/[0.07] px-4 py-3.5 text-sm text-rose-200">
      <p>{message}</p>
      {onRetry && (
        <button onClick={onRetry} className={`shrink-0 text-xs font-medium text-white/70 underline underline-offset-4 hover:text-white ${focusRing}`}>
          Try again
        </button>
      )}
    </div>
  );
}

export function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm text-rose-300">
      {children}
    </p>
  );
}

export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 px-6 py-10 text-center">
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-(--color-gold-400)">
          {icon}
        </div>
      )}
      <p className="font-medium text-white/85">{title}</p>
      {children && <p className="mt-1 max-w-xs text-sm text-white/40">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "success", children }: { tone?: "success" | "info"; children: React.ReactNode }) {
  const cls =
    tone === "success"
      ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200"
      : "border-(--color-gold-500)/25 bg-(--color-gold-500)/[0.07] text-(--color-gold-400)";
  return (
    <div role="status" className={`rounded-2xl border px-4 py-3.5 text-sm ${cls}`}>
      {children}
    </div>
  );
}

export function ExplicitBadge() {
  return (
    <span
      title="Explicit lyrics"
      aria-label="Explicit lyrics"
      className="ml-1.5 inline-flex h-4 shrink-0 items-center rounded-[4px] bg-white/20 px-1 align-middle text-[9px] font-bold leading-none text-white/80"
    >
      E
    </span>
  );
}

export function Pill({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "gold" | "green" }) {
  const cls =
    tone === "gold"
      ? "border-(--color-gold-500)/25 bg-(--color-gold-500)/10 text-(--color-gold-400)"
      : tone === "green"
        ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
        : "border-white/10 bg-white/[0.05] text-white/55";
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={ghostButtonClass}>
      <IconChevronLeft className="h-4 w-4" /> {children}
    </Link>
  );
}

/** Toggle switch in place of a default checkbox. */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-4 rounded-xl py-3 text-left transition-opacity duration-150 disabled:opacity-40 ${focusRing}`}
    >
      <span className="min-w-0">
        <span className="block text-[15px] text-white">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-white/40">{description}</span>}
      </span>
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-200 ${
          checked ? "border-(--color-gold-500)/60 bg-(--color-gold-500)" : "border-white/10 bg-white/10"
        }`}
      >
        <span
          className={`absolute top-0.5 h-[22px] w-[22px] rounded-full shadow transition-transform duration-200 ${
            checked ? "translate-x-[22px] bg-black" : "translate-x-0.5 bg-white/80"
          }`}
        />
      </span>
    </button>
  );
}

/** Segmented control (replaces radio buttons / tabs). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "md" | "lg";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-2xl border border-white/10 bg-black/30 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-xl font-medium transition duration-150 ${size === "lg" ? "py-4 text-lg" : "py-2.5 text-sm"} ${
            value === o.value ? "bg-white/[0.12] text-white shadow-sm" : "text-white/45 hover:text-white/75"
          } ${focusRing}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Large stat with a muted caption. */
export function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-2xl font-semibold tracking-tight text-white">{value}</div>
      <div className="mt-0.5 text-[11px] uppercase tracking-[0.14em] text-white/40">{label}</div>
    </div>
  );
}
