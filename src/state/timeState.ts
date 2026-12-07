/**
 * @file timeState.ts
 * @brief Reactive simulation clock store driving timeline playback and `t`-dependent animations.
 */

import { writable } from 'svelte/store';

/** @brief Simulation timeline playback configuration and cursor position. */
export interface TimeState {
  /** @brief Current simulation time t. */
  t: number;
  /** @brief True when timeline time advances automatically each frame. */
  isPlaying: boolean;
  /** @brief Playback speed multiplier. */
  speed: number;
  /** @brief When true, wraps `t` back to 0 upon exceeding `maxT`. */
  isLooping: boolean;
  /** @brief Upper limit of the timeline scrubber range. */
  maxT: number;
}

/** @brief Global reactive timeline clock store. */
export const timeState = writable<TimeState>({
  t: 0,
  isPlaying: true,
  speed: 1.0,
  isLooping: false,
  maxT: 10,
});
