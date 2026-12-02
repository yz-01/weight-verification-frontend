/**
 * A translator the service layer can reach without React.
 *
 * The design system puts toasts in the service layer, not in components, so a
 * mutation toasts once no matter how many screens call it. But services are
 * plain modules, and `useTranslations` is a hook. This module holds a
 * translator built from the same catalogue the React tree uses, published by
 * `TranslationBridge` on mount and refreshed whenever the locale changes.
 *
 * Components must keep using `useTranslations`. This exists only for code that
 * runs outside the tree.
 */

import { createTranslator } from "next-intl";

import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";

type Messages = Record<string, unknown>;
type Translate = (key: string, values?: Record<string, unknown>) => string;

/**
 * Kept on `globalThis` (JB320): a second copy of this module - a script of
 * another build, a chunk evaluated twice - reads the translator the page
 * published instead of none, so a refusal is never shown in the server's bare
 * English (「Enter your six-digit sign-off PIN.」, 客户 11-30 事项 10 图 13).
 */
interface Runtime {
  translate: Translate | null;
  locale: Locale;
}

const RUNTIME = Symbol.for("mse.i18n.runtime");

function runtime(): Runtime {
  const holder = globalThis as unknown as Record<symbol, Runtime | undefined>;
  let found = holder[RUNTIME];
  if (!found) {
    found = { translate: null, locale: DEFAULT_LOCALE };
    holder[RUNTIME] = found;
  }
  return found;
}

export function publishTranslator(locale: Locale, messages: Messages): void {
  const shared = runtime();
  shared.locale = locale;
  const translator = createTranslator({ locale, messages: messages as never });
  shared.translate = (key, values) =>
    (translator as unknown as Translate)(key, values);
}

export function getLocale(): Locale {
  return runtime().locale;
}

/**
 * Translate a key from outside React.
 *
 * Falls back to the key itself only before the bridge has mounted, which in
 * practice means never: nothing can call a service before the tree renders.
 */
export function t(key: string, values?: Record<string, unknown>): string {
  const translate = runtime().translate;
  if (translate === null) return key;
  try {
    return translate(key, values);
  } catch {
    return key;
  }
}
