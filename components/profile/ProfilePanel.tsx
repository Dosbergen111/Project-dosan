"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { useAuth } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useLanguage } from "@/components/LanguageProvider";
import type { Language } from "@/lib/i18n/translations";
import { PROFILE_COUNTRIES } from "@/lib/profile-countries";
import {
  LiaBookOpenSolid,
  LiaCameraSolid,
  LiaCalendarSolid,
  LiaChessBoardSolid,
  LiaCrownSolid,
  LiaHistorySolid,
  LiaIdCardSolid,
  LiaPuzzlePieceSolid,
  LiaTrophySolid,
  LiaUserCircleSolid,
} from "react-icons/lia";

type Achievement = {
  code: string;
  title: string;
  description: string;
  icon: string;
  goal: number;
  earnedAt: string | null;
};

type SavedGame = {
  id: number;
  result: "win" | "loss" | "draw";
  isVerified: boolean;
  createdAt: string;
  gameMode: "pvc" | "pvp" | "online" | "daily" | null;
  playerColor: "white" | "black" | null;
  opponentLevel: number | null;
};

type ProfileData = {
  id: number;
  username: string;
  display_name: string | null;
  country: string | null;
  about: string | null;
  avatarData: string | null;
  avatarStatus: "none" | "pending" | "approved" | "rejected";
  avatarUpdatedAt: string | null;
  elo: number;
  energy: number;
  league: string;
  is_premium: boolean;
  createdAt: string | null;
  rank: number | string;
  stats: {
    played: number;
    wins: number;
    draws: number;
    losses: number;
    winRatePct: number;
    modes: { pvc: number; daily: number; online: number };
  };
  games: SavedGame[];
};

const MAX_AVATAR_BYTES = 150 * 1024;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

function blobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("Не удалось обработать фото."));
    reader.onerror = () => reject(new Error("Не удалось прочитать фото."));
    reader.readAsDataURL(blob);
  });
}

async function compressAvatar(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Выберите изображение PNG, JPG или WebP.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Исходное фото должно быть меньше 10 МБ.");
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Не удалось обработать фото.");
    const side = Math.min(image.width, image.height);
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );

    for (const type of ["image/webp", "image/jpeg"]) {
      for (const quality of [0.86, 0.76, 0.66, 0.56, 0.46, 0.36]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, type, quality),
        );
        if (blob?.type === type && blob.size <= MAX_AVATAR_BYTES) {
          return blobAsDataUrl(blob);
        }
      }
    }
    throw new Error("Не удалось сжать фото до 150 КБ.");
  } finally {
    image.close();
  }
}

function initials(displayName: string | null, username: string): string {
  const words = (displayName || username).trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0].toLocaleUpperCase("ru-RU")).join("");
}

function dateLabel(value: string | null, language: Language, t: (source: string) => string): string {
  if (!value) return t("Не указана");
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? t("Не указана")
    : date.toLocaleDateString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
}

function resultLabel(result: SavedGame["result"], t: (source: string) => string): string {
  return t(result === "win" ? "Победа" : result === "loss" ? "Поражение" : "Ничья");
}

