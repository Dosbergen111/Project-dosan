"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { LiaComments } from "react-icons/lia";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useOwnerKey } from "@/components/AuthProvider";
import { loadState, saveNow, scopedStorageKey } from "@/lib/storage";
import { useLanguage } from "@/components/LanguageProvider";

type Account = { id: number; username: string };
type ChatMessage = {
  id: number;
  userId: number;
  username: string;
  message: string;
  sentAt: string;
};

export default function ChatPanel({
  account,
  active,
  isSessionLoading,
}: {
  account: Account | null;
  active: boolean;
  isSessionLoading: boolean;
}) {
  const { open: openAuthModal } = useAuthModal();
  const { t, language } = useLanguage();
  const ownerKey = useOwnerKey();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const lastMessagesJson = useRef<string | null>(null);
  const [loadedDraftKey, setLoadedDraftKey] = useState("");
  const draftKey = scopedStorageKey("chess.chat-draft.v1", ownerKey);
  const draftReady = !isSessionLoading && loadedDraftKey === draftKey;
  const latestDraft = useRef<{ key: string; text: string } | null>(null);

  const loadMessages = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/chat/messages", { cache: "no-store", signal });
    const data = (await response.json()) as { messages?: ChatMessage[]; error?: string };
    if (!response.ok) throw new Error(data.error ?? "Не удалось загрузить чат.");
    if (signal?.aborted) return;

    const nextMessages = data.messages ?? [];
    const nextMessagesJson = JSON.stringify(nextMessages);
    if (lastMessagesJson.current !== nextMessagesJson) {
      lastMessagesJson.current = nextMessagesJson;
      setMessages(nextMessages);
    }
    setError((current) => (current ? "" : current));
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      if (isSessionLoading) {
        setText("");
        setLoadedDraftKey("");
        return;
      }
      setText(loadState(draftKey, "", (value): value is string => typeof value === "string"));
      setLoadedDraftKey(draftKey);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draftKey, isSessionLoading]);

  useEffect(() => {
    if (!draftReady) return;
    latestDraft.current = { key: draftKey, text };
    saveNow(draftKey, text);
  }, [draftKey, draftReady, text]);

  useEffect(() => {
    if (!draftReady) return;
    const saveLatest = () => {
      if (latestDraft.current?.key === draftKey) saveNow(draftKey, latestDraft.current.text);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") saveLatest();
    };
    window.addEventListener("pagehide", saveLatest);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", saveLatest);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [draftKey, draftReady]);

  useEffect(() => {
    if (!active) return;

    let polling = true;
    let timer: number | undefined;
    const controller = new AbortController();
    const poll = async () => {
      try {
        await loadMessages(controller.signal);
      } catch (cause) {
        if (polling && !controller.signal.aborted) {
          const nextError = cause instanceof Error ? cause.message : "Ошибка загрузки чата.";
          setError((current) => (current === nextError ? current : nextError));
        }
      } finally {
        if (polling) timer = window.setTimeout(() => void poll(), 4000);
      }
    };
    void poll();

    return () => {
      polling = false;
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [active, loadMessages]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftReady || !account || !text.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/chat/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: text.trim() }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Не удалось отправить сообщение.");
      setText("");
      await loadMessages();
    } catch (cause) {
      const nextError = cause instanceof Error ? cause.message : "Не удалось отправить сообщение.";
      setError((current) => (current === nextError ? current : nextError));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chat-panel">
      <h2><LiaComments aria-hidden="true" /> {t("Глобальный чат")}</h2>
      <div id="chat-box" className="chat-box" aria-live="polite">
        {error && <p className="chat-error">{t(error)}</p>}
        {!messages.length && !error && <p className="chat-empty">{t("Чат пуст.")}</p>}
        {messages.map((item) => (
          <div className="chat-msg" key={item.id}>
            <strong>{item.username}</strong>
            <span> · {new Date(item.sentAt).toLocaleTimeString(language === "en" ? "en-US" : language === "kz" ? "kk-KZ" : "ru-RU", { hour: "2-digit", minute: "2-digit" })}</span>
            <p>{item.message}</p>
          </div>
        ))}
      </div>
      <form className="chat-input-row" onSubmit={sendMessage}>
        <input
          value={draftReady ? text : ""}
          onChange={(event) => setText(event.target.value)}
          placeholder={account ? t("Напишите сообщение...") : t("Войдите, чтобы писать в чат")}
          aria-label={t("Сообщение")}
          maxLength={500}
          disabled={!draftReady || !account || sending}
        />
        <button type="submit" disabled={!draftReady || !account || sending || !text.trim()}>
          {sending ? t("Отправка…") : t("Отправить")}
        </button>
      </form>
      {!account && <p className="chat-note">{t("Войдите в аккаунт, чтобы отправлять сообщения.")} <button type="button" className="link-button" onClick={() => openAuthModal("login")}>{t("Войти")}</button></p>}
    </div>
  );
}
