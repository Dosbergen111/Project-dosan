import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

const PAGE_SIZE = 20;

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: "Войдите, чтобы открыть историю партий." }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const requestedPage = params.get("page") ?? "1";
  const page = Number(requestedPage);
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 2_147_483_647) {
    return Response.json({ error: "Укажите корректную страницу истории." }, { status: 400 });
  }

  const mode = params.get("mode");
  const result = params.get("result");
  const opponentLevelValue = params.get("opponent_level");
  const sort = params.get("sort") ?? "newest";
  const opponentLevel = opponentLevelValue === null ? null : Number(opponentLevelValue);
  if (
    (mode !== null && !["pvc", "pvp", "online", "daily"].includes(mode)) ||
    (result !== null && !["win", "loss", "draw"].includes(result)) ||
    (opponentLevelValue !== null &&
      (opponentLevel === null || !Number.isSafeInteger(opponentLevel) || opponentLevel < 1 || opponentLevel > 20)) ||
    (sort !== "newest" && sort !== "oldest")
  ) {
    return Response.json({ error: "Проверьте фильтры истории партий." }, { status: 400 });
  }

  const values: (number | string)[] = [session.userId];
  const conditions = ["userid = $1"];
  const addCondition = (sql: string, value: number | string) => {
    values.push(value);
    conditions.push(sql.replace("?", `$${values.length}`));
  };
  if (mode !== null) addCondition("game_mode = ?", mode);
  if (result !== null) addCondition("result = ?", result);
  if (opponentLevel !== null) addCondition("opponent_level = ?", opponentLevel);
  const where = `WHERE ${conditions.join(" AND ")}`;
  const countValues = [...values];
  const direction = sort === "oldest" ? "ASC" : "DESC";
  values.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);

  try {
    const [gamesResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, result, is_verified AS "isVerified", fen, moves,
                created_at AS "createdAt", game_mode AS "gameMode",
                player_color AS "playerColor", opponent_level AS "opponentLevel",
                save_key AS "saveKey",
                CASE WHEN save_key LIKE 'daily:%' THEN TRUE ELSE FALSE END AS "isDailyMatch"
         FROM gamehistory ${where}
         ORDER BY created_at ${direction}, id ${direction}
         LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM gamehistory ${where}`, countValues),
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
