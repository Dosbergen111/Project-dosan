"use client";

import { useEffect } from "react";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import PieceGlyph from "@/components/chess/PieceGlyph";
import { PIECE_SETS } from "@/lib/pieces/sets";
import type { ChessMove, GameState, PieceColor } from "@/lib/chess/types";
import { useLanguage } from "@/components/LanguageProvider";

type Props = {
  game: GameState;
  legalMoves: ChessMove[];
  selection: { row: number; col: number } | null;
  size: "small" | "medium" | "large" | "xlarge";
  boardStyle: string;
  boardId?: string;
  coordinatesShown: boolean;
  disabled: boolean;
  onSquareClick: (row: number, col: number) => void;
  orientation?: PieceColor;
  highlightMove?: ChessMove | null;
};

export default function Board(props: Props) {
  const { appearance } = useAppearance();
  const { t } = useLanguage();
  const pieceSetId = appearance.pieceSetId;
  const destinations = props.selection
    ? props.legalMoves.filter((move) =>
        move.from.row === props.selection?.row && move.from.col === props.selection?.col,
      )
    : [];

  const orientation = props.orientation ?? "white";
  const displayRows = orientation === "black" ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const displayCols = orientation === "black" ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  useEffect(() => {
    const pieceSet = PIECE_SETS.find((candidate) => candidate.id === pieceSetId);
    if (!pieceSet) return;
    for (const color of ["w", "b"]) {
      for (const letter of ["K", "Q", "R", "B", "N", "P"]) {
        const image = new window.Image();
        image.src = `/pieces/${pieceSet.id}/${color}${letter}.svg`;
      }
    }
  }, [pieceSetId]);

  return (
    <div className={`board-grid-wrapper board-size-${props.size}`}>
      <div className={`board board-style-${props.boardStyle}`} id={props.boardId ?? "board"} role="grid" aria-label={t("Шахматная доска")}>
        {displayRows.flatMap((row, visualRow) =>
          displayCols.map((col, visualCol) => {
            const piece = props.game.board[row][col];
            const name = `${String.fromCharCode(97 + col)}${8 - row}`;
            const selected = props.selection?.row === row && props.selection.col === col;
            const possible = destinations.some((move) => move.to.row === row && move.to.col === col);
            const bestFrom = props.highlightMove?.from.row === row && props.highlightMove.from.col === col;
            const bestTo = props.highlightMove?.to.row === row && props.highlightMove.to.col === col;
            return (
              <div
                key={`${row}-${col}`}
                role="gridcell"
                aria-label={`${name}${piece ? ` ${t(piece.color === "white" ? "Белые" : "Чёрные")} ${t({
                  king: "Король",
                  queen: "Ферзь",
                  rook: "Ладья",
                  bishop: "Слон",
                  knight: "Конь",
                  pawn: "Пешка",
                }[piece.type])}` : ""}`}
                aria-disabled={props.disabled}
                aria-selected={selected}
                tabIndex={props.disabled ? -1 : 0}
                className={`square ${(row + col) % 2 === 0 ? "light" : "dark"}${selected ? " selected" : ""}${possible ? " possible" : ""}${bestFrom ? " best-move-from" : ""}${bestTo ? " best-move-to" : ""}`}
                onClick={() => props.onSquareClick(row, col)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    props.onSquareClick(row, col);
                  }
                }}
              >
                {props.coordinatesShown && visualCol === 0 && (
                  <span className="square-rank" aria-hidden="true">{8 - row}</span>
                )}
                {props.coordinatesShown && visualRow === 7 && (
                  <span className="square-file" aria-hidden="true">{String.fromCharCode(97 + col)}</span>
                )}
                {piece && <PieceGlyph key={`${pieceSetId}-${piece.color}-${piece.type}`} piece={piece} setId={pieceSetId} />}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}
