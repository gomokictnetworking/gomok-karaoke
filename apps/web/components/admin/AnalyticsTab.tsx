"use client";

import { useMemo, useState } from "react";
import type { AnalyticsGranularity, AnalyticsMetric, AnalyticsPointDTO, AnalyticsSummaryDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDate, useLoad } from "@/lib/adminApi";
import { Card, ErrorState, Field, Input, Loading, PageHeader, Select, Stat } from "./ui";

const METRICS: { key: AnalyticsMetric; label: string; color: string }[] = [
  { key: "songRequests", label: "Song requests", color: "var(--color-gold-500)" },
  { key: "completedPerformances", label: "Completed performances", color: "#34d399" },
  { key: "newCustomers", label: "New customers", color: "#38bdf8" },
  { key: "loyaltyRedemptions", label: "Loyalty redemptions", color: "#c084fc" },
];

type Range = "7" | "30" | "90" | "365" | "custom";
const GRANULARITIES: AnalyticsGranularity[] = ["hour", "day", "week", "month"];

/** Mirror Postgres date_trunc (UTC) so empty buckets show as zero bars. */
function truncUtc(d: Date, g: AnalyticsGranularity): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours()));
  if (g === "hour") return x;
  x.setUTCHours(0);
  if (g === "day") return x;
  if (g === "week") {
    const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
    x.setUTCDate(x.getUTCDate() - dow);
    return x;
  }
  x.setUTCDate(1);
  if (g === "month") return x;
  x.setUTCMonth(0);
  return x;
}

function step(d: Date, g: AnalyticsGranularity): Date {
  const x = new Date(d);
  if (g === "hour") x.setUTCHours(x.getUTCHours() + 1);
  else if (g === "day") x.setUTCDate(x.getUTCDate() + 1);
  else if (g === "week") x.setUTCDate(x.getUTCDate() + 7);
  else if (g === "month") x.setUTCMonth(x.getUTCMonth() + 1);
  else x.setUTCFullYear(x.getUTCFullYear() + 1);
  return x;
}

function fillSeries(points: AnalyticsPointDTO[], from: string, to: string, g: AnalyticsGranularity): AnalyticsPointDTO[] {
  const byBucket = new Map(points.map((p) => [new Date(p.bucket).getTime(), p.value]));
  const out: AnalyticsPointDTO[] = [];
  const end = new Date(to);
  for (let d = truncUtc(new Date(from), g); d <= end && out.length < 2000; d = step(d, g)) {
    out.push({ bucket: d.toISOString(), value: byBucket.get(d.getTime()) ?? 0 });
  }
  return out.length ? out : points;
}

