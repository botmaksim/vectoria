/**
 * @file glslCompiler.ts
 * @brief Converts MathJS AST nodes into WebGL Fragment Shader language (GLSL) expressions.
 * @details Traverses a mathematical abstract syntax tree and translates operators, built-in math functions, constants, and symbols into valid GLSL ES 1.00 code while collecting uniform variable names.
 */

import type { MathAstNode } from '../types';
import { Logger } from '../../utils/logger';
import { getAstFnName } from './transformers';

/**
 * @brief Result structure holding the compiled GLSL expression and associated uniform names.
 */
export interface GLSLCompilationResult {
  /** @brief The compiled GLSL scalar expression string. */
  glsl: string;
  /** @brief Uniform variable names referenced in the expression. */
  uniforms: string[];
}

/**
 * @brief Mapping of MathJS function names to native GLSL built-in function names.
 */
const MATH_TO_GLSL_MAP: Record<string, string> = {
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  asin: 'asin',
  acos: 'acos',
  atan: 'atan',
  atan2: 'atan',
  sqrt: 'sqrt',
  exp: 'exp',
  log: 'log',
  abs: 'abs',
  ceil: 'ceil',
  floor: 'floor',
  round: 'round',
  sign: 'sign',
  max: 'max',
  min: 'min',
};

/**
 * @brief Compiles a MathJS AST node into a GLSL expression string and uniform list.
 * @param node The root MathJS AST node to compile.
 * @returns A GLSLCompilationResult containing the GLSL string and required uniform names.
 * @throws Error if the AST contains assignments, unsupported functions, or unsupported node types.
 */
export function compileGLSL(node: MathAstNode): GLSLCompilationResult {
  Logger.debug('GLSLCompiler', 'Initiating GLSL compilation for an AST node.');
  const uniforms = new Set<string>();

  /**
   * @brief Recursively traverses an AST node and emits its GLSL equivalent.
   * @param n Current AST node.
   * @returns GLSL code string for the subtree.
   * @throws Error on unsupported function or AST node kind.
   */
  function traverse(n?: MathAstNode): string {
    if (!n) return '';

    switch (n.type) {
      case 'ConstantNode': {
        const val = String(n.value);
        if (val === 'NaN') {
          return '(0.0/0.0)';
        }
        return !val.includes('.') && !val.includes('e') ? `${val}.0` : val;
      }
      case 'SymbolNode': {
        const name = n.name as string;
        if (name === 'x' || name === 'y' || name === 'z' || name === 'i') {
          return name;
        }
        if (name === 'e') return '2.718281828459045';
        if (name === 'pi' || name === 'PI') return '3.141592653589793';
        if (name === 'NaN') {
          return '(0.0/0.0)';
        }
        uniforms.add(name);
        return name;
      }
      case 'OperatorNode': {
        const args = n.args as MathAstNode[];
        const op = n.op as string;
        if (n.fn === 'pow') {
          return `pow(${traverse(args[0])}, ${traverse(args[1])})`;
        }
        if (n.isUnary?.()) {
          return `${op}${traverse(args[0])}`;
        }

        const left = traverse(args[0]);
        const right = traverse(args[1]);

        if (op === '%') return `mod(${left}, ${right})`;
        if (op === 'and') return `(${left} && ${right})`;
        if (op === 'or') return `(${left} || ${right})`;
        return `(${left} ${op} ${right})`;
      }
      case 'ConditionalNode': {
        const condition = traverse(n.condition);
        const trueExpr = traverse(n.trueExpr);
        const falseExpr = traverse(n.falseExpr);
        return `( (${condition}) ? (${trueExpr}) : (${falseExpr}) )`;
      }
      case 'FunctionNode': {
        const fnName = getAstFnName(n);
        const args = (n.args as MathAstNode[]).map((a: MathAstNode) => traverse(a)).join(', ');

        if (fnName === 'log10') return `(log2(${args}) * 0.30102999566)`;
        if (fnName === 'sinh') return `((exp(${args}) - exp(-(${args}))) * 0.5)`;
        if (fnName === 'cosh') return `((exp(${args}) + exp(-(${args}))) * 0.5)`;
        if (fnName === 'tanh') {
          return `((exp(${args}) - exp(-(${args}))) / (exp(${args}) + exp(-(${args}))))`;
        }
        if (MATH_TO_GLSL_MAP[fnName]) {
          return `${MATH_TO_GLSL_MAP[fnName]}(${args})`;
        }

        Logger.error('GLSLCompiler', `Encountered unsupported function node: ${fnName}`);
        throw new Error(`Function ${fnName} not supported in WebGL`);
      }
      case 'ParenthesisNode': {
        return `(${traverse(n.content)})`;
      }
      case 'AssignmentNode': {
        Logger.error('GLSLCompiler', 'Encountered assignment node inside GLSL expression.');
        throw new Error('Assignments not supported in WebGL formula');
      }
      default:
        Logger.error('GLSLCompiler', `Encountered unsupported AST node type: ${n.type}`);
        throw new Error(`Unsupported math node: ${n.type}`);
    }
  }

  try {
    const glsl = traverse(node);
    const uniformArr = Array.from(uniforms);
    Logger.debug(
      'GLSLCompiler',
      `GLSL Compilation successful. Extracted ${uniformArr.length} uniforms.`
    );
    return { glsl, uniforms: uniformArr };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    Logger.error('GLSLCompiler', `GLSL Compilation failed critically: ${msg}`);
    throw e;
  }
}
