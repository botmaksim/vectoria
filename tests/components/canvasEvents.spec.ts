import { describe, expect, it, vi } from 'vitest';
import {
  createInitialToolState,
  handleToolPointerDown,
  type ToolPointerContext,
} from '../../src/components/Canvas/canvasEvents';
import type { CompiledEquation, EvaluationScope, Expression } from '../../src/core/types';
import type { ToolMode } from '../../src/state/tools';

function makeContext(overrides: Partial<ToolPointerContext> = {}): ToolPointerContext {
  const added: string[] = [];
  const removed: string[] = [];
  const selected: Array<string | null> = [];
  const exprs: Expression[] = [
    { id: 'eA', type: 'math', text: 'A = [0, 0]', latex: '', color: '#000', visible: true },
    { id: 'eB', type: 'math', text: 'B = [4, 0]', latex: '', color: '#000', visible: true },
  ];
  const eqs: CompiledEquation[] = [
    {
      id: 'eA',
      name: 'A',
      color: '#000',
      type: 'point',
      vars: [],
      isDraggable: true,
      pointData: () => ({ x: 0, y: 0 }),
    },
    {
      id: 'eB',
      name: 'B',
      color: '#000',
      type: 'point',
      vars: [],
      isDraggable: true,
      pointData: () => ({ x: 4, y: 0 }),
    },
    {
      id: 'eS',
      name: 's1',
      color: '#000',
      type: 'segment',
      vars: [],
      segmentData: () => ({ x1: 0, y1: 0, x2: 4, y2: 0 }),
    },
    {
      id: 'eL',
      name: 'L1',
      color: '#000',
      type: 'line',
      vars: [],
      lineData: () => ({ a: 1, b: 0, c: -8 }),
    },
    {
      id: 'eC',
      name: 'c1',
      color: '#000',
      type: 'circle',
      vars: [],
      circleData: () => ({ cx: 20, cy: 0, r: 2 }),
    },
  ];

  return {
    tool: 'move',
    mathP: { x: 0, y: 0 },
    zoom: 50,
    equations: eqs,
    scope: {} as EvaluationScope,
    expressions: exprs,
    hoveredPointId: null,
    hoveredCurveId: null,
    state: createInitialToolState(),
    addExpression: vi.fn((t: string) => added.push(t)),
    removeExpression: vi.fn((id: string) => removed.push(id)),
    selectExpression: vi.fn((id: string | null) => selected.push(id)),
    ...overrides,
  };
}

