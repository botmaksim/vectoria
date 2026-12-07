/**
 * @file sceneEvaluator.ts
 * @brief Scene-wide definition gathering, family expansion, and multi-pass topological evaluation.
 * @details Extracts custom functions, macros, and variable dependencies across workspace expressions and resolves inter-dependent geometric entities deterministically.
 */

import type {
  CompiledEquation,
  CompiledEquationData,
  CustomFunctionMap,
  EvaluationScope,
  Expression,
} from '../../core/types';
import { preprocessMathLive } from '../../core/math/transformers';
import { Logger } from '../../utils/logger';

/** @brief Pattern matching geometric constructor names that should not be treated as inline scalar macros. */
const GEOMETRY_CTOR_REGEX =
  /^\s*(Segment|PerpendicularBisector|Line|Intersect|Midpoint|Circle|Ellipse|Parallel|Perpendicular|AngleBisector|Tangent|Polygon|Fourier|Voronoi|Delaunay|Conic|Point|PhysicsNode|PhysicsLink|PhysicsCloth|VectorField)\s*\(/i;

/** @brief Collected custom functions, symbolic macros, and multi-character identifiers across expressions. */
export interface SceneDefinitions {
  /** @brief Single-parameter custom user functions keyed by function name. */
  customFunctions: CustomFunctionMap;
  /** @brief Symbolic macro expressions keyed by variable name. */
  macros: Record<string, string>;
  /** @brief Set of all user-defined variable, function, and table column names. */
  customNames: Set<string>;
}

/** @brief Callbacks invoked while topologically resolving scene equations. */
export interface SceneResolveCallbacks {
  /** @brief Updates the formatted live evaluation summary string for an expression. */
  updateSubstitutedResult: (id: string, result: string) => void;
  /** @brief Persists optimized regression parameters and R^2. */
  updateRegressionParams: (id: string, params: Record<string, number>, rSquared: number) => void;
  /** @brief Mutates a slider value when an active action expression fires. */
  updateSliderValue: (target: string, value: number) => void;
  /** @brief Applies a 2D global linear transformation matrix to the camera. */
  setTransform: (matrix: number[][]) => void;
}

/**
 * @brief Generates the next available subscripted identifier (`prefix_{n}`) among existing expressions.
 * @param prefix Base symbol letter(s) such as 'P', 'L', 's', 'c', or 'poly'.
 * @param expressions Current list of expressions in the workspace.
 * @param offset Additional increment added to `maxIndex + 1` when creating multiple items in one action.
 * @returns Unique subscripted name such as `P_{1}`.
 */
export function generateAutoName(
  prefix: string,
  expressions: Expression[],
  offset: number = 0
): string {
  let maxIndex = 0;
  const regex = new RegExp(`^${prefix}_(?:\\{)?(\\d+)(?:\\})?\\s*=`);
  for (const expr of expressions) {
    const match = expr.text.match(regex);
    if (match) {
      const idx = parseInt(match[1], 10);
      if (idx > maxIndex) maxIndex = idx;
    }
  }
  return `${prefix}_{${maxIndex + 1 + offset}}`;
}

/**
 * @brief Scans all workspace expressions to extract custom functions, symbolic macros, and table column names.
 * @param expressions Current workspace expressions.
 * @param includeTablesAsCustom Whether table column names (`xCol`, `yCol`) should be registered in `customNames`.
 * @returns Aggregated SceneDefinitions structure.
 */
export function collectDefinitions(
  expressions: Expression[],
  includeTablesAsCustom: boolean = false
): SceneDefinitions {
  const customFunctions: CustomFunctionMap = {};
  const macros: Record<string, string> = {};
  const customNames = new Set<string>();

  for (const expr of expressions) {
    const processedText = preprocessMathLive(expr.text);
    const fnMatch = processedText.match(
      /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)\s*=(.*)$/
    );
    if (fnMatch) {
      const name = fnMatch[1];
      customFunctions[name] = { param: fnMatch[2], body: fnMatch[3].trim() };
      customNames.add(name);
    } else {
      const assignMatch = processedText.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=(.*)$/);
      if (assignMatch && !['y', 'x', 'r', 'f(x)'].includes(assignMatch[1].trim())) {
        const varName = assignMatch[1].trim();
        const rhs = assignMatch[2].trim();
        customNames.add(varName);
        if (
          varName.includes('_dt') ||
          varName.includes('_d') ||
          (rhs.match(/[a-zA-Z]/) && !GEOMETRY_CTOR_REGEX.test(rhs))
        ) {
          macros[varName] = rhs;
        }
      }
    }
    if (includeTablesAsCustom && expr.type === 'table') {
      if (expr.xCol) customNames.add(expr.xCol);
      if (expr.yCol) customNames.add(expr.yCol);
    }
  }

  return { customFunctions, macros, customNames };
}

