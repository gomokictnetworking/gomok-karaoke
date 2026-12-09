var require_requests_routes = __commonJS({
  "../server/dist/routes/requests.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.requestsRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var shared_1 = require_dist5();
    var queueService_1 = require_queueService();
    var acceptanceService_1 = require_acceptanceService();
    var errorHandler_12 = require_errorHandler();
    var io_12 = require_io();
    var errors_1 = require_errors();
    var rateLimit_12 = require_rateLimit();
    var validation_1 = require_validation2();
    var customerMiddleware_1 = require_customerMiddleware();
    exports2.requestsRoutes = (0, express_12.Router)();
    var createRequestSchema = zod_1.z.object({
      songId: zod_1.z.string().uuid(),
      singerName: zod_1.z.string().trim().min(1).max(60),
      tableCode: zod_1.z.string().trim().max(30).optional().nullable(),
      clientRequestId: zod_1.z.string().trim().min(1).max(100),
      // Request Station additions - all optional so the plain mobile/web request
      // flow (which never sends these) is byte-for-byte unaffected. Real
      // enforcement (version-choice-disabled fallback, key/tempo clamping to the
      // shared safe range, content-safety check on free text) happens
      // server-side in queueService.createRequest - this schema only rejects
      // obviously-malformed input before it gets that far.
      versionId: zod_1.z.string().uuid().optional().nullable(),
      requestType: zod_1.z.enum(["SOLO", "DUET", "GROUP"]).optional(),
      participantNames: zod_1.z.array(zod_1.z.string().trim().max(shared_1.PARTICIPANT_NAME_MAX_LENGTH)).max(shared_1.MAX_PARTICIPANT_NAMES).optional(),
      privateNote: zod_1.z.string().trim().max(shared_1.PRIVATE_NOTE_MAX_LENGTH).optional().nullable(),
      keyOffsetSemitones: zod_1.z.number().int().min(shared_1.KEY_SHIFT_MIN_SEMITONES).max(shared_1.KEY_SHIFT_MAX_SEMITONES).optional(),
      tempoPercent: zod_1.z.number().int().min(shared_1.TEMPO_MIN_PERCENT).max(shared_1.TEMPO_MAX_PERCENT).optional(),
      stationName: zod_1.z.string().trim().max(shared_1.STATION_NAME_MAX_LENGTH).optional().nullable()
    });
    exports2.requestsRoutes.post("/", rateLimit_12.createRequestLimiter, (0, customerMiddleware_1.optionalCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createRequestSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
      const customerId = req.customerAuth?.customerId ?? null;
      const result = await queueService_1.queueService.createRequest(req.venue.id, parsed.data, customerId);
      if (result.awaitingApproval) {
        if (result.pendingApprovalId) {
          const pending = await acceptanceService_1.acceptanceService.listPending(req.venue.id);
          const justCreated = pending.find((p) => p.id === result.pendingApprovalId);
          if (justCreated)
            (0, io_12.broadcastApprovalNeeded)(req.venue.id, justCreated);
        }
      } else if (result.queueEntry) {
        (0, io_12.broadcastRequestCreated)(req.venue.id, result.queueEntry);
        await (0, io_12.broadcastAll)(req.venue.id);
      }
      res.status(201).json(result);
    }));
    exports2.requestsRoutes.get("/public-queue", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const snapshot = await queueService_1.queueService.getPublicQueueSnapshot(req.venue.id);
      res.json(snapshot);
    }));
    exports2.requestsRoutes.get("/:id/status", rateLimit_12.searchLimiter, (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const status = await queueService_1.queueService.getPublicStatus(req.venue.id, req.params.id);
      if (!status)
        throw new errors_1.NotFoundError("Request");
      res.json(status);
    }));
    exports2.requestsRoutes.delete("/:id", (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.cancelOwnRequest(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
  }
});

