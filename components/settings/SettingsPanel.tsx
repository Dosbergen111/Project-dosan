"use client";

import { useEffect, useState } from "react";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { useAuth } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useGame } from "@/components/chess/GameProvider";
import { loadState, saveState, scopedStorageKey } from "@/lib/storage";
import { LiaCogSolid, LiaCrownSolid, LiaMoon, LiaSun } from "react-icons/lia";

type PanelSettings = { soundsEnabled: boolean; animationsEnabled: boolean };
const DEFAULT_PANEL_SETTINGS: PanelSettings = { soundsEnabled: true, animationsEnabled: true };

function isPanelSettings(value: unknown): value is PanelSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return typeof settings.soundsEnabled === "boolean" && typeof settings.animationsEnabled === "boolean";
}

export default function SettingsPanel() {
  const { account, isSessionLoading } = useAuth();
  const { open: openAuthModal } = useAuthModal();
  const game = useGame();
  const [soundsEnabled, setSoundsEnabled] = useState(true);
  const [animationsEnabled, setAnimationsEnabled] = useState(true);
  const [loadedSettingsKey, setLoadedSettingsKey] = useState("");
  const settingsKey = scopedStorageKey("chess.settings-panel.v1", account?.id ?? null);
  const settingsReady = !isSessionLoading && loadedSettingsKey === settingsKey;

  useEffect(() => {
    if (isSessionLoading) {
      setLoadedSettingsKey("");
      setSoundsEnabled(DEFAULT_PANEL_SETTINGS.soundsEnabled);
      setAnimationsEnabled(DEFAULT_PANEL_SETTINGS.animationsEnabled);
      return;
    }

    const saved = loadState(settingsKey, DEFAULT_PANEL_SETTINGS, isPanelSettings);
    setSoundsEnabled(saved.soundsEnabled);
    setAnimationsEnabled(saved.animationsEnabled);
    setLoadedSettingsKey(settingsKey);
  }, [isSessionLoading, settingsKey]);

  useEffect(() => {
    if (!settingsReady) return;
    const timer = window.setTimeout(() => {
      saveState(settingsKey, { soundsEnabled, animationsEnabled } satisfies PanelSettings);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [animationsEnabled, settingsKey, settingsReady, soundsEnabled]);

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
        <div className="settings-group"><label><strong><LiaCrownSolid aria-hidden="true" /> Ваш рейтинг Elo:</strong></label><div className="elo-display"><div className="elo-rating-big">{account?.elo ?? "—"}</div><div className="elo-category">{account?.league ?? <button type="button" className="link-button" onClick={() => openAuthModal("login")}>Войдите, чтобы увидеть рейтинг</button>}</div></div></div>
        {account && <div className="settings-group"><h3>Смена пароля</h3><ChangePasswordForm /></div>}
      </div>
    </section>
  );
}
