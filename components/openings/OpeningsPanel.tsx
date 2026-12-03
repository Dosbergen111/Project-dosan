"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Board from "@/components/chess/Board";
import { stateFromFen } from "@/lib/chess/board";
import { LiaBookOpenSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type Opening = {
  id: string;
  eco: string;
  name: string;
  pgn: string;
  uci: string;
  epd: string;
};

type OpeningResponse = {
  openings: Opening[];
  page: number;
  totalPages: number;
  total: number;
  error?: string;
};

export default function OpeningsPanel() {
  const { t } = useLanguage();
  const [queryInput, setQueryInput] = useState("");
  const [ecoInput, setEcoInput] = useState("");
  const [query, setQuery] = useState("");
  const [eco, setEco] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<OpeningResponse | null>(null);
  const [selected, setSelected] = useState<Opening | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (query) params.set("q", query);
    if (eco) params.set("eco", eco);
    void fetch(`/api/openings?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as OpeningResponse;
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить дебюты.");
        if (controller.signal.aborted) return;
        setResult(data);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Не удалось загрузить дебюты.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [eco, page, query]);

  const position = useMemo(
    () => selected ? stateFromFen(selected.epd) : null,
    [selected],
  );

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setQuery(queryInput.trim());
    setEco(ecoInput.trim().toUpperCase());
    setPage(1);
    setSelected(null);
  }

  return (
    <section className="openings-page">
      <header className="openings-heading">
        <h2><LiaBookOpenSolid aria-hidden="true" /> {t("Дебюты")}</h2>
        <p>{t("Ищите дебюты по названию или коду ECO.")}</p>
      </header>

      <form className="openings-search" onSubmit={search}>
        <label>
          {t("Название")}
          <input
            type="search"
            value={queryInput}
            maxLength={100}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder={t("Например, Sicilian Defense")}
          />
        </label>
        <label>
          ECO
          <input
            value={ecoInput}
            maxLength={3}
            onChange={(event) => setEcoInput(event.target.value)}
            placeholder={t("C20 или C")}
            pattern="[A-Ea-e]([0-9]{2})?"
          />
        </label>
        <button type="submit">{t("Найти")}</button>
      </form>

      {error && <p className="profile-feedback error" role="alert">{t(error)}</p>}
      <div className="openings-layout">
        <div className="openings-list-column">
          <p aria-live="polite">
            {loading ? t("Загрузка…") : t(`${result?.total ?? 0} дебютов`)}
          </p>
          <ul className="openings-list">
            {result?.openings.map((opening) => (
              <li key={opening.id}>
                <button
                  type="button"
                  className={selected?.id === opening.id ? "opening-selected" : ""}
                  aria-pressed={selected?.id === opening.id}
                  onClick={() => setSelected(opening)}
                >
                  <span>{opening.eco}</span>
                  <strong>{opening.name}</strong>
                </button>
              </li>
            ))}
          </ul>
          {result && result.totalPages > 1 && (
            <nav className="openings-pagination" aria-label={t("Страницы дебютов")}>
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current - 1);
                }}
              >
                {t("Назад")}
              </button>
              <span>{result.page} / {result.totalPages}</span>
              <button
                type="button"
                disabled={page >= result.totalPages || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((current) => current + 1);
                }}
              >
                {t("Следующая")}
              </button>
            </nav>
          )}
        </div>

        <section className="opening-detail" aria-live="polite">
          {selected ? (
            <>
              <h3>{selected.name}</h3>
              <p className="opening-eco">ECO {selected.eco}</p>
              {position ? (
                <Board
                  game={position}
                  legalMoves={[]}
                  selection={null}
                  size="medium"
                  boardStyle="default"
                  coordinatesShown={true}
                  disabled={true}
                  onSquareClick={() => undefined}
                />
              ) : (
                <p className="profile-feedback error" role="alert">
                  {t("Позиция дебюта некорректна.")}
                </p>
              )}
              <h4>{t("Ходы")}</h4>
              <p className="opening-pgn">{selected.pgn}</p>
              <p className="opening-uci"><strong>UCI:</strong> {selected.uci}</p>
            </>
          ) : (
            <p>{t("Выберите дебют, чтобы увидеть позицию и последовательность ходов.")}</p>
          )}
        </section>
      </div>
    </section>
  );
}
