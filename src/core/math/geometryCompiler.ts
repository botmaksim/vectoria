/**
 * @file geometryCompiler.ts
 * @brief Parses and compiles geometric constructions, vector fields, data plots, and physics descriptors.
 * @details Supports points, segments, lines, circles, ellipses, general conics, tangents, intersections, transformations, Fourier/Voronoi/Delaunay pipelines, Verlet physics primitives, and ODE vector fields.
 */

import type {
  CompiledAstCode,
  CompiledEquationData,
  ConicCoeffs,
  CustomFunctionMap,
  EvaluationScope,
  LineGeometry,
  LineImplicit,
  MathAstNode,
  PhysicsItem,
  Point2D,
  RawGeometryLike,
} from '../types';
import { Logger } from '../../utils/logger';
import { extractVars, getAstFnName, hasSymbol, parseAst, substituteMacros } from './transformers';

/**
 * @brief Evaluates the scalar quadratic form f(x, y) = ax^2 + bxy + cy^2 + dx + ey + f.
 * @param conic General conic coefficients.
 * @param x Horizontal coordinate.
 * @param y Vertical coordinate.
 * @returns Algebraic residual of the conic equation at (x, y).
 */
function evaluateConic(conic: ConicCoeffs, x: number, y: number): number {
  return conic.a * x * x + conic.b * x * y + conic.c * y * y + conic.d * x + conic.e * y + conic.f;
}

/**
 * @brief Computes the determinant of a square numeric matrix recursively via Laplace expansion.
 * @param m Square matrix of numbers.
 * @returns Determinant value.
 */
function determinant(m: number[][]): number {
  const n = m.length;
  if (n === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
  let det = 0;
  for (let j = 0; j < n; j++) {
    const sub: number[][] = [];
    for (let i = 1; i < n; i++) {
      const row: number[] = [];
      for (let k = 0; k < n; k++) {
        if (k !== j) row.push(m[i][k]);
      }
      sub.push(row);
    }
    det += (j % 2 === 0 ? 1 : -1) * m[0][j] * determinant(sub);
  }
  return det;
}

/**
 * @brief Normalizes a point-like value (Point2D, [x, y], MathJS Matrix, or array of points) into {x, y}.
 * @param val Raw evaluated object or array.
 * @returns Normalized Point2D or null if not a valid point.
 */
function parsePt(val: unknown): Point2D | null {
  let target: unknown = val;
  if (
    target &&
    typeof target === 'object' &&
    'toArray' in target &&
    typeof (target as RawGeometryLike).toArray === 'function'
  ) {
    target = (target as Required<Pick<RawGeometryLike, 'toArray'>>).toArray();
  }
  if (Array.isArray(target)) {
    const first = target[0] as RawGeometryLike | number | undefined;
    if (
      first &&
      typeof first === 'object' &&
      typeof first.x === 'number' &&
      typeof first.y === 'number'
    ) {
      return { x: first.x, y: first.y };
    }
    if (typeof target[0] === 'number' && typeof target[1] === 'number') {
      return { x: target[0], y: target[1] };
    }
    return null;
  }
  if (target && typeof target === 'object') {
    const pt = target as RawGeometryLike;
    if (typeof pt.x === 'number' && typeof pt.y === 'number') {
      return { x: pt.x, y: pt.y };
    }
  }
  return null;
}

/**
 * @brief Converts a line or segment object into normalized line descriptor form.
 * @param raw Raw line or segment value from evaluation scope.
 * @returns LineGeometry object or null if unrecognized.
 */
function getLineData(raw: unknown): LineGeometry | null {
  if (!raw) return null;
  const candidate = Array.isArray(raw) && raw.length > 0 ? raw[0] : raw;
  if (!candidate || typeof candidate !== 'object') return null;
  const o = candidate as RawGeometryLike;
  if (
    typeof o.px === 'number' &&
    typeof o.py === 'number' &&
    typeof o.dx === 'number' &&
    typeof o.dy === 'number'
  ) {
    return { px: o.px, py: o.py, dx: o.dx, dy: o.dy };
  }
  if (
    typeof o.x1 === 'number' &&
    typeof o.y1 === 'number' &&
    typeof o.x2 === 'number' &&
    typeof o.y2 === 'number'
  ) {
    return { px: o.x1, py: o.y1, dx: o.x2 - o.x1, dy: o.y2 - o.y1 };
  }
  if (
    typeof o.a === 'number' &&
    typeof o.b === 'number' &&
    typeof o.c === 'number' &&
    typeof o.d !== 'number'
  ) {
    return { a: o.a, b: o.b, c: o.c };
  }
  return null;
}

/**
 * @brief Converts any line or segment object into implicit coefficients ax + by + c = 0.
 * @param raw Raw line or segment descriptor.
 * @returns Implicit line coefficients or null if invalid.
 */
function toImplicitLine(raw: unknown): LineImplicit | null {
  const line = getLineData(raw);
  if (!line) return null;
  if ('a' in line) {
    return { a: line.a, b: line.b, c: line.c };
  }
  const { px, py, dx, dy } = line;
  return {
    a: -dy,
    b: dx,
    c: dy * px - dx * py,
  };
}

/**
 * @brief Converts a circle, axis-aligned ellipse, or general conic into implicit ConicCoeffs.
 * @param raw Circle, ellipse, or general conic descriptor.
 * @returns Implicit conic coefficients or null if unrecognized.
 */
function toImplicitConic(raw: unknown): ConicCoeffs | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as RawGeometryLike;
  if (
    typeof c.a === 'number' &&
    typeof c.b === 'number' &&
    typeof c.c === 'number' &&
    typeof c.d === 'number' &&
    typeof c.e === 'number' &&
    typeof c.f === 'number'
  ) {
    return c as ConicCoeffs;
  }
  if (typeof c.cx === 'number' && typeof c.cy === 'number') {
    if (typeof c.r === 'number') {
      return {
        a: 1,
        b: 0,
        c: 1,
        d: -2 * c.cx,
        e: -2 * c.cy,
        f: c.cx * c.cx + c.cy * c.cy - c.r * c.r,
      };
    }
    if (typeof c.rx === 'number' && typeof c.ry === 'number') {
      const rx2 = c.rx * c.rx;
      const ry2 = c.ry * c.ry;
      return {
        a: ry2,
        b: 0,
        c: rx2,
        d: -2 * c.cx * ry2,
        e: -2 * c.cy * rx2,
        f: c.cx * c.cx * ry2 + c.cy * c.cy * rx2 - rx2 * ry2,
      };
    }
  }
  return null;
}

/**
 * @brief Solves exact quadratic intersection points between an implicit line and an implicit conic.
 * @param line Implicit line coefficients ax + by + c = 0.
 * @param conic General conic coefficients.
 * @returns Array of 0, 1, or 2 intersection points.
 */
