var require_tableService = __commonJS({
  "../server/dist/services/tableService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.tableService = void 0;
    var qrcode_1 = __importDefault2(require_lib6());
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function toTableDTO(t) {
      return { id: t.id, label: t.label, code: t.code, isActive: t.is_active };
    }
    exports2.tableService = {
      async list(venueId) {
        const { rows } = await pool_12.pool.query("select * from tables where venue_id = $1 order by label asc", [venueId]);
        return rows.map(toTableDTO);
      },
      async create(venueId, label, code) {
        if (!label.trim() || !code.trim())
          throw new errors_1.ValidationError("Table label and code are required");
        const { rows } = await pool_12.pool.query("insert into tables (venue_id, label, code) values ($1, $2, $3) returning *", [venueId, label.trim(), code.trim()]);
        return toTableDTO(rows[0]);
      },
      async setActive(venueId, tableId, isActive) {
        const { rows } = await pool_12.pool.query("update tables set is_active = $1 where id = $2 and venue_id = $3 returning *", [isActive, tableId, venueId]);
        if (!rows[0])
          throw new errors_1.NotFoundError("Table");
        return toTableDTO(rows[0]);
      },
      /** PNG data URL of a QR code pointing at /request?table=<code> on the given base URL. */
      async qrCodeDataUrl(venueId, tableId, requestBaseUrl) {
        const { rows } = await pool_12.pool.query("select * from tables where id = $1 and venue_id = $2", [tableId, venueId]);
        const table = rows[0];
        if (!table)
          throw new errors_1.NotFoundError("Table");
        const url = `${requestBaseUrl.replace(/\/$/, "")}/request?table=${encodeURIComponent(table.code)}`;
        return qrcode_1.default.toDataURL(url, { margin: 2, width: 480, color: { dark: "#0B0B12", light: "#FFFFFF" } });
      }
    };
  }
});

