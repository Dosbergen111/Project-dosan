"use client";

import { useEffect, useRef, useState } from "react";
import Board from "@/components/chess/Board";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { loadState, saveNow, scopedStorageKey } from "@/lib/storage";
import { createInitialState } from "@/lib/chess/board";
import { getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { GameState } from "@/lib/chess/types";
import { LiaHistorySolid, LiaPlaySolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type HistoryEntry = {
  id: number;
  result: "win" | "loss" | "draw";
  isVerified: boolean;
  fen: string;
  moves: string;
  createdAt: string;
  gameMode: "pvc" | "pvp" | "online" | "daily" | null;
  isDailyMatch?: boolean;
  playerColor: "white" | "black" | null;
  opponentLevel: number | null;
};

type HistoryFilters = {
  page: number;
  mode: string;
  result: string;
  opponentLevel: string;
  sort: "newest" | "oldest";
};

const DEFAULT_FILTERS: HistoryFilters = {
  page: 1,
  mode: "",
  result: "",
  opponentLevel: "",
  sort: "newest",
};

function isHistoryFilters(value: unknown): value is HistoryFilters {
  if (typeof value !== "object" || value === null) return false;
  const filters = value as Partial<HistoryFilters>;
  return typeof filters.page === "number" && Number.isInteger(filters.page) && filters.page >= 1 &&
    (filters.mode === "" || filters.mode === "pvc" || filters.mode === "pvp" ||
      filters.mode === "online" || filters.mode === "daily") &&
    (filters.result === "" || filters.result === "win" ||
      filters.result === "loss" || filters.result === "draw") &&
    typeof filters.opponentLevel === "string" &&
    (filters.opponentLevel === "" ||
      (Number.isInteger(Number(filters.opponentLevel)) && Number(filters.opponentLevel) >= 1 && Number(filters.opponentLevel) <= 20)) &&
    (filters.sort === "newest" || filters.sort === "oldest");
}

export default function HistoryPanel() {
  const { account, authStatus } = useAuth();
  const { t, language } = useLanguage();
  const ownerKey = useOwnerKey();
  const { open: openAuthModal } = useAuthModal();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loadFailure, setLoadFailure] = useState<{ key: string; message: string } | null>(null);
  const [loadedRequest, setLoadedRequest] = useState("");
  const [requestVersion, setRequestVersion] = useState(0);
  const [filters, setFilters] = useState<HistoryFilters>(DEFAULT_FILTERS);
  const [filtersOwner, setFiltersOwner] = useState("");
  const [totalPages, setTotalPages] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [states, setStates] = useState<GameState[]>([]);
  const [moves, setMoves] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [gameId, setGameId] = useState<number | null>(null);
  const cardRefs = useRef(new Map<number, HTMLElement>());
  const accountId = account?.id;
  const historyFiltersKey = scopedStorageKey("chess.history-filters.v1", ownerKey);
  const requestKey = accountId
    ? `${accountId}:${filters.page}:${filters.mode}:${filters.result}:${filters.opponentLevel}:${filters.sort}:${requestVersion}`
    : "";
  const loading = Boolean(accountId && (filtersOwner !== ownerKey || loadedRequest !== requestKey));
  const error = loadFailure?.key === requestKey ? loadFailure.message : "";

  useEffect(() => {
    if (authStatus === "loading") return;
    const saved = loadState(historyFiltersKey, DEFAULT_FILTERS, isHistoryFilters);
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setFilters(saved);
      setFiltersOwner(ownerKey);
    });
    return () => {
      active = false;
    };
  }, [authStatus, historyFiltersKey, ownerKey]);

  useEffect(() => {
    if (authStatus !== "loading" && filtersOwner === ownerKey) {
      saveNow(historyFiltersKey, filters);
    }
  }, [authStatus, filters, filtersOwner, historyFiltersKey, ownerKey]);

  useEffect(() => {
    if (authStatus === "loading" || !accountId || filtersOwner !== ownerKey) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(filters.page),
      sort: filters.sort,
    });
    if (filters.mode) params.set("mode", filters.mode);
    if (filters.result) params.set("result", filters.result);
    if (filters.opponentLevel) params.set("opponent_level", filters.opponentLevel);
    void fetch(`/api/history?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as {
          games?: HistoryEntry[];
          totalPages?: number;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error ?? "Ошибка загрузки истории.");
        setHistory(data.games ?? []);
        setTotalPages(data.totalPages ?? 0);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadFailure({
            key: requestKey,
            message: cause instanceof Error ? cause.message : "Не удалось загрузить историю партий.",
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedRequest(requestKey);
      });
    return () => controller.abort();
  }, [accountId, authStatus, filters, filtersOwner, ownerKey, requestKey]);

  function updateFilter<K extends keyof Omit<HistoryFilters, "page">>(
      key: K,
      value: HistoryFilters[K],
  ) {
      setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  }

  async function copyValue(value: string, label: string) {
      try {
        await navigator.clipboard.writeText(value);
        setCopyFeedback(`${label} скопирован.`);
      } catch (cause) {
        console.error("Could not copy game data:", cause);
        setCopyFeedback("Не удалось скопировать данные партии.");
      }
  }

  function replay(entry: HistoryEntry) {
    const replayStates = [createInitialState()];
    const replayMoves: string[] = [];
    let position = replayStates[0];
    for (const token of entry.moves.split(/[\s,]+/).filter(Boolean)) {
      const match = token.match(/^([a-h][1-8])-?([a-h][1-8])([qrbn])?$/i);
      if (!match) continue;
      const square = (name: string) => ({ row: 8 - Number(name[1]), col: name.charCodeAt(0) - 97 });
      const from = square(match[1].toLowerCase());
      const to = square(match[2].toLowerCase());
      const legal = getLegalMoves(position).find((candidate) => candidate.from.row === from.row && candidate.from.col === from.col && candidate.to.row === to.row && candidate.to.col === to.col);
      if (!legal) break;
      const next = makeMove(position, { ...legal, promotion: match[3] ? ({ q: "queen", r: "rook", b: "bishop", n: "knight" } as const)[match[3].toLowerCase() as "q" | "r" | "b" | "n"] : legal.promotion });
      if (!next) break;
      position = next;
      replayMoves.push(token);
      replayStates.push(position);
    }
    setStates(replayStates);
    setMoves(replayMoves);
    setIndex(replayStates.length - 1);
    setGameId(entry.id);
    window.requestAnimationFrame(() => {
      cardRefs.current.get(entry.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  return (
    <section className="tab-content active">
      <div className="game-history">
        <h2><LiaHistorySolid aria-hidden="true" /> {t("История партий")}</h2>
        <div className="history-filters" aria-label={t("Фильтры истории партий")}>
          <label>{t("Режим")}
            <select value={filters.mode} onChange={(event) => updateFilter("mode", event.target.value)}>
              <option value="">{t("Все режимы")}</option>
              <option value="pvc">{t("Против бота")}</option>
              <option value="pvp">{t("На одном экране")}</option>
              <option value="online">{t("Онлайн")}</option>
              <option value="daily">{t("Дневной матч")}</option>
            </select>
          </label>
          <label>{t("Результат")}
            <select value={filters.result} onChange={(event) => updateFilter("result", event.target.value)}>
              <option value="">{t("Все результаты")}</option>
              <option value="win">{t("Победы")}</option>
              <option value="loss">{t("Поражения")}</option>
              <option value="draw">{t("Ничьи")}</option>
            </select>
          </label>
          <label>{t("Уровень соперника")}
            <select value={filters.opponentLevel} onChange={(event) => updateFilter("opponentLevel", event.target.value)}>
              <option value="">{t("Любой уровень")}</option>
              {Array.from({ length: 20 }, (_, index) => index + 1).map((level) => (
                <option key={level} value={level}>{level}</option>
              ))}
            </select>
          </label>
          <label>{t("Сортировка по дате")}
            <select value={filters.sort} onChange={(event) => updateFilter("sort", event.target.value as HistoryFilters["sort"])}>
              <option value="newest">{t("Сначала новые")}</option>
              <option value="oldest">{t("Сначала старые")}</option>
            </select>
          </label>
        </div>
        {copyFeedback && <p className="history-feedback" role="status">{copyFeedback}</p>}
        {!account ? <div className="no-games"><p>{t("Войдите в аккаунт, чтобы загрузить историю партий.")}</p><button type="button" onClick={() => openAuthModal("login")}>{t("Войти")}</button></div> : loading ? (
          <div className="history-skeleton" aria-label={t("Загрузка истории партий")} aria-busy="true"><span /><span /><span /></div>
        ) : error ? (
          <div className="no-games" role="alert">{t(error)}<button type="button" onClick={() => setRequestVersion((version) => version + 1)}>{t("Повторить")}</button></div>
        ) : history.length ? history.map((entry) => {
          const moveCount = entry.moves.split(/[\s,]+/).filter(Boolean).length;
          const active = gameId === entry.id && states.length > 0;
          const modeLabel = entry.isDailyMatch || entry.gameMode === "daily"
            ? t("Дневной матч")
            : entry.gameMode === "online"
              ? t("Онлайн")
              : entry.gameMode === "pvp"
                ? t("Партия на одном экране")
                : entry.gameMode === null
                  ? t("Классика / Архив")
                  : `${t("Против бота")}${entry.opponentLevel ? ` · ${t("уровень")} ${entry.opponentLevel}` : ""}`;
          return (
          <article className={`game-record${active ? " active" : ""}`} key={entry.id} ref={(node) => {
            if (node) cardRefs.current.set(entry.id, node);
            else cardRefs.current.delete(entry.id);
          }}>
            <div className="game-record-header"><span>{t("Партия")} #{entry.id}</span><span>{new Date(entry.createdAt).toLocaleString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU")}</span></div>
            <p>{modeLabel} · {t(entry.playerColor === "white" ? "Белые" : entry.playerColor === "black" ? "Чёрные" : "Цвет не указан")} · {t("Ходов")}: {moveCount}</p>
            <span className={`game-record-result ${entry.result}`}>{t(entry.result === "win" ? "Победа" : entry.result === "loss" ? "Поражение" : "Ничья")}</span>
            {!entry.isVerified && <p>{t("Локальный результат не подтверждён сервером; Elo не изменён.")}</p>}
            {entry.gameMode !== "pvc" && entry.opponentLevel !== null && <p>{t("Уровень соперника")}: {entry.opponentLevel}</p>}
            <p className="game-record-moves">{entry.moves}</p>
            <div className="history-record-actions">
              <button type="button" aria-expanded={active} onClick={() => active ? (setGameId(null), setStates([])) : replay(entry)}>
                <LiaPlaySolid aria-hidden="true" /> {t(active ? "Скрыть партию" : "Просмотреть партию")}
              </button>
              <button type="button" onClick={() => void copyValue(entry.fen, "FEN")}>{t("Копировать FEN")}</button>
              <button type="button" onClick={() => void copyValue(entry.moves, t("Ходы"))}>{t("Копировать ходы")}</button>
            </div>
            {active && (
              <div className="history-replay">
                <h3>{t("Просмотр партии")} #{gameId}</h3>
                <Board game={states[index]} legalMoves={getLegalMoves(states[index])} selection={null} size="small" boardStyle="default" boardId="history-replay-board" coordinatesShown disabled onSquareClick={() => undefined} />
                <p>{moves[index - 1] ? `${t("Ход")}: ${moves[index - 1]}` : t("Начальная позиция")}</p>
                <div className="button-row">
                  <button disabled={index === 0} onClick={() => setIndex((current) => Math.max(0, current - 1))}>{t("Назад")}</button>
                  <button disabled={index >= states.length - 1} onClick={() => setIndex((current) => Math.min(states.length - 1, current + 1))}>{t("Вперёд")}</button>
                </div>
              </div>
            )}
          </article>
          );
        }) : <div className="no-games">{t("Нет партий.")}</div>}
        {account && !loading && !error && totalPages > 1 && (
          <nav className="history-pagination" aria-label={t("Страницы истории")}>
            <button type="button" disabled={filters.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>{t("Предыдущая")}</button>
            <span>{t(`Страница ${filters.page} из ${totalPages}`)}</span>
            <button type="button" disabled={filters.page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>{t("Следующая")}</button>
          </nav>
        )}
      </div>
    </section>
  );
}
