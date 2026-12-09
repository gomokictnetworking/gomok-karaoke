import bcrypt from "bcryptjs";
import { LoginResponseDTO, UserRole } from "@gomok/shared";
import { pool } from "../db/pool";
import { UserRow } from "../db/rows";
import { AuthError } from "../errors";
import { signAuthToken } from "../auth/jwt";

interface LoginUserRow extends UserRow {
  role_key: UserRole;
  venue_name: string | null;
}

export const authService = {
  async login(email: string, password: string): Promise<LoginResponseDTO> {
    const { rows } = await pool.query<LoginUserRow>(
      `select u.*, r.key as role_key, v.name as venue_name
       from users u
       join roles r on r.id = u.role_id
       left join venues v on v.id = u.venue_id
       where u.email = $1`,
      [email.toLowerCase().trim()]
    );
    const user = rows[0];
    if (!user || !user.is_active) throw new AuthError();

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) throw new AuthError();

    await pool.query("update users set last_login_at = now() where id = $1", [user.id]);

    const token = signAuthToken({
      userId: user.id,
      tenantId: user.tenant_id,
      venueId: user.venue_id,
      roleKey: user.role_key,
      email: user.email,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
        role: user.role_key,
        venueId: user.venue_id,
        venueName: user.venue_name ?? null,
      },
    };
  },

  async hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, 10);
  },
};
