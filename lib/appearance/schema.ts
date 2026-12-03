import {
  BOARD_PALETTES,
  DEFAULT_BACKGROUND_IDS,
  getBackground,
  PREMIUM_GLOW_STYLES,
  type AppearanceTheme,
} from "@/lib/appearance/backgrounds";

export const APPEARANCE_BOARD_SIZES = ["small", "medium", "large", "xlarge"] as const;
export type BoardSize = typeof APPEARANCE_BOARD_SIZES[number];
export type BoardPalette = keyof typeof BOARD_PALETTES;
export type PremiumGlowStyle = keyof typeof PREMIUM_GLOW_STYLES;

export type PremiumGlowSettings = {
  enabled: boolean;
  style: PremiumGlowStyle;
  intensity: number;
  targets: {
    buttons: boolean;
    board: boolean;
    header: boolean;
    cards: boolean;
  };
};

export type Appearance = {
  version: 1;
  theme: AppearanceTheme;
  backgrounds: Record<AppearanceTheme, string>;
  boardSize: BoardSize;
  boardPalette: BoardPalette;
  coordinates: boolean;
  moveHighlights: boolean;
  animations: boolean;
  premiumGlow?: PremiumGlowSettings;
};

const DEFAULT_GLOW: PremiumGlowSettings = {
  enabled: false,
  style: "neon",
  intensity: 55,
  targets: { buttons: true, board: true, header: true, cards: true },
};

export function defaultAppearance(isPremium = false): Appearance {
  return {
    version: 1,
    theme: "dark",
    backgrounds: { ...DEFAULT_BACKGROUND_IDS },
    boardSize: "medium",
    boardPalette: "classic",
    coordinates: true,
    moveHighlights: true,
    animations: true,
    ...(isPremium ? { premiumGlow: structuredClone(DEFAULT_GLOW) } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function parsePremiumGlow(value: unknown): PremiumGlowSettings | null {
  if (!isRecord(value) || !hasOnlyKeys(value, ["enabled", "style", "intensity", "targets"])) return null;
  if (!isRecord(value.targets)) return null;
  const targets = value.targets;
  if (
    typeof value.enabled !== "boolean" ||
    typeof value.style !== "string" ||
    !Object.prototype.hasOwnProperty.call(PREMIUM_GLOW_STYLES, value.style) ||
    typeof value.intensity !== "number" ||
    !Number.isInteger(value.intensity) ||
    value.intensity < 0 ||
    value.intensity > 100 ||
    !hasOnlyKeys(targets, ["buttons", "board", "header", "cards"]) ||
    !["buttons", "board", "header", "cards"].every((key) => typeof targets[key] === "boolean")
  ) return null;
  return {
    enabled: value.enabled,
    style: value.style as PremiumGlowStyle,
    intensity: value.intensity,
    targets: {
      buttons: targets.buttons as boolean,
      board: targets.board as boolean,
      header: targets.header as boolean,
      cards: targets.cards as boolean,
    },
  };
}

export function normalizeAppearance(value: unknown, isPremium: boolean): Appearance | null {
  if (!isRecord(value) || !hasOnlyKeys(value, [
    "version", "theme", "backgrounds", "boardSize", "boardPalette",
    "coordinates", "moveHighlights", "animations", "premiumGlow",
  ])) return null;
  const theme = value.theme;
  const backgrounds = value.backgrounds;
  if (
    value.version !== 1 ||
    (theme !== "dark" && theme !== "light") ||
    !isRecord(backgrounds) ||
    !hasOnlyKeys(backgrounds, ["dark", "light"]) ||
    typeof backgrounds.dark !== "string" ||
    typeof backgrounds.light !== "string" ||
    typeof value.boardSize !== "string" ||
    !APPEARANCE_BOARD_SIZES.includes(value.boardSize as BoardSize) ||
    typeof value.boardPalette !== "string" ||
    !Object.prototype.hasOwnProperty.call(BOARD_PALETTES, value.boardPalette) ||
    typeof value.coordinates !== "boolean" ||
    typeof value.moveHighlights !== "boolean" ||
    typeof value.animations !== "boolean"
  ) return null;
  const darkBackground = getBackground(backgrounds.dark, "dark");
  const lightBackground = getBackground(backgrounds.light, "light");
  if (
    !darkBackground ||
    !lightBackground ||
    (!isPremium && (darkBackground.premium || lightBackground.premium))
  ) return null;

  let premiumGlow: PremiumGlowSettings | undefined;
  if (isPremium) {
    if (value.premiumGlow === undefined) premiumGlow = structuredClone(DEFAULT_GLOW);
    else {
      const parsed = parsePremiumGlow(value.premiumGlow);
      if (!parsed) return null;
      premiumGlow = parsed;
    }
  }
  return {
    version: 1,
    theme,
    backgrounds: { dark: backgrounds.dark, light: backgrounds.light },
    boardSize: value.boardSize as BoardSize,
    boardPalette: value.boardPalette as BoardPalette,
    coordinates: value.coordinates,
    moveHighlights: value.moveHighlights,
    animations: value.animations,
    ...(premiumGlow ? { premiumGlow } : {}),
  };
}

export function isAppearance(value: unknown): value is Appearance {
  return normalizeAppearance(value, isRecord(value) && value.premiumGlow !== undefined) !== null;
}
