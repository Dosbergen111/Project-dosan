import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

const PAGE_SIZE = 20;

export async function GET(request: Request) {
  const session = await getSession();
  const requestedPage = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(requestedPage);
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 2_147_483_647) {
    return Response.json({ error: "Укажите корректную страницу достижений." }, { status: 400 });
  }
  try {
    const [result, countResult] = await Promise.all([
      pool.query(
        `SELECT achievement.code, achievement.title, achievement.description,
                achievement.icon, achievement.goal,
                user_achievement.earned_at AS "earnedAt"
         FROM achievements AS achievement
         LEFT JOIN user_achievements AS user_achievement
           ON user_achievement.code = achievement.code
          AND user_achievement.user_id = $1
         ORDER BY achievement.goal, achievement.title
         LIMIT $2 OFFSET $3`,
        [session?.userId ?? null, PAGE_SIZE, (page - 1) * PAGE_SIZE],
      ),
      pool.query("SELECT COUNT(*)::int AS total FROM achievements"),
    ]);
    const total = Number(countResult.rows[0]?.total ?? 0);
    return Response.json({
      achievements: result.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  } catch (error) {
    console.error("Achievement list failed:", error);
    return Response.json({ error: "Не удалось загрузить достижения." }, { status: 500 });
  }
}
