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
import {
  BACKGROUND_GLOW_COLORS,
  isBackgroundGlowColor,
} from "@/lib/appearance/schema";
import LanguageSwitcher from "@/components/i18n/LanguageSwitcher";
import { useLanguage } from "@/components/LanguageProvider";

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
    : "rgba(255, 255, 255, .14)";
  return {
    backgroundImage: `linear-gradient(${overlay}, ${overlay}), ${backgroundCssValue(background)}`,
    backgroundSize: "cover",
  };
}

export default function AppearanceSettings() {
  const { account, authStatus } = useAuth();
  const { language, t } = useLanguage();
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
  const backgroundGlow = appearance.backgroundGlow;
  const backgroundGlowColor = backgroundGlow.color.startsWith("#")
    ? backgroundGlow.color
    : BACKGROUND_GLOW_COLORS[backgroundGlow.color as keyof typeof BACKGROUND_GLOW_COLORS];
  const backgroundGlowPreset = Object.prototype.hasOwnProperty.call(
    BACKGROUND_GLOW_COLORS,
    backgroundGlow.color,
  ) ? backgroundGlow.color : "custom";

  function updateGlow(patch: Partial<typeof glow>) {
    updateAppearance({ premiumGlow: { ...glow, ...patch, targets: patch.targets ?? glow.targets } });
  }

  function updateAnimatedBackground(patch: Partial<typeof animatedBackground>) {
    updateAppearance({ animatedBackground: { ...animatedBackground, ...patch } });
  }

  return (
    <div className="settings-group appearance-settings" aria-labelledby="appearance-heading">
      <h3 id="appearance-heading">{t("Оформление")}</h3>
      <div className="appearance-sync" role={syncStatus === "error" ? "alert" : "status"}>
        {!ready ? t("Загрузка оформления…") : syncStatus === "error" ? (
          <>
            <span>{t(syncError)}</span>
            {authStatus === "user" && <button type="button" className="link-button" onClick={retrySync}>{t("Повторить")}</button>}
          </>
        ) : authStatus === "user" ? (
          syncStatus === "saving" ? t("Синхронизация оформления…") :
            syncStatus === "saved" ? t(`Оформление синхронизировано${serverUpdatedAt ? ` · ${new Date(serverUpdatedAt).toLocaleString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU")}` : ""}.`) :
              t("Локально сохранено; синхронизация ожидает отправки.")
        ) : t("Оформление сохраняется в этом браузере.")}
      </div>

      <fieldset className="appearance-piece-sets" disabled={!ready}>
        <legend>{t("Фигуры")}</legend>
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
                {locked && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> {t("Только Premium")}</span>}
              </span>
            );
            return locked ? (
              <Link
                key={pieceSet.id}
                href="/pay"
                className="appearance-piece-set-link"
                aria-label={`${pieceSet.name}, ${t("только Premium")}`}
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
        <legend>{t("Тема")}</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.theme === "light"}
            onChange={(event) => updateAppearance({ theme: event.target.checked ? "light" : "dark" })}
          />
          {t("Светлая тема")}
        </label>
      </fieldset>

      <fieldset disabled={!ready} className="appearance-background-glow-settings">
        <legend>{t("Фоновая подсветка")}</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={backgroundGlow.enabled}
            onChange={(event) => updateAppearance({
              backgroundGlow: { ...backgroundGlow, enabled: event.target.checked },
            })}
          />
          {t("Включить фоновую подсветку")}
        </label>
        <label className="appearance-select">
          {t("Цвет подсветки")}
          <select
            value={backgroundGlowPreset}
            disabled={!backgroundGlow.enabled}
            onChange={(event) => {
              const color = event.target.value;
              if (Object.prototype.hasOwnProperty.call(BACKGROUND_GLOW_COLORS, color)) {
                updateAppearance({
                  backgroundGlow: {
                    ...backgroundGlow,
                    color: color as keyof typeof BACKGROUND_GLOW_COLORS,
                  },
                });
              }
            }}
          >
            <option value="emerald">{t("Изумрудный")}</option>
            <option value="blue">{t("Синий")}</option>
            <option value="violet">{t("Фиолетовый")}</option>
            <option value="gold">{t("Золотой")}</option>
            <option value="red">{t("Красный")}</option>
            <option value="turquoise">{t("Бирюзовый")}</option>
            <option value="custom">{t("Произвольный HEX-цвет")}</option>
          </select>
        </label>
        <label className="appearance-color">
          {t("HEX-цвет")}
          <input
            type="color"
            value={backgroundGlowColor}
            disabled={!backgroundGlow.enabled}
            onChange={(event) => {
              const color = event.target.value;
              if (isBackgroundGlowColor(color)) {
                updateAppearance({
                  backgroundGlow: { ...backgroundGlow, color },
                });
              }
            }}
          />
        </label>
        <label className="appearance-range">
          {t(`Интенсивность: ${backgroundGlow.intensity}%`)}
          <input
            type="range"
            min="0"
            max="100"
            value={backgroundGlow.intensity}
            disabled={!backgroundGlow.enabled}
            onChange={(event) => updateAppearance({
              backgroundGlow: {
                ...backgroundGlow,
                intensity: Number(event.target.value),
              },
            })}
          />
        </label>
      </fieldset>

      <fieldset disabled={!ready}>
        <legend>{t("Анимированный фон")}</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={animatedBackground.enabled}
            onChange={(event) => updateAnimatedBackground({ enabled: event.target.checked })}
          />
          {t("Включить анимированный фон")}
        </label>
        <label className="appearance-select">
          {t("Режим")}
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
            <option value="off">{t("Выкл")}</option>
            <option value="particles">{t("Частицы")}</option>
            <option value="pulse-grid">{t("Пульс-сетка")}</option>
            <option value="aurora">{t("Северное сияние")}</option>
          </select>
        </label>
        <label className="appearance-range">
          {t(`Интенсивность: ${animatedBackground.intensity}%`)}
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
          {t(`Скорость: ${animatedBackground.speed}%`)}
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
          {t("При настройке системы «Уменьшение движения» фон отключается. На устройствах с низкой производительностью снижаются плотность частиц и частота кадров.")}
        </p>
      </fieldset>

      {THEMES.map((theme) => (
        <fieldset key={theme} disabled={!ready} data-bg-theme={theme}>
          <legend>{t("Фон")} — {t(theme === "dark" ? "Тёмная тема" : "Светлая тема")}</legend>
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
                  <span>{t(background.name)}</span>
                  {locked && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> {t("Только Premium")}</span>}
                </span>
              );
              return locked ? (
                <Link
                  key={background.id}
                  href="/pay"
                  className="appearance-background-link"
                  aria-label={`${t(background.name)}, ${t("только Premium")}`}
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
                  {t(background.name)} · {t("Автор")}: {background.author} · {t("Лицензия")}: {background.license}
                </p>
              )
            ))
            : (
            <p className="appearance-image-attribution">
              {t("Изображения можно добавить в public/backgrounds и зарегистрировать вместе с автором и лицензией.")}
            </p>
            )}
        </fieldset>
      ))}

      <fieldset disabled={!ready}>
        <legend>{t("Доска")}</legend>
        <label className="appearance-select">
          {t("Размер")}
          <select
            value={appearance.boardSize}
            onChange={(event) => updateAppearance({ boardSize: event.target.value as typeof appearance.boardSize })}
          >
            {BOARD_SIZES.map(([size, label]) => <option key={size} value={size}>{t(label)}</option>)}
          </select>
        </label>
        <div className="appearance-board-palettes" role="group" aria-label={t("Цвета доски")}>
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
              {t(palette.name)}
            </button>
          ))}
        </div>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.coordinates}
            onChange={(event) => updateAppearance({ coordinates: event.target.checked })}
          />
          {t("Координаты")}
        </label>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.moveHighlights}
            onChange={(event) => updateAppearance({ moveHighlights: event.target.checked })}
          />
          {t("Подсветка ходов")}
        </label>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={appearance.animations}
            onChange={(event) => updateAppearance({ animations: event.target.checked })}
          />
          {t("Анимация интерфейса")}
          <span className="appearance-muted"> ({t("отключается при prefers-reduced-motion")})</span>
        </label>
      </fieldset>

      <fieldset className="appearance-premium" disabled={!ready}>
        <legend>{t("Premium-подсветка")}</legend>
        <label className="appearance-control">
          <input
            type="checkbox"
            checked={isPremium && glow.enabled}
            disabled={!isPremium}
            onChange={(event) => updateGlow({ enabled: event.target.checked })}
          />
          {t("Подсветка включена")}
        </label>
        {!isPremium && <Link className="appearance-premium-link" href="/pay">{t("Только Premium — оформить подписку")}</Link>}
        <div className="appearance-glow-grid">
          {Object.entries(PREMIUM_GLOW_STYLES).map(([style, glowStyle]) => {
            const label = glowStyle.name;
            const preview = (
              <span className={`appearance-glow-option glow-${style}${glow.style === style ? " active" : ""}`}>
                <span>{t(label)}</span>
                {!isPremium && <span className="appearance-lock"><LiaLockSolid aria-hidden="true" /> {t("Только Premium")}</span>}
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
              <Link key={style} href="/pay" className="appearance-glow-link" aria-label={`${t(label)}, ${t("только Premium")}`}>
                {preview}
              </Link>
            );
          })}
        </div>
        <label className="appearance-range">
          {t(`Интенсивность: ${glow.intensity}%`)}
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
              {t(label)}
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
        <LiaUndoAltSolid aria-hidden="true" /> {t("Сбросить оформление")}
      </button>
      <div className="settings-group">
        <h4>{t("Язык")}</h4>
        <LanguageSwitcher />
      </div>
    </div>
  );
}
