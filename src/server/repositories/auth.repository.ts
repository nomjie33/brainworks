import type { Adapter, AdapterUser } from "next-auth/adapters";
import { createHash } from "node:crypto";
import { getPool } from "./pool";
export type Role = "ADMIN" | "TUTOR";
export type Staff = AdapterUser & { role: Role };
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const fields = 'id,name,email,role,email_verified AS "emailVerified"';
export async function activeStaff(id: string): Promise<Staff | null> {
  return (
    (
      await getPool().query<Staff>(
        "SELECT " + fields + " FROM bw027_login.staff WHERE active AND id=$1",
        [id],
      )
    ).rows[0] ?? null
  );
}
export async function staffByEmail(email: string): Promise<Staff | null> {
  return (
    (
      await getPool().query<Staff>(
        "SELECT " + fields + " FROM bw027_login.staff WHERE active AND lower(email)=lower($1)",
        [email],
      )
    ).rows[0] ?? null
  );
}
export async function ownsEnrollment(id: string, tutor: string) {
  return (
    (
      await getPool().query("SELECT 1 FROM bw027_login.enrollments WHERE id=$1 AND tutor_id=$2", [
        id,
        tutor,
      ])
    ).rowCount === 1
  );
}
export async function allowLogin(ip: string, email: string) {
  const db = getPool();
  await db.query("DELETE FROM bw027_login.login_limits WHERE expires<=now()");
  await db.query("DELETE FROM bw027_login.login_tokens WHERE expires<=now()");
  const result = await db.query<{ bucket: string; hits: number }>(
    `INSERT INTO bw027_login.login_limits(bucket,hits,expires) VALUES ($1,1,now()+interval '15 minutes'),($2,1,now()+interval '15 minutes')
 ON CONFLICT(bucket) DO UPDATE SET hits=login_limits.hits+1 RETURNING bucket,hits`,
    ["ip:" + digest(ip), "email:" + digest(email.toLowerCase())],
  );
  return result.rows.every((r) => r.hits <= (r.bucket.startsWith("ip:") ? 20 : 5));
}
export const staffAdapter = {
  getUser: activeStaff,
  getUserByEmail: staffByEmail,
  async createUser() {
    throw Error("Registration is disabled");
  },
  async updateUser({ id, emailVerified }) {
    const user = (
      await getPool().query<Staff>(
        "UPDATE bw027_login.staff SET email_verified=$2 WHERE active AND id=$1 RETURNING " + fields,
        [id, emailVerified],
      )
    ).rows[0];
    if (!user) throw Error("Access denied");
    return user;
  },
  async createVerificationToken({ identifier, token, expires }) {
    await getPool().query(
      "INSERT INTO bw027_login.login_tokens(identifier,token,expires,staff_id) SELECT $1,$2,$3,id FROM bw027_login.staff WHERE active AND lower(email)=lower($1)",
      [identifier, token, expires],
    );
    return { identifier, token, expires };
  },
  async useVerificationToken({ identifier, token }) {
    return (
      (
        await getPool().query<{ identifier: string; token: string; expires: Date }>(
          `DELETE FROM bw027_login.login_tokens t USING bw027_login.staff s WHERE t.token=$1 AND t.identifier=$2 AND t.expires>now() AND s.id=t.staff_id AND s.active AND lower(s.email)=lower(t.identifier) RETURNING t.identifier,t.token,t.expires`,
          [token, identifier],
        )
      ).rows[0] ?? null
    );
  },
  async createSession(session) {
    const result = await getPool().query(
      "INSERT INTO bw027_login.staff_sessions(digest,staff_id,expires) SELECT $1,id,$3 FROM bw027_login.staff WHERE id=$2 AND active",
      [digest(session.sessionToken), session.userId, session.expires],
    );
    if (!result.rowCount) throw Error("Access denied");
    return session;
  },
  async getSessionAndUser(sessionToken) {
    const row = (
      await getPool().query<Staff & { expires: Date }>(
        "SELECT " +
          fields +
          ",expires FROM bw027_login.staff JOIN bw027_login.staff_sessions ON id=staff_id WHERE digest=$1 AND active AND expires>now()",
        [digest(sessionToken)],
      )
    ).rows[0];
    if (!row) return null;
    const { expires, ...user } = row;
    return { user, session: { sessionToken, userId: user.id, expires } };
  },
  async updateSession() {
    return null;
  }, // absolute expiry
  async deleteSession(token) {
    await getPool().query("DELETE FROM bw027_login.staff_sessions WHERE digest=$1", [
      digest(token),
    ]);
  },
} satisfies Adapter;
