"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  LiaCheckCircleSolid,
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

type FilterStatus = "pending" | "approved" | "all";
type StatusCounts = { pending: number; approved: number; all: number };

const EMPTY_PROFILES: ModeratedProfile[] = [];

export default function ProfileModerationPanel() {
  const { t, language } = useLanguage();
  const [profiles, setProfiles] = useState<ModeratedProfile[]>(EMPTY_PROFILES);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("pending");
  const [counts, setCounts] = useState<StatusCounts>({ pending: 0, approved: 0, all: 0 });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/profiles?page=${page}&status=${statusFilter}`, {
        cache: "no-store",
      });
      const data = await response.json() as {
        profiles?: ModeratedProfile[];
        totalPages?: number;
        counts?: StatusCounts;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить фото профилей.");
      setProfiles(data.profiles ?? []);
      setTotalPages(data.totalPages ?? 0);
      if (data.counts) setCounts(data.counts);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить фото профилей.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadProfiles();
    });
    return () => {
      active = false;
    };
  }, [loadProfiles]);

  async function decide(profile: ModeratedProfile, decision: "approve" | "reject") {
    setBusyId(profile.id);
    setError("");
    setStatusMessage("");
    try {
      const response = await fetch("/api/admin/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: profile.id, decision }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось изменить статус фото.");
      setStatusMessage(
        decision === "approve"
          ? `${t("Фото пользователя")} ${profile.username} ${t("одобрено.")}`
          : `${t("Фото пользователя")} ${profile.username} ${t("отклонено и удалено.")}`,
      );
      await loadProfiles();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить статус фото.");
    } finally {
      setBusyId(null);
    }
  }

  function switchFilter(next: FilterStatus) {
    setStatusFilter(next);
    setPage(1);
    setStatusMessage("");
  }

  return (
    <section className="panel profile-moderation">
      <div className="admin-section-header">
        <h2>{t("Проверка профилей")}</h2>
        <div className="admin-tabs" role="tablist" aria-label={t("Фильтр профилей")}>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "pending"}
            className={`admin-tab${statusFilter === "pending" ? " active" : ""}`}
            onClick={() => switchFilter("pending")}
          >
            {t("Ожидают проверки")} ({counts.pending})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "approved"}
            className={`admin-tab${statusFilter === "approved" ? " active" : ""}`}
            onClick={() => switchFilter("approved")}
          >
            {t("Одобренные")} ({counts.approved})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "all"}
            className={`admin-tab${statusFilter === "all" ? " active" : ""}`}
            onClick={() => switchFilter("all")}
          >
            {t("Все")} ({counts.all})
          </button>
        </div>
      </div>

      {statusMessage && <p className="admin-success" role="status">{statusMessage}</p>}
      {error && (
        <p className="admin-error" role="alert">
          {t(error)} <button type="button" onClick={() => void loadProfiles()}>{t("Повторить загрузку")}</button>
        </p>
      )}

      {loading ? (
        <p className="puzzle-skeleton" aria-busy="true">{t("Загрузка фото профилей…")}</p>
      ) : profiles.length ? (
        <div className="profile-moderation-list profile-moderation-grid">
          {profiles.map((profile) => {
            const isApproved = profile.avatarStatus === "approved";
            return (
              <article className="profile-moderation-card" key={profile.id}>
                <Image
                  src={profile.avatarData}
                  alt={`${t("Фото профиля")} ${profile.username}`}
                  width={96}
                  height={96}
                  unoptimized
                />
                <div className="profile-moderation-details">
                  <div className="profile-moderation-title-row">
                    <h3>{profile.display_name || profile.username}</h3>
                    <span className={`admin-status-pill ${isApproved ? "ok" : "pending"}`}>
                      {isApproved ? t("Одобрено") : t("На проверке")}
                    </span>
                  </div>
                  <p>{t("Ник")}: <strong>{profile.username}</strong> · ID: {profile.id}</p>
                  {(profile.country || profile.about) && (
                    <p>
                      {profile.country ? `${t("Страна")}: ${profile.country}` : ""}
                      {profile.country && profile.about ? " · " : ""}
                      {profile.about ? `${t("О себе")}: ${profile.about}` : ""}
                    </p>
                  )}
                  {profile.avatarUpdatedAt && (
                    <p className="appearance-muted">
                      {t("Обновлено")}: {new Date(profile.avatarUpdatedAt).toLocaleString(language === "kz" ? "kk-KZ" : language === "en" ? "en-US" : "ru-RU")}
                    </p>
                  )}
                </div>
                <div className="profile-moderation-actions">
                  {isApproved ? (
                    <span className="admin-approved-badge">
                      <LiaCheckCircleSolid aria-hidden="true" /> {t("Проверено")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void decide(profile, "approve")}
                    >
                      <LiaCheckSolid aria-hidden="true" /> {t("Одобрить фото")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="danger"
                    disabled={busyId !== null}
                    onClick={() => void decide(profile, "reject")}
                  >
                    <LiaTimesSolid aria-hidden="true" /> {t("Отклонить / удалить")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="appearance-muted">
          {statusFilter === "pending"
            ? t("Новых фото на проверку нет.")
            : t("Профили в этой категории не найдены.")}
        </p>
      )}

      {totalPages > 1 && (
        <div className="puzzle-pagination">
          <button type="button" aria-label={t("Предыдущая страница")} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
            <LiaChevronLeftSolid aria-hidden="true" />
          </button>
          <span>{t(`Страница ${page} из ${Math.max(1, totalPages)}`)}</span>
          <button type="button" aria-label={t("Следующая страница")} disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
            <LiaChevronRightSolid aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}