import { describe, expect, it, vi } from 'vitest';
import { matrix } from 'mathjs';
import {
  collectDefinitions,
  expandCompiledExpression,
  generateAutoName,
  resolveSceneEquations,
  resolveScopePoint,
} from '../../src/components/Canvas/sceneEvaluator';
import type { CompiledEquation, EvaluationScope, Expression } from '../../src/core/types';

function makeExpr(id: string, text: string, extra: Partial<Expression> = {}): Expression {
  return {
    id,
    type: 'math',
    text,
    latex: text,
    color: '#3b82f6',
    visible: true,
    ...extra,
  };
}

describe('Canvas sceneEvaluator utilities', () => {
  it('generates monotonic subscripted auto-names respecting existing indices and offset', () => {
    const exprs = [
      makeExpr('2', 'P_{3} = [1, 1]'),
      makeExpr('1', 'P_1 = [0, 0]'),
      makeExpr('3', 's_{2} = Segment(P_1, P_3)'),
    ];
    expect(generateAutoName('P', exprs)).toBe('P_{4}');
    expect(generateAutoName('L', exprs, 1)).toBe('L_{2}');
    expect(generateAutoName('s', exprs)).toBe('s_{3}');
  });

  it('collects custom functions, symbolic macros, ODE assignments, and table column names', () => {
    const exprs: Expression[] = [
      makeExpr('1', 'f(u) = u^2 + 1'),
      makeExpr('2', 'dx_dt = x - y'),
      makeExpr('3', 'M = a + 2'),
      makeExpr('4', 'P = Circle(A, 5)'), // geometry ctor should not become inline macro
      makeExpr('5', 'y = x'),
      makeExpr('6', '', { type: 'table', xCol: 'x1', yCol: 'y1' }),
    ];

    const defsWithTables = collectDefinitions(exprs, true);
    expect(defsWithTables.customFunctions.f).toEqual({ param: 'u', body: 'u^2 + 1' });
    expect(defsWithTables.macros).toEqual({ dx_dt: 'x - y', M: 'a + 2' });
    expect(defsWithTables.customNames.has('x1')).toBe(true);
    expect(defsWithTables.customNames.has('y1')).toBe(true);

    const defsNoTables = collectDefinitions(exprs, false);
    expect(defsNoTables.customNames.has('x1')).toBe(false);
  });

  it('expands array parameter families into per-instance CompiledEquations while preserving data types', () => {
    const expr = makeExpr('e1', 'y = k * x', { lineWidth: 3, lineStyle: 'dashed' });
    const familyEqs = expandCompiledExpression(
      expr,
      {
        name: 'f',
        type: 'explicit',
        vars: ['k'],
        fnExplicit: (x, s) => Number(s.k) * x,
        fnImplicit: (x, y, s) => y - Number(s.k) * x,
        pointData: (s) => ({ x: s.k, y: 0 }),
        fnParametric: (t, s) => ({ x: t, y: Number(s.k) }),
        segmentData: (s) => ({ x1: 0, y1: 0, x2: Number(s.k), y2: 0 }),
        polygonData: (s) => [{ x: Number(s.k), y: 0 }],
        circleData: (s) => ({ cx: 0, cy: 0, r: Number(s.k) }),
        conicData: () => ({ a: 1, b: 0, c: 1, d: 0, e: 0, f: -1 }),
        labelData: (s) => ({ x: 0, y: 0, text: String(s.k) }),
        constantValue: (s) => s.k,
        dataFn: (s) => [s.k],
        lineData: (s) => ({ a: 1, b: 0, c: -Number(s.k) }),
        actionExecute: (s) => ({ target: 'a', value: s.k }),
        transformExecute: () => [
          [1, 0],
          [0, 1],
        ],
      },
      { k: [2, 4] }
    );

    expect(familyEqs).toHaveLength(2);
    expect(familyEqs[0].id).toBe('e1_0');
    expect(familyEqs[1].name).toBe('f_1');
    expect(familyEqs[0].fnExplicit!(3, {})).toBe(6);
    expect(familyEqs[1].fnExplicit!(3, {})).toBe(12);
    expect(familyEqs[0].fnImplicit!(1, 2, {})).toBe(0);
    expect(familyEqs[1].pointData!({})).toEqual({ x: 4, y: 0 });
    expect(familyEqs[1].fnParametric!(1, {})).toEqual({ x: 1, y: 4 });
    expect(familyEqs[1].segmentData!({})).toEqual({ x1: 0, y1: 0, x2: 4, y2: 0 });
    expect(familyEqs[1].polygonData!({})).toEqual([{ x: 4, y: 0 }]);
    expect(familyEqs[1].circleData!({})).toEqual({ cx: 0, cy: 0, r: 4 });
    expect(familyEqs[1].conicData!({})).not.toBeNull();
    expect(familyEqs[1].labelData!({})).toEqual({ x: 0, y: 0, text: '4' });
    expect(familyEqs[1].constantValue!({})).toBe(4);
    expect(familyEqs[1].dataFn!({})).toEqual([4]);
    expect(familyEqs[1].lineData!({})).toEqual({ a: 1, b: 0, c: -4 });
    expect(familyEqs[1].actionExecute!({})).toEqual({ target: 'a', value: 4 });
    expect(familyEqs[1].transformExecute!({})).toEqual([
      [1, 0],
      [0, 1],
    ]);

    const nonFamily = expandCompiledExpression(
      expr,
      { type: 'voronoi', vars: ['k'], dataFn: () => [] },
      { k: [1, 2] }
    );
    expect(nonFamily).toHaveLength(1);

    // Missing vars array safely keeps single entry, while sparse callback family expands over `k`
    const missingVarsEqs = expandCompiledExpression(
      { ...expr, lineWidth: undefined, lineStyle: undefined },
      { type: 'explicit', fnExplicit: (x: number) => x } as unknown as CompiledEquation,
      { k: [1, 3] }
    );
    expect(missingVarsEqs).toHaveLength(1);

    const sparseEqs = expandCompiledExpression(
      { ...expr, lineWidth: undefined, lineStyle: undefined },
      {
        type: 'explicit',
        vars: ['k'],
        fnExplicit: (x: number, s: EvaluationScope) => Number(s.k) * Number(s.base) * x,
      } as unknown as CompiledEquation,
      { k: [1, 3], base: 2 }
    );
    expect(sparseEqs).toHaveLength(2);
    expect(sparseEqs[0].name).toBeUndefined();
    expect(sparseEqs[1].fnExplicit!(2, {})).toBe(12);
    expect(sparseEqs[1].fnImplicit).toBeUndefined();
    expect(sparseEqs[1].pointData).toBeUndefined();

    // Point family without fnExplicit covers `data.fnExplicit ? ... : undefined` falsy branch
    const ptFamily = expandCompiledExpression(
      expr,
      { type: 'point', vars: ['k'], pointData: (s) => ({ x: s.k, y: 0 }) },
      { k: [1, 2] }
    );
    expect(ptFamily).toHaveLength(2);
    expect(ptFamily[0].fnExplicit).toBeUndefined();
    expect(ptFamily[1].pointData!({})).toEqual({ x: 2, y: 0 });
  });

  it('resolves multi-pass geometric dependencies, integrals, constants, regressions, actions, and transforms', () => {
    const callbacks = {
      updateSubstitutedResult: vi.fn(),
      updateRegressionParams: vi.fn(),
      updateSliderValue: vi.fn(),
      setTransform: vi.fn(),
    };
    const scope: EvaluationScope = {};

    const equations: CompiledEquation[] = [
      // Depends on P (defined later in array) -> tests multi-pass resolution!
      {
        id: 'depend',
        name: 'Q',
        color: '#111',
        type: 'point',
        vars: ['P'],
        pointData: (s) => {
          const p = s.P as number[] | undefined;
          if (!p) throw new Error('missing P');
          return { x: p[0] + 1, y: p[1] };
        },
      },
      {
        id: 'pt1',
        name: 'P',
        color: '#111',
        type: 'point',
        vars: [],
        pointData: () => ({ x: 2, y: 3 }),
      },
      {
        id: 'ptMulti',
        name: 'PM',
        color: '#111',
        type: 'point',
        vars: [],
        pointData: () => [
          { x: 1, y: 1 },
          { x: 2, y: 2 },
        ],
      },
      { id: 'ptNull', name: 'PN', color: '#111', type: 'point', vars: [], pointData: () => null },
      {
        id: 'ptOneArr',
        name: 'PO',
        color: '#111',
        type: 'point',
        vars: [],
        pointData: () => [{ x: 7, y: 8 }],
      },
      {
        id: 'lineImp',
        name: 'L1',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ a: 3, b: -4, c: 5 }),
      },
      {
        id: 'linePosB',
        name: 'LB',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ a: 3, b: 4, c: 5 }),
      },
      {
        id: 'linePar',
        name: 'L2',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ px: 1, py: 0, dx: 0, dy: 2 }),
      },
      {
        id: 'lineParNeg',
        name: 'L2N',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ px: 1, py: 0, dx: -2, dy: 1 }),
      },
      {
        id: 'lineZero',
        name: 'LZ',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => ({ a: 0, b: 0, c: 1 }),
      },
      {
        id: 'lineArr',
        color: '#111',
        type: 'line',
        vars: [],
        lineData: () => [{ a: 1, b: 0, c: 0 }],
      },
      {
        id: 'circ',
        name: 'c1',
        color: '#111',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: -1, cy: 2, r: 3 }),
      },
      {
        id: 'circPos',
        name: 'c2',
        color: '#111',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: 1, cy: -2, r: 3 }),
      },
      {
        id: 'ellip',
        name: 'e1',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: -1, cy: 2, rx: 4, ry: 2 }),
      },
      {
        id: 'ellipPos',
        name: 'e2',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: 1, cy: -2, rx: 4, ry: 2 }),
      },
      {
        id: 'conic',
        name: 'con1',
        color: '#111',
        type: 'implicit',
        vars: [],
        conicData: () => ({ a: 1, b: 0, c: 1, d: 0, e: 0, f: -1 }),
      },
      {
        id: 'seg',
        name: 's1',
        color: '#111',
        type: 'segment',
        vars: [],
        segmentData: () => ({ x1: 0, y1: 0, x2: 3, y2: 4 }),
      },
      {
        id: 'poly',
        name: 'p1',
        color: '#111',
        type: 'polygon',
        vars: [],
        polygonData: () => [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 0, y: 3 },
        ],
      },
      {
        id: 'intOk',
        color: '#111',
        type: 'integral',
        vars: [],
        fnExplicit: (x) => matrix([x]),
        boundsFn: () => [2, 0],
      },
      {
        id: 'intErr',
        color: '#111',
        type: 'integral',
        vars: [],
        fnExplicit: () => [1],
        boundsFn: () => {
          throw new Error('bad bounds');
        },
      },
      {
        id: 'intNum',
        color: '#111',
        type: 'integral',
        vars: [],
        fnExplicit: (x) => x,
        boundsFn: () => [0, 2],
      },
      {
        id: 'intArrFn',
        color: '#111',
        type: 'integral',
        vars: [],
        fnExplicit: () => [2],
        boundsFn: () => [0, 2],
      },
      {
        id: 'intZero',
        color: '#111',
        type: 'integral',
        vars: [],
        fnExplicit: (x) => x,
        boundsFn: () => [2, 2],
      },
      { id: 'anonLine', color: '#111', type: 'line', vars: [], lineData: () => null },
      { id: 'anonLineArrEmpty', color: '#111', type: 'line', vars: [], lineData: () => [] },
      { id: 'anonCircNull', color: '#111', type: 'circle', vars: [], circleData: () => null },
      {
        id: 'anonCirc',
        color: '#111',
        type: 'circle',
        vars: [],
        circleData: () => ({ cx: 0, cy: 0, r: 1 }),
      },
      { id: 'anonEllNull', color: '#111', type: 'ellipse', vars: [], ellipseData: () => null },
      {
        id: 'anonEll',
        color: '#111',
        type: 'ellipse',
        vars: [],
        ellipseData: () => ({ cx: 0, cy: 0, rx: 1, ry: 2 }),
      },
      { id: 'anonConNull', color: '#111', type: 'implicit', vars: [], conicData: () => null },
      {
        id: 'anonCon',
        color: '#111',
        type: 'implicit',
        vars: [],
        conicData: () => ({ a: 1, b: 0, c: 1, d: 0, e: 0, f: -1 }),
      },
      { id: 'anonSegNull', color: '#111', type: 'segment', vars: [], segmentData: () => null },
      {
        id: 'anonSeg',
        color: '#111',
        type: 'segment',
        vars: [],
        segmentData: () => ({ x1: 0, y1: 0, x2: 1, y2: 0 }),
      },
      { id: 'anonPolyNull', color: '#111', type: 'polygon', vars: [], polygonData: () => null },
      {
        id: 'anonPolyShort',
        color: '#111',
        type: 'polygon',
        vars: [],
        polygonData: () => [{ x: 0, y: 0 }],
      },
      { id: 'regNull', color: '#111', type: 'regression', vars: [], regressionSolve: () => null },
      { id: 'actNull', color: '#111', type: 'action', vars: [], actionExecute: () => null },
      { id: 'trNull', color: '#111', type: 'transform', vars: [], transformExecute: () => null },
      {
        id: 'constNum',
        name: 'k',
        color: '#111',
        type: 'explicit',
        vars: [],
        constantValue: () => 5,
      },
      {
        id: 'constMat',
        color: '#111',
        type: 'explicit',
        vars: [],
        constantValue: () => matrix([[1, 2]]),
      },
      { id: 'constJsArr', color: '#111', type: 'explicit', vars: [], constantValue: () => [3, 4] },
      {
        id: 'constEval',
        color: '#111',
        type: 'explicit',
        vars: [],
        constantValue: () => 9,
        evaluatedExpression: '= 9',
      },
      { id: 'constNaN', color: '#111', type: 'explicit', vars: [], constantValue: () => NaN },
      { id: 'plainEval', color: '#111', type: 'explicit', vars: [], evaluatedExpression: '= x' },
      {
        id: 'reg',
        color: '#111',
        type: 'regression',
        vars: [],
        regressionSolve: () => ({ params: { m: 2 }, rSquared: 0.99 }),
      },
      {
        id: 'act',
        color: '#111',
        type: 'action',
        vars: [],
        actionExecute: () => ({ target: 'a', value: 10 }),
      },
      {
        id: 'tr',
        color: '#111',
        type: 'transform',
        vars: [],
        transformExecute: () => [
          [2, 0],
          [0, 2],
        ],
      },
      {
        id: 'cycle',
        color: '#111',
        type: 'point',
        vars: [],
        pointData: () => {
          throw new Error('unresolvable cycle');
        },
      },
    ];

    resolveSceneEquations(equations, scope, true, callbacks);

    expect(scope.Q).toEqual([3, 3]);
    expect(scope.m).toBe(2);
    expect(scope.a).toBe(10);
    expect(callbacks.updateSubstitutedResult).toHaveBeenCalledWith('intOk', 'Area: -2');
    expect(callbacks.updateSubstitutedResult).toHaveBeenCalledWith('intErr', 'Area: NaN');
    expect(callbacks.updateSubstitutedResult).toHaveBeenCalledWith('seg', 'Length: 5.00');
    expect(callbacks.updateSubstitutedResult).toHaveBeenCalledWith('poly', 'Area: 6.00');
    expect(callbacks.updateRegressionParams).toHaveBeenCalledWith('reg', { m: 2 }, 0.99);
    expect(callbacks.updateSliderValue).toHaveBeenCalledWith('a', 10);
    expect(callbacks.setTransform).toHaveBeenCalledWith([
      [2, 0],
      [0, 2],
    ]);
  });

  it('extracts normalized coordinates from resolved scope entries uniformly', () => {
    expect(resolveScopePoint([3, 4])).toEqual({ x: 3, y: 4 });
    expect(resolveScopePoint([{ x: 5, y: 6 }])).toEqual({ x: 5, y: 6 });
    expect(resolveScopePoint({ x: 7, y: 8 })).toEqual({ x: 7, y: 8 });
    expect(resolveScopePoint({ x: 'bad', y: 2 })).toBeNull();
    expect(resolveScopePoint(undefined)).toBeNull();
  });
});
