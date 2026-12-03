import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 50) {
    try {
      await pool.query(
        `INSERT INTO audit_log (actor_id, action, entity, details)
         VALUES ($1, 'puzzle.users.search', 'user', $2::jsonb)`,
        [staff.userId, JSON.stringify({ queryLength: query.length, results: 0 })],
      );
      return Response.json({ users: [] });
    } catch (error) {
      console.error("Admin puzzle user-search audit failed:", error);
      return Response.json({ error: "Не удалось записать действие в журнал." }, { status: 500 });
    }
  }
  try {
    const result = await pool.query(
      `SELECT id, username FROM users
       WHERE is_blocked = FALSE AND username ILIKE $1 ESCAPE '\\'
       ORDER BY username LIMIT 20`,
      [`%${query.replace(/[%_\\]/g, "\\$&")}%`],
    );
    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity, details)
       VALUES ($1, 'puzzle.users.search', 'user', $2::jsonb)`,
      [staff.userId, JSON.stringify({ queryLength: query.length, results: result.rowCount ?? 0 })],
    );
    return Response.json({ users: result.rows });
  } catch (error) {
    console.error("Admin puzzle user search failed:", error);
    return Response.json({ error: "Не удалось найти пользователей." }, { status: 500 });
  }
}
