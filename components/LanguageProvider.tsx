"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import {
  isLanguage,
  translate,
  type Language,
} from "@/lib/i18n/translations";
import { loadState, saveNow } from "@/lib/storage";

const LANGUAGE_STORAGE_KEY = "chess.language.v1";

type LanguageContextValue = {
  language: Language;
  ready: boolean;
  setLanguage: (language: Language) => void;
  t: (source: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { appearance, isHydrated, updateAppearance } = useAppearance();
  const [language, setLanguageState] = useState<Language>(
    isLanguage(appearance.language) ? appearance.language : "ru",
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isHydrated || ready) return;
    let active = true;
    let storedLanguage: Language | null = null;
    try {
      const rawValue = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isLanguage(rawValue)) {
        storedLanguage = rawValue;
        saveNow(LANGUAGE_STORAGE_KEY, rawValue);
      } else {
        storedLanguage = loadState<Language | null>(
          LANGUAGE_STORAGE_KEY,
          null,
          (value): value is Language => isLanguage(value),
        );
      }
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn("Could not read the selected language from local storage.", error);
      }
    }

    const timer = window.setTimeout(() => {
      if (!active) return;
      setLanguageState(
        storedLanguage ??
          (isLanguage(appearance.language) ? appearance.language : "ru"),
      );
      setReady(true);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [appearance.language, isHydrated, ready]);

  useEffect(() => {
    if (!ready || !isHydrated) return;
    document.documentElement.lang = language === "kz" ? "kk" : language;
    if (appearance.language !== language) {
      updateAppearance({ language });
    }
    if (!saveNow(LANGUAGE_STORAGE_KEY, language) && process.env.NODE_ENV === "development") {
      console.warn("Could not save the selected language to local storage.");
    }
  }, [appearance.language, isHydrated, language, ready, updateAppearance]);

  const setLanguage = useCallback(
    (nextLanguage: Language) => {
      setLanguageState(nextLanguage);
      if (isHydrated) updateAppearance({ language: nextLanguage });
      if (!saveNow(LANGUAGE_STORAGE_KEY, nextLanguage) && process.env.NODE_ENV === "development") {
        console.warn("Could not save the selected language to local storage.");
      }
    },
    [isHydrated, updateAppearance],
  );

  const t = useCallback(
    (source: string) => translate(language, source),
    [language],
  );
  const value = useMemo(
    () => ({ language, ready, setLanguage, t }),
    [language, ready, setLanguage, t],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider.");
  }
  return context;
}
