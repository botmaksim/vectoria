<script lang="ts">
  /**
   * @file Sidebar.svelte
   * @brief Left-hand resizable sidebar housing expression lists, variable sliders, CAS solver, and tutorial modal launcher.
   */

  import { slide } from 'svelte/transition';
  import { Logger } from '../../utils/logger';
  import TutorialModal from '../Modals/TutorialModal.svelte';
  import CasPanel from './CasPanel.svelte';
  import ExpressionList from './ExpressionList.svelte';
  import VariableList from './VariableList.svelte';

  let showCas = false;
  let showTutorial = false;
  let width = 340;

  /**
   * @brief Begins horizontal drag-resizing of the sidebar panel within [250px, 800px].
   */
  function startResize(): void {
    document.body.style.cursor = 'col-resize';

    function onMouseMove(moveEvent: MouseEvent): void {
      width = Math.max(250, Math.min(moveEvent.clientX, 800));
    }

    function onMouseUp(): void {
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  /**
   * @brief Toggles the visibility of the integrated Computer Algebra System panel.
   */
  function toggleCas(): void {
    showCas = !showCas;
    Logger.info('Sidebar', `CAS panel visibility toggled to: ${showCas}`);
  }
</script>

<aside class="sidebar" style="width: {width}px">
  <button
    type="button"
    class="resizer"
    on:mousedown={startResize}
    aria-label="Resize sidebar"
    title="Drag to resize sidebar"
  ></button>
  <div class="header">
    <h1>Vectoria</h1>
    <div class="header-actions">
      <button
        type="button"
        on:click={toggleCas}
        class="add-btn cas-btn"
        title="Computer Algebra System"
      >
        {showCas ? 'Hide CAS' : 'Open CAS'}
      </button>
      <button
        type="button"
        on:click={() => (showTutorial = true)}
        class="add-btn cas-btn help-btn"
        title="Tutorial / Help"
        aria-label="Tutorial / Help"
      >
        ❓
      </button>
    </div>
  </div>

  <div class="expressions">
    {#if showCas}
      <div transition:slide|local>
        <CasPanel onClose={() => (showCas = false)} />
      </div>
    {/if}

    {#if showTutorial}
      <TutorialModal onClose={() => (showTutorial = false)} />
    {/if}

    <ExpressionList />
    <VariableList />
  </div>
</aside>

<style>
  .sidebar {
    background-color: var(--bg-sidebar);
    backdrop-filter: var(--backdrop-blur);
    -webkit-backdrop-filter: blur(16px);
    color: var(--text-primary);
    height: 100%;
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--border-color);
    box-shadow: 2px 0 16px rgba(0, 0, 0, 0.04);
    z-index: 5;
    transition:
      background-color 0.3s ease,
      border-color 0.3s ease,
      color 0.3s ease;
    position: relative;
  }
  .resizer {
    position: absolute;
    top: 0;
    right: -3px;
    width: 6px;
    height: 100%;
    cursor: col-resize;
    z-index: 10;
    background: transparent;
    border: none;
    padding: 0;
  }
  .resizer:hover {
    background-color: color-mix(in srgb, var(--accent-color) 50%, transparent);
  }
  .header {
    padding: 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border-color);
  }
  h1 {
    margin: 0;
    font-size: 1.3rem;
    color: var(--text-primary);
    font-weight: 600;
    letter-spacing: -0.3px;
  }
  .add-btn {
    background: var(--accent-color);
    color: white;
    border: none;
    padding: 8px 16px;
    border-radius: 8px;
    cursor: pointer;
    font-weight: 600;
    font-size: 0.9rem;
    transition:
      opacity 0.1s,
      transform 0.1s;
  }
  .add-btn:hover {
    opacity: 0.9;
  }
  .add-btn:active {
    transform: scale(0.97);
  }
  .cas-btn {
    background: var(--bg-surface-hover);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
  }
  .header-actions {
    display: flex;
    gap: 8px;
  }
  .help-btn {
    padding: 8px;
    font-size: 1.1rem;
  }
  .expressions {
    flex: 1;
    overflow-y: auto;
    padding: 20px;
  }

  @media (max-width: 768px) {
    .sidebar {
      width: 100% !important;
      height: 45vh !important;
      border-right: none;
      border-top: 1px solid var(--border-color);
    }
    .resizer {
      display: none;
    }
  }
</style>
