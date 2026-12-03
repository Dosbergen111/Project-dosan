"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Board from "@/components/chess/Board";
import PromotionModal, { type PromotionPiece } from "@/components/chess/PromotionModal";
import type { Account } from "@/components/AuthProvider";
import { createInitialState, stateFromFen, stateToFen } from "@/lib/chess/board";
import { moveToUci } from "@/lib/chess/moves";
import { gameOutcome, getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { ChessMove, GameState, PieceColor, Square } from "@/lib/chess/types";
import { normalizeBotMove, chooseBotMove } from "@/lib/chess/engine";
import { LiaCalendarSolid, LiaChessBoardSolid } from "react-icons/lia";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { loadState, removeState, saveState, scopedStorageKey } from "@/lib/storage";
import { useLanguage } from "@/components/LanguageProvider";
import { playMoveSound, unlockMoveSound } from "@/lib/sound";

type GameResult = "win" | "loss" | "draw";
type MatchResult = {
  date: string;
  result: GameResult;
  elo: number;
  eloChange: number;
  league: string;
  verified: boolean;
};
type SavedMatch = {
  date: string;
  fen: string;
  moves: string[];
  result: GameResult | null;
};
type Props = {
  account: Account | null;
  authStatus: "loading" | "guest" | "user";
  ownerKey: string;
  onProfile: (profile: Partial<Pick<Account, "elo" | "league" | "energy" | "is_premium">>) => void;
};

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function resultFromState(state: GameState, outcome: ReturnType<typeof gameOutcome>): GameResult | null {
  if (!outcome) return null;
  if (outcome !== "checkmate") return "draw";
  return state.turn === "white" ? "loss" : "win";
}

function resultLabel(result: GameResult): string {
  return result === "win" ? "Победа" : result === "loss" ? "Поражение" : "Ничья";
}

function dailyStorageKey(ownerKey: string, date: string): string {
  return `${scopedStorageKey("chess.daily-match.v1", ownerKey)}.${date}`;
}

function isSavedMatch(value: unknown): value is SavedMatch {
  if (typeof value !== "object" || value === null) return false;
  const saved = value as Record<string, unknown>;
  return typeof saved.date === "string"
    && typeof saved.fen === "string"
    && Array.isArray(saved.moves)
    && saved.moves.every((move) => typeof move === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))
    && (saved.result === null || saved.result === "win" || saved.result === "loss" || saved.result === "draw");
}

function removeSavedMatch(ownerKey: string, date: string): void {
  removeState(dailyStorageKey(ownerKey, date));
  try {
    const ownerId = ownerKey === "guest" ? "guest" : ownerKey.slice(1);
    localStorage.removeItem(`chessDailyMatch:${ownerId}:${date}`);
  } catch (error) {
    console.error("Could not remove legacy daily match state:", error);
  }
}

