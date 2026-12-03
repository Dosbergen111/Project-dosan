import { getSession } from "@/lib/auth";
import { awardPuzzleAchievements } from "@/lib/achievements";
import { pool } from "@/lib/db";
import type { PoolClient } from "pg";

type PuzzleRow = { moves: string };

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return Response.json({ error: "Некорректный ID задачи." }, { status: 400 });
  }

  const session = await getSession();
  if (!session) return Response.json({ error: "Войдите, чтобы решать задачи." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Некорректный формат данных." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Укажите ходы и время решения." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const moves = data.moves;
  const timeMs = data.time_ms;
  if (
    !Array.isArray(moves) ||
    moves.length > 200 ||
    !moves.every((move) => typeof move === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) ||
    typeof timeMs !== "number" ||
    !Number.isSafeInteger(timeMs) ||
    timeMs < 0 ||
    timeMs > 3_600_000
  ) {
    return Response.json({ error: "Проверьте ходы и время решения." }, { status: 400 });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const [puzzleResult, accountResult] = await Promise.all([
      client.query<PuzzleRow>(
        "SELECT moves FROM puzzles WHERE id = $1 AND is_active = TRUE FOR SHARE",
        [id],
      ),
      client.query(
        "SELECT 1 FROM users WHERE id = $1 AND is_blocked = FALSE FOR UPDATE",
        [session.userId],
      ),
    ]);
    const puzzle = puzzleResult.rows[0];
    if (!puzzle) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Задача не найдена." }, { status: 404 });
    }
    if (!accountResult.rows.length) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }
    const storedMoves = puzzle.moves.trim().split(/\s+/);
    const solution = storedMoves.filter((_move, index) => index % 2 === 1);
    const solved = solution.length > 0 &&
      moves.length === solution.length &&
      solution.every((move, index) => move === moves[index]);
    await client.query(
      `INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, time_ms)
       VALUES ($1, $2, $3, $4)`,
      [session.userId, id, solved, timeMs],
    );
    if (solved) {
      await client.query(
        `UPDATE puzzle_assignments SET status = 'solved'
         WHERE puzzle_id = $1 AND user_id = $2 AND status = 'pending'`,
        [id, session.userId],
      );
      await awardPuzzleAchievements(client, session.userId);
    }
    await client.query("COMMIT");
    return Response.json({ solved });
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Puzzle attempt rollback failed:", rollbackError);
      }
    }
    console.error("Puzzle attempt failed:", error);
    return Response.json({ error: "Не удалось сохранить ответ." }, { status: 500 });
  } finally {
    client?.release();
  }
}
