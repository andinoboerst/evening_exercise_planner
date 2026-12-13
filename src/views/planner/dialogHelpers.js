// Native <dialog> helpers with a backdrop-click fallback for browsers without closedby (Safari).

export function openDialog(id) {
  const dialog = document.getElementById(id);
  if (dialog && typeof dialog.showModal === 'function') {
    dialog.showModal();
  }
}

export function closeDialog(id) {
  const dialog = document.getElementById(id);
  if (dialog && typeof dialog.close === 'function') {
    dialog.close();
  }
}

export function setupDialogBackdropFallback(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isDialogContent = (
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      );
      if (!isDialogContent) {
        dialog.close();
      }
    });
  }
}
