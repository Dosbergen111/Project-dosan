"use client";

import type { Account } from "@/components/AuthProvider";

type ProfileData = Account & { error?: string };

export async function fetchCurrentSession(signal?: AbortSignal): Promise<Account | null> {
  const response = await fetch("/api/profile", {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (response.status === 401 || response.status === 403) return null;

  let data: ProfileData;
  try {
    data = (await response.json()) as ProfileData;
  } catch {
    if (!response.ok) {
      throw new Error(`Ошибка профиля (${response.status}).`);
    }
    throw new Error("Сервер вернул некорректный ответ профиля.");
  }

  if (!response.ok) {
    throw new Error(data.error ?? `Ошибка профиля (${response.status}).`);
  }
  return data;
}
