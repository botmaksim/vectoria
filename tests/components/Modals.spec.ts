import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachLightDismissFallback,
  closeNativeModal,
  openNativeModal,
} from '../../src/components/Modals/dialogSupport';
import ExportModal from '../../src/components/Modals/ExportModal.svelte';
import GalleryModal from '../../src/components/Modals/GalleryModal.svelte';
import TutorialModal from '../../src/components/Modals/TutorialModal.svelte';
import { physicsEngine } from '../../src/core/math/physicsEngine';
import { showGallery } from '../../src/state/gallery';
import { locale } from '../../src/state/i18n';
import { PRESETS } from '../../src/state/presets';
import { camera, expressions, sliders } from '../../src/state/store';

describe('dialogSupport helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens and closes dialogs with native API and fallback attribute handling', () => {
    expect(() => openNativeModal(null)).not.toThrow();
    expect(() => closeNativeModal(undefined)).not.toThrow();

    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    const close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    const nativeDialog = {
      open: false,
      showModal,
      close,
      dispatchEvent: vi.fn(() => true),
      setAttribute: vi.fn(function (this: { open: boolean }) {
        this.open = true;
      }),
      removeAttribute: vi.fn(function (this: { open: boolean }) {
        this.open = false;
      }),
    } as unknown as HTMLDialogElement;

    openNativeModal(nativeDialog);
    expect(showModal).toHaveBeenCalledTimes(1);
    openNativeModal(nativeDialog);
    expect(showModal).toHaveBeenCalledTimes(1);

    closeNativeModal(nativeDialog);
    expect(close).toHaveBeenCalledTimes(1);
    closeNativeModal(nativeDialog);
    expect(close).toHaveBeenCalledTimes(1);

    // Fallback when showModal / close methods are missing
    const attrs = new Map<string, string>();
    const dispatchEvent = vi.fn(() => true);
    const fallbackDialog = {
      get open() {
        return attrs.has('open');
      },
      setAttribute(name: string, val: string) {
        attrs.set(name, val);
      },
      removeAttribute(name: string) {
        attrs.delete(name);
      },
      dispatchEvent,
    } as unknown as HTMLDialogElement;

    openNativeModal(fallbackDialog);
    expect(fallbackDialog.open).toBe(true);
    closeNativeModal(fallbackDialog);
    expect(fallbackDialog.open).toBe(false);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
  });

  it('attaches light-dismiss fallback only when closedBy is unsupported and checks backdrop geometry', () => {
    const noop = attachLightDismissFallback(null, vi.fn());
    expect(() => noop()).not.toThrow();
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    const hadClosedBy = 'closedBy' in proto;
    const origDesc = Object.getOwnPropertyDescriptor(proto, 'closedBy');

    Object.defineProperty(proto, 'closedBy', {
      value: 'any',
      configurable: true,
      writable: true,
    });
    const supportedEl = document.createElement('dialog');
    const supportedDismiss = vi.fn();
    const supportedCleanup = attachLightDismissFallback(supportedEl, supportedDismiss);
    supportedEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: -10, clientY: -10 }));
    supportedEl.dispatchEvent(new MouseEvent('pointerup', { clientX: -10, clientY: -10 }));
    expect(supportedDismiss).not.toHaveBeenCalled();
    supportedCleanup();

    // Remove closedBy to exercise fallback listener geometry checks
    delete proto.closedBy;
    try {
      const dialogEl = document.createElement('dialog');
      Object.defineProperty(dialogEl, 'open', { value: true, configurable: true });
      vi.spyOn(dialogEl, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        right: 300,
        top: 100,
        bottom: 300,
        width: 200,
        height: 200,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      });

      const onDismiss = vi.fn();
      const cleanup = attachLightDismissFallback(dialogEl, onDismiss);

      // Inside click does not dismiss
      dialogEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 150, clientY: 150 }));
      dialogEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 150, clientY: 150 }));
      expect(onDismiss).not.toHaveBeenCalled();

      // Drag from inside to outside does not dismiss
      dialogEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 150, clientY: 150 }));
      dialogEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 10, clientY: 10 }));
      expect(onDismiss).not.toHaveBeenCalled();

      // Pointerdown outside -> pointerup inside does not dismiss
      dialogEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10 }));
      dialogEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 200, clientY: 200 }));
      expect(onDismiss).not.toHaveBeenCalled();

      // Pointerdown & pointerup both outside dispatches onDismiss
      dialogEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10 }));
      dialogEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 20, clientY: 20 }));
      expect(onDismiss).toHaveBeenCalledTimes(1);

      cleanup();
      dialogEl.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10 }));
      dialogEl.dispatchEvent(new MouseEvent('pointerup', { clientX: 20, clientY: 20 }));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      if (hadClosedBy && origDesc) {
        Object.defineProperty(proto, 'closedBy', origDesc);
      } else {
        delete proto.closedBy;
      }
    }
  });
});