function intersectLineWithConic(line: LineImplicit, conic: ConicCoeffs): Point2D[] {
  const pts: Point2D[] = [];
  if (Math.abs(line.b) > Math.abs(line.a)) {
    const m = -line.a / line.b;
    const k = -line.c / line.b;
    const A = conic.a + conic.b * m + conic.c * m * m;
    const B = conic.b * k + 2 * conic.c * m * k + conic.d + conic.e * m;
    const C = conic.c * k * k + conic.e * k + conic.f;
    const delta = B * B - 4 * A * C;
    if (delta >= 0 && Math.abs(A) > 1e-10) {
      const sqrtDelta = Math.sqrt(delta);
      const x1 = (-B + sqrtDelta) / (2 * A);
      pts.push({ x: x1, y: m * x1 + k });
      if (delta > 1e-8) {
        const x2 = (-B - sqrtDelta) / (2 * A);
        pts.push({ x: x2, y: m * x2 + k });
      }
    }
  } else if (Math.abs(line.a) > 1e-10) {
    const m = -line.b / line.a;
    const k = -line.c / line.a;
    const A = conic.c + conic.b * m + conic.a * m * m;
    const B = conic.b * k + 2 * conic.a * m * k + conic.e + conic.d * m;
    const C = conic.a * k * k + conic.d * k + conic.f;
    const delta = B * B - 4 * A * C;
    if (delta >= 0 && Math.abs(A) > 1e-10) {
      const sqrtDelta = Math.sqrt(delta);
      const y1 = (-B + sqrtDelta) / (2 * A);
      pts.push({ x: m * y1 + k, y: y1 });
      if (delta > 1e-8) {
        const y2 = (-B - sqrtDelta) / (2 * A);
        pts.push({ x: m * y2 + k, y: y2 });
      }
    }
  }
  return pts;
}

/**
 * @brief Extracts a constant string identifier from a string, constant, or symbol AST node.
 * @param arg AST node to inspect.
 * @returns Extracted string or empty string if unsupported.
 */
function extractNodeString(arg: MathAstNode): string {
  if (arg.isStringNode || arg.isConstantNode) return String(arg.value);
  if (arg.isSymbolNode) return arg.name as string;
  return '';
}

/**
 * @brief Projects coordinates (px, py) onto the nearest location along a geometric curve or function.
 * @param curve Evaluated target geometry (line, segment, circle, ellipse, conic, or function).
 * @param px Initial horizontal coordinate.
 * @param py Initial vertical coordinate.
 * @returns Projected Point2D lying on the curve (or original coordinates if unsupported).
 */
function projectPointOntoCurve(curve: unknown, px: number, py: number): Point2D {
  const candidate = Array.isArray(curve) && curve.length > 0 ? curve[0] : curve;
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    const geo = candidate as RawGeometryLike;
    if (
      typeof geo.px === 'number' &&
      typeof geo.py === 'number' &&
      typeof geo.dx === 'number' &&
      typeof geo.dy === 'number'
    ) {
      const l2 = geo.dx * geo.dx + geo.dy * geo.dy;
      if (l2 === 0) return { x: geo.px, y: geo.py };
      const t = ((px - geo.px) * geo.dx + (py - geo.py) * geo.dy) / l2;
      return { x: geo.px + t * geo.dx, y: geo.py + t * geo.dy };
    }
    if (
      typeof geo.a === 'number' &&
      typeof geo.b === 'number' &&
      typeof geo.c === 'number' &&
      typeof geo.f !== 'number'
    ) {
      const norm = geo.a * geo.a + geo.b * geo.b;
      if (norm === 0) return { x: px, y: py };
      const dist = (geo.a * px + geo.b * py + geo.c) / norm;
      return { x: px - geo.a * dist, y: py - geo.b * dist };
    }
    if (
      typeof geo.x1 === 'number' &&
      typeof geo.y1 === 'number' &&
      typeof geo.x2 === 'number' &&
      typeof geo.y2 === 'number'
    ) {
      const l2 = (geo.x1 - geo.x2) ** 2 + (geo.y1 - geo.y2) ** 2;
      if (l2 === 0) return { x: geo.x1, y: geo.y1 };
      let t = ((px - geo.x1) * (geo.x2 - geo.x1) + (py - geo.y1) * (geo.y2 - geo.y1)) / l2;
      t = Math.max(0, Math.min(1, t));
      return {
        x: geo.x1 + t * (geo.x2 - geo.x1),
        y: geo.y1 + t * (geo.y2 - geo.y1),
      };
    }

    if (typeof geo.cx === 'number' && typeof geo.cy === 'number') {
      if (typeof geo.r === 'number') {
        const dx = px - geo.cx;
        const dy = py - geo.cy;
        const d = Math.hypot(dx, dy) || 1;
        return { x: geo.cx + (geo.r * dx) / d, y: geo.cy + (geo.r * dy) / d };
      }
      if (typeof geo.rx === 'number' && typeof geo.ry === 'number') {
        const angle = Math.atan2((py - geo.cy) / geo.ry, (px - geo.cx) / geo.rx);
        return {
          x: geo.cx + geo.rx * Math.cos(angle),
          y: geo.cy + geo.ry * Math.sin(angle),
        };
      }
    }

    if (
      typeof geo.a === 'number' &&
      typeof geo.b === 'number' &&
      typeof geo.c === 'number' &&
      typeof geo.d === 'number' &&
      typeof geo.e === 'number' &&
      typeof geo.f === 'number'
    ) {
      let cx = px;
      let cy = py;
      const conic: ConicCoeffs = {
        a: geo.a,
        b: geo.b,
        c: geo.c,
        d: geo.d,
        e: geo.e,
        f: geo.f,
      };
      for (let i = 0; i < 5; i++) {
        const v = evaluateConic(conic, cx, cy);
        const gx = 2 * conic.a * cx + conic.b * cy + conic.d;
        const gy = 2 * conic.c * cy + conic.b * cx + conic.e;
        const gl2 = gx * gx + gy * gy;
        if (gl2 < 1e-10) break;
        cx -= (v * gx) / gl2;
        cy -= (v * gy) / gl2;
      }
      return { x: cx, y: cy };
    }
  }

  if (typeof curve === 'function') {
    const fn = curve as (x: number) => unknown;
    return { x: px, y: Number(fn(px)) };
  }

  return { x: px, y: py };
}

/**
 * @brief Computes all geometric tangent lines for point-conic, line-conic, or circle-circle inputs.
 * @param o1 First geometric object (point, line, or circle).
 * @param o2 Second geometric object (conic, circle, or point).
 * @returns Single tangent line, array of tangent lines, or null if no real tangents exist.
 */
