"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { LiaCogSolid, LiaCrownSolid, LiaSearchSolid, LiaTrashAltSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";
import ProfileModerationPanel from "@/components/admin/ProfileModerationPanel";

type AdminUser = {
  id: number;
  username: string;
  elo: number;
  energy: number;
  role: string;
  is_blocked: boolean;
  is_premium: boolean;
};

type UserResponse = { users?: AdminUser[]; error?: string };
type UserFilter = "all" | "vip" | "admin" | "blocked";

export default function AdminPage() {
  const { t } = useLanguage();
  const { account, isSessionLoading, refreshProfile } = useAuth();
  const { open: openAuthModal } = useAuthModal();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [eloValues, setEloValues] = useState<Record<number, string>>({});
  const [energyValues, setEnergyValues] = useState<Record<number, string>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState<UserFilter>("all");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);

  const loadUsers = useCallback(async () => {
    const response = await fetch("/api/admin/users", { cache: "no-store" });
    const data = (await response.json()) as UserResponse;
    if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить пользователей.");
    const nextUsers = data.users ?? [];
    setUsers(nextUsers);
    setEloValues(Object.fromEntries(nextUsers.map((user) => [user.id, String(user.elo)])));
    setEnergyValues(Object.fromEntries(nextUsers.map((user) => [user.id, String(user.energy)])));
  }, []);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      if (isSessionLoading) return;
      if (!account) {
        if (active) {
          setError("Для доступа требуется учётная запись администратора.");
          setBusy(false);
        }
        return;
      }
      try {
        if (active) await loadUsers();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Не удалось открыть админку.");
      } finally {
        if (active) setBusy(false);
      }
    };
    void initialize();
    return () => {
      active = false;
    };
  }, [account, isSessionLoading, loadUsers]);

  async function action(
    endpoint: string,
    payload: Record<string, unknown>,
    successMessage: string,
  ) {
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Действие не выполнено.");
      await loadUsers();
      if (endpoint === "toggle-premium" && account?.id === Number(payload.id)) {
        try {
          await refreshProfile();
        } catch (cause) {
          console.error("Could not refresh the admin profile after Premium update:", cause);
          setError("Premium обновлён, но профиль не синхронизирован. Повторите позже.");
        }
      }
      setMessage(successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Действие не выполнено.");
    }
  }

  async function updateEnergy(id: number, refill = false) {
    setError("");
    setMessage("");
    const energy = Number(energyValues[id]);
    if (!refill && (!Number.isInteger(energy) || energy < 0 || energy > 999)) {
      setError("Энергия должна быть целым числом от 0 до 999.");
      return;
    }
    try {
      const response = await fetch("/api/admin/update-energy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(refill ? { id, refill: true } : { id, energy }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось изменить энергию.");
      await loadUsers();
      if (account?.id === id) await refreshProfile();
      setMessage(refill ? "Энергия пополняется на 5." : "Энергия сохранена.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось изменить энергию.");
    }
  }

  function handleDeleteUser(user: AdminUser) {
    if (account?.id === user.id) return;
    const confirmed = window.confirm(
      `${t("Удалить аккаунт")} ${user.username} (ID ${user.id})? ${t("Это действие необратимо.")}`,
    );
    if (!confirmed) return;
    void action(
      "delete-user",
      { id: user.id },
      `${t("Аккаунт")} ${user.username} ${t("удалён.")}`,
    );
  }

  const counts = useMemo(() => ({
    all: users.length,
    vip: users.filter((user) => user.is_premium).length,
    admin: users.filter((user) => user.role !== "user").length,
    blocked: users.filter((user) => user.is_blocked).length,
  }), [users]);

  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return users.filter((user) => {
      if (userFilter === "vip" && !user.is_premium) return false;
      if (userFilter === "admin" && user.role === "user") return false;
      if (userFilter === "blocked" && !user.is_blocked) return false;
      if (!query) return true;
      return (
        user.username.toLowerCase().includes(query) ||
        String(user.id) === query
      );
    });
  }, [users, searchQuery, userFilter]);

  const isAdmin = account?.role === "admin";

  return (
    <main className="admin-container page-content">
      <section className="panel">
        <div className="admin-section-header">
          <h2><LiaCogSolid aria-hidden="true" /> {t("Управление игроками")}</h2>
          <div className="admin-toolbar">
            <label className="admin-search">
              <LiaSearchSolid aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                placeholder={t("Поиск по нику или ID…")}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <div className="admin-tabs">
              <button
                type="button"
                className={`admin-tab${userFilter === "all" ? " active" : ""}`}
                onClick={() => setUserFilter("all")}
              >
                {t("Все")} ({counts.all})
              </button>
              <button
                type="button"
                className={`admin-tab${userFilter === "vip" ? " active" : ""}`}
                onClick={() => setUserFilter("vip")}
              >
                VIP ({counts.vip})
              </button>
              <button
                type="button"
                className={`admin-tab${userFilter === "admin" ? " active" : ""}`}
                onClick={() => setUserFilter("admin")}
              >
                {t("Админы")} ({counts.admin})
              </button>
              <button
                type="button"
                className={`admin-tab${userFilter === "blocked" ? " active" : ""}`}
                onClick={() => setUserFilter("blocked")}
              >
                {t("Забаненные")} ({counts.blocked})
              </button>
            </div>
          </div>
        </div>

        {error && <p className="admin-error" role="alert">{t(error)}</p>}
        {!isSessionLoading && !account && <button type="button" onClick={() => openAuthModal("login")}>{t("Войти")}</button>}
        {message && <p className="admin-success" role="status">{t(message)}</p>}

        <div className="table-scroll">
          <table className="admin-users-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>{t("Игрок")}</th>
                <th>Elo</th>
                <th>{t("Энергия")}</th>
                <th>{t("Статус")}</th>
                <th>{t("Действие")}</th>
              </tr>
            </thead>
            <tbody>
              {busy ? (
                <tr><td colSpan={6}>{t("Загрузка…")}</td></tr>
              ) : filteredUsers.map((user) => (
                <tr key={user.id}>
                  <td>{user.id}</td>
                  <td>
                    <div className="admin-user-cell">
                      <strong>{user.username}</strong>
                      {user.is_premium && <LiaCrownSolid aria-hidden="true" title="VIP" />}
                      {user.role !== "user" && (
                        <span className="admin-role-badge">{user.role}</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="admin-inline-group">
                      <input
                        type="number"
                        className="admin-compact-input"
                        min={100}
                        max={3000}
                        step={1}
                        value={eloValues[user.id] ?? ""}
                        aria-label={`${t("Elo игрока")} ${user.username}`}
                        onChange={(event) => setEloValues((values) => ({
                          ...values,
                          [user.id]: event.target.value,
                        }))}
                      />
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn-admin-sm"
                          onClick={() => void action(
                            "update-elo",
                            { id: user.id, elo: Number(eloValues[user.id]) },
                            `Elo игрока ${user.username} обновлён.`,
                          )}
                        >
                          {t("ОК")}
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    {user.is_premium ? (
                      <span className="admin-vip-energy">∞ VIP</span>
                    ) : (
                      <div className="admin-inline-group">
                        <strong className="admin-energy-val">{user.energy}</strong>
                        <input
                          type="number"
                          className="admin-compact-input"
                          min={0}
                          max={999}
                          step={1}
                          value={energyValues[user.id] ?? ""}
                          aria-label={`${t("Запас энергии")} ${user.username}`}
                          onChange={(event) => setEnergyValues((values) => ({
                            ...values,
                            [user.id]: event.target.value,
                          }))}
                        />
                        <button
                          type="button"
                          className="btn-admin-sm"
                          onClick={() => void updateEnergy(user.id)}
                        >
                          {t("ОК")}
                        </button>
                        <button
                          type="button"
                          className="btn-admin-sm"
                          onClick={() => void updateEnergy(user.id, true)}
                        >
                          +5
                        </button>
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`admin-status-pill ${user.is_blocked ? "blocked" : "ok"}`}>
                      {t(user.is_blocked ? "Забанен" : "Активен")}
                    </span>
                  </td>
                  <td>
                    {isAdmin && (
                      <div className="admin-inline-group">
                        <button
                          type="button"
                          className="btn-premium btn-admin-sm"
                          onClick={() => void action(
                            "toggle-premium",
                            { id: user.id, premiumStatus: !user.is_premium },
                            `Premium ${user.is_premium ? "снят" : "включён"} для ${user.username}.`,
                          )}
                        >
                          {t(user.is_premium ? "Снять VIP" : "Дать VIP")}
                        </button>
                        <button
                          type="button"
                          className={`btn-block btn-admin-sm${user.is_blocked ? " btn-unblock" : ""}`}
                          onClick={() => void action(
                            "block",
                            { id: user.id, block: !user.is_blocked },
                            `Статус ${user.username} обновлён.`,
                          )}
                        >
                          {t(user.is_blocked ? "Разбанить" : "Забанить")}
                        </button>
                        {account?.id !== user.id && (
                          <button
                            type="button"
                            className="btn-delete btn-admin-sm"
                            aria-label={`${t("Удалить")} ${user.username}`}
                            title={t("Удалить аккаунт")}
                            onClick={() => handleDeleteUser(user)}
                          >
                            <LiaTrashAltSolid aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!busy && !error && !filteredUsers.length && (
                <tr><td colSpan={6}>{t("Пользователи не найдены.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="page-note">
          {isAdmin
            ? t("Доступ только для учётных записей с ролью admin.")
            : t("Управление энергией доступно администраторам и модераторам.")}
        </p>
      </section>
      <ProfileModerationPanel />
    </main>
  );
}