/**
 * @file calculusCompiler.ts
 * @brief Calculus and statistical regression compiler.
 * @details Compiles definite integrals (`int(expr, a, b)`) for Simpson numerical integration and regression expressions (`y_1 ~ model`) optimized via Adam gradient descent.
 */

import { parse } from 'mathjs';
import type { CompiledEquationData, CustomFunctionMap, EvaluationScope } from '../types';
import { Logger } from '../../utils/logger';
import { extractVars, substituteCustomFunctions, transformDerivatives } from './transformers';

/**
 * @brief Returns the length of an array-like or MathJS Matrix scope entry, or 0 if scalar/missing.
 * @param value Scope entry to inspect.
 * @returns Element count when array-like, otherwise 0.
 */
function getArrayLength(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (value && typeof (value as { toArray?: () => unknown[] }).toArray === 'function') {
    return (value as { toArray: () => unknown[] }).toArray().length;
  }
  return 0;
}

/**
 * @brief Extracts the i-th element from an array-like or MathJS Matrix scope entry.
 * @param value Array or Matrix container.
 * @param index Zero-based row index.
 * @returns Indexed element value or undefined.
 */
function getArrayElement(value: unknown, index: number): unknown {
  if (Array.isArray(value)) return value[index];
  if (value && typeof (value as { toArray?: () => unknown[] }).toArray === 'function') {
    return (value as { toArray: () => unknown[] }).toArray()[index];
  }
  return undefined;
}

/**
 * @brief Constructs a row-level evaluation scope replacing vector columns with their i-th entries.
 * @param baseScope Base evaluation scope including arrays and fitted parameters.
 * @param allVars List of variables referenced in the regression equation.
 * @param index Row index into tabular array columns.
 * @returns Scalar evaluation scope for row `index`.
 */
function buildRowScope(
  baseScope: EvaluationScope,
  allVars: string[],
  index: number
): EvaluationScope {
  const localScope: EvaluationScope = { ...baseScope };
  for (const v of allVars) {
    const elem = getArrayElement(baseScope[v], index);
    if (elem !== undefined) {
      localScope[v] = elem;
    }
  }
  return localScope;
}

/**
 * @brief Compiles definite integral or nonlinear regression expressions into runtime evaluators.
 * @param exprTextRaw Mathematical expression string (may include `\cdot` or `\times`).
 * @param name Optional left-hand identifier assigned to the expression.
 * @param vars Mutable set collecting free scalar variables referenced by the compiled expression.
 * @param customFunctions Optional custom functions substituted into integrand, bounds, and regression models.
 * @param customNames Optional set of known table column or user-defined symbol names excluded from parameter fitting.
 * @returns Compiled equation descriptor for `integral` or `regression`, or null if unmatched.
 */