function computeTangentLines(o1: unknown, o2: unknown): LineGeometry | LineGeometry[] | null {
  const parsedPt1 = parsePt(o1);
  const parsedPt2 = parsePt(o2);
  const c1i = toImplicitConic(o1);
  const c2i = toImplicitConic(o2);
  const l1i = toImplicitLine(o1);
  const l2i = toImplicitLine(o2);
  const lineArg = l1i || l2i;

  let pt: Point2D | null = null;
  let conic: ConicCoeffs | null = null;
  if (parsedPt1 && c2i) {
    pt = parsedPt1;
    conic = c2i;
  } else if (parsedPt2 && c1i) {
    pt = parsedPt2;
    conic = c1i;
  }

  if (pt && conic) {
    const { x: px, y: py } = pt;
    const La = conic.a * px + (conic.b / 2) * py + conic.d / 2;
    const Lb = conic.c * py + (conic.b / 2) * px + conic.e / 2;
    const Lc = (conic.d / 2) * px + (conic.e / 2) * py + conic.f;
    if (Math.hypot(La, Lb) < 1e-10) return null;

    const Fval = evaluateConic(conic, px, py);
    const gx = 2 * conic.a * px + conic.b * py + conic.d;
    const gy = 2 * conic.c * py + conic.b * px + conic.e;
    const gradMag = Math.hypot(gx, gy);
    const distToConic = Math.abs(Fval) / gradMag;
    if (distToConic < 0.1) {
      return { a: La, b: Lb, c: Lc };
    }

    const tangentPts = intersectLineWithConic({ a: La, b: Lb, c: Lc }, conic);
    if (tangentPts.length === 0) return null;
    const tLines: LineGeometry[] = tangentPts.map((p) => ({
      px,
      py,
      dx: p.x - px,
      dy: p.y - py,
    }));
    return tLines.length === 1 ? tLines[0] : tLines;
  }

  // Tangent to Conic parallel to Line
  if (lineArg && (c1i || c2i)) {
    const co = (c1i || c2i)!;
    if (Math.abs(lineArg.b) > 1e-10) {
      const m = -lineArg.a / lineArg.b;
      const A = co.a + co.b * m + co.c * m * m;
      const b1 = co.b + 2 * co.c * m;
      const b2 = co.d + co.e * m;
      const Qa = b1 * b1 - 4 * A * co.c;
      const Qb = 2 * b1 * b2 - 4 * A * co.e;
      const Qc = b2 * b2 - 4 * A * co.f;
      const delta = Qb * Qb - 4 * Qa * Qc;
      if (delta >= 0 && Math.abs(Qa) > 1e-10) {
        const k1 = (-Qb + Math.sqrt(delta)) / (2 * Qa);
        const k2 = (-Qb - Math.sqrt(delta)) / (2 * Qa);
        return [
          { a: lineArg.a, b: lineArg.b, c: -lineArg.b * k1 },
          { a: lineArg.a, b: lineArg.b, c: -lineArg.b * k2 },
        ];
      }
      if (Math.abs(Qa) <= 1e-10 && Math.abs(Qb) > 1e-10) {
        return { a: lineArg.a, b: lineArg.b, c: -lineArg.b * (-Qc / Qb) };
      }
    } else {
      const Qa = co.b * co.b - 4 * co.c * co.a;
      const Qb = 2 * co.b * co.e - 4 * co.c * co.d;
      const Qc = co.e * co.e - 4 * co.c * co.f;
      const delta = Qb * Qb - 4 * Qa * Qc;
      if (delta >= 0 && Math.abs(Qa) > 1e-10) {
        const k1 = (-Qb + Math.sqrt(delta)) / (2 * Qa);
        const k2 = (-Qb - Math.sqrt(delta)) / (2 * Qa);
        return [
          { a: 1, b: 0, c: -k1 },
          { a: 1, b: 0, c: -k2 },
        ];
      }
      if (Math.abs(Qa) <= 1e-10 && Math.abs(Qb) > 1e-10) {
        return { a: 1, b: 0, c: -(-Qc / Qb) };
      }
    }
  }

  // Circle-Circle common tangents
  const c1 = o1 && typeof o1 === 'object' ? (o1 as RawGeometryLike) : null;
  const c2 = o2 && typeof o2 === 'object' ? (o2 as RawGeometryLike) : null;
  if (
    c1 &&
    c2 &&
    typeof c1.cx === 'number' &&
    typeof c1.cy === 'number' &&
    typeof c1.r === 'number' &&
    typeof c2.cx === 'number' &&
    typeof c2.cy === 'number' &&
    typeof c2.r === 'number'
  ) {
    const dx = c2.cx - c1.cx;
    const dy = c2.cy - c1.cy;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      const tangents: LineGeometry[] = [];
      const rExt = c2.r - c1.r;
      if (d >= Math.abs(rExt)) {
        const cosAlpha = rExt / d;
        const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
        for (const sign of [-1, 1]) {
          const a = cosAlpha * (dx / d) - sign * sinAlpha * (dy / d);
          const b = cosAlpha * (dy / d) + sign * sinAlpha * (dx / d);
          const c = c1.r - (a * c1.cx + b * c1.cy);
          tangents.push({ a, b, c });
        }
      }

      const rInt = c1.r + c2.r;
      if (d >= rInt) {
        const cosAlpha = rInt / d;
        const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
        for (const sign of [-1, 1]) {
          const a = cosAlpha * (dx / d) - sign * sinAlpha * (dy / d);
          const b = cosAlpha * (dy / d) + sign * sinAlpha * (dx / d);
          const c = -c1.r - (a * c1.cx + b * c1.cy);
          tangents.push({ a, b, c });
        }
      }
      if (tangents.length > 0) return tangents;
    }
  }
  return null;
}

/**
 * @brief Evaluates the dual conic tangency condition for parameter vector p and implicit line l.
 * @param p Conic parameter vector [A, B, C, D, E, F].
 * @param l Tangent line coefficients ax + by + c = 0.
 * @returns Dual conic scalar residual l^T * adj(M) * l.
 */
function dualConicResidual(p: number[], l: LineImplicit): number {
  const A = p[0];
  const B = p[1] / 2;
  const C = p[2];
  const D = p[3] / 2;
  const E = p[4] / 2;
  const F = p[5];
  const AA = C * F - E * E;
  const BB = 2 * (D * E - B * F);
  const CC = A * F - D * D;
  const DD = 2 * (B * E - C * D);
  const EE = 2 * (B * D - A * E);
  const FF = A * C - B * B;
  return (
    AA * l.a * l.a +
    BB * l.a * l.b +
    CC * l.b * l.b +
    DD * l.a * l.c +
    EE * l.b * l.c +
    FF * l.c * l.c
  );
}

/**
 * @brief Computes total squared residual for a conic constrained by mixed points and tangent lines.
 * @param p Normalized conic coefficient vector.
 * @param pts Point constraints on the conic.
 * @param lines Tangent line constraints.
 * @returns Non-negative total error value.
 */
