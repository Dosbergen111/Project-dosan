"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import {
  backgroundCssValue,
  BOARD_PALETTES,
  getBackground,
  PREMIUM_GLOW_STYLES,
} from "@/lib/appearance/backgrounds";
import {
  BACKGROUND_GLOW_COLORS,
  defaultAppearance,
  isBackgroundGlowColor,
  normalizeAppearance,
  type Appearance,
} from "@/lib/appearance/schema";
import {
  getStoredStateTimestamp,
  loadState,
  removeState,
  saveNow,
  scopedStorageKey,
} from "@/lib/storage";

type SyncStatus = "loading" | "idle" | "saving" | "saved" | "error";
type AppearanceContextValue = {
  appearance: Appearance;
  isHydrated: boolean;
  syncStatus: SyncStatus;
  syncError: string;
  serverUpdatedAt: string | null;
  updateAppearance: (patch: Partial<Appearance>) => void;
  resetAppearance: () => void;
  retrySync: () => void;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

type StoredSettings = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTheme(value: unknown): value is "dark" | "light" {
  return value === "dark" || value === "light";
}

function readLegacyAppearance(ownerKey: string): { value: Appearance; savedAt: string | null } | null {
  const settingsKey = scopedStorageKey("chess.settings.v1", ownerKey);
  const gameKey = scopedStorageKey("chess.game.v1", ownerKey);
  const themeKey = scopedStorageKey("chess.theme.v1", ownerKey);
  const panelSettingsKey = scopedStorageKey("chess.settings-panel.v1", ownerKey);
  const legacyTimestamps = [settingsKey, gameKey, themeKey, panelSettingsKey]
    .map(getStoredStateTimestamp);
  const settings = loadState<StoredSettings | null>(settingsKey, null, (value): value is StoredSettings => isRecord(value));
  const game = loadState<StoredSettings | null>(gameKey, null, (value): value is StoredSettings => isRecord(value));
  const theme = loadState<"dark" | "light" | null>(themeKey, null, (value): value is "dark" | "light" => isTheme(value));
  const panelSettings = loadState<StoredSettings | null>(panelSettingsKey, null, (value): value is StoredSettings => isRecord(value));
  let unscopedTheme: "dark" | "light" | null = null;
  try {
    const raw = localStorage.getItem("chess.theme.v1");
    if (raw === "dark" || raw === "light") unscopedTheme = raw;
  } catch (error) {
    if (process.env.NODE_ENV === "development") console.warn("Could not read the legacy unscoped theme.", error);
  }

  if (!settings && !game && !theme && !panelSettings && !unscopedTheme) return null;
  const merged = { ...defaultAppearance(), theme: theme ?? unscopedTheme ?? "dark" };
  const oldSettings = settings ?? game;
  if (oldSettings) {
    const savedSize = oldSettings.boardSize;
    if (typeof savedSize === "string" && ["small", "medium", "large", "xlarge"].includes(savedSize)) {
      merged.boardSize = savedSize as Appearance["boardSize"];
    }
    const oldStyle = oldSettings.boardStyle;
    if (oldStyle === "blue" || oldStyle === "green" || oldStyle === "gray") {
      merged.boardPalette = oldStyle;
    } else if (oldStyle === "wood") {
      merged.boardPalette = "classic";
    }
    if (typeof oldSettings.coordinatesShown === "boolean") {
      merged.coordinates = oldSettings.coordinatesShown;
    }
  }
  if (typeof panelSettings?.animationsEnabled === "boolean") {
    merged.animations = panelSettings.animationsEnabled;
  }

  const savedAt = legacyTimestamps
    .filter((timestamp): timestamp is string => timestamp !== null)
    .sort((left, right) => Date.parse(right) - Date.parse(left))[0] ?? null;
  return { value: merged, savedAt };
}

function saveAppearance(key: string, value: Appearance, savedAt?: string): boolean {
  const ownerSaved = saveNow(key, value, savedAt);
  const lastSaved = saveNow("chess.appearance.last", value, savedAt);
  return ownerSaved && lastSaved;
}

function applyAppearance(value: Appearance) {
  const root = document.documentElement;
  const background = getBackground(value.backgrounds[value.theme], value.theme);
  const palette = BOARD_PALETTES[value.boardPalette];
  if (!background) throw new Error(`Unknown ${value.theme} appearance background.`);
  const overlay = value.theme === "dark" ? "rgba(8, 11, 18, .94)" : "rgba(255, 255, 255, .94)";
  const glow = value.premiumGlow;
  const glowStyle = glow ? PREMIUM_GLOW_STYLES[glow.style] : null;
  const backgroundGlowColor = value.backgroundGlow.color.startsWith("#")
    ? value.backgroundGlow.color
    : BACKGROUND_GLOW_COLORS[value.backgroundGlow.color as keyof typeof BACKGROUND_GLOW_COLORS];
  const backgroundGlowAlpha = Math.round(value.backgroundGlow.intensity * 0.35);

  root.dataset.theme = value.theme;
  root.dataset.language = value.language;
  root.dataset.backgroundId = background.id;
  root.dataset.boardPalette = value.boardPalette;
  root.dataset.appearanceCoordinates = String(value.coordinates);
  root.dataset.appearanceMoveHighlights = String(value.moveHighlights);
  root.dataset.appearanceAnimations = String(value.animations);
  root.dataset.appearanceGlow = String(glow?.enabled === true);
  root.dataset.appearanceGlowButtons = String(glow?.targets.buttons === true);
  root.dataset.appearanceGlowBoard = String(glow?.targets.board === true);
  root.dataset.appearanceGlowHeader = String(glow?.targets.header === true);
  root.dataset.appearanceGlowCards = String(glow?.targets.cards === true);
  root.dataset.appearanceGlowStyle = glow?.style ?? "neon";
  root.dataset.appearanceBackgroundGlow = String(value.backgroundGlow.enabled);
  root.style.setProperty("--appearance-overlay", overlay);
  root.style.setProperty("--appearance-background", backgroundCssValue(background));
  root.style.setProperty("--appearance-pattern", background.pattern ?? "none");
  root.style.setProperty("--appearance-ambient", background.ambient ?? "none");
  root.style.setProperty(
    "--appearance-background-glow",
    `radial-gradient(ellipse at 18% 22%, color-mix(in srgb, ${backgroundGlowColor} ${backgroundGlowAlpha}%, transparent) 0%, transparent 68%)`,
  );
  root.style.setProperty(
    "--appearance-background-glow-opacity",
    value.backgroundGlow.enabled ? "1" : "0",
  );
  root.style.setProperty("--page-bg", `linear-gradient(${overlay}, ${overlay}), ${backgroundCssValue(background)}`);
  root.style.setProperty("--light-square", palette.light);
  root.style.setProperty("--dark-square", palette.dark);
  root.style.setProperty("--appearance-glow-color", glowStyle?.color ?? "0, 255, 136");
  root.style.setProperty("--appearance-glow-alpha", String((glow?.intensity ?? 0) / 100));
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { account, authStatus } = useAuth();
  const ownerKey = useOwnerKey();
  const isPremium = account?.is_premium === true;
  const localKey = scopedStorageKey("chess.appearance.v1", ownerKey);
  const [appearance, setAppearance] = useState<Appearance>(() => defaultAppearance());
  const [hydratedOwnerKey, setHydratedOwnerKey] = useState("");
  const [dirty, setDirty] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("loading");
  const [syncError, setSyncError] = useState("");
  const [serverUpdatedAt, setServerUpdatedAt] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const appearanceRef = useRef(appearance);
  const revisionRef = useRef(0);
  const hydrationKey = `${localKey}:${isPremium ? "premium" : "standard"}`;
  const isHydrated = authStatus !== "loading" && hydratedOwnerKey === hydrationKey;

  useEffect(() => {
    if (authStatus === "loading") return;
    let active = true;
    const controller = new AbortController();

    const localTimestamp = getStoredStateTimestamp(localKey);
    const lastTimestamp = getStoredStateTimestamp("chess.appearance.last");
    const ownerValue = loadState<Appearance | null>(
      localKey,
      null,
      (value): value is Appearance => normalizeAppearance(value, true) !== null,
    );
    const legacy = ownerValue ? null : readLegacyAppearance(ownerKey);
    const lastValue = loadState<Appearance | null>(
      "chess.appearance.last",
      null,
      (value): value is Appearance => normalizeAppearance(value, true) !== null,
    );
    const local = ownerValue
      ? normalizeAppearance(ownerValue, isPremium)
      : legacy
        ? normalizeAppearance(legacy.value, isPremium)
        : null;
    const localSavedAt = ownerValue
      ? (localTimestamp ? Date.parse(localTimestamp) : 0)
      : (legacy?.savedAt ? Date.parse(legacy.savedAt) : 0);
    const localStoredAt = ownerValue ? localTimestamp ?? undefined : legacy?.savedAt ?? undefined;
    const last = lastValue ? normalizeAppearance(lastValue, isPremium) : null;

    const finish = (
      chosen: Appearance,
      shouldSync: boolean,
      status: SyncStatus,
      error = "",
      updatedAt: string | null = null,
      savedAt?: string,
    ) => {
      if (!active) return;
      const normalized = normalizeAppearance(chosen, isPremium) ?? defaultAppearance(isPremium);
      appearanceRef.current = normalized;
      setAppearance(normalized);
      setDirty(shouldSync);
      setSyncStatus(status);
      setSyncError(error);
      setServerUpdatedAt(updatedAt);
      if (!saveAppearance(localKey, normalized, savedAt)) {
        setSyncStatus("error");
        setSyncError("Не удалось сохранить оформление в локальном хранилище.");
      } else {
        removeState(scopedStorageKey("chess.theme.v1", ownerKey));
        removeState("chess.theme.v1");
      }
      setHydratedOwnerKey(hydrationKey);
    };

    if (authStatus !== "user") {
      finish(local ?? last ?? defaultAppearance(isPremium), false, "idle", "", null, localStoredAt ?? lastTimestamp ?? undefined);
      return () => {
        active = false;
        controller.abort();
      };
    }

    void fetch("/api/settings", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (!response.ok) {
          const message = isRecord(body) && typeof body.error === "string"
            ? body.error
            : `Ошибка загрузки оформления (${response.status}).`;
          throw new Error(message);
        }
        if (!isRecord(body) || !("appearance" in body)) {
          throw new Error("Сервер вернул некорректный ответ настроек.");
        }
        const serverValue = body.appearance === null ? null : normalizeAppearance(body.appearance, isPremium);
        if (body.appearance !== null && !serverValue) {
          throw new Error("Серверные настройки оформления не прошли проверку.");
        }
        const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : null;
        const serverTimestamp = updatedAt ? Date.parse(updatedAt) : 0;
        if (serverValue && serverTimestamp >= localSavedAt) {
          finish(serverValue, false, "saved", "", updatedAt, updatedAt ?? undefined);
        } else if (local) {
          const localIsNewer = !serverValue || localSavedAt > serverTimestamp;
          finish(local, localIsNewer, localIsNewer ? "idle" : "saved", "", updatedAt, localStoredAt);
        } else {
          finish(last ?? defaultAppearance(isPremium), true, "idle", "", updatedAt, lastTimestamp ?? undefined);
        }
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        console.error("Could not load appearance settings from the server:", error);
        const message = error instanceof Error ? error.message : "Не удалось загрузить оформление с сервера.";
        finish(local ?? last ?? defaultAppearance(isPremium), false, "error", message, null, localStoredAt ?? lastTimestamp ?? undefined);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authStatus, hydrationKey, isPremium, localKey, ownerKey]);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      applyAppearance(appearance);
    } catch (error) {
      console.error("Could not apply appearance settings:", error);
    }
  }, [appearance, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !dirty || authStatus !== "user") return;
    const revision = revisionRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSyncStatus("saving");
      setSyncError("");
      void fetch("/api/settings", {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appearance: appearanceRef.current }),
        signal: controller.signal,
      })
        .then(async (response) => {
          const body: unknown = await response.json();
          if (!response.ok) {
            const message = isRecord(body) && typeof body.error === "string"
              ? body.error
              : `Ошибка сохранения оформления (${response.status}).`;
            throw new Error(message);
          }
          if (!isRecord(body)) throw new Error("Сервер вернул некорректный ответ настроек.");
          const saved = normalizeAppearance(body.appearance, isPremium);
          if (!saved) throw new Error("Сохранённые настройки не прошли проверку.");
          const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : null;
          if (revisionRef.current === revision) {
            appearanceRef.current = saved;
            setAppearance(saved);
            if (!saveAppearance(localKey, saved, updatedAt ?? undefined)) {
              throw new Error("Сервер сохранил оформление, но локальное сохранение не удалось.");
            }
            setDirty(false);
            setServerUpdatedAt(updatedAt);
            setSyncStatus("saved");
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          console.error("Could not save appearance settings to the server:", error);
          setSyncStatus("error");
          setSyncError(error instanceof Error ? error.message : "Не удалось сохранить оформление на сервере.");
        });
    }, 650);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [appearance, authStatus, dirty, isHydrated, isPremium, localKey, retryCount]);

  const updateAppearance = useCallback((patch: Partial<Appearance>) => {
    if (!isHydrated) return;
    const next = normalizeAppearance({ ...appearanceRef.current, ...patch }, isPremium);
    if (!next) {
      setSyncStatus("error");
      setSyncError("Изменения оформления не прошли проверку.");
      return;
    }
    appearanceRef.current = next;
    revisionRef.current += 1;
    setAppearance(next);
    if (!saveAppearance(localKey, next)) {
      setSyncStatus("error");
      setSyncError("Не удалось сохранить оформление локально.");
    } else {
      setSyncStatus(authStatus === "user" ? "idle" : "saved");
      setSyncError("");
    }
    setDirty(authStatus === "user");
  }, [authStatus, isHydrated, isPremium, localKey]);

  const resetAppearance = useCallback(() => {
    updateAppearance(defaultAppearance(isPremium));
  }, [isPremium, updateAppearance]);

  const retrySync = useCallback(() => {
    if (authStatus !== "user" || !isHydrated) return;
    revisionRef.current += 1;
    setDirty(true);
    setRetryCount((count) => count + 1);
  }, [authStatus, isHydrated]);

  const value = useMemo<AppearanceContextValue>(() => ({
    appearance,
    isHydrated,
    syncStatus,
    syncError,
    serverUpdatedAt,
    updateAppearance,
    resetAppearance,
    retrySync,
  }), [
    appearance,
    isHydrated,
    resetAppearance,
    retrySync,
    serverUpdatedAt,
    syncError,
    syncStatus,
    updateAppearance,
  ]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error("useAppearance must be used within AppearanceProvider.");
  return context;
}
