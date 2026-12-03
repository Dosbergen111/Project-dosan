"use client";

import { useEffect, useMemo, useState } from "react";
import Board from "@/components/chess/Board";
import { useGame } from "@/components/chess/GameProvider";
import { createInitialState, squareName, stateFromFen, stateToFen } from "@/lib/chess/board";
import { moveToUci, uciToMove } from "@/lib/chess/moves";
import { evaluatePosition } from "@/lib/chess/engine";
import { gameOutcome, getLegalMoves, isInCheck, makeMove } from "@/lib/chess/rules";
import type { ChessMove, GameState, PieceColor } from "@/lib/chess/types";
import {
  LiaAngleDoubleLeftSolid,
  LiaAngleDoubleRightSolid,
  LiaAngleLeftSolid,
  LiaAngleRightSolid,
  LiaSearchSolid,
  LiaSyncAltSolid,
} from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type AnalysisMove = { move: ChessMove; san: string };
type MoveGroup = {
  number: number;
  white: number | null;
  black: number | null;
};
type OpeningMatch = { eco: string; name: string };

function isValidPosition(state: GameState): boolean {
  const kings = state.board.flat().filter((piece) => piece?.type === "king");
  return kings.filter((piece) => piece?.color === "white").length === 1
    && kings.filter((piece) => piece?.color === "black").length === 1;
}

function sanForMove(state: GameState, move: ChessMove, next: GameState): string {
  const piece = state.board[move.from.row][move.from.col];
  if (!piece) return moveToUci(move);
  const capture = Boolean(state.board[move.to.row][move.to.col]) ||
    (piece.type === "pawn" && move.from.col !== move.to.col);
  let san: string;

  if (piece.type === "king" && Math.abs(move.to.col - move.from.col) === 2) {
    san = move.to.col > move.from.col ? "O-O" : "O-O-O";
  } else {
    const symbols = { king: "K", queen: "Q", rook: "R", bishop: "B", knight: "N", pawn: "" };
    const alternatives = getLegalMoves(state).filter((candidate) =>
      candidate.from.row !== move.from.row &&
      candidate.from.col !== move.from.col &&
      candidate.to.row === move.to.row &&
      candidate.to.col === move.to.col &&
      state.board[candidate.from.row][candidate.from.col]?.type === piece.type,
    );
    let disambiguation = "";
    if (alternatives.length) {
      const sameFile = alternatives.some((candidate) => candidate.from.col === move.from.col);
      const sameRank = alternatives.some((candidate) => candidate.from.row === move.from.row);
      disambiguation = sameFile && sameRank
        ? squareName(move.from)
        : sameFile
          ? String.fromCharCode(97 + move.from.col)
          : String(8 - move.from.row);
    }
    const pawnFile = piece.type === "pawn" && capture
      ? String.fromCharCode(97 + move.from.col)
      : "";
    const destination = `${String.fromCharCode(97 + move.to.col)}${8 - move.to.row}`;
    san = `${symbols[piece.type]}${disambiguation || pawnFile}${capture ? "x" : ""}${destination}`;
    if (move.promotion) {
      san += `=${symbols[move.promotion]}`;
    }
  }

  const outcome = gameOutcome(next);
  if (outcome === "checkmate") return `${san}#`;
  if (isInCheck(next.board, next.turn)) return `${san}+`;
  return san;
}

function replayMoves(start: GameState, uciMoves: string[]): {
  positions: GameState[];
  moves: AnalysisMove[];
} | null {
  const positions = [start];
  const moves: AnalysisMove[] = [];
  let current = start;
  for (const uci of uciMoves) {
    const candidate = uciToMove(uci);
    const legal = candidate && getLegalMoves(current).find((move) =>
      move.from.row === candidate.from.row &&
      move.from.col === candidate.from.col &&
      move.to.row === candidate.to.row &&
      move.to.col === candidate.to.col,
    );
    const next = legal ? makeMove(current, legal) : null;
    if (!legal || !next) return null;
    moves.push({ move: legal, san: sanForMove(current, legal, next) });
    current = next;
    positions.push(current);
  }
  return { positions, moves };
}

