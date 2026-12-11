"use client";

import type {
  CastVotePayload,
  CompetitionDTO,
  ContestantDTO,
  JudgeDTO,
  VoteTallyEntryDTO,
  VotingRoundDTO,
  VotingRoundResultsDTO,
} from "@gomok/shared";
import { api } from "./api";

export interface CompetitionDetailDTO {
  competition: CompetitionDTO;
  contestants: ContestantDTO[];
  judges: Array<{ id: string; name: string }>;
  rounds: VotingRoundDTO[];
}

export interface PublicRoundDTO {
  results: VotingRoundResultsDTO | null;
  competitionName: string | null;
}

/** Thin client for routes/voting.routes.ts (mounted at /api/voting). */
export const votingApi = {
  // Staff
  listCompetitions: () => api.get<{ competitions: CompetitionDTO[] }>("/api/voting/competitions").then((r) => r.competitions),
  createCompetition: (input: { name: string; judgeWeight: number; crowdWeight: number }) =>
    api.post<{ competition: CompetitionDTO }>("/api/voting/competitions", input).then((r) => r.competition),
  getCompetition: (id: string) => api.get<CompetitionDetailDTO>(`/api/voting/competitions/${id}`),
  addContestant: (competitionId: string, input: { name: string; era?: string; displayOrder?: number }) =>
    api.post<{ contestant: ContestantDTO }>(`/api/voting/competitions/${competitionId}/contestants`, input).then((r) => r.contestant),
  addJudge: (competitionId: string, name: string) =>
    api.post<{ judge: JudgeDTO }>(`/api/voting/competitions/${competitionId}/judges`, { name }).then((r) => r.judge),
  createRound: (competitionId: string, input: { label: string; contestantIds: string[] }) =>
    api.post<{ round: VotingRoundDTO }>(`/api/voting/competitions/${competitionId}/rounds`, input).then((r) => r.round),
  openRound: (roundId: string) => api.post<{ round: VotingRoundDTO }>(`/api/voting/rounds/${roundId}/open`).then((r) => r.round),
  closeRound: (roundId: string) => api.post<{ round: VotingRoundDTO }>(`/api/voting/rounds/${roundId}/close`).then((r) => r.round),
  revealRound: (roundId: string) => api.post<VotingRoundResultsDTO>(`/api/voting/rounds/${roundId}/reveal`),
  staffResults: (roundId: string) => api.get<VotingRoundResultsDTO>(`/api/voting/rounds/${roundId}/results`),

  // Public (judges + crowd phones, TV)
  currentRound: () => api.get<PublicRoundDTO>("/api/voting/public/current-round"),
  publicRound: (roundId: string) => api.get<PublicRoundDTO>(`/api/voting/public/rounds/${roundId}`),
  judgeSession: (roundId: string, accessCode: string) =>
    api.post<{ judgeName: string; scores: Array<{ contestantId: string; score: number }> }>("/api/voting/public/judge-session", {
      roundId,
      accessCode,
    }),
  vote: (payload: CastVotePayload) => api.post<{ ok: true }>("/api/voting/public/vote", payload),
  qrFor: (url: string) => api.get<{ dataUrl: string }>(`/api/voting/public/qr?url=${encodeURIComponent(url)}`).then((r) => r.dataUrl),
};

export interface RankedContestant {
  contestant: ContestantDTO;
  tally: VoteTallyEntryDTO | null;
  rank: number;
}

/** Contestants joined with their tally rows, best first (ties share a rank). */
export function rankResults(results: VotingRoundResultsDTO): RankedContestant[] {
  const byId = new Map(results.tally.map((t) => [t.contestantId, t]));
  const rows = results.round.contestants.map((c) => ({ contestant: c, tally: byId.get(c.id) ?? null, rank: 0 }));
  rows.sort((a, b) => (b.tally?.weightedScore ?? 0) - (a.tally?.weightedScore ?? 0));
  let lastScore: number | null = null;
  let lastRank = 0;
  rows.forEach((row, i) => {
    const score = Math.round((row.tally?.weightedScore ?? 0) * 100) / 100;
    if (score !== lastScore) {
      lastRank = i + 1;
      lastScore = score;
    }
    row.rank = lastRank;
  });
  return rows;
}

/** The public vote-page link encoded in QR codes (round-specific when given, else "whatever round is open"). */
export function votePageUrl(roundId?: string, judge = false): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const params = new URLSearchParams();
  if (roundId) params.set("round", roundId);
  if (judge) params.set("judge", "1");
  const qs = params.toString();
  return `${origin}/vote${qs ? `?${qs}` : ""}`;
}
