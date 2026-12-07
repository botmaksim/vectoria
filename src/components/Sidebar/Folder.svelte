<script lang="ts">
  /**
   * @file Folder.svelte
   * @brief Collapsible sidebar container grouping related mathematical expressions and tables.
   */

  import { slide } from 'svelte/transition';
  import type { Folder } from '../../core/types';
  import { folders } from '../../state/store';

  /** @brief Folder descriptor rendered and edited by this component. */
  export let folder: Folder;

  /** @brief Toggles the expanded/collapsed visibility of folder child expressions. */
  function toggle(): void {
    folders.toggleCollapse(folder.id);
  }

  /** @brief Removes this folder from the store while keeping child expressions visible at root. */
  function remove(): void {
    folders.removeFolder(folder.id);
  }
</script>

<div class="folder" style="--folder-color: {folder.color}">
  <div class="folder-header">
    <button
      type="button"
      class="toggle-btn"
      on:click={toggle}
      aria-label={folder.collapsed ? 'Expand folder' : 'Collapse folder'}
      aria-expanded={!folder.collapsed}
    >
      {#if folder.collapsed}📁{:else}📂{/if}
    </button>
    <input
      class="folder-title"
      type="text"
      aria-label="Folder title"
      value={folder.title}
      on:input={(e) => folders.updateTitle(folder.id, e.currentTarget.value)}
    />
    <button
      type="button"
      class="delete-btn"
      on:click={remove}
      title="Delete Folder"
      aria-label="Delete Folder"
    >
      🗑️
    </button>
  </div>

  {#if !folder.collapsed}
    <div class="folder-content" transition:slide|local>
      <slot />
    </div>
  {/if}
</div>

<style>
  .folder {
    margin: 8px 0;
    border-left: 4px solid var(--folder-color);
    border-radius: 4px;
    background: var(--bg-canvas);
    overflow: hidden;
  }
  .folder-header {
    display: flex;
    align-items: center;
    padding: 8px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
  }
  .toggle-btn {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 1.2rem;
    padding: 0 8px;
  }
  .folder-title {
    flex: 1;
    background: transparent;
    border: none;
    color: var(--text-primary);
    font-weight: bold;
    font-size: 1rem;
  }
  .delete-btn {
    background: none;
    border: none;
    color: var(--text-secondary);
    cursor: pointer;
  }
  .delete-btn:hover {
    color: #ef4444;
  }
  .folder-content {
    padding: 8px 0 8px 12px;
  }
</style>
