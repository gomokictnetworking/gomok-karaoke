import { Router, Request } from "express";
import { z } from "zod";
import { SOCKET_EVENTS, VotingRoundResultsDTO } from "@gomok/shared";
import { requireAuth } from "../auth/middleware";
import { asyncRoute } from "../middleware/errorHandler";
import { requireUuidParams } from "../utils/validation";
import { getIO } from "../realtime/io";
import * as votingService from "../services/votingService";

/**
 * Live judge + crowd voting (Battle of Eras). Mounted at /api/voting.
 *
 * Public (no login): judges and crowd cast votes and poll round state.
 * Live tallies are withheld from public callers until staff reveal the
 * round, to avoid bandwagon voting. Staff routes manage competitions,
 * contestants, judges and rounds for their own venue only.
 */
export const votingRoutes = Router();

const STAFF_ROLES = ["SUPER_ADMIN", "VENUE_ADMIN", "OPERATOR"];

function publicView(results: VotingRoundResultsDTO): VotingRoundResultsDTO {
  return results.revealed ? results : { round: results.round, tally: [], revealed: false };
}

function venueId(req: Request): string {
  return req.venue!.id;
}

async function broadcastRound(roundId: string) {
  const roundVenueId = await votingService.getVenueIdForRound(roundId);
  const full = await votingService.getResults(roundId);
  const io = getIO();
  // Same room names as realtime/io.ts: staff see the live tally at all times,
  // display and crowd phones only see it once revealed.
  io.to(`venue:${roundVenueId}:staff`).emit(SOCKET_EVENTS.VOTING_ROUND_UPDATED, full);
  io.to(`venue:${roundVenueId}:display`).emit(SOCKET_EVENTS.VOTING_ROUND_PUBLIC, publicView(full));
  io.to(`venue:${roundVenueId}:public`).emit(SOCKET_EVENTS.VOTING_ROUND_PUBLIC, publicView(full));
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

const voteSchema = z.object({
  roundId: z.string().uuid(),
  contestantId: z.string().uuid(),
  voterKey: z.string().trim().min(1).max(100),
  voterType: z.enum(["JUDGE", "CROWD"]),
  score: z.number().min(1).max(10).optional(),
});

votingRoutes.post(
  "/public/vote",
  asyncRoute(async (req, res) => {
    const input = voteSchema.parse(req.body);
    await votingService.assertRoundInVenue(input.roundId, venueId(req));
    await votingService.castVote(input);
    await broadcastRound(input.roundId);
    res.json({ ok: true });
  })
);

votingRoutes.get(
  "/public/rounds/:roundId/results",
  requireUuidParams("roundId"),
  asyncRoute(async (req, res) => {
    await votingService.assertRoundInVenue(req.params.roundId, venueId(req));
    res.json(publicView(await votingService.getResults(req.params.roundId)));
  })
);

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

const staff = requireAuth(...STAFF_ROLES);

const createCompetitionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  judgeWeight: z.number().min(0).max(1).optional(),
  crowdWeight: z.number().min(0).max(1).optional(),
});

votingRoutes.post(
  "/competitions",
  staff,
  asyncRoute(async (req, res) => {
    const input = createCompetitionSchema.parse(req.body);
    res.status(201).json({ competition: await votingService.createCompetition(venueId(req), input) });
  })
);

votingRoutes.get(
  "/competitions",
  staff,
  asyncRoute(async (req, res) => {
    res.json({ competitions: await votingService.listCompetitions(venueId(req)) });
  })
);

const contestantSchema = z.object({
  name: z.string().trim().min(1).max(120),
  era: z.string().trim().max(60).optional(),
  displayOrder: z.number().int().optional(),
});

votingRoutes.post(
  "/competitions/:competitionId/contestants",
  staff,
  requireUuidParams("competitionId"),
  asyncRoute(async (req, res) => {
    const input = contestantSchema.parse(req.body);
    await votingService.assertCompetitionInVenue(req.params.competitionId, venueId(req));
    res.status(201).json({ contestant: await votingService.addContestant(req.params.competitionId, input) });
  })
);

votingRoutes.post(
  "/competitions/:competitionId/judges",
  staff,
  requireUuidParams("competitionId"),
  asyncRoute(async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(120) }).parse(req.body);
    await votingService.assertCompetitionInVenue(req.params.competitionId, venueId(req));
    res.status(201).json({ judge: await votingService.addJudge(req.params.competitionId, name) });
  })
);

const createRoundSchema = z.object({
  label: z.string().trim().min(1).max(120),
  contestantIds: z.array(z.string().uuid()).min(1),
});

votingRoutes.post(
  "/competitions/:competitionId/rounds",
  staff,
  requireUuidParams("competitionId"),
  asyncRoute(async (req, res) => {
    const input = createRoundSchema.parse(req.body);
    await votingService.assertCompetitionInVenue(req.params.competitionId, venueId(req));
    res.status(201).json({ round: await votingService.createRound(req.params.competitionId, input) });
  })
);

for (const action of ["open", "close"] as const) {
  votingRoutes.post(
    `/rounds/:roundId/${action}`,
    staff,
    requireUuidParams("roundId"),
    asyncRoute(async (req, res) => {
      await votingService.assertRoundInVenue(req.params.roundId, venueId(req));
      const round =
        action === "open"
          ? await votingService.openRound(req.params.roundId)
          : await votingService.closeRound(req.params.roundId);
      await broadcastRound(req.params.roundId);
      res.json({ round });
    })
  );
}

votingRoutes.post(
  "/rounds/:roundId/reveal",
  staff,
  requireUuidParams("roundId"),
  asyncRoute(async (req, res) => {
    await votingService.assertRoundInVenue(req.params.roundId, venueId(req));
    const results = await votingService.revealRound(req.params.roundId);
    await broadcastRound(req.params.roundId);
    res.json(results);
  })
);

// Staff always get the full tally, revealed or not.
votingRoutes.get(
  "/rounds/:roundId/results",
  staff,
  requireUuidParams("roundId"),
  asyncRoute(async (req, res) => {
    await votingService.assertRoundInVenue(req.params.roundId, venueId(req));
    res.json(await votingService.getResults(req.params.roundId));
  })
);
