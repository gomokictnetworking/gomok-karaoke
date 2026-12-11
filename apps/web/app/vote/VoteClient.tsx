"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ContestantDTO, VotingRoundResultsDTO } from "@gomok/shared";
import { useVenue } from "@/lib/useVenue";
import { useVotingUpdates } from "@/lib/votingRealtime";
import { rankResults, votingApi } from "@/lib/votingApi";
import { ApiError } from "@/lib/api";

const DEVICE_KEY = "gomok:voterDeviceId";
const JUDGE_CODE_KEY = "gomok:judgeCode";
const pickKey = (roundId: string) => `gomok:vote:${roundId}`;

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function deviceId(): string {
  const s = store();
  let id = s?.getItem(DEVICE_KEY) ?? null;
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    s?.setItem(DEVICE_KEY, id);
  }
  return id;
}

function msg(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

type Loaded = { results: VotingRoundResultsDTO | null; competitionName: string | null };

export default function VoteClient() {
  const params = useSearchParams();
  const router = useRouter();
  const pinnedRoundId = params.get("round");
  const judgeMode = params.get("judge") === "1";
  const { venue, error: venueError } = useVenue();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const dataRef = useRef<Loaded | null>(null);
  dataRef.current = data;

  const load = useCallback(() => {
    (pinnedRoundId ? votingApi.publicRound(pinnedRoundId) : votingApi.currentRound())
      .then((d) => {
        setData(d);
        setLoadError(null);
      })
      .catch((err) => setLoadError(msg(err, "Couldn't reach the venue. Check you're on the venue Wi-Fi.")));
  }, [pinnedRoundId]);

  useEffect(load, [load]);

  useVotingUpdates(
    venue?.id ?? null,
    "public",
    (r) => {
      const currentId = dataRef.current?.results?.round.id;
      if (currentId === r.round.id) {
        setData((prev) => (prev ? { ...prev, results: r } : prev));
      } else if (!pinnedRoundId && r.round.status === "OPEN") {
        // Following "the current round": jump to the newly opened one (re-read for the competition name).
        setData((prev) => ({ results: r, competitionName: prev?.competitionName ?? null }));
        load();
      }
    },
    load
  );

  const setMode = (judge: boolean) => {
    const next = new URLSearchParams(params.toString());
    if (judge) next.set("judge", "1");
    else next.delete("judge");
    router.replace(`/vote${next.toString() ? `?${next}` : ""}`);
  };

  const results = data?.results ?? null;

  return (
    <main className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_top,rgba(230,184,0,0.10),transparent_55%)] px-4 pb-10 pt-6">
      <div className="mx-auto max-w-md">
        <header className="mb-6 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-(--color-gold-400)">{data?.competitionName ?? venue?.name ?? "Live vote"}</p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-white">{results ? results.round.label : "Live vote"}</h1>
          {results && <StatusLine status={results.round.status} />}
        </header>

        {venueError || loadError ? (
          <Card>
            <p className="text-center text-white/70">{loadError ?? venueError}</p>
            <button onClick={load} className="mx-auto mt-4 block rounded-xl border border-white/15 px-5 py-3 text-sm text-white/80 transition hover:bg-white/5">
              Try again
            </button>
          </Card>
        ) : !data ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[0.05]" />
            ))}
          </div>
        ) : !results ? (
          <Card>
            <div className="py-6 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 text-2xl text-white/40">★</div>
              <p className="text-lg font-medium text-white/80">No vote is open right now</p>
              <p className="mt-1 text-sm text-white/40">Keep this page open. It switches on by itself the moment voting starts.</p>
            </div>
          </Card>
        ) : judgeMode ? (
          <JudgePanel results={results} />
        ) : (
          <CrowdPanel results={results} />
        )}

        <div className="mt-8 text-center">
          <button onClick={() => setMode(!judgeMode)} className="text-sm text-white/40 underline-offset-4 transition-colors hover:text-white/70 hover:underline">
            {judgeMode ? "Not a judge? Vote with the crowd" : "Judging tonight? Enter your access code"}
          </button>
        </div>
      </div>
    </main>
  );
}

