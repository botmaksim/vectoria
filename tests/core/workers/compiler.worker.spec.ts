import { describe, expect, it, vi } from 'vitest';

describe('Compiler Web Worker', () => {
  it('compiles explicit, polar, implicit, custom-function, macro, and action expressions into GLSL', async () => {
    const { compileWorkerRequest } = await import('../../../src/core/workers/compiler.worker');

    const resImp = compileWorkerRequest({
      id: '1',
      exprText: 'x^2 + y^2 = r2',
      customNames: ['r2'],
    });
    expect(resImp.success).toBe(true);
    expect(resImp.glsl).toContain('pow(x, 2.0)');
    expect(resImp.uniforms).toContain('r2');

    const resExplicit = compileWorkerRequest({
      id: '2',
      exprText: 'f(x) = g(x) + m',
      customFunctions: { g: { param: 'u', body: 'u^2' } },
      macros: { m: 'a + 1' },
      customNames: ['customVar'],
    });
    expect(resExplicit.success).toBe(true);
    expect(resExplicit.glsl).toContain('pow(x, 2.0)');
    expect(resExplicit.uniforms).toContain('a');

    const resPolar = compileWorkerRequest({
      id: '3',
      exprText: 'r = 2 * cos(a)',
    });
    expect(resPolar.success).toBe(true);

    const resAction = compileWorkerRequest({
      id: '4',
      exprText: 'a -> a + 1',
    });
    expect(resAction.success).toBe(true);

    const resPlain = compileWorkerRequest({
      id: '5',
      exprText: 'x^2 - y',
    });
    expect(resPlain.success).toBe(true);

    const resFail = compileWorkerRequest({
      id: '6',
      exprText: 'y = unsupportedFn(x)',
    });
    expect(resFail.success).toBe(false);
    expect(resFail.error).toContain('unsupportedFn');
  });

  it('registers self.onmessage and forwards compiled worker responses', async () => {
    vi.resetModules();
    const postSpy = vi.fn();
    const originalPostMessage = self.postMessage;
    const originalOnMessage = self.onmessage;
    self.postMessage = postSpy as unknown as typeof self.postMessage;

    try {
      await import('../../../src/core/workers/compiler.worker');
      expect(typeof self.onmessage).toBe('function');
      self.onmessage!({
        data: { id: 'msg-1', exprText: 'x + y = 0' },
      } as MessageEvent);
      expect(postSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'msg-1',
          success: true,
        })
      );

      // Non-Error exception branch coverage
      self.onmessage!({
        data: {
          id: 'msg-non-err',
          exprText: null as unknown as string,
        },
      } as MessageEvent);
      expect(postSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'msg-non-err',
          success: false,
        })
      );
    } finally {
      self.postMessage = originalPostMessage;
      self.onmessage = originalOnMessage;
    }
  });
});
