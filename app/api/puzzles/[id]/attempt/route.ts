import { getSession } from "@/lib/auth";
import { awardPuzzleAchievements } from "@/lib/achievements";
import { pool } from "@/lib/db";
import { uciToMove } from "@/lib/chess/moves";
import { writeAuditLog } from "@/lib/audit";
import type { PoolClient } from "pg";

type PuzzleRow = { moves: string; rating: number };
type PuzzleStats = { rating: number; streak: number; attempts: number; solved: number };

function validMove(value: unknown): value is string {
  return typeof value === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value);
}

async function saveAttempt(
  client: PoolClient,
  userId: number,
  puzzleId: string,
  puzzleRating: number,
  solved: boolean,
  timeMs: number,
): Promise<{ stats: PuzzleStats; ratingChange: number }> {
  await client.query(
    "INSERT INTO puzzle_stats (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
    [userId],
  );
  const result = await client.query<PuzzleStats>(
    "SELECT rating, streak, attempts, solved FROM puzzle_stats WHERE user_id = $1 FOR UPDATE",
    [userId],
  );
  const previous = result.rows[0];
  if (!previous) throw new Error("Puzzle stats row was not created.");
  const expected = 1 / (1 + 10 ** ((puzzleRating - previous.rating) / 400));
  const ratingChange = Math.round(32 * ((solved ? 1 : 0) - expected));
  const stats = {
    rating: Math.max(100, Math.min(4000, previous.rating + ratingChange)),
    streak: solved ? previous.streak + 1 : 0,
    attempts: previous.attempts + 1,
    solved: previous.solved + (solved ? 1 : 0),
  };
  await client.query(
    `INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, time_ms)
     VALUES ($1, $2, $3, $4)`,
    [userId, puzzleId, solved, timeMs],
  );
  await client.query(
    `UPDATE puzzle_stats SET rating = $1, streak = $2, attempts = $3,
       solved = $4, updated_at = NOW()
     WHERE user_id = $5`,
    [stats.rating, stats.streak, stats.attempts, stats.solved, userId],
  );
  if (solved) {
    await client.query(
      `UPDATE puzzle_assignments SET status = 'solved'
       WHERE puzzle_id = $1 AND user_id = $2 AND status = 'pending'`,
      [puzzleId, userId],
    );
    await awardPuzzleAchievements(client, userId);
  }
  await writeAuditLog(client, userId, "puzzle.attempt", "puzzle", puzzleId, {
    solved,
    timeMs,
  });
  return { stats, ratingChange };
}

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
    return Response.json({ error: "Укажите ход задачи." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const action = data.action;
  const moves = data.moves;
  const timeMs = data.time_ms;
  if (
    !["move", "hint", "reveal"].includes(String(action)) ||
    !Array.isArray(moves) ||
    moves.length > 100 ||
    !moves.every(validMove) ||
    typeof timeMs !== "number" ||
    !Number.isSafeInteger(timeMs) ||
    timeMs < 0 ||
    timeMs > 3_600_000
  ) return Response.json({ error: "Проверьте ходы и время решения." }, { status: 400 });

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const [puzzleResult, accountResult] = await Promise.all([
      client.query<PuzzleRow>(
        "SELECT moves, rating FROM puzzles WHERE id = $1 AND is_active = TRUE FOR SHARE",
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
    const prefixCorrect = moves.length <= solution.length &&
      moves.every((move, index) => solution[index] === move);

    if (action === "hint") {
      if (!prefixCorrect) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Ходы не совпадают с текущим решением." }, { status: 400 });
      }
      const nextMove = solution[moves.length];
      await client.query("COMMIT");
      return Response.json({ hintFrom: nextMove ? uciToMove(nextMove)?.from : null });
    }

    if (action === "move") {
      if (moves.length < 1) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Укажите ход." }, { status: 400 });
      }
      const correct = prefixCorrect;
      if (correct && moves.length < solution.length) {
        const reply = storedMoves[moves.length * 2];
        await client.query("COMMIT");
        return Response.json({
          correct: true,
          complete: false,
          opponentMove: reply ?? null,
        });
      }
      if (correct && moves.length === solution.length) {
        const result = await saveAttempt(client, session.userId, id, puzzle.rating, true, timeMs);
        await client.query("COMMIT");
        return Response.json({
          correct: true,
          complete: true,
          solved: true,
          ...result,
        });
      }
      const result = await saveAttempt(client, session.userId, id, puzzle.rating, false, timeMs);
      await client.query("COMMIT");
      return Response.json({
        correct: false,
        complete: true,
        solved: false,
        solution: storedMoves,
        ...result,
      });
    }

    if (!prefixCorrect) {
      await client.query("ROLLBACK");
      return Response.json({ error: "Ходы не совпадают с текущим решением." }, { status: 400 });
    }
    const result = await saveAttempt(client, session.userId, id, puzzle.rating, false, timeMs);
    await client.query("COMMIT");
    return Response.json({ complete: true, solved: false, solution: storedMoves, ...result });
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
