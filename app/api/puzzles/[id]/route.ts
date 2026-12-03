import { pool } from "@/lib/db";
import { stateFromFen, stateToFen } from "@/lib/chess/board";
import { uciToMove } from "@/lib/chess/moves";
import { getLegalMoves, makeMove } from "@/lib/chess/rules";
import { getSession } from "@/lib/auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Войдите, чтобы решать задачи." }, { status: 401 });
  const { id } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return Response.json({ error: "Некорректный ID задачи." }, { status: 400 });
  }

  try {
    const result = await pool.query<{
      id: string;
      fen: string;
      moves: string;
      rating: number;
      themes: string[];
      popularity: number;
      game_url: string | null;
    }>(
      `SELECT id, fen, moves, rating, themes, popularity, game_url
       FROM puzzles WHERE id = $1 AND is_active = TRUE`,
      [id],
    );
    const puzzle = result.rows[0];
    if (!puzzle) return Response.json({ error: "Задача не найдена." }, { status: 404 });
    const account = await pool.query(
      "SELECT is_blocked FROM users WHERE id = $1",
      [session.userId],
    );
    if (!account.rows[0] || account.rows[0].is_blocked) {
      return Response.json({ error: "Аккаунт недоступен." }, { status: 403 });
    }

    const initial = stateFromFen(puzzle.fen);
    const forcedMove = uciToMove(puzzle.moves.split(/\s+/)[0] ?? "");
    const legalMove = initial && forcedMove
      ? getLegalMoves(initial).find((move) =>
          move.from.row === forcedMove.from.row &&
          move.from.col === forcedMove.from.col &&
          move.to.row === forcedMove.to.row &&
          move.to.col === forcedMove.to.col &&
          move.promotion === forcedMove.promotion,
        )
      : undefined;
    const position = initial && legalMove ? makeMove(initial, legalMove) : null;
    if (!position) {
      console.error(`Puzzle ${id} has an invalid initial move.`);
      return Response.json({ error: "Начальная позиция задачи повреждена." }, { status: 500 });
    }

    return Response.json({
      puzzle: {
        id: puzzle.id,
        fen: stateToFen(position),
        rating: puzzle.rating,
        themes: puzzle.themes,
        popularity: puzzle.popularity,
        gameUrl: puzzle.game_url,
        playerColor: position.turn,
      },
    });
  } catch (error) {
    console.error("Puzzle lookup failed:", error);
    return Response.json({ error: "Не удалось загрузить задачу." }, { status: 500 });
  }
}
