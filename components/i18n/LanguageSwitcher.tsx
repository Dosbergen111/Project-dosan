"use client";

import { useLanguage } from "@/components/LanguageProvider";

export default function LanguageSwitcher() {
  const { language, ready, setLanguage, t } = useLanguage();

  return (
    <label className="language-switcher">
      <span className="language-switcher-label">{t("Язык")}</span>
      <select
        aria-label={t("Язык")}
        value={language}
        disabled={!ready}
        onChange={(event) => {
          if (event.target.value === "ru" || event.target.value === "en" || event.target.value === "kz") {
            setLanguage(event.target.value);
          }
        }}
      >
        <option value="ru">RU</option>
        <option value="en">EN</option>
        <option value="kz">KZ</option>
      </select>
    </label>
  );
}
