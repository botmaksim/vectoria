/**
 * @file exportCompiler.ts
 * @brief Generates Python (Matplotlib) and LaTeX (TikZ/PGFPlots) code from workspace expressions.
 * @details Parses expressions using MathJS ASTs and emits reproducible scripts matching the current viewport bounds.
 */

import type { CameraState, Expression, MathAstNode } from '../types';
import { getAstFnName, parseAst } from './transformers';

/**
 * @brief Mapping of MathJS function names to NumPy equivalents.
 */
const PYTHON_FN_MAP: Record<string, string> = {
  sin: 'np.sin',
  cos: 'np.cos',
  tan: 'np.tan',
  sqrt: 'np.sqrt',
  exp: 'np.exp',
  abs: 'np.abs',
  log: 'np.log',
};

/**
 * @brief Converts a MathJS AST node into either Python/NumPy or LaTeX/TikZ syntax.
 * @param node The MathJS AST node to serialize.
 * @param target Output code syntax flavor (`'python'` or `'tikz'`).
 * @return Serialized expression fragment in the requested syntax.
 */
function serializeExportAst(node: MathAstNode, target: 'python' | 'tikz'): string {
  const recurse = (child: MathAstNode): string => serializeExportAst(child, target);

  if (node.isSymbolNode) {
    const name = node.name as string;
    if (target === 'python') {
      if (name === 'pi') return 'np.pi';
      if (name === 'e') return 'np.e';
      return name;
    }
    if (name === 'x') return '\\x';
    if (name === 'y') return '\\y';
    if (name === 't' || name === 'theta') return '\\t';
    if (name === 'pi') return 'pi';
    if (name === 'e') return '2.7182818';
    return name;
  }

  if (node.isConstantNode) {
    return String(node.value);
  }

  if (node.isOperatorNode) {
    const args: string[] = (node.args as MathAstNode[]).map((arg) => recurse(arg));
    const op = node.op as string;
    if (op === '^') {
      return target === 'python' ? `(${args[0]} ** ${args[1]})` : `(${args[0]}^${args[1]})`;
    }
    if (args.length === 1) return `${op}${args[0]}`;
    return `(${args[0]} ${op} ${args[1]})`;
  }

  if (node.isFunctionNode) {
    const args: string[] = (node.args as MathAstNode[]).map((arg) => recurse(arg));
    const name = getAstFnName(node);
    if (target === 'python') {
      if (name === 'derivative') return `np.gradient(${args[0]}, x)`;
      if (PYTHON_FN_MAP[name]) return `${PYTHON_FN_MAP[name]}(${args[0]})`;
      return `np.${name}(${args.join(', ')})`;
    }
    if (['sin', 'cos', 'tan'].includes(name)) {
      return `${name}(${args[0]} r)`;
    }
    return `${name}(${args.join(', ')})`;
  }

  if (node.isParenthesisNode && node.content) {
    return `(${recurse(node.content)})`;
  }

  return node.toString();
}

/**
 * @brief Converts a MathJS AST node into Python/NumPy expression syntax.
 * @param node The MathJS AST node.
 * @return Python expression string.
 */
function toPython(node: MathAstNode): string {
  return serializeExportAst(node, 'python');
}

/**
 * @brief Converts a MathJS AST node into LaTeX/TikZ PGFPlots expression syntax.
 * @param node The MathJS AST node.
 * @return TikZ expression string.
 */
function toTikZ(node: MathAstNode): string {
  return serializeExportAst(node, 'tikz');
}

/**
 * @brief Formatting options controlling exported code output.
 */
export interface ExportOptions {
  /** @brief Suppress coordinate axes and grid lines in the exported figure. */
  hideAxes?: boolean;
  /** @brief Configure figure and axes background transparency (Python export). */
  transparentBg?: boolean;
}

/**
 * @brief Generates Python Matplotlib code for the given expressions and viewport bounds.
 * @param eqs Active expressions to export.
 * @param xMin Minimum horizontal bound string.
 * @param xMax Maximum horizontal bound string.
 * @param yMin Minimum vertical bound string.
 * @param yMax Maximum vertical bound string.
 * @param options Formatting flags.
 * @returns Complete Python script string.
 */
