import { describe, it, expect } from 'vitest';
import { layoutTimedEvents } from '../src/views/planner/dayView.js';

const ev = (id, start_time, end_time, extra = {}) => ({ id, title: id, is_all_day: false, start_time, end_time, ...extra });

describe('layoutTimedEvents', () => {
  it('puts overlapping events side by side and keeps separate ones full width', () => {
    const items = layoutTimedEvents([ev('a', '09:00', '10:00'), ev('b', '09:30', '10:30'), ev('c', '11:00', '12:00')]);
    const byId = Object.fromEntries(items.map(i => [i.ev.id, i]));
    expect([byId.a.col, byId.b.col]).toEqual([0, 1]);
    expect(byId.a.cols).toBe(2);
    expect(byId.c.cols).toBe(1);
  });

  it('runs an overnight event to midnight instead of 30 minutes', () => {
    const [item] = layoutTimedEvents([ev('late', '23:00', '01:00')]);
    expect(item.start).toBe(23 * 60);
    expect(item.end).toBe(1440);
  });

  it('never draws past midnight', () => {
    const [item] = layoutTimedEvents([ev('tiny', '23:55', '23:59')]);
    expect(item.end).toBeLessThanOrEqual(1440);
    expect(item.end - item.start).toBeGreaterThanOrEqual(20);
  });

  it('uses the whole day before the end of a multi-day event', () => {
    const [end] = layoutTimedEvents([ev('trip', '18:00', '10:00', { spanPosition: 'end' })]);
    expect([end.start, end.end]).toEqual([0, 600]);
    const [start] = layoutTimedEvents([ev('trip', '18:00', '10:00', { spanPosition: 'start' })]);
    expect([start.start, start.end]).toEqual([1080, 1440]);
  });
});
