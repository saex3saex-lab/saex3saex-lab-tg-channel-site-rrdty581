/**
 * Attaches a Safari/older-browser fallback for declarative <dialog closedby="any">.
 * Modern Chromium/Firefox handle closedby="any" natively.
 */
export function enhanceLightDismissDialogs(root = document) {
  if ('closedBy' in HTMLDialogElement.prototype) return;

  root.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
    if (dialog.dataset.lightDismissBound === 'true') return;
    dialog.dataset.lightDismissBound = 'true';

    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isDialogContent =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;

      if (isDialogContent) return;
      dialog.close();
    });
  });
}
