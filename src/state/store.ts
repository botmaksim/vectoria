/**
 * @file store.ts
 * @brief Centralized Svelte state management for expressions, sliders, folders, camera, and auto-persistence.
 * @details Exposes reactive stores with debounced synchronization to browser `localStorage`.
 */

import { get, writable } from 'svelte/store';
import type { CameraState, Expression, Folder } from '../core/types';
import { Logger } from '../utils/logger';

/** @brief Default cycling color palette assigned to newly added expressions. */
const EXPRESSION_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

/** @brief Default cycling accent palette assigned to newly added folders. */
const FOLDER_COLORS = ['#64748b', '#78716c', '#ef4444', '#f59e0b', '#10b981', '#3b82f6'];

/**
 * @brief Safely reads and parses a JSON payload from browser `localStorage`.
 * @param key Storage key name.
 * @param fallback Default value returned when unavailable or malformed.
 * @returns Parsed stored value or fallback.
 */
function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch (err) {
    Logger.warn('Store', `Failed to parse stored state for key "${key}", using default.`, err);
    return fallback;
  }
}

/**
 * @brief Generates a unique identifier string using Web Crypto or a fallback random token.
 * @returns Unique identifier string.
 */
function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * @brief Represents a tunable scalar parameter and its optional animation configuration.
 */
export interface Slider {
  /** @brief Variable symbol name bound into evaluation scope. */
  name: string;
  /** @brief Current scalar value. */
  value: number;
  /** @brief Lower bound of the slider range. */
  min: number;
  /** @brief Upper bound of the slider range. */
  max: number;
  /** @brief Incremental step size for UI controls. */
  step: number;
  /** @brief True when automatic parameter sweeping is active. */
  isPlaying?: boolean;
  /** @brief Playback speed multiplier for parameter animation. */
  animSpeed?: number;
  /** @brief Current bounce sweep direction (+1 forward, -1 backward). */
  animDir?: 1 | -1;
}

/**
 * @brief Creates the reactive store managing expressions, text notes, and data tables.
 * @returns Svelte store with typed expression CRUD and styling helpers.
 */
