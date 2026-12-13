// Shared UI pieces used by every page: icons, toasts and an in-app confirm dialog
// (instead of the browser's alert/confirm, which block the page and look out of place).
import { escapeHtml } from '../utils/escapeHtml.js';

/**
 * Render a Lucide icon node (e.g. `import { House } from 'lucide'`) as an SVG string.
 * Icons are decorative (aria-hidden); give the button around them a label.
 */
export function icon(node, { size = 20, strokeWidth = 2, className = '' } = {}) {
  const children = (node || []).map(([tag, attrs]) => {
    const a = Object.entries(attrs).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');
    return `<${tag} ${a}/>`;
  }).join('');
  return `<svg class="ui-icon ${className}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${children}</svg>`;
}

let toastHost = null;

/** Show a short message at the bottom of the screen. kind: 'info' | 'error' | 'success'. */
export function toast(message, { kind = 'info', duration = 3200, action = null } = {}) {
  if (typeof document === 'undefined') return;
  if (!toastHost || !toastHost.isConnected) {
    toastHost = document.createElement('div');
    toastHost.className = 'ui-toast-host';
    toastHost.setAttribute('role', 'status');
    toastHost.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastHost);
  }
  const el = document.createElement('div');
  el.className = `ui-toast ui-toast-${kind}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span>${action ? `<button type="button" class="ui-toast-action">${escapeHtml(action.label)}</button>` : ''}`;
  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  if (action) el.querySelector('button').addEventListener('click', () => { action.onClick(); close(); });
  toastHost.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(close, kind === 'error' ? Math.max(duration, 5000) : duration);
}

/**
 * Ask the user to confirm. Resolves true when they confirm.
 * confirmDialog({ title, message, confirmLabel, danger })
 */
export function confirmDialog({ title = 'Are you sure?', message = '', confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'ui-dialog-backdrop';
    wrap.innerHTML = `
      <div class="ui-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ui-dialog-title">
        <h2 id="ui-dialog-title" class="ui-dialog-title">${escapeHtml(title)}</h2>
        ${message ? `<p class="ui-dialog-message">${escapeHtml(message)}</p>` : ''}
        <div class="ui-dialog-actions">
          <button type="button" class="ui-btn ui-btn-ghost" data-answer="0">${escapeHtml(cancelLabel)}</button>
          <button type="button" class="ui-btn ${danger ? 'ui-btn-danger' : 'ui-btn-primary'}" data-answer="1">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>`;
    const done = (answer) => {
      document.removeEventListener('keydown', onKey, true);
      wrap.remove();
      prevFocus?.focus?.();
      resolve(answer);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return done(false);
      const b = e.target.closest('[data-answer]');
      if (b) done(b.dataset.answer === '1');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-answer="1"]').focus();
  });
}
