/**
 * @file webglRenderer.ts
 * @brief GPU-accelerated WebGL rendering engine for implicit equations and inequalities.
 * @details Compiles dynamically generated GLSL fragment shaders over a fullscreen quad using screen-space partial derivatives (`OES_standard_derivatives`) for anti-aliased curve rendering.
 */

import type { EvaluationScope } from '../types';
import { Logger } from '../../utils/logger';
import type { Camera } from './camera';

/**
 * @brief Fullscreen quad vertex shader source passing 2D NDC coordinates directly to `gl_Position`.
 */
const VS_SOURCE = `
attribute vec2 position;
void main() {
    gl_Position = vec4(position, 0.0, 1.0);
}
`;

/**
 * @brief Cached compiled WebGL program and uniform list.
 */
export interface CachedShaderProgram {
  /** @brief Linked WebGLProgram handle. */
  program: WebGLProgram;
  /** @brief Custom scalar uniform variable names bound per frame. */
  uniforms: string[];
}

/**
 * @brief Generates the GLSL fragment shader source for an implicit equation or inequality.
 * @param glslExpr Compiled GLSL expression evaluating f(x, y).
 * @param op Relational operator ('=', '<', '<=', '>', '>=').
 * @param uniformsList Required external scalar uniform names.
 * @returns Complete GLSL fragment shader source code.
 */
export function buildFragmentShaderSource(
  glslExpr: string,
  op: string,
  uniformsList: string[]
): string {
  const uniformsStr = uniformsList.map((u) => `uniform float ${u};`).join('\n');
  const check = op.includes('<') ? 'val < 0.0' : 'val > 0.0';
  const evaluationStr =
    op === '='
      ? `
        float gradX = dFdx(val);
        float gradY = dFdy(val);
        float grad = sqrt(gradX * gradX + gradY * gradY);

        float dist = abs(val) / (grad + 0.000001);
        float alpha = 1.0 - smoothstep(1.0, 2.0, dist);

        if (alpha <= 0.01) discard;
        gl_FragColor = vec4(u_color, alpha);
        `
      : `
        float isInside = ${check} ? 1.0 : 0.0;

        float gradX = dFdx(val);
        float gradY = dFdy(val);
        float grad = sqrt(gradX * gradX + gradY * gradY);
        float dist = abs(val) / (grad + 0.000001);

        float borderAlpha = 1.0 - smoothstep(0.0, 1.5, dist);
        if (isInside == 0.0 && borderAlpha <= 0.0) discard;

        float finalAlpha = max(isInside * 0.3, borderAlpha);
        gl_FragColor = vec4(u_color, finalAlpha);
        `;

  const complexLibrary = `
        float sinh(float x) { return (exp(x) - exp(-x)) / 2.0; }
        float cosh(float x) { return (exp(x) + exp(-x)) / 2.0; }
        float tanh(float x) { float e2x = exp(2.0 * x); return (e2x - 1.0) / (e2x + 1.0); }

        vec2 c_add(vec2 a, vec2 b) { return a + b; }
        vec2 c_sub(vec2 a, vec2 b) { return a - b; }
        vec2 c_mul(vec2 a, vec2 b) { return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
        vec2 c_div(vec2 a, vec2 b) { float d = dot(b,b); return vec2(dot(a,b), a.y*b.x - a.x*b.y)/d; }
        vec2 c_pow(vec2 z, vec2 a) {
            float r = length(z); float th = atan(z.y, z.x);
            float p_r = pow(r, a.x) * exp(-a.y * th);
            float p_th = a.x * th + a.y * log(r);
            return p_r * vec2(cos(p_th), sin(p_th));
        }
        vec2 c_exp(vec2 z) { return exp(z.x) * vec2(cos(z.y), sin(z.y)); }
        vec2 c_log(vec2 z) { return vec2(log(length(z)), atan(z.y, z.x)); }
        vec2 c_sin(vec2 z) { return vec2(sin(z.x)*cosh(z.y), cos(z.x)*sinh(z.y)); }
        vec2 c_cos(vec2 z) { return vec2(cos(z.x)*cosh(z.y), -sin(z.x)*sinh(z.y)); }
        vec2 c_sqrt(vec2 z) { float r = sqrt(length(z)); float th = atan(z.y, z.x)/2.0; return r*vec2(cos(th), sin(th)); }

        vec3 hsl2rgb(vec3 c) {
            vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0, 0.0, 1.0);
            return c.z + c.y * (rgb-0.5)*(1.0-abs(2.0*c.z-1.0));
        }
    `;

  return `
    #extension GL_OES_standard_derivatives : enable
    precision highp float;

    uniform vec2 u_resolution;
    uniform vec2 u_camPos;
    uniform float u_zoom;
    uniform vec3 u_color;
    uniform mat2 u_invTransform;

    ${uniformsStr}

    ${complexLibrary}

    float f(float x, float y) {
        ${glslExpr.includes('return') ? glslExpr : `return ${glslExpr};`}
    }

    void main() {
        vec2 mathPos = vec2(
            u_camPos.x + (gl_FragCoord.x - u_resolution.x * 0.5) / u_zoom,
            u_camPos.y + (gl_FragCoord.y - u_resolution.y * 0.5) / u_zoom
        );
        mathPos = u_invTransform * mathPos;

        float x = mathPos.x;
        float y = mathPos.y;
        float val = f(x, y);
        ${evaluationStr}
    }
    `;
}

