"use client";

import { useEffect, useState } from "react";
import Board from "@/components/chess/Board";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { loadState, saveNow, scopedStorageKey } from "@/lib/storage";
import { createInitialState } from "@/lib/chess/board";
import { getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { GameState } from "@/lib/chess/types";
import { LiaHistorySolid, LiaPlaySolid } from "react-icons/lia";

type HistoryEntry = {
  id: number;
  result: "win" | "loss" | "draw";
  isVerified: boolean;
  fen: string;
  moves: string;
  createdAt: string;
  gameMode: "pvc" | "pvp" | "online" | "daily" | null;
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
  }

  return (
    <section className="tab-content active">
      <div className="game-history">
        <h2><LiaHistorySolid aria-hidden="true" /> История партий</h2>
        <div className="history-filters" aria-label="Фильтры истории партий">
          <label>Режим
            <select value={filters.mode} onChange={(event) => updateFilter("mode", event.target.value)}>
              <option value="">Все режимы</option>
              <option value="pvc">Против бота</option>
              <option value="pvp">На одном экране</option>
              <option value="online">Онлайн</option>
              <option value="daily">Дневной матч</option>
            </select>
          </label>
          <label>Результат
            <select value={filters.result} onChange={(event) => updateFilter("result", event.target.value)}>
              <option value="">Все результаты</option>
              <option value="win">Победы</option>
              <option value="loss">Поражения</option>
              <option value="draw">Ничьи</option>
            </select>
          </label>
          <label>Уровень соперника
            <select value={filters.opponentLevel} onChange={(event) => updateFilter("opponentLevel", event.target.value)}>
              <option value="">Любой уровень</option>
              {Array.from({ length: 20 }, (_, index) => index + 1).map((level) => (
                <option key={level} value={level}>{level}</option>
              ))}
            </select>
          </label>
          <label>Сортировка по дате
            <select value={filters.sort} onChange={(event) => updateFilter("sort", event.target.value as HistoryFilters["sort"])}>
              <option value="newest">Сначала новые</option>
              <option value="oldest">Сначала старые</option>
            </select>
          </label>
        </div>
        {copyFeedback && <p className="history-feedback" role="status">{copyFeedback}</p>}
        {!account ? <div className="no-games"><p>Войдите в аккаунт, чтобы загрузить историю партий.</p><button type="button" onClick={() => openAuthModal("login")}>Войти</button></div> : loading ? (
          <div className="history-skeleton" aria-label="Загрузка истории партий" aria-busy="true"><span /><span /><span /></div>
        ) : error ? (
          <div className="no-games" role="alert">{error}<button type="button" onClick={() => setRequestVersion((version) => version + 1)}>Повторить</button></div>
        ) : history.length ? history.map((entry) => (
          <article className="game-record" key={entry.id}>
            <div className="game-record-header"><span>Партия #{entry.id}</span><span>{new Date(entry.createdAt).toLocaleString("ru-RU")}</span></div>
            <span className={`game-record-result ${entry.result}`}>{entry.result === "win" ? "Победа" : entry.result === "loss" ? "Поражение" : "Ничья"}</span>
            {!entry.isVerified && <p>Локальный результат не подтверждён сервером; Elo не изменён.</p>}
            <p>{entry.gameMode === null
              ? "Классика / Архив"
              : entry.gameMode === "daily"
                ? "Дневной матч"
                : entry.gameMode === "online"
                  ? "Онлайн"
                  : entry.gameMode === "pvp"
                    ? "Партия на одном экране"
                    : `Против бота${entry.opponentLevel ? ` · уровень ${entry.opponentLevel}` : ""}`}</p>
            {entry.gameMode !== "pvc" && entry.opponentLevel !== null && <p>Уровень соперника: {entry.opponentLevel}</p>}
            <p className="game-record-moves">{entry.moves}</p>
            <div className="history-record-actions">
              <button type="button" onClick={() => replay(entry)}><LiaPlaySolid aria-hidden="true" /> Просмотреть партию</button>
              <button type="button" onClick={() => void copyValue(entry.fen, "FEN")}>Копировать FEN</button>
              <button type="button" onClick={() => void copyValue(entry.moves, "Ходы")}>Копировать ходы</button>
            </div>
          </article>
        )) : <div className="no-games">Нет партий.</div>}
        {account && !loading && !error && totalPages > 1 && (
          <nav className="history-pagination" aria-label="Страницы истории">
            <button type="button" disabled={filters.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Предыдущая</button>
            <span>Страница {filters.page} из {totalPages}</span>
            <button type="button" disabled={filters.page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Следующая</button>
          </nav>
        )}
        {states.length > 0 && (
          <div className="history-replay">
            <h3>Просмотр партии #{gameId}</h3>
            <Board game={states[index]} legalMoves={getLegalMoves(states[index])} selection={null} size="small" boardStyle="default" boardId="history-replay-board" coordinatesShown disabled onSquareClick={() => undefined} />
            <p>{moves[index - 1] ?? "Начальная позиция"}</p>
            <div className="button-row">
              <button disabled={index === 0} onClick={() => setIndex((current) => Math.max(0, current - 1))}>Назад</button>
              <button disabled={index >= states.length - 1} onClick={() => setIndex((current) => Math.min(states.length - 1, current + 1))}>Вперёд</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
