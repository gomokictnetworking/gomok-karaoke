"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CustomerDTO, CustomerNotificationPrefs, UpdateCustomerProfilePayload } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import {
  Card,
  FieldError,
  Notice,
  Pill,
  SectionTitle,
  Switch,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/customer/ui";
import { IconCheck, IconLogout, IconMail, IconPhone } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, formatDate } from "@/lib/customerApi";
import { setSignedInCustomer, signOutCustomer } from "@/lib/customerSession";

export default function ProfilePage() {
  return <AccountShell title="Profile">{(c) => <ProfileForm key={c!.id} customer={c!} />}</AccountShell>;
}

const PREF_LABELS: { key: keyof CustomerNotificationPrefs; label: string; description: string }[] = [
  { key: "inApp", label: "In-app updates", description: "New songs, events and offers in your account" },
  { key: "email", label: "Email", description: "Occasional news from the venue" },
  { key: "whatsapp", label: "WhatsApp", description: "Messages about events and your requests" },
  { key: "push", label: "Push notifications", description: "Alerts on this device" },
];

function ProfileForm({ customer }: { customer: CustomerDTO }) {
  const router = useRouter();
  const [name, setName] = useState(customer.name ?? "");
  const [dob, setDob] = useState(customer.dateOfBirth ?? "");
  const [marketing, setMarketing] = useState(customer.marketingConsent);
  const [prefs, setPrefs] = useState<CustomerNotificationPrefs>(customer.notificationPrefs);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    const payload: UpdateCustomerProfilePayload = {
      name: name.trim(),
      dateOfBirth: dob || null,
      marketingConsent: marketing,
      notificationPrefs: prefs,
    };
    try {
      const updated = await api.patch<CustomerDTO>("/api/customer/me", payload);
      setSignedInCustomer(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    setSigningOut(true);
    try {
      await signOutCustomer();
      router.push("/request");
    } catch (err) {
      setError(errorMessage(err));
      setSigningOut(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6 pb-24">
      <Card>
        <SectionTitle>Sign-in details</SectionTitle>
        <ul className="divide-y divide-white/[0.06]">
          {customer.phone && (
            <li className="flex items-center gap-3 py-2.5">
              <IconPhone className="h-4 w-4 text-white/40" />
              <span className="min-w-0 flex-1 truncate text-white">{customer.phone}</span>
              {customer.phoneVerified && (
                <Pill tone="green">
                  <IconCheck className="mr-1 h-3 w-3" /> Verified
                </Pill>
              )}
            </li>
          )}
          {customer.email && (
            <li className="flex items-center gap-3 py-2.5">
              <IconMail className="h-4 w-4 text-white/40" />
              <span className="min-w-0 flex-1 truncate text-white">{customer.email}</span>
              {customer.emailVerified && (
                <Pill tone="green">
                  <IconCheck className="mr-1 h-3 w-3" /> Verified
                </Pill>
              )}
            </li>
          )}
        </ul>
        <p className="mt-2 text-xs text-white/35">Member since {formatDate(customer.createdAt)}</p>
      </Card>

      <Card className="space-y-4">
        <SectionTitle>About you</SectionTitle>
        <div>
          <label htmlFor="profile-name" className={labelClass}>
            Name
          </label>
          <input
            id="profile-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            autoComplete="name"
            placeholder="The name the host will call"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="profile-dob" className={labelClass}>
            Birthday <span className="normal-case tracking-normal text-white/25">(optional)</span>
          </label>
          <input
            id="profile-dob"
            type="date"
            value={dob}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDob(e.target.value)}
            className={`${inputClass} [color-scheme:dark]`}
          />
          <p className="mt-1.5 text-xs text-white/35">Venues sometimes send birthday treats.</p>
        </div>
      </Card>

      <Card>
        <SectionTitle>Notifications</SectionTitle>
        <div className="divide-y divide-white/[0.06]">
          {PREF_LABELS.map((p) => (
            <Switch
              key={p.key}
              label={p.label}
              description={p.description}
              checked={prefs[p.key]}
              onChange={(v) => setPrefs((prev) => ({ ...prev, [p.key]: v }))}
            />
          ))}
          <Switch
            label="Offers and promotions"
            description="Allow the venue to send you marketing messages"
            checked={marketing}
            onChange={setMarketing}
          />
        </div>
      </Card>

      <button type="button" onClick={logout} disabled={signingOut} className={`${secondaryButtonClass} w-full`}>
        <IconLogout className="h-4 w-4" /> {signingOut ? "Signing out…" : "Sign out"}
      </button>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.06] bg-(--color-ink-950)/90 backdrop-blur">
        <div className="mx-auto max-w-md space-y-2 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {error && <FieldError>{error}</FieldError>}
          {saved && !error && <Notice>Profile saved.</Notice>}
          <button type="submit" disabled={saving} className={`${primaryButtonClass} w-full`}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </form>
  );
}
