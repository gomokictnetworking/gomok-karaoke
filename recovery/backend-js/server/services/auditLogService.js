var require_auditLogService = __commonJS({
  "../server/dist/services/auditLogService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.auditLogService = void 0;
    var pool_12 = require_pool();
    var logger_12 = require_logger();
    exports2.auditLogService = {
      async record(venueId, userId, action, entity, metadata = {}) {
        try {
          await pool_12.pool.query("insert into admin_audit_log (venue_id, user_id, action, entity_type, entity_id, metadata) values ($1, $2, $3, $4, $5, $6)", [venueId, userId, action, entity?.type ?? null, entity?.id ?? null, JSON.stringify(metadata)]);
        } catch (err) {
          logger_12.logger.warn("failed to write admin audit log entry", { error: String(err), action });
        }
      },
      async listForVenue(venueId, limit = 200) {
        const { rows } = await pool_12.pool.query(`select a.*, u.display_name as user_display_name from admin_audit_log a
       left join users u on u.id = a.user_id
       where a.venue_id = $1 order by a.created_at desc limit $2`, [venueId, limit]);
        return rows.map((r) => ({
          id: r.id,
          action: r.action,
          entityType: r.entity_type,
          entityId: r.entity_id,
          metadata: r.metadata,
          userDisplayName: r.user_display_name,
          createdAt: r.created_at.toISOString()
        }));
      }
    };
  }
});

