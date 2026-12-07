import { describe, expect, it } from 'vitest';
import {
  distanceToLine,
  distanceToSegment,
  hitTestCurve,
  hitTestPoi,
  hitTestPoint,
  hitTestTablePoint,
  snapMathPoint,
} from '../../src/components/Canvas/hitTesting';
import { Camera } from '../../src/core/renderer/camera';
import type { CompiledEquation, Expression } from '../../src/core/types';

describe('Canvas hitTesting utilities', () => {
  it('computes distances to finite segments, parametric/implicit lines, and degenerate cases', () => {
    expect(distanceToSegment(5, 0, { x1: 0, y1: 0, x2: 0, y2: 0 })).toBe(5);
    expect(distanceToSegment(2, 3, { x1: 0, y1: 0, x2: 4, y2: 0 })).toBe(3);

    expect(distanceToLine(1, 3, { a: 0, b: 1, c: -1 })).toBe(2);
    expect(distanceToLine(1, 3, { a: 0, b: 0, c: 1 })).toBe(Infinity);
    expect(distanceToLine(3, 4, { px: 0, py: 0, dx: 0, dy: 0 })).toBe(5);
    expect(distanceToLine(2, 3, { px: 0, py: 0, dx: 5, dy: 0 })).toBe(3);
  });

  it('snaps coordinates near integer grid intersections and axes', () => {
    expect(snapMathPoint({ x: 2.05, y: -3.02 }, 50, 10)).toEqual({ x: 2, y: -3 });
    expect(snapMathPoint({ x: 0.08, y: 1.5 }, 50, 10)).toEqual({ x: 0, y: 1.5 });
    expect(snapMathPoint({ x: 2.4, y: 3.4 }, 50, 10)).toEqual({ x: 2.4, y: 3.4 });
  });

  it('hit-tests point equations with filtering options and safe error isolation', () => {
    const eqs: CompiledEquation[] = [
      {
        id: 'p1',
        name: 'A',
        color: '#3b82f6',
        type: 'point',
        vars: [],
        isDraggable: true,
        pointData: () => ({ x: 1, y: 1 }),
      },
      {
        id: 'p2',
        color: '#ef4444',
        type: 'point',
        vars: [],
        isDraggable: false,
        pointData: () =>
          [
            { x: 1.05, y: 1.02 },
            { x: 'bad', y: 0 },
          ] as unknown as { x: number; y: number }[],
      },
      {
        id: 'p3',
        color: '#000',
        type: 'point',
        vars: [],
        pointData: () => {
          throw new Error('eval err');
        },
      },
      { id: 'pNull', color: '#000', type: 'point', vars: [], pointData: () => null },
    ];

    expect(hitTestPoint(eqs, {}, { x: 1.04, y: 1.01 }, 100, 15)).toMatchObject({ id: 'p2' });
    expect(
      hitTestPoint(eqs, {}, { x: 1.04, y: 1.01 }, 100, 15, { draggableOnly: true })
    ).toMatchObject({ id: 'p1' });
    expect(
      hitTestPoint(eqs, {}, { x: 1.04, y: 1.01 }, 100, 15, {
        requireName: true,
        topmostFirst: true,
      })
    ).toMatchObject({ id: 'p1', name: 'A' });
    expect(hitTestPoint(eqs, {}, { x: 50, y: 50 }, 100, 15)).toBeNull();
  });

  it('hit-tests visible data table points', () => {
    const exprs: Expression[] = [
      {
        id: 'hidden',
        type: 'table',
        text: '',
        latex: '',
        color: '#000',
        visible: false,
        points: [{ x: 0, y: 0 }],
      },
      {
        id: 't1',
        type: 'table',
        text: '',
        latex: '',
        color: '#3b82f6',
        visible: true,
        points: [
          { x: null, y: 1 },
          { x: 2, y: 3 },
        ],
      },
    ];
    expect(hitTestTablePoint(exprs, { x: 2.02, y: 3.01 }, 50, 15)).toEqual({
      compositeId: 't1_pt_1',
      tableId: 't1',
      index: 1,
    });
    expect(hitTestTablePoint(exprs, { x: 20, y: 20 }, 50, 15)).toBeNull();
  });

  it('hit-tests segments, lines, circles, ellipses, explicit, implicit, and parametric curves', () => {
    const eqs: CompiledEquation[] = [
      {
        id: 'seg',
        name: 's1',
        color: '#111',
        type: 'segment',
        vars: [],
        segmentData: () => ({ x1: 0, y1: 0, x2: 4, y2: 0 }),
      },
      {
        id: 'ln',
        name: 'L1',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ a: 0, b: 1, c: -5 }),
      },
      {
        id: 'circ',
        name: 'c1',
        color: '#111',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: 0, cy: 10, r: 2 }),
      },
      {
        id: 'el',
        name: 'e1',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: 10, cy: 0, rx: 3, ry: 2 }),
      },
      { id: 'exp', color: '#111', type: 'explicit', vars: [], fnExplicit: (x) => x + 20 },
      {
        id: 'imp',
        color: '#111',
        type: 'implicit',
        vars: [],
        fnImplicit: (x, y) => (x - 20) ** 2 + y ** 2 - 4,
      },
      {
        id: 'para',
        color: '#111',
        type: 'parametric',
        vars: [],
        fnParametric: (t) => ({ x: 30 + Math.cos(t), y: Math.sin(t) }),
      },
      {
        id: 'err',
        color: '#111',
        type: 'segment',
        vars: [],
        segmentData: () => {
          throw new Error('fail');
        },
      },
    ];

    expect(hitTestCurve(eqs, {}, { x: 2, y: 0.05 }, 50, 12)).toMatchObject({
      id: 'seg',
      isLineOrSegment: true,
    });
    expect(hitTestCurve(eqs, {}, { x: 2, y: 5.05 }, 50, 12)).toMatchObject({
      id: 'ln',
      isLineOrSegment: true,
    });
    expect(hitTestCurve(eqs, {}, { x: 2, y: 10 }, 50, 12)).toMatchObject({ id: 'circ' });
    expect(hitTestCurve(eqs, {}, { x: 13, y: 0 }, 50, 12)).toMatchObject({ id: 'el' });
    expect(hitTestCurve(eqs, {}, { x: 0, y: 20 }, 50, 12)).toMatchObject({ id: 'exp' });
    expect(hitTestCurve(eqs, {}, { x: 22, y: 0 }, 50, 12)).toMatchObject({ id: 'imp' });
    expect(hitTestCurve(eqs, {}, { x: 31, y: 0 }, 50, 12)).toMatchObject({ id: 'para' });
    expect(
      hitTestCurve(eqs, {}, { x: 22, y: 0 }, 50, 12, { includeImplicitAndParametric: false })
    ).toBeNull();
    expect(
      hitTestCurve(eqs, {}, { x: 2, y: 5.05 }, 50, 12, {
        topmostFirst: true,
        allowedTypes: ['line'],
      })
    ).toMatchObject({ id: 'ln' });
    expect(hitTestCurve(eqs, {}, { x: 99, y: 99 }, 50, 12)).toBeNull();

    // Multi-line array, null lineData/ellipseData, degenerate 0-radius ellipse, and flat zero-gradient implicit curve
    const edgeEqs: CompiledEquation[] = [
      { id: 'lnNull', color: '#111', type: 'line', vars: [], lineData: () => null },
      { id: 'elNull', color: '#111', type: 'ellipse', vars: [], ellipseData: () => null },
      {
        id: 'lnArr',
        name: 'LA',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => [{ a: 0, b: 1, c: -5 }],
      },
      {
        id: 'elZero',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: 0, cy: 0, rx: 0, ry: 0 }),
      },
      { id: 'impZeroGrad', color: '#111', type: 'implicit', vars: [], fnImplicit: () => 0 },
    ];
    expect(hitTestCurve(edgeEqs, {}, { x: 2, y: 5.05 }, 50, 12)).toMatchObject({ id: 'lnArr' });
    expect(hitTestCurve(edgeEqs.slice(0, 4), {}, { x: 1, y: 0 }, 50, 12)).toMatchObject({
      id: 'elZero',
    });
    expect(hitTestCurve(edgeEqs, {}, { x: 0, y: 0 }, 50, 12)).toMatchObject({ id: 'impZeroGrad' });
  });

  it('formats POI tooltips accurately in screen space', () => {
    const cam = new Camera();
    const pois = [
      { x: 1, y: 0, type: 'root' },
      { x: 0, y: 2, type: 'y-intercept' },
      { x: 3, y: 4, type: 'intersection' },
    ];
    const rootPos = cam.mathToScreen(1, 0, 800, 600);
    expect(hitTestPoi(pois, cam, rootPos.x, rootPos.y, 10, 20, 800, 600)).toEqual({
      screenX: rootPos.x + 10,
      screenY: rootPos.y + 20,
      text: 'Root: (1.00, 0.00)',
    });
    const yIntPos = cam.mathToScreen(0, 2, 800, 600);
    expect(hitTestPoi(pois, cam, yIntPos.x, yIntPos.y, 0, 0, 800, 600)?.text).toContain(
      'Y-intercept:'
    );
    const ixPos = cam.mathToScreen(3, 4, 800, 600);
    expect(hitTestPoi(pois, cam, ixPos.x, ixPos.y, 0, 0, 800, 600)?.text).toContain(
      'Intersection:'
    );
    expect(hitTestPoi(pois, cam, 0, 0, 0, 0, 800, 600)).toBeNull();
  });
});
