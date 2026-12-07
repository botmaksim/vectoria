/**
 * @file plotterFunctions.ts
 * @brief Renders explicit functions, parametric curves, and definite integrals on Canvas 2D.
 */

import type { EvaluationScope, PointValue, ThemeColors } from '../types';
import { Logger } from '../../utils/logger';
import type { Camera } from './camera';

/**
 * @brief Extracts a numeric array from a scalar, JS array, or MathJS Matrix output.
 * @param val Raw evaluation return value.
 * @returns Array of numbers.
 */
function unwrapArray(val: unknown): number[] {
  if (val && typeof (val as { toArray?: () => number[] }).toArray === 'function') {
    return (val as { toArray: () => number[] }).toArray();
  }
  return Array.isArray(val) ? (val as number[]) : [Number(val)];
}

/**
 * @brief Recursively subdivides a curve interval when linear interpolation diverges by >0.5px.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param fn Scalar function evaluator y = f(x, scope).
 * @param scope Evaluation scope.
 * @param x1 Left interval coordinate.
 * @param y1 Left function value.
 * @param x2 Right interval coordinate.
 * @param y2 Right function value.
 * @param width Canvas logical width in CSS pixels.
 * @param height Canvas logical height in CSS pixels.
 * @param isFirst True when starting a new canvas subpath.
 * @param depth Current recursion depth (capped at 8).
 */
function sampleRecursive(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  fn: (x: number, scope: EvaluationScope) => number,
  scope: EvaluationScope,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number,
  isFirst: boolean,
  depth: number
): void {
  const MAX_DEPTH = 8;
  const mathHeight =
    camera.screenToMath(0, 0, width, height).y - camera.screenToMath(0, height, width, height).y;

  if (Math.abs(y2 - y1) > mathHeight * 2) {
    const p2 = camera.mathToScreen(x2, y2, width, height);
    ctx.moveTo(p2.x, p2.y);
    return;
  }

  const xm = (x1 + x2) / 2;
  const ym = fn(xm, scope);

  if (Number.isNaN(ym)) {
    const p2 = camera.mathToScreen(x2, y2, width, height);
    ctx.moveTo(p2.x, p2.y);
    return;
  }

  const interpolatedY = (y1 + y2) / 2;
  const pixelError = Math.abs(ym - interpolatedY) * camera.state.zoom;

  if (pixelError > 0.5 && depth < MAX_DEPTH) {
    sampleRecursive(ctx, camera, fn, scope, x1, y1, xm, ym, width, height, isFirst, depth + 1);
    sampleRecursive(ctx, camera, fn, scope, xm, ym, x2, y2, width, height, false, depth + 1);
  } else {
    const p1 = camera.mathToScreen(x1, y1, width, height);
    const p2 = camera.mathToScreen(x2, y2, width, height);
    if (isFirst) {
      ctx.moveTo(p1.x, p1.y);
    }
    ctx.lineTo(p2.x, p2.y);
  }
}

/**
 * @brief Renders an explicit function y = f(x) using adaptive midpoint subdivision.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param fn Explicit evaluator returning a number or vector of numbers.
 * @param color Stroke hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Variable scope for evaluation.
 * @param lw Stroke thickness in pixels.
 */
export function plotAdaptive(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  fn: (x: number, scope: EvaluationScope) => unknown,
  color: string,
  width: number,
  height: number,
  scope: EvaluationScope,
  lw: number
): void {
  const testY = fn(0, scope);
  const isArr = Boolean(
    Array.isArray(testY) ||
    (testY && typeof (testY as { toArray?: () => unknown[] }).toArray === 'function')
  );
  const arrLen = isArr ? unwrapArray(testY).length : 1;

  for (let j = 0; j < arrLen; j++) {
    const localFn = isArr
      ? (x: number, s: EvaluationScope) => unwrapArray(fn(x, s))[j]
      : (fn as (x: number, s: EvaluationScope) => number);

    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();

    const minMath = camera.screenToMath(0, height, width, height);
    const maxMath = camera.screenToMath(width, 0, width, height);
    const intervals = 200;
    const dx = (maxMath.x - minMath.x) / intervals;

    for (let i = 0; i < intervals; i++) {
      const x1 = minMath.x + i * dx;
      const x2 = minMath.x + (i + 1) * dx;
      const y1 = Number(localFn(x1, scope));
      const y2 = Number(localFn(x2, scope));
      sampleRecursive(ctx, camera, localFn, scope, x1, y1, x2, y2, width, height, i === 0, 0);
    }

    ctx.stroke();
  }
}

