import {
  BOARD_PALETTES,
  DEFAULT_BACKGROUND_IDS,
  getBackground,
  PREMIUM_GLOW_STYLES,
  type AppearanceTheme,
} from "@/lib/appearance/backgrounds";
import {
  DEFAULT_PIECE_SET_ID,
  getPieceSet,
  type PieceSetId,
} from "@/lib/pieces/sets";

export const APPEARANCE_BOARD_SIZES = ["small", "medium", "large", "xlarge"] as const;
export type BoardSize = typeof APPEARANCE_BOARD_SIZES[number];
export type BoardPalette = keyof typeof BOARD_PALETTES;
export type PremiumGlowStyle = keyof typeof PREMIUM_GLOW_STYLES;
export const ANIMATED_BACKGROUND_MODES = ["particles", "pulse-grid", "aurora"] as const;
export type AnimatedBackgroundMode = typeof ANIMATED_BACKGROUND_MODES[number];

export type AnimatedBackgroundSettings = {
  enabled: boolean;
  mode: AnimatedBackgroundMode;
  intensity: number;
  speed: number;
};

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
  version: 3;
  theme: AppearanceTheme;
  backgrounds: Record<AppearanceTheme, string>;
  boardSize: BoardSize;
  boardPalette: BoardPalette;
  pieceSetId: PieceSetId;
  animatedBackground: AnimatedBackgroundSettings;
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

const DEFAULT_ANIMATED_BACKGROUND: AnimatedBackgroundSettings = {
  enabled: false,
  mode: "particles",
  intensity: 45,
  speed: 40,
};

export function defaultAppearance(isPremium = false): Appearance {
  return {
    version: 3,
    theme: "dark",
    backgrounds: { ...DEFAULT_BACKGROUND_IDS },
    boardSize: "medium",
    boardPalette: "classic",
    pieceSetId: DEFAULT_PIECE_SET_ID,
    animatedBackground: { ...DEFAULT_ANIMATED_BACKGROUND },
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
    "pieceSetId", "animatedBackground", "coordinates", "moveHighlights", "animations", "premiumGlow",
  ])) return null;
  const theme = value.theme;
  const backgrounds = value.backgrounds;
  const pieceSetId = value.pieceSetId ?? (value.version === 1 ? DEFAULT_PIECE_SET_ID : undefined);
  const animatedBackgroundValue = value.animatedBackground ??
    (value.version === 1 || value.version === 2 ? DEFAULT_ANIMATED_BACKGROUND : undefined);
  if (
    (value.version !== 1 && value.version !== 2 && value.version !== 3) ||
    (theme !== "dark" && theme !== "light") ||
    !isRecord(backgrounds) ||
    !hasOnlyKeys(backgrounds, ["dark", "light"]) ||
    typeof backgrounds.dark !== "string" ||
    typeof backgrounds.light !== "string" ||
    typeof value.boardSize !== "string" ||
    !APPEARANCE_BOARD_SIZES.includes(value.boardSize as BoardSize) ||
    typeof value.boardPalette !== "string" ||
    !Object.prototype.hasOwnProperty.call(BOARD_PALETTES, value.boardPalette) ||
    typeof pieceSetId !== "string" ||
    !getPieceSet(pieceSetId) ||
    !isRecord(animatedBackgroundValue) ||
    !hasOnlyKeys(animatedBackgroundValue, ["enabled", "mode", "intensity", "speed"]) ||
    typeof animatedBackgroundValue.enabled !== "boolean" ||
    typeof animatedBackgroundValue.mode !== "string" ||
    !ANIMATED_BACKGROUND_MODES.includes(animatedBackgroundValue.mode as AnimatedBackgroundMode) ||
    typeof animatedBackgroundValue.intensity !== "number" ||
    !Number.isInteger(animatedBackgroundValue.intensity) ||
    animatedBackgroundValue.intensity < 0 ||
    animatedBackgroundValue.intensity > 100 ||
    typeof animatedBackgroundValue.speed !== "number" ||
    !Number.isInteger(animatedBackgroundValue.speed) ||
    animatedBackgroundValue.speed < 0 ||
    animatedBackgroundValue.speed > 100 ||
    typeof value.coordinates !== "boolean" ||
    typeof value.moveHighlights !== "boolean" ||
    typeof value.animations !== "boolean"
  ) return null;
  const darkBackground = getBackground(backgrounds.dark, "dark");
  const lightBackground = getBackground(backgrounds.light, "light");
  const selectedPieceSet = getPieceSet(pieceSetId);
  if (
    !darkBackground ||
    !lightBackground ||
    (!isPremium && (darkBackground.premium || lightBackground.premium))
  ) return null;
  if (!selectedPieceSet) return null;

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
    version: 3,
    theme,
    backgrounds: { dark: backgrounds.dark, light: backgrounds.light },
    boardSize: value.boardSize as BoardSize,
    boardPalette: value.boardPalette as BoardPalette,
    pieceSetId: !isPremium && selectedPieceSet.premium ? DEFAULT_PIECE_SET_ID : pieceSetId as PieceSetId,
    animatedBackground: {
      enabled: animatedBackgroundValue.enabled,
      mode: animatedBackgroundValue.mode as AnimatedBackgroundMode,
      intensity: animatedBackgroundValue.intensity,
      speed: animatedBackgroundValue.speed,
    },
    coordinates: value.coordinates,
    moveHighlights: value.moveHighlights,
    animations: value.animations,
    ...(premiumGlow ? { premiumGlow } : {}),
  };
}

export function isAppearance(value: unknown): value is Appearance {
  const isPremium = isRecord(value) && (
    value.premiumGlow !== undefined ||
    (typeof value.pieceSetId === "string" && getPieceSet(value.pieceSetId)?.premium === true)
  );
  return normalizeAppearance(value, isPremium) !== null;
}
