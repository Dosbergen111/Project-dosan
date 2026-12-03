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
    cssBackground: "linear-gradient(180deg, #dce7f5 0%, #eaf1fa 100%), repeating-linear-gradient(0deg, rgba(37, 99, 235, 0.14) 0 1px, transparent 1px 32px), repeating-linear-gradient(90deg, rgba(37, 99, 235, 0.14) 0 1px, transparent 1px 32px)",
    pattern: lightGrid,
  },
  {
    id: "light-dawn",
    name: "Рассвет",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "radial-gradient(circle at 18% 20%, #ffd6a5 0%, transparent 52%), radial-gradient(circle at 82% 24%, #ffadad 0%, transparent 50%), linear-gradient(135deg, #fde4cf 0%, #f8edeb 55%, #f3d5e5 100%)",
  },
  {
    id: "light-paper",
    name: "Бумага",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "repeating-linear-gradient(0deg, rgba(120, 88, 48, 0.09) 0 1px, transparent 1px 28px), radial-gradient(circle at 50% 0%, #f7efe1 0%, #e7dac3 100%)",
    pattern: "repeating-linear-gradient(0deg, rgba(65, 53, 35, .045) 0 1px, transparent 1px 5px)",
  },
  {
    id: "light-mint",
    name: "Мятный градиент",
    theme: "light",
    type: "css",
    premium: false,
    cssBackground: "radial-gradient(circle at 15% 18%, #99e2c8 0%, transparent 48%), radial-gradient(circle at 85% 80%, #a0d8ef 0%, transparent 52%), linear-gradient(135deg, #d8f3dc 0%, #cdeae5 50%, #d9edf7 100%)",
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
