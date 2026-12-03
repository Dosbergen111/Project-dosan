"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Board from "@/components/chess/Board";
import { useGame } from "@/components/chess/GameProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { squareName, stateFromFen, stateToFen } from "@/lib/chess/board";
import { moveToUci, uciToMove } from "@/lib/chess/moves";
import { getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { GameState, PieceType, Square } from "@/lib/chess/types";
import { loadState, removeState, saveNow, scopedStorageKey } from "@/lib/storage";
import { PUZZLE_THEMES } from "@/lib/puzzles";
import { LiaCheckSolid, LiaChevronLeftSolid, LiaChevronRightSolid, LiaEyeSolid, LiaLightbulbSolid, LiaPuzzlePieceSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type Props = { ownerKey: string; authStatus: "loading" | "guest" | "user" };
type Tab = "assigned" | "rating" | "theme";
type PuzzleSummary = {
  id: string;
  fen: string;
  rating: number;
  themes: string[];
  assignment_id?: number;
  assignment_note?: string | null;
  due_at?: string | null;
};
const PROMOTION_TYPES: Record<"q" | "r" | "b" | "n", Exclude<PieceType, "king" | "pawn">> = {
  q: "queen", r: "rook", b: "bishop", n: "knight",
};
type PuzzleDetails = {
  id: string;
  fen: string;
  rating: number;
  themes: string[];
  playerColor: "white" | "black";
};
type PuzzleStats = {
  rating: number;
  streak: number;
  attempts: number;
  solved: number;
  percentage: number;
  assignmentCount: number;
};
type Draft = {
  puzzleId: string;
  tab: Tab;
  page: number;
  theme: string;
  fen: string;
  moves: string[];
  elapsedMs: number;
};
type ApiResponse = {
  error?: string;
  puzzle?: PuzzleDetails;
  puzzles?: PuzzleSummary[];
  total?: number;
  totalPages?: number;
  page?: number;
  pageSize?: number;
  puzzleRating?: number;
  assignmentCount?: number;
  themes?: string[];
  rating?: number;
  streak?: number;
  attempts?: number;
  solved?: number;
  percentage?: number;
  correct?: boolean;
  complete?: boolean;
  solvedResult?: boolean;
  opponentMove?: string | null;
  hintFrom?: Square | null;
  solution?: string[];
  stats?: { rating: number; streak: number; attempts: number; solved: number };
  ratingChange?: number;
};

const isTab = (value: unknown): value is Tab => value === "assigned" || value === "rating" || value === "theme";

function isDraft(value: unknown): value is Draft {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const draft = value as Record<string, unknown>;
  return typeof draft.puzzleId === "string" &&
    isTab(draft.tab) &&
    typeof draft.page === "number" && Number.isSafeInteger(draft.page) && draft.page > 0 &&
    typeof draft.theme === "string" &&
    typeof draft.fen === "string" && Boolean(stateFromFen(draft.fen)) &&
    Array.isArray(draft.moves) && draft.moves.length <= 100 &&
    draft.moves.every((move) => typeof move === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) &&
    typeof draft.elapsedMs === "number" && Number.isFinite(draft.elapsedMs) && draft.elapsedMs >= 0;
}

async function getError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error ?? "Не удалось выполнить запрос.";
  } catch {
    return "Не удалось выполнить запрос.";
  }
}

