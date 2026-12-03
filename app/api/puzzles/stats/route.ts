import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Войдите, чтобы посмотреть прогресс." }, { status: 401 });
  try {
    const [account, stats, assignments] = await Promise.all([
      pool.query("SELECT is_blocked FROM users WHERE id = $1", [session.userId]),
      pool.query(
        `SELECT rating, streak, attempts, solved FROM puzzle_stats WHERE user_id = $1`,
        [session.userId],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS pending FROM puzzle_assignments a
         JOIN puzzles p ON p.id = a.puzzle_id
         WHERE a.user_id = $1 AND a.status = 'pending' AND p.is_active = TRUE`,
        [session.userId],
      ),
    ]);
    if (!account.rows[0] || account.rows[0].is_blocked) {
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }
    const value = stats.rows[0] ?? { rating: 1200, streak: 0, attempts: 0, solved: 0 };
    const attempts = Number(value.attempts);
    const solved = Number(value.solved);
    return Response.json({
      rating: Number(value.rating),
      streak: Number(value.streak),
      attempts,
      solved,
      percentage: attempts ? Math.round((solved / attempts) * 100) : 0,
      assignmentCount: Number(assignments.rows[0]?.pending ?? 0),
    });
  } catch (error) {
    console.error("Puzzle stats query failed:", error);
    return Response.json({ error: "Не удалось загрузить прогресс задач." }, { status: 500 });
  }
}
