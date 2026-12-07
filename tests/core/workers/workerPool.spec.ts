import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkerPool } from '../../../src/core/workers/workerPool';
import type { WorkerCompileResponse } from '../../../src/core/workers/compiler.worker';

class MockWorker {
  static instances: MockWorker[] = [];
  onmessage: ((e: MessageEvent<WorkerCompileResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  posted: unknown[] = [];
  terminated = false;

  constructor(_url: URL, _opts?: WorkerOptions) {
    MockWorker.instances.push(this);
  }

  postMessage(payload: unknown): void {
    this.posted.push(payload);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('WorkerPool', () => {
  const OriginalWorker = globalThis.Worker;

  afterEach(() => {
    MockWorker.instances = [];
    globalThis.Worker = OriginalWorker;
    vi.restoreAllMocks();
  });

  it('queues concurrent tasks, respects worker limits, and resolves/rejects deterministically', async () => {
    globalThis.Worker = MockWorker as unknown as typeof Worker;
    const pool = new WorkerPool(2);

    const p1 = pool.compileGLSLAsync('1', 'x=y', false);
    const p2 = pool.compileGLSLAsync('2', 'x+y=1', true, {}, ['x'], { k: '1' });
    const p3 = pool.compileGLSLAsync('3', 'x^2=y', false);

    // Bounded to maxWorkers=2; p3 stays queued until a worker completes
    expect(MockWorker.instances).toHaveLength(2);
    expect(MockWorker.instances[0].posted).toHaveLength(1);
    expect(MockWorker.instances[1].posted).toHaveLength(1);

    // Complete task 1 -> dequeues task 3 onto worker 0
    MockWorker.instances[0].onmessage!({
      data: { id: '1', success: true, glsl: 'x - y', uniforms: [], vars: [] },
    } as unknown as MessageEvent<WorkerCompileResponse>);
    await expect(p1).resolves.toMatchObject({ id: '1', success: true, glsl: 'x - y' });
    expect(MockWorker.instances[0].posted).toHaveLength(2);

    // Fail task 2 via worker error payload without custom error message
    MockWorker.instances[1].onmessage!({
      data: { id: '2', success: false },
    } as MessageEvent<WorkerCompileResponse>);
    await expect(p2).rejects.toThrow('Worker compilation failed');

    // Trigger worker crash via onerror with message
    MockWorker.instances[0].onerror!({ message: 'crash' } as ErrorEvent);
    await expect(p3).rejects.toThrow('crash');
  });

  it('handles onerror fallback message and rejects queued tasks on dispose', async () => {
    globalThis.Worker = MockWorker as unknown as typeof Worker;
    const pool = new WorkerPool(1);

    const p1 = pool.compileGLSLAsync('1', 'x=0', false);
    const p2 = pool.compileGLSLAsync('2', 'y=0', false);

    // Trigger onerror without message
    MockWorker.instances[0].onerror!({ message: '' } as ErrorEvent);
    await expect(p1).rejects.toThrow('Worker execution failed');

    // Now p2 is running; add p3 to stay queued before dispose
    const p3 = pool.compileGLSLAsync('3', 'z=0', false);
    pool.dispose();

    expect(MockWorker.instances[0].terminated).toBe(true);
    await expect(p3).rejects.toThrow('WorkerPool disposed');
    // p2 was popped and sent; prevent unhandled rejection check if asserted cleanly
    expect(p2).toBeInstanceOf(Promise);
  });
});
