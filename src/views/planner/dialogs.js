// Dialog templates. Rendered with the page; forms.js fills and binds them.
import { SLEEP_LOCATIONS, WEEKDAYS, formatDateISO, resolveDaySleepPlan } from '../../utils/calendarSync.js';
import { DEFAULT_SLEEP_TEMPLATE } from './starterData.js';

// Event Modal Template
export function renderEventDialog() {
  return `
    <dialog id="planner-event-dialog" class="planner-modal" closedby="any" aria-labelledby="event-dialog-title">
      <form id="form-planner-event" method="dialog" class="planner-modal-content">
        <div class="modal-header">
          <h3 id="event-dialog-title" class="modal-title">New Event</h3>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-event-dialog">✕</button>
        </div>

        <div class="modal-body">
          <!-- Event Title -->
          <div class="form-group">
            <label for="event-input-title" class="form-label">Event Title *</label>
            <input type="text" id="event-input-title" class="form-input" placeholder="e.g. Work Dinner, Pilates, Date Night" required />
          </div>

          <!-- Owner Selector (Me / Her / Together) -->
          <div class="form-group">
            <label class="form-label">Who is this for? *</label>
            <div class="owner-radio-group">
              <label class="owner-radio-label owner-together">
                <input type="radio" name="event-owner" value="together" checked />
                <span class="owner-radio-card">
                  <span class="radio-dot dot-burgundy"></span>
                  <span>Together</span>
                </span>
              </label>

              <label class="owner-radio-label owner-me">
                <input type="radio" name="event-owner" value="me" />
                <span class="owner-radio-card">
                  <span class="radio-dot dot-green"></span>
                  <span>Andino</span>
                </span>
              </label>

              <label class="owner-radio-label owner-her">
                <input type="radio" name="event-owner" value="her" />
                <span class="owner-radio-card">
                  <span class="radio-dot dot-blue"></span>
                  <span>Núria</span>
                </span>
              </label>
            </div>
          </div>

          <!-- Date & Time Row -->
          <div class="form-row">
            <div class="form-group flex-1">
              <label for="event-input-date" class="form-label">Date *</label>
              <input type="date" id="event-input-date" class="form-input" required />
            </div>

            <div class="form-group flex-1">
              <label for="event-input-end-date" class="form-label">End Date (Optional)</label>
              <input type="date" id="event-input-end-date" class="form-input" />
            </div>

            <div class="form-group check-group-inline">
              <label class="checkbox-label">
                <input type="checkbox" id="event-input-allday" />
                <span>All Day</span>
              </label>
            </div>
          </div>

          <div class="form-row" id="time-inputs-row">
            <div class="form-group flex-1">
              <label for="event-input-start" class="form-label">Start Time</label>
              <input type="time" id="event-input-start" class="form-input" value="18:30" />
            </div>

            <div class="form-group flex-1">
              <label for="event-input-end" class="form-label">End Time</label>
              <input type="time" id="event-input-end" class="form-input" value="20:00" />
            </div>
          </div>

          <!-- Location & Partner Notes -->
          <div class="form-group">
            <label for="event-input-location" class="form-label">Location (Optional)</label>
            <input type="text" id="event-input-location" class="form-input" placeholder="e.g. Restaurant, Pilates Studio, Living Room" />
          </div>

          <div class="form-group">
            <label for="event-input-notes" class="form-label">Notes for Partner (Optional)</label>
            <textarea id="event-input-notes" class="form-textarea" rows="2" placeholder="e.g. Home by 9:30 PM, don't wait for dinner"></textarea>
          </div>

          <!-- Recurrence Options -->
          <div class="form-group recurrence-section">
            <label for="event-input-recurrence" class="form-label">Recurrence</label>
            <select id="event-input-recurrence" class="form-select">
              <option value="none">One-time event (No repeat)</option>
              <option value="weekly">Repeats Every Week</option>
              <option value="monthly">Repeats Monthly (Same day of month)</option>
              <option value="annually">Repeats Annually (Anniversaries & Birthdays)</option>
            </select>

            <!-- Dynamic recurrence explanation helper -->
            <div id="recurrence-helper-hint" class="recurrence-hint-box" style="display: none;"></div>

            <div id="weekly-days-group" class="weekly-days-picker" style="display: none;">
              <span class="picker-hint">Repeat on:</span>
              <div class="day-check-buttons">
                ${WEEKDAYS.map(w => `
                  <button type="button" class="btn-weekday-toggle" data-recur-day="${w.iso}">
                    ${w.short}
                  </button>
                `).join('')}
              </div>
            </div>

            <div id="recurrence-end-group" class="recurrence-end-picker" style="display: none; margin-top: 10px;">
              <label for="event-input-recur-end" class="form-label">Repeat until (Optional)</label>
              <input type="date" id="event-input-recur-end" class="form-input" />
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-cancel" data-close-dialog="planner-event-dialog">Cancel</button>
          <button type="submit" class="btn-save">Save Event</button>
        </div>
      </form>
    </dialog>
  `;
}

