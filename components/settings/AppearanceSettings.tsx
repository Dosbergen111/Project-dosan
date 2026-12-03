"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import {
  APPEARANCE_BACKGROUNDS,
  backgroundCssValue,
  BOARD_PALETTES,
  PREMIUM_GLOW_STYLES,
  type AppearanceTheme,
  type BackgroundDefinition,
} from "@/lib/appearance/backgrounds";
import {
  ANIMATED_BACKGROUND_MODES,
  defaultAppearance,
  type AnimatedBackgroundMode,
} from "@/lib/appearance/schema";
import PieceGlyph from "@/components/chess/PieceGlyph";
import { PIECE_SETS } from "@/lib/pieces/sets";
import type { Piece } from "@/lib/chess/types";
import { LiaLockSolid, LiaUndoAltSolid } from "react-icons/lia";
import type { CSSProperties } from "react";

const THEMES: AppearanceTheme[] = ["dark", "light"];
const BOARD_SIZES = [
  ["small", "Маленькая"],
  ["medium", "Средняя"],
  ["large", "Большая"],
  ["xlarge", "Очень большая"],
] as const;
const GLOW_TARGETS = [
  ["buttons", "Кнопки"],
  ["board", "Рамка доски"],
  ["header", "Шапка"],
  ["cards", "Карточки"],
] as const;
const PREVIEW_PIECES: Piece["type"][] = ["king", "queen", "rook", "bishop", "knight", "pawn"];

function previewBackground(background: BackgroundDefinition): CSSProperties {
  const overlay = background.theme === "dark"
    ? "rgba(8, 11, 18, .78)"
    : "rgba(255, 255, 255, .78)";
  return {
    backgroundImage: `linear-gradient(${overlay}, ${overlay}), ${backgroundCssValue(background)}`,
    backgroundSize: "cover",
  };
}

