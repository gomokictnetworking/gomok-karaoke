import { Router } from "express";
import { z } from "zod";
import type { Server as SocketServer } from "socket.io";
import { requireAuth, requireRole } from "../middleware/auth";
import * as votingService from "../services/votingService";
import { SOCKET_EVENTS } from "@gomok/shared";

export function buildVotingRouter(io: SocketServer) {
  const router = Router();

  async function broadcastRound(venueId: string, roundId: string) {
    const full = await votingService.getResults(roundId);
    // Staff see the live tally at all times.
    io.to(`venue:${venueId}:staff`).emit(SOCKET_EVENTS.VOTING_ROUND_UPDATED, full);
    // Display/customers only see state + contestants; live counts are
    // withheld until the operator reveals, to avoid bandwagon voting.
    const publicPayload = full.revealed
      ? full
      : { round: full.round, tally: [], revealed: false };
    io.to(`venue:${venueId}:display`).emit(SOCKET_EVENTS.VOTING_ROUND_PUBLIC, publicPayload);
  }

  // Public: judges and crowd both cast votes through this one endpoint,
  // distinguished by voterType. Judges authenticate with their per-judge
  // access code (voterKey); crowd voters use an anonymous per-device id
  // generated client-side and stored in a cookie/localStorage. Registered
  // before requireAuth below so it stays unauthenticated.
  const voteSchema = z.object({
    roundId: z.string().uuid(),
    contestantId: z.string().uuid(),
    voterKey: z.string().min(1),
    voterType: z.enum(["JUDGE", "CROWD"]),
    score: z.number().min(1).max(10).optional(),
  });

  router.post("/public/vote", async (req, res, next) => {
    try {
      const input = voteSchema.parse(req.body);
      await votingService.castVote(input);
      const venueId = await votingService.getVenueIdForRound(input.roundId);
      await broadcastRound(venueId, input.roundId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Public: the display/TV and the crowd's own vote screen poll this for
  // round state. It only ever returns live tallies once revealed - before
  // that the tally array is empty, same as the socket broadcast - so this
  // route is safe to leave unauthenticated.
  router.get("/public/rounds/:roundId/results", async (req, res, next) => {
    try {
      const results = await votingService.getResults(req.params.roundId);
      const payload = results.revealed ? results : { round: results.round, tally: [], revealed: false };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.use(requireAuth);

  const createCompetitionSchema = z.object({
    name: z.string().min(1),
    judgeWeight: z.number().min(0).max(1).optional(),
    crowdWeight: z.number().min(0).max(1).optional(),
  });

  router.post("/competitions", requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"), async (req, res, next) => {
    try {
      const input = createCompetitionSchema.parse(req.body);
      const competition = await votingService.createCompetition(req.user!.venueId, input);
      res.status(201).json({ competition });
    } catch (err) {
      next(err);
    }
  });

  router.get("/competitions", async (req, res, next) => {
    try {
      const competitions = await votingService.listCompetitions(req.user!.venueId);
      res.json({ competitions });
    } catch (err) {
      next(err);
    }
  });

  const contestantSchema = z.object({
    name: z.string().min(1),
    era: z.string().optional(),
    displayOrder: z.number().optional(),
  });

  router.post(
    "/competitions/:competitionId/contestants",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const input = contestantSchema.parse(req.body);
        const contestant = await votingService.addContestant(req.params.competitionId, input);
        res.status(201).json({ contestant });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/competitions/:competitionId/judges",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const { name } = z.object({ name: z.string().min(1) }).parse(req.body);
        const judge = await votingService.addJudge(req.params.competitionId, name);
        res.status(201).json({ judge });
      } catch (err) {
        next(err);
      }
    }
  );

  const createRoundSchema = z.object({
    label: z.string().min(1),
    contestantIds: z.array(z.string().uuid()),
  });

  router.post(
    "/competitions/:competitionId/rounds",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const input = createRoundSchema.parse(req.body);
        const round = await votingService.createRound(req.params.competitionId, input);
        res.status(201).json({ round });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/rounds/:roundId/open",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const round = await votingService.openRound(req.params.roundId);
        await broadcastRound(req.user!.venueId, req.params.roundId);
        res.json({ round });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/rounds/:roundId/close",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const round = await votingService.closeRound(req.params.roundId);
        await broadcastRound(req.user!.venueId, req.params.roundId);
        res.json({ round });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/rounds/:roundId/reveal",
    requireRole("VENUE_ADMIN", "OPERATOR", "SUPER_ADMIN"),
    async (req, res, next) => {
      try {
        const results = await votingService.revealRound(req.params.roundId);
        await broadcastRound(req.user!.venueId, req.params.roundId);
        res.json(results);
      } catch (err) {
        next(err);
      }
    }
  );

  // Staff-only: always the full tally, revealed or not.
  router.get("/rounds/:roundId/results", async (req, res, next) => {
    try {
      const results = await votingService.getResults(req.params.roundId);
      res.json(results);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
