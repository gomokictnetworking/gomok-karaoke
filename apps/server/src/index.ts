import express from "express";
import http from "node:http";
import cors from "cors";
import cookieParser from "cookie-parser";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "./env";
import { logger } from "./utils/logger";
import { resolveVenue } from "./middleware/resolveVenue";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { globalApiLimiter } from "./middleware/rateLimit";
import { initRealtime } from "./realtime/io";
import { pool } from "./db/pool";
import { publicRoutes } from "./routes/public.routes";
import { songsRoutes } from "./routes/songs.routes";
import { requestsRoutes } from "./routes/requests.routes";
import { queueRoutes } from "./routes/queue.routes";
import { tablesRoutes } from "./routes/tables.routes";
import { authRoutes } from "./routes/auth.routes";
import { adminRoutes } from "./routes/admin.routes";
import { displayRoutes } from "./routes/display.routes";
import { customerRoutes } from "./routes/customer.routes";
import { admin2aRoutes } from "./routes/admin2a.routes";
import { public2aRoutes } from "./routes/public2a.routes";
import { votingRoutes } from "./routes/voting.routes";
import { aiSeparationService } from "./services/aiSeparationService";
import { fleetCheckinService } from "./services/fleetCheckinService";

fs.mkdirSync(env.mediaRoot, { recursive: true });

const app = express();
if (env.trustProxy) app.set("trust proxy", 1);
app.use(cors({ origin: env.webOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

/**
 * Liveness + readiness in one: checks the database answers and the media
 * folder is writable, with per-check latency, so a venue tech (or the
 * desktop shell's watchdog) can tell *which* dependency is down.
 */
app.get("/health", async (_req, res) => {
  const startedAt = Date.now();
  const dbCheck = await (async () => {
    const t0 = Date.now();
    try {
      await pool.query("SELECT 1");
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
    }
  })();
  const mediaCheck = await (async () => {
    const t0 = Date.now();
    const probePath = path.join(env.mediaRoot, `.health-check-${crypto.randomUUID()}.tmp`);
    try {
      await fs.promises.writeFile(probePath, "ok");
      await fs.promises.unlink(probePath);
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
    }
  })();
  const ok = dbCheck.ok && mediaCheck.ok;
  res.status(ok ? 200 : 503).json({
    ok,
    time: new Date().toISOString(),
    totalLatencyMs: Date.now() - startedAt,
    checks: { database: dbCheck, mediaRoot: mediaCheck },
  });
});

// Range requests let the display seek within large karaoke videos.
app.use("/media", express.static(env.mediaRoot, { acceptRanges: true, maxAge: "1d" }));

app.use("/api", globalApiLimiter);
app.use("/api/auth", resolveVenue, authRoutes);
app.use("/api/public", resolveVenue, publicRoutes);
app.use("/api/songs", resolveVenue, songsRoutes);
app.use("/api/requests", resolveVenue, requestsRoutes);
app.use("/api/queue", resolveVenue, queueRoutes);
app.use("/api/tables", resolveVenue, tablesRoutes);
app.use("/api/admin", resolveVenue, adminRoutes);
app.use("/api/display", resolveVenue, displayRoutes);
app.use("/api/customer", resolveVenue, customerRoutes);
app.use("/api/admin", resolveVenue, admin2aRoutes);
app.use("/api/public2a", public2aRoutes);
app.use("/api/voting", resolveVenue, votingRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const httpServer = http.createServer(app);
initRealtime(httpServer);

httpServer.listen(env.port, () => {
  logger.info(`GOMOK Karaoke server listening on port ${env.port}`, {
    mediaRoot: env.mediaRoot,
    webOrigins: env.webOrigins,
  });
  aiSeparationService
    .recoverOrphanedJobs()
    .catch((err: unknown) => logger.warn("ai job recovery failed", { error: String(err) }));
  fleetCheckinService.start();
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason: String(reason) });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err.stack ?? String(err) });
});
