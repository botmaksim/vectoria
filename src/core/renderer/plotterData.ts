/**
 * @file plotterData.ts
 * @brief Mathematical rendering utilities for Discrete Fourier Transforms, Voronoi diagrams, and Delaunay triangulations.
 */

import { Delaunay } from 'd3-delaunay';
import type { Point2D } from '../types';
import type { Camera } from './camera';

/**
 * @brief Cached DFT frequency coefficient entry keyed by expression ID.
 */
interface FourierCacheEntry {
  /** @brief Sorted DFT components ordered by descending amplitude. */
  coeffs: { freq: number; r: number; phase: number }[];
  /** @brief Checksum of input point coordinates used to detect table edits. */
  hash: number;
}

/** @brief Memoized Discrete Fourier Transform coefficients indexed by expression ID. */
const fourierCache = new Map<string, FourierCacheEntry>();

/**
 * @brief Clears the internal Fourier coefficient cache (primarily for test isolation).
 */
export function clearFourierCache(): void {
  fourierCache.clear();
}

/**
 * @brief Normalizes heterogeneous point items ({x, y} objects or [x, y] tuples) into flat coordinate arrays.
 * @param dataList Array of point entries.
 * @returns Flat interleaved numeric array [x0, y0, x1, y1, ...].
 */
function processPoints(dataList: unknown[]): number[] {
  const flatPts: number[] = [];
  for (const item of dataList) {
    if (
      item &&
      typeof (item as Point2D).x === 'number' &&
      typeof (item as Point2D).y === 'number'
    ) {
      flatPts.push((item as Point2D).x, (item as Point2D).y);
    } else if (
      Array.isArray(item) &&
      item.length >= 2 &&
      typeof item[0] === 'number' &&
      typeof item[1] === 'number'
    ) {
      flatPts.push(item[0], item[1]);
    }
  }
  return flatPts;
}

/**
 * @brief Computes DFT epicycles for a coordinate sequence and renders rotating epicycle circles and vector chain.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param dataList Ordered point coordinates defining the closed contour.
 * @param color Endpoint indicator hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param time Simulation time parameter t.
 * @param id Unique identifier used to cache computed DFT coefficients.
 * @returns Final endpoint coordinates {x, y} for optional trace trails, or undefined when empty.
 */
export function plotFourier(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  dataList: unknown[],
  color: string,
  width: number,
  height: number,
  time: number,
  id: string
): Point2D | undefined {
  if (!dataList || dataList.length === 0) return undefined;

  const pts: Point2D[] = [];
  let stateHash = 0;
  for (const item of dataList) {
    if (
      item &&
      typeof (item as Point2D).x === 'number' &&
      typeof (item as Point2D).y === 'number'
    ) {
      const pt = item as Point2D;
      pts.push(pt);
      stateHash += (pt.x + pt.y) * pts.length;
    } else if (
      Array.isArray(item) &&
      item.length >= 2 &&
      typeof item[0] === 'number' &&
      typeof item[1] === 'number'
    ) {
      pts.push({ x: item[0], y: item[1] });
      stateHash += (item[0] + item[1]) * pts.length;
    }
  }

  const N = pts.length;
  if (N === 0) return undefined;

  const cached = fourierCache.get(id);
  let coeffs = cached?.coeffs;

  if (!coeffs || cached?.hash !== stateHash) {
    coeffs = [];
    for (let k = 0; k < N; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < N; n++) {
        const angle = (2 * Math.PI * k * n) / N;
        re += pts[n].x * Math.cos(angle) + pts[n].y * Math.sin(angle);
        im += -pts[n].x * Math.sin(angle) + pts[n].y * Math.cos(angle);
      }
      re /= N;
      im /= N;
      coeffs.push({
        freq: k,
        r: Math.hypot(re, im),
        phase: Math.atan2(im, re),
      });
    }
    coeffs.sort((a, b) => b.r - a.r);
    fourierCache.set(id, { coeffs, hash: stateHash });
  }

  let x = 0;
  let y = 0;
  ctx.lineWidth = 1;
  const t = (time % 10) / 10;

  for (const c of coeffs) {
    const prevX = x;
    const prevY = y;
    const angle = c.freq * t * Math.PI * 2 + c.phase;
    x += c.r * Math.cos(angle);
    y += c.r * Math.sin(angle);

    ctx.strokeStyle = 'rgba(150, 150, 150, 0.3)';
    const c1Sc = camera.mathToScreen(prevX, prevY, width, height);
    const radSc = camera.mathToScreen(prevX + c.r, prevY, width, height).x - c1Sc.x;

    if (radSc > 0.5) {
      ctx.beginPath();
      ctx.arc(c1Sc.x, c1Sc.y, radSc, 0, Math.PI * 2);
      ctx.stroke();
    }

    const c2Sc = camera.mathToScreen(x, y, width, height);
    ctx.beginPath();
    ctx.moveTo(c1Sc.x, c1Sc.y);
    ctx.lineTo(c2Sc.x, c2Sc.y);
    ctx.stroke();
  }

  const headSc = camera.mathToScreen(x, y, width, height);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(headSc.x, headSc.y, 3, 0, Math.PI * 2);
  ctx.fill();

  return { x, y };
}

/**
 * @brief Renders a Voronoi spatial partitioning diagram clipped to the visible viewport bounds.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param dataList Point cloud array.
 * @param color Cell edge stroke hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 */
export function plotVoronoi(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  dataList: unknown[],
  color: string,
  width: number,
  height: number
): void {
  const pts = processPoints(dataList);
  if (pts.length < 4) return;

  const minMath = camera.screenToMath(0, height, width, height);
  const maxMath = camera.screenToMath(width, 0, width, height);

  const delaunay = new Delaunay(pts);
  const voronoi = delaunay.voronoi([
    minMath.x - 10,
    minMath.y - 10,
    maxMath.x + 10,
    maxMath.y + 10,
  ]);

  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5;

  ctx.beginPath();
  for (let i = 0; i < pts.length / 2; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly) continue;
    for (let j = 0; j < poly.length; j++) {
      const sc = camera.mathToScreen(poly[j][0], poly[j][1], width, height);
      if (j === 0) ctx.moveTo(sc.x, sc.y);
      else ctx.lineTo(sc.x, sc.y);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1.0;
}

/**
 * @brief Renders a Delaunay triangulation mesh over a 2D point cloud.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param dataList Point cloud array (requires at least 3 points).
 * @param color Mesh triangle stroke hex color string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 */
export function plotDelaunay(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  dataList: unknown[],
  color: string,
  width: number,
  height: number
): void {
  const pts = processPoints(dataList);
  if (pts.length < 6) return;

  const delaunay = new Delaunay(pts);
  const triangles = delaunay.triangles;

  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let i = 0; i < triangles.length; i += 3) {
    const t0 = triangles[i];
    const t1 = triangles[i + 1];
    const t2 = triangles[i + 2];
    const p0 = camera.mathToScreen(pts[t0 * 2], pts[t0 * 2 + 1], width, height);
    const p1 = camera.mathToScreen(pts[t1 * 2], pts[t1 * 2 + 1], width, height);
    const p2 = camera.mathToScreen(pts[t2 * 2], pts[t2 * 2 + 1], width, height);
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p0.x, p0.y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1.0;
}
