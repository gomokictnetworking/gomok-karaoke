"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { errorMessage } from "@/lib/adminApi";

/** Shared focus ring: visible for keyboard users only. */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 focus-visible:ring-offset-2 focus-visible:ring-offset-(--color-ink-950)";

// ---------------------------------------------------------------------------
// Toasts - every save reports success/failure through these.
// ---------------------------------------------------------------------------

type Toast = { id: number; kind: "success" | "error"; message: string };
type ToastApi = { success: (m: string) => void; error: (m: string) => void };

const ToastContext = createContext<ToastApi>({ success: () => undefined, error: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (kind: Toast["kind"], message: string) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, message }]);
      setTimeout(() => dismiss(id), kind === "error" ? 7000 : 3500);
    },
    [dismiss]
  );

  const [apiValue] = useState<ToastApi>(() => ({
    success: (m) => push("success", m),
    error: (m) => push("error", m),
  }));

  return (
    <ToastContext.Provider value={apiValue}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-full max-w-sm flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className="admin-toast pointer-events-auto flex items-start gap-3 rounded-xl border border-white/10 bg-(--color-ink-800)/95 px-4 py-3 text-sm text-white shadow-2xl shadow-black/50 backdrop-blur"
          >
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                t.kind === "success" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
              }`}
              aria-hidden
            >
              {t.kind === "success" ? "✓" : "!"}
            </span>
            <span className="flex-1 leading-snug text-white/85">{t.message}</span>
            <button onClick={() => dismiss(t.id)} className="text-white/30 transition-colors duration-150 hover:text-white" aria-label="Dismiss">
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-2xl font-semibold tracking-tight text-white">{title}</h2>
        {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-white/45">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, actions, children, className = "" }: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-sm font-semibold text-white">{title}</h3>}
            {description && <p className="mt-1 text-xs leading-relaxed text-white/40">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "warn" | "ok" | "bad" | "gold" }) {
  const color =
    tone === "warn" ? "text-amber-300" : tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : tone === "gold" ? "text-(--color-gold-400)" : "text-white";
  return (
    <div className="rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-5">
      <div className="text-[11px] font-medium tracking-wider text-white/40 uppercase">{label}</div>
      <div className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-1.5 text-xs text-white/35">{hint}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`admin-shimmer rounded-md bg-white/[0.06] ${className}`} />;
}

/** Skeleton placeholder shaped like a table/list, used while a screen loads. */
export function Loading({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-2.5 py-2" role="status" aria-label={label}>
      <Skeleton className="h-9 w-full rounded-xl" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-6 w-1/4" />
          <Skeleton className="h-6 flex-1" />
        </div>
      ))}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-4 py-3 text-sm text-rose-200">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/20 text-[11px] font-bold text-rose-300">!</span>
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button onClick={onRetry} className={`rounded-lg border border-rose-400/30 px-3 py-1 text-xs text-rose-100 transition-colors duration-150 hover:bg-rose-500/15 ${focusRing}`}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Empty({ children, title, icon = "◇", action }: { children?: ReactNode; title?: string; icon?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.01] px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-(--color-gold-400)/70">{icon}</div>
      {title && <div className="text-sm font-medium text-white/80">{title}</div>}
      {children && <div className="mt-1 max-w-md text-sm text-white/40">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
        tone === "warn" ? "border-amber-500/25 bg-amber-500/[0.07] text-amber-200/90" : "border-white/10 bg-white/[0.025] text-white/50"
      }`}
    >
      {children}
    </div>
  );
}

/** Wraps the common loading / error / content switch. */
export function LoadState<T>({ state, children, rows }: {
  state: { data: T | null; error: string | null; loading: boolean; reload: () => void };
  children: (data: T) => ReactNode;
  rows?: number;
}) {
  if (state.error && !state.data) return <ErrorState message={state.error} onRetry={state.reload} />;
  if (!state.data) return <Loading rows={rows} />;
  return (
    <>
      {state.error && (
        <div className="mb-3">
          <ErrorState message={state.error} onRetry={state.reload} />
        </div>
      )}
      {children(state.data)}
    </>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

const inputBase =
  "w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white outline-none transition-colors duration-150 placeholder:text-white/25 hover:border-white/20 focus:border-(--color-gold-500)/70 focus:bg-white/[0.05] focus:ring-2 focus:ring-(--color-gold-500)/15 disabled:cursor-not-allowed disabled:opacity-50";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputBase} [color-scheme:dark] ${props.className ?? ""}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${inputBase} ${props.className ?? ""}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`${inputBase} admin-select appearance-none pr-9 [&>option]:bg-(--color-ink-800) [&>option]:text-white ${props.className ?? ""}`}
    />
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium text-white/50">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-white/30">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={`flex items-start gap-3 ${disabled ? "opacity-50" : ""}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-200 disabled:cursor-not-allowed ${focusRing} ${
          checked ? "bg-(--color-gold-500)" : "bg-white/15 hover:bg-white/20"
        }`}
      >
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-4" : ""}`} />
      </button>
      <div className={disabled ? "" : "cursor-pointer"} onClick={() => !disabled && onChange(!checked)}>
        <span className="block text-sm text-white/90">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-snug text-white/40">{description}</span>}
      </div>
    </div>
  );
}

type BtnVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({ variant = "secondary", busy, children, className = "", size = "md", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  busy?: boolean;
  size?: "sm" | "md";
}) {
  const styles: Record<BtnVariant, string> = {
    primary: "bg-(--color-gold-500) font-semibold text-black shadow-sm shadow-(--color-gold-500)/10 hover:bg-(--color-gold-400)",
    secondary: "border border-white/10 bg-white/[0.04] text-white/80 hover:border-white/20 hover:bg-white/[0.08] hover:text-white",
    danger: "border border-rose-500/25 bg-rose-500/[0.08] text-rose-300 hover:bg-rose-500/15",
    ghost: "text-white/60 hover:bg-white/5 hover:text-white",
  };
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${focusRing} ${
        size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm"
      } ${styles[variant]} ${className}`}
    >
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

/** A destructive action that asks for confirmation in a dialog before firing. */
export function ConfirmButton({ onConfirm, children, title = "Are you sure?", message, confirmLabel = "Confirm", small, disabled, variant = "danger" }: {
  onConfirm: () => void | Promise<void>;
  children: ReactNode;
  title?: string;
  message?: ReactNode;
  confirmLabel?: string;
  small?: boolean;
  disabled?: boolean;
  variant?: "danger" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant={variant} size={small ? "sm" : "md"} disabled={disabled} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && (
        <Modal
          title={title}
          onClose={() => !busy && setOpen(false)}
          footer={
            <>
              <Button onClick={() => setOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button
                variant={variant === "danger" ? "danger" : "primary"}
                busy={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onConfirm();
                  } finally {
                    setBusy(false);
                    setOpen(false);
                  }
                }}
                autoFocus
              >
                {confirmLabel}
              </Button>
            </>
          }
        >
          <div className="text-sm leading-relaxed text-white/60">{message ?? "This can't be undone."}</div>
        </Modal>
      )}
    </>
  );
}

export function LinkButton({ children, onClick, tone = "gold", disabled }: { children: ReactNode; onClick: () => void; tone?: "gold" | "muted" | "danger"; disabled?: boolean }) {
  const color = tone === "gold" ? "text-(--color-gold-400) hover:text-(--color-gold-500)" : tone === "danger" ? "text-rose-400 hover:text-rose-300" : "text-white/50 hover:text-white";
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`rounded text-xs font-medium transition-colors duration-150 disabled:opacity-40 ${focusRing} ${color}`}>
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "gold" | "green" | "red" | "amber" | "blue" }) {
  const styles = {
    neutral: "border-white/10 bg-white/[0.05] text-white/60",
    gold: "border-(--color-gold-500)/25 bg-(--color-gold-500)/10 text-(--color-gold-400)",
    green: "border-emerald-500/20 bg-emerald-500/10 text-emerald-300",
    red: "border-rose-500/20 bg-rose-500/10 text-rose-300",
    amber: "border-amber-500/20 bg-amber-500/10 text-amber-300",
    blue: "border-sky-500/20 bg-sky-500/10 text-sky-300",
  } as const;
  return <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap ${styles[tone]}`}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Tables, modals, tabs
// ---------------------------------------------------------------------------

/** Use on numeric <th>/<td> so figures right-align and line up. */
export const num = "text-right tabular-nums";

export function DataTable({ head, children, empty, numeric = [], maxHeight = "max-h-[calc(100vh-15rem)]" }: {
  head: ReactNode[];
  /** Column indexes holding numbers: their headers right-align to match `num` cells. */
  numeric?: number[];
  children: ReactNode;
  empty?: ReactNode;
  maxHeight?: string;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-(--color-ink-900)/60">
      <div className={`overflow-auto ${maxHeight}`}>
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th
                  key={i}
                  className={`sticky top-0 z-[1] border-b border-white/10 bg-(--color-ink-800) px-4 py-2.5 ${numeric.includes(i) ? "text-right" : "text-left"} text-[11px] font-semibold tracking-wider whitespace-nowrap text-white/45 uppercase`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&>tr]:transition-colors [&>tr]:duration-150 [&>tr:hover]:bg-white/[0.025] [&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-white/[0.05] [&_td]:px-4 [&_td]:py-2.5 [&_td]:align-middle">
            {children}
          </tbody>
        </table>
        {empty && <div className="p-4">{empty}</div>}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide, footer }: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="admin-fade fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-8" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        className={`admin-pop my-auto w-full ${wide ? "max-w-5xl" : "max-w-lg"} rounded-2xl border border-white/10 bg-(--color-ink-900) shadow-2xl shadow-black/60`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <h3 className="truncate text-base font-semibold text-white">{title}</h3>
          <button onClick={onClose} aria-label="Close" className={`rounded-lg px-2 py-1 text-white/40 transition-colors duration-150 hover:bg-white/5 hover:text-white ${focusRing}`}>
            ✕
          </button>
        </div>
        <div className="p-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-white/10 bg-white/[0.015] px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly { key: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-white/10" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`-mb-px shrink-0 rounded-t-md border-b-2 px-3.5 py-2 text-sm font-medium transition-colors duration-150 ${focusRing} ${
            value === t.key ? "border-(--color-gold-500) text-white" : "border-transparent text-white/45 hover:text-white/80"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Shared "save" wrapper: runs the action, toasts the result, resolves to whether it succeeded. */
export function useSaver() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (action: () => Promise<unknown>, successMessage?: string): Promise<boolean> => {
      setBusy(true);
      try {
        await action();
        if (successMessage) toast.success(successMessage);
        return true;
      } catch (err) {
        toast.error(errorMessage(err, "Save failed"));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast]
  );
  return { busy, run };
}
