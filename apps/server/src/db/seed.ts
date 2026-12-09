/**
 * Seeds one demo tenant/venue (Shaunz Karaoke Bar, the first real GOMOK
 * Karaoke deployment) with roles, starter accounts, a handful of tables,
 * and the synthetic demo song library from scripts/generate-demo-media.sh.
 *
 * Safe to re-run: everything is upserted by a stable natural key.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool } from "./pool";

const ROLES = [
  { key: "SUPER_ADMIN", name: "Super Admin", permissions: { "*": true } },
  {
    key: "VENUE_ADMIN",
    name: "Venue Admin",
    permissions: {
      "songs:manage": true,
      "tables:manage": true,
      "venue:manage": true,
      "users:manage": true,
      "queue:manage": true,
      "history:view": true,
    },
  },
  { key: "OPERATOR", name: "Karaoke Operator", permissions: { "queue:manage": true, "songs:view": true, "history:view": true } },
  { key: "STAFF", name: "Staff", permissions: { "queue:view": true } },
] as const;

const DEMO_SONGS = [
  { slug: "sunset-groove", title: "Sunset Groove", artist: "Demo Artist", genre: "Afrobeats", language: "English" },
  { slug: "lagos-nights", title: "Lagos Nights", artist: "Demo Artist", genre: "Afrobeats", language: "English" },
  { slug: "golden-hour", title: "Golden Hour", artist: "Demo Artist", genre: "Pop", language: "English" },
  { slug: "ocean-drive", title: "Ocean Drive", artist: "Demo Artist", genre: "R&B", language: "English" },
  { slug: "midnight-fuji", title: "Midnight Fuji", artist: "Demo Artist", genre: "Highlife", language: "English" },
  { slug: "neon-skyline", title: "Neon Skyline", artist: "Demo Artist", genre: "Pop", language: "English" },
] as const;

const DEMO_TABLES = [
  { label: "Table 1", code: "1" },
  { label: "Table 2", code: "2" },
  { label: "Table 3", code: "3" },
  { label: "Table 4", code: "4" },
  { label: "Table 5", code: "5" },
  { label: "VIP Booth A", code: "vip-a" },
  { label: "VIP Booth B", code: "vip-b" },
  { label: "Bar", code: "bar" },
];

async function main() {
  console.log("Seeding roles...");
  const roleIdByKey = new Map<string, string>();
  for (const r of ROLES) {
    const { rows } = await pool.query(
      `insert into roles (key, name, permissions) values ($1, $2, $3)
       on conflict (key) do update set name = excluded.name, permissions = excluded.permissions
       returning id`,
      [r.key, r.name, JSON.stringify(r.permissions)]
    );
    roleIdByKey.set(r.key, rows[0].id);
  }

  console.log("Seeding tenant + venue (Shaunz Karaoke Bar)...");
  const tenantResult = await pool.query(
    `insert into tenants (name, slug) values ($1, $2)
     on conflict (slug) do update set name = excluded.name returning id`,
    ["Shaunz Karaoke Bar", "shaunz"]
  );
  const tenantId = tenantResult.rows[0].id;

  const venueResult = await pool.query(
    `insert into venues (tenant_id, name, slug, timezone, primary_color, accent_color, tagline)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (slug) do update set name = excluded.name returning id`,
    [tenantId, "Shaunz Karaoke Bar - Lagos", "shaunz-lagos", "Africa/Lagos", "#0B0B12", "#E6B800", "Lagos' home for live karaoke nights"]
  );
  const venueId = venueResult.rows[0].id;

  console.log("Seeding tables...");
  for (const t of DEMO_TABLES) {
    await pool.query(
      `insert into tables (venue_id, label, code) values ($1, $2, $3)
       on conflict (venue_id, code) do update set label = excluded.label`,
      [venueId, t.label, t.code]
    );
  }

  console.log("Seeding starter accounts...");
  const accounts = [
    { email: "superadmin@gomokkaraoke.local", password: "ChangeMe123!", displayName: "GOMOK Super Admin", role: "SUPER_ADMIN", venueId: null as string | null, tenantId: null as string | null },
    { email: "admin@shaunzbar.local", password: "ChangeMe123!", displayName: "Shaunz Venue Admin", role: "VENUE_ADMIN", venueId, tenantId },
    { email: "operator@shaunzbar.local", password: "ChangeMe123!", displayName: "Shaunz Operator", role: "OPERATOR", venueId, tenantId },
  ];
  for (const acc of accounts) {
    const passwordHash = await bcrypt.hash(acc.password, 10);
    await pool.query(
      `insert into users (email, password_hash, display_name, role_id, tenant_id, venue_id)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (email) do nothing`,
      [acc.email, passwordHash, acc.displayName, roleIdByKey.get(acc.role), acc.tenantId, acc.venueId]
    );
  }

  console.log("Seeding demo song library (synthetic placeholder media)...");
  for (const s of DEMO_SONGS) {
    let songId: string;
    const existing = await pool.query("select id from songs where title = $1 and artist = $2 and tenant_id = $3", [s.title, s.artist, tenantId]);
    if (existing.rows[0]) {
      songId = existing.rows[0].id;
    } else {
      const created = await pool.query(
        `insert into songs (tenant_id, title, artist, genre, language, duration_seconds, source)
         values ($1, $2, $3, $4, $5, $6, 'LOCAL_LIBRARY') returning id`,
        [tenantId, s.title, s.artist, s.genre, s.language, 25]
      );
      songId = created.rows[0].id;
    }

    const filePath = `demo/${s.slug}/video.mp4`;
    const existingMedia = await pool.query("select id from media_files where song_id = $1 and file_path = $2", [songId, filePath]);
    if (!existingMedia.rows[0]) {
      await pool.query("insert into media_files (song_id, kind, file_path, mime_type) values ($1, 'VIDEO', $2, 'video/mp4')", [
        songId,
        filePath,
      ]);
    }
  }

  console.log("Done.\n");
  console.log("Starter logins (change these before going live - see docs/SETUP.md):");
  for (const acc of accounts) console.log(`  ${acc.role.padEnd(12)} ${acc.email} / ${acc.password}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
