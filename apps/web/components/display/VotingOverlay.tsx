"use client";

import { useEffect, useState } from "react";
import type { DisplayVotingState } from "@/lib/displayFeed";
import { rankResults, votePageUrl, votingApi } from "@/lib/votingApi";

/** How long the reveal holds the screen before karaoke takes over again. */
export const REVEAL_HOLD_MS = 60_000;
/** Seconds between each contestant's reveal, lowest score first, winner last. */
const REVEAL_STEP_MS = 1800;

function useVoteQr() {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    votingApi
      .qrFor(votePageUrl())
      .then(setQr)
      .catch(() => setQr(null));
  }, []);
  return qr;
}

export function shouldShowVoting(voting: DisplayVotingState | null, now: number): boolean {
  if (!voting) return false;
  const status = voting.results.round.status;
  if (status === "OPEN" || status === "CLOSED") return true;
  if (status === "REVEALED") return voting.results.revealed && now - voting.receivedAt < REVEAL_HOLD_MS;
  return false;
}

/**
 * Live voting on the TV. While a round is open: contestants + a QR to the
 * vote page (a slim band during a song, full screen between songs). When
 * closed: a "tallying" hold. Once revealed - and only then, the server
 * withholds tallies until staff reveal - a staged countdown reveal.
 */
