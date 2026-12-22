"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { en, type TranslationKey } from "./en";
import {
  LANG_COOKIE_NAME,
  readLanguageCookieClient,
  readStoredLanguagePreferenceClient,
  writeLanguageCookie,
} from "@/lib/preferences/cookies";
import { persistAccountLanguage } from "@/lib/preferences/account-preferences";

export type Language = "en" | "ur";
type Dictionary = Record<TranslationKey, string>;

const STORAGE_KEY = LANG_COOKIE_NAME;

let loadedUrduDict: Dictionary | null = null;
let urduDictPromise: Promise<Dictionary> | null = null;

export function preloadUrduDictionary(): Promise<Dictionary> {
  if (loadedUrduDict) return Promise.resolve(loadedUrduDict);
  if (!urduDictPromise) {
    urduDictPromise = import("./ur").then((mod) => {
      loadedUrduDict = mod.ur;
      return mod.ur;
    });
  }
  return urduDictPromise;
}

const listeners = new Set<() => void>();

function readStoredLanguage(): Language {
  if (typeof window === "undefined") return "en";
  return readStoredLanguagePreferenceClient() ?? "en";
}

if (typeof window !== "undefined" && readStoredLanguage() === "ur") {
  void preloadUrduDictionary();
}

let revealSkipTimer: number | null = null;

function suppressRevealsForLanguageSwitch() {
  if (typeof window === "undefined") return;
  document.documentElement.dataset.reveal = "skip";
  if (revealSkipTimer !== null) {
    window.clearTimeout(revealSkipTimer);
  }
  revealSkipTimer = window.setTimeout(() => {
    delete document.documentElement.dataset.reveal;
    revealSkipTimer = null;
  }, 1000);
}

export function syncStoredLanguageClient(next: Language) {
  if (next === "ur") {
    void preloadUrduDictionary();
  }
  suppressRevealsForLanguageSwitch();
  writeLanguageCookie(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage write errors (private browsing / restricted storage).
  }
  listeners.forEach((listener) => listener());
}

function writeStoredLanguage(next: Language) {
  syncStoredLanguageClient(next);
}

function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export interface LanguageContextValue {
  lang: Language;
  dir: "ltr" | "rtl";
  isRtl: boolean;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  /** Convenience inline bilingual helper for page-specific copy */
  pick: <T = string>(enText: T, urText: T) => T;
  /** Translate a database status string without altering backend values */
  translateStatus: (status: string) => string;
  /** Translate a database trade category name without altering backend values */
  translateCategory: (categoryName: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function interpolate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) => {
    const val = params[token];
    return val !== undefined ? String(val) : `{${token}}`;
  });
}

export function LanguageProvider({
  initialLang = "en",
  urduFontClassName,
  children,
}: {
  initialLang?: Language;
  urduFontClassName?: string;
  children: ReactNode;
}) {
  // Hydration-safe external store: SSR and first hydration pass both use `initialLang`
  // read from the `prolink_lang` cookie, avoiding flicker and hydration mismatches.
  const getServerSnapshot = useCallback((): Language => initialLang, [initialLang]);
  const lang = useSyncExternalStore(
    subscribeLanguage,
    readStoredLanguage,
    getServerSnapshot
  );
  const [urDict, setUrDict] = useState<Dictionary | null>(() => loadedUrduDict);

  useEffect(() => {
    if (lang !== "ur" || urDict) return;
    let active = true;
    void preloadUrduDictionary().then((dict) => {
      if (active) setUrDict(dict);
    });
    return () => {
      active = false;
    };
  }, [lang, urDict]);

  useEffect(() => {
    const dir = lang === "ur" ? "rtl" : "ltr";
    document.documentElement.dir = dir;
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    // Load the Urdu font variable class only when Urdu is active
    if (urduFontClassName) {
      if (lang === "ur") {
        document.documentElement.classList.add(urduFontClassName);
      } else {
        document.documentElement.classList.remove(urduFontClassName);
      }
    }
    // Keep cookie and localStorage aligned only when an explicit preference exists
    const explicit = readStoredLanguagePreferenceClient();
    if (explicit) {
      if (readLanguageCookieClient() !== explicit) {
        writeLanguageCookie(explicit);
      }
      try {
        if (window.localStorage.getItem(STORAGE_KEY) !== explicit) {
          window.localStorage.setItem(STORAGE_KEY, explicit);
        }
      } catch {
        // Ignore restricted storage.
      }
    }
  }, [lang, urduFontClassName]);

  const setLang = useCallback((next: Language) => {
    writeStoredLanguage(next);
    void persistAccountLanguage(next);
  }, []);

  const toggleLang = useCallback(() => {
    const current = readStoredLanguage();
    const next: Language = current === "en" ? "ur" : "en";
    writeStoredLanguage(next);
    void persistAccountLanguage(next);
  }, []);

  const activeDict = lang === "ur" && urDict ? urDict : en;

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      const raw = activeDict[key] ?? en[key] ?? key;
      return interpolate(raw, params);
    },
    [activeDict]
  );

  const pick = useCallback(
    <T = string,>(enText: T, urText: T): T => (lang === "ur" ? urText : enText),
    [lang]
  );

  const translateStatus = useCallback(
    (status: string): string => {
      const key = `status.${status}` as TranslationKey;
      if (key in activeDict) {
        return activeDict[key];
      }
      const lowerKey = `status.${status.toLowerCase()}` as TranslationKey;
      if (lowerKey in activeDict) {
        return activeDict[lowerKey];
      }
      return status;
    },
    [activeDict]
  );

  const translateCategory = useCallback(
    (categoryName: string): string => {
      const key = `category.${categoryName}` as TranslationKey;
      if (key in activeDict) {
        return activeDict[key];
      }
      return categoryName;
    },
    [activeDict]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir: lang === "ur" ? "rtl" : "ltr",
      isRtl: lang === "ur",
      setLang,
      toggleLang,
      t,
      pick,
      translateStatus,
      translateCategory,
    }),
    [lang, setLang, toggleLang, t, pick, translateStatus, translateCategory]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: "en",
      dir: "ltr",
      isRtl: false,
      setLang: () => {},
      toggleLang: () => {},
      t: (key, params) => interpolate(en[key] ?? key, params),
      pick: (enText) => enText,
      translateStatus: (s) => s,
      translateCategory: (c) => c,
    };
  }
  return ctx;
}
