import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Toolbar from '../../src/components/Toolbar.svelte';
import { showGallery } from '../../src/state/gallery';
import { locale } from '../../src/state/i18n';
import { isRecording, startRecordingTrigger, stopRecordingTrigger } from '../../src/state/recorder';
import { settings } from '../../src/state/settings';
import { camera, expressions, sliders, tickerActive } from '../../src/state/store';
import { theme } from '../../src/state/theme';

describe('Toolbar component', () => {
  beforeEach(() => {
    localStorage.clear();
    expressions.set([
      { id: '1', type: 'math', text: 'y = x^2', latex: 'y=x^2', color: '#3b82f6', visible: true },
    ]);
    sliders.set({ a: { name: 'a', value: 1, min: -10, max: 10, step: 0.1 } });
    camera.set({ x: 0, y: 0, zoom: 50 });
    settings.set({ theme: 'light', gridType: 'cartesian' });
    locale.set('en');
    isRecording.set(false);
    startRecordingTrigger.set(false);
    stopRecordingTrigger.set(false);
    tickerActive.set(false);
    showGallery.set(false);
  });

  afterEach(() => {
    document.querySelectorAll('.webgl-layer, .canvas-layer').forEach((el) => el.remove());
    vi.restoreAllMocks();
  });

  it('toggles toolbar collapse, ticker, grid type, theme, recording triggers, gallery, and locale', async () => {
    const { container } = render(Toolbar);

    await fireEvent.click(screen.getByLabelText('Toggle Ticker'));
    expect(get(tickerActive)).toBe(true);

    await fireEvent.click(screen.getByLabelText('Toggle Grid'));
    expect(get(settings).gridType).toBe('polar');
    await fireEvent.click(screen.getByLabelText('Toggle Grid'));
    expect(get(settings).gridType).toBe('none');

    const themeBefore = get(theme);
    await fireEvent.click(screen.getByLabelText('Toggle theme'));
    expect(get(theme)).not.toBe(themeBefore);

    await fireEvent.click(screen.getByLabelText('Record Video'));
    expect(get(startRecordingTrigger)).toBe(true);
    isRecording.set(true);
    await fireEvent.click(screen.getByLabelText('Record Video'));
    expect(get(stopRecordingTrigger)).toBe(true);

    await fireEvent.click(screen.getByLabelText('Gallery'));
    expect(get(showGallery)).toBe(true);

    await fireEvent.click(screen.getByLabelText('Toggle Language'));
    expect(get(locale)).toBe('ru');
    await fireEvent.click(screen.getByLabelText('Toggle Language'));
    expect(get(locale)).toBe('en');

    await fireEvent.click(screen.getByLabelText('Toggle Toolbar'));
    expect(container.querySelector('.toolbar-container')?.classList.contains('collapsed')).toBe(
      true
    );
  });

  it('saves, loads (valid and malformed JSON), prints PDF, and exports PNG, SVG, Python, and code modal', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(Toolbar);

    // Export PNG & SVG when canvas layers are absent (graceful early return)
    await fireEvent.click(screen.getByText(/Export PNG/));
    await fireEvent.click(screen.getByText(/Export SVG/));

    // Attach mock .webgl-layer and .canvas-layer for real composite exports
    const webglLayer = document.createElement('canvas');
    webglLayer.className = 'webgl-layer';
    const canvasLayer = document.createElement('canvas');
    canvasLayer.className = 'canvas-layer';
    canvasLayer.width = 400;
    canvasLayer.height = 300;
    document.body.append(webglLayer, canvasLayer);

    const origGetCtx = HTMLCanvasElement.prototype.getContext;
    const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,AAA');

    try {
      await fireEvent.click(screen.getByText(/Export PNG/));
      await fireEvent.click(screen.getByText(/Export SVG/));
      await fireEvent.click(screen.getByText(/Export Python/));
      await fireEvent.click(screen.getByText(/Export PDF/));
      await fireEvent.click(screen.getByText(/Save Project/));

      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(4);

      // Load valid and invalid project JSON via hidden input[type=file]
      let capturedInput: HTMLInputElement | null = null;
      const origCreateElement = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
        const el = origCreateElement(tag);
        if (tag === 'input') {
          capturedInput = el as HTMLInputElement;
          vi.spyOn(capturedInput, 'click').mockImplementation(() => {});
        }
        return el;
      });

      const origFileReader = globalThis.FileReader;
      let nextReaderText = JSON.stringify({
        expressions: [
          { id: 'loaded1', type: 'math', text: 'y=3', latex: 'y=3', color: '#000', visible: true },
        ],
        sliders: { k: { name: 'k', value: 7, min: 0, max: 10, step: 1 } },
        camera: { x: 5, y: 6, zoom: 75 },
      });
      class MockFileReader {
        onload: ((e: ProgressEvent<FileReader>) => void) | null = null;
        readAsText(): void {
          this.onload?.({
            target: { result: nextReaderText },
          } as unknown as ProgressEvent<FileReader>);
        }
      }
      globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

      try {
        await fireEvent.click(screen.getByText(/Load Project/));
        Object.defineProperty(capturedInput!, 'files', {
          value: [new File([nextReaderText], 'project.vectoria')],
          configurable: true,
        });
        capturedInput!.onchange?.({ target: capturedInput } as unknown as Event);
        expect(get(expressions)[0].id).toBe('loaded1');
        expect(get(sliders).k.value).toBe(7);
        expect(get(camera)).toEqual({ x: 5, y: 6, zoom: 75 });

        // Load valid JSON without sliders/camera + empty file chooser cancel + malformed file alert
        nextReaderText = JSON.stringify({
          expressions: [
            { id: 'min1', type: 'math', text: 'y=1', latex: 'y=1', color: '#000', visible: true },
          ],
        });
        await fireEvent.click(screen.getByText(/Load Project/));
        Object.defineProperty(capturedInput!, 'files', { value: [], configurable: true });
        capturedInput!.onchange?.({ target: capturedInput } as unknown as Event);

        await fireEvent.click(screen.getByText(/Load Project/));
        Object.defineProperty(capturedInput!, 'files', {
          value: [new File([nextReaderText], 'minimal.vectoria')],
          configurable: true,
        });
        capturedInput!.onchange?.({ target: capturedInput } as unknown as Event);
        expect(get(expressions)[0].id).toBe('min1');

        nextReaderText = '{broken json';
        await fireEvent.click(screen.getByText(/Load Project/));
        Object.defineProperty(capturedInput!, 'files', {
          value: [new File([nextReaderText], 'bad.vectoria')],
          configurable: true,
        });
        capturedInput!.onchange?.({ target: capturedInput } as unknown as Event);
        await tick();
        const alertBox = screen.getByRole('alert');
        expect(alertBox.textContent).toContain('Invalid configuration file.');
        await fireEvent.click(screen.getByLabelText('Dismiss error'));
        expect(screen.queryByRole('alert')).toBeNull();
      } finally {
        globalThis.FileReader = origFileReader;
      }

      // Open and close Export Code modal
      await fireEvent.click(screen.getByText(/Export Code/));
      expect(screen.getByRole('dialog')).toBeTruthy();
      await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetCtx;
      HTMLCanvasElement.prototype.toDataURL = origToDataURL;
    }

    // Export non-transparent PNG (without & with --bg-canvas), SVG without webglCanvas, and null 2D ctx guard
    webglLayer.remove();
    document.body.append(canvasLayer);
    HTMLCanvasElement.prototype.getContext = vi
      .fn()
      .mockReturnValueOnce({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() })
      .mockReturnValueOnce({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() })
      .mockReturnValueOnce(null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,AAA');
    try {
      await fireEvent.click(screen.getByText(/Export SVG/));
      const getStyleSpy = vi
        .spyOn(window, 'getComputedStyle')
        .mockReturnValueOnce({ getPropertyValue: () => '' } as unknown as CSSStyleDeclaration);
      await fireEvent.click(screen.getByText(/Save Opaque PNG/)); // empty --bg-canvas -> #ffffff fallback
      getStyleSpy.mockRestore();
      document.documentElement.style.setProperty('--bg-canvas', '#fafafa');
      document.body.append(webglLayer);
      await fireEvent.click(screen.getByText(/Save Opaque PNG/));
      await fireEvent.click(screen.getByText(/Save Opaque PNG/)); // null ctx guard
    } finally {
      document.documentElement.style.removeProperty('--bg-canvas');
      HTMLCanvasElement.prototype.getContext = origGetCtx;
      HTMLCanvasElement.prototype.toDataURL = origToDataURL;
    }
  });
});
