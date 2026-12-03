import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { csvCell } from "@/lib/puzzle-csv";
import { writePuzzleAudit } from "@/lib/puzzle-admin";
import type { PoolClient } from "pg";

export async function POST(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Выберите задачи для экспорта." }, { status: 400 });
  }
  const ids = (body as Record<string, unknown>).ids;
  if (
    !Array.isArray(ids) || ids.length < 1 || ids.length > 500 ||
    !ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id))
  ) return Response.json({ error: "Выберите от 1 до 500 корректных задач." }, { status: 400 });
  const uniqueIds = [...new Set(ids as string[])];
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT id, fen, moves, rating, themes FROM puzzles
       WHERE id = ANY($1::text[]) ORDER BY id`,
      [uniqueIds],
    );
    if (!result.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Задачи для экспорта не найдены." }, { status: 404 });
    }
    await writePuzzleAudit(client, staff.userId, "puzzle.export", "puzzle", null, {
      ids: result.rows.map((row: { id: string }) => row.id),
    });
    await client.query("COMMIT");
    const lines = [
      "PuzzleId,FEN,Moves,Rating,Themes",
      ...result.rows.map((row: { id: string; fen: string; moves: string; rating: number; themes: string[] }) =>
        [row.id, row.fen, row.moves, String(row.rating), row.themes.join(" ")]
          .map(csvCell)
          .join(","),
      ),
    ];
    return new Response(`\uFEFF${lines.join("\r\n")}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="puzzles.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle export rollback failed:", rollbackError);
      }
    }
    console.error("Admin puzzle CSV export failed:", error);
    return Response.json({ error: "Не удалось экспортировать задачи." }, { status: 500 });
  } finally {
    client?.release();
  }
}
