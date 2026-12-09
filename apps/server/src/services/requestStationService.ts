import type { RequestStationDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { ConflictError, NotFoundError } from "../errors";

type RequestStationRow = {
  id: string;
  name: string;
  table_id: string | null;
  table_label: string | null;
  table_code: string | null;
};

export interface CreateRequestStationInput {
  name: string;
  tableId?: string | null;
}

function toDTO(row: RequestStationRow): RequestStationDTO {
  return { id: row.id, name: row.name, tableId: row.table_id, tableLabel: row.table_label, tableCode: row.table_code };
}

const STATION_SELECT = `
  select rs.id, rs.name, rs.table_id, t.label as table_label, t.code as table_code
  from request_stations rs
  left join tables t on t.id = rs.table_id
`;

export const requestStationService = {
  async list(venueId: string): Promise<RequestStationDTO[]> {
    const { rows } = await pool.query<RequestStationRow>(
      `${STATION_SELECT} where rs.venue_id = $1 order by rs.name asc`,
      [venueId]
    );
    return rows.map(toDTO);
  },

  async create(venueId: string, input: CreateRequestStationInput): Promise<RequestStationDTO> {
    const name = input.name.trim();
    if (!name) throw new ConflictError("A station name is required");
    const existing = await pool.query("select 1 from request_stations where venue_id = $1 and lower(name) = lower($2)", [
      venueId,
      name,
    ]);
    if (existing.rows.length > 0) throw new ConflictError("A station with this name already exists");
    const { rows } = await pool.query<{ id: string }>(
      "insert into request_stations (venue_id, name, table_id) values ($1, $2, $3) returning id",
      [venueId, name, input.tableId ?? null]
    );
    const { rows: created } = await pool.query<RequestStationRow>(`${STATION_SELECT} where rs.id = $1`, [rows[0].id]);
    return toDTO(created[0]);
  },

  async delete(venueId: string, stationId: string): Promise<void> {
    const result = await pool.query("delete from request_stations where id = $1 and venue_id = $2 returning id", [
      stationId,
      venueId,
    ]);
    if (!result.rows[0]) throw new NotFoundError("Request station");
  },
};
