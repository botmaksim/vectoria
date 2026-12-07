/**
 * @file evaluator.ts
 * @brief Mathematical expression compilation and evaluation core.
 * @details Parses user input into Abstract Syntax Trees (ASTs), classifies equation kinds, extracts free variables, and delegates to geometry, calculus, regression, or GLSL compilers.
 */

import type {
  CompiledEquationData,
  CustomFunctionMap,
  EquationType,
  EvaluationScope,
  MathAstNode,
} from '../types';
import { Logger } from '../../utils/logger';
import { compileCalculusAndRegression } from './calculusCompiler';
import { compileGeometry } from './geometryCompiler';
import { compileGLSL } from './glslCompiler';
import {
  extractVars,
  hasSymbol,
  parseAst,
  preprocessMathLive,
  substituteCustomFunctions,
  substituteMacros,
  transformDerivatives,
  transformImplicitMultiplication,
} from './transformers';

export type { CompiledEquationData, EquationType };

/**
 * @brief Expands custom functions, macros, and implicit multiplication across a single expression string.
 * @param expr Raw expression fragment.
 * @param customFunctions Map of declared custom functions.
 * @param customNames Set of declared multi-character symbols preserved from splitting.
 * @param macros Optional macro aliases.
 * @returns Stringified expanded AST expression, or original string if parsing fails.
 */
function expandAstText(
  expr: string,
  customFunctions?: CustomFunctionMap,
  customNames?: Set<string>,
  macros?: Record<string, string>
): string {
  let node = parseAst(expr);
  node = substituteCustomFunctions(node, customFunctions || {});
  if (macros) {
    node = substituteMacros(node, macros, customFunctions);
  }
  node = transformImplicitMultiplication(node, customNames || new Set());
  return node.toString();
}

/**
 * @brief Compiles GLSL fragment code for an implicit or inequality AST without throwing if unsupported.
 * @param node MathJS AST node representing F(x, y).
 * @param label Context label used for warning logs.
 * @returns Compiled GLSL shader snippet and uniforms, or null if unsupported in WebGL.
 */
function tryCompileGLSL(
  node: MathAstNode,
  label: string
): { glsl: string; uniforms: string[] } | null {
  try {
    return compileGLSL(node);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    Logger.warn('Evaluator', `GLSL compilation failed for ${label}: ${msg}`);
    return null;
  }
}

/**
 * @brief Parses and compiles a text expression into an executable CompiledEquationData descriptor.
 * @param text Raw mathematical or geometric expression string.
 * @param customFunctions Optional user-defined single-parameter functions in scope.
 * @param customNames Optional set of multi-character identifiers excluded from implicit multiplication splitting.
 * @param macros Optional named macro alias definitions (e.g. `dx_dt = ...`).
 * @returns CompiledEquationData object ready for rendering/evaluation, or null if blank or invalid.
 */
