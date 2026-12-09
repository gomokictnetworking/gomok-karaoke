import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  JoinVenuePayload,
  PlaybackCommand,
  PlaybackProgressPayload,
  QueueSnapshotDTO,
  DisplaySnapshotDTO,
  PublicQueueSnapshotDTO,
  QueueEntryDTO,
  PendingApprovalDTO,
} from "@gomok/shared";
import { env } from "../env";
import { logger } from "../utils/logger";
import { queueService, recordInterruptionForNowPlaying } from "../services/queueService";
import { pool } from "../db/pool";
import { getStaffAuthFromSocket } from "./socketAuth";

let io: SocketIOServer | null = null;

/** What we remember on each socket after a successful join:venue. */
interface SocketData {
  venueId?: string;
  /** "customer" | "display" | a staff role key (OPERATOR, VENUE_ADMIN, ...). */
  role?: string;
  /** True once a display token or staff session cookie has been verified. */
  authenticated?: boolean;
  /** Set on a display's first join, so a later join on the same socket counts as a reconnect. */
  hasJoinedDisplayBefore?: boolean;
}

// Three rooms per venue. The "staff" room gets full detail (every singer's
// name and table - operator, admin, staff). The "display" room gets what
// the TV should show and the live transport commands. The "public" room
// gets only the privacy-limited PublicQueueSnapshotDTO. A customer's own
// phone must never receive the full QUEUE_SNAPSHOT event, or every other
// singer's name and table would leak to any stranger scanning a QR code.
function staffRoom(venueId: string) {
  return `venue:${venueId}:staff`;
}
function displayRoom(venueId: string) {
  return `venue:${venueId}:display`;
}
function publicRoom(venueId: string) {
  return `venue:${venueId}:public`;
}

/** Only these staff roles may drive playback on the display. */
const QUEUE_MANAGING_ROLES = new Set(["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"]);

