/**
 * @file plotter.ts
 * @brief Main Canvas 2D rendering orchestration pipeline.
 * @details Renders the coordinate grid, updates fading motion traces, draws all compiled math/geometric/physics items, and extracts Points of Interest.
 */

import type {
  CompiledEquation,
  EvaluationScope,
  PhysicsItem,
  Point2D,
  PointOfInterest,
  PointValue,
  ThemeColors,
} from '../types';
import { physicsEngine } from '../math/physicsEngine';
import { Logger } from '../../utils/logger';
import type { Camera } from './camera';
import { plotDelaunay, plotFourier, plotVoronoi } from './plotterData';
import { plotAdaptive, plotIntegral, plotParametric } from './plotterFunctions';
import { drawGrid } from './plotterGrid';
import { findIntersections, plotMarchingSquares } from './plotterImplicit';
import {
  plotCircle,
  plotEllipse,
  plotLabel,
  plotLine,
  plotPoint,
  plotPolygon,
  plotSegment,
} from './plotterPrimitives';
import { plotVectorField } from './plotterVectorField';

export type { CompiledEquation, ThemeColors };

/** @brief Historical point samples per traced expression ID for fading motion trails. */
const traceHistory = new Map<string, { x: number; y: number; alpha: number }[]>();

/**
 * @brief Clears stored fading trace trails (used on scene reset or in unit tests).
 */
export function clearTraceHistory(): void {
  traceHistory.clear();
}

/**
 * @brief Converts scalar, array, or MathJS Matrix coordinate entries to plain numeric arrays.
 * @param val Raw coordinate container.
 * @returns Array of numbers.
 */
function toCoords(val: unknown): number[] {
  if (val && typeof (val as { toArray?: () => number[] }).toArray === 'function') {
    return (val as { toArray: () => number[] }).toArray();
  }
  return Array.isArray(val) ? (val as number[]) : [Number(val)];
}

/**
 * @brief Appends a sample to an entity's motion trail and strokes fading line segments across historical positions.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param id Unique trace channel key.
 * @param x Current mathematical X coordinate.
 * @param y Current mathematical Y coordinate.
 * @param color Trail stroke color hex string.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 */
