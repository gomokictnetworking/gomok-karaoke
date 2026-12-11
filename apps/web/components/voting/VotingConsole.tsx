"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { CompetitionDTO, JudgeDTO, VotingRoundDTO, VotingRoundResultsDTO } from "@gomok/shared";
import type { AuthUser } from "@/lib/useAuth";
import { useVenue } from "@/lib/useVenue";
import { useVotingUpdates } from "@/lib/votingRealtime";
import { votingApi, votePageUrl, type CompetitionDetailDTO } from "@/lib/votingApi";
import { Badge, EmptyState, InlineError, Panel, SmallButton, Skeleton, errorMessage, inputClass } from "@/components/operator/ui";
import TallyTable from "./TallyTable";
import QrLink from "./QrLink";

const ROUND_TONE: Record<string, "neutral" | "gold" | "green" | "rose"> = {
  PENDING: "neutral",
  OPEN: "green",
  CLOSED: "gold",
  REVEALED: "gold",
};

/** Staff console for live judge + crowd voting (Battle of Eras). */
export default function VotingConsole({ user }: { user: AuthUser }) {
  const { venue } = useVenue();
  const [competitions, setCompetitions] = useState<CompetitionDTO[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CompetitionDetailDTO | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [results, setResults] = useState<Record<string, VotingRoundResultsDTO>>({});
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const loadCompetitions = useCallback(() => {
    votingApi
      .listCompetitions()
      .then((list) => {
        setCompetitions(list);
        setListError(null);
        setSelectedId((cur) => cur ?? list[0]?.id ?? null);
      })
      .catch((err) => setListError(errorMessage(err, "Could not load competitions")));
  }, []);

  const loadDetail = useCallback((id: string) => {
    setDetailLoading(true);
    votingApi
      .getCompetition(id)
      .then(async (d) => {
        setDetail(d);
        // Live tallies for every round that has started.
        const started = d.rounds.filter((r) => r.status !== "PENDING");
        const fetched = await Promise.all(started.map((r) => votingApi.staffResults(r.id).catch(() => null)));
        setResults((prev) => {
          const next = { ...prev };
          for (const f of fetched) if (f) next[f.round.id] = f;
          return next;
        });
      })
      .catch((err) => setError(errorMessage(err, "Could not load this competition")))
      .finally(() => setDetailLoading(false));
  }, []);

  useEffect(loadCompetitions, [loadCompetitions]);
  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  const { connected } = useVotingUpdates(
    venue?.id ?? null,
    "staff",
    (r) => {
      setResults((prev) => ({ ...prev, [r.round.id]: r }));
      setDetail((d) => (d && d.competition.id === r.round.competitionId ? { ...d, rounds: d.rounds.map((x) => (x.id === r.round.id ? r.round : x)) } : d));
    },
    () => selectedId && loadDetail(selectedId)
  );

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,rgba(230,184,0,0.06),transparent_55%)] p-4 lg:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-(--color-gold-400)/80">Live voting</div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">{venue?.name ?? "Competitions"}</h1>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-white/40">
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-400" : "bg-rose-400 animate-pulse"}`} />
            {connected ? "Live tally" : "Reconnecting…"} · {user.email}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a href="/display" target="_blank" rel="noreferrer" className={navLink}>
            Display
          </a>
          <Link href="/operator" className={navLink}>
            ← Operator station
          </Link>
        </div>
      </header>

      {error && (
        <div className="mb-4">
          <InlineError message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-5">
          <Panel title="Competitions">
            {listError ? (
              <InlineError message={listError} />
            ) : competitions === null ? (
              <div className="space-y-2">
                <Skeleton className="h-11" />
                <Skeleton className="h-11" />
              </div>
            ) : competitions.length === 0 ? (
              <EmptyState icon="★" title="No competitions yet" hint="Create one below to start adding contestants and judges." />
            ) : (
              <ul className="space-y-1">
                {competitions.map((c) => (
                  <li key={c.id}>
                    <button
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors duration-150 ${
                        selectedId === c.id ? "bg-white/[0.08] text-white" : "text-white/60 hover:bg-white/[0.04] hover:text-white"
                      }`}
                    >
                      <div className="truncate text-sm font-medium">{c.name}</div>
                      <div className="text-[11px] text-white/35">
                        Judges {Math.round(c.judgeWeight * 100)}% · Crowd {Math.round(c.crowdWeight * 100)}%
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <NewCompetitionForm
            onCreated={(c) => {
              setCompetitions((prev) => [c, ...(prev ?? [])]);
              setSelectedId(c.id);
            }}
            onError={setError}
          />
          <Panel title="Venue vote link">
            <p className="mb-3 text-xs leading-relaxed text-white/40">
              One QR for the whole night: it always opens whichever round is live. Judges use the same page and enter their code.
            </p>
            <QrLink url={votePageUrl()} label="Crowd & judges" />
          </Panel>
        </aside>

        <main className="min-w-0">
          {!selectedId ? (
            <Panel title="Competition">
              <EmptyState icon="★" title="Pick or create a competition" />
            </Panel>
          ) : !detail || detail.competition.id !== selectedId ? (
            detailLoading ? (
              <div className="space-y-5">
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-64 rounded-2xl" />
              </div>
            ) : null
          ) : (
            <CompetitionView detail={detail} results={results} onChanged={() => loadDetail(detail.competition.id)} onError={setError} />
          )}
        </main>
      </div>
    </div>
  );
}

const navLink =
  "rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white/70 transition-colors duration-150 hover:border-white/20 hover:text-white";

const fieldLabel = "mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/40";

function NewCompetitionForm({ onCreated, onError }: { onCreated: (c: CompetitionDTO) => void; onError: (m: string) => void }) {
  const [name, setName] = useState("");
  const [judgePct, setJudgePct] = useState(70);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      onCreated(await votingApi.createCompetition({ name: name.trim(), judgeWeight: judgePct / 100, crowdWeight: (100 - judgePct) / 100 }));
      setName("");
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="New competition">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className={fieldLabel} htmlFor="comp-name">
            Name
          </label>
          <input id="comp-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Battle of Eras" className={inputClass} />
        </div>
        <div>
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">Score weighting</span>
          <div className="mb-2 flex items-baseline justify-between text-sm tabular-nums">
            <span className="text-white/80">
              Judges <span className="font-semibold text-(--color-gold-400)">{judgePct}%</span>
            </span>
            <span className="text-white/80">
              Crowd <span className="font-semibold text-white">{100 - judgePct}%</span>
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={judgePct}
            onChange={(e) => setJudgePct(Number(e.target.value))}
            aria-label="Judge weight"
            className="h-1.5 w-full accent-(--color-gold-500)"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="w-full rounded-xl bg-(--color-gold-500) py-2.5 text-sm font-semibold text-black transition hover:bg-(--color-gold-400) active:scale-[0.99] disabled:opacity-40"
        >
          {busy ? "Creating…" : "Create competition"}
        </button>
      </form>
    </Panel>
  );
}

function CompetitionView({
  detail,
  results,
  onChanged,
  onError,
}: {
  detail: CompetitionDetailDTO;
  results: Record<string, VotingRoundResultsDTO>;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const { competition, contestants, judges, rounds } = detail;
  const [newJudge, setNewJudge] = useState<JudgeDTO | null>(null);
  const liveRound = rounds.find((r) => r.status === "OPEN");

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-(--color-gold-500)/[0.08] via-white/[0.02] to-transparent p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">{competition.name}</h2>
            <p className="mt-1 text-sm text-white/45">
              Judges {Math.round(competition.judgeWeight * 100)}% · Crowd {Math.round(competition.crowdWeight * 100)}% · {contestants.length} contestant
              {contestants.length === 1 ? "" : "s"} · {judges.length} judge{judges.length === 1 ? "" : "s"} · {rounds.length} round{rounds.length === 1 ? "" : "s"}
            </p>
          </div>
          {liveRound ? <Badge tone="green">● {liveRound.label} is live</Badge> : <Badge>No round open</Badge>}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <ContestantsPanel competitionId={competition.id} contestants={contestants} onChanged={onChanged} onError={onError} />
        <JudgesPanel
          competitionId={competition.id}
          judges={judges}
          newJudge={newJudge}
          onAdded={(j) => {
            setNewJudge(j);
            onChanged();
          }}
          onDismissCode={() => setNewJudge(null)}
          onError={onError}
        />
      </div>

      <NewRoundForm competitionId={competition.id} contestants={contestants} roundCount={rounds.length} onCreated={onChanged} onError={onError} />

      {rounds.length === 0 ? (
        <Panel title="Rounds">
          <EmptyState icon="◎" title="No rounds yet" hint="Create a round with the contestants who are performing, then open it when they've sung." />
        </Panel>
      ) : (
        [...rounds].reverse().map((round) => (
          <RoundCard
            key={round.id}
            round={round}
            results={results[round.id] ?? null}
            judgeWeight={competition.judgeWeight}
            crowdWeight={competition.crowdWeight}
            anotherRoundOpen={!!liveRound && liveRound.id !== round.id}
            onError={onError}
          />
        ))
      )}
    </div>
  );
}

function ContestantsPanel({
  competitionId,
  contestants,
  onChanged,
  onError,
}: {
  competitionId: string;
  contestants: CompetitionDetailDTO["contestants"];
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const [name, setName] = useState("");
  const [era, setEra] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await votingApi.addContestant(competitionId, {
        name: name.trim(),
        era: era.trim() || undefined,
        displayOrder: contestants.length + 1,
      });
      setName("");
      setEra("");
      onChanged();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={`Contestants · ${contestants.length}`}>
      {contestants.length === 0 ? (
        <p className="mb-3 text-sm text-white/35">Add the singers or teams competing.</p>
      ) : (
        <ul className="mb-3 space-y-1">
          {contestants.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm">
              <span className="w-5 text-xs tabular-nums text-white/30">{i + 1}</span>
              <span className="flex-1 truncate text-white/85">{c.name}</span>
              {c.era && <span className="text-xs text-white/40">{c.era}</span>}
              {c.isEliminated && <Badge tone="rose">Out</Badge>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Name" className={inputClass} aria-label="Contestant name" />
        <input value={era} onChange={(e) => setEra(e.target.value)} maxLength={60} placeholder="Era (e.g. 80s)" className={`${inputClass} max-w-[9rem]`} aria-label="Era" />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="shrink-0 rounded-lg bg-(--color-gold-500) px-4 text-sm font-semibold text-black transition hover:bg-(--color-gold-400) disabled:opacity-30"
        >
          Add
        </button>
      </form>
    </Panel>
  );
}

function JudgesPanel({
  competitionId,
  judges,
  newJudge,
  onAdded,
  onDismissCode,
  onError,
}: {
  competitionId: string;
  judges: CompetitionDetailDTO["judges"];
  newJudge: JudgeDTO | null;
  onAdded: (j: JudgeDTO) => void;
  onDismissCode: () => void;
  onError: (m: string) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      onAdded(await votingApi.addJudge(competitionId, name.trim()));
      setName("");
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={`Judges · ${judges.length}`}>
      {newJudge && (
        <div className="mb-3 rounded-xl border border-(--color-gold-500)/40 bg-(--color-gold-500)/[0.08] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-(--color-gold-400)">Access code for {newJudge.name}</div>
          <div className="my-2 font-mono text-3xl font-bold tracking-[0.3em] text-white" data-testid="judge-code">
            {newJudge.accessCode}
          </div>
          <p className="text-xs text-white/55">Write it down or hand it over now. It is only shown once and can&rsquo;t be looked up later.</p>
          <div className="mt-3 flex gap-2">
            <SmallButton onClick={() => navigator.clipboard?.writeText(newJudge.accessCode).catch(() => undefined)}>Copy code</SmallButton>
            <SmallButton onClick={onDismissCode}>Done</SmallButton>
          </div>
        </div>
      )}
      {judges.length === 0 ? (
        <p className="mb-3 text-sm text-white/35">Each judge gets a private access code for the vote page.</p>
      ) : (
        <ul className="mb-3 flex flex-wrap gap-1.5">
          {judges.map((j) => (
            <li key={j.id} className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-sm text-white/80">
              {j.name}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Judge name" className={inputClass} aria-label="Judge name" />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="shrink-0 rounded-lg bg-(--color-gold-500) px-4 text-sm font-semibold text-black transition hover:bg-(--color-gold-400) disabled:opacity-30"
        >
          Add
        </button>
      </form>
    </Panel>
  );
}

function NewRoundForm({
  competitionId,
  contestants,
  roundCount,
  onCreated,
  onError,
}: {
  competitionId: string;
  contestants: CompetitionDetailDTO["contestants"];
  roundCount: number;
  onCreated: () => void;
  onError: (m: string) => void;
}) {
  const eligible = contestants.filter((c) => !c.isEliminated);
  const [label, setLabel] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const eligibleKey = eligible.map((c) => c.id).join(",");

  useEffect(() => {
    setPicked(new Set(eligibleKey ? eligibleKey.split(",") : []));
  }, [eligibleKey]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const finalLabel = label.trim() || `Round ${roundCount + 1}`;
    if (picked.size === 0) return;
    setBusy(true);
    try {
      await votingApi.createRound(competitionId, { label: finalLabel, contestantIds: [...picked] });
      setLabel("");
      onCreated();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="New round">
      {eligible.length === 0 ? (
        <p className="text-sm text-white/35">Add contestants first.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder={`Round ${roundCount + 1}`} className={inputClass} aria-label="Round label" />
          <div className="flex flex-wrap gap-1.5">
            {eligible.map((c) => {
              const on = picked.has(c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  aria-pressed={on}
                  onClick={() =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (on) next.delete(c.id);
                      else next.add(c.id);
                      return next;
                    })
                  }
                  className={`rounded-lg border px-3 py-1.5 text-sm transition-colors duration-150 ${
                    on ? "border-(--color-gold-500)/50 bg-(--color-gold-500)/10 text-white" : "border-white/10 bg-white/[0.02] text-white/45 hover:text-white/80"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {c.name}
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={busy || picked.size === 0}
            className="rounded-xl bg-(--color-gold-500) px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-(--color-gold-400) active:scale-[0.99] disabled:opacity-40"
          >
            {busy ? "Creating…" : `Create round with ${picked.size}`}
          </button>
        </form>
      )}
    </Panel>
  );
}

function RoundCard({
  round,
  results,
  judgeWeight,
  crowdWeight,
  anotherRoundOpen,
  onError,
}: {
  round: VotingRoundDTO;
  results: VotingRoundResultsDTO | null;
  judgeWeight: number;
  crowdWeight: number;
  anotherRoundOpen: boolean;
  onError: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const status = round.status;

  return (
    <Panel
      title={
        <span className="flex items-center gap-2 normal-case tracking-normal">
          <span className="text-base font-semibold text-white">{round.label}</span>
          <Badge tone={ROUND_TONE[status]}>{status === "OPEN" ? "● Voting open" : status.toLowerCase()}</Badge>
        </span>
      }
      right={
        <div className="flex gap-1.5" data-testid={`round-actions-${round.id}`}>
          {(status === "PENDING" || status === "CLOSED") && (
            <SmallButton
              variant={status === "PENDING" ? "gold" : "ghost"}
              disabled={busy || anotherRoundOpen}
              title={anotherRoundOpen ? "Close the open round first" : undefined}
              onClick={() => act(() => votingApi.openRound(round.id))}
            >
              {status === "PENDING" ? "Open voting" : "Reopen"}
            </SmallButton>
          )}
          {status === "OPEN" && (
            <SmallButton variant="gold" disabled={busy} onClick={() => act(() => votingApi.closeRound(round.id))}>
              Close voting
            </SmallButton>
          )}
          {status === "CLOSED" && (
            <SmallButton variant="gold" disabled={busy} onClick={() => act(() => votingApi.revealRound(round.id))}>
              Reveal results
            </SmallButton>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div>
          {status === "PENDING" ? (
            <p className="text-sm text-white/40">
              {round.contestants.map((c) => c.name).join(" · ")} — open voting once everyone has performed. Phones and the TV will switch to this round automatically.
            </p>
          ) : results ? (
            <TallyTable results={results} judgeWeight={judgeWeight} crowdWeight={crowdWeight} />
          ) : (
            <Skeleton className="h-32" />
          )}
          {status === "CLOSED" && <p className="mt-2 text-xs text-white/40">The crowd and the TV can&rsquo;t see these numbers until you reveal.</p>}
          {status === "REVEALED" && <p className="mt-2 text-xs text-white/40">Revealed — the TV is showing the results.</p>}
        </div>
        {status !== "REVEALED" && <QrLink url={votePageUrl(round.id)} label="This round" />}
      </div>
    </Panel>
  );
}