export default function ProfilePanel() {
  const { t, language } = useLanguage();
  const { account, isSessionLoading } = useAuth();
  const { open: openAuthModal } = useAuthModal();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [country, setCountry] = useState("");
  const [about, setAbout] = useState("");
  const avatarInput = useRef<HTMLInputElement>(null);
  const [retry, setRetry] = useState(0);
  const [loadFailure, setLoadFailure] = useState<{ key: string; message: string } | null>(null);
  const [loadedRequest, setLoadedRequest] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const [notice, setNotice] = useState("");
  const accountId = account?.id;
  const requestKey = accountId ? `${accountId}:${retry}` : "";
  const loading = Boolean(accountId && loadedRequest !== requestKey);
  const loadError = loadFailure?.key === requestKey ? loadFailure.message : "";
  const [saveError, setSaveError] = useState("");
  const [achievementData, setAchievementData] = useState<{
    userId: number;
    items: Achievement[];
  } | null>(null);
  const [achievementsError, setAchievementsError] = useState<{
    userId: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    void fetch("/api/achievements", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as { achievements?: Achievement[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить достижения.");
        if (!controller.signal.aborted) {
          setAchievementData({ userId: accountId, items: data.achievements ?? [] });
          setAchievementsError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setAchievementsError({
            userId: accountId,
            message: cause instanceof Error ? cause.message : "Не удалось загрузить достижения.",
          });
        }
      });
    return () => controller.abort();
  }, [accountId]);
  const achievements = achievementData && achievementData.userId === accountId
    ? achievementData.items
    : [];
  const achievementsErrorMessage = achievementsError && achievementsError.userId === accountId
    ? achievementsError.message
    : "";

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();

    void Promise.all([
      fetch("/api/profile", { cache: "no-store", signal: controller.signal }),
      fetch("/api/profile/avatar", { cache: "no-store", signal: controller.signal }),
    ])
      .then(async ([response, avatarResponse]) => {
        const data = await response.json() as Omit<ProfileData, "avatarData"> & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить профиль.");
        const avatar = await avatarResponse.json() as {
          avatarData?: string | null;
          avatarStatus?: ProfileData["avatarStatus"];
          avatarUpdatedAt?: string | null;
          error?: string;
        };
        if (!avatarResponse.ok) throw new Error(avatar.error ?? "Не удалось загрузить фото профиля.");
        if (controller.signal.aborted) return;
        setProfile({
          ...data,
          avatarData: avatar.avatarData ?? null,
          avatarStatus: avatar.avatarStatus ?? "none",
          avatarUpdatedAt: avatar.avatarUpdatedAt ?? null,
        });
        setDisplayName(data.display_name ?? "");
        setCountry(data.country ?? "");
        setAbout(data.about ?? "");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadFailure({
            key: requestKey,
            message: cause instanceof Error ? cause.message : "Не удалось загрузить профиль.",
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedRequest(requestKey);
      });

    return () => controller.abort();
  }, [accountId, requestKey]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice("");
    setSaveError("");
    try {
      const response = await fetch("/api/profile/update", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, country, about }),
      });
      const data = await response.json() as {
        profile?: { displayName: string | null; country: string | null; about: string | null };
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить профиль.");
      const updatedProfile = data.profile;
      if (!updatedProfile) throw new Error("Сервер не подтвердил сохранение профиля.");
      setProfile((current) => current ? {
        ...current,
        display_name: updatedProfile.displayName,
        country: updatedProfile.country,
        about: updatedProfile.about,
      } : current);
      setNotice(t("Профиль сохранён."));
    } catch (cause) {
      setSaveError(t(cause instanceof Error ? cause.message : "Не удалось сохранить профиль."));
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError("");
    try {
      const avatarData = await compressAvatar(file);
      setAvatarPreview(avatarData);
      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarData }),
      });
      const data = await response.json() as {
        avatarData?: string | null;
        avatarStatus?: ProfileData["avatarStatus"];
        avatarUpdatedAt?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Не удалось обновить фото профиля.");
      setProfile((current) => current ? {
        ...current,
        avatarData: data.avatarData ?? null,
        avatarStatus: data.avatarStatus ?? "pending",
        avatarUpdatedAt: data.avatarUpdatedAt ?? null,
      } : current);
      setAvatarPreview(null);
      setNotice(t("Фото отправлено на проверку."));
    } catch (cause) {
      setAvatarError(t(cause instanceof Error ? cause.message : "Не удалось обновить фото профиля."));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function deleteAvatar() {
    if (avatarBusy || !profile?.avatarData) return;
    setAvatarBusy(true);
    setAvatarError("");
    try {
      const response = await fetch("/api/profile/avatar", { method: "DELETE" });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось удалить фото профиля.");
      setProfile((current) => current ? {
        ...current,
        avatarData: null,
        avatarStatus: "none",
        avatarUpdatedAt: new Date().toISOString(),
      } : current);
      setAvatarPreview(null);
      setNotice(t("Фото профиля удалено."));
    } catch (cause) {
      setAvatarError(t(cause instanceof Error ? cause.message : "Не удалось удалить фото профиля."));
    } finally {
      setAvatarBusy(false);
    }
  }

  if (isSessionLoading || (accountId && loading)) {
    return (
      <section className="profile-page" aria-label={t("Загрузка профиля")} aria-busy="true">
        <div className="profile-skeleton-card"><span /><span /><span /><span /></div>
        <div className="profile-skeleton-card"><span /><span /><span /></div>
      </section>
    );
  }

  if (!account) {
    return (
      <section className="profile-page">
        <div className="profile-card profile-empty">
          <h2><LiaIdCardSolid aria-hidden="true" /> {t("Профиль")}</h2>
          <p>{t("Войдите в аккаунт, чтобы посмотреть профиль.")}</p>
          <button type="button" onClick={() => openAuthModal("login")}>{t("Войти")}</button>
        </div>
      </section>
    );
  }

  if (loadError && profile?.id !== account?.id) {
    return (
      <section className="profile-page">
        <div className="profile-card profile-empty" role="alert">
          <p>{t(loadError)}</p>
          <button type="button" onClick={() => setRetry((count) => count + 1)}>{t("Повторить")}</button>
        </div>
      </section>
    );
  }
  if (!profile || profile.id !== account?.id) return null;
  const avatarStatusLabel = profile.avatarStatus === "pending"
    ? t("На проверке")
    : profile.avatarStatus === "approved"
      ? t("Одобрено")
      : profile.avatarStatus === "rejected"
        ? t("Отклонено")
        : t("Фото не загружено");

  return (
    <section className="profile-page">
      <header className="profile-heading">
        <h2><LiaIdCardSolid aria-hidden="true" /> {t("Профиль")}</h2>
      </header>

      <div className="profile-overview profile-card">
        <div className="profile-avatar">
          {profile.avatarData
            ? <Image src={profile.avatarData} alt={t("Фото профиля")} width={76} height={76} unoptimized />
            : <span aria-hidden="true">{initials(profile.display_name, profile.username)}</span>}
        </div>
        <div className="profile-identity">
          <h3>{profile.display_name || profile.username}</h3>
          <p><LiaUserCircleSolid aria-hidden="true" /> {profile.username}</p>
          <p>{profile.country || t("Страна не указана")}</p>
        </div>
        <div className="profile-premium">
          {profile.is_premium ? <><LiaCrownSolid aria-hidden="true" /> Premium</> : t("Обычный аккаунт")}
        </div>
      </div>

      <section className="profile-card profile-avatar-settings">
        <h3>{t("Фото профиля")}</h3>
        <p>{t("Статус фото")}: {avatarStatusLabel}</p>
        {avatarError && <p className="profile-feedback error" role="alert">{t(avatarError)}</p>}
        {avatarPreview && (
          <div className="profile-avatar-preview">
            <Image src={avatarPreview} alt={t("Предпросмотр фото профиля")} width={76} height={76} unoptimized />
            <span>{t("Предпросмотр фото")}</span>
          </div>
        )}
        <div className="profile-avatar-upload">
          <input
            ref={avatarInput}
            id="profile-avatar-file"
            className="profile-avatar-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={avatarBusy}
            aria-label={t("Загрузить фото PNG, JPG или WebP")}
            onChange={(event) => void uploadAvatar(event)}
          />
          <button type="button" className="profile-upload-button" disabled={avatarBusy} onClick={() => avatarInput.current?.click()}>
            <LiaCameraSolid aria-hidden="true" />
            {avatarBusy ? t("Обработка фото…") : t("Выбрать фото")}
          </button>
        </div>
        {profile.avatarData && (
          <button type="button" disabled={avatarBusy} onClick={() => void deleteAvatar()}>
            {avatarBusy ? t("Обработка фото…") : t("Удалить фото")}
          </button>
        )}
        {avatarBusy && <span aria-live="polite">{t("Обработка фото…")}</span>}
      </section>

      {saveError && <p className="profile-feedback error" role="alert">{t(saveError)}</p>}
      {notice && <p className="profile-feedback" role="status">{notice}</p>}

      <div className="profile-info-grid">
        <div className="profile-card">
          <h3>{t("Данные игрока")}</h3>
          <dl className="profile-details">
            <div><dt>Elo</dt><dd>{profile.elo}</dd></div>
            <div><dt>{t("Энергия")}</dt><dd>{profile.is_premium ? "∞" : profile.energy}</dd></div>
            <div><dt>{t("Лига")}</dt><dd>{profile.league}</dd></div>
            <div><dt>Premium</dt><dd>{t(profile.is_premium ? "Да" : "Нет")}</dd></div>
            <div><dt>{t("Место в рейтинге")}</dt><dd>#{profile.rank}</dd></div>
            <div><dt>{t("Дата регистрации")}</dt><dd>{dateLabel(profile.createdAt, language, t)}</dd></div>
            <div><dt>{t("О себе")}</dt><dd>{profile.about || t("Не указано")}</dd></div>
          </dl>
        </div>

        <div className="profile-card">
          <h3>{t("Статистика")}</h3>
          <dl className="profile-stats">
            <div><dt>{t("Партий")}</dt><dd>{profile.stats.played}</dd></div>
            <div><dt>{t("Побед")}</dt><dd>{profile.stats.wins}</dd></div>
            <div><dt>{t("Ничьих")}</dt><dd>{profile.stats.draws}</dd></div>
            <div><dt>{t("Поражений")}</dt><dd>{profile.stats.losses}</dd></div>
            <div><dt>{t("Винрейт")}</dt><dd>{profile.stats.winRatePct}%</dd></div>
            <div><dt>{t("Против бота")}</dt><dd>{profile.stats.modes.pvc}</dd></div>
            <div><dt>{t("Дневные матчи")}</dt><dd>{profile.stats.modes.daily}</dd></div>
            <div><dt>{t("Онлайн")}</dt><dd>{profile.stats.modes.online}</dd></div>
          </dl>
        </div>
      </div>

      <section className="profile-card">
        <h3><LiaTrophySolid aria-hidden="true" /> {t("Достижения")}</h3>
        {achievementsErrorMessage && <p className="profile-feedback error" role="alert">{achievementsErrorMessage}</p>}
        {!achievementsErrorMessage && achievements.length === 0 ? (
          <p>{t("Пока нет достижений.")}</p>
        ) : (
          <ul className="achievement-list">
            {achievements.map((achievement) => {
              const Icon = achievement.icon === "crown"
                ? LiaCrownSolid
                : achievement.icon === "puzzle"
                  ? LiaPuzzlePieceSolid
                  : achievement.icon === "book"
                    ? LiaBookOpenSolid
                    : achievement.icon === "calendar"
                      ? LiaCalendarSolid
                      : achievement.icon === "chess" || achievement.icon === "board"
                        ? LiaChessBoardSolid
                        : LiaTrophySolid;
              return (
                <li key={achievement.code} className={achievement.earnedAt ? "earned" : ""}>
                  <Icon aria-hidden="true" />
                  <div>
                    <strong>{t(achievement.title)}</strong>
                    <p>{t(achievement.description)}</p>
                  </div>
                  <span>{achievement.earnedAt ? t("Получено") : `${t("Цель")}: ${achievement.goal}`}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="profile-card">
        <h3>{t("Редактирование профиля")}</h3>
        <form className="profile-edit-form" onSubmit={saveProfile}>
          <label htmlFor="profile-display-name">{t("Отображаемое имя")}</label>
          <input
            id="profile-display-name"
            value={displayName}
            maxLength={30}
            onChange={(event) => setDisplayName(event.target.value)}
          />
          <label htmlFor="profile-country">{t("Страна")}</label>
          <select id="profile-country" value={country} onChange={(event) => setCountry(event.target.value)}>
            <option value="">{t("Не указана")}</option>
            {PROFILE_COUNTRIES.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <label htmlFor="profile-about">{t("О себе")}</label>
          <textarea
            id="profile-about"
            value={about}
            maxLength={200}
            rows={4}
            onChange={(event) => setAbout(event.target.value)}
          />
          <button type="submit" disabled={saving}>{saving ? t("Сохраняем…") : t("Сохранить профиль")}</button>
        </form>
      </section>

      <section className="profile-card">
        <h3>{t("Сохранённые партии")}</h3>
        {profile.games.length ? (
          <ul className="profile-games">
            {profile.games.map((game) => (
              <li key={game.id}>
                <div>
                  <strong className={`game-record-result ${game.result}`}>{resultLabel(game.result, t)}</strong>
                  {!game.isVerified && <span>{t("Не подтверждена сервером; без рейтинга")}</span>}
                  <span>{new Date(game.createdAt).toLocaleString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU")}</span>
                  <span>{game.gameMode === "online"
                    ? t("Онлайн")
                    : game.gameMode === "daily"
                      ? t("Дневной матч")
                      : game.gameMode === "pvp"
                        ? t("Соперник: игрок")
                        : game.opponentLevel
                          ? `${t("Уровень соперника")}: ${game.opponentLevel}`
                          : game.gameMode === null
                            ? t("Классика / Архив")
                            : t("Уровень соперника не указан")}</span>
                </div>
                <Link href="/history"><LiaHistorySolid aria-hidden="true" /> {t("История")}</Link>
              </li>
            ))}
          </ul>
        ) : <p>{t("Сохранённых партий пока нет.")}</p>}
      </section>

      <section className="profile-card">
        <h3>{t("Смена пароля")}</h3>
        <ChangePasswordForm />
      </section>
    </section>
  );
}
