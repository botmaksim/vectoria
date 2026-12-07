<script lang="ts">
  /**
   * @file App.svelte
   * @brief Root application shell mounting the Sidebar, GraphCanvas, ToolsPanel, Toolbar, GalleryModal, and CSV drag-and-drop importer.
   */

  import { onMount } from 'svelte';
  import GraphCanvas from './components/Canvas/GraphCanvas.svelte';
  import GalleryModal from './components/Modals/GalleryModal.svelte';
  import Sidebar from './components/Sidebar/Sidebar.svelte';
  import ToolsPanel from './components/Sidebar/ToolsPanel.svelte';
  import Toolbar from './components/Toolbar.svelte';
  import { showGallery } from './state/gallery';
  import { expressions } from './state/store';
  import { theme } from './state/theme';
  import { parseCSV } from './utils/csvParser';
  import { Logger } from './utils/logger';
  import './app.css';

  let isDragging = false;

  onMount(() => {
    Logger.info('App', 'Application mounting sequence initiated.');
    theme.init();

    if (typeof localStorage !== 'undefined' && !localStorage.getItem('vectoria_hasSeenGallery')) {
      showGallery.set(true);
      localStorage.setItem('vectoria_hasSeenGallery', 'true');
    }
  });

  /**
   * @brief Shows the CSV drop overlay when a file drag enters the root viewport.
   * @param e DragEvent emitted by the browser.
   */
  function handleDragOver(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer?.types.includes('Files')) {
      isDragging = true;
    }
  }

  /**
   * @brief Hides the CSV drop overlay when a file drag leaves the root viewport.
   * @param e DragEvent emitted by the browser.
   */
  function handleDragLeave(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    isDragging = false;
  }

  /**
   * @brief Parses a dropped CSV file into a new data table expression.
   * @param e DragEvent containing dropped File entries.
   */
  async function handleDrop(e: DragEvent): Promise<void> {
    e.preventDefault();
    e.stopPropagation();
    isDragging = false;

    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.name.endsWith('.csv') || file.type === 'text/csv') {
        const text = await file.text();
        const points = parseCSV(text);
        if (points.length > 0) {
          expressions.addTableWithData(points);
        }
      }
    }
  }
</script>

<main on:dragover={handleDragOver} on:dragleave={handleDragLeave} on:drop={handleDrop}>
  <Sidebar />
  <GraphCanvas />
  <ToolsPanel />
  <Toolbar />
  <GalleryModal />

  {#if isDragging}
    <div class="drag-overlay">
      <h2>Drop CSV File Here 📊</h2>
    </div>
  {/if}
</main>

<style>
  main {
    display: flex;
    flex-direction: row;
    height: 100vh;
    width: 100vw;
    overflow: hidden;
    position: relative;
  }

  .drag-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--bg-canvas) 80%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 4px dashed var(--accent-color);
    pointer-events: none;
  }

  .drag-overlay h2 {
    font-size: 2.5rem;
    color: var(--text-primary);
    pointer-events: none;
  }

  @media (max-width: 768px) {
    main {
      flex-direction: column-reverse;
    }
  }
</style>
