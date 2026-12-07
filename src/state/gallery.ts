/**
 * @file gallery.ts
 * @brief Store controlling visibility of the interactive preset Gallery modal.
 */

import { writable } from 'svelte/store';

/** @brief Boolean store indicating whether the Gallery modal is currently open. */
export const showGallery = writable<boolean>(false);
