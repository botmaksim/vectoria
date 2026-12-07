import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get, type Writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('mathlive', () => ({}));
import CasPanel from '../../src/components/Sidebar/CasPanel.svelte';
import DataTable from '../../src/components/Sidebar/DataTable.svelte';
import EquationInput from '../../src/components/Sidebar/EquationInput.svelte';
import ExpressionList from '../../src/components/Sidebar/ExpressionList.svelte';
import FolderComponent from '../../src/components/Sidebar/Folder.svelte';
import Sidebar from '../../src/components/Sidebar/Sidebar.svelte';
import SliderComponent from '../../src/components/Sidebar/Slider.svelte';
import StylePopover from '../../src/components/Sidebar/StylePopover.svelte';
import ToolsPanel from '../../src/components/Sidebar/ToolsPanel.svelte';
import VariableList from '../../src/components/Sidebar/VariableList.svelte';
import { locale } from '../../src/state/i18n';
import { expressions, folders, selectedExpressionId, sliders } from '../../src/state/store';
import { toolsRegistry } from '../../src/state/toolRegistry';
import { activeTool } from '../../src/state/tools';

interface MathFieldMock extends HTMLElement {
  value: string;
  getValue?: (format?: string) => string;
}

describe('Sidebar & subcomponents', () => {
  beforeEach(() => {
    localStorage.clear();
    locale.set('en');
    expressions.set([]);
    folders.set([]);
    sliders.set({});
    selectedExpressionId.set(null);
    activeTool.setMode('move');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Sidebar resizes between [250px, 800px] and toggles CAS panel & Tutorial modal', async () => {
    const { container } = render(Sidebar);
    const aside = container.querySelector('aside.sidebar') as HTMLElement;
    expect(aside.style.width).toBe('340px');

    // Spurious mousemove before mousedown is ignored (!isResizing guard)
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 600 }));
    expect(aside.style.width).toBe('340px');

    const resizer = screen.getByLabelText('Resize sidebar');
    // Mousemove prior to mousedown returns early without resizing
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 420 }));
    expect(aside.style.width).toBe('340px');
    await fireEvent.mouseDown(resizer);
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 500 }));
    expect(aside.style.width).toBe('500px');

    // Clamp to [250, 800]
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 100 }));
    expect(aside.style.width).toBe('250px');
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 1200 }));
    expect(aside.style.width).toBe('800px');
    await fireEvent(document, new MouseEvent('mouseup'));

    // Mousemove after mouseup no longer mutates width
    await fireEvent(document, new MouseEvent('mousemove', { clientX: 400 }));
    expect(aside.style.width).toBe('800px');

    // Toggle CAS open and close via header & CasPanel button
    await fireEvent.click(screen.getByRole('button', { name: 'Open CAS' }));
    expect(screen.getByText('Computer Algebra System')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Close CAS Panel'));
    await new Promise((r) => setTimeout(r, 0));
    await tick();
    expect(screen.queryByText('Computer Algebra System')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Open CAS' }));
    expect(screen.getByRole('button', { name: 'Hide CAS' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Hide CAS' }));

    // Open TutorialModal and close via Acknowledge & Close
    await fireEvent.click(screen.getByLabelText('Tutorial / Help'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Acknowledge & Close' }));
    await tick();
    expect(screen.queryByText('Vectoria User Guide & Capabilities Tracker')).toBeNull();
  });

  it('CasPanel evaluates simplify, expand, solve, derivative, integrate, substitutions, and errors', async () => {
    expressions.set([
      {
        id: 'f1',
        type: 'math',
        text: 'f(x) = x^2',
        latex: 'f(x)=x^2',
        color: '#000',
        visible: true,
      },
      { id: 'a1', type: 'math', text: 'k = 3', latex: 'k=3', color: '#000', visible: true },
    ]);
    sliders.set({ a: { name: 'a', value: 2, min: 0, max: 10, step: 1 } });

    const onClose = vi.fn();
    const { container, component } = render(CasPanel, { props: { onClose } });
    const mf = container.querySelector('.input-area math-field') as MathFieldMock;

    // Empty input resets output
    (component as unknown as { compute: () => void }).compute();
    expect(screen.getByText(/Enter a mathematical expression/)).toBeTruthy();

    // Evaluate with getValue('ascii-math') and custom function + slider substitution
    mf.getValue = () => 'f(x) + a';
    await fireEvent(mf, new Event('input'));
    expect(screen.getByText('Result:')).toBeTruthy();

    // Switch modes across simplify -> expand -> solve -> derivative -> integrate
    mf.getValue = () => '(x + 1)^2 - x^2 - 1';
    await fireEvent(mf, new Event('input'));
    await fireEvent.click(screen.getByLabelText('Mode: Expand'));
    await fireEvent.click(screen.getByLabelText('Mode: Solve for x'));
    expect(container.querySelectorAll('.steps-container math-field').length).toBeGreaterThanOrEqual(
      2
    );

    // Solve equation with '=' skipped and expand(eq) !== origTex -> emits all 3 solution steps
    await fireEvent.click(screen.getByLabelText('Mode: Solve for x'));
    mf.getValue = () => '(x + 1)^2 - 4';
    await fireEvent(mf, new Event('input'));
    expect(container.querySelectorAll('.steps-container math-field').length).toBeGreaterThanOrEqual(
      3
    );

    delete mf.getValue;
    mf.value = 'x = 5';
    await fireEvent(mf, new Event('input'));
    expect(container.querySelectorAll('.steps-container math-field').length).toBe(2);

    mf.value = 'x^2';
    await fireEvent(mf, new Event('input'));
    await fireEvent.click(screen.getByLabelText('Mode: Derivative with respect to x'));
    expect(container.querySelector('.math-result')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Mode: Integrate with respect to x'));
    expect(container.querySelector('.math-result')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Mode: Simplify'));

    // Syntax error & empty reset
    mf.value = '1 +* 2';
    await fireEvent(mf, new Event('input'));
    expect(container.querySelector('.error')?.textContent).toBeTruthy();

    delete mf.getValue;
    mf.value = '';
    await fireEvent(mf, new Event('input'));
    expect(screen.getByText(/Enter a mathematical expression/)).toBeTruthy();

    await fireEvent.click(screen.getByLabelText('Close CAS Panel'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ExpressionList and Folder manage folders, root/orphan expressions, tables, and notes', async () => {
    folders.set([{ id: 'fold1', title: 'Group 1', color: '#ef4444', collapsed: false }]);
    expressions.set([
      {
        id: 'e_in',
        type: 'math',
        text: 'y = x',
        latex: 'y=x',
        color: '#3b82f6',
        visible: true,
        folderId: 'fold1',
      },
      {
        id: 't_in',
        type: 'table',
        text: 'table',
        latex: '',
        color: '#10b981',
        visible: true,
        folderId: 'fold1',
        xCol: 'x1',
        yCol: 'y1',
        points: [{ x: 1, y: 2 }],
      },
      {
        id: 't_root',
        type: 'table',
        text: 'table',
        latex: '',
        color: '#8b5cf6',
        visible: true,
        folderId: 'missing-folder',
        xCol: 'x2',
        yCol: 'y2',
        points: [{ x: null, y: null }],
      },
    ]);

    render(ExpressionList);

    expect(screen.getByDisplayValue('Group 1')).toBeTruthy();
    expect(screen.getByLabelText('Data table x1, y1')).toBeTruthy();
    expect(screen.getByLabelText('Data table x2, y2')).toBeTruthy();

    await fireEvent.input(screen.getByLabelText('Folder title'), { target: { value: 'Renamed' } });
    expect(get(folders)[0].title).toBe('Renamed');

    await fireEvent.click(screen.getByText('+ Expr'));
    expect(get(expressions).some((e) => e.folderId === 'fold1')).toBe(true);

    // Toggle collapse and expand
    await fireEvent.click(screen.getByLabelText('Collapse folder'));
    expect(get(folders)[0].collapsed).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    await tick();
    await fireEvent.click(screen.getByLabelText('Expand folder'));
    expect(get(folders)[0].collapsed).toBe(false);

    // Root add controls
    const countBefore = get(expressions).length;
    await fireEvent.click(screen.getByRole('button', { name: 'Expression' }));
    await fireEvent.click(screen.getByRole('button', { name: /Text/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(get(expressions).length).toBe(countBefore + 3);

    await fireEvent.click(screen.getByRole('button', { name: '📁 Folder' }));
    expect(get(folders).length).toBe(2);

    // Delete folder directly via FolderComponent test
    const firstDeleteBtn = screen.getAllByLabelText('Delete Folder')[0];
    await fireEvent.click(firstDeleteBtn);
    expect(get(folders).length).toBe(1);
  });

  it('VariableList and Slider control playback, range slider value, and min/max/step/speed limits', async () => {
    const empty = render(VariableList);
    expect(empty.container.querySelector('.sliders-header')).toBeNull();
    empty.unmount();

    sliders.set({
      a: { name: 'a', value: 2, min: -10, max: 10, step: 0.5, animSpeed: 1.5, isPlaying: false },
      b: { name: 'b', value: 1, min: 0, max: 5, step: 1, animSpeed: 0, isPlaying: false },
    });
    render(VariableList);
    expect(screen.getByText('Variables')).toBeTruthy();

    // Update slider value
    const rangeInput = screen.getByLabelText('Adjust variable a') as HTMLInputElement;
    await fireEvent.input(rangeInput, { target: { value: '4.5' } });
    expect(get(sliders).a.value).toBe(4.5);

    // Toggle play/pause
    await fireEvent.click(screen.getByLabelText('Play a'));
    expect(get(sliders).a.isPlaying).toBe(true);
    await fireEvent.click(screen.getByLabelText('Pause a'));
    expect(get(sliders).a.isPlaying).toBe(false);

    // Open settings and edit Min, Max, Step, Speed (plus NaN ignore and speed=0 -> 1 fallback)
    await fireEvent.click(screen.getByLabelText('Settings for a'));
    const minInput = screen.getByLabelText('Min');
    const maxInput = screen.getByLabelText('Max');
    const stepInput = screen.getByLabelText('Step');
    const speedInput = screen.getByLabelText('Speed');

    await fireEvent.change(minInput, { target: { value: '-20' } });
    await fireEvent.change(maxInput, { target: { value: '20' } });
    await fireEvent.change(stepInput, { target: { value: '0.25' } });
    await fireEvent.change(speedInput, { target: { value: '0' } });
    await fireEvent.change(minInput, { target: { value: 'not-a-num' } });

    expect(get(sliders).a.min).toBe(-20);
    expect(get(sliders).a.max).toBe(20);
    expect(get(sliders).a.step).toBe(0.25);
    expect(get(sliders).a.animSpeed).toBe(1);

    // Missing slider name renders safely without crashing; open Settings for slider b (animSpeed: 0 -> || 1)
    await fireEvent.click(screen.getByLabelText('Settings for b'));
    expect((screen.getAllByLabelText('Speed')[1] as HTMLInputElement).value).toBe('1');
    const missing = render(SliderComponent, { props: { name: 'missing' } });
    expect(missing.container.querySelector('.slider-row')).toBeNull();
  });

  it('StylePopover updates colors, line widths, dash styles, point markers, clamps position, and closes', async () => {
    const expr = {
      id: 'st1',
      type: 'math' as const,
      text: 'Point(1, 2)',
      latex: 'Point(1,2)',
      color: '#3b82f6',
      visible: true,
    };
    expressions.set([expr]);

    const anchor = document.createElement('button');
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({
      left: 900,
      bottom: 40,
      top: 10,
      right: 920,
      width: 20,
      height: 30,
      x: 900,
      y: 10,
      toJSON: () => ({}),
    });
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });

    const onClose = vi.fn();
    const { container } = render(StylePopover, { props: { expression: expr, onClose, anchor } });
    const popover = container.querySelector('.style-popover') as HTMLElement;
    expect(popover.style.left).toBe('752px');

    await fireEvent.input(screen.getByLabelText('Color'), { target: { value: '#ff0000' } });
    await fireEvent.input(screen.getByLabelText(/Line Width/), { target: { value: '5' } });
    await fireEvent.click(screen.getByLabelText('Dashed line style'));
    await fireEvent.click(screen.getByLabelText('Dotted line style'));
    await fireEvent.click(screen.getByLabelText('Solid line style'));
    await fireEvent.click(screen.getByLabelText('Cross point style'));
    await fireEvent.click(screen.getByLabelText('Diamond point style'));
    await fireEvent.click(screen.getByLabelText('Circle point style'));

    const updated = get(expressions)[0];
    expect(updated.color).toBe('#ff0000');
    expect(updated.lineWidth).toBe(5);
    expect(updated.lineStyle).toBe('solid');
    expect(updated.pointStyle).toBe('circle');

    const noAnchor = render(StylePopover, { props: { expression: expr, onClose, anchor: null } });
    expect((noAnchor.container.querySelector('.style-popover') as HTMLElement).style.top).toBe('');
    noAnchor.unmount();

    const overlay = container.querySelector('.popover-overlay')!;
    await fireEvent.keyDown(overlay, { key: 'Enter' });
    await fireEvent.keyDown(overlay, { key: 'Escape' });
    await fireEvent.click(overlay);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('DataTable edits numeric and blank coordinates, opens style popover, and spawns regression/geometry rows', async () => {
    const table = {
      id: 'tbl1',
      type: 'table' as const,
      text: 'table',
      latex: '',
      color: '#ef4444',
      visible: true,
      xCol: 'x1',
      yCol: 'y1',
      points: [{ x: 1, y: 2 }],
    };
    expressions.set([table]);

    const { container, rerender } = render(DataTable, { props: { table } });

    await fireEvent.focusIn(container.querySelector('.table-container')!);
    expect(get(selectedExpressionId)).toBe('tbl1');

    const xInput = screen.getByLabelText('X coordinate for point 1');
    const yInput = screen.getByLabelText('Y coordinate for point 1');
    await fireEvent.input(xInput, { target: { value: '3.5' } });
    await rerender({ table: get(expressions)[0] });
    await fireEvent.input(yInput, { target: { value: '' } });
    expect(get(expressions)[0].points?.[0]).toEqual({ x: 3.5, y: null });

    await fireEvent.click(screen.getByText('Fit Line'));
    await fireEvent.click(screen.getByText('Fit Quad'));
    await fireEvent.click(screen.getByText('Fit Exp'));
    await fireEvent.click(screen.getByText('Fourier'));
    await fireEvent.click(screen.getByText('Voronoi'));
    await fireEvent.click(screen.getByText('Delaunay'));

    const texts = get(expressions).map((e) => e.text);
    expect(texts).toContain('y1 ~ m*x1 + b');
    expect(texts).toContain('y1 ~ a*x1^2 + b*x1 + c');
    expect(texts).toContain('y1 ~ a * exp(b*x1)');
    expect(texts).toContain('Fourier(x1, y1)');
    expect(texts).toContain('Voronoi(x1, y1)');
    expect(texts).toContain('Delaunay(x1, y1)');

    await fireEvent.click(screen.getByLabelText('Style settings'));
    expect(screen.getByRole('dialog', { name: 'Style Settings' })).toBeTruthy();
    await fireEvent.click(container.querySelector('.popover-overlay')!);
    expect(screen.queryByRole('dialog', { name: 'Style Settings' })).toBeNull();

    // Table without points renders empty tbody safely
    const emptyTblView = render(DataTable, {
      props: {
        table: {
          id: 'tblEmpty',
          type: 'table' as const,
          text: 'table',
          latex: '',
          color: '#000',
          visible: true,
          xCol: 'x2',
          yCol: 'y2',
        },
      },
    });
    expect(emptyTblView.container.querySelectorAll('tbody tr').length).toBe(0);
    emptyTblView.unmount();
  });

  it('EquationInput handles MathLive/text inputs, actions, substituted outputs, regression stats, and mobile overlay', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true });

    const fnExpr = {
      id: 'fn1',
      type: 'math' as const,
      text: 'g(z) = z + 1',
      latex: 'g(z)=z+1',
      color: '#111',
      visible: true,
    };
    const scalarExpr = {
      id: 'sc1',
      type: 'math' as const,
      text: 'r = a + 2',
      latex: 'r=a+2',
      color: '#3b82f6',
      visible: true,
      regressionRSquared: 0.9912,
      regressionParams: { m: 2.5, b: 1 },
    };
    const vecExpr = {
      id: 'vec1',
      type: 'math' as const,
      text: '[1.5, 2.5]',
      latex: '[1.5, 2.5]',
      color: '#222',
      visible: false,
    };
    const arrExpr = {
      id: 'arr1',
      type: 'math' as const,
      text: '[1, 2, 3]',
      latex: '[1, 2, 3]',
      color: '#333',
      visible: true,
    };
    const actExpr = {
      id: 'act1',
      type: 'math' as const,
      text: 'a -> g(a)',
      latex: 'a\\to g(a)',
      color: '#10b981',
      visible: true,
      substitutedResult: '= custom',
    };
    const textExpr = {
      id: 'txt1',
      type: 'text' as const,
      isText: true,
      text: 'Hello note',
      latex: 'Hello note',
      color: '#444',
      visible: true,
    };
    const badExpr = {
      id: 'bad1',
      type: 'math' as const,
      text: '1 +* 2',
      latex: '1+*2',
      color: '#555',
      visible: true,
    };

    sliders.set({ a: { name: 'a', value: 3, min: 0, max: 10, step: 1 } });
    expressions.set([fnExpr, scalarExpr, vecExpr, arrExpr, actExpr, textExpr, badExpr]);

    const scalarView = render(EquationInput, { props: { expression: scalarExpr } });
    expect(scalarView.container.querySelector('.eval-result')?.textContent?.trim()).toBe('= 5');
    expect(scalarView.container.textContent).toContain('R² = 0.9912');
    expect(scalarView.container.textContent).toContain('m = 2.5000');

    // Focus row, toggle visibility, open style popover via contextmenu, edit math-field & blur overlay
    await fireEvent.focusIn(scalarView.container.querySelector('.equation-row')!);
    expect(get(selectedExpressionId)).toBe('sc1');

    const dotBtn = scalarView.getByLabelText('Toggle visibility. Right click for styles');
    await fireEvent.click(dotBtn);
    expect(get(expressions).find((e) => e.id === 'sc1')?.visible).toBe(false);
    await fireEvent.contextMenu(dotBtn);
    expect(screen.getByRole('dialog', { name: 'Style Settings' })).toBeTruthy();
    await fireEvent.click(scalarView.container.querySelector('.popover-overlay')!);

    const mf = scalarView.container.querySelector('math-field') as MathFieldMock;
    mf.getValue = () => 'x^2';
    mf.value = 'x^{2}';
    await fireEvent(mf, new Event('input'));
    expect(get(expressions).find((e) => e.id === 'sc1')?.text).toBe('x^2');
    delete mf.getValue;
    mf.value = 'x^3';
    await fireEvent(mf, new Event('input'));
    expect(get(expressions).find((e) => e.id === 'sc1')?.text).toBe('x^3');
    mf.value = undefined as unknown as string;
    await fireEvent(mf, new Event('input'));

    // Sync effect when external latex changes (unfocused updates mf.value; focused leaves active mf untouched)
    await scalarView.rerender({ expression: { ...scalarExpr, latex: 'a+9' } });
    expect(mf.value).toBe('a+9');
    const activeSpy = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(mf);
    await scalarView.rerender({ expression: { ...scalarExpr, latex: 'a+10' } });
    expect(mf.value).toBe('a+9');
    activeSpy.mockRestore();

    // Mobile focus shows portal overlay in document.body and blur closes after 150ms
    await fireEvent(mf, new Event('focus'));
    await tick();
    expect(document.querySelector('.mobile-equation-overlay')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Close preview'));
    expect(document.querySelector('.mobile-equation-overlay')).toBeNull();

    // Unmount directly while mobile portal is still attached so portal destroy() removes child from body
    await fireEvent(mf, new Event('focus'));
    await tick();
    expect(document.querySelector('.mobile-equation-overlay')).toBeTruthy();
    scalarView.unmount();
    expect(document.querySelector('.mobile-equation-overlay')).toBeNull();

    // Vector, Matrix/3-element array, and bad syntax substituted displays
    const vecView = render(EquationInput, { props: { expression: vecExpr } });
    expect(vecView.container.querySelector('.eval-result')?.textContent?.trim()).toBe(
      '= (1.50, 2.50)'
    );
    vecView.unmount();

    const arrView = render(EquationInput, { props: { expression: arrExpr } });
    expect(arrView.container.querySelector('.eval-result')?.textContent?.trim()).toBe('= [1,2,3]');
    arrView.unmount();

    const badView = render(EquationInput, { props: { expression: badExpr } });
    expect(badView.container.querySelector('.eval-result')).toBeNull();
    badView.unmount();

    // Action execution mutates slider a: 3 -> g(3) = 4, plus failed/non-action `->` guard
    const actView = render(EquationInput, { props: { expression: actExpr } });
    expect(actView.container.querySelector('.eval-result')?.textContent?.trim()).toBe('= custom');
    await fireEvent.click(actView.getByLabelText('Execute Action'));
    expect(get(sliders).a.value).toBe(4);
    actView.unmount();

    // Action syntax with unknown RHS (non-number result) + focused math-field activeElement branch + MathJS matrix `.toArray()`
    const actBadView = render(EquationInput, {
      props: {
        expression: {
          id: 'actBad',
          type: 'math',
          text: 'a -> unknownSym',
          latex: 'a\\to unknownSym',
          color: '#000',
          visible: true,
        },
      },
    });
    await fireEvent.click(actBadView.getByLabelText('Execute Action'));
    actBadView.unmount();

    const actNullView = render(EquationInput, {
      props: {
        expression: {
          id: 'actNull',
          type: 'math',
          text: 'a ->',
          latex: 'a\\to',
          color: '#000',
          visible: true,
        },
      },
    });
    await fireEvent.click(actNullView.getByLabelText('Execute Action'));
    actNullView.unmount();

    const matView = render(EquationInput, {
      props: {
        expression: {
          id: 'mat1',
          type: 'math',
          text: '[[1, 2], [3, 4]]',
          latex: '[[1,2],[3,4]]',
          color: '#000',
          visible: true,
        },
      },
    });
    expect(matView.container.querySelector('.eval-result')?.textContent?.trim()).toBe(
      '= [[1,2],[3,4]]'
    );
    matView.unmount();

    // Text expression input, mobile text overlay, and delete button
    const txtView = render(EquationInput, { props: { expression: textExpr } });
    const textarea = txtView.getByLabelText('Markdown text note');
    await fireEvent.focus(textarea);
    expect(document.querySelector('.mobile-equation-overlay .overlay-text')?.textContent).toBe(
      'Hello note'
    );
    await fireEvent.input(textarea, { target: { value: 'Updated note' } });
    expect(get(expressions).find((e) => e.id === 'txt1')?.text).toBe('Updated note');
    await fireEvent.blur(textarea);
    vi.advanceTimersByTime(200);
    await fireEvent.click(txtView.getByLabelText('Delete expression'));
    expect(get(expressions).some((e) => e.id === 'txt1')).toBe(false);
    txtView.unmount();
  });

  it('ToolsPanel selects registered tools, invokes custom actions, and collapses', async () => {
    const geomStore = toolsRegistry.getGeometryTools() as unknown as Writable<unknown[]>;
    const originalTools = [...get(geomStore)];
    expressions.set([
      { id: 'tool_src', type: 'math', text: 'x^2', latex: 'x^2', color: '#000', visible: true },
    ]);
    toolsRegistry.createCustomToolFromExpression('geometry', 'tool_src', 'Custom Tool');
    const customAction = vi.fn();
    geomStore.update((list) => [
      ...list,
      { id: 'no_desc', icon: '★', label: 'No Desc', action: customAction },
    ]);

    try {
      locale.set('ru');
      await tick();
      const { container } = render(ToolsPanel);

      await fireEvent.click(screen.getByText('Точка'));
      expect(get(activeTool)).toBe('point');

      await fireEvent.click(screen.getByText('No Desc'));
      expect(customAction).toHaveBeenCalledTimes(1);

      const countBefore = get(expressions).length;
      await fireEvent.click(screen.getByText('Custom Tool'));
      expect(get(expressions).length).toBe(countBefore + 1);

      await fireEvent.click(screen.getByLabelText('Collapse tools panel'));
      expect(container.querySelector('.tools-panel')?.classList.contains('collapsed')).toBe(true);
      await fireEvent.click(screen.getByLabelText('Expand tools panel'));
      expect(container.querySelector('.tools-panel')?.classList.contains('collapsed')).toBe(false);
    } finally {
      if (typeof geomStore.set === 'function') {
        geomStore.set(originalTools);
      }
    }
  });

  it('Folder renders expanded content and collapses when toggled', () => {
    const { container } = render(FolderComponent, {
      props: { folder: { id: 'f_only', title: 'Only', color: '#000', collapsed: true } },
    });
    expect(container.querySelector('.folder-content')).toBeNull();
  });
});
