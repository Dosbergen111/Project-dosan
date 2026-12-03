"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useAuth, type Account } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { LiaSignInAltSolid, LiaTimesSolid, LiaUserPlusSolid } from "react-icons/lia";
import { useLanguage } from "@/components/LanguageProvider";

export default function GameAuthModal() {
  const { t } = useLanguage();
  const { account, setAccount } = useAuth();
  const { isOpen, tab: authMode, close, selectTab, restoreFocus } = useAuthModal();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [fieldError, setFieldError] = useState<{ field: "username" | "password"; message: string } | null>(null);
  const loginTabRef = useRef<HTMLButtonElement>(null);
  const registerTabRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const activeIndex = activeElement instanceof HTMLElement
        ? Array.from(focusable).indexOf(activeElement)
        : -1;
      if (event.shiftKey && activeIndex <= 0) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreFocus();
    };
  }, [isOpen, close, restoreFocus]);

  function switchMode(mode: "login" | "register") {
    selectTab(mode);
    setPassword("");
    setMessage("");
    setFieldError(null);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const tabs = [loginTabRef.current, registerTabRef.current];
    const currentIndex = tabs.indexOf(event.currentTarget);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex + tabs.length - 1) % tabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    const nextMode = nextIndex === 0 ? "login" : "register";
    switchMode(nextMode);
    tabs[nextIndex]?.focus();
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setFieldError(null);
    try {
      const submittedPassword = password;
      const response = await fetch(`/api/${authMode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: submittedPassword }),
      });
      const data = await response.json() as Account & {
        error?: string;
        field?: "username" | "password";
      };
      if (!response.ok) {
        if (data.field) {
          setFieldError({ field: data.field, message: t(data.error ?? "Проверьте это поле.") });
        } else {
          setMessage(t(data.error ?? `Ошибка запроса (${response.status}).`));
        }
        return;
      }
      setAccount(data);
      setPassword("");
      close();
      setMessage("");
    } catch (error) {
      setMessage(t(error instanceof Error ? error.message : "Не удалось выполнить запрос."));
    } finally {
      setBusy(false);
    }
  }

  if (!isOpen || account) return null;

  return (
    <div className="auth-modal" onClick={(event) => event.target === event.currentTarget && close()}>
      <div ref={dialogRef} className="auth-modal-content" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <div className="auth-modal-header">
          <h2 id="auth-modal-title" className="auth-modal-title">{t("Авторизация")}</h2>
          <div className="auth-modal-tabs" role="tablist" aria-label={t("Авторизация")}>
            <button
              ref={loginTabRef}
              id="auth-login-tab"
              type="button"
              role="tab"
              aria-selected={authMode === "login"}
              aria-controls="auth-form-panel"
              tabIndex={authMode === "login" ? 0 : -1}
              disabled={busy}
              onClick={() => switchMode("login")}
              onKeyDown={handleTabKeyDown}
            >
              {t("Вход")}
            </button>
            <button
              ref={registerTabRef}
              id="auth-register-tab"
              type="button"
              role="tab"
              aria-selected={authMode === "register"}
              aria-controls="auth-form-panel"
              tabIndex={authMode === "register" ? 0 : -1}
              disabled={busy}
              onClick={() => switchMode("register")}
              onKeyDown={handleTabKeyDown}
            >
              {t("Регистрация")}
            </button>
          </div>
        </div>
        <button className="auth-modal-close" type="button" onClick={close} aria-label={t("Закрыть")}><LiaTimesSolid size={20} aria-hidden="true" /></button>
        <form id="auth-form-panel" role="tabpanel" aria-labelledby={authMode === "login" ? "auth-login-tab" : "auth-register-tab"} onSubmit={handleAuth}>
          <div className="auth-form-group">
            <label htmlFor="auth-username">{t("Имя пользователя")}</label>
            <input
              id="auth-username"
              autoComplete="username"
              required
              minLength={authMode === "register" ? 3 : undefined}
              maxLength={authMode === "register" ? 20 : 50}
              pattern={authMode === "register" ? "[A-Za-z0-9_]{3,20}" : undefined}
              title={authMode === "register" ? t("От 3 до 20 символов: латиница, цифры и _.") : undefined}
              aria-invalid={fieldError?.field === "username"}
              aria-describedby={fieldError?.field === "username" ? "auth-username-error" : undefined}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                if (fieldError?.field === "username") setFieldError(null);
              }}
            />
            {fieldError?.field === "username" && <div id="auth-username-error" className="auth-error" role="alert">{fieldError.message}</div>}
          </div>
          <div className="auth-form-group">
            <label htmlFor="auth-password">{t("Пароль")}</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={authMode === "login" ? "current-password" : "new-password"}
              required
              minLength={authMode === "register" ? 8 : undefined}
              aria-invalid={fieldError?.field === "password"}
              aria-describedby={fieldError?.field === "password" ? "auth-password-error" : undefined}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldError?.field === "password") setFieldError(null);
              }}
            />
            {fieldError?.field === "password" && <div id="auth-password-error" className="auth-error" role="alert">{fieldError.message}</div>}
          </div>
          {message && <div className="auth-error" role="alert">{message}</div>}
          <button type="submit" className="auth-submit-btn" disabled={busy}>
            {busy ? t("Подождите…") : authMode === "register" ? <><LiaUserPlusSolid aria-hidden="true" /> {t("Зарегистрироваться")}</> : <><LiaSignInAltSolid aria-hidden="true" /> {t("Войти")}</>}
          </button>
        </form>
      </div>
    </div>
  );
}
