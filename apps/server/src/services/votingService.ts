import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../db/pool";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import type {
  CompetitionDTO,
  ContestantDTO,
  VotingRoundDTO,
  VotingRoundResultsDTO,
  VoteTallyEntryDTO,
  JudgeDTO,
} from "@gomok/shared";

function mapCompetition(row: any): CompetitionDTO {
  return {
    id: row.id,
    venueId: row.venue_id,
    name: row.name,
    judgeWeight: Number(row.judge_weight),
    crowdWeight: Number(row.crowd_weight),
    status: row.status,
  };
}

function mapContestant(row: any): ContestantDTO {
  return {
    id: row.id,
    competitionId: row.competition_id,
    name: row.name,
    era: row.era ?? null,
    displayOrder: row.display_order,
    isEliminated: row.is_eliminated,
  };
}

export async function createCompetition(
  venueId: string,
  input: { name: string; judgeWeight?: number; crowdWeight?: number }
): Promise<CompetitionDTO> {
  const { rows } = await pool.query(
    `insert into competitions (venue_id, name, judge_weight, crowd_weight)
     values ($1,$2,coalesce($3,0.7),coalesce($4,0.3)) returning *`,
    [venueId, input.name, input.judgeWeight ?? null, input.crowdWeight ?? null]
  );
  return mapCompetition(rows[0]);
}

export async function listCompetitions(venueId: string): Promise<CompetitionDTO[]> {
  const { rows } = await pool.query(
    "select * from competitions where venue_id = $1 order by created_at desc",
    [venueId]
  );
  return rows.map(mapCompetition);
}

export async function addContestant(
  competitionId: string,
  input: { name: string; era?: string; displayOrder?: number }
): Promise<ContestantDTO> {
  const { rows } = await pool.query(
    `insert into contestants (competition_id, name, era, display_order)
     values ($1,$2,$3,coalesce($4,0)) returning *`,
    [competitionId, input.name, input.era ?? null, input.displayOrder ?? null]
  );
  return mapContestant(rows[0]);
}

export async function addJudge(
  competitionId: string,
  name: string
): Promise<JudgeDTO> {
  // 6 chars from an unambiguous alphabet (no 0/O/1/I), cryptographically random.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const accessCode = Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
  const { rows } = await pool.query(
    "insert into judges (competition_id, name, access_code) values ($1,$2,$3) returning id, name, access_code",
    [competitionId, name, accessCode]
  );
  return { id: rows[0].id, name: rows[0].name, accessCode: rows[0].access_code };
}

/** Throws unless the competition exists and belongs to this venue. */
export async function assertCompetitionInVenue(competitionId: string, venueId: string): Promise<void> {
  const { rows } = await pool.query("select venue_id from competitions where id = $1", [competitionId]);
  if (!rows[0]) throw new NotFoundError("Competition");
  if (rows[0].venue_id !== venueId) throw new ForbiddenError("Competition belongs to another venue");
}

/** Throws unless the round exists and belongs to this venue. */
export async function assertRoundInVenue(roundId: string, venueId: string): Promise<void> {
  const roundVenueId = await getVenueIdForRound(roundId);
  if (roundVenueId !== venueId) throw new ForbiddenError("Round belongs to another venue");
}

export async function getVenueIdForRound(roundId: string): Promise<string> {
  const { rows } = await pool.query(
    `select c.venue_id from voting_rounds r
     join competitions c on c.id = r.competition_id
     where r.id = $1`,
    [roundId]
  );
  if (!rows[0]) throw new NotFoundError("Round");
  return rows[0].venue_id;
}

async function loadRound(roundId: string, queryable: Pick<PoolClient, "query"> = pool): Promise<VotingRoundDTO> {
  const { rows } = await queryable.query("select * from voting_rounds where id = $1", [roundId]);
  if (!rows[0]) throw new NotFoundError("Round");
  const round = rows[0];
  const { rows: entryRows } = await queryable.query(
    `select c.* from round_entries re
     join contestants c on c.id = re.contestant_id
     where re.round_id = $1
     order by c.display_order asc`,
    [roundId]
  );
  return {
    id: round.id,
    competitionId: round.competition_id,
    label: round.label,
    status: round.status,
    contestants: entryRows.map(mapContestant),
  };
}

export async function createRound(
  competitionId: string,
  input: { label: string; contestantIds: string[] }
): Promise<VotingRoundDTO> {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      "insert into voting_rounds (competition_id, label) values ($1,$2) returning id",
      [competitionId, input.label]
    );
    const roundId = rows[0].id;
    const { rows: valid } = await client.query(
      "select id from contestants where competition_id = $1 and id = any($2::uuid[])",
      [competitionId, input.contestantIds]
    );
    if (valid.length !== new Set(input.contestantIds).size) {
      throw new ValidationError("Every contestant must belong to this competition");
    }
    for (const contestantId of input.contestantIds) {
      await client.query(
        "insert into round_entries (round_id, contestant_id) values ($1,$2)",
        [roundId, contestantId]
      );
    }
    return loadRound(roundId, client);
  });
}

export async function openRound(roundId: string): Promise<VotingRoundDTO> {
  await pool.query(
    "update voting_rounds set status = 'OPEN', opened_at = now() where id = $1",
    [roundId]
  );
  return loadRound(roundId);
}

