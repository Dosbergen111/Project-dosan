"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Board from "@/components/chess/Board";
import { useGame } from "@/components/chess/GameProvider";
import { moveToUci } from "@/lib/chess/moves";
import { getLegalMoves, makeMove } from "@/lib/chess/rules";
import type { GameState, Square } from "@/lib/chess/types";
import { PUZZLE_THEMES, validatePuzzlePosition } from "@/lib/puzzles";
import {
  LiaCheckSolid,
  LiaChevronLeftSolid,
  LiaChevronRightSolid,
  LiaDownloadSolid,
  LiaEditSolid,
  LiaFileUploadSolid,
  LiaPlusSolid,
  LiaSearchSolid,
  LiaTimesSolid,
  LiaTrashSolid,
} from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type PuzzleRow = {
  id: string;
  fen: string;
  moves: string;
  rating: number;
  themes: string[];
  source: "lichess" | "admin";
  is_active: boolean;
  created_at: string;
};
type AdminUser = { id: number; username: string };
type Assignment = {
  id: number;
  puzzle_id: string;
  user_id: number;
  username: string;
  note: string | null;
  due_at: string | null;
  status: "pending" | "solved" | "skipped";
  created_at: string;
};
type ListResponse<T> = {
  puzzles?: T[];
  assignments?: T[];
  themes?: string[];
  page?: number;
  total?: number;
  totalPages?: number;
  error?: string;
};
type Preview = { position: GameState | null; error: string };

const EMPTY_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

async function responseError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error ?? "Запрос не выполнен.";
  } catch {
    return "Запрос не выполнен.";
  }
}

function makePreview(fen: string, movesText: string): Preview {
  const start = validatePuzzlePosition(fen);
  if (!start) return { position: null, error: "Проверьте корректность FEN." };
  const moves = movesText.trim() ? movesText.trim().split(/\s+/) : [];
  let position = start;
  for (let index = 0; index < moves.length; index += 1) {
    const move = getLegalMoves(position).find((candidate) => moveToUci(candidate) === moves[index]);
    if (!move) return { position, error: `Ход ${index + 1} (${moves[index]}) нелегален.` };
    const next = makeMove(position, move);
    if (!next) return { position, error: `Не удалось применить ход ${index + 1}.` };
    position = next;
  }
  return { position, error: "" };
}

