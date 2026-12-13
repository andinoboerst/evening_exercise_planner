import { describe, it, expect } from 'vitest';
import { projectEventsForDate } from '../src/utils/calendarSync.js';

const base = {
  id: 'e1', title: 'Test', owner_type: 'together', is_all_day: false,
  start_time: '19:00:00', end_time: '20:00:00', recurrence_type: 'none',
  recurrence_days: [], excluded_dates: []
};
const on = (ev, iso) => projectEventsForDate([ev], iso);

describe('projectEventsForDate', () => {
  it('shows a one-time event only on its date', () => {
    const ev = { ...base, event_date: '2026-12-14' };
    expect(on(ev, '2026-12-14')).toHaveLength(1);
    expect(on(ev, '2026-12-15')).toHaveLength(0);
  });

  it('marks start, middle and end days of a multi-day event', () => {
    const ev = { ...base, event_date: '2026-12-14', end_date: '2026-12-16' };
    expect(on(ev, '2026-12-14')[0].spanPosition).toBe('start');
    const middle = on(ev, '2026-12-15')[0];
    expect(middle.spanPosition).toBe('middle');
    expect(middle.is_all_day).toBe(true);
    expect(on(ev, '2026-12-16')[0].spanPosition).toBe('end');
    expect(on(ev, '2026-12-17')).toHaveLength(0);
  });

  it('repeats a multi-day span on every weekly occurrence', () => {
    // Fri–Sun weekend trip, every week
    const ev = { ...base, event_date: '2026-12-11', end_date: '2026-12-13', recurrence_type: 'weekly', recurrence_days: [5] };
    const sun = on(ev, '2026-12-20')[0];
    expect(sun.spanPosition).toBe('end');
    expect(sun.occurrenceStart).toBe('2026-12-18');
    expect(sun.occurrenceEnd).toBe('2026-12-20');
  });

  it('repeats weekly on the start weekday when no days are picked', () => {
    const ev = { ...base, event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [] };
    expect(on(ev, '2026-12-21')).toHaveLength(1);
    expect(on(ev, '2026-12-22')).toHaveLength(0);
  });

  it('skips excluded dates and stops after the recurrence end date', () => {
    const ev = {
      ...base, event_date: '2026-12-14', recurrence_type: 'weekly', recurrence_days: [1],
      excluded_dates: ['2026-12-21'], recurrence_end_date: '2027-01-04'
    };
    expect(on(ev, '2026-12-21')).toHaveLength(0);
    expect(on(ev, '2026-12-28')).toHaveLength(1);
    expect(on(ev, '2027-01-04')).toHaveLength(1);
    expect(on(ev, '2027-01-11')).toHaveLength(0);
  });

  it('moves a monthly event on the 31st to the last day of shorter months', () => {
    const ev = { ...base, event_date: '2027-01-31', recurrence_type: 'monthly' };
    expect(on(ev, '2027-02-28')).toHaveLength(1);
    expect(on(ev, '2027-04-30')).toHaveLength(1);
    expect(on(ev, '2027-05-31')).toHaveLength(1);
    expect(on(ev, '2027-05-30')).toHaveLength(0);
  });

  it('shows a Feb 29 anniversary on Feb 28 in non-leap years', () => {
    const ev = { ...base, event_date: '2028-02-29', recurrence_type: 'annually', is_all_day: true };
    expect(on(ev, '2029-02-28')).toHaveLength(1);
    expect(on(ev, '2032-02-28')).toHaveLength(0);
    expect(on(ev, '2032-02-29')).toHaveLength(1);
  });
});
