"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

interface VenueRow {
  name: string;
  tagline: string | null;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
}

export default function BrandingTab({ canManage }: { canManage: boolean }) {
  const [venue, setVenue] = useState<VenueRow | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<VenueRow>("/api/admin/venue")
      .then(setVenue)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load venue"));
  }, []);

  async function save() {
    if (!venue) return;
    setError(null);
    setSaved(false);
    try {
      await api.patch("/api/admin/venue", {
        name: venue.name,
        tagline: venue.tagline || null,
        logoUrl: venue.logo_url || null,
        primaryColor: venue.primary_color,
        accentColor: venue.accent_color,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    }
  }

  if (!venue) return <p className="text-white/40">Loading…</p>;

  return (
    <div className="max-w-lg space-y-3">
      <Field label="Venue name">
        <input
          disabled={!canManage}
          value={venue.name}
          onChange={(e) => setVenue({ ...venue, name: e.target.value })}
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white disabled:opacity-50"
        />
      </Field>
      <Field label="Tagline (shown on the idle TV screen)">
        <input
          disabled={!canManage}
          value={venue.tagline ?? ""}
          onChange={(e) => setVenue({ ...venue, tagline: e.target.value })}
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white disabled:opacity-50"
        />
      </Field>
      <Field label="Logo URL (optional)">
        <input
          disabled={!canManage}
          value={venue.logo_url ?? ""}
          onChange={(e) => setVenue({ ...venue, logo_url: e.target.value })}
          placeholder="https://…"
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white disabled:opacity-50"
        />
      </Field>
      <div className="flex gap-4">
        <Field label="Primary color">
          <input
            disabled={!canManage}
            type="color"
            value={venue.primary_color}
            onChange={(e) => setVenue({ ...venue, primary_color: e.target.value })}
            className="h-10 w-16 rounded border border-white/10 bg-black/20"
          />
        </Field>
        <Field label="Accent color">
          <input
            disabled={!canManage}
            type="color"
            value={venue.accent_color}
            onChange={(e) => setVenue({ ...venue, accent_color: e.target.value })}
            className="h-10 w-16 rounded border border-white/10 bg-black/20"
          />
        </Field>
      </div>

      {error && <p className="text-sm text-rose-400">{error}</p>}
      {saved && <p className="text-sm text-emerald-400">Saved.</p>}

      {canManage && (
        <button onClick={save} className="rounded-lg bg-(--color-gold-500) px-4 py-2 text-sm font-semibold text-black">
          Save branding
        </button>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs text-white/40">{label}</label>
      {children}
    </div>
  );
}
