import { parse } from 'mathjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileCalculusAndRegression } from '../../../src/core/math/calculusCompiler';
import { compileExpression } from '../../../src/core/math/evaluator';
import { generateCode } from '../../../src/core/math/exportCompiler';
import { compileGLSL } from '../../../src/core/math/glslCompiler';
import { physicsEngine } from '../../../src/core/math/physicsEngine';
import { preprocessMathLive } from '../../../src/core/math/transformers';
import { Camera } from '../../../src/core/renderer/camera';
import { clearTraceHistory, plotExpressions } from '../../../src/core/renderer/plotter';
import {
  clearFourierCache,
  plotDelaunay,
  plotVoronoi,
} from '../../../src/core/renderer/plotterData';
import { findIntersections, plotMarchingSquares } from '../../../src/core/renderer/plotterImplicit';
import { plotLine, plotPoint, plotPolygon } from '../../../src/core/renderer/plotterPrimitives';
import { plotVectorField } from '../../../src/core/renderer/plotterVectorField';
import { WebGLRenderer } from '../../../src/core/renderer/webglRenderer';
import { compileWorkerRequest } from '../../../src/core/workers/compiler.worker';
import { WorkerPool } from '../../../src/core/workers/workerPool';
import { expressions, sliders } from '../../../src/state/store';
import { ToolRegistry } from '../../../src/state/toolRegistry';
import { createMockCanvasContext } from '../renderer/mockCanvas';

