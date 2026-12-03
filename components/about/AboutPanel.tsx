"use client";

import { useEffect, useState } from "react";
import { LiaInfoSolid, LiaChessBoardSolid } from "react-icons/lia";
import { PIECE_SETS, type PieceSetDefinition } from "@/lib/pieces/sets";

type NewsItem = { id: string; title: string; body: string; publishedAt: string };

export default function AboutPanel() {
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
        <h2><LiaInfoSolid aria-hidden="true" /> О программе</h2>
        <p>Добро пожаловать в <strong>Chess Master</strong> — шахматный сайт для игры и развития рейтинга.</p>
        <h3><LiaChessBoardSolid aria-hidden="true" /> Возможности:</h3>
        <ul>
          <li>Легальные ходы, шах, мат, пат и рокировка.</li>
          <li>Игра против компьютера с несколькими уровнями сложности.</li>
          <li>История ходов, отмена хода и таблица лидеров.</li>
          <li>Регистрация, профиль и сохранение Elo.</li>
        </ul>
        <section className="about-news" aria-labelledby="about-news-title">
          <h3 id="about-news-title">Новости</h3>
          {newsError ? (
            <p className="profile-feedback error" role="alert">{newsError}</p>
          ) : news.length ? (
            <ul className="news-list">
              {news.map((item) => (
                <li key={item.id}>
                  <article>
                    <h4>{item.title}</h4>
                    <time dateTime={item.publishedAt}>
                      {new Date(item.publishedAt).toLocaleDateString("ru-RU")}
                    </time>
                    <p>{item.body}</p>
                  </article>
                </li>
              ))}
            </ul>
          ) : <p>Новости пока не опубликованы.</p>}
        </section>
        <section className="about-piece-licenses" aria-labelledby="piece-licenses-title">
          <h3 id="piece-licenses-title">Лицензии наборов фигур</h3>
          <ul>
            {PIECE_SETS.map((pieceSet: PieceSetDefinition) => (
              <li key={pieceSet.id}>
                <strong>{pieceSet.name}</strong> — {pieceSet.authorUrl ? (
                  <a href={pieceSet.authorUrl} target="_blank" rel="noreferrer">{pieceSet.author}</a>
                ) : pieceSet.author}.{" "}
                <a href={pieceSet.source} target="_blank" rel="noreferrer">Источник</a>
                {" · "}
                <a href={pieceSet.licenseUrl} target="_blank" rel="noreferrer">{pieceSet.license}</a>
              </li>
            ))}
          </ul>
          <p>Полные тексты лицензий и условия атрибуции находятся в <a href="/pieces/CREDITS.md">списке лицензий и авторства</a>.</p>
        </section>
      </div>
    </section>
  );
}
