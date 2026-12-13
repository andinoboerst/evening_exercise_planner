// Couple planner: day / week / month calendar with sleep plans, partner notes and a calendar feed.
import { getActiveHousehold } from '../../services/supabase.js';
import {
  formatDateISO,
  parseDateISO,
  getMondayOfWeek,
  getDaysForWeek,
  formatWeekRangeLabel,
  resolveDaySleepPlan,
  projectEventsForDate,
  downloadIcsFile
} from '../../utils/calendarSync.js';
import { buildIcsString } from '../../utils/icsFeed.js';
import { createPlannerStore } from './store.js';
import { createForms } from './forms.js';
import { openDialog, closeDialog, setupDialogBackdropFallback } from './dialogHelpers.js';
import { renderMonthGrid } from './monthView.js';
import { renderDayView } from './dayView.js';
import { renderDayColumn, renderMobileStrip } from './weekView.js';
import {
  renderEventDialog,
  renderDefaultsDialog,
  renderDayOverrideDialog,
  renderStatusDialog,
  renderSyncDialog,
  renderAlarmDialog,
  renderDeleteRecurringDialog
} from './dialogs.js';
import { confirmDialog } from '../../components/ui.js';

const VIEW_KEY = 'andinu_planner_view';

function loadViewMode() {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'month' || saved === 'day') return saved;
  } catch (_) { }
  return 'week';
}

function saveViewMode(mode) {
  try { localStorage.setItem(VIEW_KEY, mode); } catch (_) { }
}

// Short message at the bottom of the screen (uses the meal planner's toast style)
function toast(msg) {
  const el = document.createElement('div');
  el.className = 'mp-toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 4000);
}

