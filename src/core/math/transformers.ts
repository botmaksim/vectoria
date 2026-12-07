/**
 * @file transformers.ts
 * @brief Parses algebraic syntax, preprocesses MathLive inputs, and applies AST transformations.
 * @details Translates LaTeX/MathLive constructs into MathJS expressions, splits implicit multiplications, substitutes custom functions/macros, and differentiates expressions symbolically via Nerdamer.
 */

import { derivative, type MathNode, parse } from 'mathjs';
import nerdamer from 'nerdamer/nerdamer.core.js';
import 'nerdamer/Algebra.js';
import 'nerdamer/Calculus.js';
import type { CustomFunctionMap, MathAstNode } from '../types';
import { Logger } from '../../utils/logger';

/**
 * @brief Parses an expression string into a structurally typed MathAstNode.
 * @param expr Raw mathematical expression string.
 * @returns Parsed AST root node.
 */
export function parseAst(expr: string): MathAstNode {
  return parse(expr) as unknown as MathAstNode;
}

/**
 * @brief Resolves the function identifier name of a FunctionNode AST node.
 * @param node Candidate FunctionNode AST node.
 * @returns Function identifier string, or empty string if absent.
 */
export function getAstFnName(node: MathAstNode): string {
  if (typeof node.fn === 'object' && node.fn !== null && typeof node.fn.name === 'string') {
    return node.fn.name;
  }
  return node.name ?? '';
}

/**
 * @brief Known single-token mathematical functions, constants, and Vectoria keywords excluded from implicit multiplication splitting.
 */
const KNOWN_IDENTIFIERS = new Set([
  'pi',
  'theta',
  'phi',
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'sqrt',
  'abs',
  'min',
  'max',
  'x',
  'y',
  't',
  'e',
  'i',
  'z',
  'u',
  'circle',
  'segment',
  'line',
  'point',
  'midpoint',
  'intersect',
  'perpendicular',
  'parallel',
  'anglebisector',
  'perpendicularbisector',
  'tangent',
  'conic',
  'fourier',
  'voronoi',
  'delaunay',
  'transform',
  'int',
  'derivative',
  'defint',
  'diff',
  'trace',
  'polygon',
  'label',
  'physicsnode',
  'physicslink',
  'physicscloth',
  'vectorfield',
  'ode',
  'pointon',
]);

/**
 * @brief Symbol names treated as built-in coordinates or constants rather than free slider variables.
 */
const BUILTIN_SYMBOLS = new Set([
  'x',
  'y',
  'e',
  'pi',
  'i',
  'phi',
  't',
  'u',
  'dx',
  'dy',
  'dt',
  'dz',
]);

/**
 * @brief Preprocesses MathLive ASCII-math/LaTeX-like inputs into MathJS-compatible syntax.
 * @param text The raw input string emitted by MathLive or typed by the user.
 * @returns Normalized expression string ready for MathJS parsing.
 */
