import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

const PAGE_SIZE = 20;

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Войдите, чтобы открыть историю партий." }, { status: 401 });
  }

  const requestedPage = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(requestedPage);
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 2_147_483_647) {
    return Response.json({ error: "Укажите корректную страницу истории." }, { status: 400 });
  }

  try {
    const [gamesResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, result, is_verified AS "isVerified", fen, moves,
                created_at AS "createdAt", game_mode AS "gameMode",
                player_color AS "playerColor", opponent_level AS "opponentLevel",
                save_key AS "saveKey",
                CASE WHEN save_key LIKE 'daily:%' THEN TRUE ELSE FALSE END AS "isDailyMatch"
         FROM gamehistory WHERE userid = $1
         ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [session.userId, PAGE_SIZE, (page - 1) * PAGE_SIZE],
      ),
      pool.query("SELECT COUNT(*)::int AS total FROM gamehistory WHERE userid = $1", [session.userId]),
    ]);
    const total = Number(countResult.rows[0]?.total ?? 0);
    return Response.json({
      games: gamesResult.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  } catch (error) {
    console.error("History load error:", error);
    return Response.json({ error: "Не удалось загрузить историю партий." }, { status: 500 });
  }
}
