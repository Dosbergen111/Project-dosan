import {
  APPEARANCE_BACKGROUNDS,
  backgroundCssValue,
  BOARD_PALETTES,
} from "@/lib/appearance/backgrounds";

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function createAppearanceBootstrapScript(): string {
  const backgrounds = safeJson(APPEARANCE_BACKGROUNDS.map((background) => ({
    id: background.id,
    theme: background.theme,
    value: backgroundCssValue(background),
    pattern: background.pattern ?? "none",
    ambient: background.ambient ?? "none",
  })));
  const palettes = safeJson(BOARD_PALETTES);
  return `(()=>{try{
    const backgrounds=${backgrounds};
    const palettes=${palettes};
    const root=document.documentElement;
    let value=null;
    const raw=localStorage.getItem("chess.appearance.last");
    if(raw){const stored=JSON.parse(raw);value=stored&&typeof stored==="object"&&"value"in stored?stored.value:stored;}
    const theme=value&&value.theme==="light"?"light":"dark";
    const defaultId=theme==="light"?"light-grid":"dark-neon-grid";
    const requestedId=value&&value.backgrounds&&value.backgrounds[theme];
    const background=backgrounds.find(item=>item.id===requestedId&&item.theme===theme)||backgrounds.find(item=>item.id===defaultId);
    const paletteName=value&&Object.prototype.hasOwnProperty.call(palettes,value.boardPalette)?value.boardPalette:"classic";
    const palette=palettes[paletteName];
    const overlay=theme==="dark"?"rgba(8, 11, 18, .94)":"rgba(255, 255, 255, .94)";
    root.dataset.theme=theme;
    root.dataset.backgroundId=background.id;
    root.dataset.boardPalette=paletteName;
    root.dataset.appearanceCoordinates=value&&value.coordinates===false?"false":"true";
    root.dataset.appearanceMoveHighlights=value&&value.moveHighlights===false?"false":"true";
    root.dataset.appearanceAnimations=value&&value.animations===false?"false":"true";
    root.style.setProperty("--appearance-overlay",overlay);
    root.style.setProperty("--appearance-background",background.value);
    root.style.setProperty("--appearance-pattern",background.pattern);
    root.style.setProperty("--appearance-ambient",background.ambient);
    root.style.setProperty("--page-bg","linear-gradient("+overlay+","+overlay+"), "+background.value);
    root.style.setProperty("--light-square",palette.light);
    root.style.setProperty("--dark-square",palette.dark);
  }catch(error){console.warn("Could not preload saved appearance.",error);document.documentElement.dataset.theme="dark";}})();`;
}
