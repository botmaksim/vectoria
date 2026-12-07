import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { expressions } from '../../src/state/store';
import { ToolRegistry, toolsRegistry } from '../../src/state/toolRegistry';

describe('ToolRegistry', () => {
  beforeEach(() => {
    expressions.set([
      {
        id: 'expr-fn',
        type: 'math',
        text: 'f(x) = x^2 + 1',
        latex: 'f(x)=x^2+1',
        color: '#3b82f6',
        visible: true,
      },
      {
        id: 'expr-expr',
        type: 'math',
        text: 'a + b',
        latex: 'a+b',
        color: '#ef4444',
        visible: true,
      },
      {
        id: 'expr-empty',
        type: 'math',
        text: '',
        latex: '',
        color: '#10b981',
        visible: true,
      },
    ]);
  });

  it('initializes default CAS modes, geometry tools, expression actions, and table actions', () => {
    const reg = new ToolRegistry();
    expect(get(reg.getCasModes()).length).toBeGreaterThanOrEqual(5);
    expect(get(reg.getGeometryTools()).some((t) => t.id === 'conic')).toBe(true);
    expect(get(reg.getExpressionActions()).some((t) => t.id === 'add_folder')).toBe(true);
    expect(get(reg.getTableActions()).some((t) => t.id === 'delaunay')).toBe(true);
    expect(toolsRegistry).toBeInstanceOf(ToolRegistry);
  });

  it('creates custom tools across every panel, exports JSON, and re-imports cleanly', () => {
    const reg = new ToolRegistry();

    reg.createCustomToolFromExpression('cas', 'expr-fn', 'SquarePlus1');
    reg.createCustomToolFromExpression('geometry', 'expr-expr');
    reg.createCustomToolFromExpression('expression', 'expr-fn');
    reg.createCustomToolFromExpression('table', 'expr-expr', 'SumAB');

    // Ignores missing or empty source expressions
    const countBefore = get(reg.getCasModes()).length;
    reg.createCustomToolFromExpression('cas', 'nonexistent');
    reg.createCustomToolFromExpression('cas', 'expr-empty');
    expect(get(reg.getCasModes())).toHaveLength(countBefore);

    const exported = reg.exportCustomTools();
    const parsed = JSON.parse(exported) as Array<{
      id: string;
      macroTemplate: string;
      isCustom: boolean;
    }>;
    expect(parsed).toHaveLength(4);
    expect(parsed[0].macroTemplate).toBe('f(x)');
    expect(parsed[1].macroTemplate).toBe('(a + b)');

    // Invoke generated action directly
    const createdCas = get(reg.getCasModes()).find((t) => t.isCustom);
    const exprLenBefore = get(expressions).length;
    createdCas!.action!();
    expect(get(expressions).length).toBe(exprLenBefore + 1);

    // Import into fresh registry + deduplicate repeat imports + skip malformed entries
    const targetReg = new ToolRegistry();
    targetReg.importCustomTools(exported);
    const afterFirstImport = get(targetReg.getCasModes()).length;
    targetReg.importCustomTools(exported); // duplicate IDs skipped
    expect(get(targetReg.getCasModes())).toHaveLength(afterFirstImport);

    const reimportedCustom = get(targetReg.getGeometryTools()).find((t) => t.isCustom);
    expect(reimportedCustom).toBeDefined();
    reimportedCustom!.action!();
    expect(get(expressions).length).toBe(exprLenBefore + 2);

    // Invalid JSON, non-array JSON, and incomplete custom entries
    targetReg.importCustomTools('not valid json {');
    targetReg.importCustomTools('{"notAnArray": true}');
    targetReg.importCustomTools(JSON.stringify([{ id: 'bad', isCustom: false }]));
    expect(get(targetReg.getCasModes())).toHaveLength(afterFirstImport);
  });
});
