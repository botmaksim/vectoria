import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GraphCanvas from '../../src/components/Canvas/GraphCanvas.svelte';
import { compilerPool } from '../../src/core/workers/workerPool';
import { isRecording, startRecordingTrigger, stopRecordingTrigger } from '../../src/state/recorder';
import {
  camera,
  expressions,
  selectedExpressionId,
  sliders,
  tickerActive,
} from '../../src/state/store';
import { theme } from '../../src/state/theme';
import { timeState } from '../../src/state/timeState';
import { activeTool } from '../../src/state/tools';
import { createMockCanvasContext } from '../core/renderer/mockCanvas';

describe('GraphCanvas component', () => {
  let rafCallbacks: Map<number, FrameRequestCallback>;
  let nextRafId = 0;
  let mockCtxSave: ReturnType<typeof createMockCanvasContext>;
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
  let originalCaptureStream: unknown;
  let originalMediaRecorder: typeof globalThis.MediaRecorder;

  function flushNextRaf(timestamp: number): void {
    const entries = Array.from(rafCallbacks.entries());
    if (entries.length === 0) return;
    const [id, cb] = entries[entries.length - 1];
    rafCallbacks.delete(id);
    cb(timestamp);
  }

  beforeEach(() => {
    rafCallbacks = new Map();
    nextRafId = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      const id = ++nextRafId;
      rafCallbacks.set(id, cb);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => {
      rafCallbacks.delete(id);
    });

    mockCtxSave = createMockCanvasContext();
    originalGetContext = HTMLCanvasElement.prototype.getContext;
    originalCaptureStream = (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown })
      .captureStream;
    (HTMLCanvasElement.prototype as unknown as { captureStream: () => MediaStream }).captureStream =
      vi.fn(() => ({}) as unknown as MediaStream);
    HTMLCanvasElement.prototype.getContext = vi.fn((type: string) => {
      if (type === '2d') {
        const ctx2d = mockCtxSave.ctx as unknown as Record<string, unknown>;
        ctx2d.save = vi.fn();
        ctx2d.restore = vi.fn();
        ctx2d.scale = vi.fn();
        ctx2d.fillRect = vi.fn();
        ctx2d.drawImage = vi.fn();
        return ctx2d as unknown as CanvasRenderingContext2D;
      }
      if (type === 'webgl') {
        return {
          VERTEX_SHADER: 1,
          FRAGMENT_SHADER: 2,
          COMPILE_STATUS: 3,
          LINK_STATUS: 4,
          BLEND: 5,
          SRC_ALPHA: 6,
          ONE_MINUS_SRC_ALPHA: 7,
          ARRAY_BUFFER: 8,
          STATIC_DRAW: 9,
          TRIANGLES: 10,
          FLOAT: 11,
          COLOR_BUFFER_BIT: 16384,
          getExtension: vi.fn(() => ({})),
          enable: vi.fn(),
          blendFunc: vi.fn(),
          createBuffer: vi.fn(() => ({})),
          bindBuffer: vi.fn(),
          bufferData: vi.fn(),
          createShader: vi.fn(() => ({})),
          shaderSource: vi.fn(),
          compileShader: vi.fn(),
          getShaderParameter: vi.fn(() => true),
          createProgram: vi.fn(() => ({})),
          attachShader: vi.fn(),
          linkProgram: vi.fn(),
          getProgramParameter: vi.fn(() => true),
          useProgram: vi.fn(),
          viewport: vi.fn(),
          getAttribLocation: vi.fn(() => 0),
          enableVertexAttribArray: vi.fn(),
          vertexAttribPointer: vi.fn(),
          getUniformLocation: vi.fn(() => ({})),
          uniform2f: vi.fn(),
          uniform1f: vi.fn(),
          uniform3f: vi.fn(),
          uniformMatrix2fv: vi.fn(),
          drawArrays: vi.fn(),
          clearColor: vi.fn(),
          clear: vi.fn(),
          deleteShader: vi.fn(),
          deleteProgram: vi.fn(),
        } as unknown as WebGLRenderingContext;
      }
      return null;
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    vi.spyOn(compilerPool, 'compileGLSLAsync').mockResolvedValue({
      id: 'imp1',
      success: true,
      glsl: 'x * x + y * y - 4.0',
      vars: [],
    });

    originalMediaRecorder = globalThis.MediaRecorder;
    class MockMediaRecorder {
      state = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = vi.fn(() => {
        this.state = 'recording';
      });
      stop = vi.fn(() => {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['chunk'], { type: 'video/webm' }) });
        this.onstop?.();
      });
    }
    globalThis.MediaRecorder = MockMediaRecorder as unknown as typeof MediaRecorder;

    camera.set({ x: 0, y: 0, zoom: 50 });
    sliders.set({ a: { name: 'a', value: 1, min: -10, max: 10, step: 0.1 } });
    activeTool.setMode('move');
    tickerActive.set(true);
    isRecording.set(false);
    startRecordingTrigger.set(false);
    stopRecordingTrigger.set(false);
    timeState.set({ t: 9.9, isPlaying: true, speed: 2, isLooping: true, maxT: 10 });

    expressions.set([
      {
        id: 'p1',
        type: 'math',
        text: 'P_1 = [1, 1]',
        latex: '',
        color: '#3b82f6',
        visible: true,
      },
      {
        id: 'p2',
        type: 'math',
        text: 'P_2 = PointOn(L_1, 0, 2)',
        latex: '',
        color: '#10b981',
        visible: true,
      },
      {
        id: 'line1',
        type: 'math',
        text: 'L_1 = Line(P_1, [2, 2])',
        latex: '',
        color: '#ef4444',
        visible: true,
      },
      {
        id: 'exp1',
        type: 'math',
        text: 'y = x - 1',
        latex: '',
        color: '#8b5cf6',
        visible: true,
      },
      {
        id: 'imp1',
        type: 'math',
        text: 'x^2 + y^2 + unsupportedFn(0) = 4',
        latex: '',
        color: '#f59e0b',
        visible: false,
      },
      {
        id: 'tbl1',
        type: 'table',
        text: '',
        latex: '',
        color: '#ec4899',
        visible: true,
        points: [
          { x: -2, y: 0 },
          { x: null, y: null },
        ],
      },
      {
        id: 'tblBlank',
        type: 'table',
        text: '',
        latex: '',
        color: '#ec4899',
        visible: true,
        points: [{ x: null, y: null }],
      },
    ]);
  });

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream =
      originalCaptureStream;
    globalThis.MediaRecorder = originalMediaRecorder;
    vi.restoreAllMocks();
  });

  function setupContainerRect(container: HTMLElement): HTMLCanvasElement {
    const wrapper = container.querySelector('.canvas-container') as HTMLDivElement;
    Object.defineProperty(wrapper, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(wrapper, 'clientHeight', { value: 600, configurable: true });
    const canvas = container.querySelector('.canvas-layer') as HTMLCanvasElement;
    canvas.getBoundingClientRect = vi.fn(() => ({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => {},
    }));
    canvas.setPointerCapture = vi.fn();
    (canvas as unknown as { captureStream: () => MediaStream }).captureStream = vi.fn(
      () => ({}) as unknown as MediaStream
    );
    return canvas;
  }

  it('renders frames, syncs zoom controls and wheel zoom, and handles background GLSL updates', async () => {
    const { container, unmount } = render(GraphCanvas);
    const canvas = setupContainerRect(container);

    // Execute two animation frames (time wraps past maxT=10), plus paused-timeline frame
    flushNextRaf(100);
    flushNextRaf(300);
    expect(get(timeState).t).toBe(0);
    timeState.update((s) => ({ ...s, isPlaying: false }));
    flushNextRaf(310);

    // Enable visibility on implicit expression calling unsupportedFn so WebGL worker resolves & patches cache
    expressions.toggleVisible('imp1');
    flushNextRaf(320);
    await Promise.resolve();
    flushNextRaf(340);

    // Worker failure result path leaves app running cleanly
    vi.spyOn(compilerPool, 'compileGLSLAsync').mockResolvedValueOnce({
      id: 'impFail',
      success: false,
      error: 'shader compile failed',
    });
    expressions.addExpression('x^3 + y^3 + unsupportedFail(0) = 1');
    flushNextRaf(350);
    await Promise.resolve();

    // Worker resolution after expression syntax becomes uncompilable safely skips cache update
    let resolveLate!: (v: { id: string; success: boolean; glsl: string }) => void;
    vi.spyOn(compilerPool, 'compileGLSLAsync').mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveLate = res;
        })
    );
    expressions.addExpression('x^3 + y^3 + unsupportedLate(0) = 1');
    flushNextRaf(355);
    const lateExprId = get(expressions).find((e) => e.text.includes('unsupportedLate'))!.id;
    expressions.updateText(lateExprId, '1 +* 2', '');
    flushNextRaf(358);
    resolveLate({ id: lateExprId, success: true, glsl: 'x' });
    await Promise.resolve();

    // Switch dark theme to cover reactive theme colors update
    theme.toggle();

    // Zoom buttons
    await fireEvent.click(screen.getByLabelText('Zoom In'));
    expect(get(camera).zoom).toBeCloseTo(60, 5);
    await fireEvent.click(screen.getByLabelText('Zoom Out'));
    expect(get(camera).zoom).toBeCloseTo(48, 5);
    await fireEvent.click(screen.getByLabelText('Reset View'));
    expect(get(camera)).toEqual({ x: 0, y: 0, zoom: 50 });

    // Mouse wheel zoom
    await fireEvent.wheel(canvas, { deltaY: -100, clientX: 400, clientY: 300 });
    expect(get(camera).zoom).toBeCloseTo(55, 5);
    await fireEvent.wheel(canvas, { deltaY: 100, clientX: 400, clientY: 300 });
    expect(get(camera).zoom).toBeLessThan(55);

    unmount();
  });

  it('supports hover/POI tooltips, point & PointOn & table point dragging, panning, pinch zoom, polygon preview, and video recording', async () => {
    const { container, unmount } = render(GraphCanvas);
    const canvas = setupContainerRect(container);
    flushNextRaf(16);

    // Hover over root POI (1, 0) -> screen (450, 300) shows tooltip!
    await fireEvent.pointerMove(canvas, { clientX: 450, clientY: 300 });
    expect(container.querySelector('.poi-tooltip')?.textContent).toContain('Root:');

    // Hover over P_1 at (1, 1) -> screen (450, 250) and drag to (2, 2) -> (500, 200)
    await fireEvent.pointerMove(canvas, { clientX: 450, clientY: 250 });
    await fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 450, clientY: 250 });
    expect(get(selectedExpressionId)).toBe('p1');
    await fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 500, clientY: 200 });
    expect(get(expressions).find((e) => e.id === 'p1')?.text).toContain('[2.00, 2.00]');
    await fireEvent.pointerUp(canvas, { pointerId: 1 });

    // Hover over table point (-2, 0) -> screen (300, 300) and drag to (-1, 0) -> (350, 300)
    await fireEvent.pointerMove(canvas, { clientX: 300, clientY: 300 });
    await fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    await fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 350, clientY: 300 });
    expect(get(expressions).find((e) => e.id === 'tbl1')?.points?.[0]).toEqual({ x: -1, y: 0 });
    await fireEvent.pointerUp(canvas, { pointerId: 1 });

    // Pan empty space then initiate 2-pointer pinch zoom
    await fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50 });
    await fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    await fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 150, clientY: 120 });
    expect(get(camera).x).toBeLessThan(0);

    await fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 200, clientY: 200 });
    await fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 280, clientY: 280 });
    expect(get(camera).zoom).toBeGreaterThan(50);
    await fireEvent.pointerUp(canvas, { pointerId: 2 });
    await fireEvent.pointerUp(canvas, { pointerId: 1 });

    // Polygon preview mode during active frame (two vertices + active mouse position > 0)
    camera.set({ x: 0, y: 0, zoom: 50 });
    await tick();
    activeTool.setMode('polygon');
    await fireEvent.pointerDown(canvas, { pointerId: 3, clientX: 500, clientY: 200 });
    await fireEvent.pointerUp(canvas, { pointerId: 3 });
    await fireEvent.pointerDown(canvas, { pointerId: 3, clientX: 350, clientY: 300 });
    await fireEvent.pointerUp(canvas, { pointerId: 3 });
    await fireEvent.pointerMove(canvas, { pointerId: 3, clientX: 480, clientY: 270 });
    flushNextRaf(32);

    // MediaRecorder start + composite frame + stop -> downloadable blob
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:webm');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    startRecordingTrigger.set(true);
    expect(get(isRecording)).toBe(true);
    flushNextRaf(48);
    stopRecordingTrigger.set(true);
    expect(get(isRecording)).toBe(false);
    expect(clickSpy).toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalled();
    expect(revokeSpy).toHaveBeenCalled();

    // Pointer guards: hover point + switch to non-move tool (consumed), unknown pointerId during active pan,
    // coincident 2-finger pinch (lastPinchDistance === 0), 3-finger pinch/move/release, release back to 1 finger
    activeTool.setMode('move');
    await tick();
    await fireEvent.pointerMove(canvas, { clientX: 500, clientY: 200 });
    activeTool.setMode('point');
    await tick();
    await fireEvent.pointerDown(canvas, { pointerId: 9, clientX: 500, clientY: 200 });
    await fireEvent.pointerUp(canvas, { pointerId: 9 });

    activeTool.setMode('move');
    await tick();
    await fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50 });
    await fireEvent.pointerDown(canvas, { pointerId: 10, clientX: 200, clientY: 200 });
    await fireEvent.pointerMove(canvas, { pointerId: 99, clientX: 120, clientY: 120 });
    await fireEvent.pointerUp(canvas, { pointerId: 99 });
    await fireEvent.pointerDown(canvas, { pointerId: 11, clientX: 200, clientY: 200 });
    await fireEvent.pointerMove(canvas, { pointerId: 11, clientX: 260, clientY: 260 });
    await fireEvent.pointerDown(canvas, { pointerId: 12, clientX: 220, clientY: 220 });
    await fireEvent.pointerMove(canvas, { pointerId: 12, clientX: 230, clientY: 230 });
    await fireEvent.pointerUp(canvas, { pointerId: 12 });
    await fireEvent.pointerUp(canvas, { pointerId: 11 });
    await fireEvent.pointerMove(canvas, { pointerId: 10, clientX: 210, clientY: 210 });
    await fireEvent.pointerUp(canvas, { pointerId: 10 });

    unmount();
  });

  it('draws polygon preview lines for array and multi-point object scope vertices during polygon tool tracking', async () => {
    expressions.set([
      { id: 'ptA', type: 'math', text: 'A = [0, 0]', latex: '', color: '#111', visible: true },
      { id: 'ptB', type: 'math', text: 'B = [2, 0]', latex: '', color: '#111', visible: true },
      {
        id: 'segAB',
        type: 'math',
        text: 'S = Segment(A, B)',
        latex: '',
        color: '#111',
        visible: true,
      },
      {
        id: 'ptMid',
        type: 'math',
        text: 'M = Midpoint(S)',
        latex: '',
        color: '#111',
        visible: true,
      },
      {
        id: 'circC',
        type: 'math',
        text: 'C_1 = Circle(M, 2)',
        latex: '',
        color: '#111',
        visible: true,
      },
      {
        id: 'lineH',
        type: 'math',
        text: 'H_1 = Line([0, 0], [3, 0])',
        latex: '',
        color: '#111',
        visible: true,
      },
      {
        id: 'ptInt',
        type: 'math',
        text: 'I = Intersect(H_1, C_1)',
        latex: '',
        color: '#111',
        visible: true,
      },
    ]);
    camera.set({ x: 0, y: 0, zoom: 50 });
    const { container, unmount } = render(GraphCanvas);
    const canvas = setupContainerRect(container);
    activeTool.setMode('polygon');
    await tick();
    flushNextRaf(16);

    // 1. Frame before any pointerMove -> currentMouseX === 0 && polygon with Array vertices + unresolved vertices
    await fireEvent.pointerDown(canvas, { pointerId: 20, clientX: 450, clientY: 300 });
    await fireEvent.pointerUp(canvas, { pointerId: 20 });
    await tick();
    flushNextRaf(24);

    // 2. Hover onto multi-point intersection I at (3, 0) -> screen (550, 300), click it (Array<{x,y}> branch), then click empty
    await fireEvent.pointerMove(canvas, { clientX: 550, clientY: 300 });
    await fireEvent.pointerDown(canvas, { pointerId: 20, clientX: 550, clientY: 300 });
    await fireEvent.pointerUp(canvas, { pointerId: 20 });
    await fireEvent.pointerDown(canvas, { pointerId: 20, clientX: 400, clientY: 300 });
    await fireEvent.pointerUp(canvas, { pointerId: 20 });
    await fireEvent.pointerMove(canvas, { clientX: 480, clientY: 220 });
    await tick();
    flushNextRaf(32);

    unmount();
  });

  it('drags anonymous Point tuples and named/anonymous PointOn bindings independently', async () => {
    expressions.set([
      { id: 'ptAnon', type: 'math', text: '[-3, -2]', latex: '', color: '#111', visible: true },
      {
        id: 'p2',
        type: 'math',
        text: 'P_2 = PointOn(L_1, 0, 2)',
        latex: '',
        color: '#10b981',
        visible: true,
      },
      {
        id: 'pAnonOn',
        type: 'math',
        text: 'PointOn(L_1, 2, 3)',
        latex: '',
        color: '#06b6d4',
        visible: true,
      },
      {
        id: 'line1',
        type: 'math',
        text: 'L_1 = Line([0, 0], [4, 4])',
        latex: '',
        color: '#ef4444',
        visible: true,
      },
      { id: 'expEq', type: 'math', text: 'y = x', latex: '', color: '#3b82f6', visible: true },
      {
        id: 'tblNamed',
        type: 'table',
        text: '',
        latex: '',
        color: '#8b5cf6',
        visible: true,
        xCol: 'x1',
        yCol: 'y1',
        points: [
          { x: -2, y: -1 },
          { x: 0, y: 1 },
          { x: 2, y: 2 },
        ],
      },
      {
        id: 'tblAnonPts',
        type: 'table',
        text: '',
        latex: '',
        color: '#f97316',
        visible: true,
        points: [
          { x: 1, y: -1 },
          { x: 3, y: -1 },
        ],
      },
      { id: 'tblNoPts', type: 'table', text: '', latex: '', color: '#000', visible: true },
    ]);
    activeTool.setMode('move');
    selectedExpressionId.set('expEq');
    camera.set({ x: 0, y: 0, zoom: 50 });

    const { container, unmount } = render(GraphCanvas);
    const canvas = setupContainerRect(container);
    flushNextRaf(64);
    await fireEvent.pointerMove(canvas, { clientX: 450, clientY: 250 });

    // Drag named PointOn p2 at (1, 1) -> screen (450, 250) to (500, 200)
    await fireEvent.pointerDown(canvas, { pointerId: 4, clientX: 450, clientY: 250 });
    await fireEvent.pointerMove(canvas, { pointerId: 4, clientX: 500, clientY: 200 });
    await fireEvent.pointerUp(canvas, { pointerId: 4 });
    expect(get(expressions).find((e) => e.id === 'p2')?.text).toMatch(
      /P_2 = PointOn\(L_1,\s*2\.00,\s*2\.00\)/
    );

    // Drag anonymous free point ptAnon from (-3, -2) -> screen (250, 400) to (285, 365)
    camera.set({ x: 0, y: 0, zoom: 50 });
    await tick();
    await fireEvent.pointerMove(canvas, { clientX: 250, clientY: 400 });
    await fireEvent.pointerDown(canvas, { pointerId: 5, clientX: 250, clientY: 400 });
    await fireEvent.pointerMove(canvas, { pointerId: 5, clientX: 285, clientY: 365 });
    await fireEvent.pointerUp(canvas, { pointerId: 5 });
    expect(get(expressions).find((e) => e.id === 'ptAnon')?.text).toMatch(/^\[-2\./);

    // Drag anonymous PointOn pAnonOn near (2.5, 2.5) -> screen (525, 175)
    camera.set({ x: 0, y: 0, zoom: 50 });
    await tick();
    await fireEvent.pointerMove(canvas, { clientX: 525, clientY: 175 });
    await fireEvent.pointerDown(canvas, { pointerId: 6, clientX: 525, clientY: 175 });
    await fireEvent.pointerMove(canvas, { pointerId: 6, clientX: 560, clientY: 140 });
    await fireEvent.pointerUp(canvas, { pointerId: 6 });

    unmount();
  });

  it('handles MediaRecorder unavailable, null composite 2D context, empty video chunks, and devicePixelRatio fallback', async () => {
    const origDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: 0, configurable: true });
    globalThis.MediaRecorder = undefined as unknown as typeof MediaRecorder;

    const { container, unmount } = render(GraphCanvas);
    setupContainerRect(container);
    flushNextRaf(16);
    startRecordingTrigger.set(true);
    expect(get(isRecording)).toBe(false);
    unmount();

    // Null 2D context for composite canvas in startRecording
    class EmptyChunkRecorder {
      state = 'recording';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => {
        this.ondataavailable?.({ data: new Blob([]) });
        this.onstop?.();
      });
    }
    globalThis.MediaRecorder = EmptyChunkRecorder as unknown as typeof MediaRecorder;
    HTMLCanvasElement.prototype.getContext = vi
      .fn()
      .mockReturnValueOnce(mockCtxSave.ctx)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    const nullRecView = render(GraphCanvas);
    setupContainerRect(nullRecView.container);
    startRecordingTrigger.set(true);
    expect(get(isRecording)).toBe(false);
    stopRecordingTrigger.set(true);
    nullRecView.unmount();

    // Valid composite ctx with empty chunk & size mismatch resize branch
    HTMLCanvasElement.prototype.getContext = vi.fn((type: string) => {
      if (type === '2d') {
        const ctx2d = mockCtxSave.ctx as unknown as Record<string, unknown>;
        ctx2d.save = vi.fn();
        ctx2d.restore = vi.fn();
        ctx2d.scale = vi.fn();
        ctx2d.fillRect = vi.fn();
        ctx2d.drawImage = vi.fn();
        return ctx2d as unknown as CanvasRenderingContext2D;
      }
      return null;
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    const second = render(GraphCanvas);
    const secondCanvas = setupContainerRect(second.container);
    secondCanvas.width = 400;
    secondCanvas.height = 300;
    startRecordingTrigger.set(true);
    flushNextRaf(16);
    stopRecordingTrigger.set(true);
    second.unmount();

    if (origDpr) Object.defineProperty(window, 'devicePixelRatio', origDpr);
  });
});
