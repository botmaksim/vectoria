/**
 * @file plotterImplicit.ts
 * @brief CPU fallback Marching Squares renderer for implicit curves/inequalities and POI root/intersection finder.
 */

import type { CompiledEquation, EvaluationScope, Point2D, PointOfInterest } from '../types';
import type { Camera } from './camera';

/** @brief Pixel cell resolution used by the Marching Squares grid sampler. */
const MS_RES = 4;

/**
 * @brief Evaluates whether a scalar residual satisfies an inequality relation.
 * @param v Evaluated residual value.
 * @param operator Relational operator ('>', '<', '>=', '<=').
 * @returns True if v satisfies the inequality.
 */
function checkOperator(v: number, operator?: string): boolean {
  if (Number.isNaN(v)) return false;
  if (operator === '>') return v > 0;
  if (operator === '<') return v < 0;
  if (operator === '>=') return v >= 0;
  if (operator === '<=') return v <= 0;
  return false;
}

/**
 * @brief Extracts the first scalar numeric value from a number, array, or MathJS Matrix.
 * @param val Raw evaluation return value.
 * @returns First numeric value.
 */
function extractScalar(val: unknown): number {
  if (Array.isArray(val)) return Number(val[0]);
  if (val && typeof (val as { toArray?: () => unknown[] }).toArray === 'function') {
    return Number((val as { toArray: () => unknown[] }).toArray()[0]);
  }
  return Number(val);
}

/**
 * @brief Renders implicit equations and inequalities on Canvas 2D using the Marching Squares algorithm.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param fnImplicit Implicit residual evaluator F(x, y, scope).
 * @param color Stroke and fill color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Active variable scope.
 * @param isInequality When true, shades the region satisfying `operator`.
 * @param operator Relational operator string for inequalities.
 */
export function plotMarchingSquares(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  fnImplicit: (x: number, y: number, scope: EvaluationScope) => number,
  color: string,
  width: number,
  height: number,
  scope: EvaluationScope,
  isInequality: boolean,
  operator?: string
): void {
  const res = MS_RES;
  const cols = Math.ceil(width / res) + 1;
  const rows = Math.ceil(height / res) + 1;

  const grid = new Float32Array(cols * rows);
  const localScope = Object.create(scope) as EvaluationScope;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = camera.screenToMath(c * res, r * res, width, height);
      grid[r * cols + c] = fnImplicit(p.x, p.y, localScope);
    }
  }

  if (isInequality) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const v0 = grid[r * cols + c];
        if (checkOperator(v0, operator)) {
          ctx.rect(c * res, r * res, res, res);
        }
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1.0;
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const v0 = grid[r * cols + c];
      const v1 = grid[r * cols + c + 1];
      const v2 = grid[(r + 1) * cols + c + 1];
      const v3 = grid[(r + 1) * cols + c];

      if (Number.isNaN(v0) || Number.isNaN(v1) || Number.isNaN(v2) || Number.isNaN(v3)) {
        continue;
      }

      let state = 0;
      if (v0 > 0) state |= 1;
      if (v1 > 0) state |= 2;
      if (v2 > 0) state |= 4;
      if (v3 > 0) state |= 8;

      if (state > 0 && state < 15) {
        const x0 = c * res;
        const y0 = r * res;
        const pts: Point2D[] = [];

        if ((state & 1) !== (state & 2) >> 1) {
          const t = v0 / (v0 - v1);
          pts.push({ x: x0 + t * res, y: y0 });
        }
        if ((state & 2) >> 1 !== (state & 4) >> 2) {
          const t = v1 / (v1 - v2);
          pts.push({ x: x0 + res, y: y0 + t * res });
        }
        if ((state & 4) >> 2 !== (state & 8) >> 3) {
          const t = v3 / (v3 - v2);
          pts.push({ x: x0 + (1 - t) * res, y: y0 + res });
        }
        if ((state & 8) >> 3 !== (state & 1)) {
          const t = v0 / (v0 - v3);
          pts.push({ x: x0, y: y0 + t * res });
        }

        if (pts.length === 2) {
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[1].x, pts[1].y);
        } else {
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[1].x, pts[1].y);
          ctx.moveTo(pts[2].x, pts[2].y);
          ctx.lineTo(pts[3].x, pts[3].y);
        }
      }
    }
  }
  ctx.stroke();
}

/**
 * @brief Identifies and draws Points of Interest (roots, mutual intersections, and Y-intercepts) for explicit curves.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param eqs Active compiled equations to analyze.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Variable scope for evaluation.
 * @returns Array of discovered PointOfInterest entries.
 */
export function findIntersections(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  eqs: CompiledEquation[],
  width: number,
  height: number,
  scope: EvaluationScope
): PointOfInterest[] {
  const minMath = camera.screenToMath(0, height, width, height);
  const maxMath = camera.screenToMath(width, 0, width, height);

  const explicitFuncs = eqs
    .filter((e) => e.type === 'explicit' && e.fnExplicit)
    .map((e) => e.fnExplicit!);

  const pois: PointOfInterest[] = [];
  if (explicitFuncs.length === 0) return pois;

  const zeroFn = (): number => 0;
  const allFuncs: ((x: number, s: EvaluationScope) => unknown)[] = [...explicitFuncs, zeroFn];

  ctx.fillStyle = '#888';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1;

  const segments = 100;
  const dx = (maxMath.x - minMath.x) / segments;

  for (let i = 0; i < allFuncs.length; i++) {
    for (let j = i + 1; j < allFuncs.length; j++) {
      const f1 = allFuncs[i];
      const f2 = allFuncs[j];

      for (let s = 0; s < segments; s++) {
        const x1 = minMath.x + s * dx;
        const x2 = minMath.x + (s + 1) * dx;

        const y1_1 = extractScalar(f1(x1, scope));
        const y2_1 = extractScalar(f1(x2, scope));
        const y1_2 = extractScalar(f2(x1, scope));
        const y2_2 = extractScalar(f2(x2, scope));

        if (Number.isNaN(y1_1) || Number.isNaN(y2_1) || Number.isNaN(y1_2) || Number.isNaN(y2_2)) {
          continue;
        }

        const diff1 = y1_1 - y1_2;
        const diff2 = y2_1 - y2_2;
        const denom = diff1 - diff2;

        if (diff1 * diff2 <= 0 && denom !== 0 && Math.abs(denom) < maxMath.y - minMath.y) {
          const t = diff1 / denom;
          const xRoot = x1 + t * dx;
          const isZeroLine = f2 === zeroFn;
          const val = isZeroLine ? 0 : extractScalar(f1(xRoot, scope));

          if (!Number.isNaN(val)) {
            pois.push({
              x: xRoot,
              y: val,
              type: isZeroLine ? 'root' : 'intersection',
            });

            const p = camera.mathToScreen(xRoot, val, width, height);
            if (p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }
        }
      }
    }
  }

  for (const f of explicitFuncs) {
    const rawY = f(0, scope);
    if (rawY !== undefined) {
      const val = extractScalar(rawY);
      if (!Number.isNaN(val)) {
        pois.push({ x: 0, y: val, type: 'y-intercept' });
        const p = camera.mathToScreen(0, val, width, height);
        if (p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  return pois;
}