// Weekly Routine Sleep Defaults Modal
export function renderDefaultsDialog(sleepDefaults) {
  return `
    <dialog id="planner-defaults-dialog" class="planner-modal modal-wide" closedby="any" aria-labelledby="defaults-dialog-title">
      <form id="form-planner-defaults" method="dialog" class="planner-modal-content">
        <div class="modal-header">
          <div>
            <h3 id="defaults-dialog-title" class="modal-title">Weekly Sleep & Alarm Template</h3>
            <p class="modal-subtitle">Define your standard Mon–Sun routine. Days without custom overrides automatically follow this.</p>
          </div>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-defaults-dialog">✕</button>
        </div>

        <div class="modal-body defaults-table-body">
          ${WEEKDAYS.map(w => {
    const def = sleepDefaults.find(d => Number(d.day_of_week) === w.iso) || DEFAULT_SLEEP_TEMPLATE[w.iso - 1];
    const loc = def.sleep_location || 'my_place';
    const hasSep = Boolean(def.my_wake_time || def.her_wake_time);

    return `
              <div class="defaults-day-row" data-weekday="${w.iso}">
                <div class="defaults-day-label">
                  <span class="day-full">${w.full}</span>
                </div>

                <div class="defaults-location-select">
                  <select class="form-select select-def-loc" data-day="${w.iso}">
                    <option value="my_place" ${loc === 'my_place' ? 'selected' : ''}>🏠 Andi's Place</option>
                    <option value="her_place" ${loc === 'her_place' ? 'selected' : ''}>🏡 Núria's Place</option>
                    <option value="apart" ${loc === 'apart' ? 'selected' : ''}>↔️ Apart</option>
                    <option value="away" ${loc === 'away' ? 'selected' : ''}>✈️ Away / Trip</option>
                  </select>
                </div>

                <div class="defaults-time-inputs">
                  <label class="time-sublabel">
                    <span>Bedtime</span>
                    <input type="time" class="form-input input-def-bed" data-day="${w.iso}" value="${(def.bedtime || '23:00').slice(0, 5)}" />
                  </label>

                  <label class="time-sublabel">
                    <span>Alarm</span>
                    <input type="time" class="form-input input-def-wake" data-day="${w.iso}" value="${(def.wake_time || '07:30').slice(0, 5)}" />
                  </label>
                </div>

                <div class="defaults-separate-toggle">
                  <label class="checkbox-label">
                    <input type="checkbox" class="check-def-sep" data-day="${w.iso}" ${hasSep ? 'checked' : ''} />
                    <span>Separate Alarms</span>
                  </label>
                  <div class="sep-times-subgroup" id="sep-group-${w.iso}" style="display: ${hasSep ? 'flex' : 'none'};">
                    <label class="time-sublabel">
                      <span class="text-green">🌱 Andi</span>
                      <input type="time" class="form-input input-def-my-wake" data-day="${w.iso}" value="${(def.my_wake_time || def.wake_time || '07:30').slice(0, 5)}" />
                    </label>
                    <label class="time-sublabel">
                      <span class="text-blue">🌊 Núria</span>
                      <input type="time" class="form-input input-def-her-wake" data-day="${w.iso}" value="${(def.her_wake_time || def.wake_time || '07:30').slice(0, 5)}" />
                    </label>
                  </div>
                </div>
              </div>
            `;
  }).join('')}
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-cancel" data-close-dialog="planner-defaults-dialog">Cancel</button>
          <button type="submit" class="btn-save">Save Weekly Template</button>
        </div>
      </form>
    </dialog>
  `;
}

