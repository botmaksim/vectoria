/**
 * @file settings.ts
 * @brief Application viewport and rendering preferences store.
 */

import { writable } from 'svelte/store';
import { Logger } from '../utils/logger';

/** @brief Available coordinate grid display modes. */
export type GridType = 'cartesian' | 'polar' | 'none';

/** @brief Global settings store shape. */
export interface SettingsState {
  /** @brief Active theme identifier. */
  theme: string;
  /** @brief Selected coordinate grid layout mode. */
  gridType: GridType;
}

/**
 * @brief Creates the reactive application settings store.
 * @returns Store exposing subscribe, set, toggleGridType, and setGrid.
 */
function createSettingsStore() {
  const { subscribe, set, update } = writable<SettingsState>({
    theme: 'light',
    gridType: 'cartesian',
  });

  return {
    subscribe,
    set,
    /**
     * @brief Cycles the coordinate grid through 'cartesian' -> 'polar' -> 'none'.
     */
    toggleGridType: (): void => {
      update((state) => {
        const types: GridType[] = ['cartesian', 'polar', 'none'];
        const nextType = types[(types.indexOf(state.gridType) + 1) % types.length];
        Logger.debug('SettingsStore', `Toggled Grid Type: ${nextType}`);
        return { ...state, gridType: nextType };
      });
    },
    /**
     * @brief Sets the coordinate grid display mode explicitly.
     * @param gridType Target grid mode.
     */
    setGrid: (gridType: GridType): void => {
      Logger.info('Settings', `Set grid type to: ${gridType}`);
      update((state) => ({ ...state, gridType }));
    },
  };
}

/** @brief Shared application settings store singleton. */
export const settings = createSettingsStore();
