import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { PRESETS } from '../../src/state/presets';
import { showGallery } from '../../src/state/gallery';
import {
  isRecording,
  recordingReady,
  startRecordingTrigger,
  stopRecordingTrigger,
} from '../../src/state/recorder';
import { timeState } from '../../src/state/timeState';

describe('Auxiliary State Stores & Presets', () => {
  it('validates gallery modal store toggling', () => {
    expect(get(showGallery)).toBe(false);
    showGallery.set(true);
    expect(get(showGallery)).toBe(true);
    showGallery.set(false);
  });

  it('validates recorder coordination trigger stores', () => {
    expect(get(isRecording)).toBe(false);
    expect(get(recordingReady)).toBe(false);
    startRecordingTrigger.set(true);
    expect(get(startRecordingTrigger)).toBe(true);
    stopRecordingTrigger.set(true);
    expect(get(stopRecordingTrigger)).toBe(true);
    startRecordingTrigger.set(false);
    stopRecordingTrigger.set(false);
  });

  it('validates timeState initial fields and mutations', () => {
    const initial = get(timeState);
    expect(initial).toEqual({
      t: 0,
      isPlaying: true,
      speed: 1.0,
      isLooping: false,
      maxT: 10,
    });
    timeState.update((s) => ({ ...s, t: 2.5, isLooping: true }));
    expect(get(timeState).t).toBe(2.5);
    timeState.set(initial);
  });

  it('validates all gallery PRESETS have unique IDs, camera configs, and expressions', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(3);
    const ids = new Set<string>();
    for (const preset of PRESETS) {
      expect(preset.id).toBeTruthy();
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.title.length).toBeGreaterThan(0);
      expect(preset.camera.zoom).toBeGreaterThan(0);
      expect(Array.isArray(preset.expressions)).toBe(true);
      expect(preset.expressions.length).toBeGreaterThan(0);
    }
  });
});
