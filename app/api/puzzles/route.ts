import { pool } from "@/lib/db";

const PAGE_SIZE = 20;
const THEMES = new Set([
  "mate",
  "fork",
  "pin",
  "skewer",
  "discoveredAttack",
  "sacrifice",
  "endgame",
  "opening",
  "middlegame",
  "hangingPiece",
]);

function parseBound(value: string | null): number | null | undefined {
  if (value === null) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 4000 ? parsed : null;
}

function parsePage(value: string | null): number | null {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page >= 1 && (page - 1) * PAGE_SIZE <= 2_147_483_647
    ? page
    : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const minRating = parseBound(params.get("rating_min"));
  const maxRating = parseBound(params.get("rating_max"));
  const page = parsePage(params.get("page"));
  const theme = params.get("theme");
  const randomValue = params.get("random");
  if (
    minRating === null ||
    maxRating === null ||
    page === null ||
    (minRating !== undefined && maxRating !== undefined && minRating > maxRating) ||
    (theme !== null && !THEMES.has(theme)) ||
    (randomValue !== null && randomValue !== "true" && randomValue !== "false")
  ) {
    return Response.json({ error: "Укажите корректные фильтры задач." }, { status: 400 });
  }

  const conditions = ["is_active = TRUE"];
  const values: (number | string)[] = [];
  function addCondition(sql: string, value: number | string) {
    values.push(value);
    conditions.push(sql.replace("?", `$${values.length}`));
  }
  if (minRating !== undefined) addCondition("rating >= ?", minRating);
  if (maxRating !== undefined) addCondition("rating <= ?", maxRating);
  if (theme !== null) addCondition("themes @> ARRAY[?]::text[]", theme);
  const where = conditions.join(" AND ");
  const countValues = [...values];
  values.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const orderBy = randomValue === "true" ? "random()" : "rating, id";

  try {
    const [itemsResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, fen, rating, themes, popularity, nb_plays, game_url, opening_tags
         FROM puzzles WHERE ${where}
         ORDER BY ${orderBy} LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM puzzles WHERE ${where}`, countValues),
    ]);
    const total = Number(countResult.rows[0]?.total ?? 0);
    return Response.json({
      puzzles: itemsResult.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  } catch (error) {
    console.error("Puzzle list query failed:", error);
    return Response.json({ error: "Не удалось загрузить задачи." }, { status: 500 });
  }
}