function bucketLabel(iso: string, g: AnalyticsGranularity) {
  const d = new Date(iso);
  if (g === "hour") return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit" });
  if (g === "month") return d.toLocaleString(undefined, { month: "short", year: "numeric" });
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function AnalyticsTab(_props: ScreenProps) {
  const [range, setRange] = useState<Range>("30");
  const [granularity, setGranularity] = useState<AnalyticsGranularity>("day");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [metric, setMetric] = useState<AnalyticsMetric>("songRequests");

  const query = useMemo(() => {
    const p = new URLSearchParams({ granularity });
    if (range === "custom") {
      if (customFrom) p.set("from", new Date(customFrom).toISOString());
      if (customTo) p.set("to", new Date(`${customTo}T23:59:59`).toISOString());
    } else {
      const to = new Date();
      p.set("to", to.toISOString());
      p.set("from", new Date(to.getTime() - Number(range) * 86_400_000).toISOString());
    }
    return p.toString();
    // Recompute only when the controls change, not every render.
  }, [range, granularity, customFrom, customTo]);

  const data = useLoad(() => api.get<AnalyticsSummaryDTO>(`/api/admin/analytics?${query}`), [query]);
  const s = data.data;
  const totals = Object.fromEntries((s?.series ?? []).map((x) => [x.metric, x.points.reduce((a, p) => a + p.value, 0)])) as Record<AnalyticsMetric, number>;
  const active = s?.series.find((x) => x.metric === metric);
  const filled = s && active ? fillSeries(active.points, s.from, s.to, s.granularity) : [];
  const metricDef = METRICS.find((m) => m.key === metric)!;
  const tooManyBuckets = granularity === "hour" && Number(range) > 31;

  return (
    <div>
      <PageHeader title="Analytics" description="Requests, performances, customer growth and loyalty activity over time." />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Period" className="w-44">
          <Select value={range} onChange={(e) => setRange(e.target.value as Range)}>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 12 months</option>
            <option value="custom">Custom range</option>
          </Select>
        </Field>
        {range === "custom" && (
          <>
            <Field label="From" className="w-44"><Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} /></Field>
            <Field label="To" className="w-44"><Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} /></Field>
          </>
        )}
        <Field label="Group by" className="w-36">
          <Select value={granularity} onChange={(e) => setGranularity(e.target.value as AnalyticsGranularity)}>
            {GRANULARITIES.map((g) => <option key={g} value={g}>{g.charAt(0).toUpperCase() + g.slice(1)}</option>)}
          </Select>
        </Field>
        {s && <span className="pb-2 text-xs text-white/35">{formatDate(s.from)} – {formatDate(s.to)}</span>}
      </div>
      {tooManyBuckets && <p className="mb-3 text-xs text-amber-300">Hourly grouping over a long period produces a very dense chart - try Day or Week.</p>}

      {data.error && <div className="mb-4"><ErrorState message={data.error} onRetry={data.reload} /></div>}
      {!s ? !data.error && <Loading rows={6} /> : (
        <div className={`space-y-5 transition-opacity duration-200 ${data.loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {METRICS.map((m) => (
              <button key={m.key} onClick={() => setMetric(m.key)} className={`rounded-2xl text-left ring-offset-2 ring-offset-(--color-ink-950) transition duration-150 ${metric === m.key ? "ring-1 ring-(--color-gold-500)/60" : "hover:opacity-90"}`}>
                <Stat label={m.label} value={totals[m.key]?.toLocaleString() ?? 0} hint={<span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />in this period</span>} />
              </button>
            ))}
          </div>
          <Card title={metricDef.label} description={`Per ${s.granularity} (UTC buckets) · pick a tile above to switch metric`}>
            <BarChart points={filled} color={metricDef.color} granularity={s.granularity} />
          </Card>
          <Card title="Busiest periods" description="Based on song requests in this period.">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Busiest hour" value={s.busiest.hour ?? "–"} />
              <Stat label="Busiest day" value={s.busiest.day ?? "–"} />
              <Stat label="Busiest week" value={s.busiest.week ? <span className="text-xl">w/c {formatDate(s.busiest.week)}</span> : "–"} />
              <Stat label="Busiest month" value={s.busiest.month ? <span className="text-xl">{new Date(s.busiest.month).toLocaleString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}</span> : "–"} />
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function BarChart({ points, color, granularity }: { points: AnalyticsPointDTO[]; color: string; granularity: AnalyticsGranularity }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((a, p) => a + p.value, 0);
  const ticks = [max, Math.round(max / 2), 0].filter((v, i, a) => a.indexOf(v) === i);
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));

  if (points.length === 0) return <p className="py-16 text-center text-sm text-white/35">No buckets in this range.</p>;

  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-56 flex-col justify-between py-0.5 text-right text-[10px] text-white/30 tabular-nums">
          {ticks.map((t) => <span key={t}>{t}</span>)}
        </div>
        <div className="relative h-56 flex-1">
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
            {ticks.map((t) => <div key={t} className="border-t border-dashed border-white/[0.07]" />)}
          </div>
          <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
            {points.map((p, i) => (
              <div key={p.bucket} className="group relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
                <div
                  className="w-full rounded-t-[3px] transition-[height,opacity] duration-200"
                  style={{ height: `${(p.value / max) * 100}%`, minHeight: p.value > 0 ? 3 : 0, background: color, opacity: hover === null || hover === i ? 0.9 : 0.35 }}
                />
                {hover === i && (
                  <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-lg border border-white/10 bg-(--color-ink-800) px-2.5 py-1.5 text-xs whitespace-nowrap shadow-xl">
                    <div className="text-white/50">{bucketLabel(p.bucket, granularity)}</div>
                    <div className="font-semibold text-white tabular-nums">{p.value.toLocaleString()}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="relative mt-2 ml-8 h-4 text-[10px] text-white/30">
        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <span key={p.bucket} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / points.length) * 100}%` }}>
              {bucketLabel(p.bucket, granularity)}
            </span>
          ) : null
        )}
      </div>
      {total === 0 && <p className="mt-3 text-center text-xs text-white/35">No activity recorded in this period.</p>}
    </div>
  );
}
