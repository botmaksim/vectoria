/**
 * @file theme.ts
 * @brief Application theme management store synchronized with DOM attributes and color-scheme metadata.
 */

import { writable } from 'svelte/store';
import { Logger } from '../utils/logger';

/** @brief Available application visual themes. */
export type Theme = 'light' | 'dark';

/**
 * @brief Applies the resolved theme to `document.documentElement` and `<meta name="color-scheme">`.
 * @param targetTheme Active theme ('light' or 'dark').
 */
function applyThemeToDocument(targetTheme: Theme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', targetTheme);
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', targetTheme);
  }
}

/**
 * @brief Creates the reactive theme store detecting system color scheme preferences.
 * @returns Store exposing subscribe, toggle, and init methods.
 */
function createThemeStore() {
  const isDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme: Theme = isDark ? 'dark' : 'light';
  Logger.info('Theme', `Detected initial system theme preference: ${initialTheme}`);

  const { subscribe, update } = writable<Theme>(initialTheme);

  return {
    subscribe,
    /**
     * @brief Toggles the active theme between 'light' and 'dark' and updates DOM attributes.
     */
    toggle: (): void => {
      update((t) => {
        const newTheme: Theme = t === 'light' ? 'dark' : 'light';
        Logger.info('Theme', `User toggled theme. Switching to: ${newTheme}`);
        applyThemeToDocument(newTheme);
        return newTheme;
      });
    },
    /**
     * @brief Applies the initial detected theme onto the DOM root element.
     */
    init: (): void => {
      Logger.debug('Theme', 'Initializing theme in DOM.');
      applyThemeToDocument(initialTheme);
    },
  };
}

/** @brief Global theme store singleton. */
export const theme = createThemeStore();