export function preprocessMathLive(text: string): string {
  Logger.debug('Evaluator', `Preprocessing MathLive input: ${text}`);

  // Normalize subscript braces: s_{ab} -> s_ab, c_{1} -> c_1
  let processed = text.replace(/([a-zA-Z_][a-zA-Z0-9_]*)_\{([a-zA-Z0-9_]+)\}/g, '$1_$2');

  // Convert standalone coordinate tuples (a, b) into arrays [a, b] while leaving function calls f(a, b) intact.
  let lastProcessed = '';
  while (processed !== lastProcessed) {
    lastProcessed = processed;
    processed = processed.replace(
      /(^|[^a-zA-Z0-9_])(\s*)\(([^()]+,[^()]+)\)/g,
      (_match, prefix: string, space: string, inner: string) => `${prefix}${space}[${inner}]`
    );
  }

  processed = processed.replace(/\[\s*([^\]\\.]+)\s*\.\.\s*([^\]]+)\s*\]/g, '($1:$2)');

  // Convert ASCII-math definite integrals: int_(a)^(b) expr dx -> int(expr, a, b)
  processed = processed.replace(
    /int_(?:\((.*?)\)|([a-zA-Z0-9._]+))\^(?:\((.*?)\)|([a-zA-Z0-9._]+))\s*(.*?)\s*(?:d[x-z]|dt)?$/g,
    (_match, a1: string, a2: string, b1: string, b2: string, expr: string) => {
      const lower = a1 || a2;
      const upper = b1 || b2;
      return `int(${expr.trim()}, ${lower}, ${upper})`;
    }
  );

  // Dynamic derivatives: d/dx(expr) -> derivative(expr, x)
  processed = processed.replace(/\(?d\)?\/\(?d([a-zA-Z])\)?\s*(.+)/g, 'derivative($2, $1)');

  // Derivative shorthand: f'(x) or f^'(x) -> derivative(f(x), x)
  processed = processed.replace(
    /\b([a-zA-Z_][a-zA-Z0-9_]*)'\(([^)]+)\)/g,
    'derivative($1($2), $2)'
  );
  processed = processed.replace(
    /\b([a-zA-Z_][a-zA-Z0-9_]*)\^'\(([^)]+)\)/g,
    'derivative($1($2), $2)'
  );

  processed = processed
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\left\|(.*?)\\right\|/g, 'abs($1)')
    .replace(/\\left/g, '')
    .replace(/\\right/g, '');

  // Convert differential notations dx/dt -> dx_dt for ODE variables
  processed = processed.replace(/\(?d([a-zA-Z])\)?\/\(?dt\)?/g, 'd$1_dt');
  processed = processed.replace(/\(?d([a-zA-Z])\)?\/\(?d([a-zA-Z])\)?/g, 'd$1_d$2');

  // Convert piecewise braces {cond: expr, fallback} into chained ternaries
  processed = processed.replace(/\{([^}]+)\}/g, (match, contents: string) => {
    const parts = contents.split(',');
    let result = 'NaN';
    let lastIndex = parts.length - 1;
    if (lastIndex >= 0 && parts[lastIndex].indexOf(':') === -1) {
      result = parts[lastIndex].trim();
      lastIndex--;
    }
    for (let i = lastIndex; i >= 0; i--) {
      const splitIndex = parts[i].indexOf(':');
      if (splitIndex !== -1) {
        const cond = parts[i].substring(0, splitIndex).trim();
        const expr = parts[i].substring(splitIndex + 1).trim();
        result = `(${cond}) ? (${expr}) : (${result})`;
      }
    }
    return result === 'NaN' ? match : `(${result})`;
  });

  return processed;
}

/**
 * @brief Checks whether a MathJS AST contains a specific SymbolNode identifier.
 * @param node Root MathJS AST node to inspect.
 * @param symbol Target variable or symbol name.
 * @returns True if at least one SymbolNode matches the symbol name.
 */
export function hasSymbol(node: MathAstNode, symbol: string): boolean {
  let found = false;
  node.traverse((n: MathAstNode) => {
    if (n.isSymbolNode && n.name === symbol) {
      found = true;
    }
  });
  return found;
}

/**
 * @brief Extracts unbound variable names from a MathJS AST into a mutable Set.
 * @param node The root MathJS AST node to traverse.
 * @param vars Mutable set collecting non-built-in variable names.
 */
export function extractVars(node: MathAstNode, vars: Set<string>): void {
  node.traverse((n: MathAstNode, _path: string, parent: MathAstNode) => {
    if (n.isSymbolNode && n.name) {
      const name: string = n.name;
      const isFunction = Boolean(parent && parent.isFunctionNode && parent.fn === n);
      if (!isFunction && !BUILTIN_SYMBOLS.has(name)) {
        vars.add(name);
      }
    }
  });
}

/**
 * @brief Splits implicit multiplications of concatenated single-letter variables (e.g. xy -> x * y) in an AST.
 * @param node The root MathJS AST node.
 * @param customNames Set of declared multi-character variable or function names that must not be split.
 * @returns Transformed MathJS AST node with explicit multiplication operators.
 */
export function transformImplicitMultiplication(
  node: MathAstNode,
  customNames: Set<string> = new Set()
): MathAstNode {
  return node.transform((n: MathAstNode, _path: string, parent: MathAstNode) => {
    if (!n.isSymbolNode || !n.name) return n;
    const isFunctionTarget = Boolean(parent && parent.isFunctionNode && parent.fn === n);

    const name: string = n.name;
    const lowerName = name.toLowerCase();
    if (
      name.length > 1 &&
      !KNOWN_IDENTIFIERS.has(name) &&
      !KNOWN_IDENTIFIERS.has(lowerName) &&
      !customNames.has(name) &&
      !/\d/.test(name) &&
      !/_/.test(name)
    ) {
      const parts: string[] = [];
      let i = 0;
      while (i < name.length) {
        for (let len = name.length - i; len > 0; len--) {
          const sub = name.substring(i, i + len);
          const subLower = sub.toLowerCase();
          if (
            KNOWN_IDENTIFIERS.has(sub) ||
            KNOWN_IDENTIFIERS.has(subLower) ||
            customNames.has(sub) ||
            len === 1
          ) {
            parts.push(sub);
            i += len;
            break;
          }
        }
      }
      if (parts.length > 1) {
        const lastPart = parts[parts.length - 1].toLowerCase();
        if (isFunctionTarget && !(lastPart.length > 1 && KNOWN_IDENTIFIERS.has(lastPart))) {
          return n;
        }
        return parseAst(parts.join(' * '));
      }
    }
    return n;
  });
}

