"use client";

import type { VotingRoundResultsDTO } from "@gomok/shared";
import { rankResults } from "@/lib/votingApi";

/** Live staff tally: weighted score bar with the judge and crowd components broken out. */
export default function TallyTable({ results, judgeWeight, crowdWeight }: { results: VotingRoundResultsDTO; judgeWeight: number; crowdWeight: number }) {
  const ranked = rankResults(results);
  const totalCrowd = results.tally.reduce((s, t) => s + t.crowdVotes, 0);
  const maxScore = Math.max(1, ...ranked.map((r) => r.tally?.weightedScore ?? 0));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-[11px] text-white/35">
        <span>
          Weighted = judges {Math.round(judgeWeight * 100)}% + crowd {Math.round(crowdWeight * 100)}%
        </span>
        <span>
          {totalCrowd} crowd vote{totalCrowd === 1 ? "" : "s"}
        </span>
      </div>
      <ul className="space-y-1.5">
        {ranked.map((r) => {
          const t = r.tally;
          const leader = r.rank === 1 && (t?.weightedScore ?? 0) > 0;
          return (
            <li key={r.contestant.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
              <div className="flex items-center gap-3">
                <span className={`w-5 text-sm tabular-nums ${leader ? "text-(--color-gold-400)" : "text-white/35"}`}>{r.rank}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">
                  {r.contestant.name}
                  {r.contestant.era && <span className="ml-1.5 text-xs font-normal text-white/35">{r.contestant.era}</span>}
                </span>
                <span className="text-sm tabular-nums text-white">{(t?.weightedScore ?? 0).toFixed(1)}</span>
              </div>
              <div className="ml-8 mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${leader ? "bg-(--color-gold-500)" : "bg-white/40"}`}
                  style={{ width: `${((t?.weightedScore ?? 0) / maxScore) * 100}%` }}
                />
              </div>
              <div className="ml-8 mt-1 flex gap-3 text-[11px] text-white/40">
                <span>Judges avg {(t?.judgeScore ?? 0).toFixed(1)}/10</span>
                <span>
                  Crowd {t?.crowdVotes ?? 0} ({Math.round(t?.crowdSharePct ?? 0)}%)
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
