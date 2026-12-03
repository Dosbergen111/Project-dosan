import { getSession } from "@/lib/auth";
import { pool } from "@/lib/db";

const PAGE_SIZE = 20;
type Tab = "assigned" | "rating" | "theme";

function parsePage(value: string | null): number | null {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page >= 1 && (page - 1) * PAGE_SIZE <= 2_147_483_647
    ? page
    : null;
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Войдите, чтобы решать задачи." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const page = parsePage(params.get("page"));
  const tabValue = params.get("tab") ?? "rating";
  const theme = params.get("theme");
  if (
    page === null ||
    !["assigned", "rating", "theme"].includes(tabValue) ||
    (theme !== null && !/^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(theme))
  ) return Response.json({ error: "Укажите корректные фильтры задач." }, { status: 400 });
  const tab = tabValue as Tab;

  try {
    const account = await pool.query(
      "SELECT is_blocked FROM users WHERE id = $1",
      [session.userId],
    );
    if (!account.rows[0] || account.rows[0].is_blocked) {
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }

    const profile = await pool.query(
      "SELECT rating FROM puzzle_stats WHERE user_id = $1",
      [session.userId],
    );
    const puzzleRating = Number(profile.rows[0]?.rating ?? 1200);
    const offset = (page - 1) * PAGE_SIZE;
    let rows;
    let total: number;
    let assignmentCount = 0;

    if (tab === "assigned") {
      const count = await pool.query(
        `SELECT COUNT(*)::int AS total FROM puzzle_assignments a
         JOIN puzzles p ON p.id = a.puzzle_id
         WHERE a.user_id = $1 AND a.status = 'pending' AND p.is_active = TRUE`,
        [session.userId],
      );
      total = Number(count.rows[0]?.total ?? 0);
      assignmentCount = total;
      const result = await pool.query(
        `SELECT p.id, p.fen, p.rating, p.themes, a.id AS assignment_id,
           a.note AS assignment_note, a.due_at
         FROM puzzle_assignments a JOIN puzzles p ON p.id = a.puzzle_id
         WHERE a.user_id = $1 AND a.status = 'pending' AND p.is_active = TRUE
         ORDER BY a.due_at NULLS LAST, a.created_at DESC
         LIMIT $2 OFFSET $3`,
        [session.userId, PAGE_SIZE, offset],
      );
      rows = result.rows;
    } else {
      let conditions = ["p.is_active = TRUE"];
      let values: (number | string)[] = [];
      if (tab === "rating") {
        values.push(Math.max(100, puzzleRating - 200), Math.min(4000, puzzleRating + 200));
        conditions.push(`p.rating BETWEEN $${values.length - 1} AND $${values.length}`);
      }
      if (tab === "theme" && theme) {
        values.push(theme);
        conditions.push(`p.themes @> ARRAY[$${values.length}]::text[]`);
      }
      const where = conditions.join(" AND ");
      const count = await pool.query(
        `SELECT COUNT(*)::int AS total FROM puzzles p WHERE ${where}`,
        values,
      );
      total = Number(count.rows[0]?.total ?? 0);
      let orderBy = "random()";
      if (tab === "rating" && total === 0) {
        const fallbackCount = await pool.query(
          "SELECT COUNT(*)::int AS total FROM puzzles WHERE is_active = TRUE",
        );
        total = Number(fallbackCount.rows[0]?.total ?? 0);
        conditions = ["p.is_active = TRUE"];
        values = [puzzleRating];
        orderBy = "ABS(p.rating - $1), random()";
      }
      const resultWhere = conditions.join(" AND ");
      values.push(PAGE_SIZE, offset);
      const result = await pool.query(
        `SELECT p.id, p.fen, p.rating, p.themes
         FROM puzzles p WHERE ${resultWhere}
         ORDER BY ${orderBy} LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      );
      rows = result.rows;
    }

    const themeRows = await pool.query(
      `SELECT DISTINCT theme FROM puzzles
       CROSS JOIN LATERAL unnest(themes) AS item(theme)
       WHERE is_active = TRUE ORDER BY theme`,
    );
    return Response.json({
      puzzles: rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
      puzzleRating,
      assignmentCount,
      themes: themeRows.rows.map((row: { theme: string }) => row.theme),
    });
  } catch (error) {
    console.error("Puzzle list query failed:", error);
    return Response.json({ error: "Не удалось загрузить задачи." }, { status: 500 });
  }
}