describe('Math, Worker, State, and Renderer Edge Cases', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('exportCompiler handles \\y, unary ops, tan, custom functions, and default AST nodes in TikZ/Python', () => {
    const exprs = [
      {
        id: '1',
        type: 'math' as const,
        text: 'y = -(sin(x) + tan(x) + customFn(x))',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '2',
        type: 'math' as const,
        text: 'x^2 + y^2 = 9',
        latex: '',
        color: '#ef4444',
        visible: true,
      },
      {
        id: '3',
        type: 'math' as const,
        text: '(x, 2*x)',
        latex: '',
        color: '#10b981',
        visible: true,
      },
      {
        id: '4',
        type: 'math' as const,
        text: 'a = 10',
        latex: '',
        color: '#3b82f6',
        visible: true,
      },
      { id: '5', type: 'math' as const, text: 'Circle()', latex: '', color: '#000', visible: true },
      {
        id: '6',
        type: 'math' as const,
        text: 'Segment()',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '7',
        type: 'math' as const,
        text: 'rawtext > 1',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '8',
        type: 'math' as const,
        text: 'sin(y) = x',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '9',
        type: 'math' as const,
        text: 'y = (x + 1)',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '10',
        type: 'math' as const,
        text: 'x + y = 1',
        latex: '',
        color: '#000',
        visible: true,
      },
      { id: '11', type: 'math' as const, text: 'r = y', latex: '', color: '#000', visible: true },
      {
        id: '12',
        type: 'math' as const,
        text: 'k = [1, 2]',
        latex: '',
        color: '#000',
        visible: true,
      },
      {
        id: '13',
        type: 'math' as const,
        text: 'x^2 + y^2',
        latex: '',
        color: '#000',
        visible: true,
      },
    ];
    const tikz = generateCode(exprs, { x: 0, y: 0, zoom: 50 }, 'tikz', {
      hideAxes: false,
      transparentBg: false,
    });
    expect(tikz).toContain('tan(');
    expect(tikz).toContain('customFn(');

    const py = generateCode(exprs, { x: 0, y: 0, zoom: 50 }, 'python', {
      hideAxes: true,
      transparentBg: true,
    });
    expect(py).toContain('customFn(');
  });

  it('glslCompiler compiles NaN symbol, powers, binary addition, and formats non-Error throws', () => {
    const resNaN = compileGLSL(parse('NaN'));
    expect(resNaN.glsl).toBe('(0.0/0.0)');
    expect(compileGLSL(parse('x^2 + y')).glsl).toContain('pow(x, 2.0)');
    expect(() =>
      compileGLSL({
        type: 'ConstantNode',
        value: {
          toString() {
            throw 'string-failure';
          },
        },
      } as never)
    ).toThrow('string-failure');
  });

  it('evaluator & calculusCompiler handle macro LHS, inequalities, _d suffix, and NaN/t guards', () => {
    const regT = compileCalculusAndRegression(
      'y1 ~ a*x1 + t',
      undefined,
      new Set<string>(),
      undefined,
      new Set(['x1', 'y1'])
    );
    expect(regT).toBeTruthy();

    const ineq = compileExpression('y < x^2');
    expect(ineq?.type).toBe('inequality');

    const derivSym = compileExpression('y_d + 1', {}, new Set(['y_d']));
    expect(derivSym?.vars).toContain('y_d');

    const badFn = compileExpression('k = unknownFn(2)');
    expect(() => badFn?.constantValue?.({})).toThrow('Undefined function unknownFn');

    const badConstant = compileExpression('1 / 0');
    expect(badConstant?.constantValue?.({})).toBe(Infinity);

    const eqMacro = compileExpression('m = y', {}, undefined, { m: 'x^2' });
    expect(eqMacro?.type).toBe('implicit');

    // Unparseable LHS exercises left-side substitution catch gracefully
    compileExpression('+ = y');

    expect(regT?.regressionSolve?.({ x1: [1, 2, 3], y1: [3, 5, 7], t: 1 })).toBeTruthy();
    const zeroParamReg = compileCalculusAndRegression('y_1 ~ x_1', undefined, new Set<string>());
    expect(zeroParamReg?.regressionSolve?.({ x_1: [1, 2], y_1: [1, 2] })).toBeNull();
    const zReg = compileCalculusAndRegression(
      'z1 ~ polynom(1)',
      undefined,
      new Set<string>(),
      undefined,
      new Set(['z1'])
    );
    const zFit = zReg?.regressionSolve?.({ z1: [5, 5], x: 2 });
    expect(zFit).toBeTruthy();
    expect(zFit!.params.c_0 + 2 * zFit!.params.c_1).toBeCloseTo(5, 1);

    // Non-funcDecl left macro, preset name before leftMatch1D, polar non-theta symbol, implicit inequality, and outer string throw
    expect(compileExpression('m < y', {}, undefined, { m: 'x^2' })?.type).toBe('inequality');
    expect(compileExpression('k = g(y) = x')?.name).toBe('k');
    expect(compileExpression('r = cos(theta) + a')?.vars).toContain('a');
    expect(compileExpression('x^2 + y^2 < 4')?.type).toBe('inequality');
    expect(
      compileExpression({
        trim() {
          return 'y = x';
        },
        match() {
          throw 'outer-evaluator-str';
        },
        replace() {
          throw 'outer-evaluator-str';
        },
      } as never)
    ).toBeNull();
    expect(() =>
      compileExpression('k = g(2)', {
        g: {
          param: {
            replace() {
              throw 'sub-fn-str';
            },
          } as never,
          body: '1',
        },
      })
    ).not.toThrow();

    // Calculus regression skipping 't' and known non-fitted scalar customName
    const regCustomFixed = compileCalculusAndRegression(
      'y_1 ~ a * x_1 + k_fixed + t',
      undefined,
      new Set(),
      undefined,
      new Set(['k_fixed', 'x_1', 'y_1'])
    );
    const fixedFit = regCustomFixed?.regressionSolve?.({
      x_1: [1, 2],
      y_1: [3, 5],
      k_fixed: 1,
      t: 0,
    });
    expect(fixedFit).toBeTruthy();

    expect(compileExpression(null as never)).toBeNull();
    const badExplicit = compileExpression('y = unknownFn(x)');
    expect(badExplicit?.fnExplicit?.(1, {})).toBeNaN();
  });

  it('renderer plots Point2D arrays in Voronoi/Delaunay, NaN RK4 vector steps, and null polygons', () => {
    const { ctx } = createMockCanvasContext();
    const cam = new Camera();

    plotVoronoi(
      ctx,
      cam,
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
      '#3b82f6',
      400,
      300
    );
    plotDelaunay(
      ctx,
      cam,
      [
        { x: 0, y: 0 },
        { x: 2, y: 1 },
        { x: 1, y: 3 },
      ],
      '#3b82f6',
      400,
      300
    );

    plotVectorField(ctx, cam, () => null, '#ef4444', 400, 300, {}, 0.016, [{ x: 0, y: 0 }]);

    plotPolygon(ctx, cam, [{ x: 0, y: 0 }], '#000', 400, 300);
    plotPoint(ctx, cam, { x: 1, y: 1 }, '#000', 400, 300);
    expect(ctx).toBeDefined();

    const origDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: 0, configurable: true });
    try {
      const noGlCanvas = document.createElement('canvas');
      vi.spyOn(noGlCanvas, 'getContext').mockReturnValue(null);
      const rNoGl = new WebGLRenderer();
      rNoGl.init(noGlCanvas);
      rNoGl.clear();

      let shaderIdx = 0;
      const deleteShader = vi.fn();
      const glMock = {
        VERTEX_SHADER: 35633,
        FRAGMENT_SHADER: 35632,
        COMPILE_STATUS: 35713,
        LINK_STATUS: 35714,
        BLEND: 3042,
        SRC_ALPHA: 770,
        ONE_MINUS_SRC_ALPHA: 771,
        TRIANGLES: 4,
        ARRAY_BUFFER: 34962,
        STATIC_DRAW: 35044,
        FLOAT: 5126,
        COLOR_BUFFER_BIT: 16384,
        getExtension: () => ({}),
        enable: vi.fn(),
        blendFunc: vi.fn(),
        createShader: () => (shaderIdx++ === 0 ? {} : null),
        shaderSource: () => {},
        compileShader: () => {},
        getShaderParameter: () => true,
        getShaderInfoLog: () => 'err',
        deleteShader,
        createBuffer: () => ({}),
        bindBuffer: () => {},
        bufferData: () => {},
        viewport: () => {},
      } as unknown as WebGLRenderingContext;
      const c2 = document.createElement('canvas');
      vi.spyOn(c2, 'getContext').mockReturnValue(glMock);
      const r2 = new WebGLRenderer();
      r2.init(c2);
      expect(() => r2.drawEquation('b', 'x', '=', [], {}, cam, 100, 100, '#000')).not.toThrow();
      expect(deleteShader).toHaveBeenCalled();

      // Vertex shader failure with non-null vs & fs exercises `if (fs) gl.deleteShader(fs)`
      let vertFailIdx = 0;
      const deleteShaderFs = vi.fn();
      const glVertFail = {
        ...glMock,
        createShader: () => ({}),
        getShaderParameter: () => vertFailIdx++ === 1,
        deleteShader: deleteShaderFs,
      } as unknown as WebGLRenderingContext;
      const c3 = document.createElement('canvas');
      vi.spyOn(c3, 'getContext').mockReturnValue(glVertFail);
      const r3 = new WebGLRenderer();
      r3.init(c3);
      expect(() => r3.drawEquation('f', 'x', '=', [], {}, cam, 100, 100, '#000')).not.toThrow();
      expect(deleteShaderFs).toHaveBeenCalledTimes(2);

      // Working WebGL program compilation under devicePixelRatio === 0 exercises `dpr = || 1`
      const glWorking = {
        ...glMock,
        createShader: () => ({}),
        createProgram: () => ({}),
        attachShader: vi.fn(),
        linkProgram: vi.fn(),
        getShaderParameter: () => true,
        getProgramParameter: () => true,
        useProgram: vi.fn(),
        getAttribLocation: () => 0,
        enableVertexAttribArray: vi.fn(),
        vertexAttribPointer: vi.fn(),
        getUniformLocation: () => ({}),
        uniform2f: vi.fn(),
        uniform1f: vi.fn(),
        uniform3f: vi.fn(),
        uniformMatrix2fv: vi.fn(),
        drawArrays: vi.fn(),
      } as unknown as WebGLRenderingContext;
      const c4 = document.createElement('canvas');
      vi.spyOn(c4, 'getContext').mockReturnValue(glWorking);
      const r4 = new WebGLRenderer();
      r4.init(c4);
      expect(() => r4.drawEquation('ok', 'x', '=', [], {}, cam, 100, 100, '#000')).not.toThrow();
    } finally {
      if (origDpr) Object.defineProperty(window, 'devicePixelRatio', origDpr);
    }
  });

  it('WorkerPool handles missing navigator and stale taskId messages safely', async () => {
    const workers: Array<{
      onmessage: ((e: MessageEvent) => void) | null;
      postMessage: (p: { id: string }) => void;
      terminate: () => void;
    }> = [];
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = null;
        onerror = null;
        postMessage = vi.fn();
        terminate = vi.fn();
        constructor() {
          workers.push(this);
        }
      }
    );

    const pool = new WorkerPool();
    const pending = pool.compileGLSLAsync('t1', 'x=y', false);
    expect(workers.length).toBeGreaterThanOrEqual(1);
    workers[0].onmessage?.({ data: { id: 'unknown-task-id', success: true } } as MessageEvent);
    const sentId = (workers[0].postMessage as ReturnType<typeof vi.fn>).mock.calls[0][0].id;
    workers[0].onmessage?.({
      data: { id: sentId, success: true, glsl: 'x - y', uniforms: [] },
    } as MessageEvent);
    const out = await pending;
    expect(out.success).toBe(true);
    pool.dispose();

    vi.stubGlobal('navigator', { hardwareConcurrency: 0 });
    const fallbackPool = new WorkerPool();
    fallbackPool.dispose();
  });

  it('stores handle table row auto-append and SSR missing document/localStorage guards', async () => {
    expressions.set([]);
    expressions.addTable();
    let tblId = '';
    expressions.subscribe((list) => {
      if (list[0]?.type === 'table') tblId = list[0].id;
    })();
    expressions.updateTablePoint(tblId, 0, 5, null);
    expressions.updateTablePoint(tblId, 1, null, 7);
    let updatedLen = 0;
    expressions.subscribe((list) => {
      updatedLen = list[0]?.points?.length ?? 0;
    })();
    expect(updatedLen).toBeGreaterThanOrEqual(3);

    // persistWorkspaceState with string throw inside setItem
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw 'quota-str';
      },
      removeItem: () => {},
      clear: () => {},
    });
    const { persistWorkspaceState } = await import('../../../src/state/store');
    expect(() => persistWorkspaceState()).not.toThrow();

    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('localStorage', undefined);
    vi.resetModules();
    await import('../../../src/state/i18n');
    const { theme } = await import('../../../src/state/theme');
    expect(() => theme.toggle()).not.toThrow();
    const { expressions: ssrExprs, persistWorkspaceState: ssrPersist } =
      await import('../../../src/state/store');
    expect(() => ssrExprs.addExpression('x')).not.toThrow();
    expect(() => ssrPersist()).not.toThrow();
  });

  it('covers remaining branches in plotter, implicit/primitives, transformers, physicsEngine, worker, and store', async () => {
    const cam = new Camera();
    const { ctx } = createMockCanvasContext();
    const themeColors = { major: '#111', minor: '#ccc', text: '#222', bg: '#fff' };

    // Plotter null callbacks & traced points / fourier / invalid parametric items / physicsLinks
    const eqs = [
      {
        id: 'trPt',
        color: '#111',
        type: 'point' as const,
        vars: [],
        isTraced: true,
        pointData: () => [
          { x: 1, y: 1 },
          { x: 'bad', y: 0 },
        ],
      },
      { id: 'nullSeg', color: '#111', type: 'segment' as const, vars: [], segmentData: () => null },
      { id: 'nullLn', color: '#111', type: 'line' as const, vars: [], lineData: () => null },
      { id: 'nullEll', color: '#111', type: 'ellipse' as const, vars: [], ellipseData: () => null },
      {
        id: 'nullPoly',
        color: '#111',
        type: 'polygon' as const,
        vars: [],
        polygonData: () => null,
      },
      { id: 'nullCirc', color: '#111', type: 'circle' as const, vars: [], circleData: () => null },
      { id: 'nullLbl', color: '#111', type: 'label' as const, vars: [], labelData: () => null },
      { id: 'nullCon', color: '#111', type: 'conic' as const, vars: [], conicData: () => null },
      {
        id: 'trFour',
        color: '#3b82f6',
        type: 'fourier' as const,
        vars: [],
        isTraced: true,
        dataFn: () => [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 2, y: 2 },
          { x: 0, y: 2 },
        ],
      },
      { id: 'nullVor', color: '#111', type: 'voronoi' as const, vars: [], dataFn: () => null },
      { id: 'nullDel', color: '#111', type: 'delaunay' as const, vars: [], dataFn: () => null },
      {
        id: 'nullPhys',
        color: '#111',
        type: 'physicsNode' as const,
        vars: [],
        physicsData: () => null,
      },
      {
        id: 'badLinkArr',
        color: '#111',
        type: 'physicsLink' as const,
        vars: [],
        physicsData: () => [],
      },
      {
        id: 'missingNodesLink',
        color: '#111',
        type: 'physicsLink' as const,
        vars: [],
        physicsData: () => ({ nodeA: 'MissingA', nodeB: 'MissingB', length: 3 }),
      },
      {
        id: 'paramMulti',
        color: '#ef4444',
        type: 'parametric' as const,
        vars: [],
        fnParametric: (t: number) => [
          { x: 'bad', y: 0 },
          { x: t, y: Math.sin(t) },
        ],
      },
      {
        id: 'trPtScalar',
        color: '#111',
        type: 'point' as const,
        vars: [],
        isTraced: true,
        pointData: () => ({ x: 2, y: 2 }),
      },
      {
        id: 'ptUntraced',
        color: '#111',
        type: 'point' as const,
        vars: [],
        isTraced: false,
        pointData: () => ({ x: -1, y: -1 }),
      },
      {
        id: 'fourUntraced',
        color: '#3b82f6',
        type: 'fourier' as const,
        vars: [],
        isTraced: false,
        dataFn: () => [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      },
      {
        id: 'conicDirect',
        color: '#10b981',
        type: 'conic' as const,
        vars: [],
        conicData: () => ({ a: 1, b: 0, c: 1, d: 0, e: 0, f: -4 }),
      },
      {
        id: 'paramSingleNaN',
        color: '#000',
        type: 'parametric' as const,
        vars: [],
        fnParametric: () => ({ x: NaN, y: 0 }),
      },
      {
        id: 'nodeOnly',
        color: '#111',
        type: 'physicsNode' as const,
        vars: [],
        physicsData: () => ({ id: 'OnlyA', x: 0, y: 0, pinned: false }),
      },
      {
        id: 'halfMissingLink',
        color: '#111',
        type: 'physicsLink' as const,
        vars: [],
        physicsData: () => ({ nodeA: 'OnlyA', nodeB: 'NoSuchB', length: 2 }),
      },
      {
        id: 'incompleteLinkObj',
        color: '#111',
        type: 'physicsNode' as const,
        vars: [],
        physicsData: () => ({ nodeA: 'OnlyA', nodeB: 'OnlyA' }),
      },
      {
        id: 'ptCoordArrWithInvalid',
        color: '#111',
        type: 'point' as const,
        vars: [],
        isTraced: false,
        pointData: () => ({ x: [1, 'bad' as never], y: [2, 3] }),
      },
      {
        id: 'ptBadObjArr',
        color: '#111',
        type: 'point' as const,
        vars: [],
        isTraced: false,
        pointData: () => [{ x: 'bad', y: 1 }],
      },
      {
        id: 'nullFourier',
        color: '#111',
        type: 'fourier' as const,
        vars: [],
        dataFn: () => null,
      },
      {
        id: 'vorBadItems',
        color: '#111',
        type: 'voronoi' as const,
        vars: [],
        dataFn: () => [{ foo: 1 }] as never,
      },
      {
        id: 'odeSpawnerBad',
        color: '#111',
        type: 'vectorField' as const,
        vars: [],
        vectorData: () => ({ dx: 1, dy: 0 }),
      },
    ];
    for (let i = 0; i < 65; i++) {
      plotExpressions(ctx, eqs as never, cam, 400, 300, {}, themeColors, 'cartesian', 0.05);
    }

    // PlotMarchingSquares NaN inequality region + saddle square + findIntersections off-screen edge label & NaN interpolated root
    plotMarchingSquares(ctx, cam, (x, y) => Math.sqrt(x) - y, '#3b82f6', 200, 200, {}, false);
    plotMarchingSquares(ctx, cam, () => NaN, '#3b82f6', 200, 200, {}, true, '>');
    plotMarchingSquares(ctx, cam, (x, y) => x * x - y * y - 0.001, '#ef4444', 200, 200, {}, false);
    findIntersections(
      ctx,
      cam,
      [
        {
          id: 'ex1',
          color: '#111',
          type: 'explicit',
          vars: [],
          fnExplicit: (x) => (x < -1 ? NaN : 50 * x),
        },
        { id: 'ex2', color: '#222', type: 'explicit', vars: [], fnExplicit: () => 50 },
        {
          id: 'exNanRoot1',
          color: '#333',
          type: 'explicit',
          vars: [],
          fnExplicit: (x) => (Math.abs(x - 0.5) < 0.01 ? NaN : x - 0.5),
        },
        {
          id: 'exNanRoot2',
          color: '#444',
          type: 'explicit',
          vars: [],
          fnExplicit: (x) => 0.5 - x,
        },
      ],
      200,
      200,
      {}
    );

    // Primitives diamond, unsupported marker, steep vertical line, degenerate zero-vector line, and unknown line object
    plotPoint(ctx, cam, { x: 1, y: 1 }, '#000', 400, 300, 'diamond');
    plotPoint(ctx, cam, { x: 1, y: 1 }, '#000', 400, 300, 'unknown' as never);
    plotLine(ctx, cam, { px: 0, py: 0, dx: 0, dy: 5 }, '#000', 400, 300, 2);
    plotLine(ctx, cam, { px: 0, py: 0, dx: 0, dy: 0 }, '#000', 400, 300, 2);
    plotLine(ctx, cam, {} as never, '#000', 400, 300, 2);

    // Collinear numeric tuple Voronoi (returns null Voronoi cell polygons gracefully)
    plotVoronoi(
      ctx,
      cam,
      [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
      ],
      '#3b82f6',
      400,
      300
    );

    // SymbolNode NaN in glslCompiler + polar theta evaluator + parsePiecewise missing colon + calculusCompiler
    expect(compileGLSL({ type: 'SymbolNode', isSymbolNode: true, name: 'NaN' } as never).glsl).toBe(
      '(0.0/0.0)'
    );
    expect(compileExpression('r = 2 * cos(theta)')?.type).toBe('parametric');
    expect(
      preprocessMathLive('\\left\\{\\begin{matrix}x^2&x<0\\\\x&else\\end{matrix}\\right.')
    ).toBeTruthy();
    expect(preprocessMathLive('{ x < 0 : 1, x < 1 : 2 }')).toContain(': (NaN)');
    expect(preprocessMathLive('{ x < 0 : x^2, x }')).toContain('? (x^2) : (x)');
    expect(preprocessMathLive('{ x < 0 : 1, invalidpart }')).toBeTruthy();
    expect(compileCalculusAndRegression('x1 ~ a * y1 + b', undefined, new Set())).toBeTruthy();
    expect(compileCalculusAndRegression('y1 ~ x1', undefined, new Set())).toBeTruthy();

    // PhysicsEngine constraint between unpinned PA and pinned PB (`!b.pinned` false arm)
    physicsEngine.reset();
    physicsEngine.registerNode('PA', 0, 0, false);
    physicsEngine.registerNode('PB', 3, 0, true);
    physicsEngine.registerConstraint('PA', 'PB', 2);
    physicsEngine.step(0.016);
    expect(physicsEngine.nodes.get('PB')?.x).toBe(3);

    // ToolRegistry custom label fallback from expression starting with '='
    const reg = new ToolRegistry();
    expressions.set([
      { id: 'eqSign', type: 'math', text: '= x^2 + 1', latex: '', color: '#000', visible: true },
    ]);
    reg.createCustomToolFromExpression('geometry', 'eqSign');
    expect(reg.exportCustomTools()).toContain('Use: = x^2');

    // Sliders tickAnimations default animSpeed/animDir and bounce below min
    sliders.set({
      b: { name: 'b', value: 0.1, min: 0, max: 5, step: 0.1, isPlaying: true, animDir: -1 },
      c: { name: 'c', value: 1, min: 0, max: 5, step: 0.1, isPlaying: true },
    });
    sliders.tickAnimations(1);
    let bVal = 0;
    sliders.subscribe((m) => {
      bVal = m.b?.value ?? 0;
    })();
    expect(bVal).toBeGreaterThanOrEqual(0);

    // compileWorkerRequest with macros and without customFunctions, plus worker self.onmessage without postMessage
    const wRes = compileWorkerRequest({ id: 'w1', exprText: 'y = x' });
    expect(wRes.success).toBe(true);
    const wMacro = compileWorkerRequest({ id: 'w1m', exprText: 'a + 1', macros: { a: '2' } });
    expect(wMacro.success).toBe(true);
    const prevPost = self.postMessage;
    (self as unknown as { postMessage?: unknown }).postMessage = undefined;
    vi.resetModules();
    await import('../../../src/core/workers/compiler.worker');
    (self as unknown as { postMessage: typeof prevPost }).postMessage = prevPost;
    const badWRes = compileWorkerRequest({
      id: 'w2',
      exprText: {
        replace() {
          throw 'worker-str-err';
        },
      } as never,
    });
    expect(badWRes.success).toBe(false);
    expect(badWRes.error).toBe('worker-str-err');

    clearTraceHistory();
    clearFourierCache();

    // Non-Error throw inside loadFromLocalStorage on fresh module initialization
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw 'storage-denied';
      },
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    });
    vi.resetModules();
    await import('../../../src/state/store');
  });
});
