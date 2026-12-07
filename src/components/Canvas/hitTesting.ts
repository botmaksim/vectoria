/**
 * @file hitTesting.ts
 * @brief Shared geometric hit-testing, snapping, and Point-of-Interest proximity utilities.
 * @details Consolidates screen/math proximity calculations for points, table entries, segments, lines, circles, ellipses, explicit curves, implicit conics, and parametric paths.
 */

import type {
  CompiledEquation,
  EvaluationScope,
  Expression,
  LineGeometry,
  Point2D,
  PointOfInterest,
  SegmentGeometry,
} from '../../core/types';
import type { Camera } from '../../core/renderer/camera';
import { Logger } from '../../utils/logger';

/** @brief Result of hitting a rendered equation or primitive on the canvas. */
export interface HitResult {
  /** @brief Identifier of the matched equation (or instance id). */
  id: string;
  /** @brief Assigned mathematical variable name if present. */
  name?: string;
  /** @brief Compiled equation type of the matched target. */
  type: CompiledEquation['type'];
  /** @brief True when the matched target is a line or segment usable for line-based CAD tools. */
  isLineOrSegment: boolean;
}

/** @brief Result of hitting an interactive table coordinate point. */
export interface TablePointHit {
  /** @brief Composite identifier `<tableId>_pt_<index>`. */
  compositeId: string;
  /** @brief Owning table expression identifier. */
  tableId: string;
  /** @brief Zero-based row index inside the table. */
  index: number;
}

/**
 * @brief Computes Euclidean distance in mathematical units from point (px, py) to a finite segment.
 * @param px Point X coordinate.
 * @param py Point Y coordinate.
 * @param seg Finite segment endpoints.
 * @returns Non-negative distance in mathematical units.
 */
export function distanceToSegment(px: number, py: number, seg: SegmentGeometry): number {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - seg.x1, py - seg.y1);
  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / l2));
  return Math.hypot(px - (seg.x1 + t * dx), py - (seg.y1 + t * dy));
}

/**
 * @brief Computes perpendicular distance in mathematical units from point (px, py) to an infinite line.
 * @param px Point X coordinate.
 * @param py Point Y coordinate.
 * @param line Parametric or implicit line descriptor.
 * @returns Non-negative distance in mathematical units, or Infinity for degenerate zero lines.
 */
export function distanceToLine(px: number, py: number, line: LineGeometry): number {
  if ('a' in line) {
    const norm = Math.hypot(line.a, line.b);
    return norm > 0 ? Math.abs(line.a * px + line.b * py + line.c) / norm : Infinity;
  }
  const len = Math.hypot(line.dx, line.dy);
  if (len === 0) return Math.hypot(px - line.px, py - line.py);
  return Math.abs((-line.dy / len) * (px - line.px) + (line.dx / len) * (py - line.py));
}

/**
 * @brief Snaps mathematical coordinates onto integer grid lines or coordinate axes when within `thresholdPx`.
 * @param mathP Raw mathematical point.
 * @param zoom Current viewport zoom (pixels per unit).
 * @param thresholdPx Pixel snapping radius (defaults to 10px).
 * @returns Snapped coordinate copy.
 */
export function snapMathPoint(mathP: Point2D, zoom: number, thresholdPx: number = 10): Point2D {
  const snapThreshold = thresholdPx / zoom;
  let x = mathP.x;
  let y = mathP.y;
  if (Math.abs(x - Math.round(x)) < snapThreshold) x = Math.round(x);
  if (Math.abs(y - Math.round(y)) < snapThreshold) y = Math.round(y);
  if (Math.abs(x) < snapThreshold) x = 0;
  if (Math.abs(y) < snapThreshold) y = 0;
  return { x, y };
}

/**
 * @brief Finds the closest rendered point equation within `thresholdPx` screen pixels.
 * @param equations Compiled equations in draw order.
 * @param scope Current evaluation scope.
 * @param mathP Pointer position in mathematical space.
 * @param zoom Current viewport zoom (pixels per math unit).
 * @param thresholdPx Pixel selection threshold.
 * @param options Optional filtering flags (`draggableOnly`, `requireName`, `topmostFirst`).
 * @returns Closest matching HitResult, or null if none lies within threshold.
 */
