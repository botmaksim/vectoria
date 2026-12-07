/**
 * @file plotterPrimitives.ts
 * @brief Renders discrete geometric primitives (points, segments, lines, circles, ellipses, polygons, labels) onto Canvas 2D.
 */

import type {
  CircleGeometry,
  EllipseGeometry,
  LabelGeometry,
  LineGeometry,
  Point2D,
  PointValue,
  SegmentGeometry,
  ThemeColors,
} from '../types';
import type { Camera } from './camera';

/**
 * @brief Normalizes scalar, array, or MathJS Matrix coordinate entries to plain JS arrays.
 * @param val Coordinate scalar or array-like container.
 * @returns Array of numeric values.
 */
function toNumberArray(val: unknown): number[] {
  if (val && typeof (val as { toArray?: () => number[] }).toArray === 'function') {
    return (val as { toArray: () => number[] }).toArray();
  }
  return Array.isArray(val) ? (val as number[]) : [Number(val)];
}

/**
 * @brief Renders one or more discrete mathematical points onto the 2D canvas.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Coordinate payload (scalar or array-valued x and y).
 * @param color Fill and stroke color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param style Marker shape ('circle', 'cross', or 'diamond').
 */
export function plotPoint(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: PointValue,
  color: string,
  width: number,
  height: number,
  style?: 'circle' | 'cross' | 'diamond'
): void {
  const xArr = toNumberArray(data.x);
  const yArr = toNumberArray(data.y);
  const len = Math.max(xArr.length, yArr.length);

  for (let i = 0; i < len; i++) {
    const x = xArr[i % xArr.length];
    const y = yArr[i % yArr.length];
    if (Number.isNaN(x) || Number.isNaN(y)) continue;

    const p = camera.mathToScreen(x, y, width, height);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();

    const s = style || 'circle';
    const r = 6;

    if (s === 'circle') {
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (s === 'cross') {
      ctx.moveTo(p.x - r, p.y - r);
      ctx.lineTo(p.x + r, p.y + r);
      ctx.moveTo(p.x + r, p.y - r);
      ctx.lineTo(p.x - r, p.y + r);
      ctx.stroke();
    } else if (s === 'diamond') {
      ctx.moveTo(p.x, p.y - r - 2);
      ctx.lineTo(p.x + r + 2, p.y);
      ctx.lineTo(p.x, p.y + r + 2);
      ctx.lineTo(p.x - r - 2, p.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * @brief Renders a finite geometric line segment with circular endpoint markers.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Segment endpoint coordinates {x1, y1, x2, y2}.
 * @param color Stroke and endpoint fill color.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param lw Stroke thickness in pixels.
 */
export function plotSegment(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: SegmentGeometry,
  color: string,
  width: number,
  height: number,
  lw: number
): void {
  const p1 = camera.mathToScreen(data.x1, data.y1, width, height);
  const p2 = camera.mathToScreen(data.x2, data.y2, width, height);

  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p1.x, p1.y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p2.x, p2.y, 4, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * @brief Renders an infinite line in either parametric (px, py, dx, dy) or implicit (a, b, c) form.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Line geometry descriptor.
 * @param color Stroke color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param lineWidth Stroke thickness in pixels.
 */
export function plotLine(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: LineGeometry | null | undefined,
  color: string,
  width: number,
  height: number,
  lineWidth: number
): void {
  if (!data) return;

  const minMath = camera.screenToMath(0, height, width, height);
  const maxMath = camera.screenToMath(width, 0, width, height);

  let p1X: number;
  let p1Y: number;
  let p2X: number;
  let p2Y: number;

  if ('px' in data) {
    const diag = Math.hypot(maxMath.x - minMath.x, maxMath.y - minMath.y) * 2;
    const len = Math.hypot(data.dx, data.dy);
    const ndx = len > 0 ? data.dx / len : 1;
    const ndy = len > 0 ? data.dy / len : 0;
    p1X = data.px - ndx * diag;
    p1Y = data.py - ndy * diag;
    p2X = data.px + ndx * diag;
    p2Y = data.py + ndy * diag;
  } else if ('a' in data) {
    const { a, b, c } = data;
    if (Math.abs(b) > 1e-6) {
      p1X = minMath.x - 10;
      p1Y = -(a * p1X + c) / b;
      p2X = maxMath.x + 10;
      p2Y = -(a * p2X + c) / b;
    } else if (Math.abs(a) > 1e-6) {
      p1X = -c / a;
      p1Y = minMath.y - 10;
      p2X = -c / a;
      p2Y = maxMath.y + 10;
    } else {
      return;
    }
  } else {
    return;
  }

  const sp1 = camera.mathToScreen(p1X, p1Y, width, height);
  const sp2 = camera.mathToScreen(p2X, p2Y, width, height);

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(sp1.x, sp1.y);
  ctx.lineTo(sp2.x, sp2.y);
  ctx.stroke();
}

/**
 * @brief Renders an axis-aligned ellipse on the 2D canvas.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Ellipse center and semi-axis lengths.
 * @param color Stroke color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param lineWidth Stroke thickness in pixels.
 */
export function plotEllipse(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: EllipseGeometry,
  color: string,
  width: number,
  height: number,
  lineWidth: number
): void {
  if (
    Number.isNaN(data.cx) ||
    Number.isNaN(data.cy) ||
    Number.isNaN(data.rx) ||
    Number.isNaN(data.ry) ||
    data.rx < 0 ||
    data.ry < 0
  ) {
    return;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;

  const sc = camera.mathToScreen(data.cx, data.cy, width, height);
  const srx = data.rx * camera.state.zoom;
  const sry = data.ry * camera.state.zoom;

  ctx.beginPath();
  ctx.ellipse(sc.x, sc.y, srx, sry, 0, 0, 2 * Math.PI);
  ctx.stroke();
}

/**
 * @brief Renders a closed polygon with translucent fill and vertex markers.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param points Ordered vertex list in mathematical space.
 * @param color Fill and stroke color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param pointStyle Marker style applied to polygon vertices.
 */
export function plotPolygon(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  points: Point2D[],
  color: string,
  width: number,
  height: number,
  pointStyle?: 'circle' | 'cross' | 'diamond'
): void {
  if (points.length < 2) return;

  ctx.fillStyle = color;
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = camera.mathToScreen(points[i].x, points[i].y, width, height);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1.0;
  ctx.stroke();

  for (const pt of points) {
    plotPoint(ctx, camera, pt, color, width, height, pointStyle);
  }
}

/**
 * @brief Renders a circle defined by center and positive radius.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Circle center and radius.
 * @param color Stroke and translucent fill color.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param lw Stroke thickness in pixels.
 */
export function plotCircle(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: CircleGeometry,
  color: string,
  width: number,
  height: number,
  lw: number
): void {
  if (Number.isNaN(data.cx) || Number.isNaN(data.cy) || Number.isNaN(data.r) || data.r <= 0) {
    return;
  }

  const screenR = data.r * camera.state.zoom;
  const center = camera.mathToScreen(data.cx, data.cy, width, height);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;

  ctx.beginPath();
  ctx.arc(center.x, center.y, screenR, 0, Math.PI * 2);
  ctx.globalAlpha = 0.1;
  ctx.fill();
  ctx.globalAlpha = 1.0;
  ctx.stroke();
}

/**
 * @brief Renders a text label with theme-matched halo outline at mathematical coordinates.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param data Label coordinates and string text.
 * @param color Foreground text color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param themeColors Theme palette supplying background halo color.
 */
export function plotLabel(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  data: LabelGeometry,
  color: string,
  width: number,
  height: number,
  themeColors: ThemeColors
): void {
  if (Number.isNaN(data.x) || Number.isNaN(data.y) || !data.text) return;

  const p = camera.mathToScreen(data.x, data.y, width, height);

  ctx.font = 'bold 16px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.strokeStyle = themeColors.bg;
  ctx.lineWidth = 4;
  ctx.strokeText(data.text, p.x, p.y - 15);

  ctx.fillStyle = color;
  ctx.fillText(data.text, p.x, p.y - 15);
}