export default function DailyMatch({ account, authStatus, ownerKey, onProfile }: Props) {
  const { t } = useLanguage();
  const { open: openAuthModal } = useAuthModal();
  const [game, setGame] = useState<GameState>(() => createInitialState());
  const [moves, setMoves] = useState<string[]>([]);
  const [selection, setSelection] = useState<{ row: number; col: number } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [started, setStarted] = useState(false);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [savedMatch, setSavedMatch] = useState<MatchResult | null>(null);
  const [activeDate, setActiveDate] = useState("");
  const [loadedForUserId, setLoadedForUserId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [botThinking, setBotThinking] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const savedGames = useRef(new Set<string>());
  const botRequestId = useRef(0);
  const legalMoves = getLegalMoves(game);
  const outcome = gameOutcome(game);
  const botTurn = started && !gameResult && game.turn === "black" && !outcome;
  const activePromotion = started && !gameResult && !botTurn && game.turn === "white" ? pendingPromotion : null;
  const isLoading = Boolean(account && loadedForUserId !== account.id);

  useEffect(() => {
    if (authStatus !== "user" || !account) return;

    let active = true;
    const date = utcDate();
    const userId = account.id;
    const storageKey = dailyStorageKey(ownerKey, date);
    const legacyStorageKey = `chessDailyMatch:${userId}:${date}`;

    async function loadMatch() {
      try {
        const response = await fetch("/api/daily-match", {
          cache: "no-store",
        });
        const data = (await response.json()) as {
          match?: MatchResult | null;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить дневной матч.");
        if (!active) return;
        if (data.match) {
          removeSavedMatch(ownerKey, date);
          setSavedMatch(data.match);
          setStarted(false);
          return;
        }

        let saved = loadState<SavedMatch | null>(
          storageKey,
          null,
          (value): value is SavedMatch | null => value === null || isSavedMatch(value),
        );
        if (!saved) {
          try {
            const legacyRaw = localStorage.getItem(legacyStorageKey);
            if (legacyRaw !== null) {
              const legacy = JSON.parse(legacyRaw) as unknown;
              if (isSavedMatch(legacy) && legacy.date === date) {
                saved = legacy;
                saveState(storageKey, saved);
                localStorage.removeItem(legacyStorageKey);
              } else {
                console.warn("Ignoring invalid legacy daily match state.");
              }
            }
          } catch (cause) {
            console.warn("Could not migrate legacy daily match state:", cause);
          }
        }
        if (!saved || saved.date !== date) {
          if (saved) removeState(storageKey);
          setSavedMatch(null);
          setStarted(false);
          return;
        }
        const restoredGame = stateFromFen(saved.fen);
        if (!restoredGame) {
          console.warn("Ignoring invalid saved daily match position.");
          removeState(storageKey);
          setSavedMatch(null);
          setStarted(false);
          return;
        }
        setGame(restoredGame);
        setMoves(saved.moves);
        setGameResult(saved.result === "win" || saved.result === "loss" || saved.result === "draw" ? saved.result : null);
        setActiveDate(date);
        setStarted(true);
        setSavedMatch(null);
      } catch (cause) {
        if (active) {
          console.error("Could not load daily match:", cause);
          setError(cause instanceof Error ? cause.message : "Не удалось загрузить дневной матч.");
        }
      } finally {
        if (active) setLoadedForUserId(userId);
      }
    }

    void loadMatch();
    return () => {
      active = false;
    };
  }, [account, authStatus, ownerKey]);

  const persistMatch = useCallback((date: string, nextGame: GameState, nextMoves: string[], result: GameResult | null) => {
    if (authStatus !== "user" || !account) return;
    const saved = saveState(dailyStorageKey(ownerKey, date), {
      date,
      fen: stateToFen(nextGame),
      moves: nextMoves,
      result,
    } satisfies SavedMatch);
    if (!saved) {
      setError("Не удалось сохранить состояние матча на этом устройстве.");
    }
  }, [account, authStatus, ownerKey]);

  useEffect(() => {
    if (!botTurn) return;
    const requestId = ++botRequestId.current;
    const thinkingTimer = window.setTimeout(() => setBotThinking(true), 0);
    const worker = new Worker(new URL("../../lib/chess/bot.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<ChessMove | null>) => {
      if (botRequestId.current !== requestId) return;
      window.clearTimeout(thinkingTimer);
      setBotThinking(false);
      const normalized = normalizeBotMove(game, event.data, "black");
      const move = normalized ?? chooseBotMove(game, 5, "black");
      if (!move) return;
      const next = makeMove(game, move);
      if (!next) return;
      playMoveSound(ownerKey, game, move, next);
      const nextMoves = [...moves, moveToUci(move)];
      setGame(next);
      setMoves(nextMoves);
      const result = resultFromState(next, gameOutcome(next));
      persistMatch(activeDate, next, nextMoves, result);
      if (result) setGameResult(result);
    };
    worker.onerror = (event) => {
      window.clearTimeout(thinkingTimer);
      setBotThinking(false);
      console.error("Daily match bot worker failed:", event.message);
      setError("Не удалось рассчитать ход соперника.");
    };
    worker.postMessage({ state: game, difficulty: 5, botColor: "black" satisfies PieceColor });
    return () => {
      window.clearTimeout(thinkingTimer);
      botRequestId.current += 1;
      worker.terminate();
    };
  }, [activeDate, botTurn, game, moves, ownerKey, persistMatch]);

  useEffect(() => {
    if (authStatus !== "user" || !account || !started || !gameResult || !activeDate || savedMatch) return;
    const key = `${account.id}:${activeDate}`;
    if (savedGames.current.has(key)) return;
    savedGames.current.add(key);
    setSaving(true);
    setError("");

    void fetch("/api/save-game", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        result: gameResult,
        fen: stateToFen(game),
        moves: moves.join(" "),
        gameMode: "pvc",
        playerColor: "white",
        difficulty: 5,
        dailyMatch: true,
        saveKey: `daily:${account.id}:${activeDate}`,
      }),
    })
      .then(async (response) => {
        const data = (await response.json()) as {
          dailyMatch?: MatchResult;
          error?: string;
        };
        if (!response.ok) {
          if (response.status === 409) {
            const statusResponse = await fetch("/api/daily-match", {
              cache: "no-store",
            });
            const status = (await statusResponse.json()) as { match?: MatchResult | null; error?: string };
            if (statusResponse.ok && status.match) {
              removeSavedMatch(ownerKey, activeDate);
              setSavedMatch(status.match);
              onProfile({ elo: status.match.elo, league: status.match.league });
              return;
            }
          }
          throw new Error(data.error ?? "Не удалось сохранить дневной матч.");
        }
        if (!data.dailyMatch) throw new Error("Сервер не подтвердил результат дневного матча.");
        removeSavedMatch(ownerKey, activeDate);
        setSavedMatch(data.dailyMatch);
        onProfile({ elo: data.dailyMatch.elo, league: data.dailyMatch.league });
      })
      .catch((cause: unknown) => {
        console.error("Could not save daily match:", cause);
        setError(cause instanceof Error ? cause.message : "Не удалось сохранить дневной матч.");
        savedGames.current.delete(key);
      })
      .finally(() => setSaving(false));
  }, [account, activeDate, authStatus, game, gameResult, moves, onProfile, ownerKey, retryCount, savedMatch, started]);

  async function startMatch() {
    if (authStatus !== "user" || !account || isLoading || savedMatch || started || error || starting) return;
    setStarting(true);
    setError("");
    try {
      const response = await fetch("/api/game/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "daily" }),
      });
      const data = await response.json() as {
        energy?: number | null;
        isPremium?: boolean;
        error?: string;
      };
      if (typeof data.energy === "number") {
        onProfile({ energy: data.energy, is_premium: data.isPremium === true });
      }
      if (!response.ok) throw new Error(data.error ?? "Не удалось начать дневной матч.");
      const initialGame = createInitialState();
      const date = utcDate();
      setGame(initialGame);
      setMoves([]);
      setSelection(null);
      setPendingPromotion(null);
      setGameResult(null);
      setActiveDate(date);
      setStarted(true);
      persistMatch(date, initialGame, [], null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось начать дневной матч.");
    } finally {
      setStarting(false);
    }
  }

  function applyPlayerMove(move: ChessMove) {
    const next = makeMove(game, move);
    if (next) {
      playMoveSound(ownerKey, game, move, next);
      const nextMoves = [...moves, moveToUci(move)];
      setGame(next);
      setMoves(nextMoves);
      const result = resultFromState(next, gameOutcome(next));
      persistMatch(activeDate, next, nextMoves, result);
      if (result) setGameResult(result);
    }
    setSelection(null);
    setPendingPromotion(null);
  }

  function clickSquare(row: number, col: number) {
    if (!started || gameResult || botTurn || game.turn !== "white" || activePromotion) return;
    unlockMoveSound(ownerKey);
    const piece = game.board[row][col];
    if (!selection) {
      if (piece?.color === "white") setSelection({ row, col });
      return;
    }

    const matchingMoves = legalMoves.filter((candidate) =>
      candidate.from.row === selection.row &&
      candidate.from.col === selection.col &&
      candidate.to.row === row &&
      candidate.to.col === col,
    );
    if (matchingMoves.length > 0) {
      if (matchingMoves.length > 1 && matchingMoves.some((candidate) => candidate.promotion)) {
        setPendingPromotion({ from: selection, to: { row, col } });
        return;
      }
      applyPlayerMove(matchingMoves[0]);
    } else if (piece?.color === "white") {
      setSelection({ row, col });
    } else {
      setSelection(null);
    }
  }

  function handleSelectPromotion(piece: PromotionPiece) {
    if (!activePromotion) return;
    const move = legalMoves.find(
      (candidate) =>
        candidate.from.row === activePromotion.from.row &&
        candidate.from.col === activePromotion.from.col &&
        candidate.to.row === activePromotion.to.row &&
        candidate.to.col === activePromotion.to.col &&
        candidate.promotion === piece,
    );
    if (!move) {
      setPendingPromotion(null);
      setSelection(null);
      return;
    }
    applyPlayerMove(move);
  }

  function finishMatch(result: GameResult) {
    if (!started || gameResult) return;
    setPendingPromotion(null);
    setGameResult(result);
    persistMatch(activeDate, game, moves, result);
  }

  return (
    <section className="panel daily-match-card">
      <div className="daily-match-heading">
        <div>
          <span className="page-badge">{t("Один рейтинговый матч в день · UTC")}</span>
          <h2><LiaCalendarSolid aria-hidden="true" /> {t("Дневной матч")}</h2>
        </div>
        <span className="daily-opponent"><LiaChessBoardSolid aria-hidden="true" /> {t("Средний")} · 1200 Elo</span>
      </div>
      {authStatus === "loading" ? (
        <p className="daily-message" role="status">{t("Загружаем профиль…")}</p>
      ) : !account ? (
        <p className="daily-message">{t("Войдите, чтобы участвовать.")} <button type="button" className="link-button" onClick={() => openAuthModal("login")}>{t("Войти")}</button></p>
      ) : isLoading ? (
        <p className="daily-message" role="status">{t("Загружаем результат дня…")}</p>
      ) : savedMatch ? (
        <div className="daily-result" role="status">
          <strong>{t("Результат дня")}: {t(resultLabel(savedMatch.result))}</strong>
          <span>
            {savedMatch.verified
              ? `Elo ${savedMatch.eloChange > 0 ? "+" : ""}${savedMatch.eloChange} · ${t("рейтинг")} ${savedMatch.elo}`
              : t("Локальный результат не подтверждён сервером; Elo не изменён.")}
          </span>
          <small>{t("Новый матч будет доступен завтра по UTC.")}</small>
        </div>
      ) : (
        <>
          {started ? (
            <div className="daily-game">
              <p className="daily-message">
                {gameResult
                  ? `${t("Результат")}: ${t(resultLabel(gameResult))}.`
                  : botThinking
                    ? `${t("Думает")} · ${t("Средний")}`
                    : botTurn
                      ? t("Ход соперника…")
                      : t("Вы играете белыми.")}
              </p>
              <div className="board-wrapper">
                <Board
                  game={game}
                  legalMoves={legalMoves}
                  selection={selection}
                  size="medium"
                  boardStyle="default"
                  boardId="daily-match-board"
                  coordinatesShown
                  disabled={Boolean(gameResult) || botTurn || Boolean(activePromotion)}
                  onSquareClick={clickSquare}
                />
                {activePromotion && (
                  <PromotionModal
                    color="white"
                    onSelect={handleSelectPromotion}
                    onCancel={() => {
                      setPendingPromotion(null);
                      setSelection(null);
                    }}
                  />
                )}
              </div>
              <p className="daily-message">{t("Ходы")}: {moves.length ? moves.join(" ") : "—"}</p>
              {!gameResult && (
                <div className="button-row">
                  <button type="button" className="danger" onClick={() => finishMatch("loss")}>{t("Сдаться")}</button>
                  <button type="button" onClick={() => finishMatch("draw")}>{t("Зафиксировать ничью")}</button>
                </div>
              )}
              {saving && <p className="payment-status" role="status">{t("Сохраняем результат и обновляем Elo…")}</p>}
            </div>
          ) : (
            <p className="daily-message">{t("Сыграйте одну рейтинговую партию против бота среднего уровня.")}</p>
          )}
          {error && <p className="chat-error" role="alert">{t(error)}</p>}
          {started && gameResult && error && (
            <button type="button" className="button button-secondary" disabled={saving} onClick={() => {
              savedGames.current.delete(`${account.id}:${activeDate}`);
              setRetryCount((count) => count + 1);
            }}>{t("Повторить сохранение")}</button>
          )}
          {!started && (
            <button
              type="button"
              className="button button-primary"
              disabled={Boolean(error) || starting}
              title={error ? t("Не удалось проверить результат дня") : undefined}
              onClick={startMatch}
            >
              {starting ? t("Запускаем…") : t("Начать дневной матч")}
            </button>
          )}
        </>
      )}
    </section>
  );
}