export function hitTestPoint(
  equations: CompiledEquation[],
  scope: EvaluationScope,
  mathP: Point2D,
  zoom: number,
  thresholdPx: number = 15,
  options: { draggableOnly?: boolean; requireName?: boolean; topmostFirst?: boolean } = {}
): HitResult | null {
  let minDist = thresholdPx;
  let matched: HitResult | null = null;
  const ordered = options.topmostFirst ? [...equations].reverse() : equations;

  for (const eq of ordered) {
    if (eq.type !== 'point' || !eq.pointData) continue;
    if (options.draggableOnly && !eq.isDraggable) continue;
    if (options.requireName && !eq.name) continue;

    try {
      const raw = eq.pointData(scope);
      if (!raw) continue;
      const pts = Array.isArray(raw) ? raw : [raw];
      for (const p of pts) {
        if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') continue;
        const dist = Math.hypot(p.x - mathP.x, p.y - mathP.y) * zoom;
        if (dist < minDist) {
          minDist = dist;
          matched = { id: eq.id, name: eq.name, type: eq.type, isLineOrSegment: false };
          if (options.topmostFirst) return matched;
        }
      }
    } catch (err) {
      Logger.debug('HitTesting', `Failed evaluating point hit test for ${eq.id}.`, err);
    }
  }
  return matched;
}

/**
 * @brief Finds the first visible data table point within `thresholdPx` screen pixels.
 * @param expressions Active workspace expressions.
 * @param mathP Pointer position in mathematical space.
 * @param zoom Current viewport zoom.
 * @param thresholdPx Pixel hover radius.
 * @returns Matching TablePointHit or null.
 */
export function hitTestTablePoint(
  expressions: Expression[],
  mathP: Point2D,
  zoom: number,
  thresholdPx: number = 15
): TablePointHit | null {
  for (const table of expressions) {
    if (table.type !== 'table' || !table.visible || !table.points) continue;
    for (let i = 0; i < table.points.length; i++) {
      const p = table.points[i];
      if (p.x === null || p.y === null) continue;
      if (Math.hypot(p.x - mathP.x, p.y - mathP.y) * zoom < thresholdPx) {
        return { compositeId: `${table.id}_pt_${i}`, tableId: table.id, index: i };
      }
    }
  }
  return null;
}

/**
 * @brief Finds a curve, segment, line, circle, ellipse, or function near `mathP` within `thresholdPx`.
 * @param equations Compiled equations in draw order.
 * @param scope Current evaluation scope.
 * @param mathP Pointer position in mathematical space.
 * @param zoom Current viewport zoom.
 * @param thresholdPx Pixel hit distance threshold.
 * @param options Optional flags (`includeImplicitAndParametric`, `topmostFirst`, `types`).
 * @returns Matching HitResult or null.
 */
