import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET() {
  const admin = await requirePuzzleModerator();
  if (admin instanceof Response) return admin;

  try {
    const result = await pool.query(
      `SELECT id, username, elo, energy, role, is_blocked, is_premium
       FROM users ORDER BY id ASC`,
    );
    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity, details)
       VALUES ($1, 'user.list', 'user', $2::jsonb)`,
      [admin.userId, JSON.stringify({ results: result.rowCount ?? 0 })],
    );
    return Response.json({ users: result.rows });
  } catch (error) {
    console.error("Admin users error:", error);
    return Response.json({ error: "Не удалось загрузить список пользователей." }, { status: 500 });
  }
}
