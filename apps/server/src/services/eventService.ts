import type { VenueEventDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";

type VenueEventRow = {
  id: string;
  venue_id: string;
  title: string;
  description: string | null;
  starts_at: Date;
  ends_at: Date | null;
  image_path: string | null;
  is_public: boolean;
  created_at: Date;
};

export interface CreateVenueEventInput {
  title: string;
  description?: string | null;
  startsAt: string;
  endsAt?: string | null;
  isPublic?: boolean;
  imagePath?: string | null;
}

export type UpdateVenueEventInput = Partial<CreateVenueEventInput>;

function toDTO(row: VenueEventRow): VenueEventDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    imageUrl: row.image_path ? `/media/${row.image_path}` : null,
    isPublic: row.is_public,
  };
}

export const eventService = {
  /** Upcoming events only (endsAt/startsAt in the future) - what both the customer dashboard and the public venue page show; `publicOnly` filters to is_public for the latter. */
  async listUpcoming(venueId: string, publicOnly: boolean, limit = 10): Promise<VenueEventDTO[]> {
    const { rows } = await pool.query<VenueEventRow>(
      `select * from venue_events
       where venue_id = $1 and coalesce(ends_at, starts_at) >= now() ${publicOnly ? "and is_public = true" : ""}
       order by starts_at asc limit $2`,
      [venueId, limit]
    );
    return rows.map(toDTO);
  },

  async listAllForAdmin(venueId: string): Promise<VenueEventDTO[]> {
    const { rows } = await pool.query<VenueEventRow>(
      "select * from venue_events where venue_id = $1 order by starts_at desc",
      [venueId]
    );
    return rows.map(toDTO);
  },

  async create(venueId: string, input: CreateVenueEventInput): Promise<VenueEventDTO> {
    if (!input.title.trim()) throw new ValidationError("An event title is required");
    const { rows } = await pool.query<VenueEventRow>(
      `insert into venue_events (venue_id, title, description, starts_at, ends_at, is_public, image_path)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [
        venueId,
        input.title.trim(),
        input.description ?? null,
        input.startsAt,
        input.endsAt ?? null,
        input.isPublic ?? true,
        input.imagePath ?? null,
      ]
    );
    return toDTO(rows[0]);
  },

  async update(venueId: string, eventId: string, patch: UpdateVenueEventInput): Promise<VenueEventDTO> {
    const existing = await pool.query("select id from venue_events where id = $1 and venue_id = $2", [eventId, venueId]);
    if (!existing.rows[0]) throw new NotFoundError("Event");

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    const map: Record<string, unknown> = {
      title: patch.title?.trim(),
      description: patch.description,
      starts_at: patch.startsAt,
      ends_at: patch.endsAt,
      is_public: patch.isPublic,
      image_path: patch.imagePath,
    };
    for (const [col, val] of Object.entries(map)) {
      if (val !== undefined) {
        fields.push(`${col} = $${i++}`);
        values.push(val);
      }
    }
    if (fields.length > 0) {
      values.push(eventId);
      await pool.query(`update venue_events set ${fields.join(", ")} where id = $${i}`, values);
    }
    const { rows } = await pool.query<VenueEventRow>("select * from venue_events where id = $1", [eventId]);
    return toDTO(rows[0]);
  },

  async delete(venueId: string, eventId: string): Promise<void> {
    await pool.query("delete from venue_events where id = $1 and venue_id = $2", [eventId, venueId]);
  },
};
