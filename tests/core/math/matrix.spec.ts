import { describe, expect, it } from 'vitest';
import { compileExpression } from '../../../src/core/math/evaluator';

describe('Matrix Compilation', () => {
  it('compiles a 2x2 matrix literal and evaluates its rows', () => {
    const compiled = compileExpression('M = [[1, 2], [3, 4]]');
    expect(compiled).not.toBeNull();
    expect(compiled!.name).toBe('M');
    expect(compiled!.type).toBe('explicit');
    expect(compiled!.constantValue).toBeDefined();

    const evaluated = compiled!.constantValue!({}) as { toArray?: () => number[][] } | number[][];
    const rows =
      typeof (evaluated as { toArray?: () => number[][] }).toArray === 'function'
        ? (evaluated as { toArray: () => number[][] }).toArray()
        : (evaluated as number[][]);
    expect(rows).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});