// Day Sleep Override Modal
export function renderDayOverrideDialog() {
  return `
    <dialog id="planner-day-override-dialog" class="planner-modal" closedby="any" aria-labelledby="override-dialog-title">
      <form id="form-planner-day-override" method="dialog" class="planner-modal-content">
        <div class="modal-header">
          <div>
            <h3 id="override-dialog-title" class="modal-title">Sleep & Alarm Override</h3>
            <p id="override-dialog-date" class="modal-subtitle">Friday, Oct 16, 2026</p>
          </div>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-day-override-dialog">✕</button>
        </div>

        <div class="modal-body">
          <!-- Sleep Location -->
          <div class="form-group">
            <label class="form-label">Where are we sleeping tonight?</label>
            <div class="sleep-override-loc-pills">
              ${Object.values(SLEEP_LOCATIONS).map(loc => `
                <button type="button" class="btn-override-loc-pill" data-override-loc="${loc.key}">
                  <span class="loc-icon">${loc.icon}</span>
                  <span>${loc.label}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <!-- Custom Location Note -->
          <div class="form-group">
            <label for="override-input-note" class="form-label">Location Note (e.g., hotel name or traveling note)</label>
            <input type="text" id="override-input-note" class="form-input" placeholder="e.g. Hotel Arts Barcelona, Cabin retreat" />
          </div>

          <!-- Bedtime & Alarm Times -->
          <div class="form-row">
            <div class="form-group flex-1">
              <label for="override-input-bedtime" class="form-label">Target Bedtime</label>
              <input type="time" id="override-input-bedtime" class="form-input" value="23:00" />
            </div>

            <div class="form-group flex-1" id="override-single-alarm-group">
              <label for="override-input-waketime" class="form-label">Morning Alarm</label>
              <input type="time" id="override-input-waketime" class="form-input" value="07:30" />
            </div>
          </div>

          <!-- Separate Alarms Toggle -->
          <div class="form-group">
            <label class="checkbox-label">
              <input type="checkbox" id="override-check-separate-alarms" />
              <span>Separate Alarms for Andi & Núria</span>
            </label>

            <div class="form-row" id="override-separate-alarms-row" style="display: none; margin-top: 10px;">
              <div class="form-group flex-1">
                <label for="override-input-my-alarm" class="form-label text-green">🌱 Andi Alarm</label>
                <input type="time" id="override-input-my-alarm" class="form-input" />
              </div>

              <div class="form-group flex-1">
                <label for="override-input-her-alarm" class="form-label text-blue">🌊 Núria Alarm</label>
                <input type="time" id="override-input-her-alarm" class="form-input" />
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" id="btn-reset-day-override" class="btn-danger-subtle">Reset to Default</button>
          <div class="footer-right-buttons">
            <button type="button" class="btn-cancel" data-close-dialog="planner-day-override-dialog">Cancel</button>
            <button type="submit" class="btn-save">Save Override</button>
          </div>
        </div>
      </form>
    </dialog>
  `;
}

// Partner Status Note Dialog
export function renderStatusDialog() {
  return `
    <dialog id="planner-status-dialog" class="planner-modal" closedby="any" aria-labelledby="status-dialog-title">
      <form id="form-planner-status" method="dialog" class="planner-modal-content">
        <div class="modal-header">
          <div>
            <h3 id="status-dialog-title" class="modal-title">Partner Heads-Up Note</h3>
            <p id="status-dialog-subtitle" class="modal-subtitle">Quick status update</p>
          </div>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-status-dialog">✕</button>
        </div>

        <div class="modal-body">
          <div class="form-group">
            <label for="status-input-text" class="form-label">Today's Heads-Up Note</label>
            <input type="text" id="status-input-text" class="form-input" placeholder="e.g. WFH today, Long day at uni, Free after 5pm" maxlength="80" required />
          </div>

          <!-- Quick Suggestions -->
          <div class="status-suggestions">
            <span class="sugg-hint">Quick tap:</span>
            <div class="sugg-pills">
              <button type="button" class="btn-sugg" data-sugg="WFH today 💻">WFH today 💻</button>
              <button type="button" class="btn-sugg" data-sugg="Office day 🏢">Office day 🏢</button>
              <button type="button" class="btn-sugg" data-sugg="Late meeting • home by 8pm">Late meeting • 8pm</button>
              <button type="button" class="btn-sugg" data-sugg="Free after 5pm ✨">Free after 5pm ✨</button>
              <button type="button" class="btn-sugg" data-sugg="Gym after work 🧗">Gym after work 🧗</button>
              <button type="button" class="btn-sugg" data-sugg="Don't wait for dinner 🍽️">Don't wait for dinner</button>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" id="btn-clear-status" class="btn-danger-subtle">Clear Status</button>
          <div class="footer-right-buttons">
            <button type="button" class="btn-cancel" data-close-dialog="planner-status-dialog">Cancel</button>
            <button type="submit" class="btn-save">Save Note</button>
          </div>
        </div>
      </form>
    </dialog>
  `;
}

// 1-Way Google Calendar Sync Modal
export function renderSyncDialog(icsFeedUrl, webcalFeedUrl, gcalSubscribeUrl) {
  return `
    <dialog id="planner-sync-dialog" class="planner-modal" closedby="any" aria-labelledby="sync-dialog-title">
      <div class="planner-modal-content">
        <div class="modal-header">
          <div>
            <h3 id="sync-dialog-title" class="modal-title">Google Calendar 1-Way Sync</h3>
            <p class="modal-subtitle">Strict Outbound Subscription</p>
          </div>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-sync-dialog">✕</button>
        </div>

        <div class="modal-body">
          <div class="sync-guardrail-banner">
            <span class="guardrail-icon">🔒</span>
            <p><strong>Strictly One-Way Outbound Sync:</strong> AndiNú publishes your couple schedule to Google Calendar. We <strong>NEVER</strong> read, pull, or access your personal calendar entries.</p>
          </div>

          <!-- 1-Click Subscribe -->
          <div class="sync-action-box">
            <a href="${gcalSubscribeUrl}" target="_blank" rel="noopener noreferrer" class="btn-primary-sync">
              <span>📅 1-Click Subscribe in Google Calendar</span>
            </a>
            <p class="sync-box-hint">Google Calendar will automatically sync events, sleep locations, and bedtime alarms.</p>
          </div>

          <!-- Copyable Feed URLs -->
          <div class="sync-url-box">
            <label class="form-label">Live Calendar Feed URL (iCal / Webcal)</label>
            <div class="copy-url-row">
              <input type="text" id="sync-input-webcal" class="form-input readonly-input" value="${webcalFeedUrl}" readonly />
              <button type="button" class="btn-copy-url" data-copy-target="sync-input-webcal">Copy</button>
            </div>
          </div>

          <div class="sync-url-box">
            <label class="form-label">HTTPS iCal URL (Alternative)</label>
            <div class="copy-url-row">
              <input type="text" id="sync-input-https" class="form-input readonly-input" value="${icsFeedUrl}" readonly />
              <button type="button" class="btn-copy-url" data-copy-target="sync-input-https">Copy</button>
            </div>
          </div>

          <!-- Download Button -->
          <div class="sync-download-row">
            <button type="button" id="btn-download-ics-direct" class="btn-secondary-sync">
              <span>⬇️ Download .ics File Directly</span>
            </button>
          </div>

          <!-- Setup Instructions -->
          <div class="sync-instructions-accordion">
            <details>
              <summary>How to add to Google Calendar manually</summary>
              <ol>
                <li>Open <a href="https://calendar.google.com" target="_blank" rel="noopener">Google Calendar on desktop</a>.</li>
                <li>On the left sidebar, next to <strong>"Other calendars"</strong>, click <strong>+</strong> then <strong>"From URL"</strong>.</li>
                <li>Paste the copied URL above and click <strong>"Add calendar"</strong>.</li>
              </ol>
            </details>

            <details>
              <summary>How to add to Apple Calendar (iPhone, Mac)</summary>
              <ol>
                <li>On iPhone: Go to <strong>Settings</strong> > <strong>Calendar</strong> > <strong>Accounts</strong> > <strong>Add Account</strong> > <strong>Other</strong> > <strong>Add Subscribed Calendar</strong>.</li>
                <li>Paste the copied URL and tap <strong>Next</strong>.</li>
              </ol>
            </details>
          </div>

          <div class="sync-danger-zone">
            <button type="button" id="btn-regen-token" class="btn-danger-subtle">
              <span>🔄 Regenerate Secret Feed URL</span>
            </button>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-cancel" data-close-dialog="planner-sync-dialog">Done</button>
        </div>
      </div>
    </dialog>
  `;
}

// Phone Alarm Helper Modal
export function renderAlarmDialog(feedToken, dayPlans, sleepDefaults) {
  const todayStr = formatDateISO(new Date());
  const sleep = resolveDaySleepPlan(todayStr, dayPlans, sleepDefaults);
  const origin = window.location.origin;

  const meAlarmUrl = `${origin}/api/planner/alarm?user=me&token=${feedToken}`;
  const herAlarmUrl = `${origin}/api/planner/alarm?user=her&token=${feedToken}`;

  return `
    <dialog id="planner-alarm-dialog" class="planner-modal" closedby="any" aria-labelledby="alarm-dialog-title">
      <div class="planner-modal-content">
        <div class="modal-header">
          <div>
            <h3 id="alarm-dialog-title" class="modal-title">Tonight's Alarm Automation</h3>
            <p class="modal-subtitle">Automatic alarm sync for iOS Shortcuts & Android Routines</p>
          </div>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-alarm-dialog">✕</button>
        </div>

        <div class="modal-body">
          <!-- Tonight's Summary -->
          <div class="alarm-summary-card">
            <div class="summary-line">
              <span class="summary-label">Tonight's Sleep Location:</span>
              <span class="summary-val">${sleep.locationMeta.icon} ${sleep.locationMeta.label}</span>
            </div>
            <div class="summary-line">
              <span class="summary-label">Target Bedtime:</span>
              <span class="summary-val">🌙 ${sleep.bedtime}</span>
            </div>
            <div class="summary-line">
              <span class="summary-label">Morning Alarm:</span>
              <span class="summary-val">⏰ ${sleep.wakeTime}</span>
            </div>
            ${sleep.hasSeparateAlarms ? `
              <div class="summary-separate-line">
                <span class="text-green">🌱 Andi: ${sleep.myWakeTime || sleep.wakeTime}</span>
                <span class="text-blue">🌊 Núria: ${sleep.herWakeTime || sleep.wakeTime}</span>
              </div>
            ` : ''}
          </div>

          <!-- Shortcut API URLs -->
          <div class="form-group">
            <label class="form-label">Andino's Alarm Endpoint (JSON):</label>
            <div class="copy-url-row">
              <input type="text" id="alarm-url-me" class="form-input readonly-input" value="${meAlarmUrl}" readonly />
              <button type="button" class="btn-copy-url" data-copy-target="alarm-url-me">Copy</button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Núria's Alarm Endpoint (JSON):</label>
            <div class="copy-url-row">
              <input type="text" id="alarm-url-her" class="form-input readonly-input" value="${herAlarmUrl}" readonly />
              <button type="button" class="btn-copy-url" data-copy-target="alarm-url-her">Copy</button>
            </div>
          </div>

          <!-- iOS Shortcuts Tip -->
          <div class="alarm-instructions-box">
            <h4>📱 How to automate on iPhone:</h4>
            <p>In the Apple <strong>Shortcuts</strong> app, create a personal automation triggered every night at 22:00 that runs:</p>
            <code>Get Contents of URL &gt; Parse JSON &gt; Set Alarm for wake_time</code>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn-cancel" data-close-dialog="planner-alarm-dialog">Close</button>
        </div>
      </div>
    </dialog>
  `;
}

// Delete Recurring Event Confirmation Dialog
export function renderDeleteRecurringDialog() {
  return `
    <dialog id="planner-delete-recurring-dialog" class="planner-modal" closedby="any" aria-labelledby="del-recur-title">
      <div class="planner-modal-content">
        <div class="modal-header">
          <h3 id="del-recur-title" class="modal-title">Delete Recurring Event</h3>
          <button type="button" class="modal-close-btn" data-close-dialog="planner-delete-recurring-dialog">✕</button>
        </div>

        <div class="modal-body">
          <p>This is a recurring event. Would you like to delete only this specific day's occurrence, or stop all future occurrences?</p>
        </div>

        <div class="modal-footer flex-col">
          <button type="button" id="btn-delete-only-this-day" class="btn-modal-action">
            <span>Delete only this day</span>
          </button>
          <button type="button" id="btn-delete-all-future" class="btn-modal-action btn-danger-action">
            <span>Delete all future occurrences</span>
          </button>
          <button type="button" class="btn-cancel" data-close-dialog="planner-delete-recurring-dialog">Cancel</button>
        </div>
      </div>
    </dialog>
  `;
}
