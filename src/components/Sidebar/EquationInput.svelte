<script lang="ts">
  /**
   * @file EquationInput.svelte
   * @brief Sidebar expression input row integrating MathLive typesetting, action triggers, style popover, and live evaluation display.
   */

  import 'mathlive';
  import { parse } from 'mathjs';
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { compileExpression } from '../../core/math/evaluator';
  import { preprocessMathLive } from '../../core/math/transformers';
  import type {
    CustomFunctionMap,
    EvaluationScope,
    Expression,
    MathFieldElementLike,
  } from '../../core/types';
  import { t } from '../../state/i18n';
  import { expressions, selectedExpressionId, sliders, type Slider } from '../../state/store';
  import { Logger } from '../../utils/logger';
  import StylePopover from './StylePopover.svelte';

  /** @brief Bound expression item represented by this input row. */
  export let expression: Expression;

  let mathFieldRef: MathFieldElementLike | undefined;
  let showStylePopover = false;
  let colorIndicatorBtn: HTMLButtonElement;
  let isFocused = false;
  let windowWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;

  onMount(() => {
    const mf = mathFieldRef;
    if (expression.type !== 'text' && !expression.isText && mf) {
      mf.value = expression.latex;
      mf.addEventListener('input', () => {
        const latex = String(mf.value ?? '');
        const rawAscii = typeof mf.getValue === 'function' ? mf.getValue('ascii-math') : latex;
        const text = preprocessMathLive(rawAscii);
        Logger.debug('EquationInput', `User modified expression ${expression.id}: ${text}`);
        expressions.updateText(expression.id, text, latex);
      });
      mf.addEventListener('focus', () => {
        isFocused = true;
      });
      mf.addEventListener('blur', () => {
        setTimeout(() => {
          isFocused = false;
        }, 150);
      });
    }
  });

  /**
   * @brief Svelte action teleporting mobile equation preview overlays into `document.body`.
   * @param node Overlay DOM element.
   * @returns Action lifecycle cleanup object.
   */
  function portal(node: HTMLElement): { destroy: () => void } {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      },
    };
  }

  $: if (mathFieldRef && expression && expression.latex !== undefined) {
    if (mathFieldRef.value !== expression.latex && document.activeElement !== mathFieldRef) {
      mathFieldRef.value = expression.latex;
    }
  }

  /**
   * @brief Handles live typing inside plain Markdown text-note expressions.
   * @param e Input event from textarea.
   */
  function handleTextInput(e: Event): void {
    const val = (e.target as HTMLTextAreaElement).value;
    expressions.updateText(expression.id, val, val);
  }

  /** @brief Marks the text input as focused for mobile overlay display. */
  function handleTextFocus(): void {
    isFocused = true;
  }

  /** @brief Clears focused state after a brief delay to allow overlay controls to receive clicks. */
  function handleTextBlur(): void {
    setTimeout(() => {
      isFocused = false;
    }, 150);
  }

  /**
   * @brief Compiles and runs an action expression (`target -> rhs`) mutating the target slider.
   */
  function handlePlayAction(): void {
    const customFunctions: CustomFunctionMap = {};
    for (const expr of get(expressions)) {
      const match = expr.text.match(
        /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_])\s*\)\s*=(.*)$/
      );
      if (match) {
        customFunctions[match[1]] = { param: match[2], body: match[3].trim() };
      }
    }

    const compiled = compileExpression(expression.text, customFunctions);
    if (compiled?.actionExecute) {
      const activeSliders = get(sliders);
      const scope: EvaluationScope = {};
      for (const [key, s] of Object.entries(activeSliders)) {
        scope[key] = s.value;
      }
      const res = compiled.actionExecute(scope);
      if (res && typeof res.value === 'number') {
        sliders.updateValue(res.target, res.value);
      }
    }
  }

  /**
   * @brief Formats inline live evaluation output for non-plotted scalar or vector expressions.
   * @param expr Target expression item.
   * @param sliderMap Active slider values in scope.
   * @returns Formatted result suffix string or empty string when not applicable.
   */
  function computeSubstitutedResult(expr: Expression, sliderMap: Record<string, Slider>): string {
    if (expr.substitutedResult !== undefined) {
      return expr.substitutedResult;
    }
    if (expr.type === 'math' && !expr.isText && expr.text) {
      try {
        const node = parse(expr.text);
        const scope: EvaluationScope = {};
        for (const [k, v] of Object.entries(sliderMap)) scope[k] = v.value;

        const parts = expr.text.split('=');
        const evalNode = parts.length === 2 && !parts[0].includes('(') ? parse(parts[1]) : node;

        const res = evalNode.evaluate(scope);
        if (typeof res === 'number') {
          return `= ${res.toPrecision(6).replace(/\.0+$/, '').replace(/\.$/, '')}`;
        }
        if (res && typeof (res as { toArray?: () => unknown[] }).toArray === 'function') {
          const arr = (res as { toArray: () => unknown[] }).toArray();
          if (arr.length === 2 && typeof arr[0] === 'number' && typeof arr[1] === 'number') {
            return `= (${arr[0].toFixed(2)}, ${arr[1].toFixed(2)})`;
          }
          return `= ${JSON.stringify(arr)}`;
        }
      } catch {
        return '';
      }
    }
    return '';
  }

  $: substitutedResult = computeSubstitutedResult(expression, $sliders);