/**
 * @brief Renders a parametric curve (x(t), y(t)) over the specified parameter bounds.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param fn Parametric coordinate evaluator.
 * @param color Stroke hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Variable scope for evaluation.
 * @param bounds Parameter sweep interval [minT, maxT].
 * @param lw Stroke thickness in pixels.
 */
export function plotParametric(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  fn: (t: number, scope: EvaluationScope) => PointValue,
  color: string,
  width: number,
  height: number,
  scope: EvaluationScope,
  bounds: [number, number] = [0, 2 * Math.PI],
  lw: number = 2
): void {
  try {
    const testP = fn(bounds[0], scope);
    const testX = unwrapArray(testP.x);
    const testY = unwrapArray(testP.y);
    const arrLen = Math.max(testX.length, testY.length);

    for (let j = 0; j < arrLen; j++) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();

      const segments = 500;
      const dt = (bounds[1] - bounds[0]) / segments;

      let isFirst = true;
      for (let i = 0; i <= segments; i++) {
        const val = bounds[0] + i * dt;
        try {
          const p = fn(val, scope);
          const pxArr = unwrapArray(p.x);
          const pyArr = unwrapArray(p.y);
          const x = pxArr[j % pxArr.length];
          const y = pyArr[j % pyArr.length];

          if (Number.isNaN(x) || Number.isNaN(y)) {
            isFirst = true;
            continue;
          }

          const screenP = camera.mathToScreen(x, y, width, height);
          if (isFirst) {
            ctx.moveTo(screenP.x, screenP.y);
            isFirst = false;
          } else {
            ctx.lineTo(screenP.x, screenP.y);
          }
        } catch (err) {
          Logger.debug('PlotterFunctions', 'Parametric sample error skipped.', err);
          isFirst = true;
        }
      }
      ctx.stroke();
    }
  } catch (err) {
    Logger.debug('PlotterFunctions', 'Initial parametric evaluation failed.', err);
  }
}

/**
 * @brief Renders a definite integral as shaded area under f(x), plus curve stroke and numeric area badge.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param fn Integrand evaluator y = f(x, scope).
 * @param boundsFn Function returning [lower, upper] integration bounds.
 * @param color Fill and stroke hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Variable scope for evaluation.
 * @param themeColors Theme palette for badge background and border.
 */
export function plotIntegral(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  fn: (x: number, scope: EvaluationScope) => unknown,
  boundsFn: (scope: EvaluationScope) => [number, number],
  color: string,
  width: number,
  height: number,
  scope: EvaluationScope,
  themeColors: ThemeColors
): void {
  let bounds: [number, number] = [NaN, NaN];
  try {
    bounds = boundsFn(scope);
  } catch (err) {
    Logger.debug('PlotterFunctions', 'Integral bounds evaluation failed.', err);
  }
  if (Number.isNaN(bounds[0]) || Number.isNaN(bounds[1])) return;

  const minX = Math.min(bounds[0], bounds[1]);
  const maxX = Math.max(bounds[0], bounds[1]);
  const segments = 200;
  const dx = (maxX - minX) / segments;
  let area = 0;

  const scalarFn = (x: number): number => unwrapArray(fn(x, scope))[0];

  if (dx > 0) {
    for (let i = 1; i < segments; i++) {
      area += scalarFn(minX + i * dx) * (i % 2 === 0 ? 2 : 4);
    }
    area += scalarFn(minX) + scalarFn(maxX);
    area *= dx / 3;
    if (bounds[0] > bounds[1]) area = -area;
  }

  ctx.fillStyle = color;
  ctx.globalAlpha = 0.3;
  ctx.beginPath();

  let started = false;
  for (let i = 0; i <= segments; i++) {
    const x = minX + i * dx;
    const y = scalarFn(x);
    if (Number.isNaN(y)) continue;

    const p = camera.mathToScreen(x, y, width, height);
    if (!started) {
      const baseScreen = camera.mathToScreen(x, 0, width, height);
      ctx.moveTo(baseScreen.x, baseScreen.y);
      ctx.lineTo(p.x, p.y);
      started = true;
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }

  if (started) {
    const endScreen = camera.mathToScreen(maxX, 0, width, height);
    ctx.lineTo(endScreen.x, endScreen.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  plotAdaptive(ctx, camera, fn, color, width, height, scope, 2);

  const textStr = `Area = ${area.toFixed(4)}`;
  ctx.font = '14px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const textWidth = ctx.measureText(textStr).width;
  const textHeight = 14;
  const labelX = 20;
  const labelY = height - 40;

  ctx.fillStyle = themeColors.bg;
  ctx.beginPath();
  ctx.roundRect(labelX - 10, labelY - 10, textWidth + 20, textHeight + 20, 8);
  ctx.fill();
  ctx.strokeStyle = themeColors.minor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = themeColors.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(textStr, labelX, labelY);
}