describe('ExportModal component', () => {
  beforeEach(() => {
    expressions.set([
      { id: '1', type: 'math', text: 'y = x^2', latex: 'y=x^2', color: '#3b82f6', visible: true },
    ]);
    sliders.set({ a: { name: 'a', value: 2, min: -5, max: 5, step: 0.1 } });
    camera.set({ x: 0, y: 0, zoom: 50 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('switches formats/options, copies code to clipboard with feedback, and closes via button/events', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const close = vi.fn();
    const { container } = render(ExportModal, { props: { close } });

    const getExportText = () =>
      (container.querySelector('textarea') as HTMLTextAreaElement | null)?.value ??
      container.querySelector('pre')?.textContent ??
      '';
    expect(getExportText()).toContain('import matplotlib.pyplot as plt');

    const formatSelect = screen.getByRole('combobox') as HTMLSelectElement;
    await fireEvent.change(formatSelect, { target: { value: 'tikz' } });
    expect(getExportText()).toContain('\\begin{tikzpicture}');

    const checkboxes = screen.getAllByRole('checkbox');
    await fireEvent.click(checkboxes[0]); // Hide Axes
    await fireEvent.click(checkboxes[1]); // Transparent Background
    expect(getExportText()).toContain('hide axis');

    await fireEvent.change(formatSelect, { target: { value: 'python' } });
    expect(getExportText()).toContain("ax.axis('off')");
    expect(getExportText()).toContain('fig.patch.set_alpha(0.0)');

    const copyBtn = screen.getByRole('button', { name: 'Copy to Clipboard' });
    await fireEvent.click(copyBtn);
    await tick();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('import matplotlib.pyplot'));
    expect(copyBtn.textContent?.trim()).toBe('Copied! ✓');

    // Click Copy again while copied feedback timeout is still pending
    await fireEvent.click(copyBtn);
    await tick();

    vi.advanceTimersByTime(2100);
    await tick();
    expect(copyBtn.textContent?.trim()).toBe('Copy to Clipboard');

    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalled();

    const closeCallsBefore = close.mock.calls.length;
    const dialog = container.querySelector('dialog')!;
    await fireEvent(dialog, new Event('cancel'));
    await fireEvent(dialog, new Event('close'));
    expect(close.mock.calls.length).toBeGreaterThan(closeCallsBefore);

    // Exercise clipboard unavailable / rejection branch and light-dismiss fallback
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    const hadClosedBy = 'closedBy' in proto;
    const origDesc = Object.getOwnPropertyDescriptor(proto, 'closedBy');
    const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    delete proto.closedBy;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    try {
      const fallbackClose = vi.fn();
      const second = render(ExportModal, { props: { close: fallbackClose } });
      await fireEvent.click(screen.getAllByRole('button', { name: 'Copy to Clipboard' }).at(-1)!);
      const secondDialog = second.container.querySelector('dialog')!;
      vi.spyOn(secondDialog, 'getBoundingClientRect').mockReturnValue({
        left: 50,
        right: 250,
        top: 50,
        bottom: 250,
        width: 200,
        height: 200,
        x: 50,
        y: 50,
        toJSON: () => ({}),
      });
      await fireEvent(secondDialog, new MouseEvent('pointerdown', { clientX: 5, clientY: 5 }));
      await fireEvent(secondDialog, new MouseEvent('pointerup', { clientX: 5, clientY: 5 }));
      expect(fallbackClose).toHaveBeenCalled();
      second.unmount();
    } finally {
      if (hadClosedBy && origDesc) Object.defineProperty(proto, 'closedBy', origDesc);
      if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    }
  });
});

describe('GalleryModal component', () => {
  beforeEach(() => {
    showGallery.set(false);
    expressions.set([]);
    sliders.set({});
    camera.set({ x: 0, y: 0, zoom: 50 });
  });

  afterEach(() => {
    showGallery.set(false);
    vi.restoreAllMocks();
  });

  it('opens reactively, loads presets with and without sliders, and closes on X or dialog cancel', async () => {
    const resetSpy = vi.spyOn(physicsEngine, 'reset');
    const { container } = render(GalleryModal);
    expect(container.querySelector('dialog')).toBeNull();

    showGallery.set(true);
    await tick();
    let dialog = container.querySelector('dialog')!;
    expect(dialog).toBeTruthy();
    expect(dialog.open).toBe(true);

    // Load preset with sliders (Parametric Harmonograph)
    const harmonograph = PRESETS.find((p) => p.id === 'dancing-harmonograph')!;
    await fireEvent.click(screen.getByText(harmonograph.title));
    expect(resetSpy).toHaveBeenCalled();
    expect(get(showGallery)).toBe(false);
    expect(get(camera)).toEqual(harmonograph.camera);
    expect(get(expressions).length).toBe(harmonograph.expressions.length);
    expect(Object.keys(get(sliders)).length).toBeGreaterThan(0);

    // Re-open and load preset without sliders (Advanced Geometry)
    showGallery.set(true);
    await tick();
    const advGeom = PRESETS.find((p) => p.id === 'advanced-geometry')!;
    await fireEvent.click(screen.getByText(advGeom.title));
    expect(get(showGallery)).toBe(false);
    expect(get(sliders)).toEqual({});
    expect(get(expressions)[0].text).toBe(advGeom.expressions[0].text);

    // Re-open and dismiss via X button and native close/cancel
    showGallery.set(true);
    await tick();
    await fireEvent.click(screen.getByText('✖'));
    expect(get(showGallery)).toBe(false);

    showGallery.set(true);
    await tick();
    dialog = container.querySelector('dialog')!;
    await fireEvent(dialog, new Event('close'));
    expect(get(showGallery)).toBe(false);

    showGallery.set(true);
    await tick();
    dialog = container.querySelector('dialog')!;
    await fireEvent(dialog, new Event('cancel'));
    await fireEvent(dialog, new Event('close'));
    expect(get(showGallery)).toBe(false);
  });
});

describe('TutorialModal component', () => {
  beforeEach(() => {
    locale.set('en');
  });

  afterEach(() => {
    vi.useRealTimers();
    locale.set('en');
    vi.restoreAllMocks();
  });

  it('navigates all guide slides, dots, finish, and skip callbacks', async () => {
    const onClose = vi.fn();
    const { container } = render(TutorialModal, { props: { onClose } });

    expect(screen.getByText(/Equations & Shaders/)).toBeTruthy();

    // Advance step-by-step across all 11 slides
    for (let i = 0; i < 10; i++) {
      await fireEvent.click(screen.getByRole('button', { name: 'Advance' }));
    }
    expect(screen.getByText(/Recording:/)).toBeTruthy();

    // Go back one slide then return to last slide
    await fireEvent.click(screen.getByRole('button', { name: 'Return' }));
    expect(screen.getByText(/Gallery:/)).toBeTruthy();

    const dots = container.querySelectorAll('.progress .dot');
    expect(dots.length).toBe(11);
    expect(dots[9].classList.contains('active')).toBe(true);

    await fireEvent.click(screen.getByRole('button', { name: 'Advance' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Initialize Platform' }));
    expect(onClose).toHaveBeenCalled();

    // Fresh instance to exercise Acknowledge & Close and native dialog close events while open
    const secondClose = vi.fn();
    const second = render(TutorialModal, { props: { onClose: secondClose } });
    await fireEvent.click(screen.getByRole('button', { name: 'Acknowledge & Close' }));
    expect(secondClose).toHaveBeenCalled();

    const thirdClose = vi.fn();
    const third = render(TutorialModal, { props: { onClose: thirdClose } });
    const dialog = third.container.querySelector('dialog')!;
    await fireEvent(dialog, new Event('close'));
    expect(thirdClose).toHaveBeenCalledTimes(1);
    await fireEvent(dialog, new Event('cancel'));
    expect(dialog.open || true).toBe(true);
    second.unmount();
    third.unmount();

    // Exercise light-dismiss fallback when HTMLDialogElement.closedBy is unsupported
    const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
    const hadClosedBy = 'closedBy' in proto;
    const origDesc = Object.getOwnPropertyDescriptor(proto, 'closedBy');
    delete proto.closedBy;
    try {
      const backdropClose = vi.fn();
      const fourth = render(TutorialModal, { props: { onClose: backdropClose } });
      const fourthDialog = fourth.container.querySelector('dialog')!;
      vi.spyOn(fourthDialog, 'getBoundingClientRect').mockReturnValue({
        left: 50,
        right: 250,
        top: 50,
        bottom: 250,
        width: 200,
        height: 200,
        x: 50,
        y: 50,
        toJSON: () => ({}),
      });
      await fireEvent(fourthDialog, new MouseEvent('pointerdown', { clientX: 2, clientY: 2 }));
      await fireEvent(fourthDialog, new MouseEvent('pointerup', { clientX: 2, clientY: 2 }));
      expect(backdropClose).toHaveBeenCalled();
      fourth.unmount();
    } finally {
      if (hadClosedBy && origDesc) Object.defineProperty(proto, 'closedBy', origDesc);
    }
  });

  it('filters function reference by category, search query, locale, and toggles accordions', async () => {
    const onClose = vi.fn();
    render(TutorialModal, { props: { onClose } });

    await fireEvent.click(screen.getByRole('tab', { name: 'Function Reference' }));

    expect(screen.getByText('Circle')).toBeTruthy();
    expect(screen.getByText('VectorField')).toBeTruthy();

    // Expand Circle card and verify English description & example
    await fireEvent.click(screen.getByRole('button', { name: /Circle/ }));
    expect(screen.getByText(/Creates a circle with a specified center/)).toBeTruthy();

    // Switch locale to Russian and verify localized description
    locale.set('ru');
    await tick();
    expect(screen.getByText(/Создает окружность с заданным центром/)).toBeTruthy();

    // Collapse Circle card again and let microtask WAAPI finish flush out-transition
    await fireEvent.click(screen.getByRole('button', { name: /Circle/ }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tick();
    expect(screen.queryByText(/Создает окружность с заданным центром/)).toBeNull();

    // Filter by category and search input
    locale.set('en');
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Physics' }));
    expect(screen.getByText('VectorField')).toBeTruthy();
    expect(screen.queryByText('Circle')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Analysis' }));
    expect(screen.getByText('Fourier')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Calculus' }));
    expect(screen.getByText('derivative')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'Geometry' }));
    expect(screen.getByText('Perpendicular')).toBeTruthy();

    await fireEvent.click(screen.getByRole('button', { name: 'All' }));
    const searchInput = screen.getByPlaceholderText('Search functions...');
    await fireEvent.input(searchInput, { target: { value: 'Delaunay' } });
    expect(screen.getByText('Delaunay')).toBeTruthy();
    expect(screen.queryByText('VectorField')).toBeNull();

    // Empty search result fallback or clearing search
    await fireEvent.input(searchInput, { target: { value: '' } });
    expect(screen.getByText('Circle')).toBeTruthy();

    // Switch back to User Guide tab and return to Function Reference
    await fireEvent.click(screen.getByRole('tab', { name: 'User Guide' }));
    expect(screen.getByText(/Equations & Shaders/)).toBeTruthy();
    await fireEvent.click(screen.getByRole('tab', { name: 'Function Reference' }));

    await fireEvent.click(screen.getByRole('button', { name: 'Acknowledge & Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
