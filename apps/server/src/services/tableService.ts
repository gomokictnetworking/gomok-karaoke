import QRCode from "qrcode";
import { TableDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";

interface TableRow {
  id: string;
  label: string;
  code: string;
  is_active: boolean;
}

function toTableDTO(t: TableRow): TableDTO {
  return { id: t.id, label: t.label, code: t.code, isActive: t.is_active };
}

export const tableService = {
  async list(venueId: string): Promise<TableDTO[]> {
    const { rows } = await pool.query<TableRow>("select * from tables where venue_id = $1 order by label asc", [venueId]);
    return rows.map(toTableDTO);
  },

  async create(venueId: string, label: string, code: string): Promise<TableDTO> {
    if (!label.trim() || !code.trim()) throw new ValidationError("Table label and code are required");
    const { rows } = await pool.query<TableRow>(
      "insert into tables (venue_id, label, code) values ($1, $2, $3) returning *",
      [venueId, label.trim(), code.trim()]
    );
    return toTableDTO(rows[0]);
  },

  async setActive(venueId: string, tableId: string, isActive: boolean): Promise<TableDTO> {
    const { rows } = await pool.query<TableRow>(
      "update tables set is_active = $1 where id = $2 and venue_id = $3 returning *",
      [isActive, tableId, venueId]
    );
    if (!rows[0]) throw new NotFoundError("Table");
    return toTableDTO(rows[0]);
  },

  /** PNG data URL of a QR code pointing at /request?table=<code> on the given base URL. */
  async qrCodeDataUrl(venueId: string, tableId: string, requestBaseUrl: string): Promise<string> {
    const { rows } = await pool.query<TableRow>("select * from tables where id = $1 and venue_id = $2", [tableId, venueId]);
    const table = rows[0];
    if (!table) throw new NotFoundError("Table");
    const url = `${requestBaseUrl.replace(/\/$/, "")}/request?table=${encodeURIComponent(table.code)}`;
    return QRCode.toDataURL(url, { margin: 2, width: 480, color: { dark: "#0B0B12", light: "#FFFFFF" } });
  },
};
