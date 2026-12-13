// Month view: Monday-first grid of up to 6 weeks.
import { OWNER_TYPES, formatDateISO, getMondayOfWeek, projectEventsForDate, resolveDaySleepPlan } from '../../utils/calendarSync.js';
import { escapeHtml } from '../../utils/escapeHtml.js';

export function renderMonthGrid({ currentMonth, todayStr, events, dayPlans, sleepDefaults }) {
  const firstOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
  const gridStart = getMondayOfWeek(firstOfMonth);
  const lastOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
  const weekCount = Math.ceil(((lastOfMonth - gridStart) / 86400000 + 1) / 7);
  const MAX_CHIPS = 3;

  const cells = [];
  for (let i = 0; i < weekCount * 7; i++) {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    const iso = formatDateISO(d);
    const inMonth = d.getMonth() === currentMonth.getMonth();
    const dayEvents = projectEventsForDate(events, iso);
    const sleep = resolveDaySleepPlan(iso, dayPlans, sleepDefaults);

    const chips = dayEvents.slice(0, MAX_CHIPS).map(ev => {
      const owner = OWNER_TYPES[ev.owner_type] || OWNER_TYPES.together;
      const timed = !ev.is_all_day && ev.start_time && ev.spanPosition !== 'end';
      const cont = ev.spanPosition === 'middle' || ev.spanPosition === 'end' ? '← ' : '';
      const more = ev.spanPosition === 'start' || ev.spanPosition === 'middle' ? ' →' : '';
      return `
        <button type="button" class="month-chip" data-month-day="${iso}"
          style="background:${owner.bg};color:${owner.color};border-color:${owner.border}"
          title="${escapeHtml(ev.title)}">
          ${timed ? `<span class="mc-time">${ev.start_time.slice(0, 5)}</span>` : ''}
          <span class="mc-title">${cont}${escapeHtml(ev.title)}${more}</span>
        </button>`;
    }).join('');
    const overflow = dayEvents.length - MAX_CHIPS;

    cells.push(`
      <div class="month-cell ${inMonth ? '' : 'is-outside'} ${iso === todayStr ? 'is-today' : ''}" data-month-day="${iso}" role="button" tabindex="0">
        <div class="month-cell-head">
          <span class="month-cell-num">${d.getDate()}</span>
          <span class="month-cell-sleep" title="Sleep: ${sleep.locationMeta.label}">${sleep.locationMeta.icon}</span>
        </div>
        <div class="month-cell-events">
          ${chips}
          ${overflow > 0 ? `<span class="month-more">+${overflow} more</span>` : ''}
        </div>
      </div>`);
  }

  return `
    <div class="planner-month">
      <div class="month-weekdays">
        ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(n => `<div>${n}</div>`).join('')}
      </div>
      <div class="month-grid" style="grid-template-rows: repeat(${weekCount}, minmax(96px, 1fr))">
        ${cells.join('')}
      </div>
    </div>`;
}
