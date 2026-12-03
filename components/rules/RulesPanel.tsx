"use client";

import { LiaBookOpenSolid, LiaChessKnightSolid, LiaChessKingSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

export default function RulesPanel() {
  const { t } = useLanguage();
  return (
    <section id="rules" className="tab-content active">
      <div className="rules">
        <h2><LiaBookOpenSolid aria-hidden="true" /> {t("Правила шахмат")}</h2>
        <p>{t("Шахматы — стратегическая настольная игра для двух игроков. Цель — поставить мат королю противника.")}</p>
        <h3><LiaChessKnightSolid aria-hidden="true" /> {t("Фигуры и их ходы:")}</h3>
        <ul>
          <li><strong>{t("Король")}:</strong> {t("ходит на одну клетку в любом направлении.")}</li>
          <li><strong>{t("Ферзь")}:</strong> {t("ходит по горизонтали, вертикали и диагонали.")}</li>
          <li><strong>{t("Ладья")}:</strong> {t("ходит по горизонтали и вертикали.")}</li>
          <li><strong>{t("Слон")}:</strong> {t("ходит по диагонали.")}</li>
          <li><strong>{t("Конь")}:</strong> {t("ходит буквой «Г».")}</li>
          <li><strong>{t("Пешка")}:</strong> {t("ходит вперёд, бьёт по диагонали и может превращаться.")}</li>
        </ul>
        <h3><LiaChessKingSolid aria-hidden="true" /> {t("Особые ходы:")}</h3>
        <ul>
          <li>{t("Рокировка.")}</li>
          <li>{t("Взятие на проходе.")}</li>
          <li>{t("Превращение пешки.")}</li>
        </ul>
        <h3>{t("Результаты:")}</h3>
        <ul>
          <li><strong>{t("Шах")}:</strong> {t("король находится под атакой.")}</li>
          <li><strong>{t("Мат")}:</strong> {t("нет защиты от шаха.")}</li>
          <li><strong>{t("Пат")}:</strong> {t("ходов нет, король не под шахом — ничья.")}</li>
        </ul>
      </div>
    </section>
  );
}
