// Week view: one card per day with partner notes, sleep plan and events.
import { SLEEP_LOCATIONS } from '../../utils/calendarSync.js';
import { escapeHtml } from '../../utils/escapeHtml.js';
import { renderAllDayEventBar, renderEventCard } from './eventCards.js';

export function renderDayColumn(day, todayStr) {
  const sleep = day.sleepPlan;
  const isToday = day.isoDate === todayStr;
  const allDayEvents = day.dayEvents.filter(e => e.is_all_day);
  const timedEvents = day.dayEvents.filter(e => !e.is_all_day);

  return `
    <section class="planner-day-card ${isToday ? 'is-today' : ''}" id="day-card-${day.isoDate}">
      <!-- Day Column Header -->
      <div class="day-card-header">
        <div class="day-header-left">
          <button type="button" class="day-name day-name-link" data-open-day="${day.isoDate}" title="Open day view">${day.fullName}</button>
          <span class="day-date">${day.monthShort} ${day.dayNumber}</span>
          ${isToday ? '<span class="day-today-tag">Today</span>' : ''}
        </div>

        <button class="day-quick-add-btn" data-add-for-date="${day.isoDate}" title="Add event on ${day.shortName}">
          <span>+</span>
        </button>
      </div>


      <!-- Partner Heads-Up Status Note -->
      <div class="day-partner-status-box">
        <button class="partner-status-pill status-me" data-edit-status="${day.isoDate}" data-partner="me" title="Click to update Andi's status">
          <span class="status-indicator-dot dot-green"></span>
          <span class="status-owner-label">Andi:</span>
          <span class="status-text">${sleep.myStatusNote ? escapeHtml(sleep.myStatusNote) : '<span class="status-placeholder">Tap to set note…</span>'}</span>
        </button>

        <button class="partner-status-pill status-her" data-edit-status="${day.isoDate}" data-partner="her" title="Click to update Núria's status">
          <span class="status-indicator-dot dot-blue"></span>
          <span class="status-owner-label">Núria:</span>
          <span class="status-text">${sleep.herStatusNote ? escapeHtml(sleep.herStatusNote) : '<span class="status-placeholder">Tap to set note…</span>'}</span>
        </button>
      </div>

      <!-- Sleep Location & Morning Alarm Card -->
      <div class="day-sleep-card">
        <div class="sleep-card-header">
          <span class="sleep-card-title">Sleep & Alarm</span>
          ${sleep.isCustomOverride ? '<span class="sleep-override-badge" title="Custom override for this date">Override</span>' : '<span class="sleep-default-badge" title="Using recurring routine default">Default</span>'}
        </div>

        <!-- 1-Tap Sleep Location Selector -->
        <div class="sleep-location-selector" role="radiogroup" aria-label="Sleep location for ${day.shortName}">
          ${Object.values(SLEEP_LOCATIONS).map(loc => {
    const isSelected = sleep.locationKey === loc.key;
    return `
              <button 
                type="button"
                class="sleep-loc-pill ${isSelected ? 'selected' : ''}" 
                data-set-sleep-loc="${loc.key}" 
                data-for-date="${day.isoDate}"
                title="${loc.label} (${loc.partner})"
              >
                <span class="loc-icon">${loc.icon}</span>
                <span class="loc-text">${loc.short || loc.label.split(' ')[0]}</span>
              </button>
            `;
  }).join('')}
        </div>

        <!-- Bedtime & Morning Wake-Up Alarms -->
        <div class="sleep-times-row">
          <div class="sleep-time-badge bedtime-badge" title="Planned bedtime">
            <span class="time-icon">🌙</span>
            <span class="time-val">${sleep.bedtime}</span>
          </div>

          ${sleep.hasSeparateAlarms ? `
            <div class="sleep-time-badge separate-alarms-badge" title="Separate alarms">
              <span class="alarm-badge-item badge-green" title="Andi alarm">🌱 ${sleep.myWakeTime || sleep.wakeTime}</span>
              <span class="alarm-badge-item badge-blue" title="Núria alarm">🌊 ${sleep.herWakeTime || sleep.wakeTime}</span>
            </div>
          ` : `
            <div class="sleep-time-badge alarm-badge" title="Morning wake-up alarm">
              <span class="time-icon">⏰</span>
              <span class="time-val">${sleep.wakeTime}</span>
            </div>
          `}

          <button class="sleep-edit-btn" data-edit-sleep-plan="${day.isoDate}" title="Edit bedtime, alarms or location note">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </button>
        </div>

        ${sleep.locationNote ? `
          <div class="sleep-location-custom-note">
            📍 ${escapeHtml(sleep.locationNote)}
          </div>
        ` : ''}

        <!-- Quick Action on Today: Set Phone Alarm -->
        ${isToday ? `
          <button class="btn-set-phone-alarm" data-trigger-alarm="${day.isoDate}" title="Automate tonight's bedtime & morning alarm">
            <span>⏰ Set Phone Alarm</span>
          </button>
        ` : ''}
      </div>

      <!-- All-Day Events Strip (Compact bar below sleep card, at top of day's events) -->
      ${allDayEvents.length > 0 ? `
        <div class="day-allday-events-strip" aria-label="All-day events for ${day.shortName}">
          ${allDayEvents.map(ev => renderAllDayEventBar(ev, ev.occurrenceStart || day.isoDate)).join('')}
        </div>
      ` : ''}

      <!-- Chronological Events List -->
      <div class="day-events-list">
        ${timedEvents.length > 0 ? timedEvents.map(ev => renderEventCard(ev, ev.occurrenceStart || day.isoDate)).join('') : (allDayEvents.length > 0 ? '' : `
          <div class="day-events-empty">
            <span>No events scheduled</span>
            <button class="empty-add-btn" data-add-for-date="${day.isoDate}">+ Add</button>
          </div>
        `)}
      </div>
    </section>
  `;
}

// Mobile Mon–Sun day pill strip (< 768px)
export function renderMobileStrip(dayDataList, hidden) {
  return `
    <nav class="planner-mobile-strip-wrap" aria-label="Day selection strip" ${hidden ? 'style="display:none"' : ''}>
      <div class="planner-mobile-strip">
        ${dayDataList.map(day => {
          const dots = {
            green: day.dayEvents.some(e => e.owner_type === 'me'),
            blue: day.dayEvents.some(e => e.owner_type === 'her'),
            burgundy: day.dayEvents.some(e => e.owner_type === 'together')
          };
          return `
            <button
              class="planner-day-pill ${day.isToday ? 'is-today' : ''}"
              data-jump-day="${day.isoDate}"
              title="${day.fullName}, ${day.monthShort} ${day.dayNumber}"
            >
              <span class="day-pill-letter">${day.letter}</span>
              <span class="day-pill-num">${day.dayNumber}</span>
              <span class="day-pill-sleep-icon" title="Sleep: ${day.sleepPlan.locationMeta.label}">
                ${day.sleepPlan.locationMeta.icon}
              </span>
              <div class="day-pill-dots">
                ${dots.green ? '<span class="dot-green"></span>' : ''}
                ${dots.blue ? '<span class="dot-blue"></span>' : ''}
                ${dots.burgundy ? '<span class="dot-burgundy"></span>' : ''}
              </div>
            </button>
          `;
        }).join('')}
      </div>
    </nav>
  `;
}
