// Meal prep data: loads from Supabase (or localStorage when offline / in demo mode),
// applies every change locally first, saves it, and reloads when the other phone changes something.
import { getActiveHousehold, supabase, isSupabaseConfigured, generateUUID } from '../../services/supabase.js';
import { ingredientKey, canonicalIngredientName, categoryOf, normalizeUnit, round2, toNumber, isStapleItem } from './ingredients.js';
import {
  entryAt, isLinked, linkedTo, todayISO, addDays, windowDates, weekStart, dayOfWeek,
  computeNeeds, buildShoppingList, ingredientsUsed, planConsumption, planRestock, autoPlan as autoPlanPicks
} from './planning.js';
import { STARTER_RECIPES } from './starterRecipes.js';
import { normalizeRecipeCategory, guessRecipeCategory } from './recipeCategories.js';

const LOCAL_KEY = 'andinu_meals_v4';
const HISTORY_DAYS = 14; // past days loaded, for the "did you cook it?" question

export async function createMealStore() {
  const household = await getActiveHousehold();
  const isMock = typeof window !== 'undefined' && Boolean(localStorage.getItem('andinu_mock_user'));
  const online = Boolean(isSupabaseConfigured && household?.id && !isMock);

  const state = {
    recipes: [],
    entries: [],
    pantry: [],
    shopping: [],
    lastCooked: new Map(), // recipe_id -> last ISO date cooked
    loaded: false,
    online
  };
  const listeners = new Set();
  const errorListeners = new Set();
  const planIds = new Map(); // week start -> meal_plans.id
  let channel = null;
  let reloadTimer = null;
  let selfWriteUntil = 0;

  const emit = () => listeners.forEach(fn => fn(state));
  const fail = (msg, err) => {
    console.warn(msg, err);
    errorListeners.forEach(fn => fn(msg));
  };
  const recipeById = () => new Map(state.recipes.map(r => [r.id, r]));

  // -------------------------------------------------------------------------
  // Local mode
  // -------------------------------------------------------------------------
  function saveLocal() {
    if (online) return;
    const { recipes, entries, pantry, shopping } = state;
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ recipes, entries, pantry, shopping }));
  }

  function loadLocal() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch (_) {}
    if (!data) {
      data = {
        recipes: STARTER_RECIPES.map(r => withIds(r)),
        entries: [],
        pantry: [
          { id: generateUUID(), ingredient_name: 'Olive oil', normalized_name: 'olive oil', quantity: 1, unit: 'bottles', category: 'Oils & condiments' },
          { id: generateUUID(), ingredient_name: 'Garlic', normalized_name: 'garlic', quantity: 4, unit: 'cloves', category: 'Produce' },
          { id: generateUUID(), ingredient_name: 'Spaghetti', normalized_name: 'spaghetti', quantity: 500, unit: 'g', category: 'Dry goods' }
        ],
        shopping: []
      };
    }
    Object.assign(state, data);
  }

  function withIds(recipe) {
    const id = recipe.id || generateUUID();
    return {
      servings: 2,
      ...recipe,
      id,
      recipe_ingredients: (recipe.recipe_ingredients || []).map(i => ingredientRow(i, id))
    };
  }

  function ingredientRow(i, recipeId) {
    return {
      id: i.id || generateUUID(),
      recipe_id: recipeId,
      ingredient_name: String(i.ingredient_name).trim(),
      normalized_name: canonicalIngredientName(i.ingredient_name),
      quantity: i.quantity === '' || i.quantity == null ? 1 : round2(toNumber(i.quantity)),
      unit: normalizeUnit(i.unit).canonical || String(i.unit || '').trim(),
      category: categoryOf(i)
    };
  }

  // -------------------------------------------------------------------------
  // Loading
  // -------------------------------------------------------------------------
  async function loadRemote() {
    const since = addDays(todayISO(), -HISTORY_DAYS);
    const [recipes, entries, pantry, shopping, cooked] = await Promise.all([
      supabase.from('recipes').select('*, recipe_ingredients(*)').order('title'),
      supabase.from('meal_plan_days').select('*').gte('meal_date', since).order('meal_date'),
      supabase.from('pantry_items').select('*').order('ingredient_name'),
      supabase.from('meal_shopping_items').select('*').order('created_at'),
      supabase.from('meal_plan_days').select('recipe_id, meal_date').eq('is_cooked', true)
    ]);
    const err = [recipes, entries, pantry, shopping].find(r => r.error);
    if (err) throw err.error;
    state.recipes = recipes.data || [];
    state.entries = (entries.data || []).map(e => ({ ...e, servings_multiplier: toNumber(e.servings_multiplier, 1) }));
    state.pantry = pantry.data || [];
    state.shopping = shopping.data || [];
    state.lastCooked = new Map();
    for (const c of cooked.data || []) {
      if (c.recipe_id && (!state.lastCooked.has(c.recipe_id) || state.lastCooked.get(c.recipe_id) < c.meal_date)) {
        state.lastCooked.set(c.recipe_id, c.meal_date);
      }
    }
  }

  async function load() {
    if (online) {
      try {
        await loadRemote();
      } catch (e) {
        fail('Could not load your meals. Check your connection and reload.', e);
      }
    } else {
      loadLocal();
      state.lastCooked = new Map();
      for (const e of state.entries) {
        if (e.is_cooked && e.recipe_id && (state.lastCooked.get(e.recipe_id) || '') < e.meal_date) state.lastCooked.set(e.recipe_id, e.meal_date);
      }
    }
    state.loaded = true;
    emit();
  }

  function scheduleReload() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(async () => {
      try { await loadRemote(); emit(); } catch (e) { console.warn('Meal reload failed', e); }
    }, 400);
  }

  function subscribe() {
    if (!online || channel || !supabase.channel) return;
    channel = supabase.channel(`meals-${household.id}`);
    for (const table of ['recipes', 'recipe_ingredients', 'pantry_items', 'meal_plan_days', 'meal_shopping_items']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        if (Date.now() < selfWriteUntil) return; // our own write echoing back
        scheduleReload();
      });
    }
    channel.subscribe();
  }

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------
  /** Run Supabase writes; on failure tell the user and reload the truth from the server. */
  async function write(fn) {
    if (!online) { saveLocal(); emit(); return true; }
    emit();
    selfWriteUntil = Date.now() + 2500;
    try {
      const results = await fn();
      const bad = (Array.isArray(results) ? results : [results]).find(r => r?.error);
      if (bad) throw bad.error;
      return true;
    } catch (e) {
      fail("Couldn't save that change. Reloaded the latest version.", e);
      try { await loadRemote(); emit(); } catch (_) {}
      return false;
    }
  }

  async function planIdFor(date) {
    const week = weekStart(date);
    if (planIds.has(week)) return planIds.get(week);
    if (!online) { planIds.set(week, `local-${week}`); return planIds.get(week); }
    let { data } = await supabase.from('meal_plans').select('id').eq('household_id', household.id).eq('week_start_date', week).maybeSingle();
    if (!data) {
      const res = await supabase.from('meal_plans')
        .upsert({ household_id: household.id, week_start_date: week, title: 'Weekly Plan' }, { onConflict: 'household_id,week_start_date' })
        .select('id').single();
      if (res.error) throw res.error;
      data = res.data;
    }
    planIds.set(week, data.id);
    return data.id;
  }

  async function entryRow(e) {
    return {
      id: e.id,
      meal_plan_id: e.meal_plan_id || await planIdFor(e.meal_date),
      meal_date: e.meal_date,
      day_of_week: dayOfWeek(e.meal_date),
      slot_type: e.slot_type,
      recipe_id: e.recipe_id || null,
      custom_meal_title: e.custom_meal_title || null,
      is_meal_prep: Boolean(e.is_meal_prep),
      servings_multiplier: e.servings_multiplier,
      source_meal_prep_id: e.source_meal_prep_id || null,
      is_cooked: Boolean(e.is_cooked),
      cooked_at: e.is_cooked ? (e.cooked_at || new Date().toISOString()) : null,
      ingredients_consumed: Boolean(e.ingredients_consumed),
      skipped: Boolean(e.skipped)
    };
  }

  async function saveEntries(changed = [], removed = []) {
    return write(async () => {
      const out = [];
      if (removed.length) out.push(await supabase.from('meal_plan_days').delete().in('id', removed.map(e => e.id)));
      const unique = [...new Map(changed.map(e => [e.id, e])).values()];
      // Sources before the leftovers that point at them
      const ordered = [...unique.filter(e => !isLinked(e)), ...unique.filter(isLinked)];
      for (const e of ordered) {
        const row = await entryRow(e);
        e.meal_plan_id = row.meal_plan_id;
        out.push(await supabase.from('meal_plan_days').upsert(row, { onConflict: 'id' }));
      }
      return out;
    });
  }

  function newEntry(date, slot) {
    const e = {
      id: generateUUID(), meal_date: date, slot_type: slot, recipe_id: null, custom_meal_title: null,
      is_meal_prep: false, servings_multiplier: 1, source_meal_prep_id: null,
      is_cooked: false, cooked_at: null, ingredients_consumed: false, skipped: false
    };
    state.entries.push(e);
    return e;
  }

  const dropEntries = (list) => { const ids = new Set(list.map(e => e.id)); state.entries = state.entries.filter(e => !ids.has(e.id)); };

  // -------------------------------------------------------------------------
  // Plan actions
  // -------------------------------------------------------------------------
  /** Put a recipe (or a free-text meal like "Eating out") in a slot. */
  async function setMeal(date, slot, { recipe_id = null, custom_meal_title = null }) {
    let e = entryAt(state.entries, date, slot);
    const changed = [];
    let removed = [];
    if (e && isLinked(e)) {
      // Replacing a leftover: free it from its source first
      removed = removed.concat(unlinkLeftover(e, changed));
      e = null;
    }
    e = e || newEntry(date, slot);
    e.recipe_id = recipe_id;
    e.custom_meal_title = recipe_id ? null : custom_meal_title;
    e.is_cooked = false;
    e.skipped = false;
    e.ingredients_consumed = false;
    changed.push(e);
    // Leftovers follow their source's recipe
    for (const l of linkedTo(state.entries, e)) {
      if (recipe_id) { l.recipe_id = recipe_id; changed.push(l); }
    }
    if (!recipe_id) {
      const linked = linkedTo(state.entries, e);
      removed = removed.concat(linked);
      dropEntries(linked);
      e.servings_multiplier = 1;
      e.is_meal_prep = false;
    }
    return saveEntries(changed, removed);
  }

  function unlinkLeftover(leftover, changed) {
    const source = state.entries.find(s => s.id === leftover.source_meal_prep_id);
    dropEntries([leftover]);
    if (source) {
      const rest = linkedTo(state.entries, source).length;
      source.servings_multiplier = 1 + rest;
      source.is_meal_prep = rest > 0;
      changed.push(source);
    }
    return [leftover];
  }

  /** Empty a slot. Clearing a meal that has leftovers clears those too. */
  async function clearMeal(date, slot) {
    const e = entryAt(state.entries, date, slot);
    if (!e) return true;
    const changed = [];
    let removed;
    if (isLinked(e)) {
      removed = unlinkLeftover(e, changed);
    } else {
      removed = [e, ...linkedTo(state.entries, e)];
      dropEntries(removed);
    }
    return saveEntries(changed, removed);
  }

  /**
   * Cook extra of `source` for the given later slots ([{date, slot}]). Replaces the previous
   * leftover choice. Slots that hold another meal are only used when `overwrite` is true.
   */
  async function setLeftovers(source, targets, { overwrite = false } = {}) {
    const changed = [];
    const removed = [];
    const wanted = new Set(targets.map(t => `${t.date}|${t.slot}`));
    for (const l of linkedTo(state.entries, source)) {
      if (!wanted.has(`${l.meal_date}|${l.slot_type}`)) removed.push(l);
    }
    dropEntries(removed);
    let count = 0;
    for (const t of targets) {
      let e = entryAt(state.entries, t.date, t.slot);
      if (e && e.source_meal_prep_id === source.id) { count++; continue; }
      if (e && (e.recipe_id || e.custom_meal_title) && !overwrite) continue;
      if (e) {
        if (isLinked(e)) removed.push(...unlinkLeftover(e, changed));
        else { removed.push(e, ...linkedTo(state.entries, e)); dropEntries([e, ...linkedTo(state.entries, e)]); }
      }
      e = newEntry(t.date, t.slot);
      e.recipe_id = source.recipe_id;
      e.source_meal_prep_id = source.id;
      e.servings_multiplier = 0;
      changed.push(e);
      count++;
    }
    source.servings_multiplier = 1 + count;
    source.is_meal_prep = count > 0;
    changed.unshift(source);
    return saveEntries(changed, removed);
  }

  /** Mark a meal cooked (uses its ingredients) or not cooked (gives them back). */
  async function setCooked(entry, cooked) {
    const recipe = recipeById().get(entry.recipe_id);
    entry.is_cooked = cooked;
    entry.cooked_at = cooked ? new Date().toISOString() : null;
    entry.skipped = false;
    const pantryOps = [];
    if (!isLinked(entry) && recipe) {
      const used = ingredientsUsed(entry, recipe);
      if (cooked && !entry.ingredients_consumed) {
        pantryOps.push(...consume(used));
        entry.ingredients_consumed = true;
      } else if (!cooked && entry.ingredients_consumed) {
        pantryOps.push(...restock(used));
        entry.ingredients_consumed = false;
      }
      if (cooked) state.lastCooked.set(recipe.id, entry.meal_date);
    }
    const ok = await saveEntries([entry]);
    if (ok && pantryOps.length) await write(async () => Promise.all(pantryOps.map(op => op())));
    return ok;
  }

  /** Answer "did you cook it?" for a past meal. */
  async function answerPast(entry, didCook) {
    if (didCook) return setCooked(entry, true);
    entry.skipped = true;
    return saveEntries([entry]);
  }

  async function autoPlan() {
    const dates = windowDates(todayISO());
    const picks = autoPlanPicks(state.entries, state.recipes, dates, { pantry: state.pantry, lastCooked: state.lastCooked, today: todayISO() });
    const changed = picks.map(p => {
      const e = entryAt(state.entries, p.date, p.slot) || newEntry(p.date, p.slot);
      e.recipe_id = p.recipe_id;
      e.custom_meal_title = null;
      return e;
    });
    if (!changed.length) return 0;
    await saveEntries(changed);
    return changed.length;
  }

  // -------------------------------------------------------------------------
  // Pantry
  // -------------------------------------------------------------------------
  // consume/restock change local state right away and return the remote writes to run.
  function consume(used) {
    const plan = planConsumption(state.pantry, used);
    const ops = [];
    for (const u of plan.updates) {
      const row = state.pantry.find(p => p.id === u.id);
      Object.assign(row, { quantity: u.quantity, unit: u.unit });
      ops.push(() => supabase.from('pantry_items').update({ quantity: u.quantity, unit: u.unit, updated_at: new Date().toISOString() }).eq('id', u.id));
    }
    if (plan.removals.length) {
      state.pantry = state.pantry.filter(p => !plan.removals.includes(p.id));
      ops.push(() => supabase.from('pantry_items').delete().in('id', plan.removals));
    }
    return ops;
  }

  function restock(amounts) {
    const plan = planRestock(state.pantry, amounts);
    const ops = [];
    for (const u of plan.updates) {
      const row = state.pantry.find(p => p.id === u.id);
      Object.assign(row, { quantity: u.quantity, unit: u.unit });
      ops.push(() => supabase.from('pantry_items').update({ quantity: u.quantity, unit: u.unit, updated_at: new Date().toISOString() }).eq('id', u.id));
    }
    for (const ins of plan.inserts) {
      const row = { id: generateUUID(), household_id: household?.id, ...ins };
      state.pantry.push(row);
      ops.push(() => supabase.from('pantry_items').insert(row));
    }
    return ops;
  }

  async function addPantryItem({ ingredient_name, quantity, unit }) {
    const amount = { ingredient_name, quantity: quantity === '' || quantity == null ? 1 : toNumber(quantity), unit: normalizeUnit(unit).canonical || unit || '' };
    const ops = restock([amount]);
    return write(async () => Promise.all(ops.map(op => op())));
  }

  async function updatePantryItem(id, patch) {
    const row = state.pantry.find(p => p.id === id);
    if (!row) return true;
    const clean = { ...patch };
    if ('quantity' in clean) clean.quantity = clean.quantity === '' || clean.quantity == null ? null : round2(Math.max(0, toNumber(clean.quantity)));
    if ('unit' in clean) clean.unit = normalizeUnit(clean.unit).canonical || clean.unit || '';
    if (clean.quantity === 0) return deletePantryItem(id);
    Object.assign(row, clean);
    return write(() => supabase.from('pantry_items').update({ ...clean, updated_at: new Date().toISOString() }).eq('id', id));
  }

  async function deletePantryItem(id) {
    state.pantry = state.pantry.filter(p => p.id !== id);
    return write(() => supabase.from('pantry_items').delete().eq('id', id));
  }

  const toggleStaple = (id) => {
    const row = state.pantry.find(p => p.id === id);
    return row ? updatePantryItem(id, { is_staple: !isStapleItem(row) }) : true;
  };

  // -------------------------------------------------------------------------
  // Shopping list
  // -------------------------------------------------------------------------
  /** Rebuild the plan part of the list for the next 7 days. Manual items are never touched. */
  async function generateShopping() {
    const dates = windowDates(todayISO());
    const needs = computeNeeds(state.entries, recipeById(), dates);
    const manual = state.shopping.filter(s => s.source !== 'plan');
    const fresh = buildShoppingList(needs, state.pantry, manual);
    const stale = state.shopping.filter(s => s.source === 'plan' && !s.is_checked);
    const rows = fresh.map(i => ({ id: generateUUID(), household_id: household?.id, is_checked: false, ...i }));
    state.shopping = [...state.shopping.filter(s => !stale.includes(s)), ...rows];
    await write(async () => {
      const out = [];
      if (stale.length) out.push(await supabase.from('meal_shopping_items').delete().in('id', stale.map(s => s.id)));
      if (rows.length) out.push(await supabase.from('meal_shopping_items').insert(rows));
      return out;
    });
    return rows.length;
  }

  async function addShoppingItem({ ingredient_name, quantity, unit }) {
    const row = {
      id: generateUUID(),
      household_id: household?.id,
      ingredient_name: ingredient_name.trim(),
      normalized_name: canonicalIngredientName(ingredient_name),
      quantity: quantity === '' || quantity == null ? null : round2(toNumber(quantity)),
      unit: normalizeUnit(unit).canonical || unit || '',
      category: categoryOf({ ingredient_name }),
      is_checked: false,
      source: 'manual'
    };
    state.shopping.push(row);
    return write(() => supabase.from('meal_shopping_items').insert(row));
  }

  async function updateShoppingItem(id, patch) {
    const row = state.shopping.find(s => s.id === id);
    if (!row) return true;
    const clean = { ...patch };
    if ('quantity' in clean) clean.quantity = clean.quantity === '' || clean.quantity == null ? null : round2(toNumber(clean.quantity));
    if ('unit' in clean) clean.unit = normalizeUnit(clean.unit).canonical || clean.unit || '';
    Object.assign(row, clean);
    return write(() => supabase.from('meal_shopping_items').update({ ...clean, updated_at: new Date().toISOString() }).eq('id', id));
  }

  /** Ticking adds the bought amount to the pantry; unticking takes that amount back out. */
  async function setShoppingChecked(id, checked) {
    const row = state.shopping.find(s => s.id === id);
    if (!row || Boolean(row.is_checked) === checked) return true;
    row.is_checked = checked;
    const amount = { ingredient_name: row.ingredient_name, quantity: row.quantity ?? 1, unit: row.unit || '', category: row.category };
    const ops = checked ? restock([amount]) : consume([amount]);
    return write(async () => {
      const out = [await supabase.from('meal_shopping_items').update({ is_checked: checked, updated_at: new Date().toISOString() }).eq('id', id)];
      for (const op of ops) out.push(await op());
      return out;
    });
  }

  async function deleteShoppingItem(id) {
    state.shopping = state.shopping.filter(s => s.id !== id);
    return write(() => supabase.from('meal_shopping_items').delete().eq('id', id));
  }

  async function clearChecked() {
    const ids = state.shopping.filter(s => s.is_checked).map(s => s.id);
    state.shopping = state.shopping.filter(s => !s.is_checked);
    return write(() => supabase.from('meal_shopping_items').delete().in('id', ids));
  }

  // -------------------------------------------------------------------------
  // Recipes
  // -------------------------------------------------------------------------
  /** Create or update a recipe with its full ingredient list. */
  async function saveRecipe(input) {
    const existing = input.id ? state.recipes.find(r => r.id === input.id) : null;
    const id = existing?.id || generateUUID();
    const recipe = {
      ...(existing || {}),
      id,
      household_id: household?.id,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      instructions: input.instructions?.trim() || null,
      prep_time_minutes: Math.max(1, Math.round(toNumber(input.prep_time_minutes, 30))),
      servings: Math.max(1, Math.round(toNumber(input.servings, 2))),
      tags: (input.tags || []).map(t => String(t).trim().toLowerCase()).filter(Boolean),
      category: null,
      image_url: input.image_url ?? existing?.image_url ?? null,
      recipe_ingredients: (input.recipe_ingredients || []).filter(i => String(i.ingredient_name || '').trim()).map(i => ingredientRow(i, id))
    };
    recipe.category = normalizeRecipeCategory(input.category) || guessRecipeCategory(recipe);
    if (existing) Object.assign(existing, recipe);
    else state.recipes.push(recipe);
    state.recipes.sort((a, b) => a.title.localeCompare(b.title));

    await write(async () => {
      const { recipe_ingredients, ...row } = recipe;
      row.updated_at = new Date().toISOString();
      const out = [await supabase.from('recipes').upsert(row, { onConflict: 'id' })];
      if (out[0].error) return out;
      if (existing) out.push(await supabase.from('recipe_ingredients').delete().eq('recipe_id', id));
      if (recipe_ingredients.length) out.push(await supabase.from('recipe_ingredients').insert(recipe_ingredients));
      return out;
    });
    return recipe;
  }

  async function deleteRecipe(id) {
    state.recipes = state.recipes.filter(r => r.id !== id);
    // Upcoming meals with this recipe are emptied; past ones stay as history (recipe_id is set null by the database)
    const today = todayISO();
    const upcoming = state.entries.filter(e => e.recipe_id === id && e.meal_date >= today);
    dropEntries(upcoming);
    state.entries.forEach(e => { if (e.recipe_id === id) e.recipe_id = null; });
    return write(async () => {
      const out = [];
      if (upcoming.length) out.push(await supabase.from('meal_plan_days').delete().in('id', upcoming.map(e => e.id)));
      out.push(await supabase.from('recipes').delete().eq('id', id));
      return out;
    });
  }

  async function addStarterRecipes() {
    const have = new Set(state.recipes.map(r => r.title.toLowerCase()));
    for (const r of STARTER_RECIPES) {
      if (!have.has(r.title.toLowerCase())) await saveRecipe({ ...r, id: null });
    }
  }

  // -------------------------------------------------------------------------
  await load();
  subscribe();

  return {
    state,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onError(fn) { errorListeners.add(fn); return () => errorListeners.delete(fn); },
    reload: () => (online ? loadRemote().then(emit).catch(e => fail('Could not reload your meals.', e)) : Promise.resolve()),
    destroy() {
      clearTimeout(reloadTimer);
      if (channel) supabase.removeChannel(channel);
      listeners.clear();
      errorListeners.clear();
    },
    recipeById,
    setMeal, clearMeal, setLeftovers, setCooked, answerPast, autoPlan,
    addPantryItem, updatePantryItem, deletePantryItem, toggleStaple,
    generateShopping, addShoppingItem, updateShoppingItem, setShoppingChecked, deleteShoppingItem, clearChecked,
    saveRecipe, deleteRecipe, addStarterRecipes
  };
}

export { ingredientKey };
