import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import {
  camera,
  expressions,
  folders,
  persistWorkspaceState,
  selectedExpressionId,
  sliders,
  tickerActive,
} from '../../src/state/store';

describe('Application Stores', () => {
  beforeEach(() => {
    localStorage.clear();
    expressions.set([]);
    folders.set([]);
    sliders.set({
      a: {
        name: 'a',
        value: 2,
        min: -10,
        max: 10,
        step: 0.1,
        isPlaying: false,
        animSpeed: 1,
        animDir: 1,
      },
      b: {
        name: 'b',
        value: 1,
        min: -10,
        max: 10,
        step: 0.1,
        isPlaying: false,
        animSpeed: 1,
        animDir: 1,
      },
    });
    selectedExpressionId.set(null);
    tickerActive.set(false);
    camera.set({ x: 0, y: 0, zoom: 50 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('Expressions Store', () => {
    it('adds math, text, table, and imported-data tables', () => {
      expressions.addExpression('y = x^2', 'f1');
      expressions.addTextExpression('Header note', 'f1');
      expressions.addTable('f1');
      expressions.addTableWithData([{ x: 1, y: 2 }]);

      const list = get(expressions);
      expect(list).toHaveLength(4);
      expect(list[0]).toMatchObject({ type: 'math', text: 'y = x^2', folderId: 'f1' });
      expect(list[1]).toMatchObject({ type: 'text', text: 'Header note', folderId: 'f1' });
      expect(list[2]).toMatchObject({ type: 'table', xCol: 'x1', yCol: 'y1' });
      expect(list[3]).toMatchObject({
        type: 'table',
        xCol: 'x2',
        yCol: 'y2',
        points: [
          { x: 1, y: 2 },
          { x: null, y: null },
        ],
      });
    });

    it('updates text, table points, visibility, styles, regression params, and substituted results', () => {
      expressions.addTable();
      expressions.addExpression('a');
      const [tbl, expr] = get(expressions);

      expressions.updateText(expr.id, '2*a', '2a');
      expect(get(expressions)[1].text).toBe('2*a');

      // Middle row update keeps length; final non-empty row appends trailing blank row
      expressions.updateTablePoint(tbl.id, 0, 5, 10);
      expect(get(expressions)[0].points).toHaveLength(2);
      expressions.updateTablePoint(tbl.id, 1, 6, 12);
      expect(get(expressions)[0].points).toHaveLength(3);
      // Ignores non-table expression IDs
      expressions.updateTablePoint(expr.id, 0, 1, 1);

      expressions.toggleVisible(expr.id);
      expect(get(expressions)[1].visible).toBe(false);

      expressions.updateStyle(expr.id, {
        color: '#ef4444',
        lineWidth: 4,
        lineStyle: 'dashed',
        pointStyle: 'diamond',
      });
      expect(get(expressions)[1].color).toBe('#ef4444');

      // Regression params deduplicate within 1e-4 and update on meaningful deltas
      expressions.updateRegressionParams(expr.id, { m: 2.0 }, 0.99);
      const refAfterFirst = get(expressions);
      expressions.updateRegressionParams(expr.id, { m: 2.00001 }, 0.99001);
      expect(get(expressions)[1]).toBe(refAfterFirst[1]);

      expressions.updateRegressionParams(expr.id, { m: 3.0 }, 0.99);
      expect(get(expressions)[1].regressionParams?.m).toBe(3.0);

      expressions.updateRegressionParams(expr.id, { m: 3.0 }, 0.5);
      expect(get(expressions)[1].regressionRSquared).toBe(0.5);

      // Substituted result avoids redundant reference updates when unchanged
      expressions.updateSubstitutedResult(expr.id, '= 4');
      const refSub = get(expressions);
      expressions.updateSubstitutedResult(expr.id, '= 4');
      expect(get(expressions)).toBe(refSub);
      expressions.updateSubstitutedResult(expr.id, '= 6');
      expect(get(expressions)[1].substitutedResult).toBe('= 6');
    });

    it('moves and removes expressions while guarding invalid indices', () => {
      expressions.addExpression('one');
      expressions.addExpression('two');
      const [e1, e2] = get(expressions);

      const beforeInvalid = get(expressions);
      expressions.moveExpression(-1, 1);
      expressions.moveExpression(0, 5);
      expect(get(expressions)).toBe(beforeInvalid);

      expressions.moveExpression(0, 1);
      expect(get(expressions).map((e) => e.id)).toEqual([e2.id, e1.id]);

      expressions.removeExpression(e2.id);
      expect(get(expressions)).toHaveLength(1);
    });
  });

  describe('Sliders Store', () => {
    it('syncs variables, updates values/limits, toggles playback, and bounces animations', () => {
      const refUnchanged = get(sliders);
      sliders.syncVars(['a', 'b']);
      expect(get(sliders)).toBe(refUnchanged);

      sliders.syncVars(['a', 'k']);
      expect(get(sliders).b).toBeUndefined();
      expect(get(sliders).k.value).toBe(1);

      sliders.updateValue('a', 9.9);
      sliders.updateValue('missing', 1);
      sliders.updateLimits('a', 0, 10, 0.5, 2);
      sliders.updateLimits('missing', 0, 10, 0.5, 2);
      expect(get(sliders).a).toMatchObject({
        value: 9.9,
        min: 0,
        max: 10,
        step: 0.5,
        animSpeed: 2,
      });

      // Not playing -> no update reference change
      const beforeIdleTick = get(sliders);
      sliders.tickAnimations(1);
      expect(get(sliders)).toBe(beforeIdleTick);

      sliders.togglePlay('a');
      sliders.togglePlay('missing');
      expect(get(sliders).a.isPlaying).toBe(true);

      // Upper bound bounce flips direction to -1
      sliders.tickAnimations(1);
      expect(get(sliders).a.animDir).toBe(-1);
      expect(get(sliders).a.value).toBeLessThanOrEqual(10);

      // Lower bound bounce flips direction back to +1
      sliders.updateValue('a', 0.1);
      sliders.tickAnimations(1);
      expect(get(sliders).a.animDir).toBe(1);
      expect(get(sliders).a.value).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Folders & Persistence', () => {
    it('creates, collapses, renames, and deletes folders', () => {
      folders.addFolder('Geometry');
      folders.addFolder();
      const [f1] = get(folders);
      expect(f1.title).toBe('Geometry');
      expect(f1.collapsed).toBe(false);

      folders.toggleCollapse(f1.id);
      expect(get(folders)[0].collapsed).toBe(true);

      folders.updateTitle(f1.id, 'Renamed');
      expect(get(folders)[0].title).toBe('Renamed');

      folders.removeFolder(f1.id);
      expect(get(folders)).toHaveLength(1);
    });

    it('persists state manually and via debounced subscription while catching storage failures', async () => {
      vi.useFakeTimers();
      expressions.addExpression('x^2');
      await vi.advanceTimersByTimeAsync(600);
      expect(localStorage.getItem('vectoria_expressions')).toContain('x^2');

      persistWorkspaceState();
      expect(localStorage.getItem('vectoria_camera')).toContain('"zoom":50');

      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('Quota exceeded');
      });
      expect(() => persistWorkspaceState()).not.toThrow();
      setSpy.mockRestore();

      // Re-import module with malformed localStorage JSON and missing crypto.randomUUID
      localStorage.setItem('vectoria_expressions', '{corrupt json');
      const origCrypto = globalThis.crypto;
      Object.defineProperty(globalThis, 'crypto', {
        value: {},
        configurable: true,
      });
      try {
        vi.resetModules();
        const freshStore = await import('../../src/state/store');
        expect(get(freshStore.expressions).length).toBeGreaterThan(0);
        freshStore.expressions.addExpression('fallbackId');
        expect(get(freshStore.expressions).some((e) => e.id.startsWith('id_'))).toBe(true);
      } finally {
        Object.defineProperty(globalThis, 'crypto', {
          value: origCrypto,
          configurable: true,
        });
        vi.resetModules();
      }
    });
  });
});
