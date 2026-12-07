/**
 * @file canvasEvents.ts
 * @brief Stateful CAD tool pointer-down interaction handler isolated from GraphCanvas DOM lifecycle.
 * @details Translates pointer coordinates and hovered/clicked primitives into geometric constructions (points, segments, lines, circles, polygons, conics, tangents, intersections) or element deletion.
 */

import type { CompiledEquation, EvaluationScope, Expression, Point2D } from '../../core/types';
import type { ToolMode } from '../../state/tools';
import { hitTestCurve, hitTestPoint } from './hitTesting';
import { generateAutoName } from './sceneEvaluator';

/**
 * @brief Mutable multi-step construction state tracked while using CAD geometry tools.
 */
export interface ToolInteractionState {
  /** @brief Starting point name for two-point Segment tool. */
  segmentStartPoint: string | null;
  /** @brief Accumulated vertex names for Polygon tool. */
  polygonPoints: string[];
  /** @brief Center point name for two-point Circle tool. */
  circleStartPoint: string | null;
  /** @brief Accumulated point names for 3-point Circle tool. */
  circle3PtsPoints: string[];
  /** @brief Accumulated point names for Midpoint tool. */
  midpointPoints: string[];
  /** @brief Selected [point/line, line/point] pair for Perpendicular tool. */
  perpendicularObjects: string[];
  /** @brief Selected [point/line, line/point] pair for Parallel tool. */
  parallelObjects: string[];
  /** @brief Accumulated 5 point/tangent names for Conic tool. */
  conicPoints: string[];
  /** @brief First point name for infinite Line tool. */
  lineStartPoint: string | null;
  /** @brief First point name for PerpendicularBisector tool. */
  perpBisectorStartPoint: string | null;
  /** @brief Accumulated 3 points for AngleBisector tool. */
  angleBisectorPoints: string[];
  /** @brief Selected curve/line pair for Intersect or 2-line AngleBisector tool. */
  intersectLines: string[];
  /** @brief First clicked source object (point or curve) for Tangent tool. */
  tangentStartPoint: string | null;
}

/**
 * @brief Creates a clean, reset ToolInteractionState instance.
 * @returns Fresh ToolInteractionState with empty selections.
 */
export function createInitialToolState(): ToolInteractionState {
  return {
    segmentStartPoint: null,
    polygonPoints: [],
    circleStartPoint: null,
    circle3PtsPoints: [],
    midpointPoints: [],
    perpendicularObjects: [],
    parallelObjects: [],
    conicPoints: [],
    lineStartPoint: null,
    perpBisectorStartPoint: null,
    angleBisectorPoints: [],
    intersectLines: [],
    tangentStartPoint: null,
  };
}

/**
 * @brief Context required by `handleToolPointerDown` to execute CAD tools without direct Svelte component state.
 */
export interface ToolPointerContext {
  /** @brief Currently active tool mode. */
  tool: ToolMode;
  /** @brief Click position in mathematical coordinates. */
  mathP: Point2D;
  /** @brief Current viewport zoom (pixels per unit). */
  zoom: number;
  /** @brief Compiled equations rendered in the latest frame. */
  equations: CompiledEquation[];
  /** @brief Evaluation scope from the latest frame. */
  scope: EvaluationScope;
  /** @brief Current list of workspace expressions used for auto-naming. */
  expressions: Expression[];
  /** @brief Currently hovered point id, if any. */
  hoveredPointId: string | null;
  /** @brief Currently hovered curve id, if any. */
  hoveredCurveId: string | null;
  /** @brief Mutable multi-click construction state. */
  state: ToolInteractionState;
  /** @brief Callback adding a newly constructed expression text string. */
  addExpression: (text: string) => void;
  /** @brief Callback removing an expression by id. */
  removeExpression: (id: string) => void;
  /** @brief Callback updating the selected expression highlight. */
  selectExpression: (id: string | null) => void;
}

