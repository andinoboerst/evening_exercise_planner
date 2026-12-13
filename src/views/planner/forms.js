// Event, sleep template, day override and partner note forms: fill the dialogs and handle submits.
import { WEEKDAYS, parseDateISO, resolveDaySleepPlan } from '../../utils/calendarSync.js';
import { generateUUID } from '../../services/supabase.js';
import { openDialog, closeDialog } from './dialogHelpers.js';

export function createForms(store) {
  let editingEvent = null; // null for new, object for edit
  let editingDayPlan = null;
  let statusEditTarget = { date: null, partner: 'me' };

  function getOrdinalSuffix(n) {
    const j = n % 10, k = n % 100;
    if (j === 1 && k !== 11) return 'st';
    if (j === 2 && k !== 12) return 'nd';
    if (j === 3 && k !== 13) return 'rd';
    return 'th';
  }

  function updateRecurrenceUI() {
    const recurSelect = document.getElementById('event-input-recurrence');
    const weeklyGroup = document.getElementById('weekly-days-group');
    const recurEndGroup = document.getElementById('recurrence-end-group');
    const hintBox = document.getElementById('recurrence-helper-hint');
    const dateVal = document.getElementById('event-input-date')?.value;
    if (!recurSelect) return;

    const val = recurSelect.value;
    const isRecurring = val !== 'none';

    if (weeklyGroup) weeklyGroup.style.display = val === 'weekly' ? 'block' : 'none';
    if (recurEndGroup) recurEndGroup.style.display = isRecurring ? 'block' : 'none';

    if (hintBox) {
      if (val === 'none') {
        hintBox.style.display = 'none';
        hintBox.textContent = '';
      } else if (val === 'weekly') {
        hintBox.style.display = 'block';
        hintBox.innerHTML = '✨ <strong>Weekly:</strong> Repeats on the selected days every week.';
      } else if (val === 'monthly') {
        hintBox.style.display = 'block';
        let dayOfMonth = 'this day';
        if (dateVal) {
          const d = parseDateISO(dateVal);
          dayOfMonth = `the ${d.getDate()}${getOrdinalSuffix(d.getDate())}`;
        }
        hintBox.innerHTML = `📅 <strong>Monthly:</strong> Repeats on ${dayOfMonth} of every month.`;
      } else if (val === 'annually') {
        hintBox.style.display = 'block';
        let dateText = 'this date';
        if (dateVal) {
          const d = parseDateISO(dateVal);
          dateText = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }
        hintBox.innerHTML = `🎉 <strong>Annual / Anniversary:</strong> Repeats every year on ${dateText}. Ideal for anniversaries, birthdays & annual traditions.`;
      }
    }
  }

  // Event Modal Setup & Binding
  function openEventModalForDate(isoDate) {
    editingEvent = null;
  
    const titleEl = document.getElementById('event-dialog-title');
    if (titleEl) titleEl.textContent = 'Add Event';

    const inputTitle = document.getElementById('event-input-title');
    if (inputTitle) inputTitle.value = '';

    const inputDate = document.getElementById('event-input-date');
    if (inputDate) inputDate.value = isoDate;

    const inputEndDate = document.getElementById('event-input-end-date');
    if (inputEndDate) inputEndDate.value = '';

    const inputAllDay = document.getElementById('event-input-allday');
    if (inputAllDay) inputAllDay.checked = false;

    const timeRow = document.getElementById('time-inputs-row');
    if (timeRow) timeRow.style.display = 'flex';

    const inputStart = document.getElementById('event-input-start');
    if (inputStart) inputStart.value = '18:30';

    const inputEnd = document.getElementById('event-input-end');
    if (inputEnd) inputEnd.value = '20:00';

    const inputLoc = document.getElementById('event-input-location');
    if (inputLoc) inputLoc.value = '';

    const inputNotes = document.getElementById('event-input-notes');
    if (inputNotes) inputNotes.value = '';

    const inputRecur = document.getElementById('event-input-recurrence');
    if (inputRecur) inputRecur.value = 'none';

    const inputRecurEnd = document.getElementById('event-input-recur-end');
    if (inputRecurEnd) inputRecurEnd.value = '';

    document.querySelectorAll('.btn-weekday-toggle').forEach(b => b.classList.remove('active'));

    const radioTogether = document.querySelector('input[name="event-owner"][value="together"]');
    if (radioTogether) radioTogether.checked = true;

    updateRecurrenceUI();
    openDialog('planner-event-dialog');
  }

  function openEventModalForEdit(ev) {
    editingEvent = ev;

    const titleEl = document.getElementById('event-dialog-title');
    if (titleEl) titleEl.textContent = 'Edit Event';

    const inputTitle = document.getElementById('event-input-title');
    if (inputTitle) inputTitle.value = ev.title || '';

    const inputDate = document.getElementById('event-input-date');
    if (inputDate) inputDate.value = ev.event_date;

    const inputEndDate = document.getElementById('event-input-end-date');
    if (inputEndDate) inputEndDate.value = ev.end_date || '';

    const inputAllDay = document.getElementById('event-input-allday');
    if (inputAllDay) inputAllDay.checked = Boolean(ev.is_all_day);

    const timeRow = document.getElementById('time-inputs-row');
    if (timeRow) timeRow.style.display = ev.is_all_day ? 'none' : 'flex';

    const inputStart = document.getElementById('event-input-start');
    if (inputStart) inputStart.value = (ev.start_time || '18:30').slice(0, 5);

    const inputEnd = document.getElementById('event-input-end');
    if (inputEnd) inputEnd.value = (ev.end_time || '20:00').slice(0, 5);

    const inputLoc = document.getElementById('event-input-location');
    if (inputLoc) inputLoc.value = ev.location || '';

    const inputNotes = document.getElementById('event-input-notes');
    if (inputNotes) inputNotes.value = ev.notes || '';

    const inputRecur = document.getElementById('event-input-recurrence');
    if (inputRecur) inputRecur.value = ev.recurrence_type || 'none';

    document.querySelectorAll('.btn-weekday-toggle').forEach(b => {
      const dayNum = Number(b.getAttribute('data-recur-day'));
      if (Array.isArray(ev.recurrence_days) && ev.recurrence_days.includes(dayNum)) {
        b.classList.add('active');
      } else {
        b.classList.remove('active');
      }
    });

    const inputRecurEnd = document.getElementById('event-input-recur-end');
    if (inputRecurEnd) inputRecurEnd.value = ev.recurrence_end_date || '';

    const ownerRadio = document.querySelector(`input[name="event-owner"][value="${ev.owner_type || 'together'}"]`);
    if (ownerRadio) ownerRadio.checked = true;

    updateRecurrenceUI();
    openDialog('planner-event-dialog');
  }

  function bindEventForm() {
    const form = document.getElementById('form-planner-event');
    if (!form) return;

    // Toggle all-day
    const checkAllDay = document.getElementById('event-input-allday');
    const timeRow = document.getElementById('time-inputs-row');
    checkAllDay?.addEventListener('change', () => {
      if (timeRow) timeRow.style.display = checkAllDay.checked ? 'none' : 'flex';
    });

    // Toggle recurrence select and date change
    const recurSelect = document.getElementById('event-input-recurrence');
    const dateInput = document.getElementById('event-input-date');
    recurSelect?.addEventListener('change', () => {
      updateRecurrenceUI();
      if (recurSelect.value === 'weekly') {
        const hasAny = document.querySelector('.btn-weekday-toggle.active');
        if (!hasAny) {
          const dateVal = dateInput?.value;
          if (dateVal) {
            const d = parseDateISO(dateVal).getDay();
            const isoD = d === 0 ? 7 : d;
            document.querySelector(`.btn-weekday-toggle[data-recur-day="${isoD}"]`)?.classList.add('active');
          }
        }
      }
    });

    const endDateInput = document.getElementById('event-input-end-date');
    dateInput?.addEventListener('change', () => {
      updateRecurrenceUI();
      if (endDateInput) {
        endDateInput.min = dateInput.value;
        if (endDateInput.value && endDateInput.value < dateInput.value) endDateInput.value = dateInput.value;
      }
    });


    // Weekday toggle buttons
    document.querySelectorAll('.btn-weekday-toggle').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        btn.classList.toggle('active');
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const title = document.getElementById('event-input-title')?.value.trim();
      const ownerType = document.querySelector('input[name="event-owner"]:checked')?.value || 'together';
      const eventDate = document.getElementById('event-input-date')?.value;
      const endDateVal = document.getElementById('event-input-end-date')?.value;
      const isAllDay = document.getElementById('event-input-allday')?.checked || false;
      const startTime = isAllDay ? null : (document.getElementById('event-input-start')?.value || '18:30');
      const endTime = isAllDay ? null : (document.getElementById('event-input-end')?.value || '20:00');
      const location = document.getElementById('event-input-location')?.value.trim();
      const notes = document.getElementById('event-input-notes')?.value.trim();
      const isMultiDay = Boolean(endDateVal && endDateVal > eventDate);
      const recurrenceType = document.getElementById('event-input-recurrence')?.value || 'none';

      let recurrenceDays = [];
      let recurrenceEndDate = null;
      if (recurrenceType === 'weekly') {
        document.querySelectorAll('.btn-weekday-toggle.active').forEach(b => {
          recurrenceDays.push(Number(b.getAttribute('data-recur-day')));
        });
      }
      if (recurrenceType !== 'none') {
        const recurEndVal = document.getElementById('event-input-recur-end')?.value;
        if (recurEndVal) recurrenceEndDate = recurEndVal;
      }

      const eventData = {
        id: editingEvent?.id,
        title,
        owner_type: ownerType,
        event_date: eventDate,
        end_date: isMultiDay ? endDateVal : null,
        is_all_day: isAllDay,
        start_time: startTime,
        end_time: endTime,
        location,
        notes,
        recurrence_type: recurrenceType,
        recurrence_days: recurrenceDays,
        recurrence_end_date: recurrenceEndDate,
        excluded_dates: editingEvent?.excluded_dates || []
      };

      await store.saveEvent(eventData);
      closeDialog('planner-event-dialog');
    });
  }

  // Defaults Form Binding
  function bindDefaultsForm() {
    const form = document.getElementById('form-planner-defaults');
    if (!form) return;

    // Toggle separate alarms checkboxes in defaults
    document.querySelectorAll('.check-def-sep').forEach(check => {
      check.addEventListener('change', () => {
        const day = check.getAttribute('data-day');
        const sepGroup = document.getElementById(`sep-group-${day}`);
        if (sepGroup) sepGroup.style.display = check.checked ? 'flex' : 'none';
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const newDefaults = WEEKDAYS.map(w => {
        const loc = document.querySelector(`.select-def-loc[data-day="${w.iso}"]`)?.value || 'my_place';
        const bedtime = document.querySelector(`.input-def-bed[data-day="${w.iso}"]`)?.value || '23:00';
        const wakeTime = document.querySelector(`.input-def-wake[data-day="${w.iso}"]`)?.value || '07:30';
        const isSep = document.querySelector(`.check-def-sep[data-day="${w.iso}"]`)?.checked || false;

        let myWake = null;
        let herWake = null;
        if (isSep) {
          myWake = document.querySelector(`.input-def-my-wake[data-day="${w.iso}"]`)?.value || wakeTime;
          herWake = document.querySelector(`.input-def-her-wake[data-day="${w.iso}"]`)?.value || wakeTime;
        }

        const existing = store.sleepDefaults.find(d => Number(d.day_of_week) === w.iso);
        return {
          id: existing?.id || generateUUID(),
          household_id: store.settings.household_id,
          day_of_week: w.iso,
          sleep_location: loc,
          bedtime: bedtime + ':00',
          wake_time: wakeTime + ':00',
          my_wake_time: myWake ? myWake + ':00' : null,
          her_wake_time: herWake ? herWake + ':00' : null,
          updated_at: new Date().toISOString()
        };
      });

      await store.saveSleepDefaults(newDefaults);
      closeDialog('planner-defaults-dialog');
    });
  }

  // Day Override Modal Setup & Binding
  function openDayOverrideModal(isoDate) {
    editingDayPlan = isoDate;
    const plan = resolveDaySleepPlan(isoDate, store.dayPlans, store.sleepDefaults);
    const dateObj = parseDateISO(isoDate);

    const subTitle = document.getElementById('override-dialog-date');
    if (subTitle) {
      subTitle.textContent = `${dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}`;
    }

    // Set location buttons
    document.querySelectorAll('.btn-override-loc-pill').forEach(btn => {
      const key = btn.getAttribute('data-override-loc');
      if (key === plan.locationKey) {
        btn.classList.add('selected');
      } else {
        btn.classList.remove('selected');
      }
    });

    const noteInput = document.getElementById('override-input-note');
    if (noteInput) noteInput.value = plan.locationNote || '';

    const bedInput = document.getElementById('override-input-bedtime');
    if (bedInput) bedInput.value = plan.bedtime;

    const wakeInput = document.getElementById('override-input-waketime');
    if (wakeInput) wakeInput.value = plan.wakeTime;

    const checkSep = document.getElementById('override-check-separate-alarms');
    const sepRow = document.getElementById('override-separate-alarms-row');
    const singleAlarmGroup = document.getElementById('override-single-alarm-group');
    if (checkSep) {
      checkSep.checked = plan.hasSeparateAlarms;
      if (sepRow) sepRow.style.display = plan.hasSeparateAlarms ? 'flex' : 'none';
      if (singleAlarmGroup) singleAlarmGroup.style.display = plan.hasSeparateAlarms ? 'none' : 'block';
    }

    const myAlarmInput = document.getElementById('override-input-my-alarm');
    if (myAlarmInput) myAlarmInput.value = plan.myWakeTime || plan.wakeTime;

    const herAlarmInput = document.getElementById('override-input-her-alarm');
    if (herAlarmInput) herAlarmInput.value = plan.herWakeTime || plan.wakeTime;

    openDialog('planner-day-override-dialog');
  }

  function bindOverrideForm() {
    const form = document.getElementById('form-planner-day-override');
    if (!form) return;

    // Location pills
    document.querySelectorAll('.btn-override-loc-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.btn-override-loc-pill').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Separate alarms checkbox
    const checkSep = document.getElementById('override-check-separate-alarms');
    const sepRow = document.getElementById('override-separate-alarms-row');
    const singleAlarmGroup = document.getElementById('override-single-alarm-group');
    checkSep?.addEventListener('change', () => {
      if (sepRow) sepRow.style.display = checkSep.checked ? 'flex' : 'none';
      if (singleAlarmGroup) singleAlarmGroup.style.display = checkSep.checked ? 'none' : 'block';
    });

    // Reset button
    document.getElementById('btn-reset-day-override')?.addEventListener('click', async () => {
      if (editingDayPlan) {
        await store.resetDayOverride(editingDayPlan);
        closeDialog('planner-day-override-dialog');
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!editingDayPlan) return;

      const selectedLoc = document.querySelector('.btn-override-loc-pill.selected')?.getAttribute('data-override-loc') || 'my_place';
      const locNote = document.getElementById('override-input-note')?.value.trim();
      const bedtime = document.getElementById('override-input-bedtime')?.value || '23:00';
      const wakeTime = document.getElementById('override-input-waketime')?.value || '07:30';
      const isSep = document.getElementById('override-check-separate-alarms')?.checked || false;

      let myWake = null;
      let herWake = null;
      if (isSep) {
        myWake = document.getElementById('override-input-my-alarm')?.value || wakeTime;
        herWake = document.getElementById('override-input-her-alarm')?.value || wakeTime;
      }

      await store.saveDayOverride(editingDayPlan, {
        sleep_location: selectedLoc,
        location_note: locNote,
        bedtime: bedtime + ':00',
        wake_time: wakeTime + ':00',
        my_wake_time: myWake ? myWake + ':00' : null,
        her_wake_time: herWake ? herWake + ':00' : null
      });

      closeDialog('planner-day-override-dialog');
    });
  }

  // Status Note Modal Setup & Binding
  function openStatusModal(date, partner) {
    statusEditTarget = { date, partner };
    const dateObj = parseDateISO(date);
    const plan = resolveDaySleepPlan(date, store.dayPlans, store.sleepDefaults);

    const partnerLabel = partner === 'me' ? 'Andi' : 'Núria';
    const title = document.getElementById('status-dialog-title');
    if (title) title.textContent = `${partnerLabel}'s Heads-Up Note`;

    const sub = document.getElementById('status-dialog-subtitle');
    if (sub) {
      sub.textContent = `${dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}`;
    }

    const input = document.getElementById('status-input-text');
    if (input) {
      input.value = partner === 'me' ? plan.myStatusNote : plan.herStatusNote;
      setTimeout(() => input.focus(), 100);
    }

    openDialog('planner-status-dialog');
  }

  function bindStatusForm() {
    const form = document.getElementById('form-planner-status');
    if (!form) return;

    // Quick suggestion buttons
    document.querySelectorAll('.btn-sugg').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-sugg');
        const input = document.getElementById('status-input-text');
        if (input && text) {
          input.value = text;
        }
      });
    });

    // Clear status button
    document.getElementById('btn-clear-status')?.addEventListener('click', async () => {
      if (!statusEditTarget.date) return;
      const field = statusEditTarget.partner === 'me' ? 'my_status_note' : 'her_status_note';
      await store.saveDayOverride(statusEditTarget.date, { [field]: null });
      closeDialog('planner-status-dialog');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!statusEditTarget.date) return;

      const text = document.getElementById('status-input-text')?.value.trim();
      const field = statusEditTarget.partner === 'me' ? 'my_status_note' : 'her_status_note';
      await store.saveDayOverride(statusEditTarget.date, { [field]: text || null });
      closeDialog('planner-status-dialog');
    });
  }

  function bindForms() {
    bindEventForm();
    bindDefaultsForm();
    bindOverrideForm();
    bindStatusForm();
  }

  return { openEventModalForDate, openEventModalForEdit, openDayOverrideModal, openStatusModal, bindForms };
}
