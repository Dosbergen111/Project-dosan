"use client";

import { useState, type FormEvent } from "react";
import { LiaEnvelopeSolid, LiaPhoneSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

const PHONE = "87755577304";
const PHONE_LINK = "+77755577304";
const EMAIL = "Divine111dark@gmail.com";

export default function SupportPanel() {
  const { t } = useLanguage();
  const [copyMessage, setCopyMessage] = useState("");

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(t("Скопировано"));
    } catch (error) {
      console.error("Could not copy support contact:", error);
      setCopyMessage(t("Не удалось скопировать. Скопируйте значение вручную."));
    }
  }

  function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const from = String(formData.get("email") ?? "").trim();
    const message = String(formData.get("message") ?? "").trim();
    const subject = `${t("Обращение в поддержку")}${name ? ` — ${name}` : ""}`;
    const body = `${message}\n\n${t("Имя")}: ${name}\n${t("Email для ответа")}: ${from}`;
    window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  return (
    <section className="support-panel" aria-labelledby="support-heading">
      <h2 id="support-heading">{t("Помощь и техподдержка")}</h2>
      <div className="support-contact-grid">
        <article className="support-contact-card">
          <h3><LiaPhoneSolid aria-hidden="true" /> {t("Телефон")}</h3>
          <a href={`tel:${PHONE_LINK}`}>{PHONE}</a>
          <button type="button" onClick={() => void copy(PHONE)}>{t("Скопировать")}</button>
        </article>
        <article className="support-contact-card">
          <h3><LiaEnvelopeSolid aria-hidden="true" /> {t("Электронная почта")}</h3>
          <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          <button type="button" onClick={() => void copy(EMAIL)}>{t("Скопировать")}</button>
        </article>
      </div>
      {copyMessage && <p role="status">{copyMessage}</p>}

      <section className="support-faq">
        <h3>{t("Частые вопросы")}</h3>
        <details>
          <summary>{t("Как работает энергия?")}</summary>
          <p>{t("Энергия расходуется на игровые действия и восстанавливается со временем. Точный баланс зависит от режима.")}</p>
        </details>
        <details>
          <summary>{t("Как работает Premium?")}</summary>
          <p>{t("Premium открывает дополнительные возможности и оформление, указанные на странице Premium.")}</p>
        </details>
        <details>
          <summary>{t("Как играть онлайн?")}</summary>
          <p>{t("Откройте раздел «Онлайн», создайте комнату или присоединитесь к игре по приглашению.")}</p>
        </details>
        <details>
          <summary>{t("Где сохраняется история?")}</summary>
          <p>{t("История авторизованного пользователя сохраняется в аккаунте. Незавершённое состояние игры хранится локально в браузере.")}</p>
        </details>
      </section>

      <form className="support-feedback" onSubmit={submitFeedback}>
        <h3>{t("Обратная связь")}</h3>
        <label>{t("Ваше имя")}<input name="name" autoComplete="name" required /></label>
        <label>{t("Ваш email")}<input name="email" type="email" autoComplete="email" required /></label>
        <label>{t("Опишите вопрос или проблему")}<textarea name="message" rows={5} required /></label>
        <button type="submit">{t("Отправить обращение")}</button>
        <p>{t("Почтовый клиент откроется с заполненным обращением.")}</p>
      </form>
    </section>
  );
}
