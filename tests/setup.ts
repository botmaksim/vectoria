/**
 * @file tests/setup.ts
 * @brief Shared Vitest JSDOM setup and per-test cleanup hooks.
 */

import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/svelte';

if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(
      this: HTMLDialogElement,
      returnValue?: string
    ) {
      if (returnValue !== undefined) {
        this.returnValue = returnValue;
      }
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

if (typeof ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (typeof Element !== 'undefined' && !Element.prototype.animate) {
  Element.prototype.animate = function animate() {
    let cancelled = false;
    const listeners = new Set<(e: Event) => void>();
    let resolveFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve;
    });

    const anim = {
      finished,
      cancel: () => {
        cancelled = true;
        resolveFinished();
      },
      play: () => {},
      pause: () => {},
      reverse: () => {},
      finish: () => {
        if (cancelled) return;
        const ev = new Event('finish') as unknown as AnimationPlaybackEvent;
        anim.onfinish?.(ev);
        listeners.forEach((cb) => cb(ev as unknown as Event));
        resolveFinished();
      },
      onfinish: null as ((ev: AnimationPlaybackEvent) => void) | null,
      addEventListener: (type: string, cb: EventListenerOrEventListenerObject) => {
        if (type === 'finish' && typeof cb === 'function') {
          listeners.add(cb);
        }
      },
      removeEventListener: (type: string, cb: EventListenerOrEventListenerObject) => {
        if (type === 'finish' && typeof cb === 'function') {
          listeners.delete(cb);
        }
      },
    };

    queueMicrotask(() => {
      anim.finish();
    });

    return anim as unknown as Animation;
  };
}

afterEach(() => {
  cleanup();
});
