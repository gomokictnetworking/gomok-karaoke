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

/**
 * Round lifecycle: PENDING -> OPEN -> CLOSED -> REVEALED, with CLOSED -> OPEN
 * allowed (reopen) and at most one OPEN round per competition. Enforced here
 * with conditional updates, so a stale or double-clicked staff screen can't
 * reveal a round that's still taking votes or reopen a revealed one.
 */
async function transitionRound(
  roundId: string,
  to: "OPEN" | "CLOSED" | "REVEALED",
  from: string[],
  stampColumn: "opened_at" | "closed_at" | "revealed_at"
): Promise<void> {
  await withTransaction(async (client) => {
    const { rows } = await client.query<{ status: string; competition_id: string }>(
      "select status, competition_id from voting_rounds where id = $1 for update",
      [roundId]
    );
    const round = rows[0];
    if (!round) throw new NotFoundError("Round");
    if (!from.includes(round.status)) {
      throw new ConflictError(`This round is ${round.status.toLowerCase()}, so it can't be ${to === "OPEN" ? "opened" : to.toLowerCase()}`);
    }
    if (to === "OPEN") {
      // Serialize opens within a competition so two can't race past the check.
      await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [round.competition_id]);
      const open = await client.query(
        "select 1 from voting_rounds where competition_id = $1 and status = 'OPEN' and id <> $2",
        [round.competition_id, roundId]
      );
      if (open.rows[0]) throw new ConflictError("Close the round that's currently open first");
    }
    await client.query(`update voting_rounds set status = $1, ${stampColumn} = now() where id = $2`, [to, roundId]);
  });
}

export async function openRound(roundId: string): Promise<VotingRoundDTO> {
  await transitionRound(roundId, "OPEN", ["PENDING", "CLOSED"], "opened_at");
  return loadRound(roundId);
}

export async function closeRound(roundId: string): Promise<VotingRoundDTO> {
  await transitionRound(roundId, "CLOSED", ["OPEN"], "closed_at");
  return loadRound(roundId);
}

export async function revealRound(roundId: string): Promise<VotingRoundResultsDTO> {
  await transitionRound(roundId, "REVEALED", ["CLOSED"], "revealed_at");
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

// ---------------------------------------------------------------------------
// Read models for the staff console and the public vote page / TV display
// ---------------------------------------------------------------------------

export interface CompetitionDetail {
  competition: CompetitionDTO;
  contestants: ContestantDTO[];
  /** Access codes are deliberately left out: staff see a judge's code once, at creation. */
  judges: Array<{ id: string; name: string }>;
  rounds: VotingRoundDTO[];
}

/** Everything the staff console needs to rebuild a competition after a refresh. */
export async function getCompetitionDetail(competitionId: string): Promise<CompetitionDetail> {
  const { rows: compRows } = await pool.query("select * from competitions where id = $1", [competitionId]);
  if (!compRows[0]) throw new NotFoundError("Competition");
  const [{ rows: contestantRows }, { rows: judgeRows }, { rows: roundRows }] = await Promise.all([
    pool.query("select * from contestants where competition_id = $1 order by display_order asc, name asc", [competitionId]),
    pool.query("select id, name from judges where competition_id = $1 order by name asc", [competitionId]),
    pool.query("select id from voting_rounds where competition_id = $1 order by created_at asc", [competitionId]),
  ]);
  const rounds: VotingRoundDTO[] = [];
  for (const r of roundRows) rounds.push(await loadRound(r.id));
  return {
    competition: mapCompetition(compRows[0]),
    contestants: contestantRows.map(mapContestant),
    judges: judgeRows.map((j) => ({ id: j.id, name: j.name })),
    rounds,
  };
}

/** How long a closed/revealed round stays "current" for the TV and the QR vote page. */
const RECENT_ROUND_WINDOW_MINUTES = 10;

/**
 * The round a venue's QR code / TV should show right now: the most recently
 * opened OPEN round, else a round closed or revealed in the last few
 * minutes (so phones and the TV can show "voting closed" and then the
 * results), else none.
 */
export async function getCurrentRoundForVenue(
  venueId: string
): Promise<{ roundId: string; competitionName: string } | null> {
  const { rows } = await pool.query(
    `select r.id, c.name as competition_name
     from voting_rounds r
     join competitions c on c.id = r.competition_id
     where c.venue_id = $1
       and (
         r.status = 'OPEN'
         or (r.status in ('CLOSED', 'REVEALED')
             and greatest(r.closed_at, r.revealed_at) > now() - ($2 || ' minutes')::interval)
       )
     order by (r.status = 'OPEN') desc,
              greatest(r.opened_at, r.closed_at, r.revealed_at) desc nulls last
     limit 1`,
    [venueId, String(RECENT_ROUND_WINDOW_MINUTES)]
  );
  return rows[0] ? { roundId: rows[0].id, competitionName: rows[0].competition_name } : null;
}

/** Name of the competition a round belongs to (for the vote page header). */
export async function getCompetitionNameForRound(roundId: string): Promise<string> {
  const { rows } = await pool.query(
    "select c.name from voting_rounds r join competitions c on c.id = r.competition_id where r.id = $1",
    [roundId]
  );
  if (!rows[0]) throw new NotFoundError("Round");
  return rows[0].name;
}

/**
 * Checks a judge's access code against the round's competition and returns
 * the judge's name plus the scores they've already given in this round, so
 * the judge screen can show (and correct) them after a refresh.
 */
export async function verifyJudgeForRound(
  roundId: string,
  accessCode: string
): Promise<{ judgeName: string; scores: Array<{ contestantId: string; score: number }> }> {
  const code = accessCode.trim().toUpperCase();
  const { rows } = await pool.query(
    `select j.name from judges j
     join voting_rounds r on r.competition_id = j.competition_id
     where r.id = $1 and j.access_code = $2`,
    [roundId, code]
  );
  if (!rows[0]) throw new ForbiddenError("Invalid judge access code");
  const { rows: scoreRows } = await pool.query(
    "select contestant_id, score from votes where round_id = $1 and voter_type = 'JUDGE' and voter_key = $2",
    [roundId, code]
  );
  return {
    judgeName: rows[0].name,
    scores: scoreRows.map((s) => ({ contestantId: s.contestant_id, score: Number(s.score) })),
  };
}
