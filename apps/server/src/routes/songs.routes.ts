import { Router } from "express";
import { songService } from "../services/songService";
import { asyncRoute } from "../middleware/errorHandler";
import { pool } from "../db/pool";
import { NotFoundError } from "../errors";

export const songsRoutes = Router();

songsRoutes.get(
  "/",
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const results = await songService.search(req.venue!.tenantId, q);
    res.json({ songs: results });
  })
);

/**
 * Resolves a song's playable video to an actual file under /media and
 * redirects there. This indirection exists because where a song's file
 * physically lives differs by source (the seeded demo library sits at
 * media/demo/<slug>/video.mp4, an admin upload sits at
 * media/songs/<id>/<filename>) - every player (TV display today, an
 * operator preview later) just asks for "this song's video" and never
 * needs to know or guess the storage layout. express.static on /media
 * handles the actual byte-range serving once redirected, so seeking works.
 */
songsRoutes.get(
  "/:id/stream",
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      "select file_path from media_files where song_id = $1 and kind = 'VIDEO' order by created_at desc limit 1",
      [req.params.id]
    );
    if (!rows[0]) throw new NotFoundError("Video for this song");
    res.redirect(302, `/media/${rows[0].file_path}`);
  })
);
