import { describe, it, expect } from 'vitest';
import { matrix } from 'mathjs';
import { compileExpression } from '../../../src/core/math/evaluator';
import { compileGeometry } from '../../../src/core/math/geometryCompiler';
import type { EvaluationScope, PhysicsItem } from '../../../src/core/types';

describe('Geometry Compiler', () => {
  describe('Point constructor', () => {
    it('should compile simple point coordinates as draggable', () => {
      const compiled = compileExpression('(3, 4)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('point');
      expect(compiled!.isDraggable).toBe(true);
      expect(compiled!.pointData).toBeDefined();

      const pt = compiled!.pointData!({});
      expect(pt).toEqual({ x: 3, y: 4 });
    });

    it('should compile point with variable dependencies as non-draggable', () => {
      const compiled = compileExpression('(a, b * 2)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('point');
      expect(compiled!.isDraggable).toBe(false);

      const scope = { a: 5, b: 3 };
      const pt = compiled!.pointData!(scope);
      expect(pt).toEqual({ x: 5, y: 6 });
    });

    it('should compile parametric points depending on variable t', () => {
      const compiled = compileExpression('(cos(t), sin(t))');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('parametric');
      expect(compiled!.fnParametric).toBeDefined();

      const pt1 = compiled!.fnParametric!(0, {});
      expect(pt1.x).toBeCloseTo(1);
      expect(pt1.y).toBeCloseTo(0);
    });
  });

  describe('Segment constructor', () => {
    it('should compile Segment from points in scope', () => {
      const compiled = compileExpression('Segment(A_1, B_1)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('segment');
      expect(compiled!.segmentData).toBeDefined();

      const scope = {
        A_1: { x: 1, y: 2 },
        B_1: { x: 5, y: 8 },
      };
      const seg = compiled!.segmentData!(scope);
      expect(seg).toEqual({ x1: 1, y1: 2, x2: 5, y2: 8 });
    });

    it('should handle missing points by returning null or throwing', () => {
      const compiled = compileExpression('Segment(A, B)');
      const scope = { A: { x: 1, y: 2 } }; // Missing B

      try {
        const seg = compiled!.segmentData!(scope);
        if (seg)
          expect(seg.x1).toBeNaN(); // Alternatively expect seg to be null
        else expect(seg).toBeNull();
      } catch (e: unknown) {
        expect(e).toBeDefined();
      }
    });
  });

  describe('Circle constructors', () => {
    it('should compile Circle with center and scalar radius', () => {
      const compiled = compileExpression('Circle(A_1, 5)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('circle');

      const scope = { A_1: [10, 20] };
      const circle = compiled!.circleData!(scope);
      expect(circle).toEqual({ cx: 10, cy: 20, r: 5 });
    });

    it('should compile Circle with center and point on boundary', () => {
      const compiled = compileExpression('Circle(A_1, B_1)');
      const scope = { A_1: [0, 0], B_1: [3, 4] };
      const circle = compiled!.circleData!(scope);
      expect(circle!.cx).toBe(0);
      expect(circle!.cy).toBe(0);
      expect(circle!.r).toBeCloseTo(5);
    });

    it('should compile Circle through three non-collinear points', () => {
      const compiled = compileExpression('Circle(A_1, B_1, C_1)');
      const scope = { A_1: [0, 1], B_1: [1, 0], C_1: [2, 1] };
      const circle = compiled!.circleData!(scope);
      expect(circle!.cx).toBeCloseTo(1);
      expect(circle!.cy).toBeCloseTo(1);
      expect(circle!.r).toBeCloseTo(1);
    });
  });

  describe('Polygon constructor', () => {
    it('should compile Polygon with variable points', () => {
      const compiled = compileExpression('Polygon(A, B, C)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('polygon');

      const scope = {
        A: [0, 0],
        B: [10, 0],
        C: [5, 10],
      };
      const poly = compiled!.polygonData!(scope)!;
      expect(poly.length).toBe(3);
      expect(poly[0]).toEqual({ x: 0, y: 0 });
      expect(poly[1]).toEqual({ x: 10, y: 0 });
    });
  });

  describe('Midpoints & Intersects', () => {
    it('should compile Midpoint of two points', () => {
      const compiled = compileExpression('Midpoint(A_1, B_1)');
      expect(compiled!.type).toBe('point');

      const scope = { A_1: [2, 4], B_1: [6, 12] };
      expect(compiled!.pointData!(scope)).toEqual({ x: 4, y: 8 });
    });

    it('should compile Midpoint of a segment', () => {
      const compiled = compileExpression('Midpoint(seg1)');
      const scope = { seg1: { x1: 2, y1: 4, x2: 6, y2: 12 } };
      expect(compiled!.pointData!(scope)).toEqual({ x: 4, y: 8 });
    });

    it('should compile Intersection of two lines', () => {
      const compiled = compileExpression('Intersect(L1, L2)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('point');
      expect(compiled!.isDraggable).toBe(false);

      // L1: y = x (implicit: -x + y = 0 => a=-1, b=1, c=0)
      // L2: y = -x + 2 (implicit: x + y - 2 = 0 => a=1, b=1, c=-2)
      const scope = {
        L1: { a: -1, b: 1, c: 0 },
        L2: { a: 1, b: 1, c: -2 },
      };
      const pt = compiled!.pointData!(scope) as { x: number; y: number };
      // Intersection is (1, 1)
      expect(pt.x).toBeCloseTo(1);
      expect(pt.y).toBeCloseTo(1);
    });
  });

  describe('Line constructions', () => {
    it('should compile a Line between two points', () => {
      const compiled = compileExpression('Line(A_1, B_1)');
      const scope = { A_1: [1, 2], B_1: [4, 6] };
      expect(compiled!.lineData!(scope)).toEqual({ px: 1, py: 2, dx: 3, dy: 4 });
    });

    it('should compile a Line parallel to an existing line through a point', () => {
      const compiled = compileExpression('Parallel(pt1, originalLine1)');
      const scope = { pt1: [5, 5], originalLine1: { px: 0, py: 0, dx: 2, dy: 1 } };
      expect(compiled!.lineData!(scope)).toEqual({ px: 5, py: 5, dx: 2, dy: 1 });
    });

    it('should compile a Line perpendicular to an existing line through a point', () => {
      const compiled = compileExpression('Perpendicular(pt1, originalLine1)');
      const scope = { pt1: [2, 3], originalLine1: { px: 0, py: 0, dx: 3, dy: 4 } };
      expect(compiled!.lineData!(scope)).toEqual({ px: 2, py: 3, dx: -4, dy: 3 });
    });

    it('should compile Perpendicular Bisector between two points', () => {
      const compiled = compileExpression('PerpendicularBisector(A_1, B_1)');
      const scope = { A_1: [0, 0], B_1: [6, 8] };
      const line = compiled!.lineData!(scope) as { px: number; py: number; dx: number; dy: number };
      expect(line.px).toBe(3);
      expect(line.py).toBe(4);
      expect(line.dx).toBe(-8);
      expect(line.dy).toBe(6);
    });

    it('should compile Angle Bisectors of two intersecting lines', () => {
      const compiled = compileExpression('AngleBisector(l1, l2)');
      const scope = { l1: { a: 1, b: 0, c: 0 }, l2: { a: 0, b: 1, c: 0 } };
      const bisectors = compiled!.lineData!(scope) as Array<{ a: number; b: number; c: number }>;
      expect(bisectors.length).toBe(2);
      expect(bisectors[0]).toEqual({ a: 1, b: -1, c: 0 });
      expect(bisectors[1]).toEqual({ a: 1, b: 1, c: 0 });
    });
  });

  describe('Analytical Tangents', () => {
    it('should solve tangents from a point to a circle', () => {
      const compiled = compileExpression('Tangent(pt1, circ1)');
      const scope = { pt1: [5, 0], circ1: { cx: 0, cy: 0, r: 3 } };
      const tangents = compiled!.lineData!(scope) as Array<{ px: number }>;
      expect(tangents.length).toBe(2);
      expect(tangents[0].px).toBe(5);
    });

    it('should solve tangents from a point to an ellipse', () => {
      const compiled = compileExpression('Tangent(pt1, ell1)');
      const scope = { pt1: [5, 0], ell1: { cx: 0, cy: 0, rx: 4, ry: 2 } };
      const tangents = compiled!.lineData!(scope) as Array<{ px: number }>;
      expect(tangents.length).toBe(2);
      expect(tangents[0].px).toBe(5);
    });

    it('should solve common tangents between two circles', () => {
      const compiled = compileExpression('Tangent(c1, c2)');
      const scope = { c1: { cx: -5, cy: 0, r: 2 }, c2: { cx: 5, cy: 0, r: 2 } };
      const tangents = compiled!.lineData!(scope);
      expect(Array.isArray(tangents) ? tangents.length : 0).toBe(4);
    });
  });

  describe('Conic Solver', () => {
    it('should fit a conic through 5 points and return implicit formula', () => {
      const compiled = compileExpression('Conic(A_1, B_1, C_1, D_1, E_1)');
      const scope: EvaluationScope = {
        A_1: [1, 0],
        B_1: [0, 1],
        C_1: [-1, 0],
        D_1: [0, -1],
        E_1: [Math.sqrt(0.5), Math.sqrt(0.5)],
      };
      expect(compiled!.fnImplicit!(1, 0, scope)).toBeCloseTo(0, 4);
      expect(compiled!.fnImplicit!(0, 1, scope)).toBeCloseTo(0, 4);
    });
  });

  describe('Complex Functions & Physics Compilers', () => {
    it('should compile Label with string extraction', () => {
      const compiled = compileExpression('Label(3, 4, "Hello")');
      expect(compiled!.type).toBe('label');
      const data = compiled!.labelData!({});
      expect(data).toEqual({ x: 3, y: 4, text: 'Hello' });
    });

    it('should compile PhysicsNode correctly', () => {
      const compiled = compileExpression('PhysicsNode("N1", 10, 20, true)');
      expect(compiled!.type).toBe('physicsNode');
      const data = compiled!.physicsData!({});
      expect(data).toEqual({ id: 'N1', x: 10, y: 20, pinned: true });
    });

    it('should compile PhysicsLink correctly', () => {
      const compiled = compileExpression('PhysicsLink("N1", "N2", 50)');
      expect(compiled!.type).toBe('physicsLink');
      const data = compiled!.physicsData!({});
      expect(data).toEqual({ nodeA: 'N1', nodeB: 'N2', length: 50 });
    });

    it('should compile VectorField and evaluate vectors', () => {
      const compiled = compileExpression('VectorField(-y, x)');
      expect(compiled!.type).toBe('vectorField');
      const vector = compiled!.vectorData!(3, 4, {});
      expect(vector).toEqual({ dx: -4, dy: 3 });
    });

    it('should compile ODE parameters', () => {
      const compiled = compileExpression('ODE(-y, x)');
      expect(compiled!.type).toBe('vectorField');
      const vector = compiled!.vectorData!(3, 4, {});
      expect(vector).toEqual({ dx: -4, dy: 3 });
    });

    it('should compile Fourier array sequences', () => {
      const compiled = compileExpression('Fourier(x_1, y_1)');
      expect(compiled!.type).toBe('fourier');
      expect(compiled!.isTraced).toBe(true);
      const scope = { x_1: [1, 2], y_1: [3, 4] };
      const data = compiled!.dataFn!(scope);
      expect(data).toEqual([
        { x: 1, y: 3 },
        { x: 2, y: 4 },
      ]);
    });

    it('should compile Voronoi/Delaunay array sequences', () => {
      const vor = compileExpression('Voronoi(x_1, y_1)');
      expect(vor!.type).toBe('voronoi');
      const scope = { x_1: [1, 2], y_1: [3, 4] };
      expect(vor!.dataFn!(scope)).toEqual([
        { x: 1, y: 3 },
        { x: 2, y: 4 },
      ]);

      const del = compileExpression('Delaunay(x_1, y_1)');
      expect(del!.type).toBe('delaunay');
      expect(del!.dataFn!(scope)).toEqual([
        { x: 1, y: 3 },
        { x: 2, y: 4 },
      ]);
    });

    it('covers VectorField macros/errors, PointOn curve projections, parametric tuples, Fourier/Transform Matrix, and Polygon/Cloth/Conic edges', () => {
      // VectorField with macros and invalid AST catch
      const vf = compileGeometry('VectorField(k * x, -y)', undefined, new Set(), { k: '2' });
      expect(vf?.vectorData?.(3, 4, {})).toEqual({ dx: 6, dy: -4 });
      expect(compileGeometry('VectorField(*, y)', undefined, new Set())).toBeNull();

      // PointOn across all curve types: parametric line, implicit line, degenerate line, segment, degenerate segment, circle, ellipse, conic, fn, fallback
      const po = compileGeometry('PointOn(C, px, py)', undefined, new Set());
      expect(po?.pointData?.({ C: { px: 0, py: 0, dx: 1, dy: 0 }, px: 3, py: 5 })).toEqual({
        x: 3,
        y: 0,
      });
      expect(po?.pointData?.({ C: { px: 1, py: 2, dx: 0, dy: 0 }, px: 3, py: 5 })).toEqual({
        x: 1,
        y: 2,
      });
      expect(po?.pointData?.({ C: { a: 0, b: 1, c: -2 }, px: 4, py: 0 })).toEqual({ x: 4, y: 2 });
      expect(po?.pointData?.({ C: { a: 0, b: 0, c: 1 }, px: 4, py: 7 })).toEqual({ x: 4, y: 7 });
      expect(po?.pointData?.({ C: { x1: 0, y1: 0, x2: 10, y2: 0 }, px: 12, py: 3 })).toEqual({
        x: 10,
        y: 0,
      });
      expect(po?.pointData?.({ C: { x1: 2, y1: 3, x2: 2, y2: 3 }, px: 5, py: 6 })).toEqual({
        x: 2,
        y: 3,
      });
      expect(po?.pointData?.({ C: { cx: 0, cy: 0, r: 5 }, px: 3, py: 4 })).toEqual({ x: 3, y: 4 });
      const elPt = po?.pointData?.({ C: { cx: 0, cy: 0, rx: 4, ry: 2 }, px: 4, py: 0 }) as {
        x: number;
        y: number;
      };
      expect(elPt.x).toBeCloseTo(4, 4);
      const conicPt = po?.pointData?.({
        C: { a: 1, b: 0, c: 1, d: 0, e: 0, f: -25 },
        px: 3,
        py: 4,
      }) as { x: number; y: number };
      expect(Math.hypot(conicPt.x, conicPt.y)).toBeCloseTo(5, 3);
      expect(po?.pointData?.({ C: (x: number) => x * 2, px: 3, py: 0 })).toEqual({ x: 3, y: 6 });
      expect(po?.pointData?.({ C: 123, px: 4, py: 5 })).toEqual({ x: 4, y: 5 });

      // Tuple parametric with u / theta / t and invalid tuple fallback
      const tu = compileGeometry('[2*u, 3*u]', undefined, new Set());
      expect(tu?.type).toBe('parametric');
      expect(tu!.fnParametric!(2, {})).toEqual({ x: 4, y: 6 });
      expect(compileGeometry('[a + , b]', undefined, new Set())).toBeNull();

      // Single-arg Fourier Matrix + non-array + error catch
      const fSingle = compileGeometry('Fourier(pts)', undefined, new Set());
      expect(
        fSingle?.dataFn?.({
          pts: matrix([
            [1, 2],
            [3, 4],
          ]),
        })
      ).toEqual([
        [1, 2],
        [3, 4],
      ]);
      expect(fSingle?.dataFn?.({ pts: 99 })).toEqual([99]);
      const fErr = compileGeometry('Fourier(arrA, arrB)', undefined, new Set());
      expect(fErr?.dataFn?.({ arrA: matrix([1, 2]), arrB: matrix([3, 4]) })).toEqual([
        { x: 1, y: 3 },
        { x: 2, y: 4 },
      ]);
      expect(fErr?.dataFn?.({ arrA: 5, arrB: 6 })).toEqual([]);
      const fThrow = compileGeometry('Fourier(throwMe)', undefined, new Set());
      expect(
        fThrow?.dataFn?.({
          get throwMe() {
            throw new Error('bad');
          },
        })
      ).toEqual([]);

      // Transform with plain array and MathJS matrix
      const tr = compileGeometry('Transform(M)', undefined, new Set());
      expect(
        tr?.transformExecute?.({
          M: matrix([
            [2, 0],
            [0, 3],
          ]),
        })
      ).toEqual([
        [2, 0],
        [0, 3],
      ]);
      expect(
        tr?.transformExecute?.({
          M: [
            [1, 0],
            [0, 1],
          ],
        })
      ).toEqual([
        [1, 0],
        [0, 1],
      ]);
      expect(tr?.transformExecute?.({ M: 42 })).toBeNull();

      // Polygon & Label & PhysicsCloth
      const poly = compileGeometry('Polygon([0,0], A, [1,1])', undefined, new Set());
      expect(poly?.polygonData?.({ A: matrix([2, 0]) })).toEqual([
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 1, y: 1 },
      ]);
      const lbl = compileGeometry('Label(x0, 2, symLabel)', undefined, new Set());
      expect(lbl?.labelData?.({ x0: 1 })).toEqual({ x: 1, y: 2, text: 'symLabel' });
      expect(lbl?.labelData?.({ x0: 'bad' })).toBeNull();

      const cloth = compileGeometry('PhysicsCloth(0, 10, 2, 2, 1, 0, 0)', undefined, new Set());
      const items = cloth?.physicsData?.({}) as PhysicsItem[];
      expect(Array.isArray(items)).toBe(true);
      expect(items.some((it) => it.id === 'cloth_0_0' && it.pinned)).toBe(true);
      expect(items.some((it) => it.nodeA === 'cloth_1_1' && it.nodeB === 'cloth_0_1')).toBe(true);

      // Mixed point + tangent line Conic and invalid <5 conic arguments
      const mixedConic = compileGeometry(
        'Conic(A, B, C, L1, L2)',
        undefined,
        new Set()
      ) as unknown as {
        conicData?: (s: EvaluationScope) => unknown;
        fnImplicit?: (x: number, y: number, s: EvaluationScope) => number;
      };
      const mixedScope: EvaluationScope = {
        A: [1, 0],
        B: [0, 1],
        C: [-1, 0],
        L1: { px: 0, py: -1, dx: 1, dy: 0 }, // y = -1 tangent to unit circle
        L2: { a: 1, b: 0, c: -1 }, // x = 1 tangent
      };
      const cd = mixedConic.conicData?.(mixedScope);
      expect(cd).not.toBeNull();
      expect(typeof mixedConic.fnImplicit!(0, 0, { __conic_cache: cd })).toBe('number');
      expect(mixedConic.conicData?.({ A: 1, B: 2, C: 3, L1: 4, L2: 5 })).toBeNull();
      expect(mixedConic.fnImplicit!(0, 0, { A: 1, B: 2, C: 3, L1: 4, L2: 5 })).toBeNaN();
    });

    it('covers constructions: Midpoint, Parallel, Perpendicular, Bisectors, Ellipse, Tangents, and Intersections', () => {
      // Segment & Circle invalid/collinear/3-pt
      const seg = compileGeometry('Segment(A, B)', undefined, new Set());
      expect(seg?.segmentData?.({ A: { x: 1, y: 2 }, B: null })).toBeNull();
      const c3 = compileGeometry('Circle(A, B, C)', undefined, new Set());
      expect(c3?.circleData?.({ A: [0, 0], B: [1, 0], C: [2, 0] })).toBeNull(); // collinear
      const c2r = compileGeometry('Circle(A, rVal)', undefined, new Set());
      expect(c2r?.circleData?.({ A: [0, 0], rVal: -2 })).toEqual({ cx: 0, cy: 0, r: -2 });
      expect(c2r?.circleData?.({ A: null, rVal: 5 })).toBeNull();
      expect(c2r?.circleData?.({ A: [0, 0], rVal: [3, 4] })).toEqual({ cx: 0, cy: 0, r: 5 });

      // Midpoint 1-arg invalid, Parallel/Perp swapped args & implicit lines, PerpBisector 1-arg & invalid
      const mid1 = compileGeometry('Midpoint(S)', undefined, new Set());
      expect(mid1?.pointData?.({ S: { x1: 0, y1: 0, x2: 4, y2: 6 } })).toEqual({ x: 2, y: 3 });
      expect(mid1?.pointData?.({ S: null })).toEqual({ x: NaN, y: NaN });

      const par = compileGeometry('Parallel(P, L)', undefined, new Set());
      expect(par?.lineData?.({ P: [2, 3], L: [{ a: 1, b: -1, c: 5 }] })).toEqual({
        a: 1,
        b: -1,
        c: 1,
      });
      expect(par?.lineData?.({ P: [2, 3], L: [{ px: 0, py: 0, dx: 2, dy: 1 }] })).toEqual({
        px: 2,
        py: 3,
        dx: 2,
        dy: 1,
      });
      expect(par?.lineData?.({ P: null, L: null })).toBeNull();

      const perp = compileGeometry('Perpendicular(P, L)', undefined, new Set());
      const perpLine = perp?.lineData?.({ P: [1, 2], L: { x1: 0, y1: 0, x2: 3, y2: 0 } }) as {
        px: number;
        py: number;
        dx: number;
        dy: number;
      };
      expect(perpLine.px).toBe(1);
      expect(perpLine.py).toBe(2);
      expect(perpLine.dx).toBeCloseTo(0);
      expect(perpLine.dy).toBe(3);
      expect(perp?.lineData?.({ P: [1, 2], L: { a: 2, b: 1, c: 0 } })).toEqual({
        a: 1,
        b: -2,
        c: 3,
      });
      expect(perp?.lineData?.({ P: null, L: null })).toBeNull();

      const pb = compileGeometry('PerpendicularBisector(S)', undefined, new Set());
      expect(pb?.lineData?.({ S: { x1: 0, y1: 0, x2: 4, y2: 0 } })).toEqual({
        px: 2,
        py: 0,
        dx: -0,
        dy: 4,
      });
      expect(pb?.lineData?.({ S: null })).toBeNull();

      // AngleBisector 2-line and 3-point opposite rays
      const ab2 = compileGeometry('AngleBisector(L1, L2)', undefined, new Set());
      const bisLines = ab2?.lineData?.({ L1: { a: 1, b: 0, c: 0 }, L2: { a: 0, b: 1, c: 0 } });
      expect(Array.isArray(bisLines)).toBe(true);
      const ab3 = compileGeometry('AngleBisector(A, B, C)', undefined, new Set());
      expect(ab3?.lineData?.({ A: [1, 0], B: [0, 0], C: [-1, 0] })).toEqual({
        px: 0,
        py: 0,
        dx: -0,
        dy: 1,
      });
      expect(ab3?.lineData?.({ A: [0, 0], B: [0, 0], C: [1, 0] })).toBeNull();

      // Ellipse valid and invalid
      const el = compileGeometry('Ellipse(F1, F2, a)', undefined, new Set());
      expect(el?.ellipseData?.({ F1: [-3, 0], F2: [3, 0], a: 5 })).toEqual({
        cx: 0,
        cy: 0,
        rx: 5,
        ry: 4,
      });
      expect(el?.ellipseData?.({ F1: [0, 0], F2: null, a: 'bad' })).toBeNull();

      // Tangent: 2-arg & 3-arg (point-on-conic, vertical/horizontal line-conic 1 or 2 tangents, circle-circle)
      const tan2 = compileGeometry('Tangent(O1, O2)', undefined, new Set());
      const vTan = tan2?.lineData?.({ O1: { a: 0, b: 1, c: 0 }, O2: { cx: 0, cy: 0, r: 2 } });
      expect(Array.isArray(vTan)).toBe(true);
      const hTan = tan2?.lineData?.({ O1: { a: 1, b: 0, c: 0 }, O2: { cx: 0, cy: 0, r: 2 } });
      expect(Array.isArray(hTan)).toBe(true);
      // Parabolas y = x^2 (parallel to y=0) and x = y^2 (parallel to x=0) single tangent branches (Qa=0)
      const paraTanH = tan2?.lineData?.({
        O1: { a: 1, b: 0, c: 0, d: 0, e: -1, f: 0 },
        O2: { a: 0, b: 1, c: 0 },
      }) as { a: number; b: number; c: number };
      expect(paraTanH.a).toBeCloseTo(0);
      expect(paraTanH.b).toBe(1);
      expect(paraTanH.c).toBeCloseTo(0);
      const paraTanV = tan2?.lineData?.({
        O1: { a: 0, b: 0, c: 1, d: -1, e: 0, f: 0 },
        O2: { a: 1, b: 0, c: 0 },
      }) as { a: number; b: number; c: number };
      expect(paraTanV.a).toBe(1);
      expect(paraTanV.b).toBeCloseTo(0);
      expect(paraTanV.c).toBeCloseTo(0);
      expect(
        tan2?.lineData?.({ O1: { cx: 0, cy: 0, r: 5 }, O2: { cx: 0, cy: 0, r: 1 } })
      ).toBeNull();

      const tan3 = compileGeometry('Tangent(O1, O2, idx)', undefined, new Set());
      expect(tan3?.lineData?.({ O1: [1, 0], O2: { cx: 0, cy: 0, r: 1 }, idx: 1 })).not.toBeNull();
      expect(tan3?.lineData?.({ O1: [1, 0], O2: { cx: 0, cy: 0, r: 1 }, idx: 2 })).toBeNull();
      expect(tan3?.lineData?.({ O1: [0, 0], O2: { cx: 0, cy: 0, r: 1 }, idx: 1 })).toBeNull();

      // Intersect across parallel lines, vertical line-circle, concentric circles, ellipse-circle, generic conic-conic, and 3-arg ref point
      const ix3 = compileGeometry('Intersect(O1, O2, Ref)', undefined, new Set());
      const ix2 = compileGeometry('Intersect(O1, O2)', undefined, new Set());
      expect(ix2?.pointData?.({ O1: { a: 1, b: 0, c: -1 }, O2: { a: 1, b: 0, c: -2 } })).toBeNull();
      expect(
        ix2?.pointData?.({ O1: { a: 1, b: 0, c: 0 }, O2: { cx: 0, cy: 0, r: 5 } })
      ).toHaveLength(2);
      const selPt = ix3?.pointData?.({
        O1: { a: 1, b: 0, c: 0 },
        O2: { cx: 0, cy: 0, r: 5 },
        Ref: [0, 4],
      }) as { x: number; y: number };
      expect(selPt.x).toBeCloseTo(0);
      expect(selPt.y).toBe(5);
      expect(
        ix2?.pointData?.({ O1: { cx: 0, cy: 0, r: 1 }, O2: { cx: 0, cy: 0, r: 3 } })
      ).toBeNull();
      // Ellipse vs circle (parametric vs implicit)
      const elCircIx = ix2?.pointData?.({
        O1: { cx: 0, cy: 0, rx: 4, ry: 2 },
        O2: { a: 1, b: 0, c: 1, d: 0, e: 0, f: -9 },
      }) as { x: number; y: number }[];
      expect(elCircIx.length).toBeGreaterThanOrEqual(4);
      // Generic implicit conic vs conic
      const conConIx = ix2?.pointData?.({
        O1: { a: 1, b: 0, c: 0, d: 0, e: -1, f: 0 }, // y = x^2
        O2: { a: 0, b: 0, c: 1, d: -1, e: 0, f: 0 }, // x = y^2
      }) as { x: number; y: number }[];
      expect(conConIx.length).toBeGreaterThanOrEqual(2);
    });
  });
});
