import { Router } from "express";
import { z } from "zod";
import { songService } from "../services/songService";
import { youtubeService } from "../services/youtubeService";
import { asyncRoute } from "../middleware/errorHandler";
import { pool } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";
import { requireUuidParams } from "../utils/validation";
import { searchLimiter } from "../middleware/rateLimit";

export const songsRoutes = Router();

songsRoutes.get(
  "/",
  searchLimiter,
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const genre = typeof req.query.genre === "string" && req.query.genre ? req.query.genre : undefined;
    const language = typeof req.query.language === "string" && req.query.language ? req.query.language : undefined;
    const results = await songService.search(req.venue!.tenantId, q, {
      genre,
      language,
      hideExplicit: req.venue!.hideExplicitContent,
    });
    res.json({ songs: results });
  })
);

/** Genre/language dropdown values for the search filters. */
songsRoutes.get(
  "/filter-options",
  asyncRoute(async (req, res) => {
    res.json(await songService.listFilterOptions(req.venue!.tenantId));
  })
);

/**
 * Online discovery: YouTube search results the customer can pick from.
 * Reports `enabled: false` (with no results) when the venue hasn't set it up,
 * so the UI can hide the panel instead of erroring.
 */
songsRoutes.get(
  "/youtube-search",
  searchLimiter,
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!youtubeService.isEnabled() || !q) {
      res.json({ enabled: youtubeService.isEnabled(), results: [] });
      return;
    }
    const results = await youtubeService.search(q);
    res.json({ enabled: true, results });
  })
);

const youtubePickSchema = z.object({ videoId: z.string().trim().min(6).max(20) });

/**
 * Turns a picked YouTube result into a normal requestable song. Only the
 * videoId is taken from the client - title/channel/duration are re-fetched
 * and verified server-side.
 */
songsRoutes.post(
  "/youtube-pick",
  searchLimiter,
  asyncRoute(async (req, res) => {
    if (!youtubeService.isEnabled()) throw new ValidationError("Online song discovery isn't set up for this venue.");
    const parsed = youtubePickSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError("A valid YouTube video is required");
    const verified = await youtubeService.getVerifiedVideo(parsed.data.videoId);
    if (!verified) throw new NotFoundError("That YouTube video (it may have been removed, or can't be embedded)");
    const song = await songService.createFromVerifiedYoutube(req.venue!.tenantId, verified);
    res.status(201).json({ song });
  })
);

/**
 * Resolves a song's playable media to an actual file under /media and
 * redirects there. This indirection exists because where a song's file
 * physically lives differs by source (the seeded demo library sits at
 * media/demo/<slug>/video.mp4, an admin upload sits at
 * media/songs/<id>/<filename>) - every player (TV display today, an
 * operator preview later) just asks for "this song's video" and never
 * needs to know or guess the storage layout. express.static on /media
 * handles the actual byte-range serving once redirected, so seeking works.
 *
 * With ?versionId= it resolves that version's video or audio track (video
 * preferred); without it, the song's latest video (pre-versions behavior).
 */
songsRoutes.get(
  "/:id/stream",
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const versionId = typeof req.query.versionId === "string" ? req.query.versionId : null;
    const { rows } = versionId
      ? await pool.query<{ file_path: string }>(
          `select file_path from media_files
           where song_id = $1 and version_id = $2 and kind in ('VIDEO', 'AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL')
           order by (kind = 'VIDEO') desc, created_at desc limit 1`,
          [req.params.id, versionId]
        )
      : await pool.query<{ file_path: string }>(
          "select file_path from media_files where song_id = $1 and kind = 'VIDEO' order by created_at desc limit 1",
          [req.params.id]
        );
    if (!rows[0]) throw new NotFoundError("Media for this song/version");
    res.redirect(302, `/media/${rows[0].file_path}`);
  })
);

/** The guide-vocal stem for a specific version, played alongside the instrumental when enabled. */
songsRoutes.get(
  "/:id/stream/guide-vocal",
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const versionId = typeof req.query.versionId === "string" ? req.query.versionId : null;
    if (!versionId) throw new ValidationError("versionId is required");
    const { rows } = await pool.query<{ file_path: string }>(
      "select file_path from media_files where song_id = $1 and version_id = $2 and kind = 'AUDIO_GUIDE_VOCAL' order by created_at desc limit 1",
      [req.params.id, versionId]
    );
    if (!rows[0]) throw new NotFoundError("Guide vocal track for this version");
    res.redirect(302, `/media/${rows[0].file_path}`);
  })
);