export default function AppearanceSettings() {
  const { account, authStatus } = useAuth();
  const {
    appearance,
    isHydrated,
    syncStatus,
    syncError,
    serverUpdatedAt,
    updateAppearance,
    resetAppearance,
    retrySync,
  } = useAppearance();
  const isPremium = account?.is_premium === true;
  const ready = authStatus !== "loading" && isHydrated;
  const glow = appearance.premiumGlow ?? defaultAppearance(true).premiumGlow!;
  const backgrounds = APPEARANCE_BACKGROUNDS;
  const imageBackgrounds = backgrounds.filter((background) => background.type === "image");
  const animatedBackground = appearance.animatedBackground;

  function updateGlow(patch: Partial<typeof glow>) {
    updateAppearance({ premiumGlow: { ...glow, ...patch, targets: patch.targets ?? glow.targets } });
  }

  function updateAnimatedBackground(patch: Partial<typeof animatedBackground>) {
    updateAppearance({ animatedBackground: { ...animatedBackground, ...patch } });
  }

  return (
    <div className="settings-group appearance-settings" aria-labelledby="appearance-heading">
      <h3 id="appearance-heading">Оформление</h3>
      <div className="appearance-sync" role={syncStatus === "error" ? "alert" : "status"}>
        {!ready ? "Загрузка оформления…" : syncStatus === "error" ? (
          <>
            <span>{syncError}</span>
            {authStatus === "user" && <button type="button" className="link-button" onClick={retrySync}>Повторить</button>}
          </>
        ) : authStatus === "user" ? (
          syncStatus === "saving" ? "Синхронизация оформления…" :
            syncStatus === "saved" ? `Оформление синхронизировано${serverUpdatedAt ? ` · ${new Date(serverUpdatedAt).toLocaleString("ru-RU")}` : ""}.` :
              "Локально сохранено; синхронизация ожидает отправки."
        ) : "Оформление сохраняется в этом браузере."}
      </div>

      <fieldset className="appearance-piece-sets" disabled={!ready}>
        <legend>Фигуры</legend>
        <div className="appearance-piece-set-grid">
          {PIECE_SETS.map((pieceSet) => {
            const active = appearance.pieceSetId === pieceSet.id;
            const locked = pieceSet.premium && !isPremium;
            const preview = (
              <span className={`appearance-piece-set-option${active ? " active" : ""}${locked ? " locked" : ""}`}>
                <span className="appearance-piece-set-preview" aria-hidden="true">
                  {PREVIEW_PIECES.map((type) => (
                    <PieceGlyph
                      key={`${pieceSet.id}-${type}`}
                      piece={{ type, color: "white" }}
                      setId={pieceSet.id}
                    />
                  ))}
                </span>
                <span className="appearance-piece-set-name">{pieceSet.name}</span>
                <span className="appearance-piece-set-author">{pieceSet.author}</span>
                {locked && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> Только Premium</span>}
              </span>
            );
            return locked ? (
              <Link
                key={pieceSet.id}
                href="/pay"
                className="appearance-piece-set-link"
                aria-label={`${pieceSet.name}, только Premium`}
              >
                {preview}
              </Link>
            ) : (
              <button
                key={pieceSet.id}
                type="button"
                className="appearance-piece-set-button"
                aria-pressed={active}
                onClick={() => updateAppearance({ pieceSetId: pieceSet.id })}
              >
                {preview}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset disabled={!ready}>
        <legend>Тема</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.theme === "light"}
            onChange={(event) => updateAppearance({ theme: event.target.checked ? "light" : "dark" })}
          />
          Светлая тема
        </label>
      </fieldset>

      <fieldset disabled={!ready}>
        <legend>Анимированный фон</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={animatedBackground.enabled}
            onChange={(event) => updateAnimatedBackground({ enabled: event.target.checked })}
          />
          Включить анимированный фон
        </label>
        <label className="appearance-select">
          Режим
          <select
            value={animatedBackground.enabled ? animatedBackground.mode : "off"}
            onChange={(event) => {
              const mode = event.target.value;
              if (mode === "off") {
                updateAnimatedBackground({ enabled: false });
              } else if (ANIMATED_BACKGROUND_MODES.includes(mode as AnimatedBackgroundMode)) {
                updateAnimatedBackground({ enabled: true, mode: mode as AnimatedBackgroundMode });
              }
            }}
          >
            <option value="off">Выкл</option>
            <option value="particles">Частицы</option>
            <option value="pulse-grid">Пульс-сетка</option>
            <option value="aurora">Северное сияние</option>
          </select>
        </label>
        <label className="appearance-range">
          Интенсивность: {animatedBackground.intensity}%
          <input
            type="range"
            min="0"
            max="100"
            value={animatedBackground.intensity}
            disabled={!animatedBackground.enabled}
            onChange={(event) => updateAnimatedBackground({ intensity: Number(event.target.value) })}
          />
        </label>
        <label className="appearance-range">
          Скорость: {animatedBackground.speed}%
          <input
            type="range"
            min="0"
            max="100"
            value={animatedBackground.speed}
            disabled={!animatedBackground.enabled}
            onChange={(event) => updateAnimatedBackground({ speed: Number(event.target.value) })}
          />
        </label>
        <p className="appearance-muted">
          При настройке системы «Уменьшение движения» фон отключается. На устройствах с низкой производительностью
          снижаются плотность частиц и частота кадров.
        </p>
      </fieldset>

      {THEMES.map((theme) => (
        <fieldset key={theme} disabled={!ready}>
          <legend>Фон — {theme === "dark" ? "тёмная тема" : "светлая тема"}</legend>
          <div className="appearance-background-grid">
            {backgrounds.filter((background) => background.theme === theme).map((background) => {
              const active = appearance.backgrounds[theme] === background.id;
              const locked = background.premium && !isPremium;
              const option = (
                <span
                  className={`appearance-background-option${active ? " active" : ""}${locked ? " locked" : ""}`}
                  style={previewBackground(background)}
                  aria-pressed={active}
                >
                  <span>{background.name}</span>
                  {locked && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> Только Premium</span>}
                </span>
              );
              return locked ? (
                <Link
                  key={background.id}
                  href="/pay"
                  className="appearance-background-link"
                  aria-label={`${background.name}, только Premium`}
                >
                  {option}
                </Link>
              ) : (
                <button
                  key={background.id}
                  type="button"
                  className="appearance-background-button"
                  aria-pressed={active}
                  onClick={() => updateAppearance({
                    backgrounds: { ...appearance.backgrounds, [theme]: background.id },
                  })}
                >
                  {option}
                </button>
              );
            })}
          </div>
          {imageBackgrounds.filter((background) => background.theme === theme).length
            ? imageBackgrounds.filter((background) => background.theme === theme).map((background) => (
              background.type === "image" && (
                <p className="appearance-image-attribution" key={background.id}>
                  {background.name} · Автор: {background.author} · Лицензия: {background.license}
                </p>
              )
            ))
            : (
            <p className="appearance-image-attribution">
              Изображения можно добавить в public/backgrounds и зарегистрировать вместе с автором и лицензией.
            </p>
            )}
        </fieldset>
      ))}

      <fieldset disabled={!ready}>
        <legend>Доска</legend>
        <label className="appearance-select">
          Размер
          <select
            value={appearance.boardSize}
            onChange={(event) => updateAppearance({ boardSize: event.target.value as typeof appearance.boardSize })}
          >
            {BOARD_SIZES.map(([size, label]) => <option key={size} value={size}>{label}</option>)}
          </select>
        </label>
        <div className="appearance-board-palettes" role="group" aria-label="Цвета доски">
          {Object.entries(BOARD_PALETTES).map(([id, palette]) => (
            <button
              key={id}
              type="button"
              className="appearance-palette-option"
              aria-pressed={appearance.boardPalette === id}
              onClick={() => updateAppearance({ boardPalette: id as typeof appearance.boardPalette })}
            >
              <span className="appearance-palette-swatch" aria-hidden="true">
                <span style={{ backgroundColor: palette.light }} />
                <span style={{ backgroundColor: palette.dark }} />
              </span>
              {palette.name}
            </button>
          ))}
        </div>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.coordinates}
            onChange={(event) => updateAppearance({ coordinates: event.target.checked })}
          />
          Координаты
        </label>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.moveHighlights}
            onChange={(event) => updateAppearance({ moveHighlights: event.target.checked })}
          />
          Подсветка ходов
        </label>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.animations}
            onChange={(event) => updateAppearance({ animations: event.target.checked })}
          />
          Анимация интерфейса
          <span className="appearance-muted"> (отключается при prefers-reduced-motion)</span>
        </label>
      </fieldset>

      <fieldset className="appearance-premium" disabled={!ready}>
        <legend>Premium-подсветка</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={isPremium && glow.enabled}
            disabled={!isPremium}
            onChange={(event) => updateGlow({ enabled: event.target.checked })}
          />
          Подсветка включена
        </label>
        {!isPremium && <Link className="appearance-premium-link" href="/pay">Только Premium — оформить подписку</Link>}
        <div className="appearance-glow-grid">
          {Object.entries(PREMIUM_GLOW_STYLES).map(([style, glowStyle]) => {
            const label = glowStyle.name;
            const preview = (
              <span className={`appearance-glow-option glow-${style}${glow.style === style ? " active" : ""}`}>
                <span>{label}</span>
                {!isPremium && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> Только Premium</span>}
              </span>
            );
            return isPremium ? (
              <button
                key={style}
                type="button"
                aria-pressed={glow.style === style}
                className="appearance-glow-button"
                onClick={() => updateGlow({ style: style as typeof glow.style })}
              >
                {preview}
              </button>
            ) : (
              <Link key={style} href="/pay" className="appearance-glow-link" aria-label={`${label}, только Premium`}>
                {preview}
              </Link>
            );
          })}
        </div>
        <label className="appearance-range">
          Интенсивность: {glow.intensity}%
          <input
            type="range"
            min="0"
            max="100"
            value={glow.intensity}
            disabled={!isPremium || !glow.enabled}
            onChange={(event) => updateGlow({ intensity: Number(event.target.value) })}
          />
        </label>
        <div className="appearance-glow-targets">
          {GLOW_TARGETS.map(([target, label]) => (
            <label key={target}>
              <input
                type="checkbox"
                checked={glow.targets[target]}
                disabled={!isPremium || !glow.enabled}
                onChange={(event) => updateGlow({
                  targets: { ...glow.targets, [target]: event.target.checked },
                })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="button"
        className="appearance-reset"
        disabled={!ready}
        onClick={resetAppearance}
      >
        <LiaUndoAltSolid aria-hidden="true" /> Сбросить оформление
      </button>
    </div>
  );
}
