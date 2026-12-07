/**
 * @file main.ts
 * @brief Browser application bootstrap mounting the Svelte root App component.
 */

import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';

window.MathfieldElement = window.MathfieldElement || {};
window.MathfieldElement.fontsDirectory = '/mathlive-fonts';

/**
 * @brief Mounts the root Vectoria application onto `#app`.
 * @param targetElement Optional DOM container override (defaults to `#app`).
 * @returns Mounted Svelte component instance.
 */
export function mountApp(targetElement: HTMLElement | null = document.getElementById('app')) {
  if (!targetElement) {
    throw new Error('Root mount target #app not found');
  }
  return mount(App, { target: targetElement });
}

/** @brief Mounted Svelte application instance when running in a browser DOM containing `#app`. */
const app = document.getElementById('app') ? mountApp() : null;

export default app;
