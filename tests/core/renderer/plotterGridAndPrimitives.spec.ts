import { describe, expect, it } from 'vitest';
import { matrix } from 'mathjs';
import { Camera } from '../../../src/core/renderer/camera';
import { drawGrid, getNiceStep } from '../../../src/core/renderer/plotterGrid';
import {
  plotCircle,
  plotEllipse,
  plotLabel,
  plotLine,
  plotPoint,
  plotPolygon,
  plotSegment,
} from '../../../src/core/renderer/plotterPrimitives';
import type { ThemeColors } from '../../../src/core/types';
import { createMockCanvasContext } from './mockCanvas';

const themeColors: ThemeColors = {
  major: '#111827',
  minor: '#d1d5db',
  text: '#374151',
  bg: '#ffffff',
};

describe('Plotter Grid & Primitives', () => {
  it('computes 1-2-5 nice steps and draws both Cartesian and Polar grids', () => {
    expect(getNiceStep(10, 10)).toBe(1);
    expect(getNiceStep(20, 10)).toBe(2);
    expect(getNiceStep(50, 10)).toBe(5);
    expect(getNiceStep(90, 10)).toBe(10);
    expect(getNiceStep(0, 10)).toBe(1);
    expect(getNiceStep(NaN, 10)).toBe(1);

    const cam = new Camera();
    const { ctx: c1, calls: calls1 } = createMockCanvasContext();
    drawGrid(c1, cam, 800, 600, themeColors, 'cartesian');
    expect(calls1.texts).toContain('0');
    expect(calls1.lineTo.length).toBeGreaterThan(10);

    const { ctx: c2, calls: calls2 } = createMockCanvasContext();
    drawGrid(c2, cam, 800, 600, themeColors, 'polar');
    expect(calls2.arcs.length).toBeGreaterThan(3);
    expect(calls2.texts.length).toBeGreaterThan(3);
  });

  it('draws points in circle, cross, and diamond styles including Matrix and NaN filtering', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    plotPoint(ctx, cam, { x: [0, NaN, 2], y: matrix([1, 2, 3]) }, '#3b82f6', 800, 600, 'circle');
    plotPoint(ctx, cam, { x: 1, y: 1 }, '#ef4444', 800, 600, 'cross');
    plotPoint(ctx, cam, { x: 2, y: 2 }, '#10b981', 800, 600, 'diamond');

    expect(calls.arcs).toHaveLength(2);
    expect(calls.lineTo.length).toBeGreaterThanOrEqual(5);
  });

  it('draws segments, parametric/implicit/vertical lines, circles, ellipses, polygons, and labels', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    plotSegment(ctx, cam, { x1: 0, y1: 0, x2: 3, y2: 4 }, '#111', 800, 600, 2);
    plotLine(ctx, cam, null, '#111', 800, 600, 2);
    plotLine(ctx, cam, { px: 0, py: 0, dx: 0, dy: 0 }, '#111', 800, 600, 2);
    plotLine(ctx, cam, { px: 1, py: 2, dx: 3, dy: 4 }, '#111', 800, 600, 2);
    plotLine(ctx, cam, { a: 1, b: -1, c: 0 }, '#111', 800, 600, 2);
    plotLine(ctx, cam, { a: 2, b: 0, c: -4 }, '#111', 800, 600, 2);
    plotLine(ctx, cam, { a: 0, b: 0, c: 1 }, '#111', 800, 600, 2);

    plotEllipse(ctx, cam, { cx: 0, cy: 0, rx: 3, ry: 2 }, '#3b82f6', 800, 600, 2);
    plotEllipse(ctx, cam, { cx: 0, cy: 0, rx: -1, ry: 2 }, '#3b82f6', 800, 600, 2);
    expect(calls.ellipses).toHaveLength(1);

    plotPolygon(ctx, cam, [{ x: 0, y: 0 }], '#10b981', 800, 600);
    plotPolygon(
      ctx,
      cam,
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 1, y: 2 },
      ],
      '#10b981',
      800,
      600,
      'cross'
    );

    plotCircle(ctx, cam, { cx: 0, cy: 0, r: 0 }, '#ef4444', 800, 600, 2);
    plotCircle(ctx, cam, { cx: 0, cy: 0, r: 4 }, '#ef4444', 800, 600, 2);

    plotLabel(ctx, cam, { x: NaN, y: 0, text: 'skip' }, '#000', 800, 600, themeColors);
    plotLabel(ctx, cam, { x: 1, y: 2, text: 'Origin' }, '#000', 800, 600, themeColors);
    expect(calls.texts).toContain('Origin');
  });
});
