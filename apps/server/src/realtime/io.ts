import { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  JoinVenuePayload,
  PlaybackCommand,
  QueueSnapshotDTO,
  DisplaySnapshotDTO,
  PublicQueueSnapshotDTO,
  QueueEntryDTO,
} from "@gomok/shared";
import { env } from "../env";
import { logger } from "../utils/logger";
import { queueService } from "../services/queueService";

let io: SocketIOServer | null = null;

// Two rooms per venue: the "staff" room gets full detail (every singer's
// name and table - operator, admin, staff, and the TV display all need
// this or a subset of it), the "public" room gets only the
// privacy-limited PublicQueueSnapshotDTO. A customer's own phone must
// never receive the full QUEUE_SNAPSHOT event, or every other singer's
// name and table would leak to any stranger scanning a QR code.
function staffRoom(venueId: string) {
  return `venue:${venueId}:staff`;
}
function publicRoom(venueId: string) {
  return `venue:${venueId}:public`;
}

export function initRealtime(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: { origin: env.webOrigins, credentials: true },
  });

  io.on("connection", (socket: Socket) => {
    logger.info("socket connected", { id: socket.id });

    socket.on(SOCKET_EVENTS.JOIN_VENUE, async (payload: JoinVenuePayload) => {
      if (!payload?.venueId) return;
      socket.data.venueId = payload.venueId;
      socket.data.role = payload.role;

      try {
        if (payload.role === "customer") {
          await socket.join(publicRoom(payload.venueId));
          const snapshot = await queueService.getPublicQueueSnapshot(payload.venueId);
          socket.emit(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot);
          return;
        }

        // operator | admin | staff | display all join the full-detail room.
        // (The TV display route only ever *renders* what's safe to show on
        // a screen in the room - see DisplaySnapshotDTO - but the socket
        // layer doesn't need a third room just for that distinction.)
        await socket.join(staffRoom(payload.venueId));
        logger.info("socket joined venue", { id: socket.id, venueId: payload.venueId, role: payload.role });

        if (payload.role === "display") {
          const snapshot = await queueService.getDisplaySnapshot(payload.venueId);
          socket.emit(SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot);
        } else {
          const snapshot = await queueService.getQueueSnapshot(payload.venueId);
          socket.emit(SOCKET_EVENTS.QUEUE_SNAPSHOT, snapshot);
        }
      } catch (err) {
        logger.error("failed to hydrate socket on join", { error: String(err) });
      }
    });

    // Operator -> display transport command, relayed live within the staff room.
    socket.on(SOCKET_EVENTS.PLAYBACK_COMMAND, (command: PlaybackCommand) => {
      const venueId = socket.data.venueId;
      if (!venueId) return;
      socket.to(staffRoom(venueId)).emit(SOCKET_EVENTS.PLAYBACK_COMMAND, command);
    });

    // Display -> operator live progress ticks (not persisted on every tick;
    // queueService throttles persistence so refresh-recovery stays accurate
    // without hammering the database every animation frame).
    socket.on(
      SOCKET_EVENTS.PLAYBACK_PROGRESS,
      async (progress: { queueEntryId: string; positionSeconds: number; durationSeconds: number | null }) => {
        const venueId = socket.data.venueId;
        if (!venueId) return;
        socket.to(staffRoom(venueId)).emit(SOCKET_EVENTS.PLAYBACK_PROGRESS, progress);
        queueService.recordPlaybackProgress(progress.queueEntryId, progress.positionSeconds).catch((err) => {
          logger.warn("failed to persist playback progress", { error: String(err) });
        });
      }
    );

    socket.on(SOCKET_EVENTS.PING, () => socket.emit(SOCKET_EVENTS.PONG));

    socket.on("disconnect", () => {
      logger.info("socket disconnected", { id: socket.id });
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

/** Broadcast the latest display snapshot to staff clients (the TV display listens here). */
export async function broadcastDisplaySnapshot(venueId: string): Promise<DisplaySnapshotDTO> {
  const snapshot = await queueService.getDisplaySnapshot(venueId);
  getIO().to(staffRoom(venueId)).emit(SOCKET_EVENTS.DISPLAY_SNAPSHOT, snapshot);
  return snapshot;
}

/** Broadcast the privacy-limited snapshot to every customer's own device. */
export async function broadcastPublicQueueSnapshot(venueId: string): Promise<PublicQueueSnapshotDTO> {
  const snapshot = await queueService.getPublicQueueSnapshot(venueId);
  getIO().to(publicRoom(venueId)).emit(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, snapshot);
  return snapshot;
}

export function broadcastRequestCreated(venueId: string, entry: QueueEntryDTO) {
  // Full singer/table detail, staff room only.
  getIO().to(staffRoom(venueId)).emit(SOCKET_EVENTS.REQUEST_CREATED, entry);
}

/** Convenience: refresh every snapshot (staff + display + public-customer) after any queue mutation. */
export async function broadcastAll(venueId: string) {
  await Promise.all([broadcastQueueSnapshot(venueId), broadcastDisplaySnapshot(venueId), broadcastPublicQueueSnapshot(venueId)]);
}
