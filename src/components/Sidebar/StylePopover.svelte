<script lang="ts">
  /**
   * @file StylePopover.svelte
   * @brief Floating style configuration popover allowing customization of expression color, line width, dash pattern, and point shape.
   */

  import { onMount } from 'svelte';
  import type { Expression } from '../../core/types';
  import { expressions } from '../../state/store';
  import { Logger } from '../../utils/logger';

  /** @brief Target expression whose visual style properties are edited. */
  export let expression: Expression;
  /** @brief Callback invoked when dismissing the popover. */
  export let onClose: () => void;
  /** @brief Optional anchor button element used to position the floating popover. */
  export let anchor: HTMLElement | null = null;

  let top = 0;
  let left = 0;

  onMount(() => {
    if (anchor) {
      const rect = anchor.getBoundingClientRect();
      top = rect.bottom + 8;
      left = rect.left;
      const popoverWidth = 240;
      const viewportWidth = window.innerWidth;
      if (left + popoverWidth > viewportWidth - 8) {
        left = viewportWidth - popoverWidth - 8;
      }
    }
  });

  /**
   * @brief Updates the expression stroke/point color from a color input change.
   * @param e Input event from `<input type="color">`.
   */
  function updateColor(e: Event): void {
    const input = e.target as HTMLInputElement;
    Logger.debug(
      'StylePopover',
      `Updating color to ${input.value} for expression ${expression.id}`
    );
    expressions.updateStyle(expression.id, { color: input.value });
  }

  /**
   * @brief Updates the expression stroke thickness in pixels.
   * @param e Input event from line-width range control.
   */
  function updateLineWidth(e: Event): void {
    const input = e.target as HTMLInputElement;
    const val = parseFloat(input.value);
    Logger.debug('StylePopover', `Updating line width to ${val} for expression ${expression.id}`);
    expressions.updateStyle(expression.id, { lineWidth: val });
  }

  /**
   * @brief Sets the stroke dash pattern for line and curve plotting.
   * @param style Selected stroke dash style ('solid', 'dashed', or 'dotted').
   */
  function updateLineStyle(style: 'solid' | 'dashed' | 'dotted'): void {
    Logger.debug('StylePopover', `Updating line style to ${style} for expression ${expression.id}`);
    expressions.updateStyle(expression.id, { lineStyle: style });
  }

  /**
   * @brief Sets the geometric marker shape for discrete point plotting.
   * @param style Selected marker shape ('circle', 'cross', or 'diamond').
   */
  function updatePointStyle(style: 'circle' | 'cross' | 'diamond'): void {
    Logger.debug(
      'StylePopover',
      `Updating point style to ${style} for expression ${expression.id}`
    );
    expressions.updateStyle(expression.id, { pointStyle: style });
  }

  $: lineWidth = expression.lineWidth ?? 2;
  $: lineStyle = expression.lineStyle ?? 'solid';
  $: pointStyle = expression.pointStyle ?? 'circle';
</script>

<div
  role="presentation"
  class="popover-overlay"
  on:click={onClose}
  on:keydown={(e) => e.key === 'Escape' && onClose()}
></div>
<div
  class="style-popover"
  role="dialog"
  aria-label="Style Settings"
  style={anchor ? `top:${top}px; left:${left}px;` : ''}
>
  <div class="popover-header">
    <h2>Style Settings</h2>
  </div>

  <div class="setting-row">
    <label for="colorPicker">Color</label>
    <input type="color" id="colorPicker" value={expression.color} on:input={updateColor} />
  </div>

  <div class="setting-row">
    <label for="lineWidth">Line Width ({lineWidth}px)</label>
    <input
      type="range"
      id="lineWidth"
      min="1"
      max="10"
      step="0.5"
      value={lineWidth}
      on:input={updateLineWidth}
    />
  </div>

  <div class="setting-row">
    <span class="setting-label">Line Style</span>
    <div class="btn-group">
      <button
        type="button"
        class:active={lineStyle === 'solid'}
        on:click={() => updateLineStyle('solid')}
        aria-label="Solid line style"
      >
        ➖
      </button>
      <button
        type="button"
        class:active={lineStyle === 'dashed'}
        on:click={() => updateLineStyle('dashed')}
        aria-label="Dashed line style"
      >
        ╍
      </button>
      <button
        type="button"
        class:active={lineStyle === 'dotted'}
        on:click={() => updateLineStyle('dotted')}
        aria-label="Dotted line style"
      >
        ⋯
      </button>
    </div>
  </div>

  {#if expression.type === 'table' || expression.text.includes('Point') || expression.text.includes('(')}
    <div class="setting-row">
      <span class="setting-label">Point Style</span>
      <div class="btn-group">
        <button
          type="button"
          class:active={pointStyle === 'circle'}
          on:click={() => updatePointStyle('circle')}
          aria-label="Circle point style"
        >
          ●
        </button>
        <button
          type="button"
          class:active={pointStyle === 'cross'}
          on:click={() => updatePointStyle('cross')}
          aria-label="Cross point style"
        >
          ⨯
        </button>
        <button
          type="button"
          class:active={pointStyle === 'diamond'}
          on:click={() => updatePointStyle('diamond')}
          aria-label="Diamond point style"
        >
          ◆
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .popover-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 99;
  }
  .style-popover {
    position: fixed;
    background: var(--bg-surface);
    backdrop-filter: var(--backdrop-blur);
    -webkit-backdrop-filter: var(--backdrop-blur);
    border: 1px solid var(--border-color);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
    border-radius: 12px;
    padding: 16px;
    width: 240px;
    z-index: 100;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .popover-header h2 {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .setting-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .setting-row label,
  .setting-label {
    font-size: 0.85rem;
    color: var(--text-primary);
  }
  input[type='range'] {
    width: 100%;
    cursor: pointer;
  }
  input[type='color'] {
    width: 100%;
    height: 32px;
    padding: 0;
    border: 1px solid var(--border-color);
    border-radius: 4px;
    cursor: pointer;
  }
  .btn-group {
    display: flex;
    background: var(--bg-canvas);
    border: 1px solid var(--border-color);
    border-radius: 6px;
    overflow: hidden;
  }
  .btn-group button {
    flex: 1;
    background: transparent;
    border: none;
    padding: 6px 0;
    cursor: pointer;
    color: var(--text-secondary);
    transition: all 0.2s;
    border-right: 1px solid var(--border-color);
  }
  .btn-group button:last-child {
    border-right: none;
  }
  .btn-group button:hover {
    background: var(--bg-surface);
  }
  .btn-group button.active {
    background: var(--accent-color);
    color: white;
  }
</style>
