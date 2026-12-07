import { describe, it, expect, beforeEach, vi } from 'vitest';
import { get } from 'svelte/store';
import { theme } from '../../src/state/theme';

describe('Theme Store', () => {
  beforeEach(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.removeAttribute('data-theme');
      document.head.querySelectorAll('meta[name="color-scheme"]').forEach((el) => el.remove());
    }
    vi.restoreAllMocks();
  });

  it('should initialize theme state', () => {
    const currentTheme = get(theme);
    expect(['light', 'dark']).toContain(currentTheme);
  });

  it('should apply theme to document root on init()', () => {
    theme.init();
    const appliedTheme = document.documentElement.getAttribute('data-theme');
    expect(appliedTheme).toBe(get(theme));
  });

  it('should toggle theme and update DOM attributes accordingly', () => {
    const initial = get(theme);
    const expectedNext = initial === 'light' ? 'dark' : 'light';

    theme.toggle();
    expect(get(theme)).toBe(expectedNext);
    expect(document.documentElement.getAttribute('data-theme')).toBe(expectedNext);

    theme.toggle();
    expect(get(theme)).toBe(initial);
    expect(document.documentElement.getAttribute('data-theme')).toBe(initial);
  });

  it('synchronizes <meta name="color-scheme"> and detects dark media query preference', async () => {
    const meta = document.createElement('meta');
    meta.name = 'color-scheme';
    meta.content = 'light dark';
    document.head.appendChild(meta);

    theme.init();
    expect(meta.getAttribute('content')).toBe(get(theme));

    vi.resetModules();
    const matchSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('dark'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const darkThemeMod = await import('../../src/state/theme');
    expect(get(darkThemeMod.theme)).toBe('dark');
    matchSpy.mockRestore();
  });
});