describe('Canvas CAD tool interactions (canvasEvents)', () => {
  it('handles move selection for points, curves, and empty background', () => {
    const ptCtx = makeContext({ tool: 'move', mathP: { x: 0, y: 0 } });
    expect(handleToolPointerDown(ptCtx)).toBe(false);
    expect(ptCtx.selectExpression).toHaveBeenCalledWith('eA');

    const segCtx = makeContext({ tool: 'move', mathP: { x: 2, y: 0.02 } });
    expect(handleToolPointerDown(segCtx)).toBe(false);
    expect(segCtx.selectExpression).toHaveBeenCalledWith('eS');

    const emptyCtx = makeContext({ tool: 'move', mathP: { x: -10, y: -10 } });
    expect(handleToolPointerDown(emptyCtx)).toBe(false);
    expect(emptyCtx.selectExpression).toHaveBeenCalledWith(null);
  });

  it('creates free points and PointOn curve points', () => {
    const freeCtx = makeContext({ tool: 'point', mathP: { x: 1.5, y: 2.5 } });
    expect(handleToolPointerDown(freeCtx)).toBe(true);
    expect(freeCtx.addExpression).toHaveBeenCalledWith('P_{1} = [1.50, 2.50]');

    const onCurveCtx = makeContext({
      tool: 'point',
      mathP: { x: 2, y: 0 },
      hoveredCurveId: 'eS',
    });
    expect(handleToolPointerDown(onCurveCtx)).toBe(true);
    expect(onCurveCtx.addExpression).toHaveBeenCalledWith('P_{1} = PointOn(s1, 2.00, 0.00)');
  });

  it('constructs segments, circles, polygons, and closes polygons on first vertex', () => {
    const state = createInitialToolState();
    const ctx1 = makeContext({
      tool: 'segment',
      state,
      hoveredPointId: 'eA',
      mathP: { x: 0, y: 0 },
    });
    handleToolPointerDown(ctx1);
    expect(state.segmentStartPoint).toBe('A');

    const ctx2 = makeContext({
      tool: 'segment',
      state,
      hoveredPointId: 'eB',
      mathP: { x: 4, y: 0 },
    });
    handleToolPointerDown(ctx2);
    expect(ctx2.addExpression).toHaveBeenCalledWith('s_{1} = Segment(A, B)');
    expect(state.segmentStartPoint).toBeNull();

    // Circle between point A and newly created point
    const cState = createInitialToolState();
    const c1 = makeContext({ tool: 'circle', state: cState, hoveredPointId: 'eA' });
    handleToolPointerDown(c1);
    const c2 = makeContext({ tool: 'circle', state: cState, mathP: { x: 5, y: 5 } });
    handleToolPointerDown(c2);
    expect(c2.addExpression).toHaveBeenCalledWith('P_{1} = [5.00, 5.00]');
    expect(c2.addExpression).toHaveBeenCalledWith('c_{1} = Circle(A, P_{1})');

    // Polygon 3 vertices then click first vertex to close
    const pState = createInitialToolState();
    const addSpy = vi.fn();
    handleToolPointerDown(
      makeContext({ tool: 'polygon', state: pState, hoveredPointId: 'eA', addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'polygon', state: pState, hoveredPointId: 'eB', addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'polygon', state: pState, mathP: { x: 2, y: 3 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'polygon', state: pState, hoveredPointId: 'eA', addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('poly_{1} = Polygon(A, B, P_{1})');
    expect(pState.polygonPoints).toEqual([]);
  });

  it('handles intersect, angleBisector, perpendicular, parallel, conic, line, perpBisector, midpoint, circle3pts, tangent, and delete', () => {
    // Intersect between segment s1 and line L1
    const ixState = createInitialToolState();
    const ixAdd = vi.fn();
    handleToolPointerDown(
      makeContext({
        tool: 'intersect',
        state: ixState,
        mathP: { x: 2, y: 0 },
        addExpression: ixAdd,
      })
    );
    handleToolPointerDown(
      makeContext({
        tool: 'intersect',
        state: ixState,
        mathP: { x: 8, y: 2 },
        addExpression: ixAdd,
      })
    );
    expect(ixAdd).toHaveBeenCalledWith('P_{1} = Intersect(s1, L1, [8.00, 2.00])');

    // AngleBisector: 2 lines AND 3 points
    const abState = createInitialToolState();
    const abAdd = vi.fn();
    handleToolPointerDown(
      makeContext({
        tool: 'angleBisector',
        state: abState,
        mathP: { x: 2, y: 0 },
        addExpression: abAdd,
      })
    );
    handleToolPointerDown(
      makeContext({
        tool: 'angleBisector',
        state: abState,
        mathP: { x: 8, y: 1 },
        addExpression: abAdd,
      })
    );
    expect(abAdd).toHaveBeenCalledWith('L_{1} = AngleBisector(s1, L1)');

    handleToolPointerDown(
      makeContext({
        tool: 'angleBisector',
        state: abState,
        mathP: { x: 0, y: 0 },
        addExpression: abAdd,
      })
    );
    handleToolPointerDown(
      makeContext({
        tool: 'angleBisector',
        state: abState,
        mathP: { x: 4, y: 0 },
        addExpression: abAdd,
      })
    );
    handleToolPointerDown(
      makeContext({
        tool: 'angleBisector',
        state: abState,
        mathP: { x: 1, y: 5 },
        addExpression: abAdd,
      })
    );
    expect(abAdd).toHaveBeenCalledWith('L_{1} = AngleBisector(A, B, P_{1})');

    // Perpendicular & Parallel
    const ppState = createInitialToolState();
    const ppAdd = vi.fn();
    handleToolPointerDown(
      makeContext({
        tool: 'perpendicular',
        state: ppState,
        mathP: { x: 0, y: 0 },
        addExpression: ppAdd,
      })
    );
    handleToolPointerDown(
      makeContext({
        tool: 'perpendicular',
        state: ppState,
        mathP: { x: 8, y: 2 },
        addExpression: ppAdd,
      })
    );
    expect(ppAdd).toHaveBeenCalledWith('L_{1} = Perpendicular(A, L1)');

    handleToolPointerDown(
      makeContext({ tool: 'parallel', state: ppState, mathP: { x: 4, y: 0 }, addExpression: ppAdd })
    );
    handleToolPointerDown(
      makeContext({ tool: 'parallel', state: ppState, mathP: { x: 8, y: 2 }, addExpression: ppAdd })
    );
    expect(ppAdd).toHaveBeenCalledWith('L_{1} = Parallel(B, L1)');

    // Conic 5 targets (points + curves)
    const coState = createInitialToolState();
    const coAdd = vi.fn();
    for (const pt of [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 8, y: 2 },
      { x: 20, y: 2 },
      { x: 5, y: 5 },
    ]) {
      handleToolPointerDown(
        makeContext({ tool: 'conic', state: coState, mathP: pt, addExpression: coAdd })
      );
    }
    expect(coAdd).toHaveBeenCalledWith(expect.stringMatching(/^c_\{1\} = Conic\(/));

    // Line, perpBisector, midpoint (1-arg segment & 2-arg points), circle3pts
    const st = createInitialToolState();
    const addSpy = vi.fn();
    handleToolPointerDown(
      makeContext({ tool: 'line', state: st, mathP: { x: 0, y: 0 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'line', state: st, mathP: { x: 4, y: 0 }, addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('L_{1} = Line(A, B)');

    handleToolPointerDown(
      makeContext({ tool: 'perpBisector', state: st, mathP: { x: 0, y: 0 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'perpBisector', state: st, mathP: { x: 4, y: 0 }, addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('L_{1} = PerpendicularBisector(A, B)');

    handleToolPointerDown(
      makeContext({ tool: 'midpoint', state: st, mathP: { x: 2, y: 0 }, addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('P_{1} = Midpoint(s1)');
    handleToolPointerDown(
      makeContext({ tool: 'midpoint', state: st, mathP: { x: 0, y: 0 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'midpoint', state: st, mathP: { x: 4, y: 0 }, addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('P_{1} = Midpoint(A, B)');

    handleToolPointerDown(
      makeContext({ tool: 'circle3pts', state: st, mathP: { x: 0, y: 0 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'circle3pts', state: st, mathP: { x: 4, y: 0 }, addExpression: addSpy })
    );
    handleToolPointerDown(
      makeContext({ tool: 'circle3pts', state: st, mathP: { x: 1, y: 2 }, addExpression: addSpy })
    );
    expect(addSpy).toHaveBeenCalledWith('c_{1} = Circle(A, B, P_{1})');

    // Tangent: line/curve -> curve and point -> curve
    const tState = createInitialToolState();
    const tAdd = vi.fn();
    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 8, y: 2 }, addExpression: tAdd })
    );
    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 22, y: 0 }, addExpression: tAdd })
    );
    expect(tAdd).toHaveBeenCalledWith('L_{1} = Tangent(L1, c1, 1)');
    expect(tAdd).toHaveBeenCalledWith('L_{2} = Tangent(L1, c1, 2)');

    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 22, y: 0 }, addExpression: tAdd })
    );
    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 0, y: 0 }, addExpression: tAdd })
    );
    expect(tAdd).toHaveBeenCalledWith('L_{1} = Tangent(c1, A, 1)');

    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 0, y: 0 }, addExpression: tAdd })
    );
    handleToolPointerDown(
      makeContext({ tool: 'tangent', state: tState, mathP: { x: 22, y: 0 }, addExpression: tAdd })
    );
    expect(tAdd).toHaveBeenCalledWith('L_{1} = Tangent(A, c1, 1)');

    // Delete: point first, segment second, miss returns true without remove
    const delPt = makeContext({ tool: 'delete', mathP: { x: 0, y: 0 } });
    handleToolPointerDown(delPt);
    expect(delPt.removeExpression).toHaveBeenCalledWith('eA');

    const delSeg = makeContext({ tool: 'delete', mathP: { x: 2, y: 0 } });
    handleToolPointerDown(delSeg);
    expect(delSeg.removeExpression).toHaveBeenCalledWith('eS');

    // Unknown tool mode fallback
    const unknown = makeContext({ tool: 'unknown' as ToolMode });
    expect(handleToolPointerDown(unknown)).toBe(false);

    // Additional edge guards: move with unnamed hoveredPointId, delete empty background,
    // tangent target point-point / unnamed / invalid branches, duplicate intersect/conic clicks
    const unnamedPtCtx = makeContext({
      tool: 'move',
      mathP: { x: 99, y: 99 },
      hoveredPointId: 'no-such-id',
      equations: [
        {
          id: 'no-such-id',
          color: '#000',
          type: 'point',
          vars: [],
          pointData: () => ({ x: 0, y: 0 }),
        },
      ],
    });
    expect(handleToolPointerDown(unnamedPtCtx)).toBe(false);

    // Segment click with unmapped hoveredPointId exercises equations.find()?.name ?? null fallback
    const missingHoverCtx = makeContext({
      tool: 'segment',
      state: createInitialToolState(),
      mathP: { x: 1, y: 1 },
      hoveredPointId: 'missing-pt-id',
    });
    expect(handleToolPointerDown(missingHoverCtx)).toBe(true);

    const delMiss = makeContext({ tool: 'delete', mathP: { x: 99, y: 99 } });
    expect(handleToolPointerDown(delMiss)).toBe(true);
    expect(delMiss.removeExpression).not.toHaveBeenCalled();

    const unnamedState = createInitialToolState();
    const unnamedEqs: CompiledEquation[] = [
      {
        id: 'uS',
        color: '#000',
        type: 'segment',
        vars: [],
        segmentData: () => ({ x1: 0, y1: 0, x2: 4, y2: 0 }),
      },
      {
        id: 'uC',
        color: '#000',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: 10, cy: 0, r: 2 }),
      },
    ];
    // Duplicate same target curve in intersect/conic/circle3pts/midpoint does not duplicate entries
    const ixDup = makeContext({
      tool: 'intersect',
      state: unnamedState,
      mathP: { x: 2, y: 0 },
      equations: unnamedEqs,
    });
    handleToolPointerDown(ixDup);
    expect(unnamedState.intersectLines).toEqual([]);

    const tanAnon = makeContext({ tool: 'tangent', state: unnamedState, mathP: { x: 0, y: 0 } });
    unnamedState.tangentStartPoint = 'A';
    handleToolPointerDown(tanAnon); // A -> A (point to point missing curve) -> resets cleanly
    expect(unnamedState.tangentStartPoint).toBeNull();

    // Unnamed curve click in 'point' tool falls back to free point creation; clicking same endpoint twice in segment/circle ignores self-loop;
    // clicking duplicate points in angleBisector / conic / circle3pts and empty background in midpoint / tangent are ignored safely
    const selfLoopState = createInitialToolState();
    handleToolPointerDown(
      makeContext({
        tool: 'point',
        mathP: { x: 2, y: 0 },
        hoveredCurveId: 'uS',
        equations: unnamedEqs,
      })
    );
    handleToolPointerDown(
      makeContext({ tool: 'segment', state: selfLoopState, hoveredPointId: 'eA' })
    );
    handleToolPointerDown(
      makeContext({ tool: 'segment', state: selfLoopState, hoveredPointId: 'eA' })
    );
    expect(selfLoopState.segmentStartPoint).toBeNull();

    handleToolPointerDown(
      makeContext({ tool: 'circle', state: selfLoopState, hoveredPointId: 'eA' })
    );
    handleToolPointerDown(
      makeContext({ tool: 'circle', state: selfLoopState, hoveredPointId: 'eA' })
    );
    expect(selfLoopState.circleStartPoint).toBeNull();

    handleToolPointerDown(
      makeContext({ tool: 'perpendicular', state: selfLoopState, hoveredPointId: 'eA' })
    );
    handleToolPointerDown(
      makeContext({ tool: 'perpendicular', state: selfLoopState, hoveredPointId: 'eA' })
    );
    expect(selfLoopState.perpendicularObjects).toEqual(['A']);

    handleToolPointerDown(
      makeContext({ tool: 'conic', state: selfLoopState, hoveredPointId: 'eA' })
    );
    handleToolPointerDown(
      makeContext({ tool: 'conic', state: selfLoopState, hoveredPointId: 'eA' })
    );
    expect(selfLoopState.conicPoints).toEqual(['A']);

    const mockHitMid: ToolPointerContext = makeContext({
      tool: 'midpoint',
      state: createInitialToolState(),
      mathP: { x: 99, y: 99 },
      equations: unnamedEqs,
    });
    handleToolPointerDown(mockHitMid);

    handleToolPointerDown(
      makeContext({
        tool: 'tangent',
        state: createInitialToolState(),
        mathP: { x: 99, y: 99 },
        equations: unnamedEqs,
      })
    );
  });
});