function drawTrace(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  id: string,
  x: number,
  y: number,
  color: string,
  width: number,
  height: number
): void {
  let history = traceHistory.get(id);
  if (!history) {
    history = [];
    traceHistory.set(id, history);
  }
  history.push({ x, y, alpha: 1.0 });

  for (let i = 1; i < history.length; i++) {
    const p1 = camera.mathToScreen(history[i - 1].x, history[i - 1].y, width, height);
    const p2 = camera.mathToScreen(history[i].x, history[i].y, width, height);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = history[i].alpha;
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;
}

/**
 * @brief Registers or updates a single Verlet physics node/link item and renders nodes on canvas.
 * @param ctx 2D canvas rendering context.
 * @param camera Active Camera viewport projection.
 * @param eq Parent compiled equation descriptor.
 * @param item Physics node or constraint item.
 * @param activePhysicsNodes Mutable set collecting active node IDs for stale node purging.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 */
function renderPhysicsItem(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  eq: CompiledEquation,
  item: PhysicsItem,
  activePhysicsNodes: Set<string>,
  width: number,
  height: number
): void {
  if (item.id && item.x !== undefined && item.y !== undefined) {
    if (!physicsEngine.nodes.has(item.id)) {
      physicsEngine.registerNode(item.id, item.x, item.y, item.pinned);
    } else if (item.pinned) {
      const node = physicsEngine.nodes.get(item.id)!;
      node.x = item.x;
      node.y = item.y;
      node.oldX = item.x;
      node.oldY = item.y;
      node.pinned = true;
    }
    activePhysicsNodes.add(item.id);
    const simNode = physicsEngine.nodes.get(item.id)!;

    if (eq.isTraced) {
      drawTrace(ctx, camera, `${eq.id}_${item.id}`, simNode.x, simNode.y, eq.color, width, height);
    }
    plotPoint(ctx, camera, { x: simNode.x, y: simNode.y }, eq.color, width, height, 'circle');
  } else if (item.nodeA && item.nodeB && item.length !== undefined) {
    physicsEngine.registerConstraint(item.nodeA, item.nodeB, item.length);
  }
}

/**
 * @brief Collects current point positions from compiled point equations to seed ODE vector-field streamlines.
 * @param equations Active compiled equations in the scene.
 * @param eqScope Variable evaluation scope.
 * @returns Array of valid 2D spawn coordinates.
 */
function collectOdeSpawners(equations: CompiledEquation[], eqScope: EvaluationScope): Point2D[] {
  const spawners: Point2D[] = [];
  for (const other of equations) {
    if (other.type === 'point' && other.pointData) {
      try {
        const raw = other.pointData(eqScope);
        if (!raw) continue;
        const items = Array.isArray(raw) ? raw : [raw];
        for (const pt of items) {
          if (typeof pt.x === 'number' && typeof pt.y === 'number') {
            spawners.push({ x: pt.x, y: pt.y });
          }
        }
      } catch (err) {
        Logger.debug('Plotter', 'Failed to evaluate ODE spawner point.', err);
      }
    }
  }
  return spawners;
}

/**
 * @brief Orchestrates Canvas 2D rendering for grids, functions, primitives, vector fields, physics, and POIs.
 * @param ctx 2D canvas rendering context.
 * @param equations Compiled equations scheduled for CPU Canvas 2D rendering.
 * @param camera Active Camera viewport projection.
 * @param width Logical canvas width in CSS pixels.
 * @param height Logical canvas height in CSS pixels.
 * @param scope Active runtime variable evaluation scope.
 * @param themeColors Theme color tokens for grid, axes, and labels.
 * @param gridType Coordinate grid mode ('cartesian', 'polar', or 'none').
 * @param dt Elapsed frame time in seconds used to fade trace trails and advect particles.
 * @returns Discovered Points of Interest (roots, intersections, Y-intercepts) in math coordinates.
 */
export function plotExpressions(
  ctx: CanvasRenderingContext2D,
  equations: CompiledEquation[],
  camera: Camera,
  width: number,
  height: number,
  scope: EvaluationScope,
  themeColors: ThemeColors,
  gridType: string = 'cartesian',
  dt: number = 0.016
): PointOfInterest[] {
  ctx.clearRect(0, 0, width, height);

  if (gridType !== 'none') {
    drawGrid(ctx, camera, width, height, themeColors, gridType);
  }

  for (const history of traceHistory.values()) {
    for (let i = history.length - 1; i >= 0; i--) {
      history[i].alpha -= dt * 0.5;
      if (history[i].alpha <= 0) history.splice(i, 1);
    }
  }

  physicsEngine.clearConstraints();
  const activePhysicsNodes = new Set<string>();

  for (const eq of equations) {
    try {
      const isSelected = Boolean(eq.selected);
      if (eq.lineStyle === 'dashed') {
        ctx.setLineDash([10, 10]);
      } else if (eq.lineStyle === 'dotted') {
        ctx.setLineDash([2, 6]);
      } else {
        ctx.setLineDash([]);
      }

      const lw = (eq.lineWidth || 2) + (isSelected ? 3 : 0);
      const eqScope = eq.glslUniformsScope || scope;

      if ((eq.type === 'explicit' || eq.type === 'regression') && eq.fnExplicit) {
        plotAdaptive(ctx, camera, eq.fnExplicit, eq.color, width, height, eqScope, lw);
      } else if (eq.type === 'implicit' && eq.fnImplicit) {
        plotMarchingSquares(ctx, camera, eq.fnImplicit, eq.color, width, height, eqScope, false);
      } else if (eq.type === 'inequality' && eq.fnImplicit && eq.operator) {
        plotMarchingSquares(
          ctx,
          camera,
          eq.fnImplicit,
          eq.color,
          width,
          height,
          eqScope,
          true,
          eq.operator
        );
      } else if (eq.type === 'point' && eq.pointData) {
        const data = eq.pointData(eqScope);
        if (data) {
          const items: PointValue[] = Array.isArray(data) ? data : [data];
          for (let idx = 0; idx < items.length; idx++) {
            const item = items[idx];
            const ptsX = toCoords(item.x);
            const ptsY = toCoords(item.y);
            for (let i = 0; i < Math.max(ptsX.length, ptsY.length); i++) {
              const px = ptsX[i % ptsX.length];
              const py = ptsY[i % ptsY.length];
              if (typeof px !== 'number' || typeof py !== 'number') continue;
              if (eq.isTraced) {
                drawTrace(
                  ctx,
                  camera,
                  eq.id + (items.length > 1 ? `_${i}` : ''),
                  px,
                  py,
                  eq.color,
                  width,
                  height
                );
              }
              if (isSelected) {
                const screenP = camera.mathToScreen(px, py, width, height);
                ctx.strokeStyle = 'rgba(128, 128, 128, 0.5)';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(screenP.x, screenP.y, 10, 0, Math.PI * 2);
                ctx.stroke();
              }
              plotPoint(ctx, camera, { x: px, y: py }, eq.color, width, height, eq.pointStyle);
            }
          }
        }
      } else if (eq.type === 'parametric' && eq.fnParametric) {
        plotParametric(
          ctx,
          camera,
          eq.fnParametric,
          eq.color,
          width,
          height,
          eqScope,
          eq.paramBounds,
          lw
        );
      } else if (eq.type === 'integral' && eq.fnExplicit && eq.boundsFn) {
        plotIntegral(
          ctx,
          camera,
          eq.fnExplicit,
          eq.boundsFn,
          eq.color,
          width,
          height,
          eqScope,
          themeColors
        );
      } else if (eq.type === 'segment' && eq.segmentData) {
        const data = eq.segmentData(eqScope);
        if (data) plotSegment(ctx, camera, data, eq.color, width, height, lw);
      } else if (eq.type === 'line' && eq.lineData) {
        const data = eq.lineData(eqScope);
        if (data) {
          const lines = Array.isArray(data) ? data : [data];
          for (const l of lines) {
            plotLine(ctx, camera, l, eq.color, width, height, lw);
          }
        }
      } else if (eq.type === 'ellipse' && eq.ellipseData) {
        const data = eq.ellipseData(eqScope);
        if (data) plotEllipse(ctx, camera, data, eq.color, width, height, lw);
      } else if (eq.type === 'polygon' && eq.polygonData) {
        const data = eq.polygonData(eqScope);
        if (data) plotPolygon(ctx, camera, data, eq.color, width, height, eq.pointStyle);
      } else if (eq.type === 'circle' && eq.circleData) {
        const data = eq.circleData(eqScope);
        if (data) plotCircle(ctx, camera, data, eq.color, width, height, lw);
      } else if (eq.type === 'label' && eq.labelData) {
        const data = eq.labelData(eqScope);
        if (data) plotLabel(ctx, camera, data, eq.color, width, height, themeColors);
      } else if (eq.type === 'fourier' && eq.dataFn) {
        const data = eq.dataFn(eqScope);
        if (data) {
          const head = plotFourier(
            ctx,
            camera,
            data,
            eq.color,
            width,
            height,
            typeof scope.t === 'number' ? scope.t : 0,
            eq.id
          );
          if (head && eq.isTraced) {
            drawTrace(ctx, camera, eq.id, head.x, head.y, eq.color, width, height);
          }
        }
      } else if (eq.type === 'voronoi' && eq.dataFn) {
        const data = eq.dataFn(eqScope);
        if (data) plotVoronoi(ctx, camera, data, eq.color, width, height);
      } else if (eq.type === 'delaunay' && eq.dataFn) {
        const data = eq.dataFn(eqScope);
        if (data) plotDelaunay(ctx, camera, data, eq.color, width, height);
      } else if (eq.type === 'vectorField' && eq.vectorData) {
        const spawners = collectOdeSpawners(equations, eqScope);
        plotVectorField(ctx, camera, eq.vectorData, eq.color, width, height, eqScope, dt, spawners);
      } else if (eq.type === 'physicsNode' && eq.physicsData) {
        const result = eq.physicsData(eqScope);
        if (result) {
          const items = Array.isArray(result) ? result : [result];
          for (const item of items) {
            renderPhysicsItem(ctx, camera, eq, item, activePhysicsNodes, width, height);
          }
        }
      } else if (eq.type === 'physicsLink' && eq.physicsData) {
        const link = eq.physicsData(eqScope);
        if (link && !Array.isArray(link) && link.nodeA && link.nodeB && link.length !== undefined) {
          physicsEngine.registerConstraint(link.nodeA, link.nodeB, link.length);
        }
      }
    } catch (err) {
      Logger.debug('Plotter', `Skipped rendering error for expression ${eq.id}.`, err);
    }
  }

  for (const constraint of physicsEngine.constraints) {
    const a = physicsEngine.nodes.get(constraint.nodeA);
    const b = physicsEngine.nodes.get(constraint.nodeB);
    if (a && b) {
      plotSegment(
        ctx,
        camera,
        { x1: a.x, y1: a.y, x2: b.x, y2: b.y },
        themeColors.text,
        width,
        height,
        2
      );
    }
  }

  for (const id of physicsEngine.nodes.keys()) {
    if (!activePhysicsNodes.has(id)) {
      physicsEngine.nodes.delete(id);
    }
  }

  ctx.setLineDash([]);
  return findIntersections(ctx, camera, equations, width, height, scope);
}