export async function closeRound(roundId: string): Promise<VotingRoundDTO> {
  await pool.query(
    "update voting_rounds set status = 'CLOSED', closed_at = now() where id = $1",
    [roundId]
  );
  return loadRound(roundId);
}

export async function revealRound(roundId: string): Promise<VotingRoundResultsDTO> {
  await pool.query(
    "update voting_rounds set status = 'REVEALED', revealed_at = now() where id = $1",
    [roundId]
  );
  return getResults(roundId, true);
}

// A judge scores every contestant once each per round (one row per
// contestant, upserted so a judge can correct a score before the round
// closes). A crowd voter picks exactly one contestant per round - that rule
// is enforced here, not by the DB constraint (see migration 012's comment):
// casting a new crowd vote in a round removes that voter's earlier vote in
// the same round first.
export async function castVote(input: {
  roundId: string;
  contestantId: string;
  voterKey: string;
  voterType: "JUDGE" | "CROWD";
  score?: number;
}): Promise<void> {
  const { rows: roundRows } = await pool.query(
    "select status, competition_id from voting_rounds where id = $1",
    [input.roundId]
  );
  if (!roundRows[0]) throw new NotFoundError("Round");
  if (roundRows[0].status !== "OPEN") throw new ConflictError("Voting is not open for this round");

  const { rows: entryRows } = await pool.query(
    "select 1 from round_entries where round_id = $1 and contestant_id = $2",
    [input.roundId, input.contestantId]
  );
  if (!entryRows[0]) throw new ValidationError("That contestant is not in this round");

  if (input.voterType === "JUDGE") {
    // A judge vote only counts with a real access code for this competition;
    // otherwise anyone could post voterType JUDGE and outweigh the crowd.
    const { rows: judgeRows } = await pool.query(
      "select 1 from judges where competition_id = $1 and access_code = $2",
      [roundRows[0].competition_id, input.voterKey.trim().toUpperCase()]
    );
    if (!judgeRows[0]) throw new ForbiddenError("Invalid judge access code");
    if (input.score === undefined) throw new ValidationError("Judges must give a score from 1 to 10");
    input = { ...input, voterKey: input.voterKey.trim().toUpperCase() };
  }

  await withTransaction(async (client) => {
    if (input.voterType === "JUDGE") {
      await client.query(
        `insert into votes (round_id, contestant_id, voter_type, voter_key, score)
         values ($1,$2,'JUDGE',$3,$4)
         on conflict (round_id, contestant_id, voter_type, voter_key)
         do update set score = excluded.score`,
        [input.roundId, input.contestantId, input.voterKey, input.score ?? 1]
      );
    } else {
      await client.query(
        "delete from votes where round_id = $1 and voter_type = 'CROWD' and voter_key = $2",
        [input.roundId, input.voterKey]
      );
      await client.query(
        `insert into votes (round_id, contestant_id, voter_type, voter_key, score)
         values ($1,$2,'CROWD',$3,1)`,
        [input.roundId, input.contestantId, input.voterKey]
      );
    }
  });
}

export async function getResults(roundId: string, forceReveal = false): Promise<VotingRoundResultsDTO> {
  const round = await loadRound(roundId);
  const { rows: compRows } = await pool.query(
    "select judge_weight, crowd_weight from competitions where id = $1",
    [round.competitionId]
  );
  const judgeWeight = Number(compRows[0]?.judge_weight ?? 0.7);
  const crowdWeight = Number(compRows[0]?.crowd_weight ?? 0.3);

  const { rows: judgeRows } = await pool.query(
    `select contestant_id, avg(score) as avg_score
     from votes where round_id = $1 and voter_type = 'JUDGE'
     group by contestant_id`,
    [roundId]
  );
  const { rows: crowdRows } = await pool.query(
    `select contestant_id, count(*) as votes
     from votes where round_id = $1 and voter_type = 'CROWD'
     group by contestant_id`,
    [roundId]
  );
  const totalCrowdVotes = crowdRows.reduce((sum: number, r) => sum + Number(r.votes), 0);
  const judgeByContestant = new Map<string, number>(judgeRows.map((r) => [r.contestant_id, Number(r.avg_score)]));
  const crowdByContestant = new Map<string, number>(crowdRows.map((r) => [r.contestant_id, Number(r.votes)]));
  const maxJudgeScore = Math.max(1, ...judgeRows.map((r) => Number(r.avg_score)));

  const tally: VoteTallyEntryDTO[] = round.contestants.map((c) => {
    const judgeScore = judgeByContestant.get(c.id) ?? 0;
    const crowdVotes = crowdByContestant.get(c.id) ?? 0;
    const crowdSharePct = totalCrowdVotes > 0 ? (crowdVotes / totalCrowdVotes) * 100 : 0;
    const judgeSharePct = maxJudgeScore > 0 ? (judgeScore / maxJudgeScore) * 100 : 0;
    const weightedScore = judgeSharePct * judgeWeight + crowdSharePct * crowdWeight;
    return { contestantId: c.id, judgeScore, crowdVotes, crowdSharePct, weightedScore };
  });
  tally.sort((a, b) => b.weightedScore - a.weightedScore);

  return { round, tally, revealed: forceReveal || round.status === "REVEALED" };
}
