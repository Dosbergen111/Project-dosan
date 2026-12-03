"use client";

import { useEffect, useRef, useState } from "react";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useGame } from "@/components/chess/GameProvider";
import AppearanceSettings from "@/components/settings/AppearanceSettings";
import {
  clearStoredStates,
  exportStoredStates,
  importStoredStates,
  listStoredStates,
  loadState,
  saveNow,
  scopedStorageKey,
  type StorageEntry,
} from "@/lib/storage";
import { LiaCogSolid, LiaCrownSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

type PanelSettings = { soundsEnabled: boolean };
const DEFAULT_PANEL_SETTINGS: PanelSettings = { soundsEnabled: true };

function isPanelSettings(value: unknown): value is PanelSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return typeof settings.soundsEnabled === "boolean";
}

export default function SettingsPanel() {
  const { language, t } = useLanguage();
  const { account, authStatus } = useAuth();
  const ownerKey = useOwnerKey();
  const { isHydrated: appearanceHydrated } = useAppearance();
  const { open: openAuthModal } = useAuthModal();
  const game = useGame();
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [loadedSettingsKey, setLoadedSettingsKey] = useState("");
  const [storageEntries, setStorageEntries] = useState<StorageEntry[]>([]);
  const [dataMessage, setDataMessage] = useState("");
  const importInput = useRef<HTMLInputElement>(null);
  const settingsKey = scopedStorageKey("chess.settings-panel.v1", ownerKey);
  const settingsReady = authStatus !== "loading" && appearanceHydrated && loadedSettingsKey === settingsKey;

  useEffect(() => {
    if (authStatus === "loading" || !appearanceHydrated) return;

    const timer = window.setTimeout(() => {
      const saved = loadState(settingsKey, DEFAULT_PANEL_SETTINGS, isPanelSettings);
      setSoundsEnabled(saved.soundsEnabled);
      setLoadedSettingsKey(settingsKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [appearanceHydrated, authStatus, settingsKey]);

  useEffect(() => {
    if (!settingsReady) return;
    saveNow(settingsKey, { soundsEnabled } satisfies PanelSettings);
  }, [settingsKey, settingsReady, soundsEnabled]);

  useEffect(() => {
    if (!settingsReady) return;
    const refresh = () => setStorageEntries(listStoredStates());
    refresh();
    window.addEventListener("chess-storage-change", refresh);
    return () => window.removeEventListener("chess-storage-change", refresh);
  }, [settingsReady]);

  function exportData() {
    try {
      const blob = new Blob([JSON.stringify(exportStoredStates(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "chess-local-data.json";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDataMessage(t("Локальные данные экспортированы."));
    } catch (error) {
      console.error("Could not export local chess data:", error);
      setDataMessage(t("Не удалось экспортировать локальные данные."));
    }
  }

  async function importData(file: File | undefined) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!importStoredStates(parsed)) {
        setDataMessage(t("Файл не прошёл проверку структуры. Данные не импортированы."));
        return;
      }
      setStorageEntries(listStoredStates());
      setDataMessage(t("Локальные данные импортированы."));
    } catch (error) {
      console.error("Could not import local chess data:", error);
      setDataMessage(t("Не удалось прочитать JSON-файл."));
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  }

  function clearData() {
    if (!clearStoredStates()) {
      setDataMessage(t("Не удалось очистить локальные данные."));
      return;
    }
    setStorageEntries([]);
    setDataMessage(t("Локальные данные очищены."));
  }

  return (
    <section className="tab-content active">
      <div className="settings-panel">
        <h2><LiaCogSolid aria-hidden="true" /> {t("Настройки")}</h2>
        <AppearanceSettings />
        <div className="settings-group"><label><input type="checkbox" checked={settingsReady ? soundsEnabled : true} disabled={!settingsReady} onChange={(event) => setSoundsEnabled(event.target.checked)} /> {t("Звуки ходов")}</label></div>
        <div className="settings-group"><label><input type="checkbox" checked={game.materialShown} onChange={(event) => game.setMaterialShown(event.target.checked)} /> {t("Оценка материала")}</label></div>
        <div className="settings-group local-data-settings">
          <h3>{t("Данные")}</h3>
          {!settingsReady ? <p>{t("Загрузка локальных данных…")}</p> : (
            <>
              {storageEntries.length ? (
                <ul>
                  {storageEntries.map((entry) => (
                    <li key={entry.key}>
                      <code>{entry.key}</code> · {entry.size} B · {entry.savedAt ? new Date(entry.savedAt).toLocaleString(
                        language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU",
                      ) : t("время сохранения неизвестно")}
                    </li>
                  ))}
                </ul>
              ) : <p>{t("Локальные данные не найдены.")}</p>}
              <div className="button-row">
                <button type="button" onClick={exportData}>{t("Экспорт JSON")}</button>
                <button type="button" onClick={() => importInput.current?.click()}>{t("Импорт JSON")}</button>
                <button type="button" className="danger" onClick={clearData}>{t("Очистить локальные данные")}</button>
              </div>
              <input
                ref={importInput}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => void importData(event.target.files?.[0])}
              />
              {dataMessage && <p role="status">{dataMessage}</p>}
            </>
          )}
        </div>
        <div className="settings-group"><label><strong><LiaCrownSolid aria-hidden="true" /> {t("Ваш рейтинг Elo:")}</strong></label><div className="elo-display"><div className="elo-rating-big">{account?.elo ?? "—"}</div><div className="elo-category">{account?.league ?? <button type="button" className="link-button" onClick={() => openAuthModal("login")}>{t("Войдите, чтобы увидеть рейтинг")}</button>}</div></div></div>
        {account && <div className="settings-group"><h3>{t("Смена пароля")}</h3><ChangePasswordForm /></div>}
      </div>
    </section>
  );
}
