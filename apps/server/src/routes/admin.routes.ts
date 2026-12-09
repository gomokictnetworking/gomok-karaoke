import { Router } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { z } from "zod";
import { pool } from "../db/pool";
import { env } from "../env";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth } from "../auth/middleware";
import { NotFoundError, ValidationError } from "../errors";
import { songService } from "../services/songService";
import { authService } from "../services/authService";

export const adminRoutes = Router();

const ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
const ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"];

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
});

adminRoutes.post(
  "/songs",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createSongSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid song");
    const d = parsed.data;
    const { rows } = await pool.query(
      `insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source)
       values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY') returning id`,
      [req.venue!.tenantId, d.title, d.artist, d.genre ?? null, d.language ?? null, d.durationSeconds ?? null]
    );
    const song = await songService.getById(rows[0].id);
    res.status(201).json(song);
  })
);

const updateSongSchema = createSongSchema.partial().extend({ isArchived: z.boolean().optional() });

adminRoutes.patch(
  "/songs/:id",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = updateSongSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid song update");
    const d = parsed.data;

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    const columnFor: Record<string, string> = {
      title: "title",
      artist: "artist",
      genre: "genre",
      language: "language",
      durationSeconds: "duration_seconds",
      isArchived: "is_archived",
    };
    for (const [key, column] of Object.entries(columnFor)) {
      const value = (d as Record<string, unknown>)[key];
      if (value !== undefined) {
        fields.push(`${column} = $${i++}`);
        values.push(value);
      }
    }
    if (fields.length === 0) throw new ValidationError("No fields to update");

    values.push(req.params.id);
    const result = await pool.query(`update songs set ${fields.join(", ")} where id = $${i} returning id`, values);
    if (!result.rows[0]) throw new NotFoundError("Song");

    res.json(await songService.getById(req.params.id));
  })
);

adminRoutes.delete(
  "/songs/:id",
  requireAuth(...ADMIN_ROLES),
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

// Media upload: video / instrumental audio / lyrics files land under media/songs/<songId>/
const songMediaDir = (songId: string) => path.join(env.mediaRoot, "songs", songId);
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = songMediaDir(req.params.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2GB ceiling for a karaoke video file
});

const mediaKindSchema = z.enum(["VIDEO", "AUDIO_INSTRUMENTAL", "AUDIO_ORIGINAL", "LYRICS_LRC", "LYRICS_TXT"]);

adminRoutes.post(
  "/songs/:id/media",
  requireAuth(...ADMIN_ROLES),
  upload.single("file"),
  asyncRoute(async (req, res) => {
    const songResult = await pool.query("select id from songs where id = $1", [req.params.id]);
    if (!songResult.rows[0]) throw new NotFoundError("Song");
    if (!req.file) throw new ValidationError("No file uploaded");
    const kindParsed = mediaKindSchema.safeParse(req.body?.kind);
    if (!kindParsed.success) {
      throw new ValidationError("kind must be one of VIDEO, AUDIO_INSTRUMENTAL, AUDIO_ORIGINAL, LYRICS_LRC, LYRICS_TXT");
    }

    const { rows } = await pool.query(
      `insert into media_files (song_id, kind, file_path, file_size_bytes, mime_type)
       values ($1, $2, $3, $4, $5) returning *`,
      [req.params.id, kindParsed.data, `songs/${req.params.id}/${req.file.filename}`, req.file.size, req.file.mimetype]
    );
    res.status(201).json(rows[0]);
  })
);

adminRoutes.delete(
  "/songs/:songId/media/:mediaId",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query("select * from media_files where id = $1 and song_id = $2", [req.params.mediaId, req.params.songId]);
    const media = rows[0];
    if (!media) throw new NotFoundError("Media file");
    await pool.query("delete from media_files where id = $1", [media.id]);
    fs.promises.unlink(path.join(env.mediaRoot, media.file_path)).catch(() => undefined);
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
    const d = parsed.data;

    const columnFor: Record<string, string> = {
      name: "name",
      tagline: "tagline",
      logoUrl: "logo_url",
      primaryColor: "primary_color",
      accentColor: "accent_color",
    };
    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    for (const [key, column] of Object.entries(columnFor)) {
      const value = (d as Record<string, unknown>)[key];
      if (value !== undefined) {
        fields.push(`${column} = $${i++}`);
        values.push(value);
      }
    }
    if (fields.length === 0) throw new ValidationError("No fields to update");
    values.push(req.venue!.id);

    const { rows } = await pool.query(`update venues set ${fields.join(", ")} where id = $${i} returning *`, values);
    res.json(rows[0]);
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
      `select ph.*, s.title as song_title, s.artist as song_artist, t.label as table_label
       from play_history ph
       join songs s on s.id = ph.song_id
       left join tables t on t.id = ph.table_id
       where ph.venue_id = $1 ${before ? "and ph.completed_at < (select completed_at from play_history where id = $3)" : ""}
       order by ph.completed_at desc
       limit $2`,
      before ? [req.venue!.id, take, before] : [req.venue!.id, take]
    );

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
      })),
      nextCursor: rows.length === take ? rows[rows.length - 1].id : null,
    });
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
    res.json({ users: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, role: u.role, isActive: u.is_active })) });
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