/** @brief Multi-object geometry tool modes sharing unified hit-testing. */
const MULTI_STEP_TOOLS: ToolMode[] = [
  'line',
  'perpBisector',
  'perpendicular',
  'parallel',
  'conic',
  'tangent',
  'midpoint',
  'circle3pts',
  'intersect',
  'angleBisector',
];

/**
 * @brief Resolves or creates a named point at `mathP`, adding a point expression when no existing named point was clicked.
 * @param clickedPointName Existing point variable name if clicked directly, or null.
 * @param mathP Fallback click coordinates.
 * @param expressions Current expression list for auto-naming.
 * @param addExpression Callback creating a new point expression when needed.
 * @returns Variable name of the resolved or newly created point.
 */
function resolveOrCreatePoint(
  clickedPointName: string | null | undefined,
  mathP: Point2D,
  expressions: Expression[],
  addExpression: (text: string) => void
): string {
  if (clickedPointName) return clickedPointName;
  const ptName = generateAutoName('P', expressions);
  addExpression(`${ptName} = [${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)}]`);
  return ptName;
}

/**
 * @brief Handles pointer-down interactions across navigation selection, CAD construction tools, and delete mode.
 * @param ctx ToolPointerContext encapsulating inputs and store mutation callbacks.
 * @returns True if the event was consumed by selection or a CAD tool; false if canvas panning/zooming should begin.
 */
