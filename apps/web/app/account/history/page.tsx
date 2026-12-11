"use client";

import { useState } from "react";
import type { CustomerPerformanceStatsDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Card, Empty, ErrorBox, Pill, SectionTitle, Segmented, SkeletonList, Stat, cardClass } from "@/components/customer/ui";
import { IconMic, IconStar } from "@/components/customer/icons";
import { MILESTONE_LABELS, QUEUE_STATUS_LABELS, formatDate, useApiData } from "@/lib/customerApi";

export default function HistoryPage() {
  return <AccountShell title="Your history">{() => <History />}</AccountShell>;
}

function History() {
  const [scope, setScope] = useState<"venue" | "all">("venue");
  const { data, error, loading, reload } = useApiData<CustomerPerformanceStatsDTO>(
    `/api/customer/performance-stats${scope === "all" ? "?allVenues=true" : ""}`
  );

  return (
    <div className="space-y-6">
      <Segmented
        label="Show history for"
        value={scope}
        onChange={setScope}
        options={[
          { value: "venue", label: "This venue" },
          { value: "all", label: "All venues" },
        ]}
      />

      {error && !data && <ErrorBox message={error} onRetry={reload} />}
      {!data && !error && <SkeletonList rows={4} label="Loading your history" />}

      {data && (
        <div className={`space-y-6 transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}>
          <Card>
            <div className="grid grid-cols-2 gap-5">
              <Stat value={data.totalPerformances} label="Performances" />
              <Stat value={data.mostPerformedSong ? `${data.mostPerformedSong.count}×` : "-"} label="Top song plays" />
            </div>
            {data.mostPerformedSong && (
              <div className="mt-5 border-t border-white/[0.06] pt-4">
                <p className="text-[11px] uppercase tracking-[0.14em] text-white/40">Signature song</p>
                <p className="mt-1 truncate text-lg font-medium tracking-tight text-white">{data.mostPerformedSong.title}</p>
                <p className="truncate text-sm text-white/45">{data.mostPerformedSong.artist}</p>
              </div>
            )}
          </Card>

          {data.milestones.length > 0 && (
            <section>
              <SectionTitle>Milestones</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {data.milestones.map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center gap-1.5 rounded-full border border-(--color-gold-500)/25 bg-(--color-gold-500)/10 px-3 py-1.5 text-sm text-(--color-gold-400)"
                  >
                    <IconStar className="h-3.5 w-3.5" /> {MILESTONE_LABELS[m] ?? m}
                  </span>
                ))}
              </div>
            </section>
          )}

          {(data.favoriteArtists.length > 0 || data.favoriteGenres.length > 0) && (
            <div className="grid grid-cols-2 gap-2.5">
              <TopList title="Top artists" items={data.favoriteArtists.map((a) => ({ name: a.artist, count: a.count }))} />
              <TopList title="Top genres" items={data.favoriteGenres.map((g) => ({ name: g.genre, count: g.count }))} />
            </div>
          )}

          <section>
            <SectionTitle>Recent songs</SectionTitle>
            {data.recent.length === 0 ? (
              <Empty icon={<IconMic />} title="Nothing sung yet">
                Your performances show up here after you sing while signed in.
              </Empty>
            ) : (
              <ul className="space-y-2">
                {data.recent.map((r) => (
                  <li key={r.id} className={`${cardClass} flex items-center gap-3 p-4`}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-white">{r.songTitle}</div>
                      <div className="truncate text-sm text-white/40">
                        {r.artist}
                        {scope === "all" ? ` · ${r.venueName}` : ""}
                      </div>
                      <div className="mt-0.5 text-xs text-white/30">{formatDate(r.completedAt ?? r.requestedAt)}</div>
                    </div>
                    <Pill tone={r.status === "COMPLETED" ? "green" : "default"}>{QUEUE_STATUS_LABELS[r.status] ?? r.status}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function TopList({ title, items }: { title: string; items: { name: string; count: number }[] }) {
  return (
    <Card className="!p-4">
      <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-white/40">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-white/30">-</p>
      ) : (
        <ol className="space-y-1.5">
          {items.slice(0, 5).map((i, idx) => (
            <li key={i.name} className="flex items-baseline gap-2 text-sm">
              <span className="w-3 shrink-0 text-xs text-white/30">{idx + 1}</span>
              <span className="min-w-0 flex-1 truncate text-white/85">{i.name}</span>
              <span className="shrink-0 text-xs text-white/35">{i.count}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
