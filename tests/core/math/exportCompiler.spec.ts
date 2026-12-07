import { describe, expect, it } from 'vitest';
import { generateCode } from '../../../src/core/math/exportCompiler';
import type { CameraState, Expression } from '../../../src/core/types';

const baseCamera: CameraState = { x: 0, y: 0, zoom: 10 };

function makeExpr(text: string, color = '#3b82f6'): Expression {
  return {
    id: `id-${text}`,
    type: 'math',
    text,
    latex: text,
    color,
    visible: true,
  };
}

describe('Export Compiler', () => {
  it('generates Python Matplotlib code across explicit, polar, parametric, geometry, and implicit expressions', () => {
    const exprs: Expression[] = [
      makeExpr(''),
      makeExpr('y = x^2 + sin(x)'),
      makeExpr('f(x) <= derivative(x^2, x)'),
      makeExpr('y > abs(x) + exp(x) - log(x) + sqrt(pi * e)'),
      makeExpr('r = 2 * cos(theta)'),
      makeExpr('g(u) = cos(u) + unknownFn(u, 2)'),
      makeExpr('Circle(A, 3)'),
      makeExpr('Segment(A, B)'),
      makeExpr('P = (1, 2)'),
      makeExpr('k = -5 + (2)'),
      makeExpr('(cos(t), sin(t))'),
      makeExpr('x^2 + y^2 = 9'),
      makeExpr('x^2 + y^2 <= 4'),
      makeExpr('x + y > 1'),
      makeExpr('y = + * invalid'),
    ];

    const py = generateCode(exprs, baseCamera, 'python', {
      hideAxes: true,
      transparentBg: true,
    });

    expect(py).toContain('import matplotlib.pyplot as plt');
    expect(py).toContain('fig.patch.set_alpha(0.0)');
    expect(py).toContain("ax.axis('off')");
    expect(py).toContain('ax.set_xlim([-10.00, 10.00])');
    expect(py).toContain('ax.plot(x, y');
    expect(py).toContain('np.gradient((x ** 2), x)');
    expect(py).toContain('ax.fill_between');
    expect(py).toContain('np.pi');
    expect(py).toContain('np.e');
    expect(py).toContain('def g(u):');
    expect(py).toContain('np.unknownFn(u, 2)');
    expect(py).toContain('plt.Circle');
    expect(py).toContain('P = np.array([1, 2])');
    expect(py).toContain('k = (-5 + (2))');
    expect(py).toContain('ax.contour(X, Y, Z');
    expect(py).toContain('ax.contourf(X, Y, Z');
    expect(py).toContain('# Error exporting:');
    expect(py).not.toContain('plt.grid(True)');

    const pyGrid = generateCode([makeExpr('y = x')], baseCamera, 'python');
    expect(pyGrid).toContain('plt.grid(True)');
  });

  it('generates standalone LaTeX TikZ/PGFPlots output for all supported constructs', () => {
    const exprs: Expression[] = [
      makeExpr('', ''),
      makeExpr('y = sin(x) + (x^2)', '#ef4444'),
      makeExpr('y < x - 1', '#10b981'),
      makeExpr('r = 1 + cos(theta)', '#3b82f6'),
      makeExpr('h(u) = tan(u) + pi + e', '#8b5cf6'),
      makeExpr('(cos(t), sin(theta) - (-t))', '#f59e0b'),
      makeExpr('Segment(A, B)', '#111827'),
      makeExpr('Circle(A, 5)', '#6366f1'),
      makeExpr('x^2 + y^2 = 1', '#000000'),
      makeExpr('y = * invalid', '#000000'),
    ];

    const tz = generateCode(exprs, baseCamera, 'tikz', { hideAxes: true });
    expect(tz).toContain('\\documentclass[tikz,border=10pt]{standalone}');
    expect(tz).toContain('\\definecolor{col0}{HTML}{ef4444}');
    expect(tz).toContain('hide axis,');
    expect(tz).toContain('sin(\\x r)');
    expect(tz).toContain('fill opacity=0.15');
    expect(tz).toContain('cos(\\t r)');
    expect(tz).toContain('% Function h(u) declared in global document scope:');
    expect(tz).toContain('\\draw[color=col5, thick] (A) -- (B);');
    expect(tz).toContain('\\draw[color=col6, thick] (A) circle (5);');
    expect(tz).toContain('% (Fallback for x^2 + y^2 = 1)');
    expect(tz).toContain('% Error exporting:');

    const tzWithGrid = generateCode([makeExpr('y = x')], baseCamera, 'tikz');
    expect(tzWithGrid).toContain('axis lines=center,');
  });
});
