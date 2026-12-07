<script lang="ts">
  /**
   * @file GalleryModal.svelte
   * @brief Native modal dialog presenting built-in interactive mathematics, physics, and CAD demonstration presets.
   */

  import { onDestroy } from 'svelte';
  import { physicsEngine } from '../../core/math/physicsEngine';
  import type { Expression } from '../../core/types';
  import { showGallery } from '../../state/gallery';
  import { PRESETS, type Preset } from '../../state/presets';
  import { camera, expressions, sliders } from '../../state/store';
  import { Logger } from '../../utils/logger';
  import { attachLightDismissFallback, closeNativeModal, openNativeModal } from './dialogSupport';

  let dialogEl: HTMLDialogElement | undefined;
  let cleanupFallback: (() => void) | undefined;

  $: if ($showGallery && dialogEl) {
    openNativeModal(dialogEl);
    cleanupFallback?.();
    cleanupFallback = attachLightDismissFallback(dialogEl, closeGallery);
  } else if (!$showGallery && dialogEl?.open) {
    closeNativeModal(dialogEl);
  }

  onDestroy(() => {
    cleanupFallback?.();
  });

  /**
   * @brief Closes the gallery modal dialog and clears store visibility state.
   */
  function closeGallery(): void {
    $showGallery = false;
    closeNativeModal(dialogEl);
  }

  /**
   * @brief Replaces current workspace expressions, camera, sliders, and physics state with a selected preset.
   * @param preset Selected preset template from `PRESETS`.
   */
  function loadPreset(preset: Preset): void {
    Logger.info('Gallery', `Loading preset: ${preset.id}`);
    physicsEngine.reset();
    camera.set(preset.camera);

    const newExprs: Expression[] = preset.expressions.map((e, index) => ({
      id: `preset_${preset.id}_${index}_${Date.now()}`,
      type: 'math',
      text: '',
      latex: '',
      color: '#3b82f6',
      visible: true,
      ...e,
    }));
    expressions.set(newExprs);
    sliders.set(preset.sliders ? { ...preset.sliders } : {});
    closeGallery();
  }
</script>

{#if $showGallery}
  <dialog
    bind:this={dialogEl}
    class="gallery-dialog"
    aria-labelledby="gallery-dialog-title"
    closedby="any"
    on:close={() => ($showGallery = false)}
  >
    <div class="modal-content">
      <button type="button" class="close-btn" on:click={closeGallery} aria-label="Close Gallery">
        ✖
      </button>

      <h1 id="gallery-dialog-title" class="gallery-title">Demo Gallery</h1>
      <p class="gallery-subtitle">Выбери пресет, чтобы загрузить его в свою рабочую среду</p>

      <div class="preset-grid">
        {#each PRESETS as preset (preset.id)}
          <button type="button" class="preset-card" on:click={() => loadPreset(preset)}>
            <div class="preset-info">
              <h2>{preset.title}</h2>
              <p>{preset.description}</p>
            </div>
          </button>
        {/each}
      </div>
    </div>
  </dialog>
{/if}

<style>
  .gallery-dialog {
    padding: 0;
    border: none;
    border-radius: 16px;
    background: transparent;
    width: 90%;
    max-width: 800px;
    max-height: 90vh;
    color: var(--text-primary);
  }
  .modal-content {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    box-shadow: 0 24px 48px rgba(0, 0, 0, 0.2);
    border-radius: 16px;
    width: 100%;
    max-height: 90vh;
    overflow-y: auto;
    padding: 32px;
    position: relative;
  }
  .close-btn {
    position: absolute;
    top: 16px;
    right: 16px;
    background: transparent;
    border: none;
    font-size: 1.2rem;
    color: var(--text-secondary);
    cursor: pointer;
    padding: 8px;
    border-radius: 50%;
    transition: all 0.2s;
  }
  .close-btn:hover {
    background: var(--bg-canvas);
    color: var(--danger-color, #ef4444);
  }
  .gallery-title {
    font-family: 'Outfit', sans-serif;
    font-size: 2rem;
    margin-top: 0;
    margin-bottom: 8px;
    color: var(--text-primary);
    font-weight: 700;
    text-align: center;
  }
  .gallery-subtitle {
    text-align: center;
    color: var(--text-secondary);
    margin-bottom: 32px;
    font-size: 1.1rem;
  }
  .preset-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 24px;
  }
  .preset-card {
    background: var(--bg-canvas);
    border-radius: 12px;
    overflow: hidden;
    cursor: pointer;
    border: 1px solid var(--border-color);
    transition:
      transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275),
      box-shadow 0.3s;
    text-align: left;
    padding: 0;
    display: block;
    width: 100%;
  }
  .preset-card:hover {
    transform: translateY(-8px) scale(1.02);
    box-shadow: 0 12px 24px rgba(0, 0, 0, 0.15);
    border-color: var(--accent-color);
  }
  .preset-info {
    padding: 16px;
  }
  .preset-info h2 {
    margin: 0 0 8px 0;
    font-size: 1.1rem;
    color: var(--text-primary);
    font-weight: 600;
  }
  .preset-info p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
    line-height: 1.4;
  }
</style>
