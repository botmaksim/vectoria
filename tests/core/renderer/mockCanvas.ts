import { vi } from 'vitest';

export interface MockCanvasContextResult {
  ctx: CanvasRenderingContext2D;
  calls: {
    clearRect: number;
    moveTo: [number, number][];
    lineTo: [number, number][];
    arcs: [number, number, number][];
    ellipses: [number, number, number, number][];
    texts: string[];
    rects: [number, number, number, number][];
    roundRects: number;
    dashes: number[][];
  };
}

export function createMockCanvasContext(): MockCanvasContextResult {
  const calls: MockCanvasContextResult['calls'] = {
    clearRect: 0,
    moveTo: [],
    lineTo: [],
    arcs: [],
    ellipses: [],
    texts: [],
    rects: [],
    roundRects: 0,
    dashes: [],
  };

  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    clearRect: vi.fn(() => {
      calls.clearRect += 1;
    }),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      calls.moveTo.push([x, y]);
    }),
    lineTo: vi.fn((x: number, y: number) => {
      calls.lineTo.push([x, y]);
    }),
    arc: vi.fn((x: number, y: number, r: number) => {
      calls.arcs.push([x, y, r]);
    }),
    ellipse: vi.fn((x: number, y: number, rx: number, ry: number) => {
      calls.ellipses.push([x, y, rx, ry]);
    }),
    rect: vi.fn((x: number, y: number, w: number, h: number) => {
      calls.rects.push([x, y, w, h]);
    }),
    roundRect: vi.fn(() => {
      calls.roundRects += 1;
    }),
    stroke: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn((text: string) => {
      calls.texts.push(String(text));
    }),
    strokeText: vi.fn((text: string) => {
      calls.texts.push(`stroke:${text}`);
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    setLineDash: vi.fn((segments: number[]) => {
      calls.dashes.push(segments);
    }),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, calls };
}