/**
 * @brief Expands a compiled expression into render-ready CompiledEquation entries (instantiating array families if applicable).
 * @param expr Source UI Expression descriptor.
 * @param data Compiled math/geometry logic.
 * @param currentScope Active evaluation scope containing array-valued parameters.
 * @returns Array of one or more CompiledEquation instances.
 */
export function expandCompiledExpression(
  expr: Expression,
  data: CompiledEquationData,
  currentScope: EvaluationScope
): CompiledEquation[] {
  const dataVars = data.vars || [];
  const arrayVars = dataVars.filter((v) => Array.isArray(currentScope[v]));

  if (
    arrayVars.length > 0 &&
    !['fourier', 'voronoi', 'delaunay', 'regression'].includes(data.type)
  ) {
    const maxLength = Math.max(...arrayVars.map((v) => (currentScope[v] as unknown[]).length));
    const instances: CompiledEquation[] = [];
    for (let i = 0; i < maxLength; i++) {
      const instanceScope = new Proxy(currentScope, {
        get(target, prop) {
          if (typeof prop === 'string' && arrayVars.includes(prop)) {
            const arr = target[prop] as unknown[];
            return arr[Math.min(i, arr.length - 1)];
          }
          return target[prop as string];
        },
      });
      const scopedFields: Partial<CompiledEquation> = {};
      const dataRecord = data as unknown as Record<
        string,
        ((s: EvaluationScope) => unknown) | undefined
      >;
      const scopedRecord = scopedFields as unknown as Record<string, (() => unknown) | undefined>;
      for (const key of [
        'pointData',
        'segmentData',
        'polygonData',
        'circleData',
        'conicData',
        'labelData',
        'constantValue',
        'dataFn',
        'lineData',
        'actionExecute',
        'transformExecute',
      ]) {
        const fn = dataRecord[key];
        if (fn) {
          scopedRecord[key] = () => fn(instanceScope);
        }
      }

      instances.push({
        ...data,
        id: `${expr.id}_${i}`,
        name: data.name ? `${data.name}_${i}` : undefined,
        color: expr.color,
        isDraggable: false,
        fnExplicit: data.fnExplicit ? (x) => data.fnExplicit!(x, instanceScope) : undefined,
        fnImplicit: data.fnImplicit ? (x, y) => data.fnImplicit!(x, y, instanceScope) : undefined,
        fnParametric: data.fnParametric ? (t) => data.fnParametric!(t, instanceScope) : undefined,
        ...scopedFields,
        lineWidth: expr.lineWidth,
        lineStyle: expr.lineStyle,
        pointStyle: expr.pointStyle,
        glslUniformsScope: instanceScope,
        _substitutedResult: expr.substitutedResult,
        _regressionParams: expr.regressionParams,
      });
    }
    return instances;
  }

  return [
    {
      ...data,
      id: expr.id,
      color: expr.color,
      lineWidth: expr.lineWidth,
      lineStyle: expr.lineStyle,
      pointStyle: expr.pointStyle,
      _substitutedResult: expr.substitutedResult,
      _regressionParams: expr.regressionParams,
    },
  ];
}

/**
 * @brief Computes definite integral value via Simpson's rule for sidebar summary display.
 * @param eq Compiled integral equation.
 * @param scope Evaluation scope.
 * @returns Formatted area summary string (`Area: ...`).
 */
function formatIntegralSummary(eq: CompiledEquation, scope: EvaluationScope): string {
  let bounds: [number, number] = [NaN, NaN];
  try {
    bounds = eq.boundsFn!(scope);
  } catch (err) {
    Logger.debug('SceneEvaluator', 'Integral bounds evaluation error.', err);
  }
  if (Number.isNaN(bounds[0]) || Number.isNaN(bounds[1])) {
    return 'Area: NaN';
  }
  const minX = Math.min(bounds[0], bounds[1]);
  const maxX = Math.max(bounds[0], bounds[1]);
  const segments = 200;
  const dx = (maxX - minX) / segments;
  let area = 0;

  const scalarFn = (x: number): number => {
    const res = eq.fnExplicit!(x, scope);
    if (Array.isArray(res)) return Number(res[0]);
    if (res && typeof (res as { toArray?: () => unknown[] }).toArray === 'function') {
      return Number((res as { toArray: () => unknown[] }).toArray()[0]);
    }
    return Number(res);
  };

  if (dx > 0) {
    for (let i = 1; i < segments; i++) {
      area += scalarFn(minX + i * dx) * (i % 2 === 0 ? 2 : 4);
    }
    area += scalarFn(minX) + scalarFn(maxX);
    area *= dx / 3;
    if (bounds[0] > bounds[1]) area = -area;
  }

  return `Area: ${area.toPrecision(6).replace(/\.0+$/, '').replace(/\.$/, '')}`;
}

