import { oppositeColor, stateFromFen } from "@/lib/chess/board";
import { uciToMove } from "@/lib/chess/moves";
import { getLegalMoves, isInCheck, makeMove } from "@/lib/chess/rules";
import type { GameState } from "@/lib/chess/types";

export const PUZZLE_THEMES = [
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
] as const;

export function isPuzzleTheme(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(value);
}

export type PuzzleInput = {
  fen: string;
  moves: string;
  rating: number;
  themes: string[];
  isActive: boolean;
};

export function validatePuzzlePosition(fen: string): GameState | null {
  const fields = fen.trim().split(/\s+/);
  if (
    fields.length !== 6 ||
    !/^(?:-|K?Q?k?q?)$/.test(fields[2]) ||
    (fields[2] !== "-" && new Set(fields[2]).size !== fields[2].length) ||
    !/^(?:-|[a-h][36])$/.test(fields[3]) ||
    !/^\d+$/.test(fields[4]) ||
    !/^[1-9]\d*$/.test(fields[5])
  ) return null;

  const state = stateFromFen(fields.join(" "));
  if (!state) return null;
  const pieces = state.board.flat();
  if (
    pieces.filter((piece) => piece?.type === "king" && piece.color === "white").length !== 1 ||
    pieces.filter((piece) => piece?.type === "king" && piece.color === "black").length !== 1 ||
    state.board[0].some((piece) => piece?.type === "pawn") ||
    state.board[7].some((piece) => piece?.type === "pawn") ||
    isInCheck(state.board, oppositeColor(state.turn))
  ) return null;
  return state;
}

export function validatePuzzleMoves(fen: string, moves: string): string | null {
  const state = validatePuzzlePosition(fen);
  const moveList = moves.trim().split(/\s+/);
  if (!state) return "Некорректная шахматная позиция FEN.";
  if (moveList.length < 2 || moveList.length > 200) {
    return "Решение должно содержать от 2 до 200 ходов, включая первый ход соперника.";
  }

  let position = state;
  for (let index = 0; index < moveList.length; index += 1) {
    const parsed = uciToMove(moveList[index]);
    if (!parsed) return `Ход ${index + 1} имеет неверный формат UCI.`;
    const legal = getLegalMoves(position).find((candidate) =>
      candidate.from.row === parsed.from.row &&
      candidate.from.col === parsed.from.col &&
      candidate.to.row === parsed.to.row &&
      candidate.to.col === parsed.to.col &&
      (candidate.promotion ? Boolean(parsed.promotion) : !parsed.promotion),
    );
    if (!legal) return `Ход ${index + 1} (${moveList[index]}) нелегален.`;
    const next = makeMove(position, { ...legal, promotion: parsed.promotion ?? legal.promotion });
    if (!next) return `Не удалось применить ход ${index + 1}.`;
    position = next;
  }
  return null;
}

export function validatePuzzleInput(value: unknown): { data?: PuzzleInput; error?: string } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { error: "Ожидаются данные задачи." };
  }
  const record = value as Record<string, unknown>;
  const fen = typeof record.fen === "string" ? record.fen.trim() : "";
  const moves = typeof record.moves === "string" ? record.moves.trim().replace(/\s+/g, " ") : "";
  const rating = record.rating;
  const themes = record.themes;
  const isActive = record.isActive;

  if (!fen || fen.length > 200 || !moves || moves.length > 2000) {
    return { error: "Укажите FEN и решение задачи." };
  }
  if (typeof rating !== "number" || !Number.isSafeInteger(rating) || rating < 100 || rating > 4000) {
    return { error: "Рейтинг должен быть целым числом от 100 до 4000." };
  }
  if (
    !Array.isArray(themes) ||
    themes.length > 30 ||
    !themes.every((theme) => typeof theme === "string" && isPuzzleTheme(theme))
  ) return { error: "Выберите темы из списка." };
  if (typeof isActive !== "boolean") return { error: "Укажите активность задачи." };

  const uniqueThemes = [...new Set(themes as string[])];
  const moveError = validatePuzzleMoves(fen, moves);
  if (moveError) return { error: moveError };
  return {
    data: {
      fen,
      moves,
      rating,
      themes: uniqueThemes,
      isActive,
    },
  };
}