function computeMixedConicError(p: number[], pts: Point2D[], lines: LineImplicit[]): number {
  let err = 0;
  for (const pt of pts) {
    const val =
      p[0] * pt.x * pt.x +
      p[1] * pt.x * pt.y +
      p[2] * pt.y * pt.y +
      p[3] * pt.x +
      p[4] * pt.y +
      p[5];
    err += val * val;
  }
  for (const l of lines) {
    const val = dualConicResidual(p, l);
    err += val * val * 0.001;
  }
  return err;
}

/**
 * @brief Deterministic multi-start gradient descent solver for conics defined by mixed points and tangents.
 * @param pts Point constraints.
 * @param lines Tangent line constraints.
 * @returns Fitted ConicCoeffs or null if convergence threshold is not reached.
 */
function solveMixedConic(pts: Point2D[], lines: LineImplicit[]): ConicCoeffs | null {
  let bestParams: number[] | null = null;
  let bestError = Infinity;

  // Deterministic Halton-like trigonometric seeds ensure reproducible fits without Math.random()
  for (let attempt = 0; attempt < 24; attempt++) {
    const p = [0, 1, 2, 3, 4, 5].map((k) => Math.sin((attempt + 1) * (k + 1) * 1.61803398875));
    for (let iter = 0; iter < 400; iter++) {
      const grad = [0, 0, 0, 0, 0, 0];
      for (const pt of pts) {
        const val =
          p[0] * pt.x * pt.x +
          p[1] * pt.x * pt.y +
          p[2] * pt.y * pt.y +
          p[3] * pt.x +
          p[4] * pt.y +
          p[5];
        grad[0] += 2 * val * pt.x * pt.x;
        grad[1] += 2 * val * pt.x * pt.y;
        grad[2] += 2 * val * pt.y * pt.y;
        grad[3] += 2 * val * pt.x;
        grad[4] += 2 * val * pt.y;
        grad[5] += 2 * val;
      }
      for (const l of lines) {
        const baseVal = dualConicResidual(p, l);
        const baseSq = baseVal * baseVal;
        for (let k = 0; k < 6; k++) {
          const p2 = [...p];
          p2[k] += 1e-5;
          const val2 = dualConicResidual(p2, l);
          grad[k] += ((val2 * val2 - baseSq) / 1e-5) * 0.001;
        }
      }
      const norm = Math.hypot(...p) || 1;
      for (let i = 0; i < 6; i++) p[i] /= norm;
      for (let i = 0; i < 6; i++) p[i] -= 0.01 * grad[i];
    }

    const finalErr = computeMixedConicError(p, pts, lines);
    if (finalErr < bestError) {
      bestError = finalErr;
      bestParams = p;
    }
  }

  if (bestParams && bestError < 1e-2) {
    return {
      a: bestParams[0],
      b: bestParams[1],
      c: bestParams[2],
      d: bestParams[3],
      e: bestParams[4],
      f: bestParams[5],
    };
  }
  return null;
}

/**
 * @brief Compiles a geometric, data-science, physics, or vector-field expression into a CompiledEquationData object.
 * @param exprText Raw or preprocessed expression string (right-hand side when assigned).
 * @param name Optional assigned identifier name.
 * @param vars Mutable set collecting free scalar parameters referenced by the geometry expression.
 * @param macros Optional macro aliases expanded in VectorField expressions.
 * @param customFunctions Optional custom functions expanded inside VectorField macros.
 * @returns CompiledEquationData descriptor or null if the expression is not geometric.
 */
