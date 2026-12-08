import type { CSSProperties } from "react";

export const readingStorageKey = "banco-questoes:reading:v1";
export const readingSizes = [14, 16, 18, 20] as const;
export type ReadingSize = 0 | 1 | 2 | 3;
export type ReadingFont = "comfortable" | "serif";
export type ReadingSpacing = "compact" | "comfortable" | "wide";
export type ReadingPreferences = {
  size: ReadingSize;
  font: ReadingFont;
  spacing: ReadingSpacing;
};

export const defaultReadingPreferences: Readonly<ReadingPreferences> = Object.freeze({
  size: 1,
  font: "serif",
  spacing: "comfortable",
});

const lineHeights: Record<ReadingSpacing, number> = {
  compact: 1.45,
  comfortable: 1.6,
  wide: 1.8,
};

// Same self-hosted families as the theme (app/globals.css): Source Serif 4 / Source Sans 3.
const fontFamilies: Record<ReadingFont, string> = {
  comfortable: "var(--font-sans)",
  serif: "var(--font-editorial)",
};

export function parseReadingPreferences(raw: string | null): ReadingPreferences {
  if (!raw) return defaultReadingPreferences;
  try {
    const value = JSON.parse(raw) as Partial<ReadingPreferences>;
    return {
      size: Number.isInteger(value.size) && Number(value.size) >= 0 && Number(value.size) < readingSizes.length
        ? value.size as ReadingSize : defaultReadingPreferences.size,
      font: value.font === "comfortable" || value.font === "serif" ? value.font : defaultReadingPreferences.font,
      spacing: value.spacing === "compact" || value.spacing === "wide" ? value.spacing : "comfortable",
    };
  } catch {
    return defaultReadingPreferences;
  }
}

type ReadingCssVars = CSSProperties & {
  "--question-font-size": string;
  "--question-line-height": string;
  "--question-font-family": string;
};

export function readingCssVars(preferences: ReadingPreferences): ReadingCssVars {
  return {
    "--question-font-size": `${readingSizes[preferences.size]}px`,
    "--question-line-height": String(lineHeights[preferences.spacing]),
    "--question-font-family": fontFamilies[preferences.font],
  } as ReadingCssVars;
}

type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createReadingPreferencesStore(accessStorage: () => StorageAccess | null) {
  let snapshot: ReadingPreferences = defaultReadingPreferences;
  let loaded = false;
  const listeners = new Set<() => void>();
  const storage = () => {
    try { return accessStorage(); } catch { return null; }
  };
  const readStored = () => {
    try { return storage()?.getItem(readingStorageKey) ?? null; } catch { return null; }
  };
  const notify = () => listeners.forEach((listener) => listener());
  const getSnapshot = () => {
    if (!loaded) {
      snapshot = parseReadingPreferences(readStored());
      loaded = true;
    }
    return snapshot;
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== readingStorageKey && event.key !== null) return;
    snapshot = parseReadingPreferences(event.key === null ? readStored() : event.newValue);
    loaded = true;
    notify();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
  };
  const update = (changes: Partial<ReadingPreferences>) => {
    const next = parseReadingPreferences(JSON.stringify({ ...getSnapshot(), ...changes }));
    snapshot = next;
    try { storage()?.setItem(readingStorageKey, JSON.stringify(next)); } catch { /* Browser storage can be disabled. */ }
    notify();
  };
  const reset = () => {
    snapshot = defaultReadingPreferences;
    loaded = true;
    try { storage()?.removeItem(readingStorageKey); } catch { /* Keep the current tab usable. */ }
    notify();
  };
  return { getSnapshot, subscribe, update, reset };
}

export const readingPreferencesStore = createReadingPreferencesStore(
  () => typeof window === "undefined" ? null : window.localStorage,
);
