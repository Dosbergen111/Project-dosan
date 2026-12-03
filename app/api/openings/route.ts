import { pool } from "@/lib/db";

const PAGE_SIZE = 20;

function parsePage(value: string | null): number | null {
  const page = Number(value ?? "1");
  return Number.isSafeInteger(page) && page >= 1 && (page - 1) * PAGE_SIZE <= 2_147_483_647
    ? page
    : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const line = params.get("line");
  if (line !== null) {
    const moves = line.trim() ? line.trim().split(/\s+/) : [];
    if (line.length > 512 || moves.some((move) => !/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(move))) {
      return Response.json({ error: "Укажите корректную последовательность ходов." }, { status: 400 });
    }
    if (!moves.length) return Response.json({ opening: null });
    try {
      const result = await pool.query(
        `SELECT id, eco, name, pgn, uci, epd
         FROM openings
         WHERE LEFT($1, CHAR_LENGTH(uci)) = uci
           AND (CHAR_LENGTH($1) = CHAR_LENGTH(uci)
                OR SUBSTRING($1 FROM CHAR_LENGTH(uci) + 1 FOR 1) = ' ')
         ORDER BY CHAR_LENGTH(uci) DESC
         LIMIT 1`,
        [moves.join(" ")],
      );
      return Response.json({ opening: result.rows[0] ?? null });
    } catch (error) {
      console.error("Opening position lookup failed:", error);
      return Response.json({ error: "Не удалось определить дебют." }, { status: 500 });
    }
  }
  const page = parsePage(params.get("page"));
  const query = params.get("q")?.trim() ?? "";
  const eco = params.get("eco")?.trim().toUpperCase() ?? "";
  if (
    page === null ||
    query.length > 100 ||
    (eco !== "" && !/^[A-E](?:[0-9]{2})?$/.test(eco))
  ) {
    return Response.json({ error: "Укажите корректные параметры поиска." }, { status: 400 });
  }

  const conditions: string[] = [];
  const values: string[] = [];
  if (query) {
    values.push(`%${query.replace(/[\\%_]/g, "\\$&")}%`);
    conditions.push(`name ILIKE $${values.length} ESCAPE '\\'`);
  }
  if (eco) {
    values.push(eco.length === 1 ? `${eco}%` : eco);
    conditions.push(`eco ${eco.length === 1 ? "LIKE" : "="} $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const countValues = [...values];
  values.push(String(PAGE_SIZE), String((page - 1) * PAGE_SIZE));
  try {
    const [itemsResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, eco, name, pgn, uci, epd
         FROM openings ${where}
         ORDER BY eco, name, id LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values,
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM openings ${where}`, countValues),
    ]);
    const total = Number(countResult.rows[0]?.total ?? 0);
    return Response.json({
      openings: itemsResult.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  } catch (error) {
    console.error("Opening search failed:", error);
    return Response.json({ error: "Не удалось загрузить дебюты." }, { status: 500 });
  }
}