export default function PuzzleAdminPanel() {
  const { language, t } = useLanguage();
  const game = useGame();
  const [puzzles, setPuzzles] = useState<PuzzleRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [totalPuzzles, setTotalPuzzles] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [minRating, setMinRating] = useState("");
  const [maxRating, setMaxRating] = useState("");
  const [filterTheme, setFilterTheme] = useState("");
  const [themeOptions, setThemeOptions] = useState<string[]>([...PUZZLE_THEMES]);
  const [filterSource, setFilterSource] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [puzzleId, setPuzzleId] = useState("admin-new");
  const [fen, setFen] = useState(EMPTY_FEN);
  const [moves, setMoves] = useState("");
  const [rating, setRating] = useState("1200");
  const [themes, setThemes] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [selection, setSelection] = useState<Square | null>(null);
  const [promotionChoice, setPromotionChoice] = useState<"q" | "r" | "b" | "n">("q");
  const preview = useMemo(() => makePreview(fen, moves), [fen, moves]);
  const legalMoves = useMemo(
    () => preview.position ? getLegalMoves(preview.position) : [],
    [preview.position],
  );

  const [csvText, setCsvText] = useState("");
  const [csvResult, setCsvResult] = useState<{ valid: number; inserted: number; errors: { line: number; message: string }[] } | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const [userSearch, setUserSearch] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  const [assignmentNote, setAssignmentNote] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentPages, setAssignmentPages] = useState(0);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const [assignmentUserFilter, setAssignmentUserFilter] = useState("");

  const loadPuzzles = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page) });
    if (search.trim()) params.set("q", search.trim());
    if (minRating) params.set("rating_min", minRating);
    if (maxRating) params.set("rating_max", maxRating);
    if (filterTheme) params.set("theme", filterTheme);
    if (filterSource) params.set("source", filterSource);
    if (filterActive) params.set("active", filterActive);
    try {
      const response = await fetch(`/api/admin/puzzles?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as ListResponse<PuzzleRow>;
      setPuzzles((data.puzzles as PuzzleRow[] | undefined) ?? []);
      setTotalPages(Number(data.totalPages ?? 0));
      setTotalPuzzles(Number(data.total ?? 0));
      const availableThemes = (data.themes as string[] | undefined) ?? [];
      setThemeOptions([...new Set([...PUZZLE_THEMES, ...availableThemes])]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить задачи.");
    } finally {
      setLoading(false);
    }
  }, [page, search, minRating, maxRating, filterTheme, filterSource, filterActive]);

  const loadAssignments = useCallback(async () => {
    setAssignmentLoading(true);
    setAssignmentError("");
    const params = new URLSearchParams({ page: String(assignmentPage) });
    if (assignmentUserFilter) params.set("user_id", assignmentUserFilter);
    try {
      const response = await fetch(`/api/admin/puzzles/assignments?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as ListResponse<Assignment>;
      setAssignments((data.assignments as Assignment[] | undefined) ?? []);
      setAssignmentPages(Number(data.totalPages ?? 0));
    } catch (cause) {
      setAssignmentError(cause instanceof Error ? cause.message : "Не удалось загрузить назначения.");
    } finally {
      setAssignmentLoading(false);
    }
  }, [assignmentPage, assignmentUserFilter]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadPuzzles(); });
    return () => { active = false; };
  }, [loadPuzzles]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadAssignments(); });
    return () => { active = false; };
  }, [loadAssignments]);

  function resetForm() {
    setEditingId(null);
    setPuzzleId(`admin-${Math.random().toString(36).slice(2, 10)}`);
    setFen(EMPTY_FEN);
    setMoves("");
    setRating("1200");
    setThemes([]);
    setIsActive(true);
    setSelection(null);
    setPromotionChoice("q");
  }

  async function editPuzzle(id: string) {
    setError("");
    try {
      const response = await fetch(`/api/admin/puzzles/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as { puzzle: PuzzleRow };
      setEditingId(id);
      setPuzzleId(data.puzzle.id);
      setFen(data.puzzle.fen);
      setMoves(data.puzzle.moves);
      setRating(String(data.puzzle.rating));
      setThemes(data.puzzle.themes);
      setIsActive(data.puzzle.is_active);
      setSelection(null);
      setPromotionChoice("q");
      setMessage(`Задача ${id} загружена для редактирования.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить задачу.");
    }
  }

  async function savePuzzle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const numericRating = Number(rating);
    if (!Number.isSafeInteger(numericRating)) {
      setError("Рейтинг должен быть целым числом.");
      return;
    }
    const payload = {
      id: puzzleId.trim(),
      fen: fen.trim(),
      moves: moves.trim(),
      rating: numericRating,
      themes,
      isActive,
    };
    try {
      const response = await fetch(
        editingId ? `/api/admin/puzzles/${encodeURIComponent(editingId)}` : "/api/admin/puzzles",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: jsonBody(payload),
        },
      );
      if (!response.ok) throw new Error(await responseError(response));
      setMessage(editingId ? "Изменения сохранены." : "Задача создана.");
      resetForm();
      await loadPuzzles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить задачу.");
    }
  }

  async function deactivatePuzzle(id: string) {
    if (!window.confirm(t(`Деактивировать задачу ${id}?`))) return;
    setError("");
    try {
      const response = await fetch(`/api/admin/puzzles/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await responseError(response));
      setMessage(`Задача ${id} деактивирована.`);
      await loadPuzzles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось деактивировать задачу.");
    }
  }

  function clickBoardSquare(row: number, col: number) {
    if (!preview.position || preview.error) return;
    const piece = preview.position.board[row][col];
    if (!selection) {
      if (piece?.color === preview.position.turn) setSelection({ row, col });
      return;
    }
    if (selection.row === row && selection.col === col) {
      setSelection(null);
      return;
    }
    if (piece?.color === preview.position.turn) {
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
    const uci = move.promotion
      ? `${moveToUci(move).slice(0, 4)}${promotionChoice}`
      : moveToUci(move);
    setMoves((current) => `${current.trim()} ${uci}`.trim());
    setSelection(null);
  }

  function toggleId(id: string) {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id]);
  }

  async function exportSelected() {
    setError("");
    if (!selectedIds.length) {
      setError("Выберите задачи для экспорта.");
      return;
    }
    try {
      const response = await fetch("/api/admin/puzzles/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonBody({ ids: selectedIds }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "puzzles.csv";
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(`Экспортировано задач: ${selectedIds.length}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось экспортировать задачи.");
    }
  }

  async function processCsv(dryRun: boolean) {
    setCsvBusy(true);
    setError("");
    setCsvResult(null);
    try {
      const response = await fetch("/api/admin/puzzles/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonBody({ csvText, dryRun }),
      });
      const data = (await response.json()) as {
        valid?: number;
        inserted?: number;
        errors?: { line: number; message: string }[];
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Не удалось обработать CSV.");
      setCsvResult({ valid: data.valid ?? 0, inserted: data.inserted ?? 0, errors: data.errors ?? [] });
      setMessage(dryRun ? "Сухой прогон завершён." : `Импортировано задач: ${data.inserted ?? 0}.`);
      if (!dryRun) await loadPuzzles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось обработать CSV.");
    } finally {
      setCsvBusy(false);
    }
  }

  async function searchUsers() {
    if (userSearch.trim().length < 2) {
      setUsers([]);
      return;
    }
    try {
      const response = await fetch(`/api/admin/puzzles/users?q=${encodeURIComponent(userSearch.trim())}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const data = (await response.json()) as { users: AdminUser[] };
      setUsers(data.users);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось найти пользователей.");
    }
  }

  async function createAssignments() {
    setError("");
    if (!selectedIds.length || !selectedUsers.length) {
      setError("Выберите хотя бы одну задачу и одного пользователя.");
      return;
    }
    try {
      const response = await fetch("/api/admin/puzzles/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonBody({
          puzzleIds: selectedIds,
          userIds: selectedUsers,
          note: assignmentNote,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        }),
      });
      const data = (await response.json()) as { created?: number; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось создать назначения.");
      setMessage(`Создано назначений: ${data.created ?? 0}.`);
      setSelectedUsers([]);
      setAssignmentNote("");
      setDueAt("");
      await loadAssignments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось создать назначения.");
    }
  }

  async function revokeAssignment(id: number) {
    setAssignmentError("");
    try {
      const response = await fetch(`/api/admin/puzzles/assignments/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await responseError(response));
      setMessage(`Назначение ${id} отозвано.`);
      await loadAssignments();
    } catch (cause) {
      setAssignmentError(cause instanceof Error ? cause.message : "Не удалось отозвать назначение.");
    }
  }

  const assignmentRows = assignments as Assignment[];
  const puzzleRows = puzzles as PuzzleRow[];
  const promotionAvailable = selection !== null && legalMoves.some((move) =>
    move.from.row === selection.row && move.from.col === selection.col && move.promotion,
  );

  return (
    <main className="admin-container page-content puzzle-admin">
      <section className="panel">
        <h2>{t("Управление задачами")}</h2>
        {error && <p className="admin-error" role="alert">{t(error)}</p>}
        {message && <p className="admin-success" role="status">{t(message)}</p>}

        <form className="puzzle-admin-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); void loadPuzzles(); }}>
          <label>{t("Поиск")}
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("ID или FEN")} />
          </label>
          <label>{t("Рейтинг от")}
            <input type="number" min={100} max={4000} value={minRating} onChange={(event) => setMinRating(event.target.value)} />
          </label>
          <label>{t("до")}
            <input type="number" min={100} max={4000} value={maxRating} onChange={(event) => setMaxRating(event.target.value)} />
          </label>
          <label>{t("Тема")}
            <select value={filterTheme} onChange={(event) => setFilterTheme(event.target.value)}>
              <option value="">{t("Все")}</option>
              {themeOptions.map((theme) => <option key={theme} value={theme}>{t(theme)}</option>)}
            </select>
          </label>
          <label>{t("Источник")}
            <select value={filterSource} onChange={(event) => setFilterSource(event.target.value)}>
              <option value="">{t("Все")}</option><option value="lichess">Lichess</option><option value="admin">{t("Админ")}</option>
            </select>
          </label>
          <label>{t("Статус")}
            <select value={filterActive} onChange={(event) => setFilterActive(event.target.value)}>
              <option value="">{t("Все")}</option><option value="true">{t("Активные")}</option><option value="false">{t("Неактивные")}</option>
            </select>
          </label>
          <button type="submit"><LiaSearchSolid aria-hidden="true" /> {t("Применить")}</button>
          <button type="button" onClick={resetForm}><LiaPlusSolid aria-hidden="true" /> {t("Новая задача")}</button>
        </form>

        <div className="puzzle-admin-actions">
          <button type="button" onClick={() => void exportSelected()}><LiaDownloadSolid aria-hidden="true" /> {t("Экспорт выбранных")}</button>
          <span>{t("Выбрано")}: {selectedIds.length}</span>
        </div>
        {loading ? (
          <p aria-busy="true" className="puzzle-skeleton">{t("Загрузка задач…")}</p>
        ) : error ? (
          <button type="button" onClick={() => void loadPuzzles()}>{t("Повторить загрузку")}</button>
        ) : (
          <>
            <div className="table-scroll">
              <table>
                <thead><tr>
                  <th><input type="checkbox" aria-label={t("Выбрать текущую страницу")} checked={puzzleRows.length > 0 && puzzleRows.every((item) => selectedIds.includes(item.id))} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...new Set([...current, ...puzzleRows.map((item) => item.id)])] : current.filter((id) => !puzzleRows.some((item) => item.id === id)))} /></th>
                  <th>ID</th><th>{t("Рейтинг")}</th><th>{t("Темы")}</th><th>{t("Источник")}</th><th>{t("Статус")}</th><th>{t("Действия")}</th>
                </tr></thead>
                <tbody>
                  {puzzleRows.map((item) => (
                    <tr key={item.id}>
                      <td><input type="checkbox" aria-label={t(`Выбрать задачу ${item.id}`)} checked={selectedIds.includes(item.id)} onChange={() => toggleId(item.id)} /></td>
                      <td>{item.id}</td><td>{item.rating}</td><td>{item.themes.map((theme) => t(theme)).join(", ")}</td>
                      <td>{item.source === "admin" ? t("Админ") : "Lichess"}</td><td>{t(item.is_active ? "Активна" : "Неактивна")}</td>
                      <td className="puzzle-admin-row-actions">
                        <button type="button" aria-label={t(`Изменить ${item.id}`)} onClick={() => void editPuzzle(item.id)}><LiaEditSolid /></button>
                        {item.is_active && <button type="button" aria-label={t(`Деактивировать ${item.id}`)} onClick={() => void deactivatePuzzle(item.id)}><LiaTrashSolid /></button>}
                      </td>
                    </tr>
                  ))}
                  {!puzzleRows.length && <tr><td colSpan={7}>{t("Задачи не найдены.")}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="puzzle-pagination">
              <span>{t(`Всего задач: ${totalPuzzles}`)}</span>
              <button type="button" aria-label={t("Предыдущая страница")} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><LiaChevronLeftSolid /></button>
              <span>{t(`Страница ${page} из ${Math.max(1, totalPages)}`)}</span>
              <button type="button" aria-label={t("Следующая страница")} disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}><LiaChevronRightSolid /></button>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <h2>{editingId ? `${t("Изменение задачи")} ${editingId}` : t("Создание задачи")}</h2>
        <form className="puzzle-edit-form" onSubmit={(event) => void savePuzzle(event)}>
          <div className="puzzle-editor-layout">
            <div className="puzzle-editor-position">
              <label>FEN
                <textarea value={fen} onChange={(event) => { setFen(event.target.value); setMoves(""); setSelection(null); }} required rows={2} />
              </label>
              <p className={preview.error ? "admin-error" : "puzzle-preview-note"} role={preview.error ? "alert" : undefined}>
                {t(preview.error || "Доска показывает позицию после уже введённых ходов.")}
              </p>
              {preview.position && <Board
                game={preview.position}
                legalMoves={legalMoves}
                selection={selection}
                size={game.boardSize}
                boardStyle={game.boardStyle}
                coordinatesShown={game.coordinatesShown}
                disabled={Boolean(preview.error)}
                onSquareClick={clickBoardSquare}
              />}
              {promotionAvailable && <label>{t("Превращение пешки")}
                <select value={promotionChoice} onChange={(event) => setPromotionChoice(event.target.value as "q" | "r" | "b" | "n")}>
                  <option value="q">{t("Ферзь")}</option><option value="r">{t("Ладья")}</option>
                  <option value="b">{t("Слон")}</option><option value="n">{t("Конь")}</option>
                </select>
              </label>}
              <label>{t("Решение UCI (включая первый ход соперника)")}
                <textarea value={moves} onChange={(event) => setMoves(event.target.value)} rows={3} placeholder="e7e5 e2e4" />
              </label>
            </div>
            <div className="puzzle-editor-settings">
              <label>{t("ID задачи")}
                <input value={puzzleId} disabled={Boolean(editingId)} onChange={(event) => setPuzzleId(event.target.value)} required maxLength={64} />
              </label>
              <label>{t("Рейтинг")}
                <input type="number" min={100} max={4000} step={1} value={rating} onChange={(event) => setRating(event.target.value)} required />
              </label>
              <fieldset>
                <legend>{t("Темы")}</legend>
                <div className="puzzle-theme-options">
                  {[...new Set([...PUZZLE_THEMES, ...themes])].map((theme) => (
                    <label key={theme}>
                      <input type="checkbox" checked={themes.includes(theme)} onChange={(event) => setThemes((current) => event.target.checked ? [...current, theme] : current.filter((value) => value !== theme))} />
                      {t(theme)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="puzzle-active-toggle"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} /> {t("Активна")}</label>
              <div className="puzzle-editor-assignment">
                <h3>{t("Назначение задач")}</h3>
                <p>{t(`Выбрано задач: ${selectedIds.length}`)}</p>
                <div className="puzzle-admin-actions">
                  <input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder={t("Поиск пользователя")} aria-label={t("Поиск по username")} />
                  <button type="button" onClick={() => void searchUsers()}><LiaSearchSolid aria-hidden="true" /> {t("Найти")}</button>
                  <span>{t(`Выбрано пользователей: ${selectedUsers.length}`)}</span>
                </div>
                <div className="puzzle-user-results">
                  {users.map((user) => <label key={user.id}>
                    <input type="checkbox" checked={selectedUsers.includes(user.id)} onChange={(event) => setSelectedUsers((current) => event.target.checked ? [...current, user.id] : current.filter((id) => id !== user.id))} />
                    {user.username}
                  </label>)}
                </div>
                <div className="puzzle-admin-actions">
                  <label>{t("Примечание")} <input value={assignmentNote} onChange={(event) => setAssignmentNote(event.target.value)} maxLength={500} /></label>
                  <label>{t("Срок")} <input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
                  <button type="button" onClick={() => void createAssignments()}>{t("Назначить выбранные")}</button>
                </div>
              </div>
              <div className="puzzle-admin-actions">
                <button type="submit" disabled={Boolean(preview.error)}><LiaCheckSolid aria-hidden="true" /> {t(editingId ? "Сохранить" : "Создать задачу")}</button>
                {editingId && <button type="button" onClick={resetForm}><LiaTimesSolid aria-hidden="true" /> {t("Отмена")}</button>}
              </div>
            </div>
          </div>
        </form>
      </section>

      <section className="panel">
        <h2><LiaFileUploadSolid aria-hidden="true" /> {t("Массовый импорт CSV")}</h2>
        <p>{t("Формат: PuzzleId,FEN,Moves,Rating,Themes. Темы перечисляются через пробел.")}</p>
        <label>{t("CSV-файл")}
          <input type="file" accept=".csv,text/csv" onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size > 1_000_000) {
              setError("Размер CSV не должен превышать 1 МБ.");
              return;
            }
            void file.text().then((text) => {
              setCsvText(text);
              setCsvResult(null);
            }).catch(() => setError("Не удалось прочитать CSV-файл."));
          }} />
        </label>
        <textarea value={csvText} onChange={(event) => { setCsvText(event.target.value); setCsvResult(null); }} rows={5} aria-label={t("Содержимое CSV")} />
        <div className="puzzle-admin-actions">
          <button type="button" disabled={!csvText || csvBusy} onClick={() => void processCsv(true)}>{t("Сухой прогон")}</button>
          <button type="button" disabled={!csvText || csvBusy || !csvResult} onClick={() => void processCsv(false)}>{t("Импортировать")}</button>
          {csvBusy && <span aria-busy="true">{t("Обработка…")}</span>}
        </div>
        {csvResult && <div role="status">
          <p>{t(`Корректных строк: ${csvResult.valid}; добавлено: ${csvResult.inserted}; ошибок: ${csvResult.errors.length}.`)}</p>
          {csvResult.errors.length > 0 && <ul className="puzzle-import-errors">{csvResult.errors.map((item, index) => <li key={`${item.line}-${index}`}>{t(`Строка ${item.line}:`)} {t(item.message)}</li>)}</ul>}
        </div>}
      </section>

      <section className="panel">
        <h2>{t("Назначения задач")}</h2>
        <div className="puzzle-admin-actions">
          <label>{t("Статус назначений пользователя")}
            <select value={assignmentUserFilter} onChange={(event) => setAssignmentUserFilter(event.target.value)}>
              <option value="">{t("Все пользователи")}</option>
              {users.map((user) => <option key={user.id} value={String(user.id)}>{user.username}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => { setAssignmentPage(1); void loadAssignments(); }}>{t("Показать")}</button>
        </div>
        {assignmentError && <p className="admin-error" role="alert">{t(assignmentError)} <button type="button" onClick={() => void loadAssignments()}>{t("Повторить")}</button></p>}
        {assignmentLoading ? <p aria-busy="true" className="puzzle-skeleton">{t("Загрузка назначений…")}</p> : (
          <>
            <div className="table-scroll">
              <table>
                <thead><tr><th>ID</th><th>{t("Задача")}</th><th>{t("Пользователь")}</th><th>{t("Статус")}</th><th>{t("Примечание")}</th><th>{t("Срок")}</th><th>{t("Действия")}</th></tr></thead>
                <tbody>
                  {assignmentRows.map((assignment) => <tr key={assignment.id}>
                    <td>{assignment.id}</td><td>{assignment.puzzle_id}</td><td>{assignment.username}</td><td>{t(assignment.status)}</td>
                    <td>{assignment.note ?? "—"}</td><td>{assignment.due_at ? new Date(assignment.due_at).toLocaleString(language === "kz" ? "kk-KZ" : language === "en" ? "en-US" : "ru-RU") : "—"}</td>
                    <td>{assignment.status === "pending" && <button type="button" aria-label={`${t("Отозвать назначение")} ${assignment.id}`} onClick={() => void revokeAssignment(assignment.id)}><LiaTrashSolid /></button>}</td>
                  </tr>)}
                  {!assignmentRows.length && <tr><td colSpan={7}>{t("Назначения не найдены.")}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="puzzle-pagination">
              <button type="button" disabled={assignmentPage <= 1} aria-label={t("Предыдущая страница назначений")} onClick={() => setAssignmentPage((value) => value - 1)}><LiaChevronLeftSolid /></button>
              <span>{t(`Страница ${assignmentPage} из ${Math.max(1, assignmentPages)}`)}</span>
              <button type="button" disabled={assignmentPage >= assignmentPages} aria-label={t("Следующая страница назначений")} onClick={() => setAssignmentPage((value) => value + 1)}><LiaChevronRightSolid /></button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
