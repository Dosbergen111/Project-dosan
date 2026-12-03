export type AppearanceTheme = "dark" | "light";
type BackgroundBase = {
  id: string;
  name: string;
  theme: AppearanceTheme;
  premium: boolean;
  pattern?: string;
  ambient?: string;
};
export type BackgroundDefinition = BackgroundBase & (
  | { type: "css"; cssBackground: string }
  | { type: "image"; imagePath: string; author: string; license: string }
);

const neonGrid =
  "radial-gradient(ellipse at 18% 18%, rgba(0, 200, 255, .24), transparent 42%), radial-gradient(ellipse at 80% 75%, rgba(0, 255, 136, .18), transparent 40%), linear-gradient(135deg, #080b12, #111827)";
const subtleGrid =
  "linear-gradient(rgba(138, 161, 190, .16) 1px, transparent 1px), linear-gradient(90deg, rgba(138, 161, 190, .16) 1px, transparent 1px)";
const lightGrid =
  "linear-gradient(rgba(48, 75, 94, .09) 1px, transparent 1px), linear-gradient(90deg, rgba(48, 75, 94, .09) 1px, transparent 1px)";

export const APPEARANCE_BACKGROUNDS: readonly BackgroundDefinition[] = [
  {
    id: "dark-neon-grid",
    name: "Неон-сетка",
    theme: "dark",
    type: "css",
    premium: false,
    cssBackground: neonGrid,
    pattern: subtleGrid,
    ambient: "radial-gradient(ellipse at 20% 28%, rgba(0, 200, 255, .2), transparent 38%), radial-gradient(ellipse at 78% 72%, rgba(0, 255, 136, .15), transparent 36%)",
  },
  {
    id: "dark-starfield",
    name: "Звёздное небо",
    theme: "dark",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(180deg, #090d1e, #111a31)",
    pattern: "radial-gradient(1px 1px at 12% 18%, rgba(255,255,255,.65) 50%, transparent 100%), radial-gradient(1px 1px at 76% 32%, rgba(255,255,255,.55) 50%, transparent 100%), radial-gradient(2px 2px at 42% 72%, rgba(255,255,255,.55) 50%, transparent 100%), radial-gradient(1px 1px at 88% 84%, rgba(255,255,255,.45) 50%, transparent 100%)",
  },
  {
    id: "dark-deep-gradient",
    name: "Глубокий градиент",
    theme: "dark",
    type: "css",
    premium: false,
    cssBackground: "radial-gradient(ellipse at 15% 20%, #193555, transparent 48%), linear-gradient(135deg, #080b12, #17102c)",
  },
  {
    id: "dark-black",
    name: "Чистый чёрный",
    theme: "dark",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(#000, #000)",
  },
  {
    id: "light-grid",
    name: "Светлая сетка",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(135deg, #e9f1f5, #fff)",
    pattern: lightGrid,
  },
  {
    id: "light-dawn",
    name: "Рассвет",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(135deg, #fff1da, #f4c8bd 48%, #cedcf4)",
  },
  {
    id: "light-paper",
    name: "Бумага",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(180deg, #f8f6ef, #eae5d8)",
    pattern: "repeating-linear-gradient(0deg, rgba(65, 53, 35, .045) 0 1px, transparent 1px 5px)",
  },
  {
    id: "light-mint",
    name: "Мятный градиент",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "linear-gradient(135deg, #eafff6, #bfebda 55%, #f1fff8)",
  },
] as const;

export const BOARD_PALETTES = {
  classic: { name: "Классика", light: "#f0e6d2", dark: "#b58863" },
  green: { name: "Зелёная", light: "#e2efda", dark: "#375623" },
  blue: { name: "Синяя", light: "#bdd7ee", dark: "#1f4e78" },
  gray: { name: "Серая", light: "#e0e3e7", dark: "#68727c" },
} as const;

export const PREMIUM_GLOW_STYLES = {
  neon: { name: "Неон", color: "0, 255, 136" },
  gold: { name: "Золото", color: "255, 215, 0" },
  violet: { name: "Фиолет", color: "193, 111, 255" },
  ice: { name: "Лёд", color: "89, 220, 255" },
} as const;

export const DEFAULT_BACKGROUND_IDS: Record<AppearanceTheme, string> = {
  dark: "dark-neon-grid",
  light: "light-grid",
};

export function getBackground(id: string, theme?: AppearanceTheme): BackgroundDefinition | undefined {
  return APPEARANCE_BACKGROUNDS.find((background) =>
    background.id === id && (theme === undefined || background.theme === theme),
  );
}

export function backgroundCssValue(background: BackgroundDefinition): string {
  if (background.type === "css") return background.cssBackground;
  const imagePath = background.imagePath;
  if (!imagePath || !/^\/backgrounds\/[A-Za-z0-9._-]+$/.test(imagePath)) {
    return "linear-gradient(#000, #000)";
  }
  return `url("${imagePath}")`;
}
