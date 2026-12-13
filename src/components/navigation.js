import { House, CalendarDays, CookingPot, ListChecks, Ellipsis, StickyNote, Mail, BookOpen, LogOut, X } from 'lucide';
import { getCurrentUser, signOut } from '../services/supabase.js';
import { icon, confirmDialog } from './ui.js';

// Main destinations. On a phone the first four plus "More" sit in the bottom bar;
// on a laptop all of them are listed in the sidebar.
// The night routine is parked: still reachable at /routine, but not in the navigation.
const PRIMARY = [
  { path: '/', label: 'Home', icon: House },
  { path: '/planner', label: 'Planner', icon: CalendarDays },
  { path: '/meals', label: 'Meals', icon: CookingPot },
  { path: '/lists', label: 'Lists', icon: ListChecks }
];
const SECONDARY = [
  { path: '/quotes', label: 'Notes', icon: StickyNote },
  { path: '/journal', label: 'Letters', icon: Mail },
  { path: '/diary', label: 'Diary', icon: BookOpen }
];

const link = (item, activePath, cls) => `
  <a href="${item.path}" class="${cls} ${activePath === item.path ? 'active' : ''}" data-nav="${item.path}" ${activePath === item.path ? 'aria-current="page"' : ''}>
    ${icon(item.icon, { size: 22 })}
    <span class="nav-label">${item.label}</span>
  </a>`;

export function renderBottomDock(activePath = '/') {
  const nav = document.createElement('nav');
  nav.className = 'app-nav';
  nav.id = 'app-bottom-dock';
  nav.setAttribute('aria-label', 'Main');
  const moreActive = SECONDARY.some(i => i.path === activePath);

  nav.innerHTML = `
    <div class="app-nav-brand">
      <img src="/favicon-32x32.png" alt="" width="28" height="28" />
      <span>AndiNú</span>
    </div>
    <div class="app-nav-items">
      ${PRIMARY.map(i => link(i, activePath, 'app-nav-item')).join('')}
      <div class="app-nav-wide">
        ${SECONDARY.map(i => link(i, activePath, 'app-nav-item')).join('')}
      </div>
      <button type="button" class="app-nav-item app-nav-more ${moreActive ? 'active' : ''}" data-nav-more aria-haspopup="dialog" aria-expanded="false">
        ${icon(Ellipsis, { size: 22 })}
        <span class="nav-label">More</span>
      </button>
    </div>
    <button type="button" class="app-nav-signout" data-nav-signout>
      ${icon(LogOut, { size: 18 })}<span class="nav-label">Sign out</span>
    </button>
    <div class="app-more-sheet" hidden>
      <div class="app-more-panel" role="dialog" aria-label="More">
        <div class="app-more-head">
          <span>More</span>
          <button type="button" class="ui-icon-btn" data-more-close aria-label="Close">${icon(X)}</button>
        </div>
        ${SECONDARY.map(i => link(i, activePath, 'app-more-item')).join('')}
        <button type="button" class="app-more-item" data-nav-signout>${icon(LogOut, { size: 22 })}<span class="nav-label">Sign out</span></button>
      </div>
    </div>`;
  return nav;
}

export async function setupNavEvents(navigate) {
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      const path = el.getAttribute('data-nav');
      closeMore();
      if (path) navigate(path);
    });
  });

  const nav = document.getElementById('app-bottom-dock');
  if (!nav) return;
  const sheet = nav.querySelector('.app-more-sheet');
  const moreBtn = nav.querySelector('[data-nav-more]');

  function closeMore() {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    moreBtn?.setAttribute('aria-expanded', 'false');
  }

  moreBtn?.addEventListener('click', () => {
    sheet.hidden = !sheet.hidden;
    moreBtn.setAttribute('aria-expanded', String(!sheet.hidden));
    if (!sheet.hidden) sheet.querySelector('.app-more-item')?.focus();
  });
  sheet?.addEventListener('click', (e) => {
    if (e.target === sheet || e.target.closest('[data-more-close]')) closeMore();
  });
  sheet?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMore(); moreBtn?.focus(); } });

  nav.querySelectorAll('[data-nav-signout]').forEach(btn => btn.addEventListener('click', async () => {
    closeMore();
    const user = await getCurrentUser();
    const who = user?.user_metadata?.full_name || user?.email || '';
    if (await confirmDialog({ title: 'Sign out?', message: who ? `You are signed in as ${who}.` : '', confirmLabel: 'Sign out' })) signOut();
  }));
}