</script>

<svelte:window bind:innerWidth={windowWidth} />

<div
  class="equation-row"
  class:selected={$selectedExpressionId === expression.id}
  role="group"
  aria-label="Expression row"
  tabindex="-1"
  on:focusin={() => selectedExpressionId.set(expression.id)}
>
  <div class="color-indicator-container">
    <button
      type="button"
      bind:this={colorIndicatorBtn}
      class="color-indicator"
      class:hidden={!expression.visible}
      style="background-color: {expression.visible
        ? expression.color
        : 'transparent'}; border-color: {expression.color}"
      on:click={() => expressions.toggleVisible(expression.id)}
      on:contextmenu|preventDefault={() => (showStylePopover = !showStylePopover)}
      aria-label="Toggle visibility. Right click for styles"
      title="Toggle visibility (Right-click for styles)"
    ></button>
    {#if showStylePopover}
      <StylePopover
        {expression}
        onClose={() => (showStylePopover = false)}
        anchor={colorIndicatorBtn}
      />
    {/if}
  </div>

  {#if expression.type === 'text' || expression.isText}
    <textarea
      class="text-input"
      placeholder="Заметка (Markdown)..."
      aria-label="Markdown text note"
      value={expression.text}
      on:input={handleTextInput}
      on:focus={handleTextFocus}
      on:blur={handleTextBlur}></textarea>
  {:else}
    <math-field
      bind:this={mathFieldRef}
      class="math-input"
      placeholder={$t('placeholder')}
      aria-label="Mathematical expression input"
    ></math-field>
  {/if}

  {#if expression.text.includes('->')}
    <button
      type="button"
      on:click={handlePlayAction}
      class="icon-btn action-btn"
      aria-label="Execute Action"
      title="Выполнить действие"
    >
      ▶
    </button>
  {/if}

  <button
    type="button"
    class="icon-btn delete"
    on:click={() => expressions.removeExpression(expression.id)}
    aria-label="Delete expression"
    title="Delete"
  >
    ✖
  </button>
</div>

{#if substitutedResult}
  <div class="eval-result">
    {substitutedResult}
  </div>
{/if}

{#if expression.regressionParams}
  <div class="regression-stats">
    <div class="stat-header">Статистика</div>
    <div class="stat-row">
      <span>R² = {expression.regressionRSquared?.toFixed(4)}</span>
    </div>
    <div class="stat-header">Параметры</div>
    {#each Object.entries(expression.regressionParams) as [key, value] (key)}
      <div class="stat-row">
        <span>{key} = {value.toFixed(4)}</span>
      </div>
    {/each}
  </div>
{/if}

{#if isFocused && windowWidth <= 768}
  <div class="mobile-equation-overlay" use:portal>
    <div class="overlay-header">
      <span>Редактирование</span>
      <button type="button" on:click={() => (isFocused = false)} aria-label="Close preview">
        ✕
      </button>
    </div>
    <div class="overlay-content">
      {#if expression.type === 'text' || expression.isText}
        <div class="overlay-text">{expression.text}</div>
      {:else}
        <math-field class="readonly-math" read-only>
          {expression.latex}
        </math-field>
      {/if}
    </div>
  </div>
{/if}

<style>
  .equation-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    background-color: var(--bg-surface);
    backdrop-filter: var(--backdrop-blur);
    -webkit-backdrop-filter: var(--backdrop-blur);
    padding: 8px 12px;
    border-radius: 12px;
    border: 1px solid var(--border-color);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.02);
    transition:
      border-color 0.2s,
      box-shadow 0.2s,
      background-color 0.3s ease;
  }
  .equation-row.selected {
    border-color: var(--accent-color);
    background-color: color-mix(in srgb, var(--accent-color) 6%, var(--bg-surface));
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    z-index: 20;
  }
  .equation-row:hover,
  .equation-row:focus-within {
    z-index: 30;
  }
  .equation-row:focus-within {
    border-color: var(--accent-color);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent-color) 20%, transparent);
  }
  .color-indicator-container {
    position: relative;
  }
  .color-indicator {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid rgba(0, 0, 0, 0.1);
    cursor: pointer;
    padding: 0;
    transition: transform 0.1s;
  }
  .color-indicator:hover {
    transform: scale(1.1);
  }
  .math-input {
    flex: 1;
    font-size: 1.1rem;
    background: transparent;
    color: var(--text-primary);
    border: none;
    padding: 4px;
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
    --hue: 210;
    --text-color: var(--text-primary);
    --keyboard-background: var(--bg-surface);
    --keyboard-toolbar-text: var(--text-primary);
    --smart-fence-color: var(--text-secondary);
  }
  .text-input {
    flex: 1;
    font-size: 1rem;
    background: transparent;
    color: var(--text-primary);
    border: none;
    padding: 4px;
    min-width: 0;
    max-width: 100%;
    resize: none;
    height: auto;
    min-height: 24px;
    font-family: inherit;
    line-height: 1.4;
  }
  .icon-btn {
    background: transparent;
    border: none;
    color: var(--text-secondary);
    font-size: 1.1rem;
    cursor: pointer;
    padding: 4px;
    border-radius: 6px;
    transition: all 0.2s;
  }
  .icon-btn:hover {
    background: var(--bg-canvas);
    color: var(--text-primary);
  }
  .delete:hover {
    color: #ef4444;
    background: color-mix(in srgb, #ef4444 10%, transparent);
  }
  .action-btn {
    color: var(--success-color, #10b981);
  }
  .action-btn:hover {
    color: #059669;
    background: color-mix(in srgb, #10b981 10%, transparent);
  }
  .regression-stats {
    margin-left: 36px;
    margin-top: -8px;
    margin-bottom: 12px;
    padding: 8px 12px;
    background: var(--bg-surface-hover);
    border-radius: 8px;
    font-family: 'Computer Modern', serif;
    font-size: 0.95rem;
    color: var(--text-secondary);
    border: 1px solid var(--border-color);
  }
  .eval-result {
    margin-left: 36px;
    margin-top: -8px;
    margin-bottom: 12px;
    padding: 2px 8px;
    font-family: monospace;
    font-size: 0.95rem;
    color: var(--text-secondary);
  }
  .stat-header {
    font-weight: 600;
    font-size: 0.85rem;
    margin-top: 4px;
    margin-bottom: 2px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .stat-row {
    margin-left: 8px;
    margin-bottom: 2px;
  }
  .mobile-equation-overlay {
    position: fixed;
    top: 60px;
    left: 10px;
    right: 10px;
    background: rgba(255, 255, 255, 0.95);
    border: 2px solid var(--accent-color);
    border-radius: 12px;
    padding: 12px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15);
    z-index: 100000;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 40vh;
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
  }
  :global([data-theme='dark']) .mobile-equation-overlay {
    background: rgba(31, 41, 55, 0.95);
  }
  .overlay-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.85rem;
    color: var(--text-secondary);
    font-weight: 600;
    text-transform: uppercase;
    border-bottom: 1px solid var(--border-color);
    padding-bottom: 6px;
  }
  .overlay-header button {
    background: transparent;
    border: none;
    color: var(--text-secondary);
    font-size: 1.2rem;
    cursor: pointer;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .overlay-content {
    overflow-y: auto;
    font-size: 1.2rem;
    padding: 8px 0;
  }
  .readonly-math {
    width: 100%;
    background: transparent;
    border: none;
    color: var(--text-primary);
    font-size: 1.4rem;
  }
  .overlay-text {
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 1.1rem;
    color: var(--text-primary);
  }
</style>