function generatePythonExport(
  eqs: Expression[],
  xMin: string,
  xMax: string,
  yMin: string,
  yMax: string,
  options: ExportOptions
): string {
  let py = `import numpy as np\nimport matplotlib.pyplot as plt\n\n`;
  py += `# Viewport setup\n`;
  py += `fig, ax = plt.subplots(figsize=(8, 8))\n`;

  if (options.transparentBg) {
    py += `fig.patch.set_alpha(0.0)\n`;
    py += `ax.patch.set_alpha(0.0)\n`;
  }
  if (options.hideAxes) {
    py += `ax.axis('off')\n`;
  }

  py += `ax.set_xlim([${xMin}, ${xMax}])\n`;
  py += `ax.set_ylim([${yMin}, ${yMax}])\n`;
  py += `ax.set_aspect('equal')\n\n`;

  for (const eq of eqs) {
    if (!eq.text) continue;
    py += `# --- ${eq.text} ---\n`;
    try {
      const explicitMatch = eq.text.match(/^\s*(y|f\(x\))\s*(=|<=|>=|<|>)\s*(.*)$/);
      if (explicitMatch) {
        const op = explicitMatch[2];
        const rhsPy = toPython(parseAst(explicitMatch[3].trim()));
        py += `x = np.linspace(${xMin}, ${xMax}, 1000)\n`;
        py += `y = ${rhsPy}\n`;
        if (op === '=') {
          py += `ax.plot(x, y, label=${JSON.stringify(eq.text)}, color='${eq.color}', linewidth=2)\n`;
        } else if (op === '<' || op === '<=') {
          py += `ax.fill_between(x, y, ${yMin}, alpha=0.2, label=${JSON.stringify(eq.text)}, color='${eq.color}')\n`;
        } else {
          py += `ax.fill_between(x, y, ${yMax}, alpha=0.2, label=${JSON.stringify(eq.text)}, color='${eq.color}')\n`;
        }
        continue;
      }

      const polarMatch = eq.text.match(/^\s*r\s*=\s*(.*)$/);
      if (polarMatch) {
        const rPy = toPython(parseAst(polarMatch[1]));
        py += `theta = np.linspace(0, 2 * np.pi, 1000)\n`;
        py += `r = ${rPy}\n`;
        py += `x = r * np.cos(theta)\n`;
        py += `y = r * np.sin(theta)\n`;
        py += `ax.plot(x, y, label=${JSON.stringify(eq.text)}, color='${eq.color}', linewidth=2)\n`;
        continue;
      }

      const funcMatch = eq.text.match(
        /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)\s*=(.*)$/
      );
      if (funcMatch) {
        const bodyPy = toPython(parseAst(funcMatch[3].trim()));
        py += `def ${funcMatch[1].trim()}(${funcMatch[2].trim()}):\n    return ${bodyPy}\n\n`;
        continue;
      }

      if (eq.text.includes('Circle')) {
        const circMatch = eq.text.match(/Circle\(\s*(.+?)\s*,\s*(.+?)\)/);
        if (circMatch) {
          const center = circMatch[1];
          const radius = circMatch[2];
          py += `circle = plt.Circle((${center}[0] if isinstance(${center}, np.ndarray) else ${center}[0], ${center}[1] if isinstance(${center}, np.ndarray) else ${center}[1]), ${radius}, fill=False, color='${eq.color}', linewidth=2)\n`;
          py += `ax.add_patch(circle)\n`;
        }
        continue;
      }

      if (eq.text.includes('Segment')) {
        const segMatch = eq.text.match(/Segment\(\s*(.+?)\s*,\s*(.+?)\)/);
        if (segMatch) {
          const p1 = segMatch[1];
          const p2 = segMatch[2];
          py += `ax.plot([${p1}[0], ${p2}[0]], [${p1}[1], ${p2}[1]], color='${eq.color}', linewidth=2)\n`;
        }
        continue;
      }

      const assignMatch = eq.text.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=(.*)$/);
      if (assignMatch) {
        const varName = assignMatch[1].trim();
        const rhs = assignMatch[2].trim();
        const pointMatch = rhs.match(/^\s*\((.+?)\s*,\s*(.+?)\)\s*$/);
        if (pointMatch) {
          py += `${varName} = np.array([${toPython(parseAst(pointMatch[1]))}, ${toPython(parseAst(pointMatch[2]))}])\n`;
        } else {
          py += `${varName} = ${toPython(parseAst(rhs))}\n`;
        }
        continue;
      }

      const paraMatch = eq.text.match(/^\s*\((.+?)\s*,\s*(.+?)\)\s*$/);
      if (paraMatch) {
        const xPy = toPython(parseAst(paraMatch[1]));
        const yPy = toPython(parseAst(paraMatch[2]));
        py += `t = np.linspace(0, 12 * np.pi, 1000)\n`;
        py += `x = ${xPy}\n`;
        py += `y = ${yPy}\n`;
        py += `ax.plot(x, y, label=${JSON.stringify(eq.text)}, color='${eq.color}', linewidth=2)\n`;
        continue;
      }

      const eqMatch = eq.text.match(/^(.*?)(<=|>=|<|>|=|~)(.*)$/);
      if (eqMatch) {
        const op = eqMatch[2];
        const lhsPy = toPython(parseAst(eqMatch[1].trim()));
        const rhsPy = toPython(parseAst(eqMatch[3].trim()));
        py += `X, Y = np.meshgrid(np.linspace(${xMin}, ${xMax}, 200), np.linspace(${yMin}, ${yMax}, 200))\n`;
        py += `Z = eval(${JSON.stringify(`${lhsPy} - (${rhsPy})`)}, globals(), {'x': X, 'y': Y})\n`;
        if (op === '=') {
          py += `ax.contour(X, Y, Z, levels=[0], colors=['${eq.color}'], linewidths=2)\n`;
        } else if (op === '<' || op === '<=') {
          py += `ax.contourf(X, Y, Z, levels=[-np.inf, 0], colors=['${eq.color}'], alpha=0.2)\n`;
        } else {
          py += `ax.contourf(X, Y, Z, levels=[0, np.inf], colors=['${eq.color}'], alpha=0.2)\n`;
        }
      }
    } catch (e) {
      py += `# Error exporting: ${e}\n`;
    }
  }

  py += options.hideAxes
    ? `\nplt.legend()\nplt.show()\n`
    : `\nplt.grid(True)\nplt.legend()\nplt.show()\n`;
  return py;
}

