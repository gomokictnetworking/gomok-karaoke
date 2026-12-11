"use client";

import { useEffect, useState } from "react";
import type { AdminDisplayDTO, RotationMode } from "@gomok/shared";
import { api } from "@/lib/api";
import { queueActions } from "@/lib/queueActions";
import { Panel, SmallButton, errorMessage } from "./ui";

const ADMIN_ROLES = new Set(["VENUE_ADMIN", "SUPER_ADMIN"]);

interface VenueSettingsRow {
  rotation_mode: RotationMode;
  privacy_mode: boolean;
  lyrics_position: string;
  announcement_countdown_seconds: number;
}

/** Emergency stop: one button, confirm step, and a venue-wide banner with Resume while it's active. */
export function EmergencyStopButton({ active, onError }: { active: boolean; onError: (m: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  if (active) return null;

  return (
    <button
      disabled={busy}
      onClick={async () => {
        if (!confirming) return setConfirming(true);
        setBusy(true);
        try {
          await queueActions.emergencyStop();
        } catch (err) {
          onError(errorMessage(err));
        } finally {
          setBusy(false);
          setConfirming(false);
        }
      }}
      className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-rose-400/60 active:scale-[0.98] ${
        confirming ? "border-rose-400 bg-rose-600 text-white" : "border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
      }`}
    >
      {confirming ? "Tap again to STOP everything" : "Emergency stop"}
    </button>
  );
}

export function EmergencyBanner({ onError }: { onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-600/25 to-rose-600/5 px-5 py-4">
      <div>
        <div className="text-sm font-semibold uppercase tracking-[0.18em] text-rose-200">Emergency stop active</div>
        <div className="text-sm text-rose-100/70">Playback is silenced and every display shows “Please stand by”. Starting a song also clears this.</div>
      </div>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await queueActions.resumeOperation();
          } catch (err) {
            onError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90 active:scale-[0.98]"
      >
        {busy ? "Resuming…" : "Resume operation"}
      </button>
    </div>
  );
}

/** Rotation mode (venue setting) + the venue's paired displays with a one-click "open on this screen". */
export function StageSettingsPanel({
  roleKey,
  onError,
  onRotationChanged,
}: {
  roleKey: string;
  onError: (m: string) => void;
  onRotationChanged: () => void;
}) {
  const [venue, setVenue] = useState<VenueSettingsRow | null>(null);
  const [displays, setDisplays] = useState<AdminDisplayDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isAdmin = ADMIN_ROLES.has(roleKey);

  useEffect(() => {
    api
      .get<VenueSettingsRow>("/api/admin/venue")
      .then(setVenue)
      .catch((err) => setError(errorMessage(err, "Could not load venue settings")));
    api
      .get<{ displays: AdminDisplayDTO[] }>("/api/admin/displays")
      .then((r) => setDisplays(r.displays))
      .catch(() => setDisplays([]));
  }, []);

  async function setRotation(mode: RotationMode) {
    if (!venue || venue.rotation_mode === mode) return;
    setSaving(true);
    try {
      const updated = await api.patch<VenueSettingsRow>("/api/admin/venue", { rotationMode: mode });
      setVenue(updated);
      // The rotation suggestion is computed into the queue snapshot, which isn't rebroadcast for venue settings.
      onRotationChanged();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title="Stage">
      {error ? (
        <p className="text-sm text-rose-300">{error}</p>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">Rotation</span>
              {!isAdmin && <span className="text-[10px] text-white/30">Venue admins can change this</span>}
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
              {(["MANUAL", "FAIR_ROTATION"] as const).map((mode) => (
                <button
                  key={mode}
                  disabled={!isAdmin || saving || !venue}
                  onClick={() => setRotation(mode)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors duration-150 disabled:cursor-default ${
                    venue?.rotation_mode === mode ? "bg-white/10 text-white" : "text-white/40 enabled:hover:text-white/80"
                  }`}
                >
                  {mode === "MANUAL" ? "Manual order" : "Fair rotation"}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-white/35">
              {venue?.rotation_mode === "FAIR_ROTATION"
                ? "The queue highlights who should sing next (first-timers, then whoever sang longest ago). Hold a singer to skip them in the suggestion."
                : "Songs play in the order you set. Switch to fair rotation for suggestions."}
            </p>
          </div>

          {venue && (
            <div className="flex flex-wrap gap-1.5 text-[11px] text-white/40">
              <span className="rounded-md bg-white/[0.05] px-2 py-1">Privacy mode {venue.privacy_mode ? "on" : "off"}</span>
              <span className="rounded-md bg-white/[0.05] px-2 py-1">Lyrics {venue.lyrics_position.toLowerCase()}</span>
              <span className="rounded-md bg-white/[0.05] px-2 py-1">Call countdown {venue.announcement_countdown_seconds}s</span>
            </div>
          )}

          <div>
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">Displays</span>
            {displays === null ? (
              <div className="h-9 animate-pulse rounded-xl bg-white/[0.06]" />
            ) : displays.length === 0 ? (
              <p className="text-xs text-white/35">No paired displays yet. A venue admin can add one under Admin → Displays.</p>
            ) : (
              <ul className="space-y-1.5">
                {displays.map((d) => {
                  const online = d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 5 * 60_000;
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm text-white/75">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${online ? "bg-emerald-400" : "bg-white/20"}`} />
                        <span className="truncate">{d.name}</span>
                      </span>
                      <SmallButton onClick={() => window.open(`/display?token=${encodeURIComponent(d.pairingToken)}`, `gomok-display-${d.id}`)}>
                        Open
                      </SmallButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
