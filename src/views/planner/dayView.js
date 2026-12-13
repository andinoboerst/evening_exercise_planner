// Day view: all-day strip + 24h timeline with events positioned by time.
import { OWNER_TYPES, parseDateISO, projectEventsForDate, resolveDaySleepPlan } from '../../utils/calendarSync.js';
import { escapeHtml } from '../../utils/escapeHtml.js';
import { renderAllDayEventBar } from './eventCards.js';

const toMin = (t) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + (m || 0); };

// Place timed events on the 24h timeline (minutes from midnight) and lay out overlapping
// events into side-by-side columns. Returns items { ev, start, end, col, cols } sorted by start.
export function layoutTimedEvents(dayEvents) {
  const timed = dayEvents.filter(e => !(e.is_all_day || !e.start_time)).map(ev => {
    const start = Math.min(ev.spanPosition === 'end' ? 0 : toMin(ev.start_time), 1440 - 20);
    let end = ev.spanPosition === 'start' ? 1440 : (ev.end_time ? toMin(ev.end_time) : start + 60);
    // Ends at or before it starts on the same day (e.g. 23:00 – 01:00): runs past midnight
    if (end <= start) end = 1440;
    end = Math.min(Math.max(end, start + 20), 1440); // minimum visible height, never past 24:00
    return { ev, start, end };
  }).sort((a, b) => a.start - b.start || b.end - a.end);

  let cluster = [], clusterEnd = 0;
  const flush = () => {
    const colEnds = [];
    cluster.forEach(item => {
      let c = colEnds.findIndex(e => e <= item.start);
      if (c < 0) { c = colEnds.length; colEnds.push(0); }
      colEnds[c] = item.end;
      item.col = c;
    });
    cluster.forEach(item => { item.cols = colEnds.length; });
    cluster = [];
  };
  timed.forEach(item => {
    if (cluster.length && item.start >= clusterEnd) { flush(); clusterEnd = 0; }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  });
  flush();
  return timed;
}

export function renderDayView({ iso, todayStr, events, dayPlans, sleepDefaults }) {
  const HOUR_PX = 60;
  const dayEvents = projectEventsForDate(events, iso);
  const sleep = resolveDaySleepPlan(iso, dayPlans, sleepDefaults);
  const d = parseDateISO(iso);
  const allDay = dayEvents.filter(e => e.is_all_day || !e.start_time);
  const timed = layoutTimedEvents(dayEvents);

  const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const hourRows = Array.from({ length: 24 }, (_, h) => `
    <div class="dv-hour-row" style="height:${HOUR_PX}px">
      <div class="dv-hour-label">${h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}</div>
      <div class="dv-hour-line" data-add-for-date="${iso}" data-add-hour="${h}"></div>
    </div>`).join('');

  const blocks = timed.map(({ ev, start, end, col, cols }) => {
    const owner = OWNER_TYPES[ev.owner_type] || OWNER_TYPES.together;
    const height = Math.max(((end - start) / 60) * HOUR_PX - 2, 18);
    const widthPct = 100 / cols;
    const overnight = end >= 1440 && !ev.spanPosition && ev.end_time && toMin(ev.end_time) <= start;
    const timeLabel = `${fmt(start)} – ${overnight ? ev.end_time.slice(0, 5) : end >= 1440 ? '24:00' : fmt(end)}`;
    return `
      <div class="dv-event" data-edit-event="${ev.id}" data-event-id="${ev.id}" data-instance-date="${ev.occurrenceStart || iso}"
        role="button" tabindex="0" title="${escapeHtml(ev.title)} (${timeLabel})"
        style="top:${(start / 60) * HOUR_PX + 1}px;height:${height}px;left:calc(${col * widthPct}% + 2px);width:calc(${widthPct}% - 4px);background:${owner.bg};color:${owner.color};border-color:${owner.border}">
        <span class="dv-event-title">${ev.spanPosition === 'middle' || ev.spanPosition === 'end' ? '← ' : ''}${escapeHtml(ev.title)}${ev.spanPosition === 'start' ? ' →' : ''}</span>
        ${height >= 34 ? `<span class="dv-event-time">${timeLabel}</span>` : ''}
        ${height >= 52 && ev.location ? `<span class="dv-event-loc">📍 ${escapeHtml(ev.location)}</span>` : ''}
      </div>`;
  }).join('');

  const isToday = iso === todayStr;
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();

  return `
    <div class="planner-dayview ${isToday ? 'is-today' : ''}">
      <div class="dv-header">
        <div class="dv-header-dow">${d.toLocaleDateString('en-US', { weekday: 'short' })}</div>
        <div class="dv-header-num">${d.getDate()}</div>
        <div class="dv-header-meta">
          <span title="Sleep: ${sleep.locationMeta.label}">${sleep.locationMeta.icon}</span>
          <span title="Bedtime">🌙 ${sleep.bedtime}</span>
          <span title="Wake-up">⏰ ${sleep.wakeTime}</span>
        </div>
        <button class="day-quick-add-btn" data-add-for-date="${iso}" title="Add event"><span>+</span></button>
      </div>
      ${allDay.length ? `
        <div class="dv-allday day-allday-events-strip">
          ${allDay.map(ev => renderAllDayEventBar(ev, ev.occurrenceStart || iso)).join('')}
        </div>` : ''}
      <div class="dv-scroll" id="dv-scroll" data-first-event-min="${timed.length ? timed[0].start : ''}">
        <div class="dv-grid" style="height:${24 * HOUR_PX}px">
          ${hourRows}
          <div class="dv-events">${blocks}</div>
          ${isToday ? `<div class="dv-now" style="top:${(nowMin / 60) * HOUR_PX}px"></div>` : ''}
        </div>
      </div>
    </div>`;
}