export default function AnalyzePanel() {
  const { t } = useLanguage();
  const game = useGame();
  const [positions, setPositions] = useState<GameState[]>([createInitialState()]);
  const [moves, setMoves] = useState<AnalysisMove[]>([]);
  const [cursor, setCursor] = useState(0);
  const [selection, setSelection] = useState<{ row: number; col: number } | null>(null);
  const [orientation, setOrientation] = useState<PieceColor>("white");
  const [fenInput, setFenInput] = useState(stateToFen(createInitialState()));
  const [fenMessage, setFenMessage] = useState("");
  const [bestMoveShown, setBestMoveShown] = useState(false);
  const [openingResult, setOpeningResult] = useState<{ line: string; opening: OpeningMatch | null } | null>(null);
  const [openingFailure, setOpeningFailure] = useState<{ line: string; message: string } | null>(null);
  const position = positions[cursor] ?? positions[0] ?? createInitialState();
  const legalMoves = useMemo(() => getLegalMoves(position), [position]);
  const evaluation = useMemo(() => evaluatePosition(position), [position]);
  const bestMove = useMemo(() => {
    let chosen: ChessMove | null = null;
    let chosenScore = position.turn === "white" ? -Infinity : Infinity;
    for (const move of legalMoves) {
      const next = makeMove(position, move);
      if (!next) continue;
      const score = evaluatePosition(next);
      if ((position.turn === "white" && score > chosenScore) ||
        (position.turn === "black" && score < chosenScore)) {
        chosen = move;
        chosenScore = score;
      }
    }
    return chosen;
  }, [legalMoves, position]);
  const whiteShare = Math.max(4, Math.min(96, 50 + evaluation / 20));
  const openingLine = moves.slice(0, cursor).map(({ move }) => moveToUci(move)).join(" ");
  const opening = openingResult?.line === openingLine ? openingResult.opening : null;
  const openingError = openingFailure?.line === openingLine ? openingFailure.message : "";

  const moveGroups = useMemo(() => {
    const groups: MoveGroup[] = [];
    moves.forEach((entry, index) => {
      const before = positions[index];
      if (!before) return;
      let group = groups[groups.length - 1];
      if (!group || group.number !== before.fullmoveNumber) {
        group = { number: before.fullmoveNumber, white: null, black: null };
        groups.push(group);
      }
      if (before.turn === "white") group.white = index;
      else group.black = index;
    });
    return groups;
  }, [moves, positions]);

  useEffect(() => {
    if (!openingLine) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(`/api/openings?line=${encodeURIComponent(openingLine)}`, {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (response) => {
          const data = await response.json() as { opening?: OpeningMatch | null; error?: string };
          if (!response.ok) throw new Error(data.error ?? "Не удалось определить дебют.");
          if (!controller.signal.aborted) {
            setOpeningResult({ line: openingLine, opening: data.opening ?? null });
            setOpeningFailure(null);
          }
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            setOpeningFailure({
              line: openingLine,
              message: cause instanceof Error ? cause.message : "Не удалось определить дебют.",
            });
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [openingLine]);

  function navigate(nextCursor: number) {
    const target = Math.max(0, Math.min(moves.length, nextCursor));
    setCursor(target);
    setFenInput(stateToFen(positions[target] ?? positions[0] ?? createInitialState()));
    setSelection(null);
    setBestMoveShown(false);
  }

  function resetAnalysis() {
    const initial = createInitialState();
    setPositions([initial]);
    setMoves([]);
    setCursor(0);
    setFenInput(stateToFen(initial));
    setSelection(null);
    setBestMoveShown(false);
    setFenMessage("");
  }

  function loadCurrentGame() {
    const start = game.past[0]?.game ??
      (game.moves.length === 0 ? game.game : createInitialState());
    const replayed = replayMoves(start, game.moves);
    if (replayed && stateToFen(replayed.positions[replayed.positions.length - 1]) === stateToFen(game.game)) {
      setPositions(replayed.positions);
      setMoves(replayed.moves);
      setCursor(replayed.moves.length);
      setFenInput(stateToFen(replayed.positions[replayed.positions.length - 1]));
    } else {
      setPositions([game.game]);
      setMoves([]);
      setCursor(0);
      setFenInput(stateToFen(game.game));
    }
    setSelection(null);
    setBestMoveShown(false);
    setFenMessage(t("Текущая партия загружена."));
  }

  function importFen() {
    const imported = stateFromFen(fenInput);
    if (!imported || !isValidPosition(imported)) {
      setFenMessage(t("Некорректная FEN-позиция."));
      return;
    }
    setPositions([imported]);
    setMoves([]);
    setCursor(0);
    setFenInput(stateToFen(imported));
    setSelection(null);
    setBestMoveShown(false);
    setFenMessage(t("FEN-позиция загружена."));
  }

  async function copyFen() {
    try {
      await navigator.clipboard.writeText(stateToFen(position));
      setFenMessage(t("FEN скопирована."));
    } catch (error) {
      console.error("Could not copy analysis FEN:", error);
      setFenMessage(t("Не удалось скопировать FEN."));
    }
  }

  function clickSquare(row: number, col: number) {
    const piece = position.board[row][col];
    if (selection) {
      const selectedMove = legalMoves.find((move) =>
        move.from.row === selection.row &&
        move.from.col === selection.col &&
        move.to.row === row &&
        move.to.col === col,
      );
      if (selectedMove) {
        const next = makeMove(position, selectedMove);
        if (next) {
          const nextMoves = moves.slice(0, cursor);
          const nextPositions = positions.slice(0, cursor + 1);
          nextMoves.push({ move: selectedMove, san: sanForMove(position, selectedMove, next) });
          nextPositions.push(next);
          setMoves(nextMoves);
          setPositions(nextPositions);
          setCursor(nextMoves.length);
          setFenInput(stateToFen(next));
          setFenMessage("");
        }
        setSelection(null);
        setBestMoveShown(false);
      } else {
        setSelection(piece?.color === position.turn ? { row, col } : null);
      }
      return;
    }
    if (piece?.color === position.turn) setSelection({ row, col });
  }

  const outcome = gameOutcome(position);
  const evaluationLabel = outcome === "checkmate"
    ? t("Мат")
    : `${evaluation > 0 ? "+" : ""}${(evaluation / 100).toFixed(1)}`;

  return (
    <section className="tab-content active">
      <div className="analyze-panel">
        <h2><LiaSearchSolid aria-hidden="true" /> {t("Анализ партии")}</h2>
        <p className="analysis-note">{t("Делайте ходы за обе стороны, изучайте варианты и оценку позиции.")}</p>
        <div className="analysis-toolbar">
          <button type="button" onClick={loadCurrentGame}>{t("Загрузить текущую партию")}</button>
          <button type="button" onClick={resetAnalysis}>{t("Начальная позиция")}</button>
          <button
            type="button"
            onClick={() => setOrientation((current) => current === "white" ? "black" : "white")}
          >
            <LiaSyncAltSolid aria-hidden="true" /> {t("Перевернуть доску")}
          </button>
        </div>
        <div className="analysis-fen">
          <label htmlFor="analysis-fen-input">FEN</label>
          <input
            id="analysis-fen-input"
            value={fenInput}
            maxLength={120}
            onChange={(event) => setFenInput(event.target.value)}
          />
          <button type="button" onClick={importFen}>{t("Загрузить FEN")}</button>
          <button type="button" onClick={() => void copyFen()}>{t("Копировать FEN")}</button>
        </div>
        {fenMessage && <p className="analysis-status" role="status">{fenMessage}</p>}

        <div className="analysis-layout">
          <div className="analysis-board-column">
            <Board
              game={position}
              legalMoves={legalMoves}
              selection={selection}
              size="medium"
              boardStyle={game.boardStyle}
              boardId="analysis-board"
              coordinatesShown={game.coordinatesShown}
              disabled={false}
              onSquareClick={clickSquare}
              orientation={orientation}
              highlightMove={bestMoveShown ? bestMove : null}
            />
            <div className="analysis-navigation">
              <button type="button" aria-label={t("В начало")} title={t("В начало")} onClick={() => navigate(0)}>
                <LiaAngleDoubleLeftSolid aria-hidden="true" />
              </button>
              <button type="button" aria-label={t("Назад")} title={t("Назад")} onClick={() => navigate(cursor - 1)} disabled={cursor === 0}>
                <LiaAngleLeftSolid aria-hidden="true" />
              </button>
              <button type="button" aria-label={t("Вперёд")} title={t("Вперёд")} onClick={() => navigate(cursor + 1)} disabled={cursor >= moves.length}>
                <LiaAngleRightSolid aria-hidden="true" />
              </button>
              <button type="button" aria-label={t("В конец")} title={t("В конец")} onClick={() => navigate(moves.length)}>
                <LiaAngleDoubleRightSolid aria-hidden="true" />
              </button>
            </div>
          </div>

          <aside className="analysis-details">
            <div className="analysis-evaluation">
              <div className="analysis-eval-bar" aria-label={t("Оценка позиции")}>
                <span style={{ height: `${whiteShare}%` }} />
              </div>
              <div>
                <strong>{evaluationLabel}</strong>
                <p>{t("Оценка позиции, пешки")}</p>
              </div>
            </div>
            <button type="button" onClick={() => setBestMoveShown((shown) => !shown)} disabled={!bestMove}>
              {bestMoveShown ? t("Скрыть лучший ход") : t("Лучший ход")}
            </button>
            {opening && <p className="analysis-opening"><strong>{opening.eco}</strong> · {t(opening.name)}</p>}
            {!opening && openingLine && !openingError && <p className="analysis-opening">{t("Дебют не определён.")}</p>}
            {openingError && <p className="analysis-status" role="status">{t(openingError)}</p>}
            <p className="analysis-status">{t("Ход")}: {position.turn === "white" ? t("Белые") : t("Чёрные")}</p>
          </aside>
        </div>

        <h3>{t("Ходы партии:")}</h3>
        {moves.length === 0 ? (
          <p>{t("Сделайте ход или загрузите текущую партию.")}</p>
        ) : (
          <div className="analysis-move-list">
            {moveGroups.map((group) => (
              <div className="analysis-move-pair" key={group.number}>
                <span>{group.number}{group.white === null ? "..." : "."}</span>
                {group.white !== null && (
                  <button
                    type="button"
                    className={cursor === group.white + 1 ? "active" : ""}
                    aria-pressed={cursor === group.white + 1}
                    onClick={() => navigate(group.white! + 1)}
                  >
                    {moves[group.white]?.san}
                  </button>
                )}
                {group.black !== null && (
                  <button
                    type="button"
                    className={cursor === group.black + 1 ? "active" : ""}
                    aria-pressed={cursor === group.black + 1}
                    onClick={() => navigate(group.black! + 1)}
                  >
                    {moves[group.black]?.san}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
