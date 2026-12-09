var require_admin_routes = __commonJS({
  "../server/dist/routes/admin.routes.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.adminRoutes = void 0;
    var express_12 = require_express2();
    var multer_1 = __importDefault2(require_multer());
    var node_path_12 = __importDefault2(require("node:path"));
    var node_fs_12 = __importDefault2(require("node:fs"));
    var node_crypto_12 = __importDefault2(require("node:crypto"));
    var zod_1 = require_zod();
    var pool_12 = require_pool();
    var env_12 = require_env();
    var errorHandler_12 = require_errorHandler();
    var middleware_1 = require_middleware();
    var errors_1 = require_errors();
    var songService_1 = require_songService();
    var versionService_1 = require_versionService();
    var aiSeparationService_12 = require_aiSeparationService();
    var fleetCheckinService_12 = require_fleetCheckinService();
    var lyricsService_1 = require_lyricsService();
    var authService_1 = require_authService();
    var io_12 = require_io();
    var validation_1 = require_validation2();
    var mediaValidation_1 = require_mediaValidation();
    var logger_12 = require_logger();
    exports2.adminRoutes = (0, express_12.Router)();
    var ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
    var ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"];
    exports2.adminRoutes.get("/songs", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const { rows } = await pool_12.pool.query(`${songService_1.songService.SEARCH_SELECT}
       where (s.tenant_id = $1 or s.tenant_id is null)
         and ($2 = '' or s.title ilike '%' || $2 || '%' or s.artist ilike '%' || $2 || '%')
       group by s.id
       order by s.is_archived asc, s.title asc
       limit 200`, [req.venue.tenantId, q]);
      res.json({ songs: rows.map((r) => ({ ...songService_1.songService.toSongDTO(r), isArchived: r.is_archived })) });
    }));
    var createSongSchema = zod_1.z.object({
      title: zod_1.z.string().min(1).max(200),
      artist: zod_1.z.string().min(1).max(200),
      genre: zod_1.z.string().max(60).optional().nullable(),
      language: zod_1.z.string().max(60).optional().nullable(),
      durationSeconds: zod_1.z.number().int().positive().optional().nullable(),
      // Phase 1 final closure (Category 6 "Licensing / source field").
      licenseType: zod_1.z.string().max(120).optional().nullable(),
      licensedFrom: zod_1.z.string().max(200).optional().nullable(),
      licenseExpiresAt: zod_1.z.string().date().optional().nullable(),
      // Explicit content / parental controls (Category 11c). Optional so
      // existing callers (CSV import, older clients) are unaffected - defaults
      // to false at the database level.
      isExplicit: zod_1.z.boolean().optional()
    });
    exports2.adminRoutes.post("/songs", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createSongSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid song");
      const d = parsed.data;
      const { rows } = await pool_12.pool.query(`insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source, license_type, licensed_from, license_expires_at, is_explicit)
       values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY', $7, $8, $9, $10) returning id`, [
        req.venue.tenantId,
        d.title,
        d.artist,
        d.genre ?? null,
        d.language ?? null,
        d.durationSeconds ?? null,
        d.licenseType ?? null,
        d.licensedFrom ?? null,
        d.licenseExpiresAt ?? null,
        d.isExplicit ?? false
      ]);
      const song = await songService_1.songService.getById(rows[0].id);
      res.status(201).json(song);
    }));
    var updateSongSchema = createSongSchema.partial().extend({ isArchived: zod_1.z.boolean().optional(), isFeatured: zod_1.z.boolean().optional() });
    exports2.adminRoutes.patch("/songs/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateSongSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid song update");
      const d = parsed.data;
      const fields = [];
      const values = [];
      let i = 1;
      const columnFor = {
        title: "title",
        artist: "artist",
        genre: "genre",
        language: "language",
        durationSeconds: "duration_seconds",
        isArchived: "is_archived",
        isFeatured: "is_featured",
        licenseType: "license_type",
        licensedFrom: "licensed_from",
        licenseExpiresAt: "license_expires_at",
        isExplicit: "is_explicit"
      };
      for (const [key, column] of Object.entries(columnFor)) {
        const value = d[key];
        if (value !== void 0) {
          fields.push(`${column} = $${i++}`);
          values.push(value);
        }
      }
      if (fields.length === 0)
        throw new errors_1.ValidationError("No fields to update");
      values.push(req.params.id);
      const result = await pool_12.pool.query(`update songs set ${fields.join(", ")} where id = $${i} returning id`, values);
      if (!result.rows[0])
        throw new errors_1.NotFoundError("Song");
      res.json(await songService_1.songService.getById(req.params.id));
    }));
    exports2.adminRoutes.delete("/songs/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const inUse = await pool_12.pool.query("select 1 from queue where song_id = $1 limit 1", [req.params.id]);
      if (inUse.rows.length > 0) {
        await pool_12.pool.query("update songs set is_archived = true where id = $1", [req.params.id]);
        return res.status(200).json({ archived: true, reason: "Song has request history; archived instead of deleted." });
      }
      await pool_12.pool.query("delete from media_files where song_id = $1", [req.params.id]);
      const result = await pool_12.pool.query("delete from songs where id = $1 returning id", [req.params.id]);
      if (!result.rows[0])
        throw new errors_1.NotFoundError("Song");
      res.status(204).end();
    }));
    function parseCsv(text) {
      const rows = [];
      let row = [];
      let field = "";
      let inQuotes = false;
      for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (inQuotes) {
          if (char === '"') {
            if (text[i + 1] === '"') {
              field += '"';
              i++;
            } else {
              inQuotes = false;
            }
          } else {
            field += char;
          }
          continue;
        }
        if (char === '"') {
          inQuotes = true;
        } else if (char === ",") {
          row.push(field);
          field = "";
        } else if (char === "\n" || char === "\r") {
          if (char === "\r" && text[i + 1] === "\n")
            i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += char;
        }
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
      }
      return rows.filter((r) => r.some((c) => c.trim() !== ""));
    }
    var MAX_IMPORT_ROWS = 5e3;
    var csvUpload = (0, multer_1.default)({
      storage: multer_1.default.memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 }
      // 5MB - metadata only, this is generous for thousands of rows
    });
    exports2.adminRoutes.post("/songs/import", (0, middleware_1.requireAuth)(...ADMIN_ROLES), csvUpload.single("file"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      if (!req.file)
        throw new errors_1.ValidationError("No CSV file uploaded");
      const rows = parseCsv(req.file.buffer.toString("utf-8"));
      if (rows.length === 0)
        throw new errors_1.ValidationError("CSV file is empty");
      if (rows.length - 1 > MAX_IMPORT_ROWS) {
        throw new errors_1.ValidationError(`CSV has too many rows - the limit is ${MAX_IMPORT_ROWS} songs per import`);
      }
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const titleIdx = header.indexOf("title");
      const artistIdx = header.indexOf("artist");
      if (titleIdx === -1 || artistIdx === -1) {
        throw new errors_1.ValidationError("CSV must have a header row with at least 'title' and 'artist' columns");
      }
      const genreIdx = header.indexOf("genre");
      const languageIdx = header.indexOf("language");
      const durationIdx = header.indexOf("durationseconds");
      let imported = 0;
      const skipped = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const title = r[titleIdx]?.trim();
        const artist = r[artistIdx]?.trim();
        if (!title || !artist) {
          skipped.push({ row: i + 1, reason: "Missing title or artist" });
          continue;
        }
        if (title.length > 200 || artist.length > 200) {
          skipped.push({ row: i + 1, reason: "Title/artist longer than 200 characters" });
          continue;
        }
        let durationSeconds = null;
        const rawDuration = durationIdx !== -1 ? r[durationIdx]?.trim() : "";
        if (rawDuration) {
          const n = Number(rawDuration);
          if (!Number.isInteger(n) || n <= 0) {
            skipped.push({ row: i + 1, reason: `Invalid durationSeconds: "${rawDuration}"` });
            continue;
          }
          durationSeconds = n;
        }
        const genre = genreIdx !== -1 ? r[genreIdx]?.trim() || null : null;
        const language = languageIdx !== -1 ? r[languageIdx]?.trim() || null : null;
        await pool_12.pool.query(`insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source)
         values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY')`, [req.venue.tenantId, title, artist, genre, language, durationSeconds]);
        imported++;
      }
      res.status(201).json({ imported, skippedCount: skipped.length, skipped: skipped.slice(0, 50) });
    }));
    var songMediaDir = (songId) => (0, validation_1.resolveWithin)(env_12.env.mediaRoot, "songs", songId);
    var upload = (0, multer_1.default)({
      storage: multer_1.default.diskStorage({
        destination: (req, _file, cb) => {
          try {
            const dir = songMediaDir(req.params.id);
            node_fs_12.default.mkdirSync(dir, { recursive: true });
            cb(null, dir);
          } catch (err) {
            cb(err, "");
          }
        },
        filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`)
      }),
      // This is a coarse ceiling only - the largest any kind is allowed to be
      // (see MEDIA_KIND_SPECS). Multer doesn't know `kind` at config time (it's
      // just another form field, and today's client sends the file before it -
      // see SongsTab.tsx), so the real per-kind limit is enforced after upload
      // in validateMediaFile() below, with the oversized file deleted immediately.
      limits: { fileSize: 2 * 1024 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if ((0, mediaValidation_1.hasDangerousExtension)(file.originalname)) {
          cb(new errors_1.ValidationError(`File type not allowed: ${node_path_12.default.extname(file.originalname) || "(no extension)"}`));
          return;
        }
        cb(null, true);
      }
    });
    var mediaKindSchema = zod_1.z.enum([
      "VIDEO",
      "AUDIO_INSTRUMENTAL",
      "AUDIO_ORIGINAL",
      "LYRICS_LRC",
      "LYRICS_TXT",
      "AUDIO_GUIDE_VOCAL",
      "AUDIO_LEAD_VOCAL"
    ]);
    exports2.adminRoutes.post(
      "/songs/:id/media",
      (0, middleware_1.requireAuth)(...ADMIN_ROLES),
      (0, validation_1.requireUuidParams)("id"),
      // Verified before multer ever touches the filesystem - otherwise a
      // syntactically-valid but nonexistent song id would still get a
      // media/songs/<id>/ directory created and a file written to it, only to
      // be thrown away by the 404 below (an orphaned file on every miss).
      (0, errorHandler_12.asyncRoute)(async (req, res, next) => {
        const songResult = await pool_12.pool.query("select id from songs where id = $1", [req.params.id]);
        if (!songResult.rows[0])
          throw new errors_1.NotFoundError("Song");
        next();
      }),
      upload.single("file"),
      (0, errorHandler_12.asyncRoute)(async (req, res) => {
        if (!req.file)
          throw new errors_1.ValidationError("No file uploaded");
        const kindParsed = mediaKindSchema.safeParse(req.body?.kind);
        if (!kindParsed.success) {
          await node_fs_12.default.promises.unlink(req.file.path).catch(() => void 0);
          throw new errors_1.ValidationError("kind must be one of VIDEO, AUDIO_INSTRUMENTAL, AUDIO_ORIGINAL, LYRICS_LRC, LYRICS_TXT, AUDIO_GUIDE_VOCAL, AUDIO_LEAD_VOCAL");
        }
        const validation = (0, mediaValidation_1.validateMediaFile)(kindParsed.data, req.file);
        if (!validation.ok) {
          await node_fs_12.default.promises.unlink(req.file.path).catch(() => void 0);
          throw new errors_1.ValidationError(validation.reason);
        }
        const requestedVersionId = typeof req.body?.versionId === "string" && req.body.versionId ? req.body.versionId : null;
        try {
          const versionId = await (0, pool_12.withTransaction)(async (client) => {
            if (requestedVersionId) {
              const { rows: rows2 } = await client.query("select id from song_versions where id = $1 and song_id = $2", [
                requestedVersionId,
                req.params.id
              ]);
              if (!rows2[0])
                throw new errors_1.ValidationError("versionId doesn't belong to this song");
              return requestedVersionId;
            }
            if (kindParsed.data === "AUDIO_GUIDE_VOCAL" || kindParsed.data === "AUDIO_LEAD_VOCAL") {
              throw new errors_1.ValidationError("A vocal stem must be uploaded to a specific existing version - pass versionId");
            }
            if (kindParsed.data === "LYRICS_LRC" || kindParsed.data === "LYRICS_TXT") {
              const defaultVersion = await versionService_1.versionService.getDefaultForSong(req.params.id);
              if (defaultVersion)
                return defaultVersion.id;
              return versionService_1.versionService.resolveOrCreateForLegacyUpload(client, req.params.id, "VIDEO");
            }
            return versionService_1.versionService.resolveOrCreateForLegacyUpload(client, req.params.id, kindParsed.data);
          });
          const { rows } = await pool_12.pool.query(`insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, $3, $4, $5, $6) returning *`, [req.params.id, versionId, kindParsed.data, `songs/${req.params.id}/${req.file.filename}`, req.file.size, req.file.mimetype]);
          res.status(201).json(rows[0]);
        } catch (err) {
          await node_fs_12.default.promises.unlink(req.file.path).catch(() => void 0);
          throw err;
        }
      })
    );
    exports2.adminRoutes.get("/songs/:id/versions", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ versions: await versionService_1.versionService.listForSong(req.params.id) });
    }));
    var createVersionSchema = zod_1.z.object({
      label: zod_1.z.string().trim().min(1).max(120),
      kind: zod_1.z.enum(["VIDEO_KARAOKE", "AUDIO_INSTRUMENTAL", "AUDIO_ORIGINAL"]),
      isDefault: zod_1.z.boolean().optional(),
      keyShiftCapable: zod_1.z.boolean().optional()
    });
    exports2.adminRoutes.post("/songs/:id/versions", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createVersionSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid version");
      res.status(201).json(await versionService_1.versionService.create(req.params.id, parsed.data));
    }));
    var updateVersionSchema = zod_1.z.object({
      label: zod_1.z.string().trim().min(1).max(120).optional(),
      isDefault: zod_1.z.boolean().optional(),
      keyShiftCapable: zod_1.z.boolean().optional(),
      sortOrder: zod_1.z.number().int().optional()
    });
    exports2.adminRoutes.patch("/versions/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateVersionSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid version update");
      res.json(await versionService_1.versionService.update(req.params.id, parsed.data));
    }));
    exports2.adminRoutes.delete("/versions/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await versionService_1.versionService.delete(req.params.id);
      res.status(204).end();
    }));
    exports2.adminRoutes.post("/songs/:id/ai-jobs", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const job = await aiSeparationService_12.aiSeparationService.enqueue(req.venue.id, req.venue.tenantId, req.params.id, req.auth.userId);
      res.status(201).json(job);
    }));
    exports2.adminRoutes.get("/songs/:id/ai-jobs", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ jobs: await aiSeparationService_12.aiSeparationService.listForSong(req.params.id) });
    }));
    exports2.adminRoutes.get("/ai-jobs/:id", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const job = await aiSeparationService_12.aiSeparationService.getById(req.params.id);
      if (!job)
        throw new errors_1.NotFoundError("AI job");
      res.json(job);
    }));
    var lyricsSchema = zod_1.z.object({
      format: zod_1.z.enum(["LRC", "PLAIN"]),
      content: zod_1.z.string().min(1),
      sourceFilename: zod_1.z.string().max(200).optional().nullable()
    });
    exports2.adminRoutes.get("/versions/:id/lyrics", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await lyricsService_1.lyricsService.getForVersion(req.params.id));
    }));
    exports2.adminRoutes.put("/versions/:id/lyrics", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = lyricsSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid lyrics");
      res.json(await lyricsService_1.lyricsService.upsert(req.params.id, parsed.data));
    }));
    var lyricsUpload = (0, multer_1.default)({
      storage: multer_1.default.memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024 }
      // lyrics files are tiny text - 2MB is already generous
    });
    exports2.adminRoutes.post("/versions/:id/lyrics/upload", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), lyricsUpload.single("file"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      if (!req.file)
        throw new errors_1.ValidationError("No file uploaded");
      const isLrc = req.file.originalname.toLowerCase().endsWith(".lrc");
      const content = req.file.buffer.toString("utf-8");
      const dto = await lyricsService_1.lyricsService.upsert(req.params.id, {
        format: isLrc ? "LRC" : "PLAIN",
        content,
        sourceFilename: req.file.originalname
      });
      res.status(201).json(dto);
    }));
    exports2.adminRoutes.delete("/versions/:id/lyrics", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await lyricsService_1.lyricsService.delete(req.params.id);
      res.status(204).end();
    }));
    var lyricsPreviewSchema = zod_1.z.object({
      format: zod_1.z.enum(["LRC", "PLAIN"]),
      content: zod_1.z.string()
    });
    exports2.adminRoutes.post("/lyrics/preview", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = lyricsPreviewSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid preview request");
      res.json(lyricsService_1.lyricsService.preview(parsed.data));
    }));
    exports2.adminRoutes.get("/rotation", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select singer_name, last_played_at, is_first_time, updated_at from singer_rotation_state where venue_id = $1 order by updated_at desc", [req.venue.id]);
      res.json({
        singers: rows.map((r) => ({
          singerName: r.singer_name,
          lastPlayedAt: r.last_played_at,
          isFirstTime: r.is_first_time,
          updatedAt: r.updated_at
        }))
      });
    }));
    exports2.adminRoutes.delete("/songs/:songId/media/:mediaId", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("songId", "mediaId"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select * from media_files where id = $1 and song_id = $2", [req.params.mediaId, req.params.songId]);
      const media = rows[0];
      if (!media)
        throw new errors_1.NotFoundError("Media file");
      await pool_12.pool.query("delete from media_files where id = $1", [media.id]);
      try {
        await node_fs_12.default.promises.unlink((0, validation_1.resolveWithin)(env_12.env.mediaRoot, media.file_path));
      } catch (err) {
        logger_12.logger.warn("failed to delete media file from disk", { error: String(err), filePath: media.file_path });
      }
      res.status(204).end();
    }));
    var brandingSchema = zod_1.z.object({
      name: zod_1.z.string().min(1).max(120).optional(),
      tagline: zod_1.z.string().max(160).optional().nullable(),
      logoUrl: zod_1.z.string().url().max(500).optional().nullable(),
      primaryColor: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      accentColor: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      // Phase 1.3 additions - stage-flow/rotation/lyrics venue settings.
      rotationMode: zod_1.z.enum(["MANUAL", "FAIR_ROTATION"]).optional(),
      privacyMode: zod_1.z.boolean().optional(),
      announcementCountdownSeconds: zod_1.z.number().int().min(0).max(60).optional(),
      lyricsPosition: zod_1.z.enum(["BOTTOM", "CENTER", "TOP"]).optional(),
      // Explicit content / parental controls (Category 11c). Venue-level, not
      // per-request - a family venue or a private daytime booking flips this on
      // and every customer/kiosk search and Discover panel stops surfacing
      // songs.is_explicit songs, without touching the songs themselves.
      hideExplicitContent: zod_1.z.boolean().optional()
    });
    exports2.adminRoutes.get("/venue", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select * from venues where id = $1", [req.venue.id]);
      if (!rows[0])
        throw new errors_1.NotFoundError("Venue");
      res.json(rows[0]);
    }));
    exports2.adminRoutes.patch("/venue", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = brandingSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid branding update");
      const d = parsed.data;
      const columnFor = {
        name: "name",
        tagline: "tagline",
        logoUrl: "logo_url",
        primaryColor: "primary_color",
        accentColor: "accent_color",
        rotationMode: "rotation_mode",
        privacyMode: "privacy_mode",
        announcementCountdownSeconds: "announcement_countdown_seconds",
        lyricsPosition: "lyrics_position",
        hideExplicitContent: "hide_explicit_content"
      };
      const fields = [];
      const values = [];
      let i = 1;
      for (const [key, column] of Object.entries(columnFor)) {
        const value = d[key];
        if (value !== void 0) {
          fields.push(`${column} = $${i++}`);
          values.push(value);
        }
      }
      if (fields.length === 0)
        throw new errors_1.ValidationError("No fields to update");
      values.push(req.venue.id);
      const { rows } = await pool_12.pool.query(`update venues set ${fields.join(", ")} where id = $${i} returning *`, values);
      res.json(rows[0]);
    }));
    function toPromotionAdminDTO(row) {
      return {
        id: row.id,
        title: row.title,
        mediaUrl: `/media/promotions/${row.media_path}`,
        mediaType: row.media_type,
        displaySeconds: row.display_seconds,
        sortOrder: row.sort_order,
        isActive: row.is_active
      };
    }
    exports2.adminRoutes.get("/promotions", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select * from promotions where venue_id = $1 order by sort_order asc", [
        req.venue.id
      ]);
      res.json({ promotions: rows.map(toPromotionAdminDTO) });
    }));
    var promotionMediaDir = () => (0, validation_1.resolveWithin)(env_12.env.mediaRoot, "promotions");
    var promotionUpload = (0, multer_1.default)({
      storage: multer_1.default.diskStorage({
        destination: (_req, _file, cb) => {
          try {
            const dir = promotionMediaDir();
            node_fs_12.default.mkdirSync(dir, { recursive: true });
            cb(null, dir);
          } catch (err) {
            cb(err, "");
          }
        },
        filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`)
      }),
      limits: { fileSize: 500 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if ((0, mediaValidation_1.hasDangerousExtension)(file.originalname)) {
          cb(new errors_1.ValidationError(`File type not allowed: ${node_path_12.default.extname(file.originalname) || "(no extension)"}`));
          return;
        }
        cb(null, true);
      }
    });
    var createPromotionSchema = zod_1.z.object({
      title: zod_1.z.string().trim().min(1).max(120),
      // Sent as a multipart text field, so this always arrives as a string.
      displaySeconds: zod_1.z.coerce.number().int().min(3).max(120).optional()
    });
    exports2.adminRoutes.post("/promotions", (0, middleware_1.requireAuth)(...ADMIN_ROLES), promotionUpload.single("file"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      if (!req.file)
        throw new errors_1.ValidationError("No file uploaded");
      const parsed = createPromotionSchema.safeParse(req.body);
      if (!parsed.success) {
        await node_fs_12.default.promises.unlink(req.file.path).catch(() => void 0);
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid promotion");
      }
      const mediaType = req.file.mimetype.startsWith("video/") ? "VIDEO" : "IMAGE";
      const validation = (0, mediaValidation_1.validateMediaFile)(mediaType === "VIDEO" ? "PROMO_VIDEO" : "PROMO_IMAGE", req.file);
      if (!validation.ok) {
        await node_fs_12.default.promises.unlink(req.file.path).catch(() => void 0);
        throw new errors_1.ValidationError(validation.reason);
      }
      const { rows: nextOrderRows } = await pool_12.pool.query("select coalesce(max(sort_order), -1) + 1 as next from promotions where venue_id = $1", [req.venue.id]);
      const { rows } = await pool_12.pool.query(`insert into promotions (venue_id, title, media_path, media_type, display_seconds, sort_order, is_active)
       values ($1, $2, $3, $4, $5, $6, true) returning *`, [req.venue.id, parsed.data.title, req.file.filename, mediaType, parsed.data.displaySeconds ?? 10, nextOrderRows[0].next]);
      res.status(201).json(toPromotionAdminDTO(rows[0]));
    }));
    var updatePromotionSchema = zod_1.z.object({
      title: zod_1.z.string().trim().min(1).max(120).optional(),
      displaySeconds: zod_1.z.number().int().min(3).max(120).optional(),
      isActive: zod_1.z.boolean().optional()
    });
    exports2.adminRoutes.patch("/promotions/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updatePromotionSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid promotion update");
      const d = parsed.data;
      const columnFor = { title: "title", displaySeconds: "display_seconds", isActive: "is_active" };
      const fields = [];
      const values = [];
      let i = 1;
      for (const [key, column] of Object.entries(columnFor)) {
        const value = d[key];
        if (value !== void 0) {
          fields.push(`${column} = $${i++}`);
          values.push(value);
        }
      }
      if (fields.length === 0)
        throw new errors_1.ValidationError("No fields to update");
      values.push(req.params.id, req.venue.id);
      const { rows } = await pool_12.pool.query(`update promotions set ${fields.join(", ")} where id = $${i++} and venue_id = $${i} returning *`, values);
      if (!rows[0])
        throw new errors_1.NotFoundError("Promotion");
      res.json(toPromotionAdminDTO(rows[0]));
    }));
    exports2.adminRoutes.post("/promotions/:id/reorder", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const direction = req.body?.direction;
      if (direction !== "UP" && direction !== "DOWN")
        throw new errors_1.ValidationError("direction must be UP or DOWN");
      const { rows } = await pool_12.pool.query("select id, sort_order from promotions where venue_id = $1 order by sort_order asc", [req.venue.id]);
      const index = rows.findIndex((r) => r.id === req.params.id);
      if (index === -1)
        throw new errors_1.NotFoundError("Promotion");
      const swapIndex = direction === "UP" ? index - 1 : index + 1;
      if (swapIndex >= 0 && swapIndex < rows.length) {
        const a = rows[index];
        const b = rows[swapIndex];
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("update promotions set sort_order = $1 where id = $2", [b.sort_order, a.id]);
          await client.query("update promotions set sort_order = $1 where id = $2", [a.sort_order, b.id]);
        });
      }
      const { rows: updated } = await pool_12.pool.query("select * from promotions where venue_id = $1 order by sort_order asc", [
        req.venue.id
      ]);
      res.json({ promotions: updated.map(toPromotionAdminDTO) });
    }));
    exports2.adminRoutes.delete("/promotions/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select * from promotions where id = $1 and venue_id = $2", [
        req.params.id,
        req.venue.id
      ]);
      const promo = rows[0];
      if (!promo)
        throw new errors_1.NotFoundError("Promotion");
      await pool_12.pool.query("delete from promotions where id = $1", [promo.id]);
      try {
        await node_fs_12.default.promises.unlink((0, validation_1.resolveWithin)(env_12.env.mediaRoot, "promotions", promo.media_path));
      } catch (err) {
        logger_12.logger.warn("failed to delete promotion media from disk", { error: String(err), mediaPath: promo.media_path });
      }
      res.status(204).end();
    }));
    exports2.adminRoutes.get("/history", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const take = Math.min(Number(req.query.take) || 50, 200);
      const before = typeof req.query.before === "string" ? req.query.before : null;
      const { rows } = await pool_12.pool.query(`select ph.*, s.title as song_title, s.artist as song_artist, t.label as table_label,
              sv.label as version_label, u.display_name as operator_display_name
       from play_history ph
       join songs s on s.id = ph.song_id
       left join tables t on t.id = ph.table_id
       left join song_versions sv on sv.id = ph.song_version_id
       left join users u on u.id = ph.operator_user_id
       where ph.venue_id = $1 ${before ? "and ph.completed_at < (select completed_at from play_history where id = $3)" : ""}
       order by ph.completed_at desc
       limit $2`, before ? [req.venue.id, take, before] : [req.venue.id, take]);
      res.json({
        items: rows.map((r) => ({
          id: r.id,
          songTitle: r.song_title,
          artist: r.song_artist,
          singerName: r.singer_name,
          tableLabel: r.table_label,
          status: r.status,
          requestedAt: r.requested_at,
          startedAt: r.started_at,
          completedAt: r.completed_at,
          durationPlayedSeconds: r.duration_played_seconds,
          // Phase 1.3 item 8 - what actually happened, not just what was requested.
          versionLabel: r.version_label,
          keyShiftSemitones: r.key_shift_semitones,
          tempoPercent: r.tempo_percent,
          operatorDisplayName: r.operator_display_name,
          venueNameSnapshot: r.venue_name_snapshot,
          interruptionCount: r.interruption_count
        })),
        nextCursor: rows.length === take ? rows[rows.length - 1].id : null
      });
    }));
    function timingSafeEqualStr(a, b) {
      const digestA = node_crypto_12.default.createHash("sha256").update(a).digest();
      const digestB = node_crypto_12.default.createHash("sha256").update(b).digest();
      return node_crypto_12.default.timingSafeEqual(digestA, digestB);
    }
    function requireDesktopShellSecret(req, res, next) {
      if (!env_12.env.desktopShellSecret)
        return res.status(404).json({ error: "Not found" });
      const provided = req.header("x-shell-secret");
      if (!provided || !timingSafeEqualStr(provided, env_12.env.desktopShellSecret)) {
        return res.status(401).json({ error: "Invalid shell secret" });
      }
      next();
    }
    exports2.adminRoutes.post("/displays/self", requireDesktopShellSecret, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const existing = await pool_12.pool.query("select id, name, pairing_token, last_seen_at, created_at from displays where venue_id = $1 and managed_by = 'desktop-shell' limit 1", [req.venue.id]);
      if (existing.rows[0]) {
        const d2 = existing.rows[0];
        res.json({ id: d2.id, name: d2.name, pairingToken: d2.pairing_token, lastSeenAt: d2.last_seen_at, createdAt: d2.created_at });
        return;
      }
      const { rows } = await pool_12.pool.query("insert into displays (venue_id, name, managed_by) values ($1, $2, 'desktop-shell') returning id, name, pairing_token, last_seen_at, created_at", [req.venue.id, "This PC (built-in display)"]);
      const d = rows[0];
      res.status(201).json({ id: d.id, name: d.name, pairingToken: d.pairing_token, lastSeenAt: d.last_seen_at, createdAt: d.created_at });
    }));
    exports2.adminRoutes.get("/displays", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select id, name, pairing_token, last_seen_at, created_at from displays where venue_id = $1 order by created_at asc", [req.venue.id]);
      res.json({
        displays: rows.map((r) => ({
          id: r.id,
          name: r.name,
          pairingToken: r.pairing_token,
          lastSeenAt: r.last_seen_at,
          createdAt: r.created_at
        }))
      });
    }));
    exports2.adminRoutes.post("/displays", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const name = typeof req.body?.name === "string" && req.body.name.trim() ? req.body.name.trim().slice(0, 80) : "Main TV";
      const { rows } = await pool_12.pool.query("insert into displays (venue_id, name) values ($1, $2) returning id, name, pairing_token, last_seen_at, created_at", [req.venue.id, name]);
      const d = rows[0];
      res.status(201).json({ id: d.id, name: d.name, pairingToken: d.pairing_token, lastSeenAt: d.last_seen_at, createdAt: d.created_at });
    }));
    exports2.adminRoutes.post("/displays/:id/regenerate-token", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query(`update displays set pairing_token = gen_random_uuid() where id = $1 and venue_id = $2
       returning id, name, pairing_token, last_seen_at, created_at`, [req.params.id, req.venue.id]);
      if (!rows[0])
        throw new errors_1.NotFoundError("Display");
      (0, io_12.disconnectDisplayRoom)(req.venue.id);
      const d = rows[0];
      res.json({ id: d.id, name: d.name, pairingToken: d.pairing_token, lastSeenAt: d.last_seen_at, createdAt: d.created_at });
    }));
    exports2.adminRoutes.delete("/displays/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const result = await pool_12.pool.query("delete from displays where id = $1 and venue_id = $2 returning id", [req.params.id, req.venue.id]);
      if (!result.rows[0])
        throw new errors_1.NotFoundError("Display");
      (0, io_12.disconnectDisplayRoom)(req.venue.id);
      res.status(204).end();
    }));
    exports2.adminRoutes.get("/users", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query(`select u.id, u.email, u.display_name, u.is_active, r.key as role
       from users u join roles r on r.id = u.role_id
       where u.venue_id = $1 order by u.display_name asc`, [req.venue.id]);
      res.json({ users: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, role: u.role, isActive: u.is_active })) });
    }));
    var createUserSchema = zod_1.z.object({
      email: zod_1.z.string().email(),
      password: zod_1.z.string().min(8),
      displayName: zod_1.z.string().min(1).max(120),
      role: zod_1.z.enum(["VENUE_ADMIN", "OPERATOR", "STAFF"])
    });
    exports2.adminRoutes.post("/users", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid user");
      const d = parsed.data;
      const roleResult = await pool_12.pool.query("select id from roles where key = $1", [d.role]);
      if (!roleResult.rows[0])
        throw new errors_1.ValidationError("Unknown role");
      const passwordHash = await authService_1.authService.hashPassword(d.password);
      const { rows } = await pool_12.pool.query(`insert into users (email, password_hash, display_name, role_id, tenant_id, venue_id)
       values ($1, $2, $3, $4, $5, $6) returning id`, [d.email.toLowerCase(), passwordHash, d.displayName, roleResult.rows[0].id, req.venue.tenantId, req.venue.id]);
      res.status(201).json({ id: rows[0].id, email: d.email.toLowerCase(), displayName: d.displayName, role: d.role });
    }));
    exports2.adminRoutes.get("/diagnostics", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const dbCheck = await (async () => {
        const t0 = Date.now();
        try {
          await pool_12.pool.query("SELECT 1");
          return { ok: true, latencyMs: Date.now() - t0 };
        } catch (err) {
          return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
        }
      })();
      const mediaCheck = (() => {
        const t0 = Date.now();
        try {
          node_fs_12.default.accessSync(env_12.env.mediaRoot, node_fs_12.default.constants.R_OK | node_fs_12.default.constants.W_OK);
          return { ok: true, latencyMs: Date.now() - t0 };
        } catch (err) {
          return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
        }
      })();
      const displayCount = await pool_12.pool.query("select count(*)::int as c from displays where venue_id = $1", [req.venue.id]).catch(() => ({ rows: [{ c: null }] }));
      res.json({
        time: (/* @__PURE__ */ new Date()).toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        memory: { rssBytes: process.memoryUsage().rss },
        checks: { database: dbCheck, mediaRoot: mediaCheck },
        pairedDisplays: displayCount.rows[0]?.c ?? null,
        mediaRoot: env_12.env.mediaRoot,
        logsRoot: env_12.env.logsRoot,
        // Phase 4: read-only, informational only - a synchronous read of
        // whatever fleetCheckinService last learned (or never has). Never
        // affects anything else on this page or anywhere else in the app -
        // see fleetCheckinService.ts's non-blocking/opt-in guarantee.
        fleet: fleetCheckinService_12.fleetCheckinService.getStatus()
      });
    }));
    exports2.adminRoutes.get("/diagnostics/logs", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const lines = Math.min(1e3, Math.max(1, Number(req.query.lines) || 200));
      const result = (0, logger_12.tailLogs)(lines);
      res.json(result ?? { file: null, lines: [] });
    }));
  }
});

