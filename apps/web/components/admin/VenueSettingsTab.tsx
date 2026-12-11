"use client";

import { useEffect, useState } from "react";
import type { LyricsPosition, RotationMode } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, Field, Input, LoadState, Notice, PageHeader, Select, Toggle, useSaver } from "./ui";

/** GET /api/admin/venue returns the raw venues row. */
interface VenueRow {
  id: string;
  name: string;
  slug: string;
  timezone: string | null;
  tagline: string | null;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  rotation_mode: RotationMode;
  privacy_mode: boolean;
  announcement_countdown_seconds: number;
  lyrics_position: LyricsPosition;
  hide_explicit_content: boolean;
  emergency_stop_active: boolean;
  contact_phone: string | null;
  contact_email: string | null;
  address: string | null;
}

interface Form {
  name: string;
  tagline: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  rotationMode: RotationMode;
  privacyMode: boolean;
  announcementCountdownSeconds: number;
  lyricsPosition: LyricsPosition;
  hideExplicitContent: boolean;
}

function toForm(v: VenueRow): Form {
  return {
    name: v.name,
    tagline: v.tagline ?? "",
    logoUrl: v.logo_url ?? "",
    primaryColor: v.primary_color,
    accentColor: v.accent_color,
    rotationMode: v.rotation_mode,
    privacyMode: v.privacy_mode,
    announcementCountdownSeconds: v.announcement_countdown_seconds,
    lyricsPosition: v.lyrics_position,
    hideExplicitContent: v.hide_explicit_content,
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export default function VenueSettingsTab({ canManage, navigate }: ScreenProps) {
  const venue = useLoad(() => api.get<VenueRow>("/api/admin/venue"));
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaver();

  useEffect(() => {
    if (venue.data) setForm(toForm(venue.data));
  }, [venue.data]);

  const original = venue.data ? toForm(venue.data) : null;
  const changed: Partial<Form> = {};
  if (form && original) {
    (Object.keys(form) as (keyof Form)[]).forEach((k) => {
      if (form[k] !== original[k]) (changed as Record<string, unknown>)[k] = form[k];
    });
  }
  const dirty = Object.keys(changed).length > 0;

  async function save() {
    if (!form) return;
    if (!form.name.trim()) return setError("Venue name is required");
    if (form.logoUrl && !/^https?:\/\/\S+$/.test(form.logoUrl)) return setError("Logo URL must be a full http(s):// URL");
    if (!HEX.test(form.primaryColor) || !HEX.test(form.accentColor)) return setError("Colors must be 6-digit hex values like #E6B800");
    setError(null);
    const body: Record<string, unknown> = { ...changed };
    if ("name" in body) body.name = form.name.trim();
    if ("tagline" in body) body.tagline = form.tagline.trim() || null;
    if ("logoUrl" in body) body.logoUrl = form.logoUrl.trim() || null;
    await run(async () => {
      const updated = await api.patch<VenueRow>("/api/admin/venue", body);
      venue.setData(updated);
    }, "Venue settings saved");
  }

  const d = !canManage;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => form && setForm({ ...form, [k]: v });

  return (
    <div>
      <PageHeader
        title="Branding & venue settings"
        description="How the venue looks on customer phones and the TV, and how the stage flow behaves."
        actions={
          canManage && (
            <>
              {dirty && <span className="text-xs text-amber-300">Unsaved changes</span>}
              <Button disabled={!dirty || busy} onClick={() => venue.data && setForm(toForm(venue.data))}>
                Discard
              </Button>
              <Button variant="primary" busy={busy} disabled={!dirty} onClick={save}>
                Save settings
              </Button>
            </>
          )
        }
      />
      <LoadState state={venue}>
        {(v) =>
          form && (
            <div className="space-y-5">
              {error && <p className="text-sm text-rose-400">{error}</p>}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_380px]">
                <Card title="Branding" description="Venue name, tagline and colors shown on customer phones and the idle TV screen.">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Venue name"><Input disabled={d} value={form.name} maxLength={120} onChange={(e) => set("name", e.target.value)} /></Field>
                    <Field label="Tagline" hint="Shown on the idle TV screen. Max 160 characters.">
                      <Input disabled={d} value={form.tagline} maxLength={160} onChange={(e) => set("tagline", e.target.value)} />
                    </Field>
                    <Field label="Logo URL" className="sm:col-span-2" hint="A full https:// link to a PNG/JPG/WebP logo.">
                      <Input disabled={d} value={form.logoUrl} placeholder="https://…" onChange={(e) => set("logoUrl", e.target.value)} />
                    </Field>
                    <ColorField label="Primary color" value={form.primaryColor} disabled={d} onChange={(c) => set("primaryColor", c)} />
                    <ColorField label="Accent color" value={form.accentColor} disabled={d} onChange={(c) => set("accentColor", c)} />
                  </div>
                </Card>
                <BrandPreview form={form} />
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title="Stage flow" description="How singers are ordered and called up.">
                  <div className="space-y-4">
                    <Field label="Rotation mode" hint="Fair rotation lets the queue suggest giving first-timers and people who haven't sung recently their turn.">
                      <Select disabled={d} value={form.rotationMode} onChange={(e) => set("rotationMode", e.target.value as RotationMode)}>
                        <option value="MANUAL">Manual - operator orders the queue</option>
                        <option value="FAIR_ROTATION">Fair rotation</option>
                      </Select>
                    </Field>
                    <Field label={`Singer announcement countdown: ${form.announcementCountdownSeconds}s`} hint="How long the TV shows 'Next up' before the song starts (0-60s).">
                      <input
                        type="range"
                        min={0}
                        max={60}
                        disabled={d}
                        value={form.announcementCountdownSeconds}
                        onChange={(e) => set("announcementCountdownSeconds", Number(e.target.value))}
                        className="w-full accent-(--color-gold-500)"
                      />
                    </Field>
                    <Field label="Lyrics position on the TV">
                      <div className="grid grid-cols-3 gap-2">
                        {(["TOP", "CENTER", "BOTTOM"] as LyricsPosition[]).map((p) => (
                          <button
                            key={p}
                            type="button"
                            disabled={d}
                            onClick={() => set("lyricsPosition", p)}
                            className={`flex h-20 flex-col rounded-xl border p-2 text-xs transition-colors duration-150 disabled:opacity-50 ${
                              form.lyricsPosition === p ? "border-(--color-gold-500)/70 bg-(--color-gold-500)/[0.06] text-white" : "border-white/10 text-white/50 hover:border-white/25"
                            } ${p === "TOP" ? "justify-start" : p === "CENTER" ? "justify-center" : "justify-end"}`}
                          >
                            <span className={`mx-auto h-1.5 w-3/4 rounded ${form.lyricsPosition === p ? "bg-(--color-gold-500)" : "bg-white/20"}`} />
                            <span className="mt-1">{p.charAt(0) + p.slice(1).toLowerCase()}</span>
                          </button>
                        ))}
                      </div>
                    </Field>
                  </div>
                </Card>

                <Card title="Privacy & content" description="What customers and the room get to see.">
                  <div className="space-y-5">
                    <Toggle disabled={d} checked={form.privacyMode} onChange={(val) => set("privacyMode", val)} label="Privacy mode" description="Blank singer names in the TV's 'Up next' list." />
                    <Toggle
                      disabled={d}
                      checked={form.hideExplicitContent}
                      onChange={(val) => set("hideExplicitContent", val)}
                      label="Hide explicit content"
                      description="Explicit-flagged songs disappear from customer and kiosk search and Discover. Good for family venues or private daytime bookings."
                    />
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-white/80">Emergency stop</span>
                        {v.emergency_stop_active ? <Badge tone="red">Active - playback halted</Badge> : <Badge tone="green">Not active</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-white/40">
                        Emergency stop is triggered and cleared from the Operator Station, not from venue settings.{" "}
                        <a href="/operator" className="text-(--color-gold-400) hover:underline">
                          Open Operator Station
                        </a>
                      </p>
                    </div>
                    <Notice>
                      Request approval rules (manual/automatic/hybrid, explicit per-song restrictions and version choice) live under{" "}
                      <button className="text-(--color-gold-400) hover:underline" onClick={() => navigate("approvals")}>
                        Acceptance &amp; approvals
                      </button>
                      .
                    </Notice>
                  </div>
                </Card>
              </div>

              <Card title="Venue record" description="Read-only - these fields aren't editable through the admin API.">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                  {[
                    ["Slug", v.slug],
                    ["Timezone", v.timezone ?? "-"],
                    ["Contact phone", v.contact_phone ?? "-"],
                    ["Contact email", v.contact_email ?? "-"],
                    ["Address", v.address ?? "-"],
                  ].map(([k, val]) => (
                    <div key={k}>
                      <dt className="text-xs text-white/40">{k}</dt>
                      <dd className="text-white/80">{val}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </div>
          )
        }
      </LoadState>
    </div>
  );
}

function ColorField({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (c: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          disabled={disabled}
          value={HEX.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-9 w-12 cursor-pointer rounded-lg border border-white/10 bg-transparent p-0.5 disabled:opacity-50"
          aria-label={`${label} picker`}
        />
        <Input disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} className="font-mono uppercase" maxLength={7} />
      </div>
    </Field>
  );
}

function BrandPreview({ form }: { form: Form }) {
  const accent = HEX.test(form.accentColor) ? form.accentColor : "#E6B800";
  const primary = HEX.test(form.primaryColor) ? form.primaryColor : "#0B0B12";
  return (
    <Card title="Live preview" description="Approximate idle-screen look.">
      <div className="relative flex aspect-video flex-col items-center justify-center overflow-hidden rounded-xl border border-white/10 p-4 text-center" style={{ background: primary }}>
        <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 50% 30%, ${accent}33, transparent 65%)` }} />
        {form.logoUrl && /^https?:\/\//.test(form.logoUrl) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={form.logoUrl} alt="" className="relative mb-2 max-h-12 max-w-[60%] object-contain" />
        ) : null}
        <div className="relative text-lg font-bold text-white">{form.name || "Venue name"}</div>
        <div className="relative mt-1 text-xs text-white/60">{form.tagline || "Your tagline"}</div>
        <div className="relative mt-4 rounded-full px-3 py-1 text-xs font-semibold text-black" style={{ background: accent }}>
          Scan to request a song
        </div>
      </div>
    </Card>
  );
}
