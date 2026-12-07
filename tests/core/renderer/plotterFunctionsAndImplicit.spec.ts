import { describe, expect, it } from 'vitest';
import { matrix } from 'mathjs';
import { Camera } from '../../../src/core/renderer/camera';
import {
  plotAdaptive,
  plotIntegral,
  plotParametric,
} from '../../../src/core/renderer/plotterFunctions';
import { findIntersections, plotMarchingSquares } from '../../../src/core/renderer/plotterImplicit';
import type { CompiledEquation, ThemeColors } from '../../../src/core/types';
import { createMockCanvasContext } from './mockCanvas';

const themeColors: ThemeColors = {
  major: '#111827',
  minor: '#d1d5db',
  text: '#374151',
  bg: '#ffffff',
};

describe('Plotter Functions & Implicit Renderers', () => {
  it('renders adaptive explicit functions including discontinuities, NaN gaps, and Matrix/array outputs', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    // Curved function triggers adaptive subdivision; tangent jump triggers discontinuity break; sqrt has NaN domain
    plotAdaptive(ctx, cam, (x) => Math.sin(x * 3) * 4, '#3b82f6', 800, 600, {}, 2);
    plotAdaptive(ctx, cam, (x) => (x < 0 ? NaN : 1 / (x + 0.01)), '#ef4444', 800, 600, {}, 2);
    plotAdaptive(ctx, cam, (x) => matrix([x, -x]), '#10b981', 800, 600, {}, 2);

    expect(calls.lineTo.length).toBeGreaterThan(200);
  });

  it('renders parametric curves with vector values, NaN resets, and sample error guards', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    plotParametric(
      ctx,
      cam,
      (t) => {
        if (t > 1 && t < 1.1) throw new Error('pole');
        return { x: t > 2 && t < 2.2 ? NaN : Math.cos(t), y: [Math.sin(t), Math.sin(t) * 2] };
      },
      '#8b5cf6',
      800,
      600,
      {},
      [0, Math.PI],
      2
    );
    expect(calls.lineTo.length).toBeGreaterThan(100);

    // Initial evaluation error caught gracefully
    plotParametric(
      ctx,
      cam,
      () => {
        throw new Error('bad init');
      },
      '#000',
      800,
      600,
      {}
    );
  });

  it('renders definite integrals with Simpson shading, reversed bounds, failed bounds, and NaN guard', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    // Standard positive integral: int_0^2 x dx = 2.0000
    plotIntegral(
      ctx,
      cam,
      (x) => x,
      () => [0, 2],
      '#3b82f6',
      800,
      600,
      {},
      themeColors
    );
    expect(calls.texts.some((t) => t.startsWith('Area = 2.00'))).toBe(true);

    // Reversed bounds negate integral area
    plotIntegral(
      ctx,
      cam,
      (x) => x,
      () => [2, 0],
      '#ef4444',
      800,
      600,
      {},
      themeColors
    );
    expect(calls.texts.some((t) => t.startsWith('Area = -2.00'))).toBe(true);

    // Degenerate zero-width bounds & NaN values & throwing boundsFn
    plotIntegral(
      ctx,
      cam,
      () => NaN,
      () => [1, 1],
      '#000',
      800,
      600,
      {},
      themeColors
    );
    plotIntegral(
      ctx,
      cam,
      (x) => x,
      () => {
        throw new Error('bad bounds');
      },
      '#000',
      800,
      600,
      {},
      themeColors
    );
  });

  it('renders Marching Squares contours, inequalities, saddle ambiguities, and NaN cells', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    // Circle inequality shading with each relational operator
    const circleFn = (x: number, y: number) => x * x + y * y - 9;
    plotMarchingSquares(ctx, cam, circleFn, '#3b82f6', 80, 80, {}, true, '<=');
    plotMarchingSquares(ctx, cam, circleFn, '#3b82f6', 80, 80, {}, true, '>');
    plotMarchingSquares(ctx, cam, circleFn, '#3b82f6', 80, 80, {}, true, '<');
    plotMarchingSquares(ctx, cam, circleFn, '#3b82f6', 80, 80, {}, true, '>=');
    plotMarchingSquares(ctx, cam, circleFn, '#3b82f6', 80, 80, {}, true, 'invalid');
    expect(calls.rects.length).toBeGreaterThan(0);

    // Checkerboard sign pattern triggers 4-vertex saddle cells + NaN cell handling
    plotMarchingSquares(
      ctx,
      cam,
      (x, y) => (x < -10 ? NaN : Math.sin(x * 15) * Math.sin(y * 15)),
      '#10b981',
      60,
      60,
      {},
      false
    );
    expect(calls.lineTo.length).toBeGreaterThan(0);
  });

  it('locates roots, mutual intersections, and Y-intercepts including Matrix outputs', () => {
    const cam = new Camera();
    const { ctx } = createMockCanvasContext();

    expect(findIntersections(ctx, cam, [], 400, 300, {})).toEqual([]);

    const eqs: CompiledEquation[] = [
      { id: '1', color: '#3b82f6', type: 'explicit', vars: [], fnExplicit: (x) => x - 1 },
      { id: '2', color: '#ef4444', type: 'explicit', vars: [], fnExplicit: (x) => matrix([1 - x]) },
      { id: '3', color: '#10b981', type: 'explicit', vars: [], fnExplicit: () => [NaN] },
      { id: '4', color: '#000', type: 'explicit', vars: [], fnExplicit: () => undefined },
    ];

    const pois = findIntersections(ctx, cam, eqs, 400, 300, {});
    expect(pois.some((p) => p.type === 'root' && Math.abs(p.x - 1) < 0.2)).toBe(true);
    expect(pois.some((p) => p.type === 'intersection' && Math.abs(p.x - 1) < 0.2)).toBe(true);
    expect(pois.some((p) => p.type === 'y-intercept' && p.y === -1)).toBe(true);
  });
});
