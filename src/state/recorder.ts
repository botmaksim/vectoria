/**
 * @file recorder.ts
 * @brief Stores coordinating WebM canvas video capture between Toolbar and GraphCanvas.
 */

import { writable } from 'svelte/store';

/** @brief Indicates whether WebM MediaRecorder capture is currently active. */
export const isRecording = writable<boolean>(false);

/** @brief Indicates whether a recorded artifact is ready. */
export const recordingReady = writable<boolean>(false);

/** @brief One-shot trigger set true to initiate canvas video recording. */
export const startRecordingTrigger = writable<boolean>(false);

/** @brief One-shot trigger set true to stop an active canvas recording. */
export const stopRecordingTrigger = writable<boolean>(false);
