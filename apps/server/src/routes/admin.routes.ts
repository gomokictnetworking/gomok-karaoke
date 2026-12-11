import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { z } from "zod";
import type {
  AdminUserDTO,
  DiagnosticsCheckDTO,
  DiagnosticsDTO,
  PlayHistoryPageDTO,
  PromotionDTO,
  RotationSingerDTO,
  SongImportResultDTO,
  SongImportSkippedRow,
} from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { env } from "../env";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth } from "../auth/middleware";
import { NotFoundError, ValidationError } from "../errors";
import { songService } from "../services/songService";
import { versionService } from "../services/versionService";
import { aiSeparationService } from "../services/aiSeparationService";
import { fleetCheckinService } from "../services/fleetCheckinService";
import { lyricsService } from "../services/lyricsService";
import { authService } from "../services/authService";
import { disconnectDisplayRoom } from "../realtime/io";
import { isUuid, requireUuidParams, resolveWithin } from "../utils/validation";
import { hasDangerousExtension, validateMediaFile } from "../utils/mediaValidation";
import { logger, tailLogs } from "../utils/logger";

export const adminRoutes = Router();

const ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
const ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"];

/**
 * Tenant guard for anything addressed by song / version / AI-job id. Songs
 * belong to a tenant (null = shared global catalog), so in a multi-venue
 * online install a venue's staff must never read or change another
 * tenant's songs just by knowing an id. Ids that don't exist fall through to
 * the route's own 404; malformed ids to its UUID check.
 */
function songTenantGuard(lookupSql: string, param: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params[param];
      if (!req.venue || !isUuid(id)) return next();
      const { rows } = await pool.query<{ tenant_id: string | null }>(lookupSql, [id]);
      const tenantId = rows[0]?.tenant_id;
      if (rows[0] && tenantId !== null && tenantId !== req.venue.tenantId) {
        return res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
adminRoutes.use("/songs/:id", songTenantGuard("select tenant_id from songs where id = $1", "id"));
adminRoutes.use(
  "/versions/:id",
  songTenantGuard("select s.tenant_id from song_versions v join songs s on s.id = v.song_id where v.id = $1", "id")
);
adminRoutes.use(
  "/ai-jobs/:id",
  songTenantGuard("select s.tenant_id from ai_jobs j join songs s on s.id = j.song_id where j.id = $1", "id")
);

/**
 * Builds the `col = $n` list for a PATCH from whichever camelCase keys the
 * (already zod-validated) body actually contains. Returns the next free
 * placeholder index alongside, for the trailing `where` params.
 */
function buildSetClause(
  d: Record<string, unknown>,
  columnFor: Record<string, string>
): { fields: string[]; values: unknown[]; nextIndex: number } {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  for (const [key, column] of Object.entries(columnFor)) {
    const value = d[key];
    if (value !== undefined) {
      fields.push(`${column} = $${i++}`);
      values.push(value);
    }
  }
  return { fields, values, nextIndex: i };
}

// ---------------------------------------------------------------------------
// Song library
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/songs",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const { rows } = await pool.query(
      `${songService.SEARCH_SELECT}
       where (s.tenant_id = $1 or s.tenant_id is null)
         and ($2 = '' or s.title ilike '%' || $2 || '%' or s.artist ilike '%' || $2 || '%')
       group by s.id
       order by s.is_archived asc, s.title asc
       limit 200`,
      [req.venue!.tenantId, q]
    );
    res.json({ songs: rows.map((r) => ({ ...songService.toSongDTO(r), isArchived: r.is_archived })) });
  })
);

const createSongSchema = z.object({
  title: z.string().min(1).max(200),
  artist: z.string().min(1).max(200),
  genre: z.string().max(60).optional().nullable(),
  language: z.string().max(60).optional().nullable(),
  durationSeconds: z.number().int().positive().optional().nullable(),
  // Phase 1 final closure (Category 6 "Licensing / source field").
  licenseType: z.string().max(120).optional().nullable(),
  licensedFrom: z.string().max(200).optional().nullable(),
  licenseExpiresAt: z.string().date().optional().nullable(),
  // Explicit content / parental controls (Category 11c). Optional so
  // existing callers (CSV import, older clients) are unaffected - defaults
  // to false at the database level.
  isExplicit: z.boolean().optional(),
});

