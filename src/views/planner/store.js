// Planner data: settings, Mon–Sun sleep defaults, per-day overrides and events.
// Every change is applied locally first (and cached in localStorage), then written to Supabase.
// supabase-js reports failures through `error` instead of throwing, so every call checks it and
// tells the user through `onError` when a change only lives on this device.
import { supabase, isSupabaseConfigured, generateUUID } from '../../services/supabase.js';
import { formatDateISO, parseDateISO } from '../../utils/calendarSync.js';
import { DEFAULT_SLEEP_TEMPLATE, getStarterEvents } from './starterData.js';

const CACHE_SETTINGS_KEY = 'andinu_cache_planner_settings';
const CACHE_DEFAULTS_KEY = 'andinu_cache_planner_defaults';
const CACHE_PLANS_KEY = 'andinu_cache_planner_day_plans';
const CACHE_EVENTS_KEY = 'andinu_cache_planner_events';

const SAVE_FAILED = 'Could not save to the shared planner. The change is only on this device for now.';

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) { }
}

export function createPlannerStore({ household, onChange = () => { }, onError = () => { } }) {
  const online = Boolean(isSupabaseConfigured && household?.id);

  const store = {
    settings: null,
    sleepDefaults: [],
    dayPlans: [],
    events: [],
    load,
    saveDayOverride,
    resetDayOverride,
    saveSleepDefaults,
    saveEvent,
    deleteEvent,
    excludeDateFromRecurring,
    stopRecurringFuture,
    regenerateToken
  };

  // Run a Supabase write and report a failure. Returns true when it was saved.
  async function remote(label, run) {
    if (!online) return true;
    try {
      const { error } = await run();
      if (!error) return true;
      console.error(`${label} error:`, error);
    } catch (e) {
      console.error(`${label} error:`, e);
    }
    onError(SAVE_FAILED);
    return false;
  }

  async function load(weekMonday = new Date()) {
    // A household that has no planner_settings row yet is opening the planner for the first time.
    // Only then are the demo events inserted, so deleting every event never brings them back.
    let isNewHousehold = false;

    // 1. Settings
    store.settings = readCache(CACHE_SETTINGS_KEY);
    if (online) {
      try {
        const { data: s, error } = await supabase
          .from('planner_settings')
          .select('*')
          .eq('household_id', household.id)
          .maybeSingle();

        if (error) {
          console.warn('Planner settings load error:', error);
        } else if (s) {
          store.settings = s;
          writeCache(CACHE_SETTINGS_KEY, s);
        } else {
          isNewHousehold = true;
          const newSettings = {
            household_id: household.id,
            my_display_name: 'Andino',
            her_display_name: 'Núria',
            calendar_feed_token: generateUUID()
          };
          const { data: created, error: createError } = await supabase
            .from('planner_settings')
            .insert([newSettings])
            .select()
            .single();
          if (createError) console.warn('Planner settings create error:', createError);
          if (created) {
            store.settings = created;
            writeCache(CACHE_SETTINGS_KEY, created);
          }
        }
      } catch (e) {
        console.warn('Planner settings load error:', e);
      }
    }

    if (!store.settings) {
      store.settings = {
        household_id: household?.id || 'demo-hh',
        my_display_name: 'Andino',
        her_display_name: 'Núria',
        calendar_feed_token: generateUUID()
      };
    }

    // 2. Sleep defaults
    store.sleepDefaults = readCache(CACHE_DEFAULTS_KEY) || [];
    if (online) {
      try {
        const { data: defs, error } = await supabase
          .from('planner_sleep_defaults')
          .select('*')
          .eq('household_id', household.id)
          .order('day_of_week', { ascending: true });

        if (error) {
          console.warn('Sleep defaults load error:', error);
        } else if (defs && defs.length > 0) {
          store.sleepDefaults = defs;
          writeCache(CACHE_DEFAULTS_KEY, defs);
        } else {
          const inserts = DEFAULT_SLEEP_TEMPLATE.map(t => ({ household_id: household.id, ...t }));
          const { data: createdDefs, error: seedError } = await supabase
            .from('planner_sleep_defaults')
            .insert(inserts)
            .select();
          if (seedError) console.warn('Sleep defaults seed error:', seedError);
          if (createdDefs && createdDefs.length > 0) {
            store.sleepDefaults = createdDefs;
            writeCache(CACHE_DEFAULTS_KEY, createdDefs);
          }
        }
      } catch (e) {
        console.warn('Sleep defaults load error:', e);
      }
    }

    if (!store.sleepDefaults || store.sleepDefaults.length === 0) {
      store.sleepDefaults = DEFAULT_SLEEP_TEMPLATE.map(t => ({
        ...t,
        id: `def-${t.day_of_week}`,
        household_id: store.settings.household_id
      }));
    }

    // 3. Day plans (overrides)
    store.dayPlans = readCache(CACHE_PLANS_KEY) || [];
    if (online) {
      try {
        const { data: plans, error } = await supabase
          .from('planner_day_plans')
          .select('*')
          .eq('household_id', household.id);
        if (error) {
          console.warn('Day plans load error:', error);
        } else if (plans) {
          store.dayPlans = plans;
          writeCache(CACHE_PLANS_KEY, plans);
        }
      } catch (e) {
        console.warn('Day plans load error:', e);
      }
    }

    // 4. Events
    const cachedEvents = readCache(CACHE_EVENTS_KEY);
    store.events = cachedEvents || [];
    let loadedFromServer = false;
    if (online) {
      try {
        const { data: evs, error } = await supabase
          .from('planner_events')
          .select('*')
          .eq('household_id', household.id)
          .order('event_date', { ascending: true });
        if (error) {
          console.warn('Events load error:', error);
        } else {
          loadedFromServer = true;
          store.events = evs || [];
          writeCache(CACHE_EVENTS_KEY, store.events);

          if (store.events.length === 0 && isNewHousehold) {
            const starters = getStarterEvents(weekMonday).map(e => ({
              household_id: household.id,
              ...e,
              id: generateUUID()
            }));
            const { data: createdEvents, error: seedError } = await supabase
              .from('planner_events')
              .insert(starters)
              .select();
            if (seedError) console.warn('Starter events seed error:', seedError);
            if (createdEvents) {
              store.events = createdEvents;
              writeCache(CACHE_EVENTS_KEY, createdEvents);
            }
          }
        }
      } catch (e) {
        console.warn('Events load error:', e);
      }
    }

    // Demo mode: no database and nothing cached yet
    if (!loadedFromServer && !cachedEvents && store.events.length === 0) {
      store.events = getStarterEvents(weekMonday);
    }
  }

  async function saveDayOverride(isoDate, overrideFields) {
    const existing = store.dayPlans.find(p => p.plan_date === isoDate);
    const updatedRecord = {
      ...(existing || { id: generateUUID(), household_id: store.settings.household_id, plan_date: isoDate }),
      ...overrideFields,
      updated_at: new Date().toISOString()
    };

    store.dayPlans = [...store.dayPlans.filter(p => p.plan_date !== isoDate), updatedRecord];
    writeCache(CACHE_PLANS_KEY, store.dayPlans);

    await remote('Save day plan', () => supabase
      .from('planner_day_plans')
      .upsert(updatedRecord, { onConflict: 'household_id, plan_date' }));
    onChange();
  }

  async function resetDayOverride(isoDate) {
    store.dayPlans = store.dayPlans.filter(p => p.plan_date !== isoDate);
    writeCache(CACHE_PLANS_KEY, store.dayPlans);

    await remote('Reset day plan', () => supabase
      .from('planner_day_plans')
      .delete()
      .eq('household_id', household.id)
      .eq('plan_date', isoDate));
    onChange();
  }

  async function saveSleepDefaults(newDefaults) {
    store.sleepDefaults = newDefaults;
    writeCache(CACHE_DEFAULTS_KEY, store.sleepDefaults);

    await remote('Save sleep defaults', () => supabase
      .from('planner_sleep_defaults')
      .upsert(newDefaults, { onConflict: 'household_id, day_of_week' }));
    onChange();
  }

  async function saveEvent(eventData) {
    let savedEvent;
    const existing = eventData.id ? store.events.find(e => e.id === eventData.id) : null;
    if (existing) {
      savedEvent = { ...existing, ...eventData, updated_at: new Date().toISOString() };
      store.events = store.events.map(e => e.id === savedEvent.id ? savedEvent : e);
    } else {
      savedEvent = {
        ...eventData,
        id: eventData.id || generateUUID(),
        household_id: store.settings.household_id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      store.events = [...store.events, savedEvent];
    }
    writeCache(CACHE_EVENTS_KEY, store.events);

    await remote('Save event', () => supabase.from('planner_events').upsert(savedEvent));
    onChange();
  }

  async function deleteEvent(eventId) {
    store.events = store.events.filter(e => e.id !== eventId);
    writeCache(CACHE_EVENTS_KEY, store.events);

    await remote('Delete event', () => supabase.from('planner_events').delete().eq('id', eventId));
    onChange();
  }

  async function updateEventFields(eventId, fields, label) {
    const ev = store.events.find(e => e.id === eventId);
    if (!ev) return;

    const updated = { ...ev, ...fields, updated_at: new Date().toISOString() };
    store.events = store.events.map(e => e.id === eventId ? updated : e);
    writeCache(CACHE_EVENTS_KEY, store.events);

    await remote(label, () => supabase.from('planner_events').update(fields).eq('id', eventId));
    onChange();
  }

  async function excludeDateFromRecurring(eventId, isoDate) {
    const ev = store.events.find(e => e.id === eventId);
    if (!ev) return;
    const excluded = Array.isArray(ev.excluded_dates) ? [...ev.excluded_dates] : [];
    if (!excluded.includes(isoDate)) excluded.push(isoDate);
    await updateEventFields(eventId, { excluded_dates: excluded }, 'Exclude date');
  }

  async function stopRecurringFuture(eventId, isoDate) {
    // Last occurrence is the day before isoDate
    const dt = parseDateISO(isoDate);
    dt.setDate(dt.getDate() - 1);
    await updateEventFields(eventId, { recurrence_end_date: formatDateISO(dt) }, 'Stop recurring');
  }

  async function regenerateToken() {
    const newToken = generateUUID();
    store.settings = { ...store.settings, calendar_feed_token: newToken };
    writeCache(CACHE_SETTINGS_KEY, store.settings);

    await remote('Regenerate token', () => supabase
      .from('planner_settings')
      .update({ calendar_feed_token: newToken, updated_at: new Date().toISOString() })
      .eq('household_id', household.id));
    onChange();
  }

  return store;
}
