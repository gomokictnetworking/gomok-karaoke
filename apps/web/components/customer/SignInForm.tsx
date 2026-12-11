"use client";

import { useState } from "react";
import type {
  ConfirmVerificationResponse,
  CustomerDTO,
  StartVerificationResponse,
  VerificationChannel,
} from "@gomok/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/customerApi";
import { setSignedInCustomer } from "@/lib/customerSession";
import { inputClass, labelClass, primaryButtonClass } from "./ui";

/**
 * Passwordless sign-in: the customer gets a one-time code by email or SMS
 * (start-verification), then enters it (confirm-verification), which sets
 * the session cookie. A first-time email/phone creates the account.
 */
export default function SignInForm({
  referralCode,
  onSignedIn,
}: {
  referralCode?: string | null;
  onSignedIn?: (customer: CustomerDTO) => void;
}) {
  const [channel, setChannel] = useState<VerificationChannel>("PHONE");
  const [destination, setDestination] = useState("");
  const [verification, setVerification] = useState<StartVerificationResponse | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e?: React.FormEvent) {
    e?.preventDefault();
    if (!destination.trim()) {
      setError(channel === "PHONE" ? "Enter your phone number." : "Enter your email address.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<StartVerificationResponse>("/api/customer/auth/start-verification", {
        channel,
        destination: destination.trim(),
      });
      setVerification(res);
      setCode("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!verification) return;
    if (code.trim().length < 4) {
      setError("Enter the code we sent you.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<ConfirmVerificationResponse>("/api/customer/auth/confirm-verification", {
        verificationId: verification.verificationId,
        code: code.trim(),
        ...(referralCode ? { referralCode } : {}),
      });
      setSignedInCustomer(res.customer);
      onSignedIn?.(res.customer);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (verification) {
    return (
      <form onSubmit={confirm} className="space-y-3" aria-label="Enter verification code">
        <p className="text-sm text-white/60">
          We sent a code to <span className="text-white">{destination.trim()}</span>.
        </p>
        {verification.debugCode && (
          <p className="rounded-lg bg-white/5 px-3 py-2 text-xs text-white/50">
            Test server (no SMS/email gateway): your code is{" "}
            <span className="font-mono text-(--color-gold-400)">{verification.debugCode}</span>
          </p>
        )}
        <div>
          <label htmlFor="signin-code" className={labelClass}>
            Code
          </label>
          <input
            id="signin-code"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
            className={`${inputClass} text-center font-mono text-2xl tracking-[0.4em]`}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-rose-400">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
          {busy ? "Checking…" : "Sign in"}
        </button>
        <div className="flex justify-between text-xs text-white/40">
          <button type="button" onClick={() => setVerification(null)} className="underline underline-offset-2">
            Change {channel === "PHONE" ? "number" : "email"}
          </button>
          <button type="button" onClick={() => start()} disabled={busy} className="underline underline-offset-2">
            Send a new code
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={start} className="space-y-3" aria-label="Sign in">
      <div role="tablist" aria-label="Sign in with" className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
        {(["PHONE", "EMAIL"] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={channel === c}
            onClick={() => {
              setChannel(c);
              setDestination("");
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-medium ${channel === c ? "bg-white/15 text-white" : "text-white/50"}`}
          >
            {c === "PHONE" ? "Phone" : "Email"}
          </button>
        ))}
      </div>
      <div>
        <label htmlFor="signin-destination" className={labelClass}>
          {channel === "PHONE" ? "Phone number" : "Email address"}
        </label>
        <input
          id="signin-destination"
          type={channel === "PHONE" ? "tel" : "email"}
          inputMode={channel === "PHONE" ? "tel" : "email"}
          autoComplete={channel === "PHONE" ? "tel" : "email"}
          placeholder={channel === "PHONE" ? "+234 800 000 0000" : "you@example.com"}
          maxLength={200}
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          className={inputClass}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-400">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
        {busy ? "Sending…" : "Send me a code"}
      </button>
      <p className="text-center text-xs text-white/30">New here? Signing in creates your account.</p>
    </form>
  );
}
