const STORAGE_SCHEMA_VERSION = 2;

type StoredState = {
  schemaVersion: number;
  savedAt: string;
  value: unknown;
};

export type StateValidator<T> = (value: unknown) => value is T;
export type StorageEntry = {
  key: string;
  size: number;
  savedAt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function warn(message: string, ...details: unknown[]) {
  if (process.env.NODE_ENV === "development") console.warn(message, ...details);
}

function notifyStorageChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("chess-storage-change"));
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

function isQuotaExceeded(error: unknown): boolean {
  return error instanceof DOMException && (
    error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
  );
}

export function loadState<T>(
  key: string,
  fallback: T,
  validate?: StateValidator<T>,
): T {
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch (error) {
    warn(`Could not read stored state for "${key}" (storage access failed).`, error);
    return fallback;
  }
  if (raw === null) return fallback;

  let stored: unknown;
  try {
    stored = JSON.parse(raw) as unknown;
  } catch (error) {
    warn(`Ignoring stored state for "${key}" (invalid JSON).`, error);
    return fallback;
  }
  if (!isRecord(stored)) {
    warn(`Ignoring stored state for "${key}" (expected a storage envelope).`);
    return fallback;
  }
  if (stored.schemaVersion !== 1 && stored.schemaVersion !== STORAGE_SCHEMA_VERSION) {
    warn(`Ignoring stored state for "${key}" (unsupported schema version: ${String(stored.schemaVersion)}).`);
    return fallback;
  }
  if (!Object.prototype.hasOwnProperty.call(stored, "value")) {
    warn(`Ignoring stored state for "${key}" (missing value).`);
    return fallback;
  }

  const value = stored.value;
  const isValid = validate
    ? validate(value)
    : matchesFallbackShape(value, fallback);
  if (!isValid) {
    warn(`Ignoring stored state for "${key}" (value failed validation).`);
    return fallback;
  }

  if (stored.schemaVersion === 1) {
    saveNow(key, value, typeof stored.savedAt === "string" ? stored.savedAt : undefined);
  }
  return value as T;
}

export function saveNow(key: string, value: unknown, savedAt?: string): boolean {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: STORAGE_SCHEMA_VERSION,
        savedAt: savedAt && Number.isFinite(Date.parse(savedAt)) ? savedAt : new Date().toISOString(),
        value,
      } satisfies StoredState),
    );
    notifyStorageChanged();
    return true;
  } catch (error) {
    if (isQuotaExceeded(error)) {
      console.error(`Could not save stored state for "${key}" (local storage quota exceeded).`, error);
    } else {
      console.error(`Could not save stored state for "${key}".`, error);
    }
    return false;
  }
}

export const saveState = saveNow;

export function getStoredStateTimestamp(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && typeof parsed.savedAt === "string" && Number.isFinite(Date.parse(parsed.savedAt))) {
      return parsed.savedAt;
    }
    warn(`Could not read saved timestamp for "${key}" (missing or invalid timestamp).`);
    return null;
  } catch (error) {
    warn(`Could not read saved timestamp for "${key}".`, error);
    return null;
  }
}

export function removeState(key: string): boolean {
  try {
    localStorage.removeItem(key);
    notifyStorageChanged();
    return true;
  } catch (error) {
    console.error(`Could not remove stored state for "${key}":`, error);
    return false;
  }
}

export function listStoredStates(): StorageEntry[] {
  const entries: StorageEntry[] = [];
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key?.startsWith("chess.")) continue;
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      let savedAt: string | null = null;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isRecord(parsed) && typeof parsed.savedAt === "string") savedAt = parsed.savedAt;
      } catch {
        warn(`Could not read saved timestamp for "${key}" (invalid JSON).`);
      }
      entries.push({ key, size: new Blob([raw]).size, savedAt });
    }
  } catch (error) {
    console.error("Could not list locally stored chess data:", error);
  }
  return entries.sort((left, right) => left.key.localeCompare(right.key));
}

export function exportStoredStates(): Record<string, string> {
  const data: Record<string, string> = {};
  for (const { key } of listStoredStates()) {
    const raw = localStorage.getItem(key);
    if (raw !== null) data[key] = raw;
  }
  return data;
}

export function importStoredStates(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  if (!entries.length || entries.some(([key, raw]) =>
    !key.startsWith("chess.") || /token|password|secret/i.test(key) || typeof raw !== "string"
  )) return false;

  const parsedEntries: Array<[string, string]> = [];
  for (const [key, raw] of entries) {
    if (typeof raw !== "string") return false;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        !isRecord(parsed) ||
        (parsed.schemaVersion !== 1 && parsed.schemaVersion !== STORAGE_SCHEMA_VERSION) ||
        !Object.prototype.hasOwnProperty.call(parsed, "value")
      ) return false;
      parsedEntries.push([key, raw]);
    } catch {
      return false;
    }
  }

  try {
    for (const [key, raw] of parsedEntries) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.schemaVersion === 1) {
        if (!saveNow(key, parsed.value, typeof parsed.savedAt === "string" ? parsed.savedAt : undefined)) return false;
      } else {
        localStorage.setItem(key, raw);
      }
    }
    notifyStorageChanged();
    return true;
  } catch (error) {
    console.error("Could not import local chess data:", error);
    return false;
  }
}

export function clearStoredStates(): boolean {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key): key is string => key?.startsWith("chess.") === true);
    for (const key of keys) localStorage.removeItem(key);
    notifyStorageChanged();
    return true;
  } catch (error) {
    console.error("Could not clear local chess data:", error);
    return false;
  }
}

export function scopedStorageKey(namespace: string, owner: string | number | null): string {
  const normalizedOwner = owner === null ? "guest" : typeof owner === "number" ? `u${owner}` : owner;
  return `${namespace}.${normalizedOwner}`;
}
