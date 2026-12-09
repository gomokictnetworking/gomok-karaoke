// Live judge + crowd voting (Battle of Eras). See apps/server/src/services/votingService.ts.

export type CompetitionStatus = "DRAFT" | "ACTIVE" | "CLOSED";
export type VotingRoundStatus = "PENDING" | "OPEN" | "CLOSED" | "REVEALED";
export type VoterType = "JUDGE" | "CROWD";

export interface CompetitionDTO {
  id: string;
  venueId: string;
  name: string;
  judgeWeight: number;
  crowdWeight: number;
  status: CompetitionStatus;
}

export interface ContestantDTO {
  id: string;
  competitionId: string;
  name: string;
  era: string | null;
  displayOrder: number;
  isEliminated: boolean;
}

export interface JudgeDTO {
  id: string;
  name: string;
  /** Shown to staff once at creation; the judge types it into their vote screen. */
  accessCode: string;
}

export interface VotingRoundDTO {
  id: string;
  competitionId: string;
  label: string;
  status: VotingRoundStatus;
  contestants: ContestantDTO[];
}

export interface VoteTallyEntryDTO {
  contestantId: string;
  judgeScore: number;
  crowdVotes: number;
  crowdSharePct: number;
  weightedScore: number;
}

export interface VotingRoundResultsDTO {
  round: VotingRoundDTO;
  /** Empty for public callers until the round is revealed. */
  tally: VoteTallyEntryDTO[];
  revealed: boolean;
}

export interface CastVotePayload {
  roundId: string;
  contestantId: string;
  /** Judge access code for JUDGE votes; anonymous per-device id for CROWD votes. */
  voterKey: string;
  voterType: VoterType;
  /** JUDGE only, 1-10. */
  score?: number;
}
