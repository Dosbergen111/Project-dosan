"use client";

import Link from "next/link";
import PremiumActivation from "@/components/PremiumActivation";

export default function CheckoutPage() {
  return (
    <div className="standalone-page">
      <main className="page-content payment-layout">
        <section className="panel payment-card">
          <span className="page-badge">Учебный режим</span>
          <h2>Оформление Premium</h2>
          <p className="payment-price">399 <small>₸</small></p>
          <p className="page-note">
            Учебный режим, списаний нет.
          </p>
          <div className="page-actions">
            <PremiumActivation />
            <Link className="button button-secondary" href="/pay">Назад на тариф</Link>
            <Link className="button button-secondary" href="/">К игре</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
