var require_songs_routes = __commonJS({
  "../server/dist/routes/songs.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.songsRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var songService_1 = require_songService();
    var youtubeService_1 = require_youtubeService();
    var errorHandler_12 = require_errorHandler();
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var validation_1 = require_validation2();
    var rateLimit_12 = require_rateLimit();
    exports2.songsRoutes = (0, express_12.Router)();
    exports2.songsRoutes.get("/", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q : "";
      const genre = typeof req.query.genre === "string" && req.query.genre ? req.query.genre : void 0;
      const language = typeof req.query.language === "string" && req.query.language ? req.query.language : void 0;
      const results = await songService_1.songService.search(req.venue.tenantId, q, { genre, language, hideExplicit: req.venue.hideExplicitContent });
      res.json({ songs: results });
    }));
    exports2.songsRoutes.get("/filter-options", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await songService_1.songService.listFilterOptions(req.venue.tenantId));
    }));
    exports2.songsRoutes.get("/youtube-search", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (!youtubeService_1.youtubeService.isEnabled() || !q) {
        res.json({ enabled: youtubeService_1.youtubeService.isEnabled(), results: [] });
        return;
      }
      const results = await youtubeService_1.youtubeService.search(q);
      res.json({ enabled: true, results });
    }));
    var youtubePickSchema = zod_1.z.object({ videoId: zod_1.z.string().trim().min(6).max(20) });
    exports2.songsRoutes.post("/youtube-pick", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      if (!youtubeService_1.youtubeService.isEnabled())
        throw new errors_1.ValidationError("Online song discovery isn't set up for this venue.");
      const parsed = youtubePickSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError("A valid YouTube video is required");
      const verified = await youtubeService_1.youtubeService.getVerifiedVideo(parsed.data.videoId);
      if (!verified)
        throw new errors_1.NotFoundError("That YouTube video (it may have been removed, or can't be embedded)");
      const song = await songService_1.songService.createFromVerifiedYoutube(req.venue.tenantId, verified);
      res.status(201).json({ song });
    }));
    exports2.songsRoutes.get("/:id/stream", (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const versionId = typeof req.query.versionId === "string" ? req.query.versionId : null;
      const { rows } = versionId ? await pool_12.pool.query(`select file_path from media_files
           where song_id = $1 and version_id = $2 and kind in ('VIDEO', 'AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL')
           order by (kind = 'VIDEO') desc, created_at desc limit 1`, [req.params.id, versionId]) : await pool_12.pool.query("select file_path from media_files where song_id = $1 and kind = 'VIDEO' order by created_at desc limit 1", [
        req.params.id
      ]);
      if (!rows[0])
        throw new errors_1.NotFoundError("Media for this song/version");
      res.redirect(302, `/media/${rows[0].file_path}`);
    }));
    exports2.songsRoutes.get("/:id/stream/guide-vocal", (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const versionId = typeof req.query.versionId === "string" ? req.query.versionId : null;
      if (!versionId)
        throw new errors_1.ValidationError("versionId is required");
      const { rows } = await pool_12.pool.query("select file_path from media_files where song_id = $1 and version_id = $2 and kind = 'AUDIO_GUIDE_VOCAL' order by created_at desc limit 1", [req.params.id, versionId]);
      if (!rows[0])
        throw new errors_1.NotFoundError("Guide vocal track for this version");
      res.redirect(302, `/media/${rows[0].file_path}`);
    }));
  }
});

