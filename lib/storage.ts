const STORAGE_SCHEMA_VERSION = 1;

type StoredState = {
  schemaVersion: number;
  value: unknown;
};

export type StateValidator<T> = (value: unknown) => value is T;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesFallbackShape(value: unknown, fallback: unknown): boolean {
  if (fallback === null) return value === null;
  if (Array.isArray(fallback)) {
    if (!Array.isArray(value)) return false;
    return fallback.length === 0 || value.every((item) => matchesFallbackShape(item, fallback[0]));
  }
  if (typeof fallback === "number") return typeof value === "number" && Number.isFinite(value);
  if (typeof fallback !== "object") return typeof value === typeof fallback;
  if (!isRecord(value) || !isRecord(fallback)) return false;
  return Object.entries(fallback).every(([key, fallbackValue]) =>
    Object.prototype.hasOwnProperty.call(value, key) &&
    matchesFallbackShape(value[key], fallbackValue),
  );
}

export function loadState<T>(
  key: string,
  fallback: T,
  validate?: StateValidator<T>,
): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;

    const stored = JSON.parse(raw) as unknown;
    if (!isRecord(stored) || stored.schemaVersion !== STORAGE_SCHEMA_VERSION) {
      console.warn(`Ignoring invalid stored state for "${key}".`);
      return fallback;
    }

    const value = stored.value;
    const isValid = validate
      ? validate(value)
      : matchesFallbackShape(value, fallback);
    if (!isValid) {
      console.warn(`Ignoring invalid stored state for "${key}".`);
      return fallback;
    }

    return value as T;
  } catch (error) {
    console.warn(`Could not read stored state for "${key}":`, error);
    return fallback;
  }
}

export function saveState(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ schemaVersion: STORAGE_SCHEMA_VERSION, value } satisfies StoredState),
    );
    return true;
  } catch (error) {
    console.error(`Could not save stored state for "${key}":`, error);
    return false;
  }
}

export function removeState(key: string): boolean {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (error) {
    console.error(`Could not remove stored state for "${key}":`, error);
    return false;
  }
}

export function scopedStorageKey(namespace: string, userId: number | null): string {
  return `${namespace}.${userId === null ? "guest" : `u${userId}`}`;
}
