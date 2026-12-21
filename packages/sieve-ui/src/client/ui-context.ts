import { createContext } from "preact";
import { useContext } from "preact/hooks";

import {
  localizeText,
  type TranslationParams,
  translateUiText,
  type UiTextKey,
} from "../shared/i18n.js";
import type { LocalizedText, UiLocale } from "../shared/types.js";

export type TranslateFn = (key: UiTextKey, params?: TranslationParams) => string;

export interface UiContextValue {
  readonly locale: UiLocale;
  readonly t: TranslateFn;
  readonly lt: (text: LocalizedText) => string;
}

const defaultLocale: UiLocale = "en";

export const UiContext = createContext<UiContextValue>({
  locale: defaultLocale,
  t: (key, params) => translateUiText(defaultLocale, key, params),
  lt: (text) => localizeText(text, defaultLocale),
});

export function useUi(): UiContextValue {
  return useContext(UiContext);
}

export function createUiContextValue(locale: UiLocale): UiContextValue {
  return {
    locale,
    t: (key, params) => translateUiText(locale, key, params),
    lt: (text) => localizeText(text, locale),
  };
}
