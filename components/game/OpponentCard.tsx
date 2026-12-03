"use client";

import { useGame } from "@/components/chess/GameProvider";
import { levelByDifficulty } from "@/lib/chess/levels";
import { useLanguage } from "@/components/LanguageProvider";

export default function OpponentCard() {
  const { t } = useLanguage();
  const game = useGame();
  const level = levelByDifficulty(game.activeDifficulty);

  return (
    <section className="play-card opponent-card">
      <h2 className="play-section-title">{t("Соперник")}</h2>
      <div className="opponent-name">{t("Компьютер")}</div>
      <div className="opponent-elo">{level.elo} Elo</div>
      <div className="opponent-level">{t(level.label)}</div>
    </section>
  );
}
