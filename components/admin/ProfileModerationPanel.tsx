"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  LiaCheckSolid,
  LiaChevronLeftSolid,
  LiaChevronRightSolid,
  LiaTimesSolid,
} from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type ModeratedProfile = {
  id: number;
  username: string;
  display_name: string | null;
  country: string | null;
  about: string | null;
  avatarData: string;
  avatarStatus: "pending" | "approved" | "rejected";
  avatarUpdatedAt: string | null;
};

const EMPTY_PROFILES: ModeratedProfile[] = [];

export default function ProfileModerationPanel() {
  const { t, language } = useLanguage();
  const [profiles, setProfiles] = useState<ModeratedProfile[]>(EMPTY_PROFILES);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/profiles?page=${page}`, { cache: "no-store" });
      const data = await response.json() as {
        profiles?: ModeratedProfile[];
        totalPages?: number;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить фото профилей.");
      setProfiles(data.profiles ?? []);
      setTotalPages(data.totalPages ?? 0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить фото профилей.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadProfiles();
    });
    return () => {
      active = false;
    };
  }, [loadProfiles]);

  async function decide(userId: number, decision: "approve" | "reject") {
    setBusyId(userId);
    setError("");
    try {
      const response = await fetch("/api/admin/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, decision }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось изменить статус фото.");
      await loadProfiles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить статус фото.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel profile-moderation">
      <h2>{t("Проверка профилей")}</h2>
      {error && (
        <p className="admin-error" role="alert">
          {t(error)} <button type="button" onClick={() => void loadProfiles()}>{t("Повторить загрузку")}</button>
        </p>
      )}
      {loading ? (
        <p className="puzzle-skeleton" aria-busy="true">{t("Загрузка фото профилей…")}</p>
      ) : profiles.length ? (
        <div className="profile-moderation-list">
          {profiles.map((profile) => (
            <article className="profile-moderation-card" key={profile.id}>
              <Image
                src={profile.avatarData}
                alt={`${t("Фото профиля")} ${profile.username}`}
                width={128}
                height={128}
                unoptimized
              />
              <div className="profile-moderation-details">
                <h3>{profile.display_name || profile.username}</h3>
                <p>{t("Имя пользователя")}: {profile.username}</p>
                <p>{t("Страна")}: {profile.country || t("Не указана")}</p>
                <p>{t("О себе")}: {profile.about || t("Не указано")}</p>
                <p>{t("Статус фото")}: {t(profile.avatarStatus === "pending" ? "На проверке" : profile.avatarStatus === "approved" ? "Одобрено" : "Отклонено")}</p>
                {profile.avatarUpdatedAt && (
                  <p>{t("Обновлено")}: {new Date(profile.avatarUpdatedAt).toLocaleString(language === "kz" ? "kk-KZ" : language === "en" ? "en-US" : "ru-RU")}</p>
                )}
              </div>
              <div className="profile-moderation-actions">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(profile.id, "approve")}
                >
                  <LiaCheckSolid aria-hidden="true" /> {t("Одобрить фото")}
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busyId !== null}
                  onClick={() => void decide(profile.id, "reject")}
                >
                  <LiaTimesSolid aria-hidden="true" /> {t("Отклонить / удалить фото")}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p>{t("Профили с загруженными фото не найдены.")}</p>
      )}
      <div className="puzzle-pagination">
        <button type="button" aria-label={t("Предыдущая страница")} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
          <LiaChevronLeftSolid aria-hidden="true" />
        </button>
        <span>{t(`Страница ${page} из ${Math.max(1, totalPages)}`)}</span>
        <button type="button" aria-label={t("Следующая страница")} disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
          <LiaChevronRightSolid aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
