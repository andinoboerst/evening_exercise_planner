// Event chips used by the week and day views.
import { OWNER_TYPES, parseDateISO, createGoogleCalendarLink } from '../../utils/calendarSync.js';
import { escapeHtml } from '../../utils/escapeHtml.js';

export function formatShortDate(iso) {
  return parseDateISO(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Render an All-Day Event Bar (Google Calendar Top Bar style)
export function renderAllDayEventBar(ev, instanceDate) {
  const owner = OWNER_TYPES[ev.owner_type] || OWNER_TYPES.together;
  const gcalUrl = createGoogleCalendarLink(ev, instanceDate);
  const isRecurring = Boolean(ev.recurrence_type && ev.recurrence_type !== 'none');

  let recurIcon = '';
  let recurTitle = '';
  if (ev.recurrence_type === 'annually') {
    recurIcon = '🎉';
    recurTitle = 'Repeats annually (Anniversary / Birthday)';
  } else if (ev.recurrence_type === 'monthly') {
    recurIcon = '📅';
    recurTitle = 'Repeats monthly';
  } else if (ev.recurrence_type === 'weekly') {
    recurIcon = '↻';
    recurTitle = 'Repeats weekly';
  }

  const spanNote = ev.end_date && ev.end_date > ev.event_date
    ? ` • ${formatShortDate(ev.occurrenceStart || ev.event_date)} → ${formatShortDate(ev.occurrenceEnd || ev.end_date)}`
    : '';
  let tooltip = `${ev.title} (All Day${spanNote} • ${owner.tag})`;
  if (recurTitle) tooltip += ` — ${recurTitle}`;
  if (ev.location) tooltip += ` • 📍 ${ev.location}`;
  if (ev.notes) tooltip += ` • 💬 ${ev.notes}`;

  return `
    <div 
      class="planner-allday-bar ${owner.badgeClass}" 
      data-edit-event="${ev.id}" 
      data-event-id="${ev.id}" 
      data-instance-date="${instanceDate}"
      role="button"
      tabindex="0"
      title="${escapeHtml(tooltip)}"
    >
      <div class="allday-bar-content">
        ${recurIcon ? `<span class="allday-recur-badge" title="${recurTitle}">${recurIcon}</span>` : ''}
        <span class="allday-owner-tag">${owner.tag}</span>
        ${ev.spanPosition ? '<span class="allday-recur-badge" title="Multi-day event">↔</span>' : ''}
        <span class="allday-bar-title">${escapeHtml(ev.title)}</span>
        ${ev.location ? `<span class="allday-location-pin" title="${escapeHtml(ev.location)}">📍</span>` : ''}
      </div>

      <div class="allday-bar-actions">
        <a href="${gcalUrl}" target="_blank" rel="noopener noreferrer" class="btn-allday-action btn-allday-gcal" title="Open in Google Calendar" onclick="event.stopPropagation()">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
        <button type="button" class="btn-allday-action btn-allday-delete" data-delete-event="${ev.id}" data-instance-date="${instanceDate}" data-is-recurring="${isRecurring}" title="Delete event" onclick="event.stopPropagation()">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    </div>
  `;
}

// Render an Event Card with Couple Color Coding
export function renderEventCard(ev, instanceDate) {
  const owner = OWNER_TYPES[ev.owner_type] || OWNER_TYPES.together;
  const gcalUrl = createGoogleCalendarLink(ev, instanceDate);
  const isRecurring = Boolean(ev.recurrence_type && ev.recurrence_type !== 'none');

  let recurBadge = '';
  if (ev.recurrence_type === 'weekly') {
    recurBadge = '<span class="event-recurring-badge" title="Repeats weekly">↻ Weekly</span>';
  } else if (ev.recurrence_type === 'monthly') {
    recurBadge = '<span class="event-recurring-badge" title="Repeats monthly">↻ Monthly</span>';
  } else if (ev.recurrence_type === 'annually') {
    recurBadge = '<span class="event-recurring-badge" title="Repeats annually (Anniversary / Birthday)">🎉 Annual</span>';
  }

  let timeLabel = 'All Day';
  if (ev.spanPosition === 'start') {
    timeLabel = ev.is_all_day || !ev.start_time ? 'All Day' : `From ${ev.start_time.slice(0, 5)}`;
    timeLabel += ` → ${formatShortDate(ev.occurrenceEnd || ev.end_date)}`;
  } else if (ev.spanPosition === 'end') {
    timeLabel = ev.is_all_day || !ev.end_time ? 'Ends today' : `Until ${ev.end_time.slice(0, 5)}`;
  } else if (!ev.is_all_day && ev.start_time) {
    timeLabel = ev.start_time.slice(0, 5);
    if (ev.end_time) timeLabel += ` – ${ev.end_time.slice(0, 5)}`;
  }

  return `
    <article class="planner-event-card ${owner.badgeClass}" data-event-id="${ev.id}" data-instance-date="${instanceDate}">
      <div class="event-card-top">
        <span class="event-owner-badge">${owner.tag}</span>
        <span class="event-time-badge">${timeLabel}</span>
        ${recurBadge}
      </div>

      <h4 class="event-title">${escapeHtml(ev.title)}</h4>

      ${ev.location ? `
        <div class="event-meta-line event-location">
          <span class="meta-icon">📍</span>
          <span>${escapeHtml(ev.location)}</span>
        </div>
      ` : ''}

      ${ev.notes ? `
        <div class="event-meta-line event-notes">
          <span class="meta-icon">💬</span>
          <span>${escapeHtml(ev.notes)}</span>
        </div>
      ` : ''}

      <!-- Card Outbound & Edit Actions -->
      <div class="event-actions-row">
        <a href="${gcalUrl}" target="_blank" rel="noopener noreferrer" class="btn-event-gcal" title="Open and push into Google Calendar">
          <span>GCal ↗</span>
        </a>

        <button class="btn-event-edit" data-edit-event="${ev.id}" title="Edit event">
          <span>✏️</span>
        </button>

        <button class="btn-event-delete" data-delete-event="${ev.id}" data-instance-date="${instanceDate}" data-is-recurring="${isRecurring}" title="Delete event">
          <span>🗑️</span>
        </button>
      </div>
    </article>
  `;
}