export function compileExpression(
  text: string,
  customFunctions?: CustomFunctionMap,
  customNames?: Set<string>,
  macros?: Record<string, string>
): CompiledEquationData | null {
  if (!text || text.trim() === '') {
    Logger.debug('Evaluator', 'Empty text provided for compilation, aborting.');
    return null;
  }

  let workingText = text;
  try {
    let isTraced = false;
    const traceMatch = workingText.match(/^\s*Trace\s*\(\s*(.+)\s*\)\s*$/i);
    if (traceMatch) {
      isTraced = true;
      workingText = traceMatch[1];
    }

    workingText = preprocessMathLive(workingText);
    const vars = new Set<string>();

    let name: string | undefined;
    const assignMatch = workingText.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=(.*)$/);
    let exprText = workingText;

    if (assignMatch && !['y', 'x', 'r', 'f(x)'].includes(assignMatch[1].trim())) {
      name = assignMatch[1].trim();
      exprText = assignMatch[2].trim();
    }

    let parseTarget = exprText;
    if (exprText.includes('=')) {
      const parts = exprText.split('=');
      parseTarget = parts[parts.length - 1].trim();
    }

    try {
      let node = parseAst(parseTarget);
      if (customFunctions) node = substituteCustomFunctions(node, customFunctions);
      if (macros) node = substituteMacros(node, macros, customFunctions);
      extractVars(node, vars);
    } catch (err) {
      Logger.debug('Evaluator', 'Initial variable extraction fallback.', err);
    }

    if (customNames) {
      for (const cn of customNames) vars.delete(cn);
    }
    if (name) {
      vars.delete(name);
    }

    const eqMatchPre = exprText.match(/^(.*?)(<=|>=|<|>|=|~|->)(.*)$/);
    if (eqMatchPre) {
      let left = eqMatchPre[1].trim();
      const op = eqMatchPre[2];
      let right = eqMatchPre[3].trim();

      const isFuncDecl =
        op === '=' &&
        Boolean(left.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)\s*$/));

      if (!isFuncDecl) {
        try {
          if (macros && macros[left]) {
            left = '0';
          } else {
            left = expandAstText(left, customFunctions, customNames, macros);
          }
        } catch (err) {
          Logger.debug('Evaluator', 'Error substituting left side of equation.', err);
        }
      }

      try {
        right = expandAstText(right, customFunctions, customNames, macros);
      } catch (err) {
        Logger.debug('Evaluator', 'Error substituting right side of equation.', err);
      }

      exprText = `${left} ${op} ${right}`;
    } else {
      try {
        exprText = expandAstText(exprText, customFunctions, customNames, macros);
      } catch (err) {
        Logger.debug('Evaluator', 'Standalone AST expansion skipped.', err);
      }
    }

    let result: CompiledEquationData | null = null;

    const eqMatchGeo = exprText.match(/^(.*?)(=)(.*)$/);
    let geoTarget = exprText;
    let geoName = name;
    if (eqMatchGeo) {
      geoName = eqMatchGeo[1].trim();
      geoTarget = eqMatchGeo[3].trim();
    }

    const geo = compileGeometry(geoTarget, geoName, vars, macros, customFunctions);
    if (geo) {
      result = geo;
    }

    if (!result) {
      const calc = compileCalculusAndRegression(exprText, name, vars, customFunctions, customNames);
      if (calc) {
        result = calc;
      }
    }

    if (!result) {
      const eqMatch = exprText.match(/^(.*?)(<=|>=|<|>|=|~|->)(.*)$/);
      if (eqMatch) {
        let left = eqMatch[1].trim();
        const op = eqMatch[2];
        const right = eqMatch[3].trim();

        const leftMatch1D = left.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)$/);
        let fnParam = 'x';
        if (leftMatch1D && op === '=') {
          const funcName = leftMatch1D[1];
          const paramName = leftMatch1D[2];
          left = paramName === 'y' ? 'x' : 'y';
          fnParam = paramName;
          if (!name) name = funcName;
        }

        if (op === '->') {
          Logger.debug('Evaluator', 'Compiling action representation.');
          const rNode = transformDerivatives(parseAst(right), customFunctions);
          extractVars(rNode, vars);
          const rCode = rNode.compile();

          result = {
            name,
            type: 'action',
            vars: Array.from(vars),
            actionExecute: (scope: EvaluationScope) => {
              try {
                const val = rCode.evaluate(scope);
                return { target: left, value: val };
              } catch (err) {
                Logger.debug('Evaluator', 'Action execution failed.', err);
                return null;
              }
            },
          };
        }

        if (!result && left === 'r' && op === '=') {
          Logger.debug('Evaluator', 'Compiling polar representation.');
          const node = transformDerivatives(parseAst(right), customFunctions);
          extractVars(node, vars);
          const code = node.compile();
          vars.delete('theta');
          result = {
            name,
            type: 'parametric',
            vars: Array.from(vars),
            fnParametric: (val: number, scope: EvaluationScope) => {
              const r = Number(code.evaluate({ ...scope, theta: val }));
              return { x: r * Math.cos(val), y: r * Math.sin(val) };
            },
            paramBounds: [0, 12 * Math.PI],
          };
        }

        if (!result && left === 'y' && !right.includes('y')) {
          Logger.debug('Evaluator', 'Compiling explicit function representation.');
          const node = transformDerivatives(parseAst(right), customFunctions);
          extractVars(node, vars);
          const code = node.compile();
          vars.delete('x');
          vars.delete(fnParam);

          if (op === '=') {
            result = {
              evaluatedExpression: `= ${node.toString()}`,
              name,
              type: 'explicit',
              vars: Array.from(vars),
              fnExplicit: (x: number, scope: EvaluationScope) => {
                try {
                  return code.evaluate({ ...scope, [fnParam]: x });
                } catch {
                  return NaN;
                }
              },
            };
          } else {
            Logger.debug('Evaluator', 'Compiling explicit inequality representation.');
            const impNode = transformDerivatives(parseAst(`(y) - (${right})`), customFunctions);
            extractVars(impNode, vars);
            const impCode = impNode.compile();
            const glslData = tryCompileGLSL(impNode, 'inequality');

            result = {
              name,
              type: 'inequality',
              operator: op,
              vars: Array.from(vars),
              fnImplicit: (x: number, y: number, scope: EvaluationScope) =>
                Number(impCode.evaluate({ ...scope, x, y })),
              glslExpr: glslData?.glsl,
              glslUniforms: glslData?.uniforms,
            };
          }
        }

        if (!result) {
          Logger.debug('Evaluator', 'Compiling implicit equation representation.');
          let node = transformDerivatives(parseAst(`(${left}) - (${right})`), customFunctions);
          if (hasSymbol(node, 'r') || hasSymbol(node, 'theta')) {
            node = node.transform((n: MathAstNode) => {
              if (n.isSymbolNode) {
                if (n.name === 'r') return parseAst('sqrt(x^2 + y^2)');
                if (n.name === 'theta') return parseAst('atan2(y, x)');
              }
              return n;
            });
          }

          extractVars(node, vars);
          vars.delete('r');
          vars.delete('theta');
          const code = node.compile();
          const glslData = tryCompileGLSL(node, 'implicit equation');

          result = {
            name,
            type: op === '=' ? 'implicit' : 'inequality',
            operator: op,
            vars: Array.from(vars),
            fnImplicit: (x: number, y: number, scope: EvaluationScope) =>
              Number(code.evaluate({ ...scope, x, y })),
            glslExpr: glslData?.glsl,
            glslUniforms: glslData?.uniforms,
          };
        }
      }
    }

    if (!result) {
      const paraMatch = exprText.match(/^\s*\((.+?)\s*,\s*(.+?)\)\s*$/);
      if (paraMatch) {
        Logger.debug('Evaluator', 'Compiling parametric curve representation.');
        try {
          const xNode = transformDerivatives(parseAst(paraMatch[1]), customFunctions);
          const yNode = transformDerivatives(parseAst(paraMatch[2]), customFunctions);
          extractVars(xNode, vars);
          extractVars(yNode, vars);
          const xCode = xNode.compile();
          const yCode = yNode.compile();
          vars.delete('t');
          result = {
            name,
            type: 'parametric',
            vars: Array.from(vars),
            fnParametric: (val: number, scope: EvaluationScope) => ({
              x: xCode.evaluate({ ...scope, t: val }),
              y: yCode.evaluate({ ...scope, t: val }),
            }),
            paramBounds: [0, 12 * Math.PI],
          };
        } catch (err) {
          Logger.debug('Evaluator', 'Failed to compile parametric tuple.', err);
        }
      }
    }

    if (!result) {
      Logger.debug('Evaluator', 'Compiling standalone evaluation representation.');
      const nodeStandalone = transformDerivatives(parseAst(exprText), customFunctions);
      extractVars(nodeStandalone, vars);
      const codeStandalone = nodeStandalone.compile();
      const usesX = hasSymbol(nodeStandalone, 'x') || vars.has('x');
      const usesY = hasSymbol(nodeStandalone, 'y') || vars.has('y');

      if (!usesX && !usesY) {
        result = {
          evaluatedExpression: `= ${exprText}`,
          name,
          type: 'explicit',
          vars: Array.from(vars),
          constantValue: (scope: EvaluationScope) => codeStandalone.evaluate(scope),
        };
      } else if (name && (name.includes('_dt') || name.includes('_d'))) {
        vars.add('x');
        vars.add('y');
        const glslData = tryCompileGLSL(nodeStandalone, 'nullcline');

        result = {
          evaluatedExpression: `= ${exprText} = 0 (Nullcline)`,
          name,
          type: 'implicit',
          operator: '=',
          vars: Array.from(vars),
          fnImplicit: (x: number, y: number, scope: EvaluationScope) =>
            Number(codeStandalone.evaluate({ ...scope, x, y })),
          glslExpr: glslData?.glsl,
          glslUniforms: glslData?.uniforms,
        };
      } else if (usesY) {
        const glslData = tryCompileGLSL(nodeStandalone, 'standalone implicit');
        result = {
          evaluatedExpression: `= ${exprText}`,
          name,
          type: 'implicit',
          operator: '=',
          vars: Array.from(vars),
          fnImplicit: (x: number, y: number, scope: EvaluationScope) =>
            Number(codeStandalone.evaluate({ ...scope, x, y })),
          glslExpr: glslData?.glsl,
          glslUniforms: glslData?.uniforms,
        };
      } else {
        vars.delete('x');
        result = {
          evaluatedExpression: `= ${nodeStandalone.toString()}`,
          name,
          type: 'explicit',
          vars: Array.from(vars),
          fnExplicit: (x: number, scope: EvaluationScope) => {
            try {
              return codeStandalone.evaluate({ ...scope, x });
            } catch {
              return NaN;
            }
          },
        };
      }
    }

    if (result && isTraced) result.isTraced = true;
    return result;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    Logger.error(
      'Evaluator',
      `Compilation failure during parse stage for "${workingText}": ${msg}`
    );
    return null;
  }
}
