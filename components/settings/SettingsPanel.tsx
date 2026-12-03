"use client";

import { useEffect, useRef, useState } from "react";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useGame } from "@/components/chess/GameProvider";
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
import { LiaCogSolid, LiaCrownSolid, LiaMoon, LiaSun } from "react-icons/lia";

type PanelSettings = { soundsEnabled: boolean; animationsEnabled: boolean };
const DEFAULT_PANEL_SETTINGS: PanelSettings = { soundsEnabled: true, animationsEnabled: true };

function isPanelSettings(value: unknown): value is PanelSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return typeof settings.soundsEnabled === "boolean" && typeof settings.animationsEnabled === "boolean";
}

export default function SettingsPanel() {
  const { account, authStatus } = useAuth();
  const ownerKey = useOwnerKey();
  const { open: openAuthModal } = useAuthModal();
  const game = useGame();
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [animationsEnabled, setAnimationsEnabled] = useState(true);
  const [loadedSettingsKey, setLoadedSettingsKey] = useState("");
  const [storageEntries, setStorageEntries] = useState<StorageEntry[]>([]);
  const [dataMessage, setDataMessage] = useState("");
  const importInput = useRef<HTMLInputElement>(null);
  const settingsKey = scopedStorageKey("chess.settings-panel.v1", ownerKey);
  const settingsReady = authStatus !== "loading" && loadedSettingsKey === settingsKey;

  useEffect(() => {
    if (authStatus === "loading") {
      setLoadedSettingsKey("");
      setSoundsEnabled(DEFAULT_PANEL_SETTINGS.soundsEnabled);
      setAnimationsEnabled(DEFAULT_PANEL_SETTINGS.animationsEnabled);
      return;
    }

    const saved = loadState(settingsKey, DEFAULT_PANEL_SETTINGS, isPanelSettings);
    setSoundsEnabled(saved.soundsEnabled);
    setAnimationsEnabled(saved.animationsEnabled);
    setLoadedSettingsKey(settingsKey);
  }, [authStatus, settingsKey]);

  useEffect(() => {
    if (!settingsReady) return;
    saveNow(settingsKey, { soundsEnabled, animationsEnabled } satisfies PanelSettings);
  }, [animationsEnabled, settingsKey, settingsReady, soundsEnabled]);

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
      setDataMessage("Локальные данные экспортированы.");
    } catch (error) {
      console.error("Could not export local chess data:", error);
      setDataMessage("Не удалось экспортировать локальные данные.");
    }
  }

  async function importData(file: File | undefined) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!importStoredStates(parsed)) {
        setDataMessage("Файл не прошёл проверку структуры. Данные не импортированы.");
        return;
      }
      setStorageEntries(listStoredStates());
      setDataMessage("Локальные данные импортированы.");
    } catch (error) {
      console.error("Could not import local chess data:", error);
      setDataMessage("Не удалось прочитать JSON-файл.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  }

  function clearData() {
    if (!clearStoredStates()) {
      setDataMessage("Не удалось очистить локальные данные.");
      return;
    }
    setStorageEntries([]);
    setDataMessage("Локальные данные очищены.");
  }

  return (
    <section className="tab-content active">
      <div className="settings-panel">
        <h2><LiaCogSolid aria-hidden="true" /> Настройки</h2>
        <div className="settings-group"><label><input type="checkbox" checked={settingsReady ? soundsEnabled : true} disabled={!settingsReady} onChange={(event) => setSoundsEnabled(event.target.checked)} /> Звуки ходов</label></div>
        <div className="settings-group"><label><input type="checkbox" checked={settingsReady ? animationsEnabled : true} disabled={!settingsReady} onChange={(event) => setAnimationsEnabled(event.target.checked)} /> Анимация ходов</label></div>
        <div className="settings-group"><label><input type="checkbox" checked={game.coordinatesShown} onChange={(event) => game.setCoordinatesShown(event.target.checked)} /> Показать координаты</label></div>
        <div className="settings-group"><label><input type="checkbox" checked={game.materialShown} onChange={(event) => game.setMaterialShown(event.target.checked)} /> Оценка материала</label></div>
        <div className="settings-group">
          <label htmlFor="board-style">Стиль доски:</label>
          <select id="board-style" value={game.boardStyle} onChange={(event) => game.setBoardStyle(event.target.value)}>
            <option value="default">Классический</option><option value="blue">Синий</option><option value="green">Зелёный</option><option value="wood">Дерево</option>
          </select>
        </div>
        <div className="settings-group">
          <label htmlFor="board-size">Размер доски:</label>
          <select id="board-size" value={game.boardSize} onChange={(event) => game.setBoardSize(event.target.value as typeof game.boardSize)}>
            <option value="small">Маленькая</option><option value="medium">Средняя</option><option value="large">Большая</option><option value="xlarge">Очень большая</option>
          </select>
        </div>
        <div className="settings-group">
          <label>{game.lightTheme ? <LiaMoon aria-hidden="true" /> : <LiaSun aria-hidden="true" />} Тема:</label>
          <label className="switch"><input type="checkbox" checked={game.lightTheme} onChange={(event) => game.setLightTheme(event.target.checked)} /><span className="slider round" /></label>
        </div>
        <div className="settings-group local-data-settings">
          <h3>Данные</h3>
          {!settingsReady ? <p>Загрузка локальных данных…</p> : (
            <>
              {storageEntries.length ? (
                <ul>
                  {storageEntries.map((entry) => (
                    <li key={entry.key}>
                      <code>{entry.key}</code> · {entry.size} Б · {entry.savedAt ? new Date(entry.savedAt).toLocaleString("ru-RU") : "время сохранения неизвестно"}
                    </li>
                  ))}
                </ul>
              ) : <p>Локальные данные не найдены.</p>}
              <div className="button-row">
                <button type="button" onClick={exportData}>Экспорт JSON</button>
                <button type="button" onClick={() => importInput.current?.click()}>Импорт JSON</button>
                <button type="button" className="danger" onClick={clearData}>Очистить локальные данные</button>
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
        <div className="settings-group"><label><strong><LiaCrownSolid aria-hidden="true" /> Ваш рейтинг Elo:</strong></label><div className="elo-display"><div className="elo-rating-big">{account?.elo ?? "—"}</div><div className="elo-category">{account?.league ?? <button type="button" className="link-button" onClick={() => openAuthModal("login")}>Войдите, чтобы увидеть рейтинг</button>}</div></div></div>
        {account && <div className="settings-group"><h3>Смена пароля</h3><ChangePasswordForm /></div>}
      </div>
    </section>
  );
}