adminRoutes.post(
  "/songs",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createSongSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid song");
    const d = parsed.data;
    const { rows } = await pool.query(
      `insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source, license_type, licensed_from, license_expires_at, is_explicit)
       values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY', $7, $8, $9, $10) returning id`,
      [
        req.venue!.tenantId,
        d.title,
        d.artist,
        d.genre ?? null,
        d.language ?? null,
        d.durationSeconds ?? null,
        d.licenseType ?? null,
        d.licensedFrom ?? null,
        d.licenseExpiresAt ?? null,
        d.isExplicit ?? false,
      ]
    );
    const song = await songService.getById(rows[0].id);
    res.status(201).json(song);
  })
);

const updateSongSchema = createSongSchema
  .partial()
  .extend({ isArchived: z.boolean().optional(), isFeatured: z.boolean().optional() });

adminRoutes.patch(
  "/songs/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateSongSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid song update");

    const { fields, values, nextIndex } = buildSetClause(parsed.data, {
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
      isExplicit: "is_explicit",
    });
    if (fields.length === 0) throw new ValidationError("No fields to update");

    values.push(req.params.id);
    const result = await pool.query(
      `update songs set ${fields.join(", ")} where id = $${nextIndex} returning id`,
      values
    );
    if (!result.rows[0]) throw new NotFoundError("Song");

    res.json(await songService.getById(req.params.id));
  })
);

