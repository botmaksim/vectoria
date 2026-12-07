import { fireEvent, render } from '@testing-library/svelte';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('mathlive', () => ({}));
import App from '../../src/App.svelte';
import { mountApp } from '../../src/main';
import { showGallery } from '../../src/state/gallery';
import { expressions } from '../../src/state/store';

describe('App shell & main entrypoint', () => {
  beforeEach(() => {
    localStorage.clear();
    expressions.set([]);
    showGallery.set(false);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mountApp throws when root #app is absent and mounts cleanly onto a provided container', async () => {
    expect(() => mountApp(null)).toThrow('Root mount target #app not found');
    const host = document.createElement('div');
    const mounted = mountApp(host);
    expect(mounted).toBeDefined();
    expect(host.querySelector('main')).not.toBeNull();

    // Auto-mount when #app is present in document before importing main module
    vi.resetModules();
    const appDiv = document.createElement('div');
    appDiv.id = 'app';
    document.body.appendChild(appDiv);
    window.MathfieldElement = {} as typeof window.MathfieldElement;
    try {
      await import('../../src/main');
      expect(appDiv.querySelector('main')).not.toBeNull();
    } finally {
      appDiv.remove();
    }
  });

  it('opens Gallery on first visit, skips it on repeat visit, and imports dropped CSV files via drag-and-drop', async () => {
    const { container } = render(App);
    expect(get(showGallery)).toBe(true);
    expect(localStorage.getItem('vectoria_hasSeenGallery')).toBe('true');

    // Second render sees vectoria_hasSeenGallery already stored and keeps gallery closed
    showGallery.set(false);
    const repeat = render(App);
    expect(get(showGallery)).toBe(false);
    repeat.unmount();

    const main = container.querySelector('main') as HTMLElement;

    // Non-file drag leaves overlay hidden
    await fireEvent.dragOver(main, { dataTransfer: { types: ['text/plain'] } });
    expect(container.querySelector('.drag-overlay')).toBeNull();

    // File drag displays overlay and dragLeave clears it
    await fireEvent.dragOver(main, { dataTransfer: { types: ['Files'] } });
    expect(container.querySelector('.drag-overlay')).not.toBeNull();
    await fireEvent.dragLeave(main);
    expect(container.querySelector('.drag-overlay')).toBeNull();

    // Drop valid CSV file adds table expression
    const csvFile = {
      name: 'samples.csv',
      type: 'text/csv',
      text: async () => 'x,y\n1,2\n3,4',
    };
    await fireEvent.drop(main, { dataTransfer: { files: [csvFile] } });
    // Flush async handleDrop promise
    await Promise.resolve();
    await Promise.resolve();

    expect(get(expressions).some((e) => e.type === 'table' && e.points?.length === 3)).toBe(true);

    // Non-CSV file, empty file list drop, and header-only empty CSV are ignored safely
    const countBefore = get(expressions).length;
    await fireEvent.drop(main, {
      dataTransfer: { files: [{ name: 'notes.txt', type: 'text/plain', text: async () => 'hi' }] },
    });
    await fireEvent.drop(main, { dataTransfer: { files: [] } });
    await fireEvent.drop(main, {
      dataTransfer: { files: [{ name: 'empty.csv', type: 'text/csv', text: async () => 'x,y\n' }] },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(get(expressions)).toHaveLength(countBefore);
  });
});
