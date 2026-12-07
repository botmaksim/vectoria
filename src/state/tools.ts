/**
 * @file tools.ts
 * @brief State management for active CAD and canvas interaction tool modes.
 */

import { writable } from 'svelte/store';
import { Logger } from '../utils/logger';

/** @brief Supported interactive canvas tool modes. */
export type ToolMode =
  | 'move'
  | 'point'
  | 'segment'
  | 'line'
  | 'polygon'
  | 'circle'
  | 'perpBisector'
  | 'perpendicular'
  | 'angleBisector'
  | 'tangent'
  | 'intersect'
  | 'delete'
  | 'midpoint'
  | 'circle3pts'
  | 'parallel'
  | 'conic';

/**
 * @brief Creates the reactive store tracking the selected canvas interaction mode.
 * @returns Store exposing subscribe and setMode.
 */
function createToolStore() {
  const { subscribe, set } = writable<ToolMode>('move');

  return {
    subscribe,
    /**
     * @brief Activates the specified geometric or navigation tool mode.
     * @param mode Target ToolMode identifier.
     */
    setMode: (mode: ToolMode): void => {
      Logger.info('Tools', `Active tool changed to: ${mode}`);
      set(mode);
    },
  };
}

/** @brief Global store tracking the currently selected canvas tool. */
export const activeTool = createToolStore();