/**
 * @brief Orchestrates WebGL context initialization, shader program caching, and fullscreen quad draw calls.
 */
export class WebGLRenderer {
  /** @brief Active WebGL rendering context, or null when uninitialized or unsupported. */
  gl: WebGLRenderingContext | null = null;
  /** @brief Vertex buffer object storing the fullscreen triangle pair geometry. */
  quadBuffer: WebGLBuffer | null = null;
  /** @brief Cache of linked shader programs keyed by equation ID, GLSL expression, and operator. */
  programCache: Map<string, CachedShaderProgram> = new Map();

  /**
   * @brief Acquires a WebGL context on the canvas, enables blending/derivatives, and uploads the quad VBO.
   * @param canvas Target HTMLCanvasElement.
   */
  init(canvas: HTMLCanvasElement): void {
    Logger.info('WebGLRenderer', 'Initializing WebGL context.');
    this.gl = canvas.getContext('webgl', {
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });

    if (!this.gl) {
      Logger.error('WebGLRenderer', 'Failed to acquire WebGL context.');
      return;
    }

    const gl = this.gl;
    const ext = gl.getExtension('OES_standard_derivatives');
    if (!ext) {
      Logger.warn(
        'WebGLRenderer',
        'OES_standard_derivatives extension is not supported on this device.'
      );
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
    this.quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    Logger.debug('WebGLRenderer', 'Quad buffer successfully initialized.');
  }

  /**
   * @brief Compiles a GLSL vertex or fragment shader object.
   * @param type Shader stage constant (`gl.VERTEX_SHADER` or `gl.FRAGMENT_SHADER`).
   * @param source GLSL source code string.
   * @returns Compiled WebGLShader handle, or null if compilation failed or context is missing.
   */
  compileShader(type: number, source: string): WebGLShader | null {
    if (!this.gl) return null;
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) return null;

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      Logger.error('WebGLRenderer', `Shader compilation error: ${gl.getShaderInfoLog(shader)}`);
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  /**
   * @brief Retrieves a cached linked program or compiles and caches a new WebGLProgram.
   * @param id Unique equation identifier.
   * @param glslExpr Compiled GLSL scalar expression.
   * @param op Relational operator ('=', '<', '<=', '>', '>=').
   * @param uniformsList Required uniform variable names.
   * @returns CachedShaderProgram metadata, or null when WebGL is uninitialized or linking fails.
   */
  getOrCreateProgram(
    id: string,
    glslExpr: string,
    op: string,
    uniformsList: string[]
  ): CachedShaderProgram | null {
    if (!this.gl) return null;
    const gl = this.gl;

    const cacheKey = `${id}_${glslExpr}_${op}`;
    const existing = this.programCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    Logger.info('WebGLRenderer', `Compiling new shader program for key: ${cacheKey}`);
    const vs = this.compileShader(gl.VERTEX_SHADER, VS_SOURCE);
    const fs = this.compileShader(
      gl.FRAGMENT_SHADER,
      buildFragmentShaderSource(glslExpr, op, uniformsList)
    );

    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      Logger.error('WebGLRenderer', `Program linking error: ${gl.getProgramInfoLog(program)}`);
      gl.deleteProgram(program);
      return null;
    }

    const result: CachedShaderProgram = { program, uniforms: uniformsList };
    this.programCache.set(cacheKey, result);
    return result;
  }

