"use client";

import Link from "next/link";
import PremiumActivation from "@/components/PremiumActivation";

export default function PayPage() {
  return (
    <div className="standalone-page">
      <main className="page-content payment-layout">
        <section className="panel payment-card">
          <span className="page-badge">Учебный тариф</span>
          <h2>Premium</h2>
          <p className="payment-price">399 <small>₸</small></p>
          <ul className="payment-features">
            <li>Бесконечная энергия</li>
            <li>Золотой VIP-бейдж</li>
            <li>Доступ к уровню «Гроссмейстер»</li>
            <li>Безлимитные подсказки в игре против бота</li>
          </ul>
          <div className="notice-box" role="note">Учебный режим, списаний нет.</div>
          <div className="page-actions">
            <PremiumActivation />
            <Link className="button button-secondary" href="/checkout">Оформление</Link>
            <Link className="button button-secondary" href="/">Вернуться к игре</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