export function initRealtime(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: { origin: env.webOrigins, credentials: true },
    // Socket.IO's defaults (pingInterval 25s, pingTimeout 20s) mean a truly
    // silent network drop - the kind a venue's Wi-Fi actually fails with,
    // not a clean TCP close - can take up to ~45s to be noticed by either
    // side. That's too slow for this app's job: the operator's "Live" /
    // "Reconnecting…" indicator and the TV display's automatic resync both
    // depend on the disconnect actually being detected promptly. Tightened
    // here so a real interruption surfaces (and recovers) in well under 20s.
    pingInterval: 10_000,
    pingTimeout: 5000,
  });

  io.on("connection", (socket: Socket) => {
    const data = socket.data as SocketData;
    logger.info("socket connected", { id: socket.id });

    socket.on(SOCKET_EVENTS.JOIN_VENUE, async (payload: JoinVenuePayload) => {
      if (!payload?.venueId) return;

      try {
        // Customers are unauthenticated by design - they only ever get the
        // privacy-limited public snapshot.
        if (payload.role === "customer") {
          data.venueId = payload.venueId;
          data.role = "customer";
          await socket.join(publicRoom(payload.venueId));
          const snapshot = await queueService.getPublicQueueSnapshot(payload.venueId);
          socket.emit(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot);
          return;
        }

        // A display proves itself with the pairing token from the admin's
        // pairing link - no staff login needed on the TV.
        if (payload.role === "display") {
          if (!payload.displayToken) {
            socket.emit(SOCKET_EVENTS.JOIN_DENIED, { reason: "Missing display pairing token" });
            return;
          }
          const { rows } = await pool.query<{ id: string }>("select id from displays where pairing_token = $1 and venue_id = $2", [
            payload.displayToken,
            payload.venueId,
          ]);
          if (!rows[0]) {
            logger.warn("rejected unpaired display join attempt", { id: socket.id, venueId: payload.venueId });
            socket.emit(SOCKET_EVENTS.JOIN_DENIED, {
              reason: "This display isn't paired with the venue. Re-open its pairing link from the admin panel.",
            });
            return;
          }
          pool.query("update displays set last_seen_at = now() where id = $1", [rows[0].id]).catch((err) => {
            logger.warn("failed to update display last_seen_at", { error: String(err) });
          });

          data.venueId = payload.venueId;
          data.role = "display";
          data.authenticated = true;
          const isReconnect = data.hasJoinedDisplayBefore === true;
          data.hasJoinedDisplayBefore = true;
          await socket.join(displayRoom(payload.venueId));
          logger.info("display socket paired and joined venue", { id: socket.id, venueId: payload.venueId });

          if (isReconnect) {
            await recordInterruptionForNowPlaying(payload.venueId, "DISPLAY_RECONNECTED");
          }

          const snapshot = await queueService.getDisplaySnapshot(payload.venueId);
          socket.emit(SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot);
          return;
        }

        // operator | admin | staff: must carry a valid staff session cookie
        // for this venue (SUPER_ADMIN spans venues).
        const auth = getStaffAuthFromSocket(socket);
        if (!auth) {
          logger.warn("rejected unauthenticated staff join attempt", { id: socket.id, venueId: payload.venueId });
          socket.emit(SOCKET_EVENTS.JOIN_DENIED, { reason: "Not authenticated" });
          return;
        }
        if (auth.roleKey !== "SUPER_ADMIN" && auth.venueId !== payload.venueId) {
          logger.warn("rejected cross-venue staff join attempt", {
            id: socket.id,
            tokenVenueId: auth.venueId,
            requestedVenueId: payload.venueId,
          });
          socket.emit(SOCKET_EVENTS.JOIN_DENIED, { reason: "Not authorized for this venue" });
          return;
        }

        data.venueId = payload.venueId;
        data.role = auth.roleKey;
        data.authenticated = true;
        await socket.join(staffRoom(payload.venueId));
        logger.info("staff socket joined venue", { id: socket.id, venueId: payload.venueId, role: auth.roleKey });

        const snapshot = await queueService.getQueueSnapshot(payload.venueId);
        socket.emit(SOCKET_EVENTS.QUEUE_SNAPSHOT, snapshot);
      } catch (err) {
        logger.error("failed to hydrate socket on join", { error: String(err) });
      }
    });

    // Operator -> display transport command, relayed live to the venue's displays.
    socket.on(SOCKET_EVENTS.PLAYBACK_COMMAND, (command: PlaybackCommand) => {
      const venueId = data.venueId;
      const role = data.role;
      if (!venueId || !data.authenticated || !role || !QUEUE_MANAGING_ROLES.has(role)) {
        logger.warn("rejected playback command from unauthorized socket", { id: socket.id, role });
        return;
      }
      socket.to(displayRoom(venueId)).emit(SOCKET_EVENTS.PLAYBACK_COMMAND, command);
    });

    // Display -> operator live progress ticks (not persisted on every tick;
    // queueService throttles persistence so refresh-recovery stays accurate
    // without hammering the database every animation frame).
    socket.on(SOCKET_EVENTS.PLAYBACK_PROGRESS, async (progress: PlaybackProgressPayload) => {
      const venueId = data.venueId;
      if (!venueId || !data.authenticated || data.role !== "display") return;
      socket.to(staffRoom(venueId)).emit(SOCKET_EVENTS.PLAYBACK_PROGRESS, progress);
      queueService.recordPlaybackProgress(progress.queueEntryId, progress.positionSeconds).catch((err) => {
        logger.warn("failed to persist playback progress", { error: String(err) });
      });
    });

    socket.on(SOCKET_EVENTS.PING, () => socket.emit(SOCKET_EVENTS.PONG));

    socket.on("disconnect", () => {
      logger.info("socket disconnected", { id: socket.id });
      const venueId = data.venueId;
      if (venueId && data.role === "display") {
        recordInterruptionForNowPlaying(venueId, "DISPLAY_DISCONNECTED").catch((err) =>
          logger.warn("failed to record display disconnect interruption", { error: String(err) })
        );
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) throw new Error("Socket.IO not initialized yet");
  return io;
}

/** Broadcast the latest full-detail queue snapshot to staff clients (operator/admin/staff). */
export async function broadcastQueueSnapshot(venueId: string): Promise<QueueSnapshotDTO> {
  const snapshot = await queueService.getQueueSnapshot(venueId);
  getIO().to(staffRoom(venueId)).emit(SOCKET_EVENTS.QUEUE_SNAPSHOT, snapshot);
  return snapshot;
}

/** Broadcast the latest display snapshot to the venue's paired TV displays. */
export async function broadcastDisplaySnapshot(venueId: string): Promise<DisplaySnapshotDTO> {
  const snapshot = await queueService.getDisplaySnapshot(venueId);
  getIO().to(displayRoom(venueId)).emit(SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot);
  return snapshot;
}

/** Broadcast the privacy-limited snapshot to every customer's own device. */
export async function broadcastPublicQueueSnapshot(venueId: string): Promise<PublicQueueSnapshotDTO> {
  const snapshot = await queueService.getPublicQueueSnapshot(venueId);
  getIO().to(publicRoom(venueId)).emit(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot);
  return snapshot;
}

/** Kick every display socket for this venue (e.g. after its pairing token is revoked/rotated). */
export function disconnectDisplayRoom(venueId: string): void {
  getIO().in(displayRoom(venueId)).disconnectSockets(true);
}

export function broadcastRequestCreated(venueId: string, entry: QueueEntryDTO): void {
  // Full singer/table detail, staff room only.
  getIO().to(staffRoom(venueId)).emit(SOCKET_EVENTS.REQUEST_CREATED, entry);
}

/** A request is waiting for an operator decision (MANUAL/HYBRID acceptance rules) - staff only. */
export function broadcastApprovalNeeded(venueId: string, approval: PendingApprovalDTO): void {
  getIO().to(staffRoom(venueId)).emit(SOCKET_EVENTS.APPROVAL_NEEDED, approval);
}

/** Convenience: refresh every snapshot (staff + display + public-customer) after any queue mutation. */
export async function broadcastAll(venueId: string): Promise<void> {
  await Promise.all([broadcastQueueSnapshot(venueId), broadcastDisplaySnapshot(venueId), broadcastPublicQueueSnapshot(venueId)]);
}
