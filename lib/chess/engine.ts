import { applyMove, getLegalMoves, isInCheck } from "@/lib/chess/rules";
import { levelByDifficulty } from "@/lib/chess/levels";
import { uciToMove } from "@/lib/chess/moves";
import type { ChessMove, GameState, PieceColor, PieceType } from "@/lib/chess/types";

const PIECE_VALUES: Record<PieceType, number> = {
  king: 20_000,
  queen: 900,
  rook: 500,
  bishop: 330,
  knight: 320,
  pawn: 100,
};

function evaluate(state: GameState): number {
  let score = 0;
  for (let row = 0; row < state.board.length; row += 1) {
    for (let col = 0; col < state.board[row].length; col += 1) {
      const piece = state.board[row][col];
      if (!piece) continue;
      const sign = piece.color === "black" ? 1 : -1;
      const centerDistance = Math.abs(3.5 - row) + Math.abs(3.5 - col);
      const centerBonus = Math.round((7 - centerDistance) * (
        piece.type === "knight" || piece.type === "bishop" ? 7 : piece.type === "pawn" ? 3 : 1
      ));
      const advancement = piece.type === "pawn"
        ? (piece.color === "white" ? 6 - row : row - 1) * 4
        : 0;
      score += sign * (PIECE_VALUES[piece.type] + centerBonus + advancement);
    }
  }
  return score;
}

export function evaluatePosition(state: GameState): number {
  return -evaluate(state);
}

function movePriority(state: GameState, move: ChessMove): number {
  const moving = state.board[move.from.row][move.from.col];
  const captured = state.board[move.to.row][move.to.col];
  return (captured ? PIECE_VALUES[captured.type] * 10 - (moving ? PIECE_VALUES[moving.type] : 0) : 0)
    + (move.promotion ? PIECE_VALUES[move.promotion] : 0);
}

function orderedMoves(state: GameState, moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((left, right) =>
    movePriority(state, right) - movePriority(state, left)
    || left.from.row - right.from.row
    || left.from.col - right.from.col
    || left.to.row - right.to.row
    || left.to.col - right.to.col,
  );
}

function search(state: GameState, depth: number, alpha: number, beta: number, botColor: PieceColor): number {
  const score = (position: GameState) => evaluate(position) * (botColor === "black" ? 1 : -1);
  if (depth === 0) return score(state);

  const moves = orderedMoves(state, getLegalMoves(state));
  if (moves.length === 0) {
    if (!isInCheck(state.board, state.turn)) return 0;
    return state.turn === botColor ? -30_000 - depth : 30_000 + depth;
  }

  if (state.turn === botColor) {
    let best = -Infinity;
    for (const move of moves) {
      best = Math.max(best, search(applyMove(state, move), depth - 1, alpha, beta, botColor));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    best = Math.min(best, search(applyMove(state, move), depth - 1, alpha, beta, botColor));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

export function chooseBotMove(
  state: GameState,
  difficulty: number,
  botColor: PieceColor = "black",
): ChessMove | null {
  const moves = getLegalMoves(state, botColor);
  if (moves.length === 0) return null;
  const level = levelByDifficulty(difficulty);
  if (Math.random() < level.randomMoveRatio) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  let bestScore = -Infinity;
  let alpha = -Infinity;
  let bestMoves: ChessMove[] = [];
  for (const move of orderedMoves(state, moves)) {
    const score = search(applyMove(state, move), level.fallbackDepth - 1, alpha, Infinity, botColor);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
    alpha = Math.max(alpha, bestScore);
  }

  if (level.skill >= 20) return bestMoves[0] ?? moves[0];
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}

export function normalizeBotMove(
  state: GameState,
  result: unknown,
  botColor: PieceColor = state.turn,
): ChessMove | null {
  const legalMoves = getLegalMoves(state, botColor);
  if (!Array.isArray(result) && typeof result !== "string" && typeof result !== "object") return null;

  let candidate: ChessMove | null = null;
  if (typeof result === "string") {
    candidate = uciToMove(result);
  } else if (result && typeof result === "object") {
    const move = result as Partial<ChessMove>;
    if (
      move.from && move.to &&
      Number.isInteger(move.from.row) && Number.isInteger(move.from.col) &&
      Number.isInteger(move.to.row) && Number.isInteger(move.to.col)
    ) {
      candidate = move as ChessMove;
    }
  }

  const found = candidate
    ? legalMoves.find((move) =>
        move.from.row === candidate?.from.row &&
        move.from.col === candidate?.from.col &&
        move.to.row === candidate?.to.row &&
        move.to.col === candidate?.to.col &&
        (!candidate.promotion || move.promotion === candidate.promotion),
      )
    : null;
  return found ?? null;
}
