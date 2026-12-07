import { afterEach, describe, expect, it, vi } from 'vitest';
import { matrix } from 'mathjs';
import { physicsEngine } from '../../../src/core/math/physicsEngine';
import { Camera } from '../../../src/core/renderer/camera';
import { clearTraceHistory, plotExpressions } from '../../../src/core/renderer/plotter';
import {
  clearFourierCache,
  plotDelaunay,
  plotFourier,
  plotVoronoi,
} from '../../../src/core/renderer/plotterData';
import {
  plotVectorField,
  resetVectorFieldParticles,
} from '../../../src/core/renderer/plotterVectorField';
import type { CompiledEquation, ThemeColors } from '../../../src/core/types';
import { createMockCanvasContext } from './mockCanvas';

const themeColors: ThemeColors = {
  major: '#111827',
  minor: '#d1d5db',
  text: '#374151',
  bg: '#ffffff',
};

describe('Plotter Data, VectorField & Main Plotter', () => {
  afterEach(() => {
    clearTraceHistory();
    clearFourierCache();
    resetVectorFieldParticles();
    physicsEngine.reset();
    vi.restoreAllMocks();
  });

  it('computes and caches DFT Fourier epicycles, Voronoi cells, and Delaunay triangles', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    expect(plotFourier(ctx, cam, [], '#3b82f6', 800, 600, 0, 'f1')).toBeUndefined();
    expect(plotFourier(ctx, cam, ['bad'], '#3b82f6', 800, 600, 0, 'f1')).toBeUndefined();

    const pts = [{ x: 0, y: 0 }, [2, 0], { x: 2, y: 2 }, [0, 2]];
    const h1 = plotFourier(ctx, cam, pts, '#3b82f6', 800, 600, 1, 'f1');
    const h2 = plotFourier(ctx, cam, pts, '#3b82f6', 800, 600, 3, 'f1'); // hits cache
    expect(h1).toBeDefined();
    expect(h2).toBeDefined();
    expect(calls.arcs.length).toBeGreaterThan(2);

    plotVoronoi(ctx, cam, [[0, 0]], '#10b981', 800, 600);
    plotVoronoi(
      ctx,
      cam,
      [
        [0, 0],
        [3, 0],
        [0, 3],
      ],
      '#10b981',
      800,
      600
    );

    plotDelaunay(
      ctx,
      cam,
      [
        [0, 0],
        [1, 1],
      ],
      '#ef4444',
      800,
      600
    );
    plotDelaunay(
      ctx,
      cam,
      [
        [0, 0],
        [3, 0],
        [0, 3],
      ],
      '#ef4444',
      800,
      600
    );
    expect(calls.lineTo.length).toBeGreaterThan(6);
  });

  it('advects fluid particles and integrates RK4 streamlines over vector fields', () => {
    resetVectorFieldParticles();
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    // First frame allocates particles; out-of-bounds/null/NaN/throwing branches tested smoothly
    let callCount = 0;
    plotVectorField(
      ctx,
      cam,
      (x, y) => {
        callCount++;
        if (callCount % 50 === 0) return null;
        if (callCount % 51 === 0) throw new Error('singularity');
        return { dx: x * 50, dy: -y * 50 };
      },
      '#3b82f6',
      400,
      300,
      {},
      0.5,
      [
        { x: 1, y: 1 }, // exits bounds after integration
        { x: 1000, y: 1000 }, // triggers immediate bounds break
      ]
    );

    // Null/NaN spawner aborts cleanly inside RK4 k1/k2/k3/k4
    plotVectorField(ctx, cam, () => ({ dx: NaN, dy: 0 }), '#ef4444', 400, 300, {}, 0.1, [
      { x: 0, y: 0 },
    ]);
    let stepCalls = 0;
    plotVectorField(
      ctx,
      cam,
      () => (++stepCalls === 2 ? null : { dx: 1, dy: 1 }),
      '#000',
      400,
      300,
      {},
      0.1,
      [{ x: 0, y: 0 }]
    );
    stepCalls = 0;
    plotVectorField(
      ctx,
      cam,
      () => (++stepCalls === 3 ? null : { dx: 1, dy: 1 }),
      '#000',
      400,
      300,
      {},
      0.1,
      [{ x: 0, y: 0 }]
    );
    stepCalls = 0;
    plotVectorField(
      ctx,
      cam,
      () => (++stepCalls === 4 ? null : { dx: 1, dy: 1 }),
      '#000',
      400,
      300,
      {},
      0.1,
      [{ x: 0, y: 0 }]
    );
    plotVectorField(
      ctx,
      cam,
      () => {
        throw new Error('fail');
      },
      '#000',
      400,
      300,
      {},
      0.1,
      [{ x: 0, y: 0 }]
    );
    expect(calls.arcs.length).toBeGreaterThan(100);
  });

  it('orchestrates all compiled equation types, traces, physics links, and grid modes in plotExpressions', () => {
    const cam = new Camera();
    const { ctx, calls } = createMockCanvasContext();

    // Register a stale node that should be purged during plotExpressions
    physicsEngine.registerNode('stale_node', 9, 9, false);

    const equations: CompiledEquation[] = [
      {
        id: 'exp',
        color: '#3b82f6',
        type: 'explicit',
        vars: [],
        lineStyle: 'dashed',
        selected: true,
        fnExplicit: (x) => x,
      },
      {
        id: 'imp',
        color: '#ef4444',
        type: 'implicit',
        vars: [],
        lineStyle: 'dotted',
        fnImplicit: (x, y) => x + y,
      },
      {
        id: 'ineq',
        color: '#10b981',
        type: 'inequality',
        vars: [],
        operator: '<',
        fnImplicit: (x, y) => y - x,
      },
      {
        id: 'ptArr',
        color: '#f59e0b',
        type: 'point',
        vars: [],
        selected: true,
        isTraced: true,
        pointData: () =>
          [
            { x: matrix([1, 2]), y: [1, 2] },
            { x: 'bad', y: 0 },
          ] as unknown as { x: number; y: number }[],
      },
      { id: 'ptNull', color: '#000', type: 'point', vars: [], pointData: () => null },
      {
        id: 'ptErr',
        color: '#000',
        type: 'point',
        vars: [],
        pointData: () => {
          throw new Error('spawner fail');
        },
      },
      {
        id: 'para',
        color: '#8b5cf6',
        type: 'parametric',
        vars: [],
        paramBounds: [0, 1],
        fnParametric: (t) => ({ x: t, y: t }),
      },
      {
        id: 'integ',
        color: '#3b82f6',
        type: 'integral',
        vars: [],
        fnExplicit: (x) => x,
        boundsFn: () => [0, 1],
      },
      {
        id: 'seg',
        color: '#111',
        type: 'segment',
        vars: [],
        segmentData: () => ({ x1: 0, y1: 0, x2: 1, y2: 1 }),
      },
      { id: 'ln', color: '#111', type: 'line', vars: [], lineData: () => [{ a: 1, b: 1, c: 0 }] },
      {
        id: 'el',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: 0, cy: 0, rx: 2, ry: 1 }),
      },
      {
        id: 'poly',
        color: '#111',
        type: 'polygon',
        vars: [],
        polygonData: () => [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
      },
      {
        id: 'circ',
        color: '#111',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: 0, cy: 0, r: 2 }),
      },
      {
        id: 'lbl',
        color: '#111',
        type: 'label',
        vars: [],
        labelData: () => ({ x: 0, y: 0, text: 'L' }),
      },
      {
        id: 'four',
        color: '#111',
        type: 'fourier',
        vars: [],
        isTraced: true,
        dataFn: () => [
          [0, 0],
          [1, 0],
        ],
      },
      {
        id: 'voro',
        color: '#111',
        type: 'voronoi',
        vars: [],
        dataFn: () => [
          [0, 0],
          [2, 0],
          [0, 2],
        ],
      },
      {
        id: 'delau',
        color: '#111',
        type: 'delaunay',
        vars: [],
        dataFn: () => [
          [0, 0],
          [2, 0],
          [0, 2],
        ],
      },
      {
        id: 'vf',
        color: '#111',
        type: 'vectorField',
        vars: [],
        vectorData: (x, y) => ({ dx: -y, dy: x }),
      },
      {
        id: 'pNode',
        color: '#111',
        type: 'physicsNode',
        vars: [],
        isTraced: true,
        physicsData: () => [
          { id: 'n1', x: 0, y: 5, pinned: true },
          { id: 'n2', x: 1, y: 5, pinned: false },
          { nodeA: 'n1', nodeB: 'n2', length: 1 },
        ],
      },
      {
        id: 'pLink',
        color: '#111',
        type: 'physicsLink',
        vars: [],
        physicsData: () => ({ nodeA: 'n1', nodeB: 'n2', length: 2 }),
      },
    ];

    plotExpressions(ctx, equations, cam, 300, 200, { t: 1 }, themeColors, 'cartesian', 0.1);
    // Second frame re-renders existing pinned physics node & advances/fades trace history; 'none' grid skips drawGrid
    plotExpressions(ctx, equations, cam, 300, 200, {}, themeColors, 'none', 5.0);

    expect(physicsEngine.nodes.has('stale_node')).toBe(false);
    expect(physicsEngine.nodes.has('n1')).toBe(true);
    expect(calls.dashes.some((d) => d.length === 2)).toBe(true);
    expect(calls.texts).toContain('L');
  });
});
