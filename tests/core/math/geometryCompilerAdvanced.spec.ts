import { afterEach, describe, expect, it } from 'vitest';
import { compileExpression } from '../../../src/core/math/evaluator';
import { compileGeometry } from '../../../src/core/math/geometryCompiler';
import { physicsEngine } from '../../../src/core/math/physicsEngine';

function evalGeom(expr: string, scope: Record<string, unknown> = {}) {
  const customNames = new Set(Object.keys(scope));
  const compiled = compileExpression(expr, {}, customNames);
  expect(compiled).not.toBeNull();
  for (const key of [
    'pointData',
    'segmentData',
    'lineData',
    'circleData',
    'conicData',
    'polygonData',
    'labelData',
    'dataFn',
    'physicsData',
    'constantValue',
  ] as const) {
    const fn = compiled?.[key];
    if (typeof fn === 'function') {
      return (fn as (s: Record<string, unknown>) => unknown)(scope);
    }
  }
  return compiled;
}

describe('geometryCompiler edge cases & geometric constructions', () => {
  afterEach(() => {
    physicsEngine.reset();
  });

  it('handles 1x1 Transform matrix and bad geometric coordinate inputs safely', () => {
    const t1 = evalGeom('Transform([[2]])');
    expect(t1).toBeTruthy();

    expect(evalGeom('Circle(badA, badB)', { badA: 'bad', badB: null })).toBeNull();
    expect(evalGeom('Midpoint(badA, badB)', { badA: 'bad', badB: null })).toEqual({
      x: NaN,
      y: NaN,
    });
    expect(evalGeom('Line(badA, badB)', { badA: 'bad', badB: ['x', 'y'] })).toBeNull();
    expect(evalGeom('Perpendicular(badA, badB)', { badA: 'bad', badB: null })).toBeNull();
    expect(evalGeom('Parallel(badA, badB)', { badA: 'bad', badB: null })).toBeNull();
    expect(evalGeom('AngleBisector(badA, badB)', { badA: 'bad', badB: null })).toBeNull();
    expect(
      evalGeom('AngleBisector(badA, badB, badC)', { badA: 'bad', badB: null, badC: {} })
    ).toBeNull();
  });

  it('intersects segments, near-horizontal/vertical lines, circles, and conics across all orderings', () => {
    const scope = {
      seg1: { x1: 0, y1: 0, x2: 4, y2: 4 },
      lineDiag: { px: 0, py: 4, dx: 4, dy: -4 },
      lineHoriz0: { px: -5, py: 0, dx: 10, dy: 0 },
      lineHoriz3: { px: -5, py: 3, dx: 10, dy: 0 },
      lineHorizTan: { px: -5, py: 5, dx: 10, dy: 0 },
      lineHorizOut: { px: -5, py: 10, dx: 10, dy: 0 },
      lineVertTan: { px: 5, py: -5, dx: 0, dy: 10 },
      lineVertOut: { px: 10, py: -5, dx: 0, dy: 10 },
      c0: { cx: 0, cy: 0, r: 5 },
      c6: { cx: 6, cy: 0, r: 5 },
      cSmall: { cx: 0, cy: 0, r: 3 },
      c35: { cx: 0, cy: 0, r: 3.5 },
      e1: { type: 'conic', a: 1 / 16, b: 0, c: 1 / 9, d: 0, e: 0, f: -1 },
      e2: { type: 'conic', a: 1 / 9, b: 0, c: 1 / 16, d: 0, e: 0, f: -1 },
      el: { cx: 0, cy: 0, rx: 4, ry: 3 },
      pArr: [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
      pOrigin: [0, 0],
      p33: { x: 3, y: 3 },
    };

    // Segment + Line intersection
    const segLine = evalGeom('Intersect(seg1, lineDiag)', scope) as { x: number; y: number };
    expect(segLine.x).toBeCloseTo(2, 4);
    expect(segLine.y).toBeCloseTo(2, 4);

    // Near-horizontal line |b| > |a| with Circle
    const horizPts = evalGeom('Intersect(lineHoriz0, c0)', scope) as Array<{
      x: number;
      y: number;
    }>;
    expect(horizPts).toHaveLength(2);

    // Reversed argument order: Circle first, Line second
    const revPts = evalGeom('Intersect(c0, lineHoriz3)', scope) as Array<{ x: number; y: number }>;
    expect(revPts).toHaveLength(2);
    expect(revPts[0].y).toBeCloseTo(3, 4);

    // Tangent vertical line -> single intersection point (unwrapped object)
    const singlePt = evalGeom('Intersect(lineVertTan, c0)', scope) as { x: number; y: number };
    expect(singlePt.x).toBeCloseTo(5, 4);
    expect(singlePt.y).toBeCloseTo(0, 4);

    // Disjoint vertical line & circle -> null
    expect(evalGeom('Intersect(lineVertOut, c0)', scope)).toBeNull();

    // Horizontal tangent -> |b| > |a| & delta ~ 0 branch
    const horizTangent = evalGeom('Intersect(lineHorizTan, c0)', scope) as {
      x: number;
      y: number;
    };
    expect(horizTangent.y).toBeCloseTo(5, 4);

    // Horizontal disjoint -> |b| > |a| & delta < 0 branch
    expect(evalGeom('Intersect(lineHorizOut, c0)', scope)).toBeNull();

    // Two intersecting circles via radical line
    const ccPts = evalGeom('Intersect(c0, c6)', scope) as Array<{ x: number; y: number }>;
    expect(ccPts).toHaveLength(2);
    expect(ccPts[0].x).toBeCloseTo(3, 4);

    // Concentric circles -> null (zero norm radical line)
    expect(evalGeom('Intersect(c0, cSmall)', scope)).toBeNull();

    // Conic + Circle and reversed order, plus refPt selector
    const ec1 = evalGeom('Intersect(e1, c35)', scope) as unknown[];
    expect(ec1.length).toBeGreaterThanOrEqual(2);
    const ec2 = evalGeom('Intersect(c35, el)', scope) as unknown[];
    expect(ec2.length).toBeGreaterThanOrEqual(2);
    const ccNewton = evalGeom('Intersect(e1, e2)', scope) as unknown[];
    expect(ccNewton.length).toBe(4);
    const closest = evalGeom('Intersect(e1, e2, p33)', scope) as { x: number; y: number };
    expect(closest.x).toBeGreaterThan(0);
    expect(closest.y).toBeGreaterThan(0);

    // Midpoint on array candidate & Point selector array fallback
    const midArr = evalGeom('Midpoint(pArr, pOrigin)', scope) as { x: number; y: number };
    expect(midArr.x).toBeCloseTo(0.5, 4);
  });

  it('computes Tangent lines for point-on, point-inside, reversed order, and all circle-circle cases', () => {
    const scope = {
      pTop: { x: 0, y: 5 },
      pOn: { x: 3, y: 0 },
      pCenter: { x: 0, y: 0 },
      cBase: { cx: 0, cy: 0, r: 3 },
      cZero: { cx: 0, cy: 0, r: 0 },
      cLeft2: { cx: -5, cy: 0, r: 2 },
      cRight2: { cx: 5, cy: 0, r: 2 },
      cLeft1: { cx: -5, cy: 0, r: 1 },
      cRight3: { cx: 5, cy: 0, r: 3 },
      c0_2: { cx: 0, cy: 0, r: 2 },
      c5_3: { cx: 5, cy: 0, r: 3 },
      c4_3: { cx: 4, cy: 0, r: 3 },
      c0_5: { cx: 0, cy: 0, r: 5 },
      c1_2: { cx: 1, cy: 0, r: 2 },
    };

    const revTan = evalGeom('Tangent(cBase, pTop)', scope);
    expect(Array.isArray(revTan)).toBe(true);

    // Point strictly on circle -> single tangent line
    const onTan = evalGeom('Tangent(pOn, cBase)', scope);
    expect(onTan).toBeTruthy();

    // Point strictly inside circle -> null
    expect(evalGeom('Tangent(pCenter, cBase)', scope)).toBeNull();

    // Degenerate zero-radius circle -> null
    expect(evalGeom('Tangent(pCenter, cZero)', scope)).toBeNull();

    // Circle-circle tangents: equal disjoint, unequal disjoint, external tangent, overlap, nested
    expect(evalGeom('Tangent(cLeft2, cRight2)', scope) as unknown[]).toHaveLength(4);
    expect(evalGeom('Tangent(cLeft1, cRight3)', scope) as unknown[]).toHaveLength(4);
    expect((evalGeom('Tangent(c0_2, c5_3)', scope) as unknown[]).length).toBeGreaterThanOrEqual(3);
    expect(evalGeom('Tangent(cBase, c4_3)', scope) as unknown[]).toHaveLength(2);
    expect(evalGeom('Tangent(c0_5, c1_2)', scope)).toBeNull();
  });

  it('handles Perpendicular, Parallel, AngleBisector variants and PointOn binding', () => {
    const scope = {
      lineH: { px: 0, py: 0, dx: 4, dy: 0 },
      seg1: { x1: 0, y1: 0, x2: 4, y2: 2 },
      pt: { x: 2, y: 3 },
      pt05: { x: 0, y: 5 },
      pA: { x: 1, y: 0 },
      pB: { x: 0, y: 0 },
      pC: { x: 0, y: 1 },
      pNeg: { x: -1, y: 0 },
      lineZero: { px: 0, py: 0, dx: 0, dy: 0 },
      c: { cx: 0, cy: 0, r: 4 },
      segH: { x1: 0, y1: 0, x2: 10, y2: 0 },
      ell: { cx: 0, cy: 0, rx: 4, ry: 2 },
      curveT: { fnParametric: (t: number) => ({ x: t, y: t * t }) },
    };

    expect(evalGeom('Perpendicular(lineH, pt)', scope)).toBeTruthy();
    expect(evalGeom('Perpendicular(pt, seg1)', scope)).toBeTruthy();
    expect(evalGeom('Parallel(lineH, pt05)', scope)).toBeTruthy();
    expect(evalGeom('Parallel(pt05, lineH)', scope)).toBeTruthy();

    expect(evalGeom('AngleBisector(pA, pB, pC)', scope)).toBeTruthy();
    expect(evalGeom('AngleBisector(pB, pB, pA)', scope)).toBeNull();
    expect(evalGeom('AngleBisector(pNeg, pB, pA)', scope)).toBeTruthy();
    expect(evalGeom('AngleBisector(lineZero, lineH)', scope)).toBeNull();

    const pOnCircle = evalGeom('PointOn(c, 3, 2)', scope) as { x: number; y: number };
    expect(Math.hypot(pOnCircle.x, pOnCircle.y)).toBeCloseTo(4, 3);

    const pOn2Args = evalGeom('PointOn(segH, 0)', scope) as { x: number; y: number };
    expect(pOn2Args).toEqual({ x: 0, y: 0 });

    const pOnEll = evalGeom('PointOn(ell, 2, 0)', scope) as { x: number; y: number };
    expect(Math.abs(pOnEll.x)).toBeGreaterThan(0);

    const ptParam = evalGeom('PointOn(curveT, 2, 1)', scope) as { x: number; y: number };
    expect(ptParam).toBeTruthy();
  });

  it('handles PhysicsNode with explicit true symbol and PhysicsCloth valid default call', () => {
    const physNode = evalGeom('PhysicsNode("Anchor", 1, 2, true)') as {
      id: string;
      pinned: boolean;
    };
    expect(physNode.id).toBe('Anchor');
    expect(physNode.pinned).toBe(true);

    // Invalid PhysicsNode false + missing pinned + Circle bad args + Parallel bad line
    const physFalse = evalGeom('PhysicsNode("Loose", 1, 2, false)') as { pinned: boolean };
    expect(physFalse.pinned).toBe(false);
    expect(evalGeom('Circle(badA, badB, badC)', { badA: 'bad', badB: null, badC: {} })).toBeNull();
    expect(evalGeom('Circle(pOrigin, badVal)', { pOrigin: [0, 0], badVal: 'bad' })).toBeNull();
    expect(
      evalGeom('Parallel(badLine, pt)', { badLine: { px: 1 }, pt: { x: 0, y: 0 } })
    ).toBeNull();

    // Parametric tuple variants (`u`, `theta`, `t`), PointOn zero circle/conic saddle/array/ellipse/invalid
    expect(compileExpression('(cos(theta), sin(theta))', {})?.type).toBe('parametric');
    expect(compileExpression('(u, u^2)', {})?.type).toBe('parametric');
    const ptZeroR = evalGeom('PointOn(cz, 0, 0)', { cz: { cx: 0, cy: 0, r: 0 } }) as {
      x: number;
      y: number;
    };
    expect(ptZeroR).toEqual({ x: 0, y: 0 });
    const ptSaddle = evalGeom('PointOn(cs, 0, 0)', {
      cs: { a: 1, b: 0, c: -1, d: 0, e: 0, f: 0 },
    }) as { x: number; y: number };
    expect(ptSaddle).toEqual({ x: 0, y: 0 });
    expect(evalGeom('PointOn(cArr, 1, 0)', { cArr: [{ cx: 0, cy: 0, r: 2 }] })).toEqual({
      x: 2,
      y: 0,
    });
    expect(evalGeom('PointOn(badObj, 1, 2)', { badObj: { foo: 1 } })).toEqual({ x: 1, y: 2 });
    expect(evalGeom('PhysicsCloth(0, 0, 2, 2, 1)')).toBeDefined();

    // Intersect edge cases: degenerate zero line, bad obj, 0-norm conic, 3-arg Tangent bounds
    expect(
      evalGeom('Intersect(lZero, c0)', { lZero: { a: 0, b: 0, c: 1 }, c0: { cx: 0, cy: 0, r: 2 } })
    ).toBeNull();
    expect(
      evalGeom('Intersect(cZ1, cZ2)', {
        cZ1: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 1 },
        cZ2: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 1 },
      })
    ).toBeNull();
    expect(evalGeom('Tangent(badO, c0)', { badO: null, c0: { cx: 0, cy: 0, r: 2 } })).toBeNull();
    // Conic point strictly inside & parabola axis parallel (`|Qa| <= 1e-10`)
    expect(
      evalGeom('Tangent(pCenter, par)', {
        pCenter: { x: 0, y: 0 },
        par: { a: 0, b: 0, c: 0, d: 0, e: 0, f: -1 },
      })
    ).toBeNull();
    expect(
      evalGeom('Tangent(pOn, c0, 2)', { pOn: { x: 2, y: 0 }, c0: { cx: 0, cy: 0, r: 2 } })
    ).toBeNull();
    expect(
      evalGeom('Tangent(cL, cR, 9)', {
        cL: { cx: -5, cy: 0, r: 1 },
        cR: { cx: 5, cy: 0, r: 1 },
      })
    ).toBeNull();

    // Additional edge cases: incomplete ray/conic objects, non-true pinned arg, degenerate conic norms,
    // hyperbola 1-tangent asymptote point, inside conic (0 tangents), parallel tangent Qa=0/Qb=0
    expect(evalGeom('PhysicsNode(p1, 0, 0, flag)', { flag: false })).toMatchObject({
      pinned: false,
    });
    expect(evalGeom('Conic(p0, p0, p0, p0, p0)', { p0: { x: 0, y: 0 } })).toBeDefined();
    expect(
      evalGeom('Intersect(badRay, lBase)', {
        badRay: { px: 1 },
        lBase: { a: 0, b: 1, c: 0 },
      })
    ).toBeNull();
    expect(
      evalGeom('Intersect(badCirc, c0, badRef)', {
        badCirc: { cx: 0, cy: 0 },
        c0: { cx: 0, cy: 0, r: 2 },
        badRef: null,
      })
    ).toBeNull();
    expect(
      evalGeom('Intersect(zeroCon, elReal)', {
        zeroCon: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 },
        elReal: { a: 1, b: 0, c: 2, d: 0, e: 0, f: -2 },
      })
    ).toBeDefined();
    expect(
      evalGeom('Intersect(elReal, zeroCon)', {
        zeroCon: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 },
        elReal: { a: 1, b: 0, c: 2, d: 0, e: 0, f: -2 },
      })
    ).toBeDefined();
    expect(evalGeom('PointOn(badCirc, 1, 2)', { badCirc: { cx: 0, cy: 0 } })).toEqual({
      x: 1,
      y: 2,
    });
    expect(
      evalGeom('Tangent(pOrig, circCon)', {
        pOrig: { x: 0, y: 0 },
        circCon: { a: 1, b: 0, c: 1, d: 0, e: 0, f: -4 },
      })
    ).toBeNull();
    expect(
      evalGeom('Tangent(pMicro, circMicro)', {
        pMicro: { x: 0.25, y: 0 },
        circMicro: { cx: 0, cy: 0, r: 1e-5 },
      })
    ).toMatchObject({ px: 0.25, py: 0 });
    expect(
      evalGeom('Tangent(hLine, degPar)', {
        hLine: { a: 0, b: 1, c: 0 },
        degPar: { a: 0, b: 0, c: 1, d: 0, e: 0, f: -1 },
      })
    ).toBeNull();
    expect(
      evalGeom('Tangent(vLine, degPar)', {
        vLine: { a: 1, b: 0, c: 0 },
        degPar: { a: 0, b: 0, c: 1, d: 0, e: 0, f: -1 },
      })
    ).toBeNull();
    expect(
      evalGeom('Tangent(c0, badArg)', { c0: { cx: 0, cy: 0, r: 2 }, badArg: null })
    ).toBeNull();
    expect(evalGeom('PhysicsLink(1 + 2, 3 + 4, 5)')).toEqual({
      nodeA: '',
      nodeB: '',
      length: 5,
    });

    // Parametric tuples directly via compileGeometry (`u`, `theta`), inside conic 0 tangents,
    // incomplete PointOn expression, empty Voronoi(), tangent circle-ellipse, and partial conic object
    expect(compileGeometry('(theta, 2 * theta)', undefined, new Set())?.type).toBe('parametric');
    expect(compileGeometry('(u, 2 * u)', undefined, new Set())?.type).toBe('parametric');
    expect(compileGeometry('PointOn(A, 1, 2) + 1', undefined, new Set(['A']))).toBeNull();
    expect(compileGeometry('Voronoi()', undefined, new Set())).toBeNull();
    expect(
      evalGeom('Tangent(pInOffCenter, c2)', {
        pInOffCenter: { x: 0.5, y: 0 },
        c2: { cx: 0, cy: 0, r: 2 },
      })
    ).toBeNull();
    expect(
      evalGeom('Intersect(cTan, elTan)', {
        cTan: { cx: 0, cy: 0, r: 2 },
        elTan: { cx: 0, cy: 0, rx: 2, ry: 3 },
      })
    ).toBeDefined();
    expect(
      evalGeom('Intersect(hybridCon, elTan)', {
        hybridCon: { a: 1, b: 0, c: 2, d: 0, e: 0, f: -2, cx: 0, cy: 0, rx: 2 },
        elTan: { cx: 0, cy: 0, rx: 2, ry: 3 },
      })
    ).toBeDefined();
  });
});