export default function PuzzlesPanel({ ownerKey, authStatus }: Props) {
  const game = useGame();
  const { language, t } = useLanguage();
  const { open: openAuthModal } = useAuthModal();
  const [tab, setTab] = useState<Tab>("rating");
  const [theme, setTheme] = useState("");
  const [page, setPage] = useState(1);
  const [puzzles, setPuzzles] = useState<PuzzleSummary[]>([]);
  const [availableThemes, setAvailableThemes] = useState<string[]>([...PUZZLE_THEMES]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [assignmentCount, setAssignmentCount] = useState(0);
  const [puzzleRating, setPuzzleRating] = useState(1200);
  const [stats, setStats] = useState<PuzzleStats>({
    rating: 1200, streak: 0, attempts: 0, solved: 0, percentage: 0, assignmentCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadedListKey, setLoadedListKey] = useState("");
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [current, setCurrent] = useState<PuzzleDetails | null>(null);
  const [position, setPosition] = useState<GameState | null>(null);
  const [playerMoves, setPlayerMoves] = useState<string[]>([]);
  const [selection, setSelection] = useState<Square | null>(null);
  const [promotionChoice, setPromotionChoice] = useState<"q" | "r" | "b" | "n">("q");
  const [feedback, setFeedback] = useState("");
  const [hintFrom, setHintFrom] = useState<Square | null>(null);
  const [solution, setSolution] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [hydratedKey, setHydratedKey] = useState("");
  const pendingRef = useRef(false);
  const timerStartedAt = useRef(0);
  const draftKey = scopedStorageKey("chess.puzzles.draft.v1", ownerKey);
  const ready = authStatus === "user" && hydratedKey === draftKey;
  const currentListKey = `${tab}|${page}|${theme}`;

  const legalMoves = useMemo(() => position ? getLegalMoves(position) : [], [position]);
  const promotionAvailable = selection !== null && legalMoves.some((move) =>
    move.from.row === selection.row && move.from.col === selection.col && move.promotion,
  );

  useEffect(() => {
    if (authStatus === "loading") return;
    const restored = loadState<Draft | null>(
      draftKey,
      null,
      (value): value is Draft | null => value === null || isDraft(value),
    );
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setDraft(restored);
      setSelectedId("");
      setCurrent(null);
      setPosition(null);
      setPlayerMoves([]);
      setFinished(false);
      if (restored) {
        setTab(restored.tab);
        setPage(restored.page);
        setTheme(restored.theme);
      }
      setHydratedKey(draftKey);
    });
    return () => { active = false; };
  }, [authStatus, draftKey]);

  const loadStats = useCallback(async () => {
    const response = await fetch("/api/puzzles/stats", { cache: "no-store" });
    if (!response.ok) throw new Error(await getError(response));
    const data = (await response.json()) as ApiResponse;
    const next = {
      rating: Number(data.rating ?? 1200),
      streak: Number(data.streak ?? 0),
      attempts: Number(data.attempts ?? 0),
      solved: Number(data.solved ?? 0),
      percentage: Number(data.percentage ?? 0),
      assignmentCount: Number(data.assignmentCount ?? 0),
    };
    setStats(next);
    setAssignmentCount(next.assignmentCount);
  }, []);

  const loadList = useCallback(async () => {
    if (authStatus !== "user" || !ready) return;
    setLoading(true);
    setLoadedListKey("");
    setError("");
    const params = new URLSearchParams({ tab, page: String(page) });
    if (tab === "theme" && theme) params.set("theme", theme);
    try {
      const response = await fetch(`/api/puzzles?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await getError(response));
      const data = (await response.json()) as ApiResponse;
      setPuzzles(data.puzzles ?? []);
      setAvailableThemes(data.themes ?? [...PUZZLE_THEMES]);
      setTotal(Number(data.total ?? 0));
      setTotalPages(Number(data.totalPages ?? 0));
      setPuzzleRating(Number(data.puzzleRating ?? 1200));
      setAssignmentCount(Number(data.assignmentCount ?? 0));
      await loadStats();
      setLoadedListKey(`${tab}|${page}|${theme}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить задачи.");
    } finally {
      setLoading(false);
    }
  }, [authStatus, ready, tab, page, theme, loadStats]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadList(); });
    return () => { active = false; };
  }, [loadList]);

  const openPuzzle = useCallback(async (id: string, restore?: Draft | null) => {
    setError("");
    setFeedback("");
    setHintFrom(null);
    setSolution([]);
    setFinished(false);
    setSelection(null);
    setCurrent(null);
    setPosition(null);
    try {
      const response = await fetch(`/api/puzzles/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await getError(response));
      const data = (await response.json()) as ApiResponse;
      if (!data.puzzle) throw new Error("Задача не найдена.");
      const initial = stateFromFen(data.puzzle.fen);
      if (!initial) throw new Error("Начальная позиция задачи повреждена.");
      setCurrent(data.puzzle);
      setSelectedId(id);
      const canRestore = restore?.puzzleId === id && Boolean(stateFromFen(restore.fen));
      setPosition(canRestore ? stateFromFen(restore.fen) : initial);
      setPlayerMoves(canRestore ? restore.moves : []);
      setElapsedMs(canRestore ? restore.elapsedMs : 0);
      setPromotionChoice("q");
      timerStartedAt.current = Date.now() - (canRestore ? restore.elapsedMs : 0);
      setDraft(canRestore ? restore : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось открыть задачу.");
    }
  }, []);

  useEffect(() => {
    if (!ready || loading || loadedListKey !== currentListKey || selectedId || !puzzles.length) return;
    const saved = draft && draft.tab === tab && draft.page === page && draft.theme === theme
      ? draft
      : null;
    const id = saved && puzzles.some((item) => item.id === saved.puzzleId)
      ? saved.puzzleId
      : puzzles[0].id;
    let active = true;
    queueMicrotask(() => { if (active) void openPuzzle(id, saved); });
    return () => { active = false; };
  }, [ready, loading, loadedListKey, currentListKey, selectedId, puzzles, draft, tab, page, theme, openPuzzle]);

  useEffect(() => {
    if (!current || !position || !ready || finished) return;
    const value: Draft = {
      puzzleId: current.id,
      tab,
      page,
      theme,
      fen: stateToFen(position),
      moves: playerMoves,
      elapsedMs: Math.max(elapsedMs, Date.now() - timerStartedAt.current),
    };
    saveNow(draftKey, value);
    setDraft(value);
  }, [current, position, playerMoves, elapsedMs, tab, page, theme, draftKey, ready, finished]);

  useEffect(() => {
    if (!current || finished) return;
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - timerStartedAt.current));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [current, finished]);

  async function submitAction(action: "move" | "hint" | "reveal", moves: string[]) {
    const response = await fetch(`/api/puzzles/${encodeURIComponent(current?.id ?? "")}/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        moves,
        time_ms: Math.min(3_600_000, Math.max(0, Date.now() - timerStartedAt.current)),
      }),
    });
    if (!response.ok) throw new Error(await getError(response));
    return await response.json() as ApiResponse;
  }

  function applyOpponentReply(state: GameState, moveUci: string | null | undefined): GameState {
    if (!moveUci) return state;
    const requested = uciToMove(moveUci);
    const move = requested && getLegalMoves(state).find((candidate) => moveToUci(candidate) === moveUci);
    const next = makeMove(state, move);
    if (!next) throw new Error("Ответный ход задачи некорректен.");
    return next;
  }

  async function clickSquare(row: number, col: number) {
    if (!position || !current || finished || pendingRef.current) return;
    const piece = position.board[row][col];
    if (!selection) {
      if (piece?.color === current.playerColor) setSelection({ row, col });
      return;
    }
    if (selection.row === row && selection.col === col) {
      setSelection(null);
      return;
    }
    if (piece?.color === current.playerColor) {
      setSelection({ row, col });
      return;
    }
    const move = legalMoves.find((candidate) =>
      candidate.from.row === selection.row &&
      candidate.from.col === selection.col &&
      candidate.to.row === row &&
      candidate.to.col === col,
    );
    if (!move) return;

    pendingRef.current = true;
    setSelection(null);
    setFeedback("");
    setHintFrom(null);
    const uci = move.promotion
      ? `${moveToUci(move).slice(0, 4)}${promotionChoice}`
      : moveToUci(move);
    const nextMoves = [...playerMoves, uci];
    try {
      const result = await submitAction("move", nextMoves);
      if (!result.correct) {
        setPlayerMoves(nextMoves);
        setSolution(result.solution ?? []);
        setFeedback("Неверный ход. Посмотрите решение или начните следующую задачу.");
        setFinished(true);
        const updatedStats = result.stats;
        if (updatedStats) {
          setStats((currentStats) => ({
            ...currentStats,
            ...updatedStats,
            percentage: updatedStats.attempts
              ? Math.round((updatedStats.solved / updatedStats.attempts) * 100)
              : 0,
          }));
        }
        removeState(draftKey);
        return;
      }

      const nextState = makeMove(position, move.promotion
        ? { ...move, promotion: PROMOTION_TYPES[promotionChoice] }
        : move);
      if (!nextState) throw new Error("Не удалось применить ход.");
      const updatedPosition = applyOpponentReply(nextState, result.opponentMove);
      setPosition(updatedPosition);
      setPlayerMoves(nextMoves);
      if (result.complete) {
        setFinished(true);
        setFeedback("Верно! Задача решена.");
        if (tab === "assigned") {
          setAssignmentCount((count) => Math.max(0, count - 1));
          setPuzzles((items) => items.filter((item) => item.id !== current.id));
          setTotal((value) => Math.max(0, value - 1));
        }
        const updatedStats = result.stats;
        if (updatedStats) {
          setStats((currentStats) => ({
            ...currentStats,
            ...updatedStats,
            percentage: updatedStats.attempts
              ? Math.round((updatedStats.solved / updatedStats.attempts) * 100)
              : 0,
          }));
        }
        removeState(draftKey);
      } else {
        setFeedback("Верно. Ответ соперника выполнен.");
      }
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : "Не удалось проверить ход.");
    } finally {
      pendingRef.current = false;
    }
  }

  async function requestHint() {
    if (!current || finished || pendingRef.current) return;
    pendingRef.current = true;
    setError("");
    try {
      const result = await submitAction("hint", playerMoves);
      setHintFrom(result.hintFrom ?? null);
      setFeedback(result.hintFrom ? `Подсказка: начните с ${squareName(result.hintFrom)}.` : "Ходов больше нет.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось получить подсказку.");
    } finally {
      pendingRef.current = false;
    }
  }

  async function revealSolution() {
    if (!current || finished || pendingRef.current) return;
    pendingRef.current = true;
    setError("");
    try {
      const result = await submitAction("reveal", playerMoves);
      setSolution(result.solution ?? []);
      setFinished(true);
      setFeedback("Решение показано. Попытка записана в прогресс.");
      const updatedStats = result.stats;
      if (updatedStats) {
        setStats((currentStats) => ({
          ...currentStats,
          ...updatedStats,
          percentage: updatedStats.attempts
            ? Math.round((updatedStats.solved / updatedStats.attempts) * 100)
            : 0,
        }));
      }
      removeState(draftKey);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось показать решение.");
    } finally {
      pendingRef.current = false;
    }
  }

  async function chooseTab(nextTab: Tab) {
    setTab(nextTab);
    setPage(1);
    setSelectedId("");
    setCurrent(null);
    setPosition(null);
    setPlayerMoves([]);
    setFinished(false);
    setDraft(null);
    setFeedback("");
    if (nextTab !== "theme") setTheme("");
  }

  function nextPuzzle() {
    if (!puzzles.length) return;
    const currentIndex = puzzles.findIndex((item) => item.id === selectedId);
    const next = puzzles[currentIndex + 1];
    if (next) {
      void openPuzzle(next.id);
      return;
    }
    if (page < totalPages) {
      setSelectedId("");
      setCurrent(null);
      setPage((value) => value + 1);
      return;
    }
    setFeedback("На этой странице больше нет задач.");
  }

  if (authStatus === "loading") {
    return <main className="puzzles-panel"><p aria-busy="true">{t("Проверка учётной записи…")}</p></main>;
  }
  if (authStatus === "guest") {
    return (
      <main className="puzzles-panel">
        <h2><LiaPuzzlePieceSolid aria-hidden="true" /> {t("Задачи")}</h2>
        <p>{t("Войдите, чтобы решать задачи, получать назначения и сохранять рейтинг.")}</p>
        <button type="button" onClick={() => openAuthModal("login")}>{t("Войти")}</button>
      </main>
    );
  }

  return (
    <main className="puzzles-panel puzzles-page">
      <h2><LiaPuzzlePieceSolid aria-hidden="true" /> {t("Задачи")}</h2>
      <div className="puzzle-stats" aria-label={t("Прогресс решения задач")}>
        <span>{t("Рейтинг")}: <strong>{stats.rating}</strong></span>
        <span>{t("Серия")}: <strong>{stats.streak}</strong></span>
        <span>{t("Решено")}: <strong>{stats.solved}/{stats.attempts}</strong> ({stats.percentage}%)</span>
        <span>{t("Назначено")}: <strong>{assignmentCount}</strong></span>
      </div>
      <div className="puzzle-tabs" role="tablist" aria-label={t("Подбор задач")}>
        <button type="button" role="tab" aria-selected={tab === "assigned"} onClick={() => void chooseTab("assigned")}>
          {t("Назначенные мне")} ({assignmentCount})
        </button>
        <button type="button" role="tab" aria-selected={tab === "rating"} onClick={() => void chooseTab("rating")}>
          {t("Подборка по рейтингу")} {puzzleRating}
        </button>
        <button type="button" role="tab" aria-selected={tab === "theme"} onClick={() => void chooseTab("theme")}>{t("По темам")}</button>
      </div>
      {tab === "theme" && <label className="puzzle-theme-filter">{t("Тема")}
        <select value={theme} onChange={(event) => {
          setTheme(event.target.value);
          setPage(1);
          setSelectedId("");
          setCurrent(null);
        }}>
          <option value="">{t("Все темы")}</option>
          {availableThemes.map((value) => <option key={value} value={value}>{t(value)}</option>)}
        </select>
      </label>}
      {error && <p className="admin-error" role="alert">{t(error)} <button type="button" onClick={() => void loadList()}>{t("Повторить")}</button></p>}
      {loading ? <p className="puzzle-skeleton" aria-busy="true">{t("Загрузка задач…")}</p> : (
        <div className="puzzle-workspace">
          <aside className="puzzle-list" aria-label={t("Список задач")}>
            <p>{t(`${total} задач`)}</p>
            {puzzles.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`puzzle-list-item${selectedId === item.id ? " active" : ""}`}
                onClick={() => void openPuzzle(item.id)}
              >
                <strong>{item.rating}</strong>
                <span>{item.themes.map((value) => t(value)).join(", ") || t("Без темы")}</span>
                {item.assignment_note && <small>{item.assignment_note}</small>}
                {item.due_at && <small>{t("Срок")}: {new Date(item.due_at).toLocaleDateString(
                  language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU",
                )}</small>}
              </button>
            ))}
            {!puzzles.length && <p>{t(tab === "assigned" ? "Активных назначений нет." : "Задачи не найдены.")}</p>}
            <div className="puzzle-pagination">
              <button type="button" aria-label={t("Предыдущая страница")} disabled={page <= 1} onClick={() => { setSelectedId(""); setCurrent(null); setPage((value) => value - 1); }}><LiaChevronLeftSolid /></button>
              <span>{page} / {Math.max(1, totalPages)}</span>
              <button type="button" aria-label={t("Следующая страница")} disabled={page >= totalPages} onClick={() => { setSelectedId(""); setCurrent(null); setPage((value) => value + 1); }}><LiaChevronRightSolid /></button>
            </div>
          </aside>
          <section className="puzzle-session" aria-label={t("Решение задачи")}>
            {!current || !position ? (
              <p>{t(puzzles.length ? "Загрузка задачи…" : "Выберите другой фильтр.")}</p>
            ) : (
              <>
                <div className="puzzle-session-heading">
                  <h3>{t("Задача")} {current.id}</h3>
                  <span>{t("Рейтинг")} {current.rating}</span>
                  <span>{Math.floor(elapsedMs / 60000)}:{String(Math.floor(elapsedMs / 1000) % 60).padStart(2, "0")}</span>
                </div>
                <p className="puzzle-status">{t("Найдите лучший ход за")} {t(current.playerColor === "white" ? "белых" : "чёрных")}.</p>
                <Board
                  game={position}
                  legalMoves={legalMoves}
                  selection={selection}
                  size={game.boardSize}
                  boardStyle={game.boardStyle}
                  coordinatesShown={game.coordinatesShown}
                  disabled={finished || Boolean(error)}
                  orientation={current.playerColor}
                  onSquareClick={(row, col) => void clickSquare(row, col)}
                />
                {promotionAvailable && <label>{t("Превращение пешки")}
                  <select value={promotionChoice} onChange={(event) => setPromotionChoice(event.target.value as "q" | "r" | "b" | "n")}>
                    <option value="q">{t("Ферзь")}</option><option value="r">{t("Ладья")}</option>
                    <option value="b">{t("Слон")}</option><option value="n">{t("Конь")}</option>
                  </select>
                </label>}
                <p className="puzzle-feedback" aria-live="polite">{t(feedback)}</p>
                {hintFrom && <p>{t("Подсказка")}: {t(`Подсказка: начните с ${squareName(hintFrom)}.`)}</p>}
                {solution.length > 0 && <p className="puzzle-solution">{t("Решение")}: {solution.join(" ")}</p>}
                <div className="puzzle-actions">
                  <button type="button" disabled={finished} onClick={() => void requestHint()}><LiaLightbulbSolid aria-hidden="true" /> {t("Подсказка")}</button>
                  <button type="button" disabled={finished} onClick={() => void revealSolution()}><LiaEyeSolid aria-hidden="true" /> {t("Показать решение")}</button>
                  <button type="button" disabled={!finished} onClick={nextPuzzle}><LiaCheckSolid aria-hidden="true" /> {t("Следующая задача")}</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
