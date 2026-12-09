var require_requestStationService = __commonJS({
  "../server/dist/services/requestStationService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.requestStationService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function toDTO(row) {
      return { id: row.id, name: row.name, tableId: row.table_id, tableLabel: row.table_label, tableCode: row.table_code };
    }
    var STATION_SELECT = `
  select rs.id, rs.name, rs.table_id, t.label as table_label, t.code as table_code
  from request_stations rs
  left join tables t on t.id = rs.table_id
`;
    exports2.requestStationService = {
      async list(venueId) {
        const { rows } = await pool_12.pool.query(`${STATION_SELECT} where rs.venue_id = $1 order by rs.name asc`, [venueId]);
        return rows.map(toDTO);
      },
      async create(venueId, input) {
        const name = input.name.trim();
        if (!name)
          throw new errors_1.ConflictError("A station name is required");
        const existing = await pool_12.pool.query("select 1 from request_stations where venue_id = $1 and lower(name) = lower($2)", [venueId, name]);
        if (existing.rows.length > 0)
          throw new errors_1.ConflictError("A station with this name already exists");
        const { rows } = await pool_12.pool.query("insert into request_stations (venue_id, name, table_id) values ($1, $2, $3) returning id", [
          venueId,
          name,
          input.tableId ?? null
        ]);
        const { rows: created } = await pool_12.pool.query(`${STATION_SELECT} where rs.id = $1`, [rows[0].id]);
        return toDTO(created[0]);
      },
      async delete(venueId, stationId) {
        const result = await pool_12.pool.query("delete from request_stations where id = $1 and venue_id = $2 returning id", [stationId, venueId]);
        if (!result.rows[0])
          throw new errors_1.NotFoundError("Request station");
      }
    };
  }
});