export default function VotingOverlay({ voting, compact }: { voting: DisplayVotingState; compact: boolean }) {
  const { results, competitionName } = voting;
  const status = results.round.status;
  const qr = useVoteQr();

  if (status === "REVEALED" && results.revealed) return <RevealScreen voting={voting} />;

  if (status === "OPEN" && compact) {
    return (
      <div className="pointer-events-none absolute inset-x-[3vw] top-[3vh] z-20 flex animate-[rise-in_600ms_ease-out] items-center gap-[1.6vw] rounded-2xl border border-(--venue-accent)/30 bg-black/75 px-[1.6vw] py-[1.4vh] shadow-2xl backdrop-blur-md">
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="" className="h-[10vh] w-[10vh] rounded-lg" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[0.9vw] font-semibold uppercase tracking-[0.35em] text-(--venue-accent)">Voting is open · {results.round.label}</p>
          <p className="mt-[0.4vh] truncate text-[1.6vw] font-semibold text-white">{results.round.contestants.map((c) => c.name).join("  ·  ")}</p>
        </div>
        <p className="shrink-0 text-right text-[1vw] leading-tight text-white/55">
          Scan to vote
          <br />
          <span className="text-white/35">one pick per phone</span>
        </p>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 px-[5vw] text-center backdrop-blur-xl">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--venue-accent)_20%,transparent),transparent_55%)]" />
      <p className="relative text-[1.3vw] font-semibold uppercase tracking-[0.5em] text-(--venue-accent)">{competitionName ?? "Live vote"}</p>
      <h1 className="relative mt-[1.5vh] text-[5vw] font-black leading-none tracking-tight text-white">{results.round.label}</h1>
      <p className="relative mt-[2vh] text-[1.8vw] text-white/60">
        {status === "OPEN" ? "Voting is open. Scan the code and pick your favourite." : "Voting has closed. The judges' scores and your votes are being tallied…"}
      </p>
      <div className="relative mt-[5vh] flex w-full max-w-[85vw] items-center justify-center gap-[3vw]">
        <div className="grid flex-1 gap-[1.2vw]" style={{ gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, results.round.contestants.length))}, minmax(0, 1fr))` }}>
          {results.round.contestants.map((c, i) => (
            <div
              key={c.id}
              className="animate-[rise-in_700ms_ease-out] rounded-2xl border border-white/10 bg-white/[0.04] px-[1.2vw] py-[2.4vh]"
              style={{ animationDelay: `${i * 120}ms`, animationFillMode: "backwards" }}
            >
              <p className="truncate text-[2.2vw] font-bold tracking-tight text-white">{c.name}</p>
              {c.era && <p className="mt-[0.5vh] text-[1.1vw] uppercase tracking-[0.3em] text-white/45">{c.era}</p>}
            </div>
          ))}
        </div>
        {status === "OPEN" && qr && (
          <div className="shrink-0 rounded-3xl bg-white p-[1vw] shadow-[0_0_80px_-10px_color-mix(in_srgb,var(--venue-accent)_60%,transparent)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="Scan to vote" className="h-[24vh] w-[24vh]" />
          </div>
        )}
      </div>
      {status === "CLOSED" && (
        <div className="relative mt-[6vh] h-[2px] w-[24vw] overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-full animate-[shimmer_2s_linear_infinite] bg-[linear-gradient(90deg,transparent,var(--venue-accent),transparent)] bg-[length:200%_100%]" />
        </div>
      )}
    </div>
  );
}

function RevealScreen({ voting }: { voting: DisplayVotingState }) {
  const ranked = rankResults(voting.results);
  const revealOrder = [...ranked].reverse(); // lowest first, winner last
  const [step, setStep] = useState(0);

  useEffect(() => {
    setStep(0);
    const t = setInterval(() => setStep((s) => (s >= revealOrder.length ? s : s + 1)), REVEAL_STEP_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voting.results.round.id]);

  const revealedIds = new Set(revealOrder.slice(0, step).map((r) => r.contestant.id));
  const winnerShown = step >= revealOrder.length;
  const top = ranked[0];
  const maxScore = Math.max(1, ...ranked.map((r) => r.tally?.weightedScore ?? 0));

  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-black px-[6vw] text-center">
      <div
        className={`absolute -inset-[20%] transition-opacity duration-[1500ms] ${winnerShown ? "opacity-100" : "opacity-40"} animate-[slow-drift_30s_ease-in-out_infinite] bg-[radial-gradient(circle_at_50%_40%,color-mix(in_srgb,var(--venue-accent)_30%,transparent),transparent_45%)]`}
      />
      <p className="relative text-[1.3vw] font-semibold uppercase tracking-[0.5em] text-(--venue-accent)">{voting.competitionName ?? "Results"}</p>
      <h1 className="relative mt-[1vh] text-[3.2vw] font-bold tracking-tight text-white/80">{voting.results.round.label} · Results</h1>

      <div className="relative mt-[3vh] h-[18vh]">
        {winnerShown && top ? (
          <div className="animate-[rise-in_900ms_cubic-bezier(0.2,0.8,0.2,1)]">
            <p className="text-[1.2vw] font-semibold uppercase tracking-[0.5em] text-white/50">Winner</p>
            <p className="mt-[1vh] text-[7vw] font-black leading-none tracking-tight text-(--venue-accent) [text-shadow:0_0_80px_color-mix(in_srgb,var(--venue-accent)_50%,transparent)]">
              {ranked.filter((r) => r.rank === 1).map((r) => r.contestant.name).join(" & ")}
            </p>
          </div>
        ) : (
          <p className="pt-[6vh] text-[1.6vw] uppercase tracking-[0.4em] text-white/35">And the scores are…</p>
        )}
      </div>

      <div className="relative mt-[4vh] w-full max-w-[70vw] space-y-[1.4vh]">
        {ranked.map((r) => {
          const shown = revealedIds.has(r.contestant.id);
          const isWinner = r.rank === 1 && winnerShown;
          const t = r.tally;
          return (
            <div
              key={r.contestant.id}
              className={`flex items-center gap-[1.4vw] rounded-2xl border px-[1.4vw] py-[1.4vh] transition-all duration-700 ${
                shown ? "translate-y-0 opacity-100" : "translate-y-[1vh] opacity-0"
              } ${isWinner ? "animate-[winner-glow_2.4s_ease-in-out_infinite] border-(--venue-accent)/60 bg-(--venue-accent)/10" : "border-white/10 bg-white/[0.04]"}`}
            >
              <span className={`w-[3vw] text-left text-[2vw] font-bold tabular-nums ${isWinner ? "text-(--venue-accent)" : "text-white/40"}`}>
                {r.rank}
              </span>
              <div className="w-[20vw] min-w-0 text-left">
                <p className="truncate text-[1.8vw] font-bold text-white">{r.contestant.name}</p>
                {r.contestant.era && <p className="truncate text-[0.9vw] uppercase tracking-[0.3em] text-white/40">{r.contestant.era}</p>}
              </div>
              <div className="h-[1.2vh] flex-1 overflow-hidden rounded-full bg-white/10">
                {shown && (
                  <div
                    className={`h-full origin-left animate-[bar-grow_1200ms_cubic-bezier(0.2,0.8,0.2,1)] rounded-full ${isWinner ? "bg-(--venue-accent)" : "bg-white/60"}`}
                    style={{ width: `${((t?.weightedScore ?? 0) / maxScore) * 100}%` }}
                  />
                )}
              </div>
              <div className="w-[16vw] text-right text-[1vw] leading-tight text-white/55">
                <span className="text-[1.8vw] font-bold tabular-nums text-white">{(t?.weightedScore ?? 0).toFixed(1)}</span>
                <br />
                judges {(t?.judgeScore ?? 0).toFixed(1)} · crowd {Math.round(t?.crowdSharePct ?? 0)}%
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
