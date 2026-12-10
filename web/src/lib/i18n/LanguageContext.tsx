"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { en, type TranslationKey } from "./en";
import { ur } from "./ur";
import {
  LANG_COOKIE_NAME,
  readLanguageCookieClient,
  writeLanguageCookie,
} from "@/lib/preferences/cookies";
import { persistAccountLanguage } from "@/lib/preferences/account-preferences";

export type Language = "en" | "ur";

const STORAGE_KEY = LANG_COOKIE_NAME;

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  en,
  ur,
};

const listeners = new Set<() => void>();

function readStoredLanguage(): Language {
  if (typeof window === "undefined") return "en";
  const cookieLang = readLanguageCookieClient();
  if (cookieLang) {
    return cookieLang;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "ur" ? "ur" : "en";
  } catch {
    return "en";
  }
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

function subscribeMounted() {
  return () => {};
}

export interface LanguageContextValue {
  lang: Language;
  dir: "ltr" | "rtl";
  isRtl: boolean;
  mounted: boolean;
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
  const mounted = useSyncExternalStore(
    subscribeMounted,
    () => true,
    () => false
  );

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
    // Keep cookie and localStorage aligned with the active language
    if (readLanguageCookieClient() !== lang) {
      writeLanguageCookie(lang);
    }
    try {
      if (window.localStorage.getItem(STORAGE_KEY) !== lang) {
        window.localStorage.setItem(STORAGE_KEY, lang);
      }
    } catch {
      // Ignore restricted storage.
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

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      const dict = DICTIONARIES[lang];
      const raw = dict[key] ?? en[key] ?? key;
      return interpolate(raw, params);
    },
    [lang]
  );

  const pick = useCallback(
    <T = string,>(enText: T, urText: T): T => (lang === "ur" ? urText : enText),
    [lang]
  );

  const translateStatus = useCallback(
    (status: string): string => {
      const key = `status.${status}` as TranslationKey;
      const dict = DICTIONARIES[lang];
      if (key in dict) {
        return dict[key];
      }
      const lowerKey = `status.${status.toLowerCase()}` as TranslationKey;
      if (lowerKey in dict) {
        return dict[lowerKey];
      }
      return status;
    },
    [lang]
  );

  const translateCategory = useCallback(
    (categoryName: string): string => {
      const key = `category.${categoryName}` as TranslationKey;
      const dict = DICTIONARIES[lang];
      if (key in dict) {
        return dict[key];
      }
      return categoryName;
    },
    [lang]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir: lang === "ur" ? "rtl" : "ltr",
      isRtl: lang === "ur",
      mounted,
      setLang,
      toggleLang,
      t,
      pick,
      translateStatus,
      translateCategory,
    }),
    [lang, mounted, setLang, toggleLang, t, pick, translateStatus, translateCategory]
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
      mounted: false,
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