/**
 * @brief Generates LaTeX TikZ/PGFPlots code for the given expressions and viewport bounds.
 * @param eqs Active expressions to export.
 * @param xMin Minimum horizontal bound string.
 * @param xMax Maximum horizontal bound string.
 * @param yMin Minimum vertical bound string.
 * @param yMax Maximum vertical bound string.
 * @param options Formatting flags.
 * @returns Complete standalone LaTeX document string.
 */
function generateTikZExport(
  eqs: Expression[],
  xMin: string,
  xMax: string,
  yMin: string,
  yMax: string,
  options: ExportOptions
): string {
  let tz = `\\documentclass[tikz,border=10pt]{standalone}\n`;
  tz += `\\usepackage{pgfplots}\n`;
  tz += `\\pgfplotsset{compat=1.18}\n`;
  tz += `\\begin{document}\n`;
  tz += `\\begin{tikzpicture}\n`;

  const uniqueColors = Array.from(new Set(eqs.map((e) => e.color).filter(Boolean)));
  uniqueColors.forEach((color, i) => {
    tz += `\\definecolor{col${i}}{HTML}{${color.replace('#', '')}}\n`;
  });
  tz += `\n`;

  tz += `\\begin{axis}[\n`;
  tz += `  xmin=${xMin}, xmax=${xMax},\n`;
  tz += `  ymin=${yMin}, ymax=${yMax},\n`;
  tz += options.hideAxes ? `  hide axis,\n` : `  axis lines=center,\n  grid=both,\n`;
  tz += `  width=10cm, height=10cm\n`;
  tz += `]\n\n`;

  for (const eq of eqs) {
    if (!eq.text) continue;
    const colName = `col${uniqueColors.indexOf(eq.color)}`;
    tz += `% --- ${eq.text} ---\n`;
    try {
      const explicitMatch = eq.text.match(/^\s*(y|f\(x\))\s*(=|<=|>=|<|>)\s*(.*)$/);
      if (explicitMatch) {
        const op = explicitMatch[2];
        const rhsTz = toTikZ(parseAst(explicitMatch[3].trim()));
        if (op === '=') {
          tz += `\\addplot[domain=${xMin}:${xMax}, samples=200, smooth, color=${colName}, thick] {${rhsTz}};\n`;
        } else {
          tz += `\\addplot[domain=${xMin}:${xMax}, samples=200, smooth, color=${colName}, fill=${colName}, fill opacity=0.15, thick] {${rhsTz}};\n`;
        }
        continue;
      }

      const polarMatch = eq.text.match(/^\s*r\s*=\s*(.*)$/);
      if (polarMatch) {
        const rTz = toTikZ(parseAst(polarMatch[1]));
        tz += `\\draw[color=${colName}, thick, variable=\\t, domain=0:2*pi, samples=300, smooth] plot ({(${rTz})*cos(\\t r)}, {(${rTz})*sin(\\t r)});\n`;
        continue;
      }

      const funcMatch = eq.text.match(
        /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)\s*=(.*)$/
      );
      if (funcMatch) {
        const bodyTz = toTikZ(parseAst(funcMatch[3].trim()));
        tz += `% Function ${funcMatch[1].trim()}(${funcMatch[2].trim()}) declared in global document scope:\n% \\tikzset{declare function={${funcMatch[1].trim()}(\\${funcMatch[2].trim()}) = ${bodyTz};}}\n`;
        continue;
      }

      const paraMatch = eq.text.match(/^\s*\((.+?)\s*,\s*(.+?)\)\s*$/);
      if (paraMatch) {
        const xTz = toTikZ(parseAst(paraMatch[1]));
        const yTz = toTikZ(parseAst(paraMatch[2]));
        tz += `\\draw[color=${colName}, thick, variable=\\t, domain=0:12*pi, samples=300, smooth] plot ({${xTz}}, {${yTz}});\n`;
        continue;
      }

      if (eq.text.includes('Segment')) {
        const segMatch = eq.text.match(/Segment\(\s*(.+?)\s*,\s*(.+?)\)/);
        if (segMatch) {
          tz += `\\draw[color=${colName}, thick] (${segMatch[1]}) -- (${segMatch[2]});\n`;
        }
        continue;
      }

      if (eq.text.includes('Circle')) {
        const circMatch = eq.text.match(/Circle\(\s*(.+?)\s*,\s*(.+?)\)/);
        if (circMatch) {
          tz += `\\draw[color=${colName}, thick] (${circMatch[1]}) circle (${circMatch[2]});\n`;
        }
        continue;
      }

      tz += `% (Fallback for ${eq.text})\n`;
    } catch (e) {
      tz += `% Error exporting: ${e}\n`;
    }
  }

  tz += `\\end{axis}\n`;
  tz += `\\end{tikzpicture}\n`;
  tz += `\\end{document}\n`;
  return tz;
}

/**
 * @brief Generates export source code for the current expressions and camera state.
 * @param eqs Array of workspace expressions.
 * @param cam Current camera viewport coordinates and zoom.
 * @param mode Output target format ('python' or 'tikz').
 * @param options Optional formatting flags (axis visibility, background transparency).
 * @returns Generated Python Matplotlib or LaTeX TikZ source string.
 */
export function generateCode(
  eqs: Expression[],
  cam: CameraState,
  mode: string,
  options: ExportOptions = {}
): string {
  const xMin = (cam.x - cam.zoom).toFixed(2);
  const xMax = (cam.x + cam.zoom).toFixed(2);
  const yMin = (cam.y - cam.zoom).toFixed(2);
  const yMax = (cam.y + cam.zoom).toFixed(2);

  return mode === 'python'
    ? generatePythonExport(eqs, xMin, xMax, yMin, yMax, options)
    : generateTikZExport(eqs, xMin, xMax, yMin, yMax, options);
}