function createExpressionsStore() {
  Logger.debug('Store', 'Initializing expressions store.');
  const defaultExpressions: Expression[] = [
    {
      id: '1',
      type: 'math',
      text: 'a * sin(b * x + t)',
      latex: 'a \\cdot \\sin(b \\cdot x + t)',
      color: '#3b82f6',
      visible: true,
    },
  ];
  const initial = readStorageJson<Expression[]>('vectoria_expressions', defaultExpressions);
  const { subscribe, set, update } = writable<Expression[]>(initial);
  let colorIndex = 1;

  const nextColor = (): string => {
    const color = EXPRESSION_COLORS[colorIndex % EXPRESSION_COLORS.length];
    colorIndex++;
    return color;
  };

  return {
    subscribe,
    set,
    /**
     * @brief Appends a new mathematical expression row.
     * @param text Optional initial expression text.
     * @param folderId Optional parent folder identifier.
     */
    addExpression: (text: string = '', folderId?: string): void => {
      Logger.info('Store', 'Adding new mathematical expression.');
      update((exprs) => [
        ...exprs,
        {
          id: generateId(),
          type: 'math',
          text,
          latex: text,
          color: nextColor(),
          visible: true,
          folderId,
        },
      ]);
    },
    /**
     * @brief Appends a new Markdown text note row.
     * @param text Optional initial note content.
     * @param folderId Optional parent folder identifier.
     */
    addTextExpression: (text: string = '', folderId?: string): void => {
      Logger.info('Store', 'Adding new text expression.');
      update((exprs) => [
        ...exprs,
        {
          id: generateId(),
          type: 'text',
          text,
          latex: '',
          color: nextColor(),
          visible: true,
          folderId,
        },
      ]);
    },
    /**
     * @brief Appends a new blank two-column (x, y) data table expression.
     * @param folderId Optional parent folder identifier.
     */
    addTable: (folderId?: string): void => {
      Logger.info('Store', 'Adding new data table expression.');
      update((exprs) => {
        const tableCount = exprs.filter((e) => e.type === 'table').length + 1;
        const newTable: Expression = {
          id: generateId(),
          type: 'table',
          text: '',
          latex: '',
          color: nextColor(),
          visible: true,
          folderId,
          xCol: `x${tableCount}`,
          yCol: `y${tableCount}`,
          points: [
            { x: null, y: null },
            { x: null, y: null },
          ],
        };
        return [...exprs, newTable];
      });
    },
    /**
     * @brief Appends a new data table pre-populated with imported coordinate pairs.
     * @param points Parsed coordinate pairs (e.g. from CSV import).
     */
    addTableWithData: (points: { x: number | null; y: number | null }[]): void => {
      Logger.info('Store', 'Adding new data table expression with imported data.');
      update((exprs) => {
        const tableCount = exprs.filter((e) => e.type === 'table').length + 1;
        const newTable: Expression = {
          id: generateId(),
          type: 'table',
          text: '',
          latex: '',
          color: nextColor(),
          visible: true,
          xCol: `x${tableCount}`,
          yCol: `y${tableCount}`,
          points: [...points, { x: null, y: null }],
        };
        return [...exprs, newTable];
      });
    },
    /**
     * @brief Updates the raw ASCII-math text and LaTeX markup of an expression.
     * @param id Expression identifier.
     * @param text Normalized ASCII-math text.
     * @param latex LaTeX string for MathLive display.
     */
    updateText: (id: string, text: string, latex: string): void => {
      update((exprs) => exprs.map((e) => (e.id === id ? { ...e, text, latex } : e)));
    },
    /**
     * @brief Updates a single coordinate cell in a data table and appends a trailing blank row if needed.
     * @param id Table expression identifier.
     * @param index Zero-based row index.
     * @param x Updated X value or null.
     * @param y Updated Y value or null.
     */
    updateTablePoint: (id: string, index: number, x: number | null, y: number | null): void => {
      update((exprs) =>
        exprs.map((e) => {
          if (e.id === id && e.type === 'table' && e.points) {
            const newPoints = [...e.points];
            newPoints[index] = { x, y };
            if (index === newPoints.length - 1 && (x !== null || y !== null)) {
              newPoints.push({ x: null, y: null });
            }
            return { ...e, points: newPoints };
          }
          return e;
        })
      );
    },
    /**
     * @brief Toggles canvas rendering visibility for an expression.
     * @param id Expression identifier.
     */
    toggleVisible: (id: string): void => {
      Logger.info('Store', `Toggling visibility for expression ID: ${id}`);
      update((exprs) => exprs.map((e) => (e.id === id ? { ...e, visible: !e.visible } : e)));
    },
    /**
     * @brief Removes an expression from the store by identifier.
     * @param id Expression identifier.
     */
    removeExpression: (id: string): void => {
      Logger.info('Store', `Removing expression ID: ${id}`);
      update((exprs) => exprs.filter((e) => e.id !== id));
    },
    /**
     * @brief Reorders expressions by moving an item between array indices.
     * @param fromIndex Current index.
     * @param toIndex Destination index.
     */
    moveExpression: (fromIndex: number, toIndex: number): void => {
      update((exprs) => {
        if (fromIndex < 0 || fromIndex >= exprs.length || toIndex < 0 || toIndex >= exprs.length) {
          return exprs;
        }
        const newExprs = [...exprs];
        const [moved] = newExprs.splice(fromIndex, 1);
        newExprs.splice(toIndex, 0, moved);
        Logger.info('Store', `Moved expression from ${fromIndex} to ${toIndex}.`);
        return newExprs;
      });
    },
    /**
     * @brief Merges partial styling attributes (color, lineWidth, lineStyle, pointStyle) into an expression.
     * @param id Expression identifier.
     * @param styleProps Partial expression styling fields.
     */
    updateStyle: (id: string, styleProps: Partial<Expression>): void => {
      Logger.debug('Store', `Updating styles for expression ID: ${id}`);
      update((exprs) => exprs.map((e) => (e.id === id ? { ...e, ...styleProps } : e)));
    },
    /**
     * @brief Updates fitted regression parameters and R^2 only when changed beyond 1e-4 to avoid reactive loops.
     * @param id Expression identifier.
     * @param params Fitted parameter map.
     * @param rSquared Coefficient of determination R^2.
     */
    updateRegressionParams: (
      id: string,
      params: Record<string, number>,
      rSquared: number
    ): void => {
      update((exprs) =>
        exprs.map((e) => {
          if (e.id !== id) return e;
          const prev = e.regressionParams || {};
          let changed = Object.keys(params).length !== Object.keys(prev).length;
          if (!changed) {
            for (const k in params) {
              if (Math.abs(params[k] - prev[k]) > 1e-4) {
                changed = true;
                break;
              }
            }
          }
          if (Math.abs((e.regressionRSquared || 0) - rSquared) > 1e-4) changed = true;
          return changed ? { ...e, regressionParams: params, regressionRSquared: rSquared } : e;
        })
      );
    },
    /**
     * @brief Updates the formatted live evaluation result shown beneath an expression row.
     * @param id Expression identifier.
     * @param substitutedResult Formatted evaluation summary string.
     */
    updateSubstitutedResult: (id: string, substitutedResult: string): void => {
      update((exprs) => {
        let changed = false;
        const newExprs = exprs.map((e) => {
          if (e.id === id && e.substitutedResult !== substitutedResult) {
            changed = true;
            return { ...e, substitutedResult };
          }
          return e;
        });
        return changed ? newExprs : exprs;
      });
    },
  };
}

