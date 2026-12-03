"use client";

import { useEffect, useState } from "react";
import { LiaInfoSolid, LiaChessBoardSolid } from "react-icons/lia";
import { PIECE_SETS, type PieceSetDefinition } from "@/lib/pieces/sets";
import { useLanguage } from "@/components/LanguageProvider";

type NewsItem = { id: string; title: string; body: string; publishedAt: string };

export default function AboutPanel() {
  const { t, language } = useLanguage();
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsError, setNewsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/news?page=1", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { news?: NewsItem[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить новости.");
        if (!controller.signal.aborted) setNews(data.news ?? []);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setNewsError(cause instanceof Error ? cause.message : "Не удалось загрузить новости.");
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <section id="about" className="tab-content active">
      <div className="about">
        <h2><LiaInfoSolid aria-hidden="true" /> {t("О программе")}</h2>
        <p>{t("Добро пожаловать в")} <strong>Chess Master</strong> — {t("шахматный сайт для игры и развития рейтинга.")}</p>
        <h3><LiaChessBoardSolid aria-hidden="true" /> {t("Возможности:")}</h3>
        <ul>
          <li>{t("Легальные ходы, шах, мат, пат и рокировка.")}</li>
          <li>{t("Игра против компьютера с несколькими уровнями сложности.")}</li>
          <li>{t("История ходов, отмена хода и таблица лидеров.")}</li>
          <li>{t("Регистрация, профиль и сохранение Elo.")}</li>
        </ul>
        <section className="about-news" aria-labelledby="about-news-title">
          <h3 id="about-news-title">{t("Новости")}</h3>
          {newsError ? (
            <p className="profile-feedback error" role="alert">{t(newsError)}</p>
          ) : news.length ? (
            <ul className="news-list">
              {news.map((item) => (
                <li key={item.id}>
                  <article>
                    <h4>{item.title}</h4>
                    <time dateTime={item.publishedAt}>
                      {new Date(item.publishedAt).toLocaleDateString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU")}
                    </time>
                    <p>{item.body}</p>
                  </article>
                </li>
              ))}
            </ul>
          ) : <p>{t("Новости пока не опубликованы.")}</p>}
        </section>
        <section className="about-piece-licenses" aria-labelledby="piece-licenses-title">
          <h3 id="piece-licenses-title">{t("Лицензии наборов фигур")}</h3>
          <ul>
            {PIECE_SETS.map((pieceSet: PieceSetDefinition) => (
              <li key={pieceSet.id}>
                <strong>{pieceSet.name}</strong> — {pieceSet.authorUrl ? (
                  <a href={pieceSet.authorUrl} target="_blank" rel="noreferrer">{pieceSet.author}</a>
                ) : pieceSet.author}.{" "}
                <a href={pieceSet.source} target="_blank" rel="noreferrer">{t("Источник")}</a>
                {" · "}
                <a href={pieceSet.licenseUrl} target="_blank" rel="noreferrer">{pieceSet.license}</a>
              </li>
            ))}
          </ul>
          <p>{t("Полные тексты лицензий и условия атрибуции находятся в")} <a href="/pieces/CREDITS.md">{t("списке лицензий и авторства")}</a>.</p>
        </section>
      </div>
    </section>
  );
}