export function compileCalculusAndRegression(
  exprTextRaw: string,
  name: string | undefined,
  vars: Set<string>,
  customFunctions?: CustomFunctionMap,
  customNames?: Set<string>
): CompiledEquationData | null {
  const exprText = exprTextRaw.replace(/\\cdot/g, '*').replace(/\\times/g, '*');
  const intMatch = exprText.match(/^\s*int\s*\(\s*(.+?)\s*,\s*(.+?)\s*,\s*(.+?)\s*\)\s*$/);
  if (intMatch) {
    Logger.debug('CalculusCompiler', 'Compiling integral representation.');
    let fNode = transformDerivatives(parse(intMatch[1]), customFunctions);
    let aNode = transformDerivatives(parse(intMatch[2]), customFunctions);
    let bNode = transformDerivatives(parse(intMatch[3]), customFunctions);
    if (customFunctions) {
      fNode = substituteCustomFunctions(fNode, customFunctions);
      aNode = substituteCustomFunctions(aNode, customFunctions);
      bNode = substituteCustomFunctions(bNode, customFunctions);
    }
    extractVars(fNode, vars);
    extractVars(aNode, vars);
    extractVars(bNode, vars);
    const fCode = fNode.compile();
    const aCode = aNode.compile();
    const bCode = bNode.compile();

    return {
      name,
      type: 'integral',
      vars: Array.from(vars),
      fnExplicit: (x: number, scope: EvaluationScope) => fCode.evaluate({ ...scope, x }),
      boundsFn: (scope: EvaluationScope) => [
        Number(aCode.evaluate(scope)),
        Number(bCode.evaluate(scope)),
      ],
    };
  }

  const eqMatch = exprText.match(/^(.*?)(<=|>=|<|>|=|~|->)(.*)$/);
  if (eqMatch) {
    let left = eqMatch[1].trim();
    const op = eqMatch[2];
    const right = eqMatch[3].trim();

    if (left === 'f(x)' && op === '=') left = 'y';

    if (op === '~') {
      Logger.debug('CalculusCompiler', 'Compiling regression representation.');

      let rightText = right;
      const polyMatch = rightText.match(/^\s*polynom\s*\(\s*(\d+)\s*\)\s*$/i);
      if (polyMatch) {
        const degree = parseInt(polyMatch[1], 10);
        let indepVar = 'x';
        const leftMatch = left.match(/^([a-zA-Z_][a-zA-Z0-9_]*)/);
        if (leftMatch && leftMatch[1].startsWith('y')) {
          indepVar = leftMatch[1].replace('y', 'x');
        }
        const polyTerms: string[] = [];
        for (let i = 0; i <= degree; i++) {
          if (i === 0) polyTerms.push(`c_${i}`);
          else if (i === 1) polyTerms.push(`c_${i} * ${indepVar}`);
          else polyTerms.push(`c_${i} * ${indepVar}^${i}`);
        }
        rightText = polyTerms.join(' + ');
      }

      let lNode = transformDerivatives(parse(left), customFunctions);
      let rNode = transformDerivatives(parse(rightText), customFunctions);
      if (customFunctions) {
        lNode = substituteCustomFunctions(lNode, customFunctions);
        rNode = substituteCustomFunctions(rNode, customFunctions);
      }

      const tempVars = new Set<string>();
      extractVars(lNode, tempVars);
      extractVars(rNode, tempVars);

      const allVars = Array.from(tempVars);
      const lCode = lNode.compile();
      const rCode = rNode.compile();

      const exportedVars: string[] = [];
      const fittedParams: string[] = [];
      for (const v of allVars) {
        if (customNames && customNames.has(v)) {
          exportedVars.push(v);
          vars.add(v);
        } else if (
          v.startsWith('x_') ||
          v.startsWith('y_') ||
          v === 'x' ||
          v === 'y' ||
          v === 't'
        ) {
          exportedVars.push(v);
          vars.add(v);
        } else {
          fittedParams.push(v);
        }
      }

      return {
        name,
        type: 'regression',
        vars: exportedVars,
        fnExplicit: (x: number, scope: EvaluationScope) => {
          const localScope: EvaluationScope = { ...scope };
          for (const v of allVars) {
            if (getArrayLength(scope[v]) > 0) {
              localScope[v] = x;
            }
          }
          return rCode.evaluate(localScope);
        },
        regressionSolve: (scope: EvaluationScope, prevParams?: Record<string, number>) => {
          let rowCount = 0;
          for (const v of allVars) {
            const len = getArrayLength(scope[v]);
            if (len > 0) {
              rowCount = len;
              break;
            }
          }
          if (rowCount === 0) return null;

          const params: Record<string, number> = {};
          const unknownKeys: string[] = [];
          for (const v of allVars) {
            if (getArrayLength(scope[v]) > 0) continue;
            if (fittedParams.includes(v)) {
              const scopeVal = scope[v];
              const fallbackVal = typeof scopeVal === 'number' ? scopeVal : 1.0;
              params[v] = prevParams && prevParams[v] !== undefined ? prevParams[v] : fallbackVal;
              unknownKeys.push(v);
            }
          }

          if (unknownKeys.length === 0) return null;

          const calcLoss = (p: Record<string, number>): number => {
            let loss = 0;
            const evalScope: EvaluationScope = { ...scope, ...p };
            for (let i = 0; i < rowCount; i++) {
              const localScope = buildRowScope(evalScope, allVars, i);
              const lVal = Number(lCode.evaluate(localScope));
              const rVal = Number(rCode.evaluate(localScope));
              loss += (lVal - rVal) ** 2;
            }
            return loss;
          };

          const lr = 0.2;
          const beta1 = 0.9;
          const beta2 = 0.999;
          const epsilon = 1e-8;
          const m: Record<string, number> = {};
          const v_: Record<string, number> = {};
          for (const k of unknownKeys) {
            m[k] = 0;
            v_[k] = 0;
          }

          let bestLoss = Infinity;
          for (let step = 1; step <= 250; step++) {
            const currentLoss = calcLoss(params);
            bestLoss = currentLoss;
            const grads: Record<string, number> = {};
            const h = 1e-5;
            for (const k of unknownKeys) {
              const pPlus = { ...params, [k]: params[k] + h };
              grads[k] = (calcLoss(pPlus) - currentLoss) / h;
            }
            for (const k of unknownKeys) {
              m[k] = beta1 * m[k] + (1 - beta1) * grads[k];
              v_[k] = beta2 * v_[k] + (1 - beta2) * (grads[k] * grads[k]);
              const mHat = m[k] / (1 - Math.pow(beta1, step));
              const vHat = v_[k] / (1 - Math.pow(beta2, step));
              params[k] -= (lr * mHat) / (Math.sqrt(vHat) + epsilon);
            }
          }

          let meanL = 0;
          const finalScope: EvaluationScope = { ...scope, ...params };
          const leftValues: number[] = [];
          for (let i = 0; i < rowCount; i++) {
            const val = Number(lCode.evaluate(buildRowScope(finalScope, allVars, i)));
            leftValues.push(val);
            meanL += val;
          }
          meanL /= rowCount;

          let ssTot = 0;
          for (const val of leftValues) {
            ssTot += (val - meanL) ** 2;
          }

          const rSquared = 1 - bestLoss / (ssTot + 1e-10);
          return { params, rSquared };
        },
      };
    }
  }
  return null;
}