adminRoutes.delete(
  "/songs/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const inUse = await pool.query("select 1 from queue where song_id = $1 limit 1", [req.params.id]);
    if (inUse.rows.length > 0) {
      // Never delete a song with request/play history behind it - archive instead so history stays intact.
      await pool.query("update songs set is_archived = true where id = $1", [req.params.id]);
      return res.status(200).json({ archived: true, reason: "Song has request history; archived instead of deleted." });
    }
    await pool.query("delete from media_files where song_id = $1", [req.params.id]);
    const result = await pool.query("delete from songs where id = $1 returning id", [req.params.id]);
    if (!result.rows[0]) throw new NotFoundError("Song");
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Bulk CSV import (metadata only - media is uploaded per song afterwards)
// ---------------------------------------------------------------------------

/** Minimal RFC 4180-style CSV parser: quoted fields, "" escapes, CRLF/LF/CR line endings. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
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
      if (char === "\r" && text[i + 1] === "\n") i++;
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
  // Drop fully blank lines (e.g. a trailing newline).
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const MAX_IMPORT_ROWS = 5000;

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB - metadata only, this is generous for thousands of rows
});

adminRoutes.post(
  "/songs/import",
  requireAuth(...ADMIN_ROLES),
  csvUpload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) throw new ValidationError("No CSV file uploaded");
    const rows = parseCsv(req.file.buffer.toString("utf-8"));
    if (rows.length === 0) throw new ValidationError("CSV file is empty");
    if (rows.length - 1 > MAX_IMPORT_ROWS) {
      throw new ValidationError(`CSV has too many rows - the limit is ${MAX_IMPORT_ROWS} songs per import`);
    }

    const header = rows[0].map((h) => h.trim().toLowerCase());
    const titleIdx = header.indexOf("title");
    const artistIdx = header.indexOf("artist");
    if (titleIdx === -1 || artistIdx === -1) {
      throw new ValidationError("CSV must have a header row with at least 'title' and 'artist' columns");
    }
    const genreIdx = header.indexOf("genre");
    const languageIdx = header.indexOf("language");
    const durationIdx = header.indexOf("durationseconds");

    let imported = 0;
    const skipped: SongImportSkippedRow[] = [];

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

      let durationSeconds: number | null = null;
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

      await pool.query(
        `insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source)
         values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY')`,
        [req.venue!.tenantId, title, artist, genre, language, durationSeconds]
      );
      imported++;
    }

    const body: SongImportResultDTO = { imported, skippedCount: skipped.length, skipped: skipped.slice(0, 50) };
    res.status(201).json(body);
  })
);

// ---------------------------------------------------------------------------
// Media upload: video / instrumental audio / lyrics files land under media/songs/<songId>/
// ---------------------------------------------------------------------------

const songMediaDir = (songId: string) => resolveWithin(env.mediaRoot, "songs", songId);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      try {
        const dir = songMediaDir(req.params.id);
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      } catch (err) {
        cb(err as Error, "");
      }
    },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`),
  }),
  // This is a coarse ceiling only - the largest any kind is allowed to be
  // (see MEDIA_KIND_SPECS). Multer doesn't know `kind` at config time (it's
  // just another form field, and today's client sends the file before it -
  // see SongsTab.tsx), so the real per-kind limit is enforced after upload
  // in validateMediaFile() below, with the oversized file deleted immediately.
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (hasDangerousExtension(file.originalname)) {
      cb(new ValidationError(`File type not allowed: ${path.extname(file.originalname) || "(no extension)"}`));
      return;
    }
    cb(null, true);
  },
});

const mediaKindSchema = z.enum([
  "VIDEO",
  "AUDIO_INSTRUMENTAL",
  "AUDIO_ORIGINAL",
  "LYRICS_LRC",
  "LYRICS_TXT",
  "AUDIO_GUIDE_VOCAL",
  "AUDIO_LEAD_VOCAL",
]);

adminRoutes.post(
  "/songs/:id/media",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  // Verified before multer ever touches the filesystem - otherwise a
  // syntactically-valid but nonexistent song id would still get a
  // media/songs/<id>/ directory created and a file written to it, only to
  // be thrown away by the 404 below (an orphaned file on every miss).
  asyncRoute(async (req, _res, next) => {
    const songResult = await pool.query("select id from songs where id = $1", [req.params.id]);
    if (!songResult.rows[0]) throw new NotFoundError("Song");
    next();
  }),
  upload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) throw new ValidationError("No file uploaded");
    const file = req.file;

    const kindParsed = mediaKindSchema.safeParse(req.body?.kind);
    if (!kindParsed.success) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new ValidationError(
        "kind must be one of VIDEO, AUDIO_INSTRUMENTAL, AUDIO_ORIGINAL, LYRICS_LRC, LYRICS_TXT, AUDIO_GUIDE_VOCAL, AUDIO_LEAD_VOCAL"
      );
    }
    const kind = kindParsed.data;

    const validation = validateMediaFile(kind, file);
    if (!validation.ok) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new ValidationError(validation.reason);
    }

    const requestedVersionId =
      typeof req.body?.versionId === "string" && req.body.versionId ? (req.body.versionId as string) : null;

    try {
      const versionId = await withTransaction(async (client) => {
        if (requestedVersionId) {
          const { rows } = await client.query("select id from song_versions where id = $1 and song_id = $2", [
            requestedVersionId,
            req.params.id,
          ]);
          if (!rows[0]) throw new ValidationError("versionId doesn't belong to this song");
          return requestedVersionId;
        }
        // Vocal stems only make sense alongside a specific backing track.
        if (kind === "AUDIO_GUIDE_VOCAL" || kind === "AUDIO_LEAD_VOCAL") {
          throw new ValidationError("A vocal stem must be uploaded to a specific existing version - pass versionId");
        }
        // Lyrics attach to the song's default version (creating a VIDEO one
        // for a legacy song that has none yet).
        if (kind === "LYRICS_LRC" || kind === "LYRICS_TXT") {
          const defaultVersion = await versionService.getDefaultForSong(req.params.id);
          if (defaultVersion) return defaultVersion.id;
          return versionService.resolveOrCreateForLegacyUpload(client, req.params.id, "VIDEO");
        }
        return versionService.resolveOrCreateForLegacyUpload(client, req.params.id, kind);
      });

      const { rows } = await pool.query(
        `insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, $3, $4, $5, $6) returning *`,
        [req.params.id, versionId, kind, `songs/${req.params.id}/${file.filename}`, file.size, file.mimetype]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw err;
    }
  })
);

// ---------------------------------------------------------------------------
// Song versions (Phase 1.3)
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/songs/:id/versions",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    res.json({ versions: await versionService.listForSong(req.params.id) });
  })
);

const createVersionSchema = z.object({
  label: z.string().trim().min(1).max(120),
  kind: z.enum(["VIDEO_KARAOKE", "AUDIO_INSTRUMENTAL", "AUDIO_ORIGINAL"]),
  isDefault: z.boolean().optional(),
  keyShiftCapable: z.boolean().optional(),
});

adminRoutes.post(
  "/songs/:id/versions",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = createVersionSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid version");
    res.status(201).json(await versionService.create(req.params.id, parsed.data));
  })
);

const updateVersionSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  isDefault: z.boolean().optional(),
  keyShiftCapable: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

adminRoutes.patch(
  "/versions/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateVersionSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid version update");
    res.json(await versionService.update(req.params.id, parsed.data));
  })
);

adminRoutes.delete(
  "/versions/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await versionService.delete(req.params.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// AI vocal separation jobs (Phase 2B)
// ---------------------------------------------------------------------------

adminRoutes.post(
  "/songs/:id/ai-jobs",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const job = await aiSeparationService.enqueue(req.venue!.id, req.venue!.tenantId, req.params.id, req.auth!.userId);
    res.status(201).json(job);
  })
);

adminRoutes.get(
  "/songs/:id/ai-jobs",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    res.json({ jobs: await aiSeparationService.listForSong(req.params.id) });
  })
);

adminRoutes.get(
  "/ai-jobs/:id",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const job = await aiSeparationService.getById(req.params.id);
    if (!job) throw new NotFoundError("AI job");
    res.json(job);
  })
);

// ---------------------------------------------------------------------------
// Lyrics (per version)
// ---------------------------------------------------------------------------

const lyricsSchema = z.object({
  format: z.enum(["LRC", "PLAIN"]),
  content: z.string().min(1),
  sourceFilename: z.string().max(200).optional().nullable(),
});

adminRoutes.get(
  "/versions/:id/lyrics",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    res.json(await lyricsService.getForVersion(req.params.id));
  })
);

adminRoutes.put(
  "/versions/:id/lyrics",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = lyricsSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid lyrics");
    res.json(await lyricsService.upsert(req.params.id, parsed.data));
  })
);

const lyricsUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // lyrics files are tiny text - 2MB is already generous
});

adminRoutes.post(
  "/versions/:id/lyrics/upload",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  lyricsUpload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) throw new ValidationError("No file uploaded");
    const isLrc = req.file.originalname.toLowerCase().endsWith(".lrc");
    const content = req.file.buffer.toString("utf-8");
    const dto = await lyricsService.upsert(req.params.id, {
      format: isLrc ? "LRC" : "PLAIN",
      content,
      sourceFilename: req.file.originalname,
    });
    res.status(201).json(dto);
  })
);

adminRoutes.delete(
  "/versions/:id/lyrics",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await lyricsService.delete(req.params.id);
    res.status(204).end();
  })
);

const lyricsPreviewSchema = z.object({
  format: z.enum(["LRC", "PLAIN"]),
  content: z.string(),
});

adminRoutes.post(
  "/lyrics/preview",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = lyricsPreviewSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid preview request");
    res.json(lyricsService.preview(parsed.data));
  })
);

// ---------------------------------------------------------------------------
// Singer rotation state (fair-rotation mode)
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/rotation",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      "select singer_name, last_played_at, is_first_time, updated_at from singer_rotation_state where venue_id = $1 order by updated_at desc",
      [req.venue!.id]
    );
    const singers: RotationSingerDTO[] = rows.map((r) => ({
      singerName: r.singer_name,
      lastPlayedAt: r.last_played_at,
      isFirstTime: r.is_first_time,
      updatedAt: r.updated_at,
    }));
    res.json({ singers });
  })
);

adminRoutes.delete(
  "/songs/:songId/media/:mediaId",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("songId", "mediaId"),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query("select * from media_files where id = $1 and song_id = $2", [
      req.params.mediaId,
      req.params.songId,
    ]);
    const media = rows[0];
    if (!media) throw new NotFoundError("Media file");
    await pool.query("delete from media_files where id = $1", [media.id]);
    try {
      await fs.promises.unlink(resolveWithin(env.mediaRoot, media.file_path));
    } catch (err) {
      logger.warn("failed to delete media file from disk", { error: String(err), filePath: media.file_path });
    }
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Venue branding / basic settings
// ---------------------------------------------------------------------------

const brandingSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  tagline: z.string().max(160).optional().nullable(),
  logoUrl: z.string().url().max(500).optional().nullable(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  // Phase 1.3 additions - stage-flow/rotation/lyrics venue settings.
  rotationMode: z.enum(["MANUAL", "FAIR_ROTATION"]).optional(),
  privacyMode: z.boolean().optional(),
  announcementCountdownSeconds: z.number().int().min(0).max(60).optional(),
  lyricsPosition: z.enum(["BOTTOM", "CENTER", "TOP"]).optional(),
  // Explicit content / parental controls (Category 11c). Venue-level, not
  // per-request - a family venue or a private daytime booking flips this on
  // and every customer/kiosk search and Discover panel stops surfacing
  // songs.is_explicit songs, without touching the songs themselves.
  hideExplicitContent: z.boolean().optional(),
});

adminRoutes.get(
  "/venue",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query("select * from venues where id = $1", [req.venue!.id]);
    if (!rows[0]) throw new NotFoundError("Venue");
    res.json(rows[0]);
  })
);

adminRoutes.patch(
  "/venue",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = brandingSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid branding update");

    const { fields, values, nextIndex } = buildSetClause(parsed.data, {
      name: "name",
      tagline: "tagline",
      logoUrl: "logo_url",
      primaryColor: "primary_color",
      accentColor: "accent_color",
      rotationMode: "rotation_mode",
      privacyMode: "privacy_mode",
      announcementCountdownSeconds: "announcement_countdown_seconds",
      lyricsPosition: "lyrics_position",
      hideExplicitContent: "hide_explicit_content",
    });
    if (fields.length === 0) throw new ValidationError("No fields to update");
    values.push(req.venue!.id);

    const { rows } = await pool.query(
      `update venues set ${fields.join(", ")} where id = $${nextIndex} returning *`,
      values
    );
    res.json(rows[0]);
  })
);

// ---------------------------------------------------------------------------
// Idle-screen promotions (shown on the TV between singers)
// ---------------------------------------------------------------------------

function toPromotionAdminDTO(row: {
  id: string;
  title: string;
  media_path: string;
  media_type: "IMAGE" | "VIDEO";
  display_seconds: number;
  sort_order: number;
  is_active: boolean;
}): PromotionDTO {
  return {
    id: row.id,
    title: row.title,
    mediaUrl: `/media/promotions/${row.media_path}`,
    mediaType: row.media_type,
    displaySeconds: row.display_seconds,
    sortOrder: row.sort_order,
    isActive: row.is_active,
  };
}

adminRoutes.get(
  "/promotions",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query("select * from promotions where venue_id = $1 order by sort_order asc", [
      req.venue!.id,
    ]);
    res.json({ promotions: rows.map(toPromotionAdminDTO) });
  })
);

const promotionMediaDir = () => resolveWithin(env.mediaRoot, "promotions");

const promotionUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        const dir = promotionMediaDir();
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      } catch (err) {
        cb(err as Error, "");
      }
    },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`),
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (hasDangerousExtension(file.originalname)) {
      cb(new ValidationError(`File type not allowed: ${path.extname(file.originalname) || "(no extension)"}`));
      return;
    }
    cb(null, true);
  },
});

const createPromotionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  // Sent as a multipart text field, so this always arrives as a string.
  displaySeconds: z.coerce.number().int().min(3).max(120).optional(),
});

adminRoutes.post(
  "/promotions",
  requireAuth(...ADMIN_ROLES),
  promotionUpload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) throw new ValidationError("No file uploaded");
    const file = req.file;
    const parsed = createPromotionSchema.safeParse(req.body);
    if (!parsed.success) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid promotion");
    }

    const mediaType = file.mimetype.startsWith("video/") ? "VIDEO" : "IMAGE";
    const validation = validateMediaFile(mediaType === "VIDEO" ? "PROMO_VIDEO" : "PROMO_IMAGE", file);
    if (!validation.ok) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new ValidationError(validation.reason);
    }

    const { rows: nextOrderRows } = await pool.query(
      "select coalesce(max(sort_order), -1) + 1 as next from promotions where venue_id = $1",
      [req.venue!.id]
    );
    const { rows } = await pool.query(
      `insert into promotions (venue_id, title, media_path, media_type, display_seconds, sort_order, is_active)
       values ($1, $2, $3, $4, $5, $6, true) returning *`,
      [req.venue!.id, parsed.data.title, file.filename, mediaType, parsed.data.displaySeconds ?? 10, nextOrderRows[0].next]
    );
    res.status(201).json(toPromotionAdminDTO(rows[0]));
  })
);

const updatePromotionSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  displaySeconds: z.number().int().min(3).max(120).optional(),
  isActive: z.boolean().optional(),
});

adminRoutes.patch(
  "/promotions/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updatePromotionSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid promotion update");

    const { fields, values, nextIndex } = buildSetClause(parsed.data, {
      title: "title",
      displaySeconds: "display_seconds",
      isActive: "is_active",
    });
    if (fields.length === 0) throw new ValidationError("No fields to update");
    values.push(req.params.id, req.venue!.id);

    const { rows } = await pool.query(
      `update promotions set ${fields.join(", ")} where id = $${nextIndex} and venue_id = $${nextIndex + 1} returning *`,
      values
    );
    if (!rows[0]) throw new NotFoundError("Promotion");
    res.json(toPromotionAdminDTO(rows[0]));
  })
);

adminRoutes.post(
  "/promotions/:id/reorder",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const direction = req.body?.direction;
    if (direction !== "UP" && direction !== "DOWN") throw new ValidationError("direction must be UP or DOWN");

    const { rows } = await pool.query<{ id: string; sort_order: number }>(
      "select id, sort_order from promotions where venue_id = $1 order by sort_order asc",
      [req.venue!.id]
    );
    const index = rows.findIndex((r) => r.id === req.params.id);
    if (index === -1) throw new NotFoundError("Promotion");

    // Swap sort_order with the neighbour; already at the top/bottom is a no-op.
    const swapIndex = direction === "UP" ? index - 1 : index + 1;
    if (swapIndex >= 0 && swapIndex < rows.length) {
      const a = rows[index];
      const b = rows[swapIndex];
      await withTransaction(async (client) => {
        await client.query("update promotions set sort_order = $1 where id = $2", [b.sort_order, a.id]);
        await client.query("update promotions set sort_order = $1 where id = $2", [a.sort_order, b.id]);
      });
    }

    const { rows: updated } = await pool.query("select * from promotions where venue_id = $1 order by sort_order asc", [
      req.venue!.id,
    ]);
    res.json({ promotions: updated.map(toPromotionAdminDTO) });
  })
);

adminRoutes.delete(
  "/promotions/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query("select * from promotions where id = $1 and venue_id = $2", [
      req.params.id,
      req.venue!.id,
    ]);
    const promo = rows[0];
    if (!promo) throw new NotFoundError("Promotion");
    await pool.query("delete from promotions where id = $1", [promo.id]);
    try {
      await fs.promises.unlink(resolveWithin(env.mediaRoot, "promotions", promo.media_path));
    } catch (err) {
      logger.warn("failed to delete promotion media from disk", { error: String(err), mediaPath: promo.media_path });
    }
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Request / play history (paginated)
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/history",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const take = Math.min(Number(req.query.take) || 50, 200);
    const before = typeof req.query.before === "string" ? req.query.before : null;

    const { rows } = await pool.query(
      `select ph.*, s.title as song_title, s.artist as song_artist, t.label as table_label,
              sv.label as version_label, u.display_name as operator_display_name
       from play_history ph
       join songs s on s.id = ph.song_id
       left join tables t on t.id = ph.table_id
       left join song_versions sv on sv.id = ph.song_version_id
       left join users u on u.id = ph.operator_user_id
       where ph.venue_id = $1 ${before ? "and ph.completed_at < (select completed_at from play_history where id = $3)" : ""}
       order by ph.completed_at desc
       limit $2`,
      before ? [req.venue!.id, take, before] : [req.venue!.id, take]
    );

    const body: PlayHistoryPageDTO = {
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
        interruptionCount: r.interruption_count,
      })),
      nextCursor: rows.length === take ? rows[rows.length - 1].id : null,
    };
    res.json(body);
  })
);

// ---------------------------------------------------------------------------
// Paired TV displays
// ---------------------------------------------------------------------------

interface DisplayRow {
  id: string;
  name: string;
  pairing_token: string;
  last_seen_at: Date | null;
  created_at: Date;
}

/** Wire shape is AdminDisplayDTO - res.json() serializes the Date fields to ISO strings. */
function toDisplayDTO(d: DisplayRow) {
  return {
    id: d.id,
    name: d.name,
    pairingToken: d.pairing_token,
    lastSeenAt: d.last_seen_at,
    createdAt: d.created_at,
  };
}

/** Constant-time string compare (hashing first so differing lengths don't throw or leak). */
function timingSafeEqualStr(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a).digest();
  const digestB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function requireDesktopShellSecret(req: Request, res: Response, next: NextFunction) {
  // Unset secret = no desktop shell in front of this server: the endpoint doesn't exist.
  if (!env.desktopShellSecret) return res.status(404).json({ error: "Not found" });
  const provided = req.header("x-shell-secret");
  if (!provided || !timingSafeEqualStr(provided, env.desktopShellSecret)) {
    return res.status(401).json({ error: "Invalid shell secret" });
  }
  next();
}

// Desktop shell only (see env.desktopShellSecret): find-or-create the display
// row for its own built-in second-screen window, without an admin login.
adminRoutes.post(
  "/displays/self",
  requireDesktopShellSecret,
  asyncRoute(async (req, res) => {
    const existing = await pool.query<DisplayRow>(
      "select id, name, pairing_token, last_seen_at, created_at from displays where venue_id = $1 and managed_by = 'desktop-shell' limit 1",
      [req.venue!.id]
    );
    if (existing.rows[0]) {
      res.json(toDisplayDTO(existing.rows[0]));
      return;
    }
    const { rows } = await pool.query<DisplayRow>(
      "insert into displays (venue_id, name, managed_by) values ($1, $2, 'desktop-shell') returning id, name, pairing_token, last_seen_at, created_at",
      [req.venue!.id, "This PC (built-in display)"]
    );
    res.status(201).json(toDisplayDTO(rows[0]));
  })
);

adminRoutes.get(
  "/displays",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query<DisplayRow>(
      "select id, name, pairing_token, last_seen_at, created_at from displays where venue_id = $1 order by created_at asc",
      [req.venue!.id]
    );
    res.json({ displays: rows.map(toDisplayDTO) });
  })
);

