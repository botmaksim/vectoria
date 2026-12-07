import { describe, it, expect } from 'vitest';
import { matrix } from 'mathjs';
import { compileExpression } from '../../../src/core/math/evaluator';
import { compileCalculusAndRegression } from '../../../src/core/math/calculusCompiler';

describe('Calculus & Regression Compiler', () => {
  describe('Integrals', () => {
    it('should compile definite integrals using the int() notation', () => {
      const compiled = compileExpression('int(x^2, 0, 3)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('integral');

      // Integral of x^2 is represented dynamically. Evaluator creates a fnExplicit for plotting.
      expect(compiled!.fnExplicit).toBeDefined();
      expect(compiled!.boundsFn).toBeDefined();

      const scope = {};
      // The bounds are statically 0 and 3
      expect(compiled!.boundsFn!(scope)).toEqual([0, 3]);

      // And the function inside is x^2
      expect(compiled!.fnExplicit!(2, scope)).toBe(4);
    });

    it('should compile function integrals using int()', () => {
      const compiled = compileExpression('int(sin(x), 0, pi)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('integral');

      // Function value at x = pi/2 is sin(pi/2) = 1
      expect(compiled!.fnExplicit!(Math.PI / 2, {})).toBeCloseTo(1);
    });
  });

  describe('Regression Solver', () => {
    it('should compile regression syntax and solve for simple linear data', () => {
      const compiled = compileExpression('y1 ~ m * x1 + c');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('regression');
      expect(compiled!.regressionSolve).toBeDefined();
      expect(compiled!.fnExplicit).toBeDefined();

      const scope = {
        x1: [1, 2, 3, 4],
        y1: [2, 4, 6, 8],
      };

      // Should solve dynamically and return params
      const results = compiled!.regressionSolve!(scope);
      expect(results).not.toBeNull();
      expect(results!.params).toHaveProperty('m');
      expect(results!.params).toHaveProperty('c');
      expect(results!.params.m).toBeCloseTo(2, 0); // Linear fit yields slope ~ 2
      expect(results!.params.c).toBeCloseTo(0, 0); // intercept ~ 0
    });

    it('should treat missing regression variables as unknown parameters and solve', () => {
      const compiled = compileExpression('y1 ~ m * x1 + c');
      const scope = { x1: [1, 2, 3] }; // Missing y1
      // The compiler initializes missing variables as parameters with value 1.0 and attempts to solve
      const results = compiled!.regressionSolve!(scope);
      expect(results).not.toBeNull();
      expect(results!.params).toBeDefined();
    });

    it('handles custom functions in integrals, polynom(d), Matrix columns, warm-start params, and edge guards', () => {
      const intWithCustom = compileCalculusAndRegression(
        'int(g(x), a, b)',
        undefined,
        new Set<string>(),
        { g: { param: 'u', body: 'u + 1' } }
      );
      expect(intWithCustom).not.toBeNull();
      expect(intWithCustom!.fnExplicit!(2, {})).toBe(3);
      expect(intWithCustom!.boundsFn!({ a: 1, b: 4 })).toEqual([1, 4]);

      // Polynomial shorthand regression + Matrix columns + prevParams + customNames
      const polyCompiled = compileCalculusAndRegression(
        'y_1 ~ polynom(2)',
        undefined,
        new Set<string>(),
        undefined,
        new Set<string>(['y_1', 'x_1'])
      );
      expect(polyCompiled).not.toBeNull();
      const matScope = {
        x_1: matrix([0, 1, 2, 3]),
        y_1: matrix([1, 2, 5, 10]),
        c_0: 0.5,
      };
      const firstFit = polyCompiled!.regressionSolve!(matScope);
      expect(firstFit).not.toBeNull();
      expect(firstFit!.rSquared).toBeGreaterThan(0.9);
      const warmFit = polyCompiled!.regressionSolve!(matScope, firstFit!.params);
      expect(warmFit).not.toBeNull();
      expect(
        Number(polyCompiled!.fnExplicit!(2, { ...matScope, ...warmFit!.params }))
      ).toBeGreaterThan(3);

      // f(x) = assignment & custom function inside regression + t loop variable + empty/no-unknown guards
      const fxReg = compileCalculusAndRegression(
        'f(x) ~ g(x_1) * a',
        undefined,
        new Set<string>(),
        { g: { param: 'u', body: 'u' } }
      );
      expect(fxReg).not.toBeNull();
      expect(fxReg!.regressionSolve!({ x_1: [] })).toBeNull();

      const noUnknowns = compileCalculusAndRegression('y_1 ~ x_1 + t', undefined, new Set());
      expect(noUnknowns!.regressionSolve!({ x_1: [1, 2], y_1: [1, 2], t: 0 })).toBeNull();

      expect(compileCalculusAndRegression('not_an_equation', undefined, new Set())).toBeNull();
    });
  });
});