  /**
   * @brief Clears the WebGL color buffer to transparent black.
   */
  clear(): void {
    if (!this.gl) return;
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  /**
   * @brief Converts a hexadecimal color string (`#RGB` or `#RRGGBB`) to normalized [r, g, b] floats in [0, 1].
   * @param hex Hexadecimal CSS color string.
   * @returns Normalized RGB tuple [r, g, b], defaulting to [0, 0, 0] for malformed inputs.
   */
  hexToRGB(hex: string): [number, number, number] {
    const clean = hex.startsWith('#') ? hex.slice(1) : hex;
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16) / 255;
      const g = parseInt(clean[1] + clean[1], 16) / 255;
      const b = parseInt(clean[2] + clean[2], 16) / 255;
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? [0, 0, 0] : [r, g, b];
    }
    if (clean.length >= 6) {
      const r = parseInt(clean.slice(0, 2), 16) / 255;
      const g = parseInt(clean.slice(2, 4), 16) / 255;
      const b = parseInt(clean.slice(4, 6), 16) / 255;
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? [0, 0, 0] : [r, g, b];
    }
    return [0, 0, 0];
  }

  /**
   * @brief Renders an implicit equation or inequality over the viewport using WebGL shaders.
   * @param id Unique equation identifier.
   * @param glslExpr Compiled GLSL expression string.
   * @param op Relational operator.
   * @param customUniforms List of dynamic scalar uniform names.
   * @param scope Evaluation scope providing current uniform values.
   * @param camera Active Camera viewport state and inverse transform.
   * @param width Physical backing canvas width in device pixels.
   * @param height Physical backing canvas height in device pixels.
   * @param colorHex Stroke/fill hex color string.
   */
  drawEquation(
    id: string,
    glslExpr: string,
    op: string,
    customUniforms: string[],
    scope: EvaluationScope,
    camera: Camera,
    width: number,
    height: number,
    colorHex: string
  ): void {
    const programData = this.getOrCreateProgram(id, glslExpr, op, customUniforms);
    if (!programData || !this.gl || !this.quadBuffer) return;
    const gl = this.gl;
    const { program, uniforms } = programData;

    gl.useProgram(program);
    gl.viewport(0, 0, width, height);

    const posLoc = gl.getAttribLocation(program, 'position');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(gl.getUniformLocation(program, 'u_resolution'), width, height);
    gl.uniform2f(gl.getUniformLocation(program, 'u_camPos'), camera.state.x, camera.state.y);

    const dpr = window.devicePixelRatio || 1;
    gl.uniform1f(gl.getUniformLocation(program, 'u_zoom'), camera.state.zoom * dpr);

    const locInvTransform = gl.getUniformLocation(program, 'u_invTransform');
    if (locInvTransform) {
      gl.uniformMatrix2fv(locInvTransform, false, [
        camera.invTransform[0][0],
        camera.invTransform[1][0],
        camera.invTransform[0][1],
        camera.invTransform[1][1],
      ]);
    }

    const locColor = gl.getUniformLocation(program, 'u_color');
    if (locColor) {
      const rgb = this.hexToRGB(colorHex);
      gl.uniform3f(locColor, rgb[0], rgb[1], rgb[2]);
    }

    for (const u of uniforms) {
      const loc = gl.getUniformLocation(program, u);
      const raw = scope[u];
      const val = typeof raw === 'number' ? raw : 0.0;
      gl.uniform1f(loc, val);
    }

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
