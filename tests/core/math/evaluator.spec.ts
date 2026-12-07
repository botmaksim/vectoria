import { describe, it, expect } from 'vitest';
import { compileExpression } from '../../../src/core/math/evaluator';

describe('Evaluator Core', () => {
  describe('compileExpression', () => {
    it('should return explicit function data for standard equations', () => {
      const compiled = compileExpression('y = 2 * x + 1');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');
      expect(compiled!.fnExplicit).toBeDefined();

      const val = compiled!.fnExplicit!(5, {});
      expect(val).toBe(11);
    });

    it('should correctly evaluate standard f(x) definitions', () => {
      const compiled = compileExpression('f(x) = x^2');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');

      const val = compiled!.fnExplicit!(3, {});
      expect(val).toBe(9);
    });

    it('should compile standalone expressions of x as explicit functions with fnExplicit', () => {
      const compiled = compileExpression('sin(x)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');
      expect(typeof compiled!.fnExplicit).toBe('function');
      expect(compiled!.fnExplicit!(Math.PI / 2, {})).toBeCloseTo(1, 5);
    });

    it('should compile implicit equations and fallback to glsl rendering', () => {
      const compiled = compileExpression('x^2 + y^2 = 1');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('implicit');
      expect(compiled!.fnImplicit).toBeDefined();

      const scope = {};
      const valInside = compiled!.fnImplicit!(0, 0, scope);
      // Implicit format is LHS - RHS, so (0^2 + 0^2) - 1 = -1
      expect(valInside).toBe(-1);

      const valOnCircle = compiled!.fnImplicit!(1, 0, scope);
      expect(valOnCircle).toBe(0);
    });

    it('should compile inequalities as inequality type', () => {
      const compiled = compileExpression('y > x');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('inequality');
      expect(compiled?.glslExpr).toBeDefined();
    });

    it('should compile constant standalone values', () => {
      const compiled = compileExpression('15 + 2 * a');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');

      // Since there's no x dependency, it compiles as a constant explicit term
      expect(compiled!.constantValue).toBeDefined(); // Getter that evaluates the term
    });

    it('should compile standalone derivatives of x into explicit functions', () => {
      const compiled = compileExpression('Derivative(x^2, x)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');
      expect(typeof compiled!.fnExplicit).toBe('function');
      expect(compiled!.fnExplicit!(3, {})).toBeCloseTo(6, 5);
    });

    it('should fallback to geometry compilation when applicable', () => {
      const compiled = compileExpression('Circle(A_1, 5)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('circle');
    });

    it('should support custom functions during compilation', () => {
      const compiled = compileExpression('y = f(x) + f(2)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');

      const scope = { f: (x: number) => x * 10 };
      const val = compiled!.fnExplicit!(3, scope); // f(3) + f(2) = 30 + 20 = 50
      expect(val).toBe(50);
    });

    it('should support custom names that should not be split', () => {
      // Note: evaluator uses `compileExplicit` for variable assignments, and it sets customNames
      const compiled = compileExpression('y = mvar * x');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('explicit');
    });

    it('should flag equations as traced if wrapped in Trace()', () => {
      const compiled = compileExpression('Trace(x^2)');
      expect(compiled).not.toBeNull();
      expect(compiled!.isTraced).toBe(true);

      // Evaluator unwraps Trace(x^2) into x^2 which is compiled to explicit
      expect(compiled!.type).toBe('explicit');
    });

    it('should handle invalid equations gracefully', () => {
      const compiled = compileExpression('y = + * 5');
      expect(compiled).toBeNull();
    });

    it('should preprocess MathLive integrals and derivatives', () => {
      // Evaluator's preprocessMathLive is internal but we can test it indirectly via its compilation result
      // e.g. int_0^5 x^2 dx becomes int(x^2, 0, 5) which is evaluated by nerdamer into an explicit function or constant
      const compiled = compileExpression('int_0^5 x^2 dx');
      expect(compiled).not.toBeNull();

      // Should compile as an integral
      expect(compiled!.type).toBe('integral');
      expect(compiled!.fnExplicit).toBeDefined();

      // e.g. d/dx(x^2) becomes derivative(x^2, x) => 2*x
      const deriv = compileExpression('d/dx(x^2)');
      expect(deriv).not.toBeNull();
    });

    it('should compile action mapping correctly', () => {
      const compiled = compileExpression('a -> a + 1');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('action');
      expect(compiled!.actionExecute).toBeDefined();

      const scope = { a: 5 };
      const result = compiled!.actionExecute!(scope);
      expect(result).toEqual({ target: 'a', value: 6 });
    });

    it('should fallback to parametric when defining r = ... (polar coordinates)', () => {
      const compiled = compileExpression('r = sin(theta)');
      expect(compiled).not.toBeNull();
      expect(compiled!.type).toBe('parametric');
      expect(compiled!.fnParametric).toBeDefined();

      // Polar parametric: x = r * cos(theta), y = r * sin(theta)
      // r = sin(pi/2) = 1. x = 1 * cos(pi/2) = 0, y = 1 * sin(pi/2) = 1
      const pt = compiled!.fnParametric!(Math.PI / 2, {});
      expect(pt.x).toBeCloseTo(0);
      expect(pt.y).toBeCloseTo(1);
    });

    it('supports Trace wrapper, macros, inverse f(y), inequalities, polar implicit, parametric tuples, nullclines, and constants', () => {
      // Trace(...) wrapper and customNames / macros expansion
      const traced = compileExpression(
        'Trace(y = M * x + g(x))',
        { g: { param: 'u', body: 'u + 1' } },
        new Set(['M']),
        { M: '2' }
      );
      expect(traced?.isTraced).toBe(true);

      // Standalone expression without x/y -> constantValue
      const constant = compileExpression('2 + 3 * a');
      expect(constant?.constantValue?.({ a: 4 })).toBe(14);

      // Inverse function g(y) = y^2 compiles as implicit curve x - y^2 = 0
      const invFn = compileExpression('g(y) = y^2');
      expect(invFn?.type).toBe('implicit');
      expect(invFn?.fnImplicit?.(4, 2, {})).toBe(0);

      // Explicit inequality + unsupported GLSL fallback warning (gamma exists in MathJS, not WebGL)
      const ineq = compileExpression('y < abs(x) + gamma(x)');
      expect(ineq?.type).toBe('inequality');
      expect(ineq?.glslExpr).toBeUndefined();
      expect(ineq?.fnImplicit?.(1, -1, {})).toBeLessThan(0);

      // Implicit equation using r and theta + custom macros
      const polarImp = compileExpression('r + theta = 2');
      expect(polarImp?.type).toBe('implicit');
      expect(Number.isFinite(polarImp!.fnImplicit!(1, 0, {}))).toBe(true);

      // Parametric tuple + invalid parametric tuple fallback
      const para = compileExpression('(cos(t), sin(t))');
      expect(para?.type).toBe('parametric');
      expect(para!.fnParametric!(0, {}).x).toBeCloseTo(1, 5);
      const badPara = compileExpression('(cos(t), +)');
      expect(badPara).toBeNull();

      // Nullcline differential assignment dx_dt = x - y
      const nullcline = compileExpression('dx_dt = x - y');
      expect(nullcline?.type).toBe('implicit');
      expect(nullcline?.evaluatedExpression).toContain('Nullcline');
      expect(nullcline?.fnImplicit?.(3, 1, {})).toBe(2);

      // Standalone expression referencing y -> implicit = 0
      const standaloneY = compileExpression('y - x^2');
      expect(standaloneY?.type).toBe('implicit');
      expect(standaloneY?.fnImplicit?.(2, 4, {})).toBe(0);

      // Failing evaluation returns NaN safely in explicit fnExplicit
      const divByZero = compileExpression('y = nonexistentFn(x)');
      expect(divByZero?.fnExplicit?.(1, {})).toBeNaN();

      // Failing action execution returns null safely
      const badAction = compileExpression('a -> nonexistentFn(a)');
      expect(badAction?.actionExecute?.({})).toBeNull();

      // Left-hand substitution fallback and macro left-hand side handling
      const macroLhs = compileExpression('dx_dt = x + 1', undefined, undefined, { dx_dt: 'x' });
      expect(macroLhs?.type).toBe('implicit');
    });
  });
});