function StatusLine({ status }: { status: string }) {
  const text: Record<string, string> = {
    PENDING: "Voting hasn't opened yet",
    OPEN: "Voting is open",
    CLOSED: "Voting has closed · results coming up",
    REVEALED: "Results are in",
  };
  return (
    <p className="mt-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/60">
      {status === "OPEN" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
      {text[status] ?? status}
    </p>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">{children}</div>;
}

function CrowdPanel({ results }: { results: VotingRoundResultsDTO }) {
  const round = results.round;
  const [pick, setPick] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPick(store()?.getItem(pickKey(round.id)) ?? null);
  }, [round.id]);

  async function vote(c: ContestantDTO) {
    if (round.status !== "OPEN" || sending) return;
    setSending(c.id);
    setError(null);
    try {
      await votingApi.vote({ roundId: round.id, contestantId: c.id, voterKey: deviceId(), voterType: "CROWD" });
      store()?.setItem(pickKey(round.id), c.id);
      setPick(c.id);
    } catch (err) {
      setError(msg(err, "Your vote didn't go through. Try again."));
    } finally {
      setSending(null);
    }
  }

  if (results.revealed) return <ResultsList results={results} highlightId={pick} />;

  const open = round.status === "OPEN";
  return (
    <div>
      <p className="mb-4 text-center text-sm text-white/50">
        {open ? (pick ? "Thanks! You can change your pick until voting closes." : "Tap your favourite performance. One pick per phone.") : pick ? "Your pick is locked in." : "Voting isn't open."}
      </p>
      <ul className="space-y-3">
        {round.contestants.map((c) => {
          const chosen = pick === c.id;
          return (
            <li key={c.id}>
              <button
                onClick={() => vote(c)}
                disabled={!open || sending !== null}
                aria-pressed={chosen}
                className={`flex min-h-[76px] w-full items-center gap-4 rounded-2xl border px-5 py-4 text-left transition-all duration-200 active:scale-[0.98] disabled:active:scale-100 ${
                  chosen
                    ? "border-(--color-gold-500) bg-(--color-gold-500)/15 shadow-[0_0_40px_-12px_rgba(230,184,0,0.6)]"
                    : "border-white/10 bg-white/[0.04] enabled:hover:border-white/25"
                } ${!open && !chosen ? "opacity-50" : ""}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition-colors ${
                    chosen ? "border-(--color-gold-500) bg-(--color-gold-500) text-black" : "border-white/25 text-transparent"
                  }`}
                >
                  ✓
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xl font-semibold tracking-tight text-white">{c.name}</span>
                  {c.era && <span className="block text-xs uppercase tracking-[0.25em] text-white/40">{c.era}</span>}
                </span>
                {sending === c.id && <span className="text-xs text-white/50">Sending…</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-4 py-3 text-center text-sm text-rose-200">{error}</p>}
    </div>
  );
}

function JudgePanel({ results }: { results: VotingRoundResultsDTO }) {
  const round = results.round;
  const [code, setCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [judgeName, setJudgeName] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verify = useCallback(
    async (candidate: string, silent = false) => {
      setVerifying(true);
      setError(null);
      try {
        const session = await votingApi.judgeSession(round.id, candidate);
        setCode(candidate.trim().toUpperCase());
        setJudgeName(session.judgeName);
        setScores(Object.fromEntries(session.scores.map((s) => [s.contestantId, s.score])));
        store()?.setItem(JUDGE_CODE_KEY, candidate.trim().toUpperCase());
      } catch (err) {
        setCode(null);
        setJudgeName(null);
        if (!silent) setError(msg(err, "Couldn't check that code."));
        if (err instanceof ApiError && err.status === 403) store()?.removeItem(JUDGE_CODE_KEY);
      } finally {
        setVerifying(false);
      }
    },
    [round.id]
  );

  // Re-sign-in silently with the remembered code (refresh, or the next round).
  useEffect(() => {
    const saved = store()?.getItem(JUDGE_CODE_KEY);
    if (saved) void verify(saved, true);
  }, [verify]);

  async function score(contestantId: string, value: number) {
    if (!code || round.status !== "OPEN") return;
    setSaving(contestantId);
    setError(null);
    const previous = scores[contestantId];
    setScores((s) => ({ ...s, [contestantId]: value }));
    try {
      await votingApi.vote({ roundId: round.id, contestantId, voterKey: code, voterType: "JUDGE", score: value });
    } catch (err) {
      setScores((s) => {
        const next = { ...s };
        if (previous === undefined) delete next[contestantId];
        else next[contestantId] = previous;
        return next;
      });
      setError(msg(err, "That score didn't save. Try again."));
    } finally {
      setSaving(null);
    }
  }

  if (!code || !judgeName) {
    return (
      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (codeInput.trim()) void verify(codeInput);
          }}
        >
          <label htmlFor="judge-code" className="block text-center text-sm font-medium text-white/70">
            Judge access code
          </label>
          <input
            id="judge-code"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoComplete="one-time-code"
            maxLength={12}
            placeholder="ABC234"
            className="mt-3 w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-4 text-center font-mono text-3xl tracking-[0.35em] text-white placeholder:text-white/15 outline-none transition focus:border-(--color-gold-500)/60 focus:ring-2 focus:ring-(--color-gold-500)/20"
          />
          {error && <p className="mt-3 text-center text-sm text-rose-300">{error}</p>}
          <button
            type="submit"
            disabled={verifying || !codeInput.trim()}
            className="mt-4 w-full rounded-2xl bg-(--color-gold-500) py-4 text-lg font-semibold text-black transition hover:bg-(--color-gold-400) active:scale-[0.99] disabled:opacity-40"
          >
            {verifying ? "Checking…" : "Start judging"}
          </button>
        </form>
      </Card>
    );
  }

  if (results.revealed) return <ResultsList results={results} highlightId={null} />;

  const open = round.status === "OPEN";
  const scoredCount = round.contestants.filter((c) => scores[c.id] !== undefined).length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">Judging as</p>
          <p className="font-semibold text-white">{judgeName}</p>
        </div>
        <div className="text-right">
          <p className="text-sm tabular-nums text-white/70">
            {scoredCount}/{round.contestants.length} scored
          </p>
          <button
            onClick={() => {
              store()?.removeItem(JUDGE_CODE_KEY);
              setCode(null);
              setJudgeName(null);
              setCodeInput("");
            }}
            className="text-xs text-white/35 transition-colors hover:text-white/70"
          >
            Sign out
          </button>
        </div>
      </div>
      {!open && <p className="mb-4 text-center text-sm text-white/50">Scoring is {round.status === "PENDING" ? "not open yet" : "closed"}. Your scores are saved.</p>}
      <ul className="space-y-4">
        {round.contestants.map((c) => (
          <li key={c.id} className="rounded-3xl border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold tracking-tight text-white">{c.name}</p>
                {c.era && <p className="text-xs uppercase tracking-[0.25em] text-white/40">{c.era}</p>}
              </div>
              <span className={`text-2xl font-bold tabular-nums ${scores[c.id] !== undefined ? "text-(--color-gold-400)" : "text-white/20"}`}>
                {saving === c.id ? "…" : (scores[c.id] ?? "–")}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
                const active = scores[c.id] === n;
                return (
                  <button
                    key={n}
                    disabled={!open || saving !== null}
                    onClick={() => score(c.id, n)}
                    aria-label={`Score ${n} for ${c.name}`}
                    aria-pressed={active}
                    className={`h-12 rounded-xl text-lg font-semibold tabular-nums transition-all duration-150 active:scale-95 disabled:active:scale-100 ${
                      active ? "bg-(--color-gold-500) text-black" : "border border-white/10 bg-white/[0.04] text-white/80 enabled:hover:bg-white/10"
                    } ${!open && !active ? "opacity-40" : ""}`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-4 py-3 text-center text-sm text-rose-200">{error}</p>}
    </div>
  );
}

function ResultsList({ results, highlightId }: { results: VotingRoundResultsDTO; highlightId: string | null }) {
  const ranked = rankResults(results);
  const max = Math.max(1, ...ranked.map((r) => r.tally?.weightedScore ?? 0));
  return (
    <ul className="space-y-3">
      {ranked.map((r, i) => {
        const winner = r.rank === 1;
        return (
          <li
            key={r.contestant.id}
            className={`animate-[fade-up_500ms_ease-out_backwards] rounded-2xl border p-4 ${winner ? "border-(--color-gold-500)/60 bg-(--color-gold-500)/10" : "border-white/10 bg-white/[0.03]"}`}
            style={{ animationDelay: `${(ranked.length - 1 - i) * 250}ms` }}
          >
            <div className="flex items-center gap-3">
              <span className={`w-7 text-xl tabular-nums font-bold ${winner ? "text-(--color-gold-400)" : "text-white/35"}`}>{r.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold text-white">
                  {r.contestant.name}
                  {highlightId === r.contestant.id && <span className="ml-2 text-xs font-normal text-(--color-gold-400)">your pick</span>}
                </span>
                <span className="block text-xs text-white/40">
                  Judges {(r.tally?.judgeScore ?? 0).toFixed(1)} · Crowd {Math.round(r.tally?.crowdSharePct ?? 0)}%
                </span>
              </span>
              <span className="text-xl font-bold tabular-nums text-white">{(r.tally?.weightedScore ?? 0).toFixed(1)}</span>
            </div>
            <div className="ml-10 mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${winner ? "bg-(--color-gold-500)" : "bg-white/50"}`} style={{ width: `${((r.tally?.weightedScore ?? 0) / max) * 100}%` }} />
            </div>
          </li>
        );
      })}
      <style>{`@keyframes fade-up { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }`}</style>
    </ul>
  );
}
