var require_io = __commonJS({
  "../server/dist/realtime/io.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.initRealtime = initRealtime;
    exports2.getIO = getIO;
    exports2.broadcastQueueSnapshot = broadcastQueueSnapshot;
    exports2.broadcastDisplaySnapshot = broadcastDisplaySnapshot;
    exports2.broadcastPublicQueueSnapshot = broadcastPublicQueueSnapshot;
    exports2.disconnectDisplayRoom = disconnectDisplayRoom;
    exports2.broadcastRequestCreated = broadcastRequestCreated;
    exports2.broadcastApprovalNeeded = broadcastApprovalNeeded;
    exports2.broadcastAll = broadcastAll;
    var socket_io_1 = require_dist4();
    var shared_1 = require_dist5();
    var env_12 = require_env();
    var logger_12 = require_logger();
    var queueService_1 = require_queueService();
    var pool_12 = require_pool();
    var socketAuth_1 = require_socketAuth();
    var io = null;
    function staffRoom(venueId) {
      return `venue:${venueId}:staff`;
    }
    function displayRoom(venueId) {
      return `venue:${venueId}:display`;
    }
    function publicRoom(venueId) {
      return `venue:${venueId}:public`;
    }
    var QUEUE_MANAGING_ROLES = /* @__PURE__ */ new Set(["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"]);
    function initRealtime(httpServer2) {
      io = new socket_io_1.Server(httpServer2, {
        cors: { origin: env_12.env.webOrigins, credentials: true },
        // Socket.IO's defaults (pingInterval 25s, pingTimeout 20s) mean a truly
        // silent network drop - the kind a venue's Wi-Fi actually fails with,
        // not a clean TCP close - can take up to ~45s to be noticed by either
        // side. That's too slow for this app's job: the operator's "Live" /
        // "Reconnecting…" indicator and the TV display's automatic resync both
        // depend on the disconnect actually being detected promptly. Tightened
        // here so a real interruption surfaces (and recovers) in well under 20s.
        pingInterval: 1e4,
        pingTimeout: 5e3
      });
      io.on("connection", (socket) => {
        logger_12.logger.info("socket connected", { id: socket.id });
        socket.on(shared_1.SOCKET_EVENTS.JOIN_VENUE, async (payload) => {
          if (!payload?.venueId)
            return;
          try {
            if (payload.role === "customer") {
              socket.data.venueId = payload.venueId;
              socket.data.role = "customer";
              await socket.join(publicRoom(payload.venueId));
              const snapshot2 = await queueService_1.queueService.getPublicQueueSnapshot(payload.venueId);
              socket.emit(shared_1.SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot2);
              return;
            }
            if (payload.role === "display") {
              if (!payload.displayToken) {
                socket.emit(shared_1.SOCKET_EVENTS.JOIN_DENIED, { reason: "Missing display pairing token" });
                return;
              }
              const { rows } = await pool_12.pool.query("select id from displays where pairing_token = $1 and venue_id = $2", [
                payload.displayToken,
                payload.venueId
              ]);
              if (!rows[0]) {
                logger_12.logger.warn("rejected unpaired display join attempt", { id: socket.id, venueId: payload.venueId });
                socket.emit(shared_1.SOCKET_EVENTS.JOIN_DENIED, { reason: "This display isn't paired with the venue. Re-open its pairing link from the admin panel." });
                return;
              }
              pool_12.pool.query("update displays set last_seen_at = now() where id = $1", [rows[0].id]).catch((err) => {
                logger_12.logger.warn("failed to update display last_seen_at", { error: String(err) });
              });
              socket.data.venueId = payload.venueId;
              socket.data.role = "display";
              socket.data.authenticated = true;
              const isReconnect = socket.data.hasJoinedDisplayBefore === true;
              socket.data.hasJoinedDisplayBefore = true;
              await socket.join(displayRoom(payload.venueId));
              logger_12.logger.info("display socket paired and joined venue", { id: socket.id, venueId: payload.venueId });
              if (isReconnect) {
                await (0, queueService_1.recordInterruptionForNowPlaying)(payload.venueId, "DISPLAY_RECONNECTED");
              }
              const snapshot2 = await queueService_1.queueService.getDisplaySnapshot(payload.venueId);
              socket.emit(shared_1.SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot2);
              return;
            }
            const auth = (0, socketAuth_1.getStaffAuthFromSocket)(socket);
            if (!auth) {
              logger_12.logger.warn("rejected unauthenticated staff join attempt", { id: socket.id, venueId: payload.venueId });
              socket.emit(shared_1.SOCKET_EVENTS.JOIN_DENIED, { reason: "Not authenticated" });
              return;
            }
            if (auth.roleKey !== "SUPER_ADMIN" && auth.venueId !== payload.venueId) {
              logger_12.logger.warn("rejected cross-venue staff join attempt", {
                id: socket.id,
                tokenVenueId: auth.venueId,
                requestedVenueId: payload.venueId
              });
              socket.emit(shared_1.SOCKET_EVENTS.JOIN_DENIED, { reason: "Not authorized for this venue" });
              return;
            }
            socket.data.venueId = payload.venueId;
            socket.data.role = auth.roleKey;
            socket.data.authenticated = true;
            await socket.join(staffRoom(payload.venueId));
            logger_12.logger.info("staff socket joined venue", { id: socket.id, venueId: payload.venueId, role: auth.roleKey });
            const snapshot = await queueService_1.queueService.getQueueSnapshot(payload.venueId);
            socket.emit(shared_1.SOCKET_EVENTS.QUEUE_SNAPSHOT, snapshot);
          } catch (err) {
            logger_12.logger.error("failed to hydrate socket on join", { error: String(err) });
          }
        });
        socket.on(shared_1.SOCKET_EVENTS.PLAYBACK_COMMAND, (command) => {
          const venueId = socket.data.venueId;
          const role = socket.data.role;
          if (!venueId || !socket.data.authenticated || !role || !QUEUE_MANAGING_ROLES.has(role)) {
            logger_12.logger.warn("rejected playback command from unauthorized socket", { id: socket.id, role });
            return;
          }
          socket.to(displayRoom(venueId)).emit(shared_1.SOCKET_EVENTS.PLAYBACK_COMMAND, command);
        });
        socket.on(shared_1.SOCKET_EVENTS.PLAYBACK_PROGRESS, async (progress) => {
          const venueId = socket.data.venueId;
          if (!venueId || !socket.data.authenticated || socket.data.role !== "display")
            return;
          socket.to(staffRoom(venueId)).emit(shared_1.SOCKET_EVENTS.PLAYBACK_PROGRESS, progress);
          queueService_1.queueService.recordPlaybackProgress(progress.queueEntryId, progress.positionSeconds).catch((err) => {
            logger_12.logger.warn("failed to persist playback progress", { error: String(err) });
          });
        });
        socket.on(shared_1.SOCKET_EVENTS.PING, () => socket.emit(shared_1.SOCKET_EVENTS.PONG));
        socket.on("disconnect", () => {
          logger_12.logger.info("socket disconnected", { id: socket.id });
          const venueId = socket.data.venueId;
          if (venueId && socket.data.role === "display") {
            (0, queueService_1.recordInterruptionForNowPlaying)(venueId, "DISPLAY_DISCONNECTED").catch((err) => logger_12.logger.warn("failed to record display disconnect interruption", { error: String(err) }));
          }
        });
      });
      return io;
    }
    function getIO() {
      if (!io)
        throw new Error("Socket.IO not initialized yet");
      return io;
    }
    async function broadcastQueueSnapshot(venueId) {
      const snapshot = await queueService_1.queueService.getQueueSnapshot(venueId);
      getIO().to(staffRoom(venueId)).emit(shared_1.SOCKET_EVENTS.QUEUE_SNAPSHOT, snapshot);
      return snapshot;
    }
    async function broadcastDisplaySnapshot(venueId) {
      const snapshot = await queueService_1.queueService.getDisplaySnapshot(venueId);
      getIO().to(displayRoom(venueId)).emit(shared_1.SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot);
      return snapshot;
    }
    async function broadcastPublicQueueSnapshot(venueId) {
      const snapshot = await queueService_1.queueService.getPublicQueueSnapshot(venueId);
      getIO().to(publicRoom(venueId)).emit(shared_1.SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot);
      return snapshot;
    }
    function disconnectDisplayRoom(venueId) {
      getIO().in(displayRoom(venueId)).disconnectSockets(true);
    }
    function broadcastRequestCreated(venueId, entry) {
      getIO().to(staffRoom(venueId)).emit(shared_1.SOCKET_EVENTS.REQUEST_CREATED, entry);
    }
    function broadcastApprovalNeeded(venueId, approval) {
      getIO().to(staffRoom(venueId)).emit(shared_1.SOCKET_EVENTS.APPROVAL_NEEDED, approval);
    }
    async function broadcastAll(venueId) {
      await Promise.all([broadcastQueueSnapshot(venueId), broadcastDisplaySnapshot(venueId), broadcastPublicQueueSnapshot(venueId)]);
    }
  }
});

