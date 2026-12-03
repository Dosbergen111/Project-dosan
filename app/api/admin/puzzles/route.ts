import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { isJsonError, readJsonBody, validPuzzleId, writePuzzleAudit } from "@/lib/puzzle-admin";
import { validatePuzzleInput } from "@/lib/puzzles";
import type { PoolClient } from "pg";

const PAGE_SIZE = 20;

function parsePage(value: string | null): number | null {
  const page = Number(value ?? 1);
  return Number.isSafeInteger(page) && page >= 1 && (page - 1) * PAGE_SIZE <= 2_147_483_647
    ? page
    : null;
}

function parseRating(value: string | null): number | null | undefined {
  if (value === null || value === "") return undefined;
  const rating = Number(value);
  return Number.isSafeInteger(rating) && rating >= 100 && rating <= 4000 ? rating : null;
}

export async function GET(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const params = new URL(request.url).searchParams;
  const page = parsePage(params.get("page"));
  const minRating = parseRating(params.get("rating_min"));
  const maxRating = parseRating(params.get("rating_max"));
  const theme = params.get("theme");
  const source = params.get("source");
  const active = params.get("active");
  const search = params.get("q")?.trim() ?? "";
  if (
    page === null || minRating === null || maxRating === null ||
    (minRating !== undefined && maxRating !== undefined && minRating > maxRating) ||
    (theme !== null && !/^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(theme)) ||
    (source !== null && source !== "lichess" && source !== "admin") ||
    (active !== null && active !== "true" && active !== "false") ||
    search.length > 100
  ) return Response.json({ error: "Проверьте фильтры задач." }, { status: 400 });

  const conditions: string[] = [];
  const values: (number | string | boolean)[] = [];
  const condition = (sql: string, value: number | string | boolean) => {
    values.push(value);
    conditions.push(sql.replace("?", `$${values.length}`));
  };
  if (minRating !== undefined) condition("rating >= ?", minRating);
  if (maxRating !== undefined) condition("rating <= ?", maxRating);
  if (theme !== null) condition("themes @> ARRAY[?]::text[]", theme);
  if (source !== null) condition("source = ?", source);
  if (active !== null) condition("is_active = ?", active === "true");
  if (search) {
    values.push(`%${search.replace(/[%_\\]/g, "\\$&")}%`);
    conditions.push(`(id ILIKE $${values.length} ESCAPE '\\' OR fen ILIKE $${values.length} ESCAPE '\\')`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const countValues = [...values];
  values.push(PAGE_SIZE, (page - 1) * PAGE_SIZE);
  try {
    const [items, count, themeRows] = await Promise.all([
      pool.query(
        `SELECT id, fen, moves, rating, themes, source, is_active, created_at
         FROM puzzles ${where} ORDER BY created_at DESC, id
         LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM puzzles ${where}`, countValues),
      pool.query(
        "SELECT DISTINCT theme FROM puzzles CROSS JOIN LATERAL unnest(themes) AS item(theme) ORDER BY theme",
      ),
    ]);
    const total = Number(count.rows[0]?.total ?? 0);
    await pool.query(
      `INSERT INTO audit_log (actor_id, action, entity, details)
       VALUES ($1, 'puzzle.list', 'puzzle', $2::jsonb)`,
      [staff.userId, JSON.stringify({ page, total, searchLength: search.length, source, active, theme })],
    );
    return Response.json({
      puzzles: items.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
      themes: themeRows.rows.map((row: { theme: string }) => row.theme),
    });
  } catch (error) {
    console.error("Admin puzzle list failed:", error);
    return Response.json({ error: "Не удалось загрузить список задач." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  const body = await readJsonBody(request);
  if (isJsonError(body)) return body;
  const validation = validatePuzzleInput(body);
  if (!validation.data) return Response.json({ error: validation.error }, { status: 400 });
  const { fen, moves, rating, themes, isActive } = validation.data;

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const id = typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>).id
      : undefined;
    if (typeof id !== "string" || !validPuzzleId(id)) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Укажите корректный ID задачи." }, { status: 400 });
    }
    const inserted = await client.query(
      `INSERT INTO puzzles (id, fen, moves, rating, themes, source, created_by, is_active)
       VALUES ($1, $2, $3, $4, $5::text[], 'admin', $6, $7)
       RETURNING id`,
      [id, fen, moves, rating, themes, staff.userId, isActive],
    );
    await writePuzzleAudit(client, staff.userId, "puzzle.create", "puzzle", id, {
      rating, themes, isActive,
    });
    await client.query("COMMIT");
    return Response.json({ success: true, id: inserted.rows[0].id }, { status: 201 });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle creation rollback failed:", rollbackError);
      }
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return Response.json({ error: "Задача с таким ID или сочетанием FEN и решения уже существует." }, { status: 409 });
    }
    console.error("Admin puzzle creation failed:", error);
    return Response.json({ error: "Не удалось создать задачу." }, { status: 500 });
  } finally {
    client?.release();
  }
}