export async function mountPlanner(container, navigate) {
  const household = await getActiveHousehold();

  const now = new Date();
  const state = {
    viewMode: loadViewMode(), // 'day' | 'week' | 'month'
    currentMonday: getMondayOfWeek(now),
    currentDay: formatDateISO(now),
    currentMonth: new Date(now.getFullYear(), now.getMonth(), 1),
    pendingDeleteRecurring: null
  };

  // Several saves can fail in a row (e.g. offline): show one message, not a stack
  let lastErrorAt = 0;
  const store = createPlannerStore({
    household,
    onChange: () => render(),
    onError: (msg) => {
      if (Date.now() - lastErrorAt < 5000) return;
      lastErrorAt = Date.now();
      toast(msg);
    }
  });
  const forms = createForms(store);

  // Main Render Routine
  function render() {
    const isMonthView = state.viewMode === 'month';
    const isDayView = state.viewMode === 'day';
    const unitName = isMonthView ? 'Month' : isDayView ? 'Day' : 'Week';
    const weekDays = getDaysForWeek(state.currentMonday);
    const todayNow = new Date();
    const weekLabel = isMonthView
      ? state.currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : isDayView
        ? parseDateISO(state.currentDay).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
        : formatWeekRangeLabel(state.currentMonday);
    const thisMonday = getMondayOfWeek(todayNow);
    const isThisWeek = isMonthView
      ? (state.currentMonth.getFullYear() === todayNow.getFullYear() && state.currentMonth.getMonth() === todayNow.getMonth())
      : isDayView
      ? state.currentDay === formatDateISO(todayNow)
      : formatDateISO(state.currentMonday) === formatDateISO(thisMonday);
    const todayStr = formatDateISO(todayNow);
  const data = { events: store.events, dayPlans: store.dayPlans, sleepDefaults: store.sleepDefaults };

    // Resolve plans and store.events for all 7 days
    const dayDataList = weekDays.map(day => {
      const sleepPlan = resolveDaySleepPlan(day.isoDate, store.dayPlans, store.sleepDefaults);
      const dayEvents = projectEventsForDate(store.events, day.isoDate);
      return {
        ...day,
        sleepPlan,
        dayEvents
      };
    });

    const origin = window.location.origin;
    const feedToken = store.settings?.calendar_feed_token || '00000000-0000-0000-0000-000000000000';
    const icsFeedUrl = `${origin}/api/planner/ics/${feedToken}/andinu.ics`;
    const webcalFeedUrl = `webcal://${window.location.host}/api/planner/ics/${feedToken}/andinu.ics`;
    const gcalSubscribeUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalFeedUrl)}`;

    container.innerHTML = `
      <div class="planner-shell">
        <!-- Top Sticky Week Navigation Header -->
        <header class="planner-header">
          <div class="planner-header-content">
            <div class="planner-brand-group">
              <span class="planner-brand-badge">Couple Planner</span>
              <h1 class="planner-heading">Weekly Life & Sleep</h1>
            </div>

            <!-- Week Controls -->
            <div class="planner-week-controls">
              <button id="btn-prev-week" class="planner-nav-btn" aria-label="Previous ${unitName}" title="Previous ${unitName}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>

              <div class="planner-week-title" id="planner-week-label">
                ${weekLabel}
              </div>

              <button id="btn-next-week" class="planner-nav-btn" aria-label="Next ${unitName}" title="Next ${unitName}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              <button id="btn-this-week" class="planner-today-btn ${isThisWeek ? 'is-current' : ''}">
                ${isMonthView ? 'This Month' : isDayView ? 'Today' : 'This Week'}
              </button>
            </div>

            <!-- View Toggle -->
            <div class="planner-view-toggle" role="group" aria-label="Calendar view">
              <button type="button" class="planner-view-btn ${isDayView ? 'active' : ''}" data-set-view="day">Day</button>
              <button type="button" class="planner-view-btn ${!isMonthView && !isDayView ? 'active' : ''}" data-set-view="week">Week</button>
              <button type="button" class="planner-view-btn ${isMonthView ? 'active' : ''}" data-set-view="month">Month</button>
            </div>

            <!-- Top Action Pills -->
            <div class="planner-header-actions">
              <button id="btn-add-event" class="planner-btn-primary">
                <span class="btn-icon">+</span>
                <span>Add Event</span>
              </button>

              <button id="btn-open-defaults" class="planner-btn-subtle" title="Recurring Mon–Sun Sleep & Alarm Template">
                <span>🛏️ Routine Template</span>
              </button>

              <button id="btn-open-sync" class="planner-btn-subtle" title="Outbound 1-Way Google Calendar Feed">
                <span>🔄 Google Calendar</span>
              </button>

              <button id="btn-open-alarm-help" class="planner-btn-subtle" title="Phone Alarm Automation Helper">
                <span>⏰ Phone Alarms</span>
              </button>
            </div>
          </div>
        </header>

        ${renderMobileStrip(dayDataList, isMonthView || isDayView)}

        <!-- Main Weekly Board (Desktop 7-Col Grid / Mobile Vertical Stack) -->
        <main class="planner-board-container">
          ${isMonthView ? renderMonthGrid({ currentMonth: state.currentMonth, todayStr, ...data }) : isDayView ? renderDayView({ iso: state.currentDay, todayStr, ...data }) : `
          <div class="planner-days-grid">
            ${dayDataList.map(day => renderDayColumn(day, todayStr)).join('')}
          </div>`}
        </main>

        <!-- Dialogs & Modals -->
        ${renderEventDialog()}
        ${renderDefaultsDialog(store.sleepDefaults)}
        ${renderDayOverrideDialog()}
        ${renderStatusDialog()}
        ${renderSyncDialog(icsFeedUrl, webcalFeedUrl, gcalSubscribeUrl)}
        ${renderAlarmDialog(feedToken, store.dayPlans, store.sleepDefaults)}
        ${renderDeleteRecurringDialog()}
      </div>
    `;

    bindEvents();
    forms.bindForms();
  }

  function bindEvents() {
    // 1. Week / Month Navigation
    const shift = (dir) => {
      if (state.viewMode === 'month') {
        state.currentMonth = new Date(state.currentMonth.getFullYear(), state.currentMonth.getMonth() + dir, 1);
      } else if (state.viewMode === 'day') {
        const d = parseDateISO(state.currentDay);
        d.setDate(d.getDate() + dir);
        state.currentDay = formatDateISO(d);
      } else {
        const d = new Date(state.currentMonday);
        d.setDate(d.getDate() + dir * 7);
        state.currentMonday = d;
      }
      render();
    };
    document.getElementById('btn-prev-week')?.addEventListener('click', () => shift(-1));
    document.getElementById('btn-next-week')?.addEventListener('click', () => shift(1));

    document.getElementById('btn-this-week')?.addEventListener('click', () => {
      state.currentMonday = getMondayOfWeek(new Date());
      state.currentDay = formatDateISO(new Date());
      state.currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      render();
    });

    document.querySelectorAll('[data-set-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-set-view');
        if (mode === state.viewMode) return;
        state.viewMode = mode;
        saveViewMode(mode);
        if (mode === 'day') {
          // Today if it's in the viewed week, otherwise the week's Monday
          const wk = getDaysForWeek(state.currentMonday).map(x => x.isoDate);
          const t = formatDateISO(new Date());
          if (!wk.includes(state.currentDay)) state.currentDay = wk.includes(t) ? t : wk[0];
        }
        if (mode === 'month') {
          // Open the month containing the week being viewed (use Thursday, like ISO weeks)
          const thu = new Date(state.currentMonday);
          thu.setDate(thu.getDate() + 3);
          state.currentMonth = new Date(thu.getFullYear(), thu.getMonth(), 1);
        }
        render();
      });
    });

    // Week card day name -> day view
    document.querySelectorAll('[data-open-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.currentDay = btn.getAttribute('data-open-day');
        state.viewMode = 'day';
        saveViewMode('day');
        render();
      });
    });

    // Day view: scroll timeline to now / first event / 07:00
    const dvScroll = document.getElementById('dv-scroll');
    if (dvScroll) {
      const first = dvScroll.getAttribute('data-first-event-min');
      const now = new Date();
      const target = state.currentDay === formatDateISO(now) ? now.getHours() * 60 + now.getMinutes() - 60
        : first !== '' ? Number(first) - 60 : 7 * 60;
      dvScroll.scrollTop = Math.max(0, (target / 60) * 60);
    }

    // Month cell click -> open that day's week
    document.querySelectorAll('[data-month-day]').forEach(el => {
      const open = (e) => {
        e.stopPropagation();
        const iso = el.getAttribute('data-month-day');
        state.currentMonday = getMondayOfWeek(parseDateISO(iso));
        state.viewMode = 'week';
        saveViewMode('week');
        render();
        document.getElementById(`day-card-${iso}`)?.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'center' });
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
    });

    // 2. Mobile Day Pill Strip Click -> Scroll smoothly to day card
    document.querySelectorAll('[data-jump-day]').forEach(pill => {
      pill.addEventListener('click', (e) => {
        const isoDate = pill.getAttribute('data-jump-day');
        const card = document.getElementById(`day-card-${isoDate}`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        document.querySelectorAll('.planner-day-pill').forEach(p => p.classList.remove('selected-pill'));
        pill.classList.add('selected-pill');
      });
    });

    // 3. 1-Tap Sleep Location Selector buttons
    document.querySelectorAll('[data-set-sleep-loc]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const locKey = btn.getAttribute('data-set-sleep-loc');
        const isoDate = btn.getAttribute('data-for-date');
        if (locKey && isoDate) {
          await store.saveDayOverride(isoDate, { sleep_location: locKey });
        }
      });
    });

    // 4. Quick Add Event buttons
    document.querySelectorAll('[data-add-for-date]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isoDate = btn.getAttribute('data-add-for-date');
        forms.openEventModalForDate(isoDate);
        const hour = btn.getAttribute('data-add-hour');
        if (hour !== null) {
          const h = Number(hour);
          const st = document.getElementById('event-input-start');
          const en = document.getElementById('event-input-end');
          if (st) st.value = `${String(h).padStart(2, '0')}:00`;
          if (en) en.value = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${h >= 23 ? '59' : '00'}`;
        }
      });
    });

    document.getElementById('btn-add-event')?.addEventListener('click', () => {
      forms.openEventModalForDate(formatDateISO(new Date()));
    });

    // 5. Edit Event buttons
    document.querySelectorAll('[data-edit-event]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const eventId = btn.getAttribute('data-edit-event');
        const ev = store.events.find(item => item.id === eventId);
        if (ev) {
          forms.openEventModalForEdit(ev);
        }
      });
    });

    // 6. Delete Event buttons
    document.querySelectorAll('[data-delete-event]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const eventId = btn.getAttribute('data-delete-event');
        const instanceDate = btn.getAttribute('data-instance-date');
        const isRecurring = btn.getAttribute('data-is-recurring') === 'true';

        if (isRecurring) {
          state.pendingDeleteRecurring = { eventId, instanceDate };
          openDialog('planner-delete-recurring-dialog');
        } else {
          confirmDialog({ title: 'Delete this event?', confirmLabel: 'Delete', danger: true })
            .then(ok => { if (ok) store.deleteEvent(eventId); });
        }
      });
    });

    // 7. Recurring Event Deletion Actions
    document.getElementById('btn-delete-only-this-day')?.addEventListener('click', () => {
      if (state.pendingDeleteRecurring) {
        store.excludeDateFromRecurring(state.pendingDeleteRecurring.eventId, state.pendingDeleteRecurring.instanceDate);
        closeDialog('planner-delete-recurring-dialog');
        state.pendingDeleteRecurring = null;
      }
    });

    document.getElementById('btn-delete-all-future')?.addEventListener('click', () => {
      if (state.pendingDeleteRecurring) {
        store.stopRecurringFuture(state.pendingDeleteRecurring.eventId, state.pendingDeleteRecurring.instanceDate);
        closeDialog('planner-delete-recurring-dialog');
        state.pendingDeleteRecurring = null;
      }
    });

    // 8. Sleep Edit button -> Day Sleep Override Modal
    document.querySelectorAll('[data-edit-sleep-plan]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isoDate = btn.getAttribute('data-edit-sleep-plan');
        forms.openDayOverrideModal(isoDate);
      });
    });

    // 9. Partner Status Note buttons
    document.querySelectorAll('[data-edit-status]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const date = btn.getAttribute('data-edit-status');
        const partner = btn.getAttribute('data-partner');
        forms.openStatusModal(date, partner);
      });
    });

    // 10. Alarm Dialog Openers
    document.querySelectorAll('[data-trigger-alarm]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDialog('planner-alarm-dialog');
      });
    });

    document.getElementById('btn-open-alarm-help')?.addEventListener('click', () => {
      openDialog('planner-alarm-dialog');
    });

    // 11. Routine Defaults Openers
    document.getElementById('btn-open-defaults')?.addEventListener('click', () => {
      openDialog('planner-defaults-dialog');
    });

    // 12. Google Calendar Sync Modal Opener
    document.getElementById('btn-open-sync')?.addEventListener('click', () => {
      openDialog('planner-sync-dialog');
    });

    // 13. Copy URL buttons
    document.querySelectorAll('[data-copy-target]').forEach(btn => {
      btn.addEventListener('click', () => {
        const inputId = btn.getAttribute('data-copy-target');
        const input = document.getElementById(inputId);
        if (input) {
          input.select();
          navigator.clipboard.writeText(input.value);
          const origText = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = origText; }, 2000);
        }
      });
    });

    // 14. Direct .ics Download Button
    document.getElementById('btn-download-ics-direct')?.addEventListener('click', () => {
      const ics = buildIcsString({
        settings: store.settings,
        defaults: store.sleepDefaults,
        day_plans: store.dayPlans,
        events: store.events
      });
      downloadIcsFile('andinu-planner.ics', ics);
    });

    // 15. Regenerate Feed Token
    document.getElementById('btn-regen-token')?.addEventListener('click', () => {
      confirmDialog({ title: 'Make a new feed link?', message: 'The old link stops working, so Google Calendar subscriptions need the new one.', confirmLabel: 'Make new link' })
        .then(ok => { if (ok) store.regenerateToken(); });
    });

    // 16. Modal Close Buttons & Backdrop Click Fallback
    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => {
        const dialogId = btn.getAttribute('data-close-dialog');
        closeDialog(dialogId);
      });
    });

    setupDialogBackdropFallback('planner-event-dialog');
    setupDialogBackdropFallback('planner-defaults-dialog');
    setupDialogBackdropFallback('planner-day-override-dialog');
    setupDialogBackdropFallback('planner-status-dialog');
    setupDialogBackdropFallback('planner-sync-dialog');
    setupDialogBackdropFallback('planner-alarm-dialog');
    setupDialogBackdropFallback('planner-delete-recurring-dialog');
  }

  await store.load(state.currentMonday);
  render();

  return () => { };
}