/**
 * @brief Creates the reactive store managing tunable variable sliders and animations.
 * @returns Svelte store with slider synchronization, bounds editing, and animation ticking helpers.
 */
function createSlidersStore() {
  Logger.debug('Store', 'Initializing sliders store.');
  const defaultSliders: Record<string, Slider> = {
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
  };
  const initial = readStorageJson<Record<string, Slider>>('vectoria_sliders', defaultSliders);
  const { subscribe, update, set } = writable<Record<string, Slider>>(initial);

  return {
    subscribe,
    set,
    /**
     * @brief Synchronizes active sliders with the current set of free variable names.
     * @param names Variable names required by active expressions.
     */
    syncVars: (names: string[]): void => {
      update((current) => {
        let changed = false;
        const next: Record<string, Slider> = {};
        const nameSet = new Set(names);

        for (const key in current) {
          if (nameSet.has(key)) {
            next[key] = current[key];
          } else {
            Logger.info('Store', `Removing unused slider for variable: ${key}`);
            changed = true;
          }
        }
        for (const name of names) {
          if (!next[name]) {
            Logger.info('Store', `Dynamically creating slider for variable: ${name}`);
            next[name] = {
              name,
              value: 1,
              min: -10,
              max: 10,
              step: 0.1,
              isPlaying: false,
              animSpeed: 1,
              animDir: 1,
            };
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
    /**
     * @brief Sets the scalar value of an existing slider variable.
     * @param name Slider variable name.
     * @param value New numeric value.
     */
    updateValue: (name: string, value: number): void => {
      update((current) =>
        current[name] ? { ...current, [name]: { ...current[name], value } } : current
      );
    },
    /**
     * @brief Updates slider bounds, step size, and animation speed multiplier.
     * @param name Slider variable name.
     * @param min Lower slider bound.
     * @param max Upper slider bound.
     * @param step Step increment.
     * @param animSpeed Animation playback speed multiplier.
     */
    updateLimits: (
      name: string,
      min: number,
      max: number,
      step: number,
      animSpeed: number
    ): void => {
      update((current) =>
        current[name]
          ? { ...current, [name]: { ...current[name], min, max, step, animSpeed } }
          : current
      );
    },
    /**
     * @brief Toggles continuous bounce animation playback for a slider.
     * @param name Slider variable name.
     */
    togglePlay: (name: string): void => {
      update((current) =>
        current[name]
          ? { ...current, [name]: { ...current[name], isPlaying: !current[name].isPlaying } }
          : current
      );
    },
    /**
     * @brief Advances all playing sliders by `deltaTime` seconds with ping-pong boundary reflection.
     * @param deltaTime Frame elapsed time in seconds.
     */
    tickAnimations: (deltaTime: number): void => {
      update((current) => {
        let changed = false;
        const next = { ...current };
        for (const key in next) {
          const s = next[key];
          if (s.isPlaying) {
            const range = s.max - s.min;
            const delta = range * 0.2 * (s.animSpeed || 1) * deltaTime * (s.animDir || 1);
            let newVal = s.value + delta;
            let newDir = s.animDir || 1;
            if (newVal > s.max) {
              newVal = s.max - (newVal - s.max);
              newDir = -1;
            } else if (newVal < s.min) {
              newVal = s.min + (s.min - newVal);
              newDir = 1;
            }
            next[key] = { ...s, value: newVal, animDir: newDir };
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
  };
}

/**
 * @brief Creates the reactive store managing sidebar expression folders.
 * @returns Svelte store with folder creation, deletion, collapse, and rename operations.
 */
function createFoldersStore() {
  Logger.debug('Store', 'Initializing folders store.');
  const initial = readStorageJson<Folder[]>('vectoria_folders', []);
  const { subscribe, set, update } = writable<Folder[]>(initial);
  let colorIndex = 0;

  return {
    subscribe,
    set,
    /**
     * @brief Creates and appends a new expanded folder.
     * @param title Display title for the folder.
     */
    addFolder: (title: string = 'New Folder'): void => {
      Logger.info('Store', `Adding new folder: ${title}`);
      update((folders) => {
        const color = FOLDER_COLORS[colorIndex % FOLDER_COLORS.length];
        colorIndex++;
        return [...folders, { id: generateId(), title, collapsed: false, color }];
      });
    },
    /**
     * @brief Removes a folder by identifier while leaving member expressions intact.
     * @param id Folder identifier.
     */
    removeFolder: (id: string): void => {
      Logger.info('Store', `Removing folder ID: ${id}`);
      update((folders) => folders.filter((f) => f.id !== id));
    },
    /**
     * @brief Toggles the collapsed state of a folder.
     * @param id Folder identifier.
     */
    toggleCollapse: (id: string): void => {
      update((folders) =>
        folders.map((f) => (f.id === id ? { ...f, collapsed: !f.collapsed } : f))
      );
    },
    /**
     * @brief Updates the display title of a folder.
     * @param id Folder identifier.
     * @param title New title text.
     */
    updateTitle: (id: string, title: string): void => {
      update((folders) => folders.map((f) => (f.id === id ? { ...f, title } : f)));
    },
  };
}

/** @brief Global expressions list store. */
export const expressions = createExpressionsStore();

/** @brief Global parameter sliders store. */
export const sliders = createSlidersStore();

/** @brief Global expression folders store. */
export const folders = createFoldersStore();

/** @brief Identifier of the currently selected expression or table, or null when deselected. */
export const selectedExpressionId = writable<string | null>(null);

/** @brief Default camera state hydrated from localStorage or initialized at the origin. */
const initialCamera = readStorageJson<CameraState>('vectoria_camera', {
  x: 0,
  y: 0,
  zoom: 50,
});

/** @brief Global viewport camera state store. */
export const camera = writable<CameraState>(initialCamera);

/** @brief Flag enabling continuous Verlet physics and action step ticking. */
export const tickerActive = writable<boolean>(false);

/**
 * @brief Creates a debounced wrapper delaying execution until `delay` ms after the last call.
 * @param fn Callback to invoke.
 * @param delay Debounce interval in milliseconds.
 * @returns Debounced function wrapper.
 */
function debounce(fn: () => void, delay: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => fn(), delay);
  };
}

/**
 * @brief Immediately serializes expressions, sliders, camera, and folders to `localStorage`.
 */
export function persistWorkspaceState(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem('vectoria_expressions', JSON.stringify(get(expressions)));
    localStorage.setItem('vectoria_sliders', JSON.stringify(get(sliders)));
    localStorage.setItem('vectoria_camera', JSON.stringify(get(camera)));
    localStorage.setItem('vectoria_folders', JSON.stringify(get(folders)));
    Logger.debug('Store', 'Workspace auto-saved to localStorage.');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    Logger.error('Store', `Auto-save failed: ${msg}`);
  }
}

/** @brief Debounced persistence callback synchronized with workspace stores. */
const saveState = debounce(persistWorkspaceState, 500);

if (typeof window !== 'undefined') {
  expressions.subscribe(() => saveState());
  sliders.subscribe(() => saveState());
  camera.subscribe(() => saveState());
  folders.subscribe(() => saveState());
}