export function handleToolPointerDown(ctx: ToolPointerContext): boolean {
  const {
    tool,
    mathP,
    zoom,
    equations,
    scope,
    expressions,
    hoveredPointId,
    hoveredCurveId,
    state,
    addExpression,
    removeExpression,
    selectExpression,
  } = ctx;

  if (tool === 'move') {
    const ptHit = hitTestPoint(equations, scope, mathP, zoom, 15);
    if (ptHit) {
      selectExpression(ptHit.id.split('_')[0]);
      return false;
    }
    const curveHit = hitTestCurve(equations, scope, mathP, zoom, 15, {
      includeImplicitAndParametric: false,
      allowedTypes: ['segment', 'line', 'circle', 'ellipse', 'explicit'],
    });
    if (curveHit) {
      selectExpression(curveHit.id.split('_')[0]);
    } else {
      selectExpression(null);
    }
    return false;
  }

  if (tool === 'point') {
    const pId = generateAutoName('P', expressions);
    if (hoveredCurveId) {
      const target = equations.find((e) => e.id === hoveredCurveId);
      if (target && target.name) {
        addExpression(
          `${pId} = PointOn(${target.name}, ${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)})`
        );
        return true;
      }
    }
    addExpression(`${pId} = [${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)}]`);
    return true;
  }

  const hoveredPointName = hoveredPointId
    ? (equations.find((e) => e.id === hoveredPointId)?.name ?? null)
    : null;

  if (tool === 'segment') {
    if (!state.segmentStartPoint) {
      state.segmentStartPoint = resolveOrCreatePoint(
        hoveredPointName,
        mathP,
        expressions,
        addExpression
      );
    } else {
      const endPointName = resolveOrCreatePoint(
        hoveredPointName,
        mathP,
        expressions,
        addExpression
      );
      if (state.segmentStartPoint !== endPointName) {
        addExpression(
          `${generateAutoName('s', expressions)} = Segment(${state.segmentStartPoint}, ${endPointName})`
        );
      }
      state.segmentStartPoint = null;
    }
    return true;
  }

  if (tool === 'polygon') {
    const ptName = resolveOrCreatePoint(hoveredPointName, mathP, expressions, addExpression);
    if (state.polygonPoints.length > 2 && state.polygonPoints[0] === ptName) {
      for (let i = 0; i < state.polygonPoints.length; i++) {
        const p1 = state.polygonPoints[i];
        const p2 = state.polygonPoints[(i + 1) % state.polygonPoints.length];
        addExpression(`${generateAutoName('s', expressions, i)} = Segment(${p1}, ${p2})`);
      }
      addExpression(
        `${generateAutoName('poly', expressions)} = Polygon(${state.polygonPoints.join(', ')})`
      );
      state.polygonPoints = [];
    } else {
      state.polygonPoints.push(ptName);
    }
    return true;
  }

  if (tool === 'circle') {
    if (!state.circleStartPoint) {
      state.circleStartPoint = resolveOrCreatePoint(
        hoveredPointName,
        mathP,
        expressions,
        addExpression
      );
    } else {
      const endPointName = resolveOrCreatePoint(
        hoveredPointName,
        mathP,
        expressions,
        addExpression
      );
      if (state.circleStartPoint !== endPointName) {
        addExpression(
          `${generateAutoName('c', expressions)} = Circle(${state.circleStartPoint}, ${endPointName})`
        );
      }
      state.circleStartPoint = null;
    }
    return true;
  }

  if (MULTI_STEP_TOOLS.includes(tool)) {
    const ptHit = hitTestPoint(equations, scope, mathP, zoom, 15, { requireName: true });
    const clickedPointName = ptHit?.name ?? null;
    let clickedLineName: string | null = null;
    let clickedCurveName: string | null = null;

    if (!clickedPointName) {
      const curveHit = hitTestCurve(equations, scope, mathP, zoom, 15, {
        includeImplicitAndParametric: true,
        allowedTypes: ['segment', 'line', 'circle', 'ellipse', 'implicit', 'conic', 'explicit'],
      });
      if (curveHit) {
        if (curveHit.isLineOrSegment) clickedLineName = curveHit.name ?? null;
        clickedCurveName = curveHit.name ?? null;
      }
    }

    if (tool === 'intersect') {
      const targetName = clickedLineName || clickedCurveName;
      if (targetName && !state.intersectLines.includes(targetName)) {
        state.intersectLines.push(targetName);
        if (state.intersectLines.length === 2) {
          addExpression(
            `${generateAutoName('P', expressions)} = Intersect(${state.intersectLines[0]}, ${state.intersectLines[1]}, [${mathP.x.toFixed(2)}, ${mathP.y.toFixed(2)}])`
          );
          state.intersectLines = [];
        }
      }
      return true;
    }

    if (tool === 'angleBisector') {
      if (clickedLineName) {
        state.angleBisectorPoints = [];
        state.intersectLines.push(clickedLineName);
        if (state.intersectLines.length === 2) {
          addExpression(
            `${generateAutoName('L', expressions)} = AngleBisector(${state.intersectLines[0]}, ${state.intersectLines[1]})`
          );
          state.intersectLines = [];
        }
      } else {
        state.intersectLines = [];
        const ptName = resolveOrCreatePoint(clickedPointName, mathP, expressions, addExpression);
        state.angleBisectorPoints.push(ptName);
        if (state.angleBisectorPoints.length === 3) {
          addExpression(
            `${generateAutoName('L', expressions)} = AngleBisector(${state.angleBisectorPoints.join(', ')})`
          );
          state.angleBisectorPoints = [];
        }
      }
      return true;
    }

    if (tool === 'perpendicular' || tool === 'parallel') {
      const arr = tool === 'perpendicular' ? state.perpendicularObjects : state.parallelObjects;
      const ctor = tool === 'perpendicular' ? 'Perpendicular' : 'Parallel';
      if (clickedLineName && !arr.includes(clickedLineName)) {
        arr.push(clickedLineName);
      } else {
        const ptName = resolveOrCreatePoint(clickedPointName, mathP, expressions, addExpression);
        if (!arr.includes(ptName)) arr.push(ptName);
      }
      if (arr.length === 2) {
        addExpression(`${generateAutoName('L', expressions)} = ${ctor}(${arr[0]}, ${arr[1]})`);
        if (tool === 'perpendicular') state.perpendicularObjects = [];
        else state.parallelObjects = [];
      }
      return true;
    }

    if (tool === 'conic') {
      let targetName: string | null = clickedLineName || clickedCurveName;
      if (!targetName) {
        const snapPt = hitTestPoint(equations, scope, mathP, zoom, 20, {
          requireName: true,
          topmostFirst: true,
        });
        targetName = resolveOrCreatePoint(
          clickedPointName || snapPt?.name || null,
          mathP,
          expressions,
          addExpression
        );
      }
      if (!state.conicPoints.includes(targetName)) {
        state.conicPoints.push(targetName);
      }
      if (state.conicPoints.length === 5) {
        addExpression(
          `${generateAutoName('c', expressions)} = Conic(${state.conicPoints.join(', ')})`
        );
        state.conicPoints = [];
      }
      return true;
    }

    const startState =
      tool === 'line'
        ? state.lineStartPoint
        : tool === 'perpBisector'
          ? state.perpBisectorStartPoint
          : tool === 'tangent'
            ? state.tangentStartPoint
            : null;

    if (tool === 'tangent' && !startState) {
      if (clickedLineName) {
        state.tangentStartPoint = clickedLineName;
        return true;
      }
      if (clickedCurveName) {
        state.tangentStartPoint = clickedCurveName;
        return true;
      }
    }

    const needsNewPoint = !(
      tool === 'tangent' &&
      startState &&
      (clickedLineName || clickedCurveName)
    );
    const ptName = needsNewPoint
      ? resolveOrCreatePoint(clickedPointName, mathP, expressions, addExpression)
      : clickedPointName;

    if (tool === 'circle3pts') {
      const target = clickedLineName || clickedCurveName || ptName!;
      state.circle3PtsPoints.push(target);
      if (state.circle3PtsPoints.length === 3) {
        addExpression(
          `${generateAutoName('c', expressions)} = Circle(${state.circle3PtsPoints.join(', ')})`
        );
        state.circle3PtsPoints = [];
      }
      return true;
    }

    if (tool === 'midpoint') {
      if (clickedLineName && state.midpointPoints.length === 0) {
        addExpression(`${generateAutoName('P', expressions)} = Midpoint(${clickedLineName})`);
        return true;
      }
      state.midpointPoints.push(ptName!);
      if (state.midpointPoints.length === 2) {
        addExpression(
          `${generateAutoName('P', expressions)} = Midpoint(${state.midpointPoints[0]}, ${state.midpointPoints[1]})`
        );
        state.midpointPoints = [];
      }
      return true;
    }

    if (!startState) {
      if (tool === 'line') state.lineStartPoint = ptName;
      else if (tool === 'perpBisector') state.perpBisectorStartPoint = ptName;
      else state.tangentStartPoint = ptName;
    } else {
      if (tool === 'line' && ptName) {
        addExpression(`${generateAutoName('L', expressions)} = Line(${startState}, ${ptName})`);
        state.lineStartPoint = null;
      } else if (tool === 'perpBisector' && ptName) {
        addExpression(
          `${generateAutoName('L', expressions)} = PerpendicularBisector(${startState}, ${ptName})`
        );
        state.perpBisectorStartPoint = null;
      } else {
        const target = (clickedLineName || clickedCurveName || ptName)!;
        const src = startState;
        state.tangentStartPoint = null;
        const n1 = generateAutoName('L', expressions, 0);
        const n2 = generateAutoName('L', expressions, 1);
        addExpression(`${n1} = Tangent(${src}, ${target}, 1)`);
        addExpression(`${n2} = Tangent(${src}, ${target}, 2)`);
      }
    }
    return true;
  }

  if (tool === 'delete') {
    const ptHit = hitTestPoint(equations, scope, mathP, zoom, 15, { topmostFirst: true });
    if (ptHit) {
      removeExpression(ptHit.id.split('_')[0]);
      return true;
    }
    const segHit = hitTestCurve(equations, scope, mathP, zoom, 10, {
      topmostFirst: true,
      allowedTypes: ['segment'],
    });
    if (segHit) {
      removeExpression(segHit.id.split('_')[0]);
    }
    return true;
  }

  return false;
}
