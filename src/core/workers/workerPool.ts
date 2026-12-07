/**
 * @file workerPool.ts
 * @brief Bounded Web Worker pool for asynchronous GLSL expression compilation.
 * @details Allocates workers lazily up to hardware concurrency, tracks per-worker busy state, and resolves/rejects queued task Promises deterministically.
 */

import type { CustomFunctionMap } from '../types';
import { Logger } from '../../utils/logger';
import type { WorkerCompileRequest, WorkerCompileResponse } from './compiler.worker';

/**
 * @brief Internal worker slot tracking busy state for safe concurrent dispatch.
 */
interface WorkerSlot {
  /** @brief Dedicated Web Worker instance. */
  worker: Worker;
  /** @brief True while the worker is actively executing a queued task. */
  busy: boolean;
}

/**
 * @brief Queued compilation task awaiting an idle worker slot.
 */
interface QueuedTask {
  /** @brief Compilation payload dispatched via `postMessage`. */
  payload: WorkerCompileRequest;
  /** @brief Promise resolution handler invoked on successful worker reply. */
  resolve: (result: WorkerCompileResponse) => void;
  /** @brief Promise rejection handler invoked on worker error or failed compilation. */
  reject: (err: Error) => void;
}

/**
 * @brief Manages a pool of background Web Workers for GLSL shader compilation.
 */
export class WorkerPool {
  /** @brief Active pool of lazily allocated worker slots. */
  private slots: WorkerSlot[] = [];
  /** @brief FIFO queue of pending compilation tasks. */
  private taskQueue: QueuedTask[] = [];
  /** @brief Maximum number of concurrent worker threads allowed. */
  private maxWorkers: number;

  /**
   * @brief Creates a new WorkerPool capped at the specified concurrency limit.
   * @param size Maximum worker count (defaults to `navigator.hardwareConcurrency` or 4).
   */
  constructor(
    size: number = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4
  ) {
    this.maxWorkers = Math.max(1, size);
    Logger.info('WorkerPool', `Initialized compiler pool with max ${this.maxWorkers} workers.`);
  }

  /**
   * @brief Instantiates a new module Worker wrapped in an idle WorkerSlot.
   * @returns Newly created WorkerSlot.
   */
  private createSlot(): WorkerSlot {
    const worker = new Worker(new URL('./compiler.worker.ts', import.meta.url), {
      type: 'module',
    });
    return { worker, busy: false };
  }

  /**
   * @brief Queues an expression for asynchronous GLSL compilation in a background Web Worker.
   * @param id Expression identifier.
   * @param exprText Raw mathematical expression string.
   * @param isComplex Reserved complex compilation flag.
   * @param customFunctions Optional map of custom user-defined functions.
   * @param customNames Optional array of declared identifier names.
   * @param macros Optional map of named macro aliases.
   * @returns Promise resolving with WorkerCompileResponse or rejecting on worker/compilation error.
   */
  public compileGLSLAsync(
    id: string,
    exprText: string,
    isComplex: boolean,
    customFunctions?: CustomFunctionMap,
    customNames?: string[],
    macros?: Record<string, string>
  ): Promise<WorkerCompileResponse> {
    return new Promise((resolve, reject) => {
      this.taskQueue.push({
        payload: { id, exprText, isComplex, customFunctions, customNames, macros },
        resolve,
        reject,
      });
      this.processNext();
    });
  }

  /**
   * @brief Terminates all running workers and rejects any remaining queued tasks.
   */
  public dispose(): void {
    for (const slot of this.slots) {
      slot.worker.terminate();
    }
    this.slots = [];
    while (this.taskQueue.length > 0) {
      const pending = this.taskQueue.shift()!;
      pending.reject(new Error('WorkerPool disposed'));
    }
  }

  /**
   * @brief Dispatches the next queued task to an idle worker or spawns a new slot if capacity permits.
   */
  private processNext(): void {
    if (this.taskQueue.length === 0) return;

    let slot = this.slots.find((s) => !s.busy);
    if (!slot && this.slots.length < this.maxWorkers) {
      slot = this.createSlot();
      this.slots.push(slot);
    }
    if (!slot) return;

    const task = this.taskQueue.shift()!;

    slot.busy = true;
    slot.worker.onmessage = (e: MessageEvent<WorkerCompileResponse>) => {
      slot!.busy = false;
      if (e.data.success) {
        task.resolve(e.data);
      } else {
        task.reject(new Error(e.data.error || 'Worker compilation failed'));
      }
      this.processNext();
    };
    slot.worker.onerror = (e: ErrorEvent) => {
      Logger.error('WorkerPool', `Worker error: ${e.message}`);
      slot!.busy = false;
      task.reject(new Error(e.message || 'Worker execution failed'));
      this.processNext();
    };
    slot.worker.postMessage(task.payload);
  }
}

/** @brief Shared application-wide WorkerPool singleton. */
export const compilerPool = new WorkerPool();