/**
 * @brief Recursively substitutes user-defined single-parameter function calls (e.g. f(t)) with their AST bodies.
 * @param node The AST node to transform.
 * @param customFunctions Map of declared custom functions.
 * @param depth Current recursion depth used to guard against infinite mutual recursion.
 * @returns Transformed MathJS AST node with custom calls inlined.
 * @throws Error when recursion depth exceeds 20 levels.
 */
export function substituteCustomFunctions(
  node: MathAstNode,
  customFunctions: CustomFunctionMap,
  depth: number = 0
): MathAstNode {
  if (depth > 20) {
    throw new Error('Maximum function substitution depth exceeded. Infinite recursion?');
  }
  return node.transform((n: MathAstNode) => {
    if (n.isFunctionNode && n.args) {
      const funcName = getAstFnName(n);
      if (customFunctions[funcName]) {
        const def = customFunctions[funcName];
        let argNode = n.args[0];
        if (!argNode) return n;

        argNode = substituteCustomFunctions(argNode, customFunctions, depth + 1);

        const bodyNode = parseAst(def.body);
        const substitutedBody = bodyNode.transform((bodyN: MathAstNode) => {
          if (bodyN.isSymbolNode && bodyN.name === def.param) {
            return argNode.clone();
          }
          return bodyN;
        });

        return substituteCustomFunctions(substitutedBody, customFunctions, depth + 1);
      }
    }
    return n;
  });
}

/**
 * @brief Substitutes named macro aliases (e.g. A = x + y) with their parsed AST expressions.
 * @param node The AST node to transform.
 * @param macros Map of macro names to raw expression strings.
 * @param customFunctions Optional custom function definitions expanded inside macro bodies.
 * @param depth Current recursion depth used to guard against cyclic macro definitions.
 * @returns Transformed MathJS AST node with macro symbols expanded.
 * @throws Error when macro recursion depth exceeds 20 levels.
 */
export function substituteMacros(
  node: MathAstNode,
  macros: Record<string, string>,
  customFunctions: CustomFunctionMap = {},
  depth: number = 0
): MathAstNode {
  if (depth > 20) {
    throw new Error('Maximum macro substitution depth exceeded.');
  }
  return node.transform((n: MathAstNode) => {
    if (n.isSymbolNode && n.name) {
      const name: string = n.name;
      if (macros[name]) {
        let macroNode = parseAst(preprocessMathLive(macros[name]));
        macroNode = substituteCustomFunctions(macroNode, customFunctions);
        return substituteMacros(macroNode, macros, customFunctions, depth + 1);
      }
    }
    return n;
  });
}

/**
 * @brief Resolves symbolic `derivative(expr, var)` calls into differentiated AST nodes.
 * @details Prefers Nerdamer symbolic differentiation and falls back to MathJS `derivative()` if Nerdamer rejects an expression.
 * @param node The root AST node to process.
 * @param customFunctions Optional custom functions substituted prior to differentiation.
 * @returns AST node with all `derivative(...)` nodes resolved.
 */
export function transformDerivatives(
  node: MathAstNode,
  customFunctions?: CustomFunctionMap
): MathAstNode {
  return node.transform((n: MathAstNode) => {
    if (
      n.isFunctionNode &&
      n.args &&
      getAstFnName(n).toLowerCase() === 'derivative' &&
      n.args.length >= 2
    ) {
      try {
        let argNode = n.args[0];
        if (customFunctions) {
          argNode = substituteCustomFunctions(argNode, customFunctions);
        }
        const exprStr = argNode.toString();
        const derived = nerdamer.diff(exprStr, n.args[1].toString()).toString();
        return parseAst(derived);
      } catch (err) {
        Logger.debug(
          'Transformers',
          'Nerdamer diff failed, falling back to mathjs derivative',
          err
        );
        return derivative(
          n.args[0] as unknown as MathNode,
          n.args[1] as unknown as MathNode
        ) as unknown as MathAstNode;
      }
    }
    return n;
  });
}
