/**
 * @file dialogSupport.ts
 * @brief Shared helper utilities for native HTMLDialogElement modal lifecycle and `closedby="any"` light-dismiss fallback.
 */

/**
 * @brief Opens a native `<dialog>` element modally, safely handling environments lacking `showModal()`.
 * @param dialog Target HTMLDialogElement reference.
 */
export function openNativeModal(dialog: HTMLDialogElement | null | undefined): void {
  if (!dialog || dialog.open) return;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

/**
 * @brief Closes a native `<dialog>` element cleanly across browser and test DOM environments.
 * @param dialog Target HTMLDialogElement reference.
 */
export function closeNativeModal(dialog: HTMLDialogElement | null | undefined): void {
  if (!dialog) return;
  if (typeof dialog.close === 'function' && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new Event('close'));
  }
}

/**
 * @brief Attaches pointer-based light-dismiss behavior for browsers lacking native `<dialog closedby="any">`.
 * @param dialog Target HTMLDialogElement reference.
 * @param onDismiss Callback invoked when both pointerdown and pointerup occur outside the dialog content box.
 * @returns Cleanup function removing attached event listeners.
 */
export function attachLightDismissFallback(
  dialog: HTMLDialogElement | null | undefined,
  onDismiss: () => void
): () => void {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  let pressedOutside = false;
  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  const onPointerDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e)) {
      onDismiss();
    }
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}
