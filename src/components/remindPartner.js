// "Remind my partner" button: every main page puts remindButton() in its header and tells
// this module what to show with setRemindSource(). A tap opens a sheet with a picture of the
// latest changes and a friendly text, ready to send on WhatsApp.
import { MessageCircleHeart, Send, X } from 'lucide';
import { icon, toast } from './ui.js';
import { escapeHtml as esc } from '../utils/escapeHtml.js';
import { getCurrentUser } from '../services/supabase.js';
import { whoAmI, partnerOf, PEOPLE, messageFor, whatsappUrl, normalizePhone } from './remind/cards.js';
import { renderCardImage } from './remind/image.js';

const PHONE_KEY = 'andinu_partner_whatsapp';
const AUTHOR_KEY = 'andinu_journal_author'; // the letters page remembers who is writing

let source = null;
let installed = false;

/** Button markup for a page header. */
export function remindButton() {
  install();
  return `<button type="button" class="remind-btn" data-remind-partner aria-label="Remind my partner on WhatsApp" title="Remind my partner on WhatsApp">
    ${icon(MessageCircleHeart, { size: 18 })}<span>Remind partner</span>
  </button>`;
}

/** fn returns the cards (see remind/cards.js) for the page that is open, or a promise of them. */
export function setRemindSource(fn) {
  source = fn;
}

function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-remind-partner]');
    if (btn) { e.preventDefault(); open(); }
  });
}

const readPhone = () => { try { return localStorage.getItem(PHONE_KEY) || ''; } catch (_) { return ''; } };
const savePhone = (v) => { try { v ? localStorage.setItem(PHONE_KEY, v) : localStorage.removeItem(PHONE_KEY); } catch (_) { } };

async function open() {
  if (!source) return;
  let cards;
  try {
    cards = (await source()) || [];
  } catch (err) {
    console.warn('Remind partner:', err);
    cards = [];
  }
  if (!cards.length) { toast('Nothing to share yet.'); return; }

  const user = await getCurrentUser().catch(() => null);
  let remembered = '';
  try { remembered = localStorage.getItem(AUTHOR_KEY) || ''; } catch (_) { }
  const me = whoAmI(user, remembered);
  const partner = PEOPLE[partnerOf(me)];
  const origin = window.location.origin;

  const state = { index: 0, blob: null, url: '', token: 0 };
  const prevFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'ui-sheet-backdrop remind-sheet';
  wrap.innerHTML = `
    <div class="ui-sheet" role="dialog" aria-modal="true" aria-labelledby="remind-title">
      <div class="ui-sheet-head">
        <div>
          <div class="ui-sheet-kicker">WhatsApp</div>
          <h2 class="ui-sheet-title" id="remind-title">Remind ${esc(partner.name)} ${partner.emoji}</h2>
        </div>
        <button type="button" class="ui-icon-btn" data-remind-close aria-label="Close">${icon(X)}</button>
      </div>
      <div class="ui-sheet-body">
        ${cards.length > 1 ? `<div class="remind-choices" role="radiogroup" aria-label="What to send">
          ${cards.map((c, i) => `<button type="button" class="ui-chip remind-choice" role="radio" data-remind-card="${i}">${c.emoji} ${esc(c.label)}</button>`).join('')}
        </div>` : ''}
        <div class="remind-preview"><p class="remind-loading">Drawing the picture…</p></div>
        <label class="ui-label" for="remind-text">Message</label>
        <textarea id="remind-text" class="ui-input remind-text" rows="5"></textarea>
        <details class="remind-phone">
          <summary>${esc(partner.name)}’s WhatsApp number (optional)</summary>
          <p class="remind-hint">Saved on this phone. With a number, “Text only” and the laptop open ${esc(partner.name)}’s chat straight away.</p>
          <input id="remind-phone" class="ui-input" type="tel" inputmode="tel" placeholder="+34 600 000 000" value="${esc(readPhone())}" autocomplete="tel" />
        </details>
      </div>
      <div class="ui-sheet-foot">
        <button type="button" class="ui-btn ui-btn-secondary" data-remind-text-only>Text only</button>
        <button type="button" class="ui-btn ui-btn-primary remind-send" data-remind-send>${icon(Send, { size: 18 })}Send on WhatsApp</button>
      </div>
    </div>`;

  const preview = wrap.querySelector('.remind-preview');
  const textEl = wrap.querySelector('#remind-text');
  const phoneEl = wrap.querySelector('#remind-phone');

  async function show(i) {
    state.index = i;
    const card = cards[i];
    wrap.querySelectorAll('[data-remind-card]').forEach(b => {
      const on = Number(b.dataset.remindCard) === i;
      b.classList.toggle('accent', on);
      b.setAttribute('aria-checked', String(on));
    });
    textEl.value = messageFor(card, { me, origin });
    const token = ++state.token;
    state.blob = null;
    preview.innerHTML = '<p class="remind-loading">Drawing the picture…</p>';
    try {
      const blob = await renderCardImage(card, { from: PEOPLE[me], host: window.location.host });
      if (token !== state.token) return;
      if (state.url) URL.revokeObjectURL(state.url);
      state.blob = blob;
      state.url = URL.createObjectURL(blob);
      preview.innerHTML = `<img src="${state.url}" alt="Picture that goes with the message" />`;
    } catch (err) {
      console.warn('Remind partner image:', err);
      if (token === state.token) preview.innerHTML = '<p class="remind-loading">Could not draw the picture. You can still send the text.</p>';
    }
  }

  function close() {
    document.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('ui-sheet-open');
    if (state.url) URL.revokeObjectURL(state.url);
    wrap.remove();
    prevFocus?.focus?.();
  }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }

  const phone = () => normalizePhone(phoneEl.value);
  const openWhatsApp = () => window.open(whatsappUrl(textEl.value, phone()), '_blank', 'noopener');
  const fileName = () => `andinu-${cards[state.index].key}.png`;

  async function send() {
    const text = textEl.value;
    const file = state.blob ? new File([state.blob], fileName(), { type: 'image/png' }) : null;
    // Phones: the share sheet sends picture and text together; pick WhatsApp there.
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text });
        close();
      } catch (e) {
        if (e?.name !== 'AbortError') toast('Could not open the share menu.', { kind: 'error' });
      }
      return;
    }
    // Laptops: copy the picture (or save it) and open WhatsApp with the text.
    if (file) {
      let copied = false;
      try {
        if (window.ClipboardItem && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.blob })]);
          copied = true;
        }
      } catch (_) { }
      if (!copied) download();
      toast(copied ? 'Picture copied. Paste it into the chat.' : 'Picture saved. Add it to the chat.', { duration: 5000 });
    }
    openWhatsApp();
    close();
  }

  function download() {
    if (!state.url) return;
    const a = document.createElement('a');
    a.href = state.url;
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-remind-close]')) return close();
    const choice = e.target.closest('[data-remind-card]');
    if (choice) return show(Number(choice.dataset.remindCard));
    if (e.target.closest('[data-remind-send]')) return send();
    if (e.target.closest('[data-remind-text-only]')) { openWhatsApp(); close(); }
  });
  phoneEl.addEventListener('change', () => savePhone(phone()));
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(wrap);
  document.body.classList.add('ui-sheet-open');
  wrap.querySelector('[data-remind-send]').focus();
  show(0);
}
