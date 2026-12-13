import { describe, it, expect } from 'vitest';
import rrulePkg from 'rrule';
import { buildIcsString } from '../src/utils/icsFeed.js';
import { projectEventsForDate, formatDateISO, parseDateISO } from '../src/utils/calendarSync.js';

const { rrulestr } = rrulePkg;

const base = {
  id: 'e1', title: 'Test', owner_type: 'together', is_all_day: false,
  start_time: '19:00:00', end_time: '20:00:00', recurrence_type: 'none',
  recurrence_days: [], excluded_dates: []
};

// The VEVENT lines for one planner event (unfolded)
function veventFor(ev) {
  const ics = buildIcsString({ events: [ev], defaults: [], day_plans: [] }).replace(/\r\n /g, '');
  const lines = ics.split('\r\n');
  const start = lines.indexOf(`UID:andinu-event-${ev.id}@andinu.cc`);
  const end = lines.indexOf('END:VEVENT', start);
  return lines.slice(start, end);
}
const prop = (lines, name) => lines.find(l => l.startsWith(name + ':') || l.startsWith(name + ';'));

// Dates a calendar app would show, by expanding DTSTART + RRULE - EXDATE
function feedDates(ev, from, to) {
  const lines = veventFor(ev);
  const dt = prop(lines, 'DTSTART').split(':')[1];
  const rule = prop(lines, 'RRULE');
  const ex = prop(lines, 'EXDATE');
  const exDates = ex ? ex.split(':')[1].split(',').map(v => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`) : [];
  const dtstart = new Date(Date.UTC(+dt.slice(0, 4), +dt.slice(4, 6) - 1, +dt.slice(6, 8)));
  const set = rrulestr(rule.replace(/UNTIL=(\d{8})(T\d{6})?/, 'UNTIL=$1T235959Z'), { dtstart });
  return set.between(new Date(from + 'T00:00:00Z'), new Date(to + 'T23:59:59Z'), true)
    .map(d => d.toISOString().slice(0, 10))
    .filter(d => !exDates.includes(d));
}

// Dates on which the planner shows an occurrence starting
function plannerDates(ev, from, to) {
  const out = [];
  for (let d = parseDateISO(from); formatDateISO(d) <= to; d.setDate(d.getDate() + 1)) {
    const iso = formatDateISO(d);
    if (projectEventsForDate([ev], iso).some(o => o.occurrenceStart === iso)) out.push(iso);
  }
  return out;
}

describe('buildIcsString events', () => {
  it('ends an overnight event on the next day', () => {
    const lines = veventFor({ ...base, event_date: '2026-12-31', start_time: '23:00:00', end_time: '01:00:00' });
    expect(prop(lines, 'DTSTART')).toBe('DTSTART:20261231T230000');
    expect(prop(lines, 'DTEND')).toBe('DTEND:20270101T010000');
  });

  it('ends an all-day multi-day event the day after its last day', () => {
    const lines = veventFor({ ...base, is_all_day: true, start_time: null, end_time: null, event_date: '2026-12-24', end_date: '2026-12-26' });
    expect(prop(lines, 'DTSTART')).toBe('DTSTART;VALUE=DATE:20261224');
    expect(prop(lines, 'DTEND')).toBe('DTEND;VALUE=DATE:20261227');
  });

  it('writes EXDATE with the same type as DTSTART', () => {
    const timed = veventFor({ ...base, event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [1], excluded_dates: ['2026-12-21'] });
    expect(prop(timed, 'EXDATE')).toBe('EXDATE:20261221T190000');
    const allDay = veventFor({ ...base, is_all_day: true, event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [1], excluded_dates: ['2026-12-21'] });
    expect(prop(allDay, 'EXDATE')).toBe('EXDATE;VALUE=DATE:20261221');
  });

  it('folds long lines to 75 octets or less', () => {
    const ics = buildIcsString({ events: [{ ...base, event_date: '2026-12-14', notes: 'x'.repeat(300) }] });
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });
});

describe('feed repeats events on the same dates as the planner', () => {
  const cases = {
    'weekly on picked days': { event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [1, 3] },
    'weekly with no days picked': { event_date: '2026-12-16', recurrence_type: 'weekly', recurrence_days: [] },
    'weekly with an exclusion and an end date': { event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [1], excluded_dates: ['2026-12-28'], recurrence_end_date: '2027-02-01' },
    'monthly on the 15th': { event_date: '2026-12-15', recurrence_type: 'monthly' },
    'monthly on the 31st': { event_date: '2026-12-31', recurrence_type: 'monthly' },
    'monthly on the 30th': { event_date: '2026-11-30', recurrence_type: 'monthly' },
    'monthly on the 29th': { event_date: '2027-01-29', recurrence_type: 'monthly' },
    'annually': { event_date: '2026-12-20', recurrence_type: 'annually', is_all_day: true },
    'annually on Feb 29': { event_date: '2028-02-29', recurrence_type: 'annually', is_all_day: true }
  };

  for (const [name, fields] of Object.entries(cases)) {
    it(name, () => {
      const ev = { ...base, ...fields };
      const from = ev.event_date;
      const to = name.startsWith('annually') ? '2036-12-31' : '2028-12-31';
      expect(feedDates(ev, from, to)).toEqual(plannerDates(ev, from, to));
    });
  }
});
