import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake Supabase: each table returns what `db` holds; writes can be made to fail.
const db = { planner_settings: null, planner_sleep_defaults: [], planner_day_plans: [], planner_events: [] };
const calls = [];
let failWrites = false;

function query(table) {
  const q = {
    op: 'select',
    select() { return q; },
    eq() { return q; },
    order() { return q; },
    maybeSingle() { return Promise.resolve({ data: db[table], error: null }); },
    single() { return Promise.resolve({ data: q.rows?.[0] ?? null, error: null }); },
    insert(rows) { q.op = 'insert'; q.rows = rows; calls.push({ table, op: 'insert', rows }); return q; },
    upsert(row) { q.op = 'upsert'; calls.push({ table, op: 'upsert', row }); return q; },
    update(f) { q.op = 'update'; calls.push({ table, op: 'update', f }); return q; },
    delete() { q.op = 'delete'; calls.push({ table, op: 'delete' }); return q; },
    then(resolve, reject) {
      const write = q.op !== 'select';
      const result = write && failWrites
        ? { data: null, error: { message: 'offline' } }
        : { data: q.op === 'insert' ? q.rows : db[table], error: null };
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return q;
}

vi.mock('../src/services/supabase.js', () => ({
  isSupabaseConfigured: true,
  supabase: { from: (t) => query(t) },
  generateUUID: () => Math.random().toString(16).slice(2)
}));

const { createPlannerStore } = await import('../src/views/planner/store.js');

beforeEach(() => {
  const mem = {};
  globalThis.localStorage = {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; }
  };
  calls.length = 0;
  failWrites = false;
  db.planner_settings = { household_id: 'hh', calendar_feed_token: 'tok' };
  db.planner_sleep_defaults = [{ day_of_week: 1, sleep_location: 'my_place' }];
  db.planner_events = [];
});

describe('planner store', () => {
  it('does not bring back demo events after every event was deleted', async () => {
    const store = createPlannerStore({ household: { id: 'hh' } });
    await store.load();
    expect(store.events).toEqual([]);
    expect(calls.some(c => c.table === 'planner_events' && c.op === 'insert')).toBe(false);
  });

  it('adds demo events for a household opening the planner for the first time', async () => {
    db.planner_settings = null;
    const store = createPlannerStore({ household: { id: 'hh' } });
    await store.load();
    expect(calls.some(c => c.table === 'planner_events' && c.op === 'insert')).toBe(true);
    expect(store.events.length).toBeGreaterThan(0);
  });

  it('keeps the change locally and reports when saving fails', async () => {
    const onError = vi.fn();
    const onChange = vi.fn();
    const store = createPlannerStore({ household: { id: 'hh' }, onError, onChange });
    await store.load();
    failWrites = true;
    await store.saveEvent({ title: 'Dinner', event_date: '2026-12-18' });
    expect(store.events.map(e => e.title)).toEqual(['Dinner']);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalled();
  });

  it('does not report anything when saving works', async () => {
    const onError = vi.fn();
    const store = createPlannerStore({ household: { id: 'hh' }, onError });
    await store.load();
    await store.saveDayOverride('2026-12-18', { sleep_location: 'apart' });
    expect(onError).not.toHaveBeenCalled();
    expect(store.dayPlans[0]).toMatchObject({ plan_date: '2026-12-18', sleep_location: 'apart' });
  });

  it('ends a series the day before when stopping future occurrences', async () => {
    db.planner_events = [{ id: 'e1', event_date: '2026-12-01', recurrence_type: 'weekly' }];
    const store = createPlannerStore({ household: { id: 'hh' } });
    await store.load();
    await store.stopRecurringFuture('e1', '2027-01-01');
    expect(store.events[0].recurrence_end_date).toBe('2026-12-31');
  });
});
