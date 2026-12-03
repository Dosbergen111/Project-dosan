import { pool } from "@/lib/db";

const PAGE_SIZE = 10;

export async function GET(request: Request) {
  const requestedPage = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(requestedPage);
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 2_147_483_647) {
    return Response.json({ error: "Укажите корректную страницу новостей." }, { status: 400 });
  }
  try {
    const [itemsResult, countResult] = await Promise.all([
      pool.query(
        `SELECT id, title, body, published_at AS "publishedAt"
         FROM news WHERE is_published = TRUE
         ORDER BY published_at DESC, id LIMIT $1 OFFSET $2`,
        [PAGE_SIZE, (page - 1) * PAGE_SIZE],
      ),
      pool.query("SELECT COUNT(*)::int AS total FROM news WHERE is_published = TRUE"),
    ]);
    const total = Number(countResult.rows[0]?.total ?? 0);
    return Response.json({
      news: itemsResult.rows,
      page,
      pageSize: PAGE_SIZE,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  } catch (error) {
    console.error("News lookup failed:", error);
    return Response.json({ error: "Не удалось загрузить новости." }, { status: 500 });
  }
}