/**
 * @brief Executes a multi-pass topological resolution over scene equations, injecting named symbols into `currentScope`.
 * @param equationsToDraw Equations prepared for the current frame.
 * @param currentScope Mutable evaluation scope enriched with resolved symbols and conic uniforms.
 * @param tickerIsActive True when simulation playback is active so action expressions fire.
 * @param callbacks Side-effect handlers updating UI stores and camera transformation.
 */
export function resolveSceneEquations(
  equationsToDraw: CompiledEquation[],
  currentScope: EvaluationScope,
  tickerIsActive: boolean,
  callbacks: SceneResolveCallbacks
): void {
  let unresolved = [...equationsToDraw];
  let maxPasses = 5;

  while (unresolved.length > 0 && maxPasses > 0) {
    const nextUnresolved: CompiledEquation[] = [];
    for (const eq of unresolved) {
      try {
        let resStr = '';
        if (eq.type === 'point' && eq.pointData) {
          const ptRaw = eq.pointData(currentScope);
          const ptArr = Array.isArray(ptRaw) ? ptRaw : ptRaw ? [ptRaw] : [];
          const firstPt = ptArr.find(
            (p) =>
              typeof p.x === 'number' &&
              !Number.isNaN(p.x) &&
              typeof p.y === 'number' &&
              !Number.isNaN(p.y)
          );
          if (!firstPt) throw new Error('no valid point');
          if (eq.name) {
            currentScope[eq.name] = ptArr.length === 1 ? [firstPt.x, firstPt.y] : ptArr;
          }
          resStr =
            ptArr.length === 1
              ? `= (${Number(firstPt.x).toFixed(2)}, ${Number(firstPt.y).toFixed(2)})`
              : `${ptArr.length} points`;
        } else if (eq.type === 'line' && eq.lineData) {
          const ld = eq.lineData(currentScope);
          if (ld) {
            if (eq.name) currentScope[eq.name] = ld;
            if (!Array.isArray(ld) && 'a' in ld) {
              const norm = Math.hypot(ld.a, ld.b) || 1;
              const an = ld.a / norm;
              const bn = ld.b / norm;
              const cn = ld.c / norm;
              resStr = `${an.toFixed(2)}x ${bn >= 0 ? '+' : '-'} ${Math.abs(bn).toFixed(2)}y = ${cn.toFixed(2)}`;
            } else if (!Array.isArray(ld) && 'px' in ld) {
              const a = -ld.dy;
              const b = ld.dx;
              const c = a * ld.px + b * ld.py;
              const norm = Math.hypot(a, b) || 1;
              const an = a / norm;
              const bn = b / norm;
              const cn = c / norm;
              resStr = `${an.toFixed(2)}x ${bn >= 0 ? '+' : '-'} ${Math.abs(bn).toFixed(2)}y = ${cn.toFixed(2)}`;
            } else if (Array.isArray(ld) && ld.length > 0) {
              resStr = `${ld.length} line(s)`;
            }
          }
        } else if (eq.type === 'circle' && eq.circleData) {
          const cd = eq.circleData(currentScope);
          if (cd && !Number.isNaN(cd.cx)) {
            if (eq.name) currentScope[eq.name] = cd;
            resStr = `(x ${cd.cx >= 0 ? '-' : '+'} ${Math.abs(cd.cx).toFixed(2)})² + (y ${cd.cy >= 0 ? '-' : '+'} ${Math.abs(cd.cy).toFixed(2)})² = ${(cd.r * cd.r).toFixed(2)}`;
          }
        } else if (eq.type === 'ellipse' && eq.ellipseData) {
          const ed = eq.ellipseData(currentScope);
          if (ed && !Number.isNaN(ed.cx)) {
            if (eq.name) currentScope[eq.name] = ed;
            resStr = `(x ${ed.cx >= 0 ? '-' : '+'} ${Math.abs(ed.cx).toFixed(2)})²/${(ed.rx * ed.rx).toFixed(2)} + (y ${ed.cy >= 0 ? '-' : '+'} ${Math.abs(ed.cy).toFixed(2)})²/${(ed.ry * ed.ry).toFixed(2)} = 1`;
          }
        } else if (eq.type === 'implicit' && eq.conicData) {
          const cd = eq.conicData(currentScope);
          if (cd) {
            if (eq.name) currentScope[eq.name] = cd;
            currentScope.u_conic_a = cd.a;
            currentScope.u_conic_b = cd.b;
            currentScope.u_conic_c = cd.c;
            currentScope.u_conic_d = cd.d;
            currentScope.u_conic_e = cd.e;
            currentScope.u_conic_f = cd.f;
            currentScope.__conic_cache = cd;
            resStr = `${cd.a.toFixed(2)}x² + ${cd.b.toFixed(2)}xy + ${cd.c.toFixed(2)}y² + ${cd.d.toFixed(2)}x + ${cd.e.toFixed(2)}y + ${cd.f.toFixed(2)} = 0`;
          }
        } else if (eq.type === 'segment' && eq.segmentData) {
          const sd = eq.segmentData(currentScope);
          if (sd && !Number.isNaN(sd.x1)) {
            if (eq.name) currentScope[eq.name] = sd;
            resStr = `Length: ${Math.hypot(sd.x2 - sd.x1, sd.y2 - sd.y1).toFixed(2)}`;
          }
        } else if (eq.type === 'polygon' && eq.polygonData) {
          const pd = eq.polygonData(currentScope);
          if (pd) {
            if (eq.name) currentScope[eq.name] = pd;
            let area = 0;
            if (pd.length > 2) {
              for (let i = 0; i < pd.length; i++) {
                const j = (i + 1) % pd.length;
                area += pd[i].x * pd[j].y - pd[j].x * pd[i].y;
              }
              area = Math.abs(area) / 2;
            }
            resStr = `Area: ${area.toFixed(2)}`;
          }
        } else if (eq.type === 'integral' && eq.boundsFn && eq.fnExplicit) {
          resStr = formatIntegralSummary(eq, currentScope);
        } else if (eq.constantValue) {
          const val = eq.constantValue(currentScope);
          const isArrayOrMatrix = Boolean(
            val &&
            (Array.isArray(val) ||
              typeof (val as { toArray?: () => unknown[] }).toArray === 'function')
          );
          if (!isArrayOrMatrix && Number.isNaN(Number(val))) throw new Error('NaN');
          if (eq.name) currentScope[eq.name] = val;

          if (eq.evaluatedExpression) {
            resStr = eq.evaluatedExpression;
          } else if (isArrayOrMatrix) {
            const arr = Array.isArray(val) ? val : (val as { toArray: () => unknown[] }).toArray();
            resStr = `= ${JSON.stringify(arr)}`;
          } else {
            resStr = `= ${Number(val).toFixed(2)}`;
          }
        } else if (eq.evaluatedExpression) {
          resStr = eq.evaluatedExpression;
        }

        if (resStr && resStr !== eq._substitutedResult) {
          callbacks.updateSubstitutedResult(eq.id.split('_')[0], resStr);
        }
        if (eq.type === 'regression' && eq.regressionSolve) {
          const solveData = eq.regressionSolve(currentScope, eq._regressionParams);
          if (solveData) {
            for (const [k, v] of Object.entries(solveData.params)) {
              currentScope[k] = v;
            }
            callbacks.updateRegressionParams(eq.id, solveData.params, solveData.rSquared);
          }
        }
        if (eq.type === 'action' && eq.actionExecute && tickerIsActive) {
          const res = eq.actionExecute(currentScope);
          if (res && typeof res.value === 'number') {
            callbacks.updateSliderValue(res.target, res.value);
            currentScope[res.target] = res.value;
          }
        }
        if (eq.type === 'transform' && eq.transformExecute) {
          const m = eq.transformExecute(currentScope);
          if (m) {
            callbacks.setTransform(m);
          }
        }
      } catch {
        nextUnresolved.push(eq);
      }
    }
    if (nextUnresolved.length === unresolved.length) break;
    unresolved = nextUnresolved;
    maxPasses--;
  }
}

/**
 * @brief Extracts 2D coordinates from a resolved scope point (`[x, y]`, `[{ x, y }]`, or `{ x, y }`).
 * @param rawVal Scope entry associated with a named point identifier.
 * @returns Normalized `(x, y)` coordinates or null when unresolved or invalid.
 */
export function resolveScopePoint(rawVal: unknown): { x: number; y: number } | null {
  if (Array.isArray(rawVal) && rawVal.length >= 2 && typeof rawVal[0] === 'number') {
    return { x: rawVal[0], y: Number(rawVal[1]) };
  }
  const candidate = (Array.isArray(rawVal) ? rawVal[0] : rawVal) as
    { x?: unknown; y?: unknown } | undefined;
  if (candidate && typeof candidate.x === 'number' && typeof candidate.y === 'number') {
    return { x: candidate.x, y: candidate.y };
  }
  return null;
}
