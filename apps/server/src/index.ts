import express from "express";
import http from "node:http";
import cors from "cors";
import cookieParser from "cookie-parser";
import fs from "node:fs";
import { env } from "./env";
import { logger } from "./utils/logger";
import { resolveVenue } from "./middleware/resolveVenue";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { initRealtime } from "./realtime/io";

import { publicRoutes } from "./routes/public.routes";
import { songsRoutes } from "./routes/songs.routes";
import { requestsRoutes } from "./routes/requests.routes";
import { queueRoutes } from "./routes/queue.routes";
import { tablesRoutes } from "./routes/tables.routes";
import { authRoutes } from "./routes/auth.routes";
import { adminRoutes } from "./routes/admin.routes";
import { displayRoutes } from "./routes/display.routes";

fs.mkdirSync(env.mediaRoot, { recursive: true });

const app = express();
app.use(cors({ origin: env.webOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Media files (karaoke videos, instrumentals, lyrics, promo assets) are
// served straight off disk. express.static natively supports HTTP Range
// requests, which is what lets a <video> element seek instantly instead of
// re-downloading the whole file - important for a nightlife venue where
// people expect instant seek/skip.
app.use("/media", express.static(env.mediaRoot, { acceptRanges: true, maxAge: "1d" }));

app.use("/api/auth", resolveVenue, authRoutes);
app.use("/api/public", resolveVenue, publicRoutes);
app.use("/api/songs", resolveVenue, songsRoutes);
app.use("/api/requests", resolveVenue, requestsRoutes);
app.use("/api/queue", resolveVenue, queueRoutes);
app.use("/api/tables", resolveVenue, tablesRoutes);
app.use("/api/admin", resolveVenue, adminRoutes);
app.use("/api/display", resolveVenue, displayRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const httpServer = http.createServer(app);
initRealtime(httpServer);

httpServer.listen(env.port, () => {
  logger.info(`GOMOK Karaoke server listening on port ${env.port}`, {
    mediaRoot: env.mediaRoot,
    webOrigins: env.webOrigins,
  });
});

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason: String(reason) });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err.stack ?? String(err) });
});