export function compileGeometry(
  exprText: string,
  name: string | undefined,
  vars: Set<string>,
  macros?: Record<string, string>,
  customFunctions?: CustomFunctionMap
): CompiledEquationData | null {
  const vectorFieldMatch = exprText.match(
    /\b(?:VectorField|ODE|O\s*D\s*E)\b.*?(?:\(\s*)?(.+?)\s*,\s*(.+?)(?:\s*\))?\s*$/i
  );
  if (vectorFieldMatch) {
    try {
      let dxNode = parseAst(vectorFieldMatch[1]);
      let dyNode = parseAst(vectorFieldMatch[2]);
      if (macros) {
        dxNode = substituteMacros(dxNode, macros, customFunctions);
        dyNode = substituteMacros(dyNode, macros, customFunctions);
      }
      extractVars(dxNode, vars);
      extractVars(dyNode, vars);
      vars.delete('x');
      vars.delete('y');
      const dxCode = dxNode.compile();
      const dyCode = dyNode.compile();
      return {
        name,
        type: 'vectorField',
        vars: Array.from(vars),
        vectorData: (x: number, y: number, scope: EvaluationScope) => ({
          dx: Number(dxCode.evaluate({ ...scope, x, y })),
          dy: Number(dyCode.evaluate({ ...scope, x, y })),
        }),
      };
    } catch (e) {
      Logger.error('GeometryCompiler', 'Error in VectorField regex parse', e);
    }
  }

  if (exprText.match(/^\s*PointOn\s*\(/i)) {
    try {
      const parsed = parseAst(exprText);
      if (
        parsed.isFunctionNode &&
        parsed.args &&
        getAstFnName(parsed).toLowerCase() === 'pointon'
      ) {
        const args = parsed.args;
        extractVars(args[0], vars);
        const curveCode = args[0].compile();
        const paramX = args.length === 3 ? args[1].compile() : null;
        const paramY = args.length === 3 ? args[2].compile() : null;
        return {
          name,
          type: 'point',
          isDraggable: true,
          vars: Array.from(vars),
          pointData: (scope: EvaluationScope) => {
            const px = paramX ? Number(paramX.evaluate(scope)) : 0;
            const py = paramY ? Number(paramY.evaluate(scope)) : 0;
            const curve = curveCode.evaluate(scope);
            return projectPointOntoCurve(curve, px, py);
          },
        };
      }
    } catch (e) {
      Logger.debug('GeometryCompiler', 'PointOn parse fallback triggered.', e);
    }
  }

  const pointMatch = exprText.match(/^\s*[([]([^()[\]]+),([^()[\]]+)[)\]]\s*$/);
  if (pointMatch) {
    Logger.debug('GeometryCompiler', 'Compiling point representation.');
    try {
      const xNode = parseAst(pointMatch[1]);
      const yNode = parseAst(pointMatch[2]);
      extractVars(xNode, vars);
      extractVars(yNode, vars);
      const xCode = xNode.compile();
      const yCode = yNode.compile();

      const hasU = hasSymbol(xNode, 'u') || hasSymbol(yNode, 'u');
      const hasTheta = hasSymbol(xNode, 'theta') || hasSymbol(yNode, 'theta');
      const hasT = hasSymbol(xNode, 't') || hasSymbol(yNode, 't');
      const paramName = hasU ? 'u' : hasTheta ? 'theta' : hasT ? 't' : null;

      if (paramName) {
        vars.delete(paramName);
        return {
          name,
          type: 'parametric',
          vars: Array.from(vars),
          fnParametric: (val: number, scope: EvaluationScope) => ({
            x: xCode.evaluate({ ...scope, [paramName]: val }),
            y: yCode.evaluate({ ...scope, [paramName]: val }),
          }),
          paramBounds: [0, 2 * Math.PI],
        };
      }

      return {
        name,
        type: 'point',
        isDraggable: vars.size === 0,
        vars: Array.from(vars),
        pointData: (scope: EvaluationScope) => ({
          x: xCode.evaluate(scope),
          y: yCode.evaluate(scope),
        }),
      };
    } catch (e) {
      Logger.debug('GeometryCompiler', 'Tuple parse fell through to AST compilation.', e);
    }
  }

  try {
    const parsed = parseAst(exprText);
    if (parsed.isFunctionNode && parsed.args) {
      const fnName = getAstFnName(parsed).toLowerCase();
      const args: MathAstNode[] = parsed.args;

      const compileArgs = (): CompiledAstCode[] =>
        args.map((a: MathAstNode) => {
          extractVars(a, vars);
          return a.compile();
        });

      if (fnName === 'fourier' || fnName === 'voronoi' || fnName === 'delaunay') {
        Logger.debug('GeometryCompiler', `Compiling ${fnName} representation.`);
        if (args.length >= 1) {
          const codes = compileArgs();
          return {
            name,
            type: fnName,
            vars: Array.from(vars),
            isTraced: fnName === 'fourier',
            dataFn: (scope: EvaluationScope) => {
              try {
                const unwrap = (val: unknown): unknown => {
                  const g = val && typeof val === 'object' ? (val as RawGeometryLike) : null;
                  return g && typeof g.toArray === 'function' ? g.toArray() : val;
                };
                const resX = unwrap(codes[0].evaluate(scope));
                if (codes[1]) {
                  const resY = unwrap(codes[1].evaluate(scope));
                  if (Array.isArray(resX) && Array.isArray(resY)) {
                    const pts: Point2D[] = [];
                    for (let i = 0; i < Math.min(resX.length, resY.length); i++) {
                      pts.push({ x: Number(resX[i]), y: Number(resY[i]) });
                    }
                    return pts;
                  }
                  return [];
                }
                return Array.isArray(resX) ? resX : [resX];
              } catch (err) {
                Logger.debug('GeometryCompiler', `Error evaluating ${fnName} data`, err);
                return [];
              }
            },
          };
        }
      }

      if (fnName === 'transform' && args.length === 1) {
        Logger.debug('GeometryCompiler', 'Compiling global Transform representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'transform',
          vars: Array.from(vars),
          transformExecute: (scope: EvaluationScope) => {
            const raw = codes[0].evaluate(scope);
            const g = raw && typeof raw === 'object' ? (raw as RawGeometryLike) : null;
            const mat = g && typeof g.toArray === 'function' ? g.toArray() : raw;
            return Array.isArray(mat) ? (mat as number[][]) : null;
          },
        };
      }

      if (fnName === 'segment' && args.length === 2) {
        Logger.debug('GeometryCompiler', 'Compiling segment representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'segment',
          vars: Array.from(vars),
          segmentData: (scope: EvaluationScope) => {
            const p1 = parsePt(codes[0].evaluate(scope));
            const p2 = parsePt(codes[1].evaluate(scope));
            return p1 && p2 ? { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y } : null;
          },
        };
      }

      if (fnName === 'circle') {
        Logger.debug('GeometryCompiler', 'Compiling circle representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'circle',
          vars: Array.from(vars),
          circleData: (scope: EvaluationScope) => {
            const p1 = parsePt(codes[0].evaluate(scope));
            const B = codes[1].evaluate(scope);

            if (codes.length === 3) {
              const p2 = parsePt(B);
              const p3 = parsePt(codes[2].evaluate(scope));
              if (p1 && p2 && p3) {
                const temp = p2.x * p2.x + p2.y * p2.y;
                const bc = (p1.x * p1.x + p1.y * p1.y - temp) / 2;
                const cd = (temp - p3.x * p3.x - p3.y * p3.y) / 2;
                const det = (p1.x - p2.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p2.y);
                if (Math.abs(det) < 1e-6) return null;
                const cx = (bc * (p2.y - p3.y) - cd * (p1.y - p2.y)) / det;
                const cy = ((p1.x - p2.x) * cd - (p2.x - p3.x) * bc) / det;
                const r = Math.hypot(cx - p1.x, cy - p1.y);
                return { cx, cy, r };
              }
            } else if (codes.length === 2 && p1) {
              if (typeof B === 'number') return { cx: p1.x, cy: p1.y, r: B };
              const p2 = parsePt(B);
              if (p2) {
                return { cx: p1.x, cy: p1.y, r: Math.hypot(p1.x - p2.x, p1.y - p2.y) };
              }
            }
            return null;
          },
        };
      }

      if (fnName === 'midpoint' && args.length >= 1) {
        Logger.debug('GeometryCompiler', 'Compiling Midpoint representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'point',
          vars: Array.from(vars),
          isDraggable: false,
          pointData: (scope: EvaluationScope) => {
            const rawA = codes[0].evaluate(scope);
            if (codes.length === 1) {
              const seg = rawA && typeof rawA === 'object' ? (rawA as RawGeometryLike) : null;
              if (
                seg &&
                typeof seg.x1 === 'number' &&
                typeof seg.y1 === 'number' &&
                typeof seg.x2 === 'number' &&
                typeof seg.y2 === 'number'
              ) {
                return { x: (seg.x1 + seg.x2) / 2, y: (seg.y1 + seg.y2) / 2 };
              }
              return { x: NaN, y: NaN };
            }
            const p1 = parsePt(rawA);
            const p2 = parsePt(codes[1].evaluate(scope));
            return p1 && p2 ? { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } : { x: NaN, y: NaN };
          },
        };
      }

      if (fnName === 'line' && args.length === 2) {
        Logger.debug('GeometryCompiler', 'Compiling Line representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            const p1 = parsePt(codes[0].evaluate(scope));
            const p2 = parsePt(codes[1].evaluate(scope));
            return p1 && p2 ? { px: p1.x, py: p1.y, dx: p2.x - p1.x, dy: p2.y - p1.y } : null;
          },
        };
      }

      if (fnName === 'parallel' && args.length === 2) {
        Logger.debug('GeometryCompiler', 'Compiling Parallel representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            const A = codes[0].evaluate(scope);
            const B = codes[1].evaluate(scope);
            const isLine = (o: unknown) => {
              const candidate = Array.isArray(o) && o.length > 0 ? o[0] : o;
              const target =
                candidate && typeof candidate === 'object' ? (candidate as RawGeometryLike) : null;
              return Boolean(
                target && (typeof target.px === 'number' || typeof target.a === 'number')
              );
            };
            const lineRaw = isLine(A) ? A : isLine(B) ? B : null;
            const pt = isLine(A) ? parsePt(B) : isLine(B) ? parsePt(A) : null;
            if (pt && lineRaw) {
              const l = getLineData(lineRaw);
              if (l) {
                if ('px' in l) return { px: pt.x, py: pt.y, dx: l.dx, dy: l.dy };
                return { a: l.a, b: l.b, c: -(l.a * pt.x + l.b * pt.y) };
              }
            }
            return null;
          },
        };
      }

      if (fnName === 'perpendicular' && args.length === 2) {
        Logger.debug('GeometryCompiler', 'Compiling Perpendicular representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            const A = codes[0].evaluate(scope);
            const B = codes[1].evaluate(scope);
            const isLineOrSegment = (o: unknown) => {
              const candidate = Array.isArray(o) && o.length > 0 ? o[0] : o;
              const target =
                candidate && typeof candidate === 'object' ? (candidate as RawGeometryLike) : null;
              return Boolean(
                target &&
                (typeof target.px === 'number' ||
                  typeof target.a === 'number' ||
                  typeof target.x1 === 'number')
              );
            };
            const rawLine = isLineOrSegment(A) ? A : isLineOrSegment(B) ? B : null;
            const pt = isLineOrSegment(A) ? parsePt(B) : isLineOrSegment(B) ? parsePt(A) : null;
            const line = getLineData(rawLine);
            if (pt && line) {
              if ('px' in line) return { px: pt.x, py: pt.y, dx: -line.dy, dy: line.dx };
              return { a: line.b, b: -line.a, c: line.a * pt.y - line.b * pt.x };
            }
            return null;
          },
        };
      }

      if (fnName === 'perpendicularbisector' && args.length >= 1) {
        Logger.debug('GeometryCompiler', 'Compiling PerpendicularBisector representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            const A = codes[0].evaluate(scope);
            let p1: Point2D | null = null;
            let p2: Point2D | null = null;
            if (codes.length === 1) {
              const seg = A && typeof A === 'object' ? (A as RawGeometryLike) : null;
              if (
                seg &&
                typeof seg.x1 === 'number' &&
                typeof seg.y1 === 'number' &&
                typeof seg.x2 === 'number' &&
                typeof seg.y2 === 'number'
              ) {
                p1 = { x: seg.x1, y: seg.y1 };
                p2 = { x: seg.x2, y: seg.y2 };
              }
            } else {
              p1 = parsePt(A);
              p2 = parsePt(codes[1].evaluate(scope));
            }
            if (p1 && p2) {
              return {
                px: (p1.x + p2.x) / 2,
                py: (p1.y + p2.y) / 2,
                dx: -(p2.y - p1.y),
                dy: p2.x - p1.x,
              };
            }
            return null;
          },
        };
      }

      if (fnName === 'anglebisector' && args.length >= 2) {
        Logger.debug('GeometryCompiler', 'Compiling AngleBisector representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            if (codes.length === 2) {
              const l1 = toImplicitLine(codes[0].evaluate(scope));
              const l2 = toImplicitLine(codes[1].evaluate(scope));
              if (l1 && l2) {
                const len1 = Math.hypot(l1.a, l1.b);
                const len2 = Math.hypot(l2.a, l2.b);
                if (len1 > 0 && len2 > 0) {
                  const a1 = l1.a / len1;
                  const b1 = l1.b / len1;
                  const c1 = l1.c / len1;
                  const a2 = l2.a / len2;
                  const b2 = l2.b / len2;
                  const c2 = l2.c / len2;
                  return [
                    { a: a1 - a2, b: b1 - b2, c: c1 - c2 },
                    { a: a1 + a2, b: b1 + b2, c: c1 + c2 },
                  ];
                }
              }
            } else {
              const pt1 = parsePt(codes[0].evaluate(scope));
              const pt2 = parsePt(codes[1].evaluate(scope));
              const pt3 = parsePt(codes[2].evaluate(scope));
              if (pt1 && pt2 && pt3) {
                const dx1 = pt1.x - pt2.x;
                const dy1 = pt1.y - pt2.y;
                const len1 = Math.hypot(dx1, dy1);
                const dx2 = pt3.x - pt2.x;
                const dy2 = pt3.y - pt2.y;
                const len2 = Math.hypot(dx2, dy2);
                if (len1 > 0 && len2 > 0) {
                  const nx1 = dx1 / len1;
                  const ny1 = dy1 / len1;
                  let bx = nx1 + dx2 / len2;
                  let by = ny1 + dy2 / len2;
                  if (Math.hypot(bx, by) < 1e-8) {
                    bx = -ny1;
                    by = nx1;
                  }
                  return { px: pt2.x, py: pt2.y, dx: bx, dy: by };
                }
              }
            }
            return null;
          },
        };
      }

      if (fnName === 'intersect' && args.length >= 2) {
        Logger.debug('GeometryCompiler', 'Compiling Intersect representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'point',
          vars: Array.from(vars),
          isDraggable: false,
          pointData: (scope: EvaluationScope) => {
            const o1 = codes[0].evaluate(scope);
            const o2 = codes[1].evaluate(scope);
            const l1 = toImplicitLine(o1);
            const l2 = toImplicitLine(o2);
            const c1 = toImplicitConic(o1);
            const c2 = toImplicitConic(o2);

            const filterPts = (pts: Point2D[]): Point2D | Point2D[] | null => {
              if (!pts || pts.length === 0) return null;
              const uniquePts: Point2D[] = [];
              for (const p of pts) {
                if (!uniquePts.some((up) => Math.hypot(up.x - p.x, up.y - p.y) < 1e-4)) {
                  uniquePts.push(p);
                }
              }
              if (codes.length >= 3) {
                const refPt = parsePt(codes[2].evaluate(scope));
                if (refPt && uniquePts.length > 0) {
                  uniquePts.sort(
                    (a, b) =>
                      Math.hypot(a.x - refPt.x, a.y - refPt.y) -
                      Math.hypot(b.x - refPt.x, b.y - refPt.y)
                  );
                  return uniquePts[0];
                }
              }
              return uniquePts.length === 1 ? uniquePts[0] : uniquePts;
            };

            if (l1 && l2) {
              const det = l1.a * l2.b - l2.a * l1.b;
              if (Math.abs(det) > 1e-10) {
                return {
                  x: (l1.b * l2.c - l2.b * l1.c) / det,
                  y: (l2.a * l1.c - l1.a * l2.c) / det,
                };
              }
              return null;
            }

            if ((c1 && l2 && !l1) || (c2 && l1 && !c1)) {
              const theConic = c1 && l2 && !l1 ? c1 : c2!;
              const theLine = c1 && l2 && !l1 ? l2 : l1!;
              return filterPts(intersectLineWithConic(theLine, theConic));
            }

            if (c1 && c2) {
              const isCirc = (c: ConicCoeffs) =>
                Math.abs(c.a - c.c) < 1e-8 && Math.abs(c.b) < 1e-8 && Math.abs(c.a) > 1e-10;
              if (isCirc(c1) && isCirc(c2)) {
                const d1 = c1.d / c1.a;
                const e1 = c1.e / c1.a;
                const f1 = c1.f / c1.a;
                const d2 = c2.d / c2.a;
                const e2 = c2.e / c2.a;
                const f2 = c2.f / c2.a;
                const radicalLine: LineImplicit = { a: d1 - d2, b: e1 - e2, c: f1 - f2 };
                if (Math.hypot(radicalLine.a, radicalLine.b) > 1e-10) {
                  return filterPts(intersectLineWithConic(radicalLine, c1));
                }
                return null;
              }

              const getParametric = (o: unknown) => {
                const g = o as RawGeometryLike;
                if (typeof g.cx === 'number' && typeof g.cy === 'number') {
                  if (typeof g.r === 'number') return { cx: g.cx, cy: g.cy, rx: g.r, ry: g.r };
                  if (typeof g.rx === 'number' && typeof g.ry === 'number') {
                    return { cx: g.cx, cy: g.cy, rx: g.rx, ry: g.ry };
                  }
                }
                return null;
              };

              const p1 = getParametric(o1);
              const p2 = getParametric(o2);
              const paramCurve = p1 || p2;

              if (paramCurve) {
                const implicitConic = p1 ? c2 : c1;
                const pts: Point2D[] = [];
                const steps = 720;
                for (let i = 0; i < steps; i++) {
                  const t = (i * 2 * Math.PI) / steps;
                  const x = paramCurve.cx + paramCurve.rx * Math.cos(t);
                  const y = paramCurve.cy + paramCurve.ry * Math.sin(t);
                  const v = evaluateConic(implicitConic, x, y);

                  const tNext = ((i + 1) * 2 * Math.PI) / steps;
                  const xNext = paramCurve.cx + paramCurve.rx * Math.cos(tNext);
                  const yNext = paramCurve.cy + paramCurve.ry * Math.sin(tNext);
                  const vNext = evaluateConic(implicitConic, xNext, yNext);

                  if (v * vNext <= 0) {
                    let ta = t;
                    let tb = tNext;
                    let va = v;
                    for (let j = 0; j < 25; j++) {
                      const tMid = (ta + tb) / 2;
                      const xm = paramCurve.cx + paramCurve.rx * Math.cos(tMid);
                      const ym = paramCurve.cy + paramCurve.ry * Math.sin(tMid);
                      const vm = evaluateConic(implicitConic, xm, ym);
                      if (va * vm <= 0) {
                        tb = tMid;
                      } else {
                        ta = tMid;
                        va = vm;
                      }
                    }
                    const tRoot = (ta + tb) / 2;
                    const rx = paramCurve.cx + paramCurve.rx * Math.cos(tRoot);
                    const ry = paramCurve.cy + paramCurve.ry * Math.sin(tRoot);
                    if (!pts.some((pt) => Math.hypot(pt.x - rx, pt.y - ry) < 1e-3)) {
                      pts.push({ x: rx, y: ry });
                    }
                  }
                }
                return filterPts(pts);
              }

              // General numeric solver for generic conic intersections
              const norm1 = Math.hypot(c1.a, c1.b, c1.c, c1.d, c1.e, c1.f) || 1;
              const norm2 = Math.hypot(c2.a, c2.b, c2.c, c2.d, c2.e, c2.f) || 1;
              const nc1: ConicCoeffs = {
                a: c1.a / norm1,
                b: c1.b / norm1,
                c: c1.c / norm1,
                d: c1.d / norm1,
                e: c1.e / norm1,
                f: c1.f / norm1,
              };
              const nc2: ConicCoeffs = {
                a: c2.a / norm2,
                b: c2.b / norm2,
                c: c2.c / norm2,
                d: c2.d / norm2,
                e: c2.e / norm2,
                f: c2.f / norm2,
              };

              const pts: Point2D[] = [];
              for (let x = -200; x <= 200; x += 25.0) {
                for (let y = -200; y <= 200; y += 25.0) {
                  let cx = x;
                  let cy = y;
                  for (let i = 0; i < 20; i++) {
                    const v1 = evaluateConic(nc1, cx, cy);
                    const v2 = evaluateConic(nc2, cx, cy);
                    if (Math.abs(v1) < 1e-7 && Math.abs(v2) < 1e-7) break;
                    const J11 = 2 * nc1.a * cx + nc1.b * cy + nc1.d;
                    const J12 = 2 * nc1.c * cy + nc1.b * cx + nc1.e;
                    const J21 = 2 * nc2.a * cx + nc2.b * cy + nc2.d;
                    const J22 = 2 * nc2.c * cy + nc2.b * cx + nc2.e;
                    const det = J11 * J22 - J12 * J21;
                    if (Math.abs(det) < 1e-12) break;
                    cx -= (J22 * v1 - J12 * v2) / det;
                    cy -= (-J21 * v1 + J11 * v2) / det;
                  }
                  const finalV1 = evaluateConic(nc1, cx, cy);
                  const finalV2 = evaluateConic(nc2, cx, cy);
                  if (Math.abs(finalV1) < 1e-6 && Math.abs(finalV2) < 1e-6) {
                    if (!pts.some((p) => Math.hypot(p.x - cx, p.y - cy) < 1e-3)) {
                      pts.push({ x: cx, y: cy });
                    }
                  }
                }
              }
              return filterPts(pts);
            }
            return null;
          },
        };
      }

      if (fnName === 'tangent' && args.length === 2) {
        Logger.debug('GeometryCompiler', 'Compiling Tangent (2-arg) representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) =>
            computeTangentLines(codes[0].evaluate(scope), codes[1].evaluate(scope)),
        };
      }

      if (fnName === 'tangent' && args.length === 3) {
        Logger.debug('GeometryCompiler', 'Compiling Tangent (3-arg indexed) representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'line',
          vars: Array.from(vars),
          lineData: (scope: EvaluationScope) => {
            const o1 = codes[0].evaluate(scope);
            const o2 = codes[1].evaluate(scope);
            const idx = Math.round(Number(codes[2].evaluate(scope))) - 1;
            const all = computeTangentLines(o1, o2);
            if (all === null) return null;
            if (!Array.isArray(all)) {
              return idx === 0 ? all : null;
            }
            return all[idx] ?? null;
          },
        };
      }

      if (fnName === 'ellipse' && args.length === 3) {
        Logger.debug('GeometryCompiler', 'Compiling Ellipse representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'ellipse',
          vars: Array.from(vars),
          ellipseData: (scope: EvaluationScope) => {
            const p1 = parsePt(codes[0].evaluate(scope));
            const p2 = parsePt(codes[1].evaluate(scope));
            const semiMajor = codes[2].evaluate(scope);
            if (p1 && p2 && typeof semiMajor === 'number') {
              const cx = (p1.x + p2.x) / 2;
              const cy = (p1.y + p2.y) / 2;
              const fDist = Math.hypot(p1.x - p2.x, p1.y - p2.y) / 2;
              const ry = Math.sqrt(Math.max(0, semiMajor * semiMajor - fDist * fDist));
              return { cx, cy, rx: semiMajor, ry };
            }
            return null;
          },
        };
      }

      if (fnName === 'polygon') {
        Logger.debug('GeometryCompiler', 'Compiling polygon representation.');
        const codes = compileArgs();
        return {
          name,
          type: 'polygon',
          vars: Array.from(vars),
          polygonData: (scope: EvaluationScope) =>
            codes
              .map((c: CompiledAstCode) => parsePt(c.evaluate(scope)))
              .filter((p): p is Point2D => Boolean(p)),
        };
      }

      if (fnName === 'label' && args.length === 3) {
        Logger.debug('GeometryCompiler', 'Compiling label representation.');
        const codes = compileArgs();
        const labelText = extractNodeString(args[2]);
        return {
          name,
          type: 'label',
          vars: Array.from(vars),
          labelData: (scope: EvaluationScope) => {
            const x = codes[0].evaluate(scope);
            const y = codes[1].evaluate(scope);
            if (typeof x === 'number' && typeof y === 'number') {
              return { x, y, text: labelText };
            }
            return null;
          },
        };
      }

      if (fnName === 'physicsnode' && (args.length === 3 || args.length === 4)) {
        Logger.debug('GeometryCompiler', 'Compiling PhysicsNode representation.');
        const id = extractNodeString(args[0]);
        const pinnedArg = args[3];
        const pinned = Boolean(
          pinnedArg &&
          ((pinnedArg.isConstantNode && pinnedArg.value === true) ||
            (pinnedArg.isSymbolNode && pinnedArg.name === 'true'))
        );
        extractVars(args[1], vars);
        extractVars(args[2], vars);
        const xCode = args[1].compile();
        const yCode = args[2].compile();
        return {
          name,
          type: 'physicsNode',
          vars: Array.from(vars),
          physicsData: (scope: EvaluationScope) => ({
            id,
            x: Number(xCode.evaluate(scope)),
            y: Number(yCode.evaluate(scope)),
            pinned,
          }),
        };
      }

      if (fnName === 'physicslink' && args.length === 3) {
        Logger.debug('GeometryCompiler', 'Compiling PhysicsLink representation.');
        const nodeA = extractNodeString(args[0]);
        const nodeB = extractNodeString(args[1]);
        extractVars(args[2], vars);
        const lenCode = args[2].compile();
        return {
          name,
          type: 'physicsLink',
          vars: Array.from(vars),
          physicsData: (scope: EvaluationScope) => ({
            nodeA,
            nodeB,
            length: Number(lenCode.evaluate(scope)),
          }),
        };
      }

      if (fnName === 'physicscloth' && args.length >= 5) {
        Logger.debug('GeometryCompiler', 'Compiling PhysicsCloth representation.');
        try {
          const codes = compileArgs();
          const pinnedNodesArgs = codes.slice(5);
          return {
            name,
            type: 'physicsNode',
            vars: Array.from(vars),
            physicsData: (scope: EvaluationScope) => {
              const sx = Number(codes[0].evaluate(scope));
              const sy = Number(codes[1].evaluate(scope));
              const r = Number(codes[2].evaluate(scope));
              const c = Number(codes[3].evaluate(scope));
              const sp = Number(codes[4].evaluate(scope));

              const pinnedPairs: { pi: number; pj: number }[] = [];
              for (let i = 0; i + 1 < pinnedNodesArgs.length; i += 2) {
                pinnedPairs.push({
                  pi: Number(pinnedNodesArgs[i].evaluate(scope)),
                  pj: Number(pinnedNodesArgs[i + 1].evaluate(scope)),
                });
              }

              const items: PhysicsItem[] = [];
              for (let i = 0; i < r; i++) {
                for (let j = 0; j < c; j++) {
                  const isPinned = pinnedPairs.some((p) => p.pi === i && p.pj === j);
                  items.push({
                    id: `cloth_${i}_${j}`,
                    x: sx + j * sp,
                    y: sy - i * sp,
                    pinned: isPinned,
                  });
                  if (i > 0) {
                    items.push({
                      nodeA: `cloth_${i}_${j}`,
                      nodeB: `cloth_${i - 1}_${j}`,
                      length: sp,
                    });
                  }
                  if (j > 0) {
                    items.push({
                      nodeA: `cloth_${i}_${j}`,
                      nodeB: `cloth_${i}_${j - 1}`,
                      length: sp,
                    });
                  }
                }
              }
              return items;
            },
          };
        } catch (e) {
          Logger.error('GeometryCompiler', 'Error compiling PhysicsCloth', e);
        }
      }

      if (fnName === 'conic' && args.length === 5) {
        Logger.debug('GeometryCompiler', 'Compiling Conic representation.');
        const codes = compileArgs();
        const getConicData = (scope: EvaluationScope): ConicCoeffs | null => {
          const objs = codes.map((c: CompiledAstCode) => c.evaluate(scope));
          const pts = objs.map((o) => parsePt(o)).filter((p): p is Point2D => Boolean(p));
          const lines = objs
            .map((o) => toImplicitLine(o))
            .filter((l): l is LineImplicit => Boolean(l));

          if (pts.length === 5) {
            const mat = pts.map((p) => [p.x * p.x, p.x * p.y, p.y * p.y, p.x, p.y, 1]);
            const getSub = (ci: number) => mat.map((row) => row.filter((_, idx) => idx !== ci));
            const cofs = [
              determinant(getSub(0)),
              -determinant(getSub(1)),
              determinant(getSub(2)),
              -determinant(getSub(3)),
              determinant(getSub(4)),
              -determinant(getSub(5)),
            ];
            const norm = Math.hypot(...cofs) || 1;
            return {
              a: cofs[0] / norm,
              b: cofs[1] / norm,
              c: cofs[2] / norm,
              d: cofs[3] / norm,
              e: cofs[4] / norm,
              f: cofs[5] / norm,
            };
          }

          if (pts.length + lines.length === 5) {
            return solveMixedConic(pts, lines);
          }
          return null;
        };

        return {
          name,
          type: 'implicit',
          vars: Array.from(vars),
          glslUniforms: [
            'u_conic_a',
            'u_conic_b',
            'u_conic_c',
            'u_conic_d',
            'u_conic_e',
            'u_conic_f',
          ],
          conicData: getConicData,
          fnImplicit: (x: number, y: number, scope: EvaluationScope) => {
            const cd = (scope.__conic_cache as ConicCoeffs | undefined) || getConicData(scope);
            return cd ? evaluateConic(cd, x, y) : NaN;
          },
          glslExpr:
            'u_conic_a * x * x + u_conic_b * x * y + u_conic_c * y * y + u_conic_d * x + u_conic_e * y + u_conic_f',
        };
      }
    }
  } catch (e) {
    Logger.debug('GeometryCompiler', 'Non-AST geometric fallback to evaluator.', e);
  }

  return null;
}