adminRoutes.post(
  "/displays",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const name =
      typeof req.body?.name === "string" && req.body.name.trim() ? (req.body.name as string).trim().slice(0, 80) : "Main TV";
    const { rows } = await pool.query<DisplayRow>(
      "insert into displays (venue_id, name) values ($1, $2) returning id, name, pairing_token, last_seen_at, created_at",
      [req.venue!.id, name]
    );
    res.status(201).json(toDisplayDTO(rows[0]));
  })
);

adminRoutes.post(
  "/displays/:id/regenerate-token",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query<DisplayRow>(
      `update displays set pairing_token = gen_random_uuid() where id = $1 and venue_id = $2
       returning id, name, pairing_token, last_seen_at, created_at`,
      [req.params.id, req.venue!.id]
    );
    if (!rows[0]) throw new NotFoundError("Display");
    // Kick any TV still connected with the old token - it must re-pair.
    disconnectDisplayRoom(req.venue!.id);
    res.json(toDisplayDTO(rows[0]));
  })
);

adminRoutes.delete(
  "/displays/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const result = await pool.query("delete from displays where id = $1 and venue_id = $2 returning id", [
      req.params.id,
      req.venue!.id,
    ]);
    if (!result.rows[0]) throw new NotFoundError("Display");
    disconnectDisplayRoom(req.venue!.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Users (venue admins can manage operator/staff accounts for their venue)
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/users",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `select u.id, u.email, u.display_name, u.is_active, r.key as role
       from users u join roles r on r.id = u.role_id
       where u.venue_id = $1 order by u.display_name asc`,
      [req.venue!.id]
    );
    const users: AdminUserDTO[] = rows.map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.display_name,
      role: u.role,
      isActive: u.is_active,
    }));
    res.json({ users });
  })
);

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(1).max(120),
  role: z.enum(["VENUE_ADMIN", "OPERATOR", "STAFF"]),
});

adminRoutes.post(
  "/users",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid user");
    const d = parsed.data;

    const roleResult = await pool.query("select id from roles where key = $1", [d.role]);
    if (!roleResult.rows[0]) throw new ValidationError("Unknown role");
    const passwordHash = await authService.hashPassword(d.password);

    const { rows } = await pool.query(
      `insert into users (email, password_hash, display_name, role_id, tenant_id, venue_id)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [d.email.toLowerCase(), passwordHash, d.displayName, roleResult.rows[0].id, req.venue!.tenantId, req.venue!.id]
    );
    res.status(201).json({ id: rows[0].id, email: d.email.toLowerCase(), displayName: d.displayName, role: d.role });
  })
);

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

