var require_authService = __commonJS({
  "../server/dist/services/authService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.authService = void 0;
    var bcryptjs_1 = __importDefault2(require_bcryptjs());
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var jwt_1 = require_jwt();
    exports2.authService = {
      async login(email, password) {
        const { rows } = await pool_12.pool.query(`select u.*, r.key as role_key, v.name as venue_name
       from users u
       join roles r on r.id = u.role_id
       left join venues v on v.id = u.venue_id
       where u.email = $1`, [email.toLowerCase().trim()]);
        const user = rows[0];
        if (!user || !user.is_active)
          throw new errors_1.AuthError();
        const valid = await bcryptjs_1.default.compare(password, user.password_hash);
        if (!valid)
          throw new errors_1.AuthError();
        await pool_12.pool.query("update users set last_login_at = now() where id = $1", [user.id]);
        const token = (0, jwt_1.signAuthToken)({
          userId: user.id,
          tenantId: user.tenant_id,
          venueId: user.venue_id,
          roleKey: user.role_key,
          email: user.email
        });
        return {
          token,
          user: {
            id: user.id,
            email: user.email,
            displayName: user.display_name,
            role: user.role_key,
            venueId: user.venue_id,
            venueName: user.venue_name ?? null
          }
        };
      },
      async hashPassword(plain) {
        return bcryptjs_1.default.hash(plain, 10);
      }
    };
  }
});

