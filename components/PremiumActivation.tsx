"use client";

import { useState } from "react";
import { useAuth, type Account } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useLanguage } from "@/components/LanguageProvider";

type ProfileResponse = Account & { error?: string };

export default function PremiumActivation() {
  const { t } = useLanguage();
  const { account, isSessionLoading, setAccount } = useAuth();
  const { open: openAuthModal } = useAuthModal();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function activate() {
    if (!account || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/premium/activate", {
        method: "POST",
      });
      const data = (await response.json()) as ProfileResponse;
      if (!response.ok) throw new Error(data.error ?? "Не удалось активировать Premium.");
      setAccount(data);
      setMessage(t("Premium активирован. Списаний нет."));
    } catch (error) {
      console.error("Premium demo activation failed:", error);
      setMessage(t(error instanceof Error ? error.message : "Не удалось активировать Premium."));
    } finally {
      setBusy(false);
    }
  }

  if (isSessionLoading) {
    return <div className="session-skeleton" aria-label={t("Загрузка профиля")} aria-busy="true"><span /><span /></div>;
  }

  if (!account) {
    return (
      <div>
        <p className="payment-status" role="status">
          {message || t("Войдите в аккаунт, чтобы активировать Premium.")}
        </p>
        <button className="button button-primary" type="button" onClick={() => openAuthModal("login")}>{t("Войти")}</button>
      </div>
    );
  }

  return (
    <div className="premium-activation">
      <button className="button button-primary" type="button" onClick={() => void activate()} disabled={busy || account.is_premium}>
        {account.is_premium ? t("Premium уже активен") : busy ? t("Активируем…") : t("Активировать Premium (демо)")}
      </button>
      {message && <p className="payment-status" role="status">{t(message)}</p>}
    </div>
  );
}
