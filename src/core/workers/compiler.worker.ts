/**
 * @file compiler.worker.ts
 * @brief Web Worker for background compilation of mathematical expressions into GLSL.
 * @details Offloads MathJS parsing, custom function expansion, implicit multiplication splitting, and GLSL AST translation off the UI rendering thread.
 */

import type { CustomFunctionMap } from '../types';
import { compileGLSL } from '../math/glslCompiler';
import {
  extractVars,
  parseAst,
  preprocessMathLive,
  substituteCustomFunctions,
  substituteMacros,
  transformDerivatives,
  transformImplicitMultiplication,
} from '../math/transformers';

/**
 * @brief Payload sent to the background Web Worker for GLSL compilation.
 */
export interface WorkerCompileRequest {
  /** @brief Expression identifier echoed back with the result. */
  id: string;
  /** @brief Raw mathematical expression string. */
  exprText: string;
  /** @brief Optional complex-mode compilation flag reserved for future domain coloring. */
  isComplex?: boolean;
  /** @brief Map of declared custom functions in scope. */
  customFunctions?: CustomFunctionMap;
  /** @brief Multi-character user identifiers excluded from implicit multiplication splitting. */
  customNames?: string[];
  /** @brief Named macro alias expressions. */
  macros?: Record<string, string>;
}

/**
 * @brief Response payload emitted by the compiler Web Worker.
 */
export interface WorkerCompileResponse {
  /** @brief Matching expression identifier from the request. */
  id: string;
  /** @brief True when GLSL compilation succeeded. */
  success: boolean;
  /** @brief Compiled GLSL fragment expression string on success. */
  glsl?: string;
  /** @brief Extracted scalar uniform names on success. */
  uniforms?: string[];
  /** @brief Extracted AST variable names on success. */
  vars?: string[];
  /** @brief Error message string when `success` is false. */
  error?: string;
}

/**
 * @brief Compiles a WorkerCompileRequest synchronously into a WorkerCompileResponse.
 * @param data Request payload containing expression text and scope metadata.
 * @returns WorkerCompileResponse describing success/GLSL output or failure reason.
 */
export function compileWorkerRequest(data: WorkerCompileRequest): WorkerCompileResponse {
  const { id, exprText, customFunctions, customNames, macros } = data;
  try {
    const customNamesSet = new Set<string>(customNames || []);
    let finalExpr = preprocessMathLive(exprText);

    const eqMatch = finalExpr.match(/^(.*?)(<=|>=|<|>|=|~|->)(.*)$/);
    if (eqMatch) {
      let left = eqMatch[1].trim();
      const op = eqMatch[2];
      const right = eqMatch[3].trim();
      if (left === 'f(x)' && op === '=') {
        left = 'y';
      }
      if (
        op === '->' ||
        (left === 'r' && op === '=') ||
        (left === 'y' && !right.includes('y') && op === '=')
      ) {
        finalExpr = right;
      } else {
        finalExpr = `(${left}) - (${right})`;
      }
    }

    let node = parseAst(finalExpr);
    node = substituteCustomFunctions(node, customFunctions || {});
    if (macros) {
      node = substituteMacros(node, macros, customFunctions || {});
    }
    node = transformImplicitMultiplication(node, customNamesSet);
    node = transformDerivatives(node, customFunctions);

    const vars = new Set<string>();
    extractVars(node, vars);
    const glslData = compileGLSL(node);

    return {
      id,
      success: true,
      glsl: glslData.glsl,
      uniforms: glslData.uniforms,
      vars: Array.from(vars),
    };
  } catch (err: unknown) {
    return {
      id,
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = (e: MessageEvent<WorkerCompileRequest>) => {
    self.postMessage(compileWorkerRequest(e.data));
  };
}
