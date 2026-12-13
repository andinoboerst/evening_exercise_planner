// Builds the planner's iCalendar (.ics) feed. Shared by the live feed (api/planner/ics.js)
// and the "Download .ics" button, so both export exactly the same calendar.
// Input is the shape returned by the get_planner_feed_data RPC: { settings, defaults, day_plans, events }.

function escapeICalText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

const pad2 = (n) => String(n).padStart(2, '0');

// Floating local time (no Z / TZID): calendar clients show it at the same wall-clock
// time wherever they are. The serverless host runs in UTC, so never go through UTC getters.
function toICalLocalDateTime(dateObj, timeStr = '00:00:00') {
  const [h = 0, m = 0, s = 0] = String(timeStr).split(':').map(Number);
  const d = new Date(dateObj);
  d.setHours(h, m, s, 0);
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

// DTSTAMP must be UTC
function toICalUtcStamp(d) {
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

// RFC 5545: lines longer than 75 octets must be folded
function foldLine(line) {
  if (line.length <= 73) return line;
  const parts = [];
  let rest = line;
  parts.push(rest.slice(0, 73));
  rest = rest.slice(73);
  while (rest.length > 0) {
    parts.push(' ' + rest.slice(0, 72));
    rest = rest.slice(72);
  }
  return parts.join('\r\n');
}

function toICalDateOnly(dateStr) {
  return dateStr.replace(/-/g, '');
}

// UNTIL must match DTSTART's value type (DATE for all-day, floating DATE-TIME otherwise)
function untilClause(ev) {
  const d = toICalDateOnly(ev.recurrence_end_date);
  return ev.is_all_day ? `;UNTIL=${d}` : `;UNTIL=${d}T235959`;
}

// EXDATE must use the same value type as DTSTART, otherwise clients ignore the exclusion
function exdateLine(ev) {
  if (ev.is_all_day) {
    return `EXDATE;VALUE=DATE:${ev.excluded_dates.map(toICalDateOnly).join(',')}`;
  }
  const times = ev.excluded_dates.map(ds => {
    const [y, m, d] = ds.split('-').map(Number);
    return toICalLocalDateTime(new Date(y, m - 1, d), ev.start_time || '09:00:00');
  });
  return `EXDATE:${times.join(',')}`;
}

// RRULE matching how the planner itself repeats an event (see recurringStartsOn in calendarSync.js)
const RRULE_DAYS = { 1: 'MO', 2: 'TU', 3: 'WE', 4: 'TH', 5: 'FR', 6: 'SA', 7: 'SU' };

function recurrenceRule(ev) {
  const [y, m, d] = ev.event_date.split('-').map(Number);
  const until = ev.recurrence_end_date ? untilClause(ev) : '';

  if (ev.recurrence_type === 'weekly') {
    // No days picked: the planner repeats on the start date's weekday
    const jsDay = new Date(y, m - 1, d).getDay();
    const days = Array.isArray(ev.recurrence_days) && ev.recurrence_days.length > 0
      ? ev.recurrence_days.map(Number)
      : [jsDay === 0 ? 7 : jsDay];
    const byDays = days.map(n => RRULE_DAYS[n]).filter(Boolean).join(',');
    return `RRULE:FREQ=WEEKLY;BYDAY=${byDays}${until}`;
  }

  if (ev.recurrence_type === 'monthly') {
    // The 29th–31st fall on the last day of shorter months, as in the planner
    if (d > 28) {
      const candidates = Array.from({ length: d - 27 }, (_, i) => 28 + i).join(',');
      return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${candidates};BYSETPOS=-1${until}`;
    }
    return `RRULE:FREQ=MONTHLY${until}`;
  }

  if (ev.recurrence_type === 'annually') {
    // A Feb 29 date falls on Feb 28 in other years, as in the planner
    if (m === 2 && d === 29) {
      return `RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1${until}`;
    }
    return `RRULE:FREQ=YEARLY${until}`;
  }

  return null;
}

export function buildIcsString(data) {
  const now = new Date();
  const dtstamp = toICalUtcStamp(now);
  const settings = data?.settings || {};
  const defaults = data?.defaults || [];
  const dayPlans = data?.day_plans || [];
  const events = data?.events || [];

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AndiNu//Couples Life & Sleep Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:AndiNú Couples Planner',
    'X-WR-TIMEZONE:Europe/Madrid',
    'X-WR-CALDESC:Couples weekly life, sleep & schedule planner from andinu.cc'
  ];

  // Events
  for (const ev of events) {
    const ownerPrefix = ev.owner_type === 'me' ? '[An]' : (ev.owner_type === 'her' ? '[Nú]' : '[Together]');
    const summary = `${ownerPrefix} ${ev.title}`.trim();
    const uid = `andinu-event-${ev.id}@andinu.cc`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`SUMMARY:${escapeICalText(summary)}`);

    if (ev.location) {
      lines.push(`LOCATION:${escapeICalText(ev.location)}`);
    }

    let description = '';
    if (ev.notes) description += `${ev.notes}\n\n`;
    description += `Owner: ${ev.owner_type}\nPlanner: https://andinu.cc/planner`;
    lines.push(`DESCRIPTION:${escapeICalText(description)}`);

    if (ev.is_all_day) {
      const [y, m, d] = (ev.end_date && ev.end_date > ev.event_date ? ev.end_date : ev.event_date).split('-').map(Number);
      const nextD = new Date(y, m - 1, d + 1);
      const nextStr = `${nextD.getFullYear()}${String(nextD.getMonth() + 1).padStart(2, '0')}${String(nextD.getDate()).padStart(2, '0')}`;
      lines.push(`DTSTART;VALUE=DATE:${toICalDateOnly(ev.event_date)}`);
      lines.push(`DTEND;VALUE=DATE:${nextStr}`);
    } else {
      const [y, m, d] = ev.event_date.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      const startTime = ev.start_time || '09:00:00';
      const endTime = ev.end_time || '10:00:00';
      let endObj = dateObj;
      if (ev.end_date && ev.end_date > ev.event_date) {
        const [ey, em, ed] = ev.end_date.split('-').map(Number);
        endObj = new Date(ey, em - 1, ed);
      } else if (endTime.slice(0, 5) <= startTime.slice(0, 5)) {
        // Same-day event that ends at or before it starts (e.g. 23:00 – 01:00) ends the next day
        endObj = new Date(y, m - 1, d + 1);
      }
      lines.push(`DTSTART:${toICalLocalDateTime(dateObj, startTime)}`);
      lines.push(`DTEND:${toICalLocalDateTime(endObj, endTime)}`);
    }

    const rrule = recurrenceRule(ev);
    if (rrule) {
      lines.push(rrule);
      if (Array.isArray(ev.excluded_dates) && ev.excluded_dates.length > 0) {
        lines.push(exdateLine(ev));
      }
    }

    lines.push('END:VEVENT');
  }

  // Sleep & Morning Plans for rolling 60 days
  const sleepMeta = {
    my_place: { label: "Andi's Place", icon: '🏠' },
    her_place: { label: "Núria's Place", icon: '🏡' },
    apart: { label: 'Apart', icon: '↔️' },
    away: { label: 'Away / Trip', icon: '✈️' }
  };

  const cur = new Date(now);
  cur.setDate(cur.getDate() - 7);
  const end = new Date(now);
  end.setDate(end.getDate() + 60);

  while (cur <= end) {
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`;
    const jsDay = cur.getDay();
    const isoDay = jsDay === 0 ? 7 : jsDay;

    const override = dayPlans.find(p => p.plan_date === dateStr);
    const def = defaults.find(d => Number(d.day_of_week) === isoDay);

    const locKey = override?.sleep_location || def?.sleep_location || 'my_place';
    const loc = sleepMeta[locKey] || sleepMeta.my_place;
    const bedtime = (override?.bedtime || def?.bedtime || '23:00').slice(0, 5);
    const wakeTime = (override?.wake_time || def?.wake_time || '07:30').slice(0, 5);

    const bedDateTime = toICalLocalDateTime(cur, `${bedtime}:00`);
    const nextCur = new Date(cur);
    nextCur.setDate(nextCur.getDate() + 1);
    const wakeDateTime = toICalLocalDateTime(nextCur, `${wakeTime}:00`);

    let desc = `Target Bedtime: ${bedtime}\nMorning Alarm: ${wakeTime}`;
    if (override?.my_wake_time || def?.my_wake_time) desc += `\n🌱 Andi: ${(override?.my_wake_time || def?.my_wake_time).slice(0, 5)}`;
    if (override?.her_wake_time || def?.her_wake_time) desc += `\n🌊 Núria: ${(override?.her_wake_time || def?.her_wake_time).slice(0, 5)}`;
    if (override?.location_note) desc += `\nLocation: ${override.location_note}`;
    if (override?.my_status_note) desc += `\n🌱 Andi status: ${override.my_status_note}`;
    if (override?.her_status_note) desc += `\n🌊 Núria status: ${override.her_status_note}`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:andinu-sleep-${dateStr}@andinu.cc`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`SUMMARY:[Sleep] ${loc.icon} ${loc.label}`);
    lines.push(`DESCRIPTION:${escapeICalText(desc)}`);
    lines.push(`DTSTART:${bedDateTime}`);
    lines.push(`DTEND:${wakeDateTime}`);

    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:Bedtime in 30 minutes (${loc.label})`);
    lines.push('TRIGGER:-PT30M');
    lines.push('END:VALARM');

    lines.push('END:VEVENT');

    cur.setDate(cur.getDate() + 1);
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