export function hitTestCurve(
  equations: CompiledEquation[],
  scope: EvaluationScope,
  mathP: Point2D,
  zoom: number,
  thresholdPx: number = 12,
  options: {
    includeImplicitAndParametric?: boolean;
    topmostFirst?: boolean;
    allowedTypes?: CompiledEquation['type'][];
  } = {}
): HitResult | null {
  const ordered = options.topmostFirst ? [...equations].reverse() : equations;
  const includeExtended = options.includeImplicitAndParametric ?? true;

  for (const eq of ordered) {
    if (options.allowedTypes && !options.allowedTypes.includes(eq.type)) continue;
    try {
      let hit = false;
      if (eq.type === 'segment' && eq.segmentData) {
        const seg = eq.segmentData(scope);
        if (seg && distanceToSegment(mathP.x, mathP.y, seg) * zoom < thresholdPx) {
          hit = true;
        }
      } else if (eq.type === 'line' && eq.lineData) {
        const ld = eq.lineData(scope);
        const lines = Array.isArray(ld) ? ld : ld ? [ld] : [];
        hit = lines.some((l) => distanceToLine(mathP.x, mathP.y, l) * zoom < thresholdPx);
      } else if (eq.type === 'circle' && eq.circleData) {
        const cd = eq.circleData(scope);
        if (
          cd &&
          Math.abs(Math.hypot(mathP.x - cd.cx, mathP.y - cd.cy) - cd.r) * zoom < thresholdPx
        ) {
          hit = true;
        }
      } else if (eq.type === 'ellipse' && eq.ellipseData) {
        const ed = eq.ellipseData(scope);
        if (ed) {
          const nx = (mathP.x - ed.cx) / (ed.rx || 1);
          const ny = (mathP.y - ed.cy) / (ed.ry || 1);
          const val = Math.abs(nx * nx + ny * ny - 1);
          const gradLen = Math.hypot((2 * nx) / (ed.rx || 1), (2 * ny) / (ed.ry || 1)) || 1;
          if ((val / gradLen) * zoom < thresholdPx) {
            hit = true;
          }
        }
      } else if ((eq.type === 'explicit' || eq.type === 'regression') && eq.fnExplicit) {
        const yVal = Number(eq.fnExplicit(mathP.x, scope));
        if (!Number.isNaN(yVal) && Math.abs(yVal - mathP.y) * zoom < thresholdPx) {
          hit = true;
        }
      } else if (
        includeExtended &&
        (eq.type === 'implicit' || eq.type === 'conic') &&
        eq.fnImplicit
      ) {
        const v = eq.fnImplicit(mathP.x, mathP.y, scope);
        const eps = 1.0 / zoom;
        const gx = (eq.fnImplicit(mathP.x + eps, mathP.y, scope) - v) / eps;
        const gy = (eq.fnImplicit(mathP.x, mathP.y + eps, scope) - v) / eps;
        const gl = Math.hypot(gx, gy) || 1;
        if ((Math.abs(v) / gl) * zoom < thresholdPx) {
          hit = true;
        }
      } else if (includeExtended && eq.type === 'parametric' && eq.fnParametric) {
        const bounds = eq.paramBounds || [0, 2 * Math.PI];
        const steps = 200;
        const dt = (bounds[1] - bounds[0]) / steps;
        let minD = Infinity;
        for (let i = 0; i <= steps; i++) {
          const p = eq.fnParametric(bounds[0] + i * dt, scope);
          const d = Math.hypot(Number(p.x) - mathP.x, Number(p.y) - mathP.y);
          if (d < minD) minD = d;
        }
        if (minD * zoom < thresholdPx) {
          hit = true;
        }
      }

      if (hit) {
        return {
          id: eq.id,
          name: eq.name,
          type: eq.type,
          isLineOrSegment: eq.type === 'line' || eq.type === 'segment',
        };
      }
    } catch (err) {
      Logger.debug('HitTesting', `Curve hit test error ignored for ${eq.id}.`, err);
    }
  }
  return null;
}

/**
 * @brief Finds the first Point of Interest within `thresholdPx` pixels of the cursor for tooltip display.
 * @param pois Computed POIs from the latest frame.
 * @param cam Active Camera projection.
 * @param localX Cursor X coordinate relative to canvas left edge.
 * @param localY Cursor Y coordinate relative to canvas top edge.
 * @param rectLeft Canvas bounding box left offset for viewport-aligned tooltip coordinates.
 * @param rectTop Canvas bounding box top offset.
 * @param width Logical canvas width.
 * @param height Logical canvas height.
 * @param thresholdPx Pixel proximity threshold.
 * @returns Tooltip descriptor or null when no POI is hovered.
 */
export function hitTestPoi(
  pois: PointOfInterest[],
  cam: Camera,
  localX: number,
  localY: number,
  rectLeft: number,
  rectTop: number,
  width: number,
  height: number,
  thresholdPx: number = 15
): { screenX: number; screenY: number; text: string } | null {
  for (const poi of pois) {
    const screenP = cam.mathToScreen(poi.x, poi.y, width, height);
    if (Math.hypot(screenP.x - localX, screenP.y - localY) < thresholdPx) {
      const label =
        poi.type === 'root' ? 'Root' : poi.type === 'y-intercept' ? 'Y-intercept' : 'Intersection';
      return {
        screenX: screenP.x + rectLeft,
        screenY: screenP.y + rectTop,
        text: `${label}: (${poi.x.toFixed(2)}, ${poi.y.toFixed(2)})`,
      };
    }
  }
  return null;
}