adminRoutes.get(
  "/diagnostics",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const dbCheck = await (async (): Promise<DiagnosticsCheckDTO> => {
      const t0 = Date.now();
      try {
        await pool.query("SELECT 1");
        return { ok: true, latencyMs: Date.now() - t0 };
      } catch (err) {
        return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
      }
    })();

    const mediaCheck = ((): DiagnosticsCheckDTO => {
      const t0 = Date.now();
      try {
        fs.accessSync(env.mediaRoot, fs.constants.R_OK | fs.constants.W_OK);
        return { ok: true, latencyMs: Date.now() - t0 };
      } catch (err) {
        return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
      }
    })();

    const displayCount = await pool
      .query<{ c: number | null }>("select count(*)::int as c from displays where venue_id = $1", [req.venue!.id])
      .catch(() => ({ rows: [{ c: null }] }));

    const body: DiagnosticsDTO = {
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memory: { rssBytes: process.memoryUsage().rss },
      checks: { database: dbCheck, mediaRoot: mediaCheck },
      pairedDisplays: displayCount.rows[0]?.c ?? null,
      mediaRoot: env.mediaRoot,
      logsRoot: env.logsRoot,
      // Phase 4: read-only, informational only - a synchronous read of
      // whatever fleetCheckinService last learned (or never has). Never
      // affects anything else on this page or anywhere else in the app -
      // see fleetCheckinService.ts's non-blocking/opt-in guarantee.
      fleet: fleetCheckinService.getStatus(),
    };
    res.json(body);
  })
);

adminRoutes.get(
  "/diagnostics/logs",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const lines = Math.min(1000, Math.max(1, Number(req.query.lines) || 200));
    const result = tailLogs(lines);
    res.json(result ?? { file: null, lines: [] });
  })
);
