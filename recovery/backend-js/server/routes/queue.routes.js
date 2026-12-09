var require_queue_routes = __commonJS({
  "../server/dist/routes/queue.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.queueRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var queueService_1 = require_queueService();
    var errorHandler_12 = require_errorHandler();
    var middleware_1 = require_middleware();
    var io_12 = require_io();
    var errors_1 = require_errors();
    exports2.queueRoutes = (0, express_12.Router)();
    var OPERATOR_ROLES = ["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"];
    exports2.queueRoutes.get("/", (0, middleware_1.requireAuth)(...OPERATOR_ROLES, "STAFF"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await queueService_1.queueService.getQueueSnapshot(req.venue.id));
    }));
    var manualAddSchema = zod_1.z.object({
      songId: zod_1.z.string().uuid(),
      singerName: zod_1.z.string().trim().min(1).max(60),
      tableCode: zod_1.z.string().trim().max(30).optional().nullable()
    });
    exports2.queueRoutes.post("/emergency-stop", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.emergencyStop(req.venue.id, req.auth.userId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/resume-operation", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.resumeOperation(req.venue.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/manual", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = manualAddSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
      const entry = await queueService_1.queueService.manualAdd(req.venue.id, parsed.data);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(201).json(entry);
    }));
    exports2.queueRoutes.post("/:id/reorder", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const direction = req.body?.direction;
      if (direction !== "UP" && direction !== "DOWN")
        throw new errors_1.ValidationError("direction must be UP or DOWN");
      await queueService_1.queueService.reorder(req.venue.id, req.params.id, direction);
      const snapshot = await (0, io_12.broadcastAll)(req.venue.id).then(() => queueService_1.queueService.getQueueSnapshot(req.venue.id));
      res.json(snapshot);
    }));
    exports2.queueRoutes.post("/:id/move", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const targetIndex = Number(req.body?.targetIndex);
      if (!Number.isInteger(targetIndex) || targetIndex < 0)
        throw new errors_1.ValidationError("targetIndex must be a non-negative integer");
      await queueService_1.queueService.moveToIndex(req.venue.id, req.params.id, targetIndex);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(await queueService_1.queueService.getQueueSnapshot(req.venue.id));
    }));
    exports2.queueRoutes.post("/:id/start", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const entry = await queueService_1.queueService.startPlayback(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    exports2.queueRoutes.post("/:id/complete", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.completeCurrent(req.venue.id, req.params.id, req.auth.userId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/skip", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.skip(req.venue.id, req.params.id, req.auth.userId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/no-show", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.markNoShow(req.venue.id, req.params.id, req.auth.userId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.delete("/:id", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.remove(req.venue.id, req.params.id, req.auth.userId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/version", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const songVersionId = req.body?.songVersionId;
      if (typeof songVersionId !== "string")
        throw new errors_1.ValidationError("songVersionId is required");
      const entry = await queueService_1.queueService.selectVersion(req.venue.id, req.params.id, songVersionId);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    var directionSchema = zod_1.z.enum(["UP", "DOWN", "RESET"]);
    exports2.queueRoutes.post("/:id/key-shift", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = directionSchema.safeParse(req.body?.direction);
      if (!parsed.success)
        throw new errors_1.ValidationError("direction must be UP, DOWN, or RESET");
      const entry = await queueService_1.queueService.setKeyShift(req.venue.id, req.params.id, parsed.data);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    exports2.queueRoutes.post("/:id/tempo", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = directionSchema.safeParse(req.body?.direction);
      if (!parsed.success)
        throw new errors_1.ValidationError("direction must be UP, DOWN, or RESET");
      const entry = await queueService_1.queueService.setTempo(req.venue.id, req.params.id, parsed.data);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    exports2.queueRoutes.post("/:id/guide-vocal", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      if (typeof req.body?.enabled !== "boolean")
        throw new errors_1.ValidationError("enabled must be a boolean");
      const entry = await queueService_1.queueService.setGuideVocalEnabled(req.venue.id, req.params.id, req.body.enabled);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    exports2.queueRoutes.post("/:id/call", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const entry = await queueService_1.queueService.callSinger(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.json(entry);
    }));
    exports2.queueRoutes.post("/:id/cancel-call", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.cancelCall(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/hold", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.holdSinger(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/release-hold", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await queueService_1.queueService.releaseSinger(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(204).end();
    }));
    exports2.queueRoutes.post("/:id/replay", (0, middleware_1.requireAuth)(...OPERATOR_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const entry = await queueService_1.queueService.replay(req.venue.id, req.params.id);
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(201).json(entry);
    }));
  }
});

