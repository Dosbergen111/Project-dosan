"use client";

import { useEffect } from "react";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import PieceGlyph from "@/components/chess/PieceGlyph";
import { useLanguage } from "@/components/LanguageProvider";
import type { PieceColor, PieceType } from "@/lib/chess/types";

export type PromotionPiece = Exclude<PieceType, "king" | "pawn">;

const OPTIONS: readonly { type: PromotionPiece; label: string }[] = [
  { type: "queen", label: "Ферзь" },
  { type: "rook", label: "Ладья" },
  { type: "bishop", label: "Слон" },
  { type: "knight", label: "Конь" },
];

type Props = {
  color: PieceColor;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
};

export default function PromotionModal({ color, onSelect, onCancel }: Props) {
  const { appearance } = useAppearance();
  const { t } = useLanguage();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  return (
    <div
      className="promotion-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("Превращение пешки")}
      onClick={onCancel}
    >
      <div className="promotion-modal" onClick={(event) => event.stopPropagation()}>
        <h3>{t("Превращение пешки")}</h3>
        <div className="promotion-options">
          {OPTIONS.map(({ type, label }, index) => (
            <button
              key={type}
              type="button"
              className="promotion-option-btn"
              autoFocus={index === 0}
              onClick={() => onSelect(type)}
            >
              <span className="promotion-piece-glyph" aria-hidden="true">
                <PieceGlyph
                  piece={{ type, color }}
                  setId={appearance.pieceSetId}
                />
              </span>
              <span>{t(label)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="promotion-cancel-btn" onClick={onCancel}>
          {t("Отмена")}
        </button>
      </div>
    </div>
  );
}