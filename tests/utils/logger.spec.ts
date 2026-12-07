import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger, LogLevel } from '../../src/utils/logger';

describe('Logger utility', () => {
  const originalLevel = Logger.getLevel();

  beforeEach(() => {
    Logger.setLevel(LogLevel.DEBUG);
  });

  afterEach(() => {
    Logger.setLevel(originalLevel);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('filters log messages below active minimum level', () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    Logger.setLevel(LogLevel.WARN);
    expect(Logger.getLevel()).toBe(LogLevel.WARN);

    Logger.debug('Ctx', 'hidden debug');
    Logger.info('Ctx', 'hidden info');
    Logger.warn('Ctx', 'visible warn', { detail: 1 });
    Logger.error('Ctx', 'visible error');

    expect(debugSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('routes DEBUG, INFO, WARN, and ERROR to corresponding console methods', () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    Logger.debug('Unit', 'msg d', { a: 1 });
    Logger.debug('Unit', 'msg d2');
    Logger.info('Unit', 'msg i', 42);
    Logger.info('Unit', 'msg i2');
    Logger.warn('Unit', 'msg w');
    Logger.error('Unit', 'msg e', new Error('boom'));

    expect(debugSpy).toHaveBeenCalledTimes(2);
    expect(infoSpy).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('resolves initial log level from VITE_LOG_LEVEL environment variable', async () => {
    for (const [envVal, expected] of [
      ['debug', LogLevel.DEBUG],
      ['WARN', LogLevel.WARN],
      ['error', LogLevel.ERROR],
      ['UNKNOWN', LogLevel.INFO],
    ] as const) {
      vi.resetModules();
      vi.stubEnv('VITE_LOG_LEVEL', envVal);
      const mod = await import('../../src/utils/logger');
      expect(mod.Logger.getLevel()).toBe(expected);
    }
  });
});
