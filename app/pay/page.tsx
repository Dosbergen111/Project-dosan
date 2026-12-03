"use client";

import Link from "next/link";
import PremiumActivation from "@/components/PremiumActivation";
import { useLanguage } from "@/components/LanguageProvider";

export default function PayPage() {
  const { t } = useLanguage();
  return (
    <div className="standalone-page">
      <main className="page-content payment-layout">
        <section className="panel payment-card">
          <span className="page-badge">{t("Учебный тариф")}</span>
          <h2>Premium</h2>
          <p className="payment-price">399 <small>₸</small></p>
          <ul className="payment-features">
            <li>{t("Бесконечная энергия")}</li>
            <li>{t("Золотой VIP-бейдж")}</li>
            <li>{t("Доступ к уровню «Гроссмейстер»")}</li>
            <li>{t("Безлимитные подсказки в игре против бота")}</li>
          </ul>
          <div className="notice-box" role="note">{t("Учебный режим, списаний нет.")}</div>
          <div className="page-actions">
            <PremiumActivation />
            <Link className="button button-secondary" href="/checkout">{t("Оформление")}</Link>
            <Link className="button button-secondary" href="/">{t("Вернуться к игре")}</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
