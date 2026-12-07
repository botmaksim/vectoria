import { describe, expect, it, vi } from 'vitest';
import { Camera } from '../../../src/core/renderer/camera';
import { buildFragmentShaderSource, WebGLRenderer } from '../../../src/core/renderer/webglRenderer';

interface MockGlOptions {
  noDerivatives?: boolean;
  failShaderCompile?: boolean;
  failCreateShader?: boolean;
  failCreateProgram?: boolean;
  failLinkProgram?: boolean;
  missingUniforms?: string[];
}

function createMockWebGLContext(opts: MockGlOptions = {}): WebGLRenderingContext {
  let shaderSeq = 0;
  let programSeq = 0;

  return {
    VERTEX_SHADER: 35633,
    FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713,
    LINK_STATUS: 35714,
    BLEND: 3042,
    SRC_ALPHA: 770,
    ONE_MINUS_SRC_ALPHA: 771,
    ARRAY_BUFFER: 34962,
    STATIC_DRAW: 35044,
    TRIANGLES: 4,
    FLOAT: 5126,
    getExtension: vi.fn(() => (opts.noDerivatives ? null : {})),
    enable: vi.fn(),
    blendFunc: vi.fn(),
    createBuffer: vi.fn(() => ({ id: 'vbo' }) as unknown as WebGLBuffer),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    createShader: vi.fn(() =>
      opts.failCreateShader ? null : ({ id: ++shaderSeq } as unknown as WebGLShader)
    ),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => !opts.failShaderCompile),
    getShaderInfoLog: vi.fn(() => 'mock shader error'),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() =>
      opts.failCreateProgram ? null : ({ id: ++programSeq } as unknown as WebGLProgram)
    ),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => !opts.failLinkProgram),
    getProgramInfoLog: vi.fn(() => 'mock link error'),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    viewport: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    getUniformLocation: vi.fn((_prog, name: string) =>
      opts.missingUniforms?.includes(name) ? null : ({ name } as unknown as WebGLUniformLocation)
    ),
    uniform2f: vi.fn(),
    uniform1f: vi.fn(),
    uniform3f: vi.fn(),
    uniformMatrix2fv: vi.fn(),
    drawArrays: vi.fn(),
  } as unknown as WebGLRenderingContext;
}

describe('WebGLRenderer', () => {
  it('builds fragment shaders for equations and inequalities including custom uniforms', () => {
    const eqShader = buildFragmentShaderSource('x * x + y * y - r', '=', ['r']);
    expect(eqShader).toContain('uniform float r;');
    expect(eqShader).toContain('return x * x + y * y - r;');
    expect(eqShader).toContain('if (alpha <= 0.01) discard;');

    const ltShader = buildFragmentShaderSource('return y - x;', '<', []);
    expect(ltShader).toContain('val < 0.0 ? 1.0 : 0.0');

    const gtShader = buildFragmentShaderSource('y - x', '>=', ['a']);
    expect(gtShader).toContain('val > 0.0 ? 1.0 : 0.0');
  });

  it('converts 3-char, 6-char, unprefixed, and invalid hex strings to normalized RGB tuples', () => {
    const renderer = new WebGLRenderer();
    expect(renderer.hexToRGB('#f0a')).toEqual([1, 0, 170 / 255]);
    expect(renderer.hexToRGB('#336699')).toEqual([0x33 / 255, 0x66 / 255, 0x99 / 255]);
    expect(renderer.hexToRGB('00ff00')).toEqual([0, 1, 0]);
    expect(renderer.hexToRGB('#zzz')).toEqual([0, 0, 0]);
    expect(renderer.hexToRGB('#12zzzz')).toEqual([0, 0, 0]);
    expect(renderer.hexToRGB('#12')).toEqual([0, 0, 0]);
  });

  it('handles missing WebGL context and shader/program compilation errors safely', () => {
    const renderer = new WebGLRenderer();
    const cam = new Camera();

    // Before init()
    expect(renderer.compileShader(0, '')).toBeNull();
    expect(renderer.getOrCreateProgram('1', 'x', '=', [])).toBeNull();
    renderer.drawEquation('1', 'x', '=', [], {}, cam, 100, 100, '#fff');

    // Canvas returning null WebGL context
    const emptyCanvas = { getContext: vi.fn(() => null) } as unknown as HTMLCanvasElement;
    renderer.init(emptyCanvas);
    expect(renderer.gl).toBeNull();

    // Failing createShader
    const glNoShader = createMockWebGLContext({ failCreateShader: true, noDerivatives: true });
    renderer.init({ getContext: vi.fn(() => glNoShader) } as unknown as HTMLCanvasElement);
    expect(renderer.getOrCreateProgram('failCreate', 'x', '=', [])).toBeNull();

    // Failing shader compile
    const glBadCompile = createMockWebGLContext({ failShaderCompile: true });
    renderer.init({ getContext: vi.fn(() => glBadCompile) } as unknown as HTMLCanvasElement);
    expect(renderer.getOrCreateProgram('badCompile', 'x', '=', [])).toBeNull();
    expect(glBadCompile.deleteShader).toHaveBeenCalled();

    // Failing createProgram & failing linkProgram
    const glNoProg = createMockWebGLContext({ failCreateProgram: true });
    renderer.init({ getContext: vi.fn(() => glNoProg) } as unknown as HTMLCanvasElement);
    expect(renderer.getOrCreateProgram('noProg', 'x', '=', [])).toBeNull();

    const glBadLink = createMockWebGLContext({ failLinkProgram: true });
    renderer.init({ getContext: vi.fn(() => glBadLink) } as unknown as HTMLCanvasElement);
    expect(renderer.getOrCreateProgram('badLink', 'x', '=', [])).toBeNull();
    expect(glBadLink.deleteProgram).toHaveBeenCalled();
  });

  it('compiles, caches programs, binds uniforms, and executes drawArrays', () => {
    const gl = createMockWebGLContext();
    const renderer = new WebGLRenderer();
    renderer.init({ getContext: vi.fn(() => gl) } as unknown as HTMLCanvasElement);

    const cam = new Camera();
    renderer.drawEquation(
      'eq1',
      'x - a',
      '=',
      ['a', 'missingVar'],
      { a: 5 },
      cam,
      800,
      600,
      '#3b82f6'
    );
    // Second draw hits programCache without recompiling
    renderer.drawEquation(
      'eq1',
      'x - a',
      '=',
      ['a', 'missingVar'],
      { a: 7 },
      cam,
      800,
      600,
      '#ef4444'
    );

    expect(gl.createProgram).toHaveBeenCalledTimes(1);
    expect(gl.uniform1f).toHaveBeenCalledWith(expect.anything(), 5);
    expect(gl.uniform1f).toHaveBeenCalledWith(expect.anything(), 0);
    expect(gl.uniformMatrix2fv).toHaveBeenCalled();
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);

    // Optional uniforms missing from shader do not throw
    const glNoOpt = createMockWebGLContext({ missingUniforms: ['u_invTransform', 'u_color'] });
    const renderer2 = new WebGLRenderer();
    renderer2.init({ getContext: vi.fn(() => glNoOpt) } as unknown as HTMLCanvasElement);
    renderer2.drawEquation('eq2', 'x', '=', [], {}, cam, 400, 300, '#000');
    expect(glNoOpt.drawArrays).toHaveBeenCalledTimes(1);
  });
});
