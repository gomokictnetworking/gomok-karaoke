import type { AuditLogEntryDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { logger } from "../utils/logger";

type AuditLogRow = {
  id: string;
  venue_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  user_display_name: string | null;
};

export interface AuditEntity {
  type: string;
  id: string;
}

export const auditLogService = {
  async record(
    venueId: string | null,
    userId: string | null,
    action: string,
    entity?: AuditEntity,
    metadata: object = {}
  ): Promise<void> {
    try {
      await pool.query(
        "insert into admin_audit_log (venue_id, user_id, action, entity_type, entity_id, metadata) values ($1, $2, $3, $4, $5, $6)",
        [venueId, userId, action, entity?.type ?? null, entity?.id ?? null, JSON.stringify(metadata)]
      );
    } catch (err) {
      // An audit-log write failure must never fail the admin action itself.
      logger.warn("failed to write admin audit log entry", { error: String(err), action });
    }
  },

  async listForVenue(venueId: string, limit = 200): Promise<AuditLogEntryDTO[]> {
    const { rows } = await pool.query<AuditLogRow>(
      `select a.*, u.display_name as user_display_name from admin_audit_log a
       left join users u on u.id = a.user_id
       where a.venue_id = $1 order by a.created_at desc limit $2`,
      [venueId, limit]
    );
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      metadata: r.metadata,
      userDisplayName: r.user_display_name,
      createdAt: r.created_at.toISOString(),
    }));
  },
};
