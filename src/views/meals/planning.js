// Pure planning logic: dates, meal prep links, shopping needs, pantry use and suggestions.
import {
  aggregateIngredients, shortfall, subtractFromRow, addToRow, ingredientKey,
  isStapleName, isStapleItem, toNumber, round2, categoryOf
} from './ingredients.js';

export const SLOTS = ['lunch', 'dinner'];
export const SLOT_LABEL = { lunch: 'Lunch', dinner: 'Dinner' };

// ---------------------------------------------------------------------------
// Dates (local calendar days as YYYY-MM-DD)
// ---------------------------------------------------------------------------
const pad2 = (n) => String(n).padStart(2, '0');
export const toISO = (dt) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const dt = parseISO(s); dt.setDate(dt.getDate() + n); return toISO(dt); };
export const todayISO = (now = new Date()) => toISO(now);
export const windowDates = (start, n = 7) => Array.from({ length: n }, (_, i) => addDays(start, i));
/** Monday of the week that contains `s`. */
export const weekStart = (s) => { const dt = parseISO(s); return addDays(s, -((dt.getDay() + 6) % 7)); };
export const dayOfWeek = (s) => (parseISO(s).getDay() + 6) % 7; // 0 = Monday
export const slotOrder = (date, slot) => `${date}|${SLOTS.indexOf(slot)}`;

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------
export const entryAt = (entries, date, slot) => entries.find(e => e.meal_date === date && e.slot_type === slot) || null;
export const isLinked = (e) => Boolean(e?.source_meal_prep_id);
export const linkedTo = (entries, source) => entries
  .filter(e => e.source_meal_prep_id === source.id)
  .sort((a, b) => slotOrder(a.meal_date, a.slot_type).localeCompare(slotOrder(b.meal_date, b.slot_type)));
/** How many meals' worth this entry cooks (a linked leftover cooks nothing). */
export const portionsOf = (e) => (isLinked(e) ? 0 : Math.max(0, toNumber(e?.servings_multiplier, 1)));

/** Slots after `date`/`slot` within the window that could take leftovers (empty or already linked to this source). */
export function leftoverTargets(entries, source, dates) {
  const after = slotOrder(source.meal_date, source.slot_type);
  const out = [];
  for (const d of dates) {
    for (const s of SLOTS) {
      if (slotOrder(d, s) <= after) continue;
      const e = entryAt(entries, d, s);
      out.push({ date: d, slot: s, entry: e, taken: Boolean(e && (e.recipe_id || e.custom_meal_title) && e.source_meal_prep_id !== source.id) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Shopping
// ---------------------------------------------------------------------------
const shortDay = (s) => parseISO(s).toLocaleDateString(undefined, { weekday: 'short' });
export const mealLabel = (date, slot) => `${shortDay(date)} ${slot}`;

/** Every ingredient needed for the planned meals on `dates`, summed, each with the meals it is for. */
export function computeNeeds(entries, recipesById, dates) {
  const inWindow = new Set(dates);
  const raw = [];
  for (const e of entries) {
    if (!inWindow.has(e.meal_date) || e.is_cooked) continue;
    const recipe = recipesById.get(e.recipe_id);
    const mult = portionsOf(e);
    if (!recipe || mult <= 0) continue;
    for (const ing of recipe.recipe_ingredients || []) {
      raw.push({ ...ing, quantity: toNumber(ing.quantity) * mult, source: mealLabel(e.meal_date, e.slot_type) });
    }
  }
  return aggregateIngredients(raw);
}

/**
 * The shopping list for `needs`: what the pantry does not cover, minus what is already on
 * the list as an unchecked manual item.
 */
export function buildShoppingList(needs, pantry, manualItems = []) {
  const manual = new Set(manualItems.filter(i => !i.is_checked).map(ingredientKey));
  const out = [];
  for (const n of needs) {
    if (manual.has(n.normalized_name)) continue;
    const miss = shortfall(n, pantry);
    if (!miss) continue;
    out.push({
      ingredient_name: n.ingredient_name,
      normalized_name: n.normalized_name,
      quantity: miss.quantity,
      unit: miss.unit,
      category: n.category,
      note: n.sources.length ? `for ${n.sources.join(', ')}` : null,
      source: 'plan'
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pantry use
// ---------------------------------------------------------------------------
/** Non-staple ingredient amounts that cooking `entry` uses. */
export function ingredientsUsed(entry, recipe) {
  const mult = portionsOf(entry);
  if (!recipe || mult <= 0) return [];
  return (recipe.recipe_ingredients || [])
    .filter(ing => !isStapleName(ing.ingredient_name, ing.category))
    .map(ing => ({ ingredient_name: ing.ingredient_name, quantity: round2(toNumber(ing.quantity) * mult), unit: ing.unit || '' }));
}

/**
 * What subtracting `used` does to the pantry: rows to update and rows used up.
 * Staple rows are never touched.
 */
export function planConsumption(pantry, used) {
  const updates = new Map();
  const removals = new Set();
  for (const u of used) {
    const key = ingredientKey(u);
    const row = pantry.find(p => ingredientKey(p) === key && !removals.has(p.id));
    if (!row || isStapleItem(row)) continue;
    const current = updates.has(row.id) ? { ...row, ...updates.get(row.id) } : row;
    const left = subtractFromRow(current, u);
    if (left) updates.set(row.id, left);
    else { updates.delete(row.id); removals.add(row.id); }
  }
  return { updates: [...updates].map(([id, v]) => ({ id, ...v })), removals: [...removals] };
}

/** What giving `amounts` back to the pantry does: rows to update and rows to create. */
export function planRestock(pantry, amounts) {
  const updates = new Map();
  const inserts = new Map();
  for (const a of amounts) {
    const key = ingredientKey(a);
    const row = pantry.find(p => ingredientKey(p) === key);
    if (row) {
      if (isStapleItem(row)) continue;
      const current = updates.has(row.id) ? { ...row, ...updates.get(row.id) } : row;
      updates.set(row.id, addToRow(current, a));
    } else if (inserts.has(key)) {
      const cur = inserts.get(key);
      inserts.set(key, { ...cur, ...addToRow(cur, a) });
    } else {
      inserts.set(key, {
        ingredient_name: a.ingredient_name,
        normalized_name: key,
        quantity: round2(toNumber(a.quantity)),
        unit: a.unit || '',
        category: categoryOf(a)
      });
    }
  }
  return { updates: [...updates].map(([id, v]) => ({ id, ...v })), inserts: [...inserts.values()] };
}

/** Past meals with a recipe that nobody has marked cooked or skipped yet. */
export function pendingQuestions(entries, today) {
  return entries
    .filter(e => e.meal_date < today && e.recipe_id && !isLinked(e) && !e.is_cooked && !e.skipped && !e.ingredients_consumed)
    .sort((a, b) => slotOrder(a.meal_date, a.slot_type).localeCompare(slotOrder(b.meal_date, b.slot_type)));
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------
export const SLOT_TAGS = { lunch: ['quick', 'salad', 'sandwich'], dinner: ['healthy', 'pasta', 'comfort', 'quick'] };

/** Share of a recipe's non-staple ingredients the pantry holds. */
export function pantryCoverage(recipe, pantry) {
  const ings = (recipe?.recipe_ingredients || []).filter(i => !isStapleName(i.ingredient_name, i.category));
  if (!ings.length) return { have: 0, total: 0, ratio: 0 };
  const keys = new Set(pantry.map(ingredientKey));
  const have = ings.filter(i => keys.has(ingredientKey(i))).length;
  return { have, total: ings.length, ratio: have / ings.length };
}

/**
 * Rank recipes for a slot. Higher is better: pantry coverage, slot-friendly tags,
 * not cooked recently, not already planned in the window.
 */
export function rankRecipes(recipes, { pantry = [], slot = 'dinner', lastCooked = new Map(), planned = new Set(), today = todayISO() } = {}) {
  const tags = SLOT_TAGS[slot] || [];
  return recipes
    .map(r => {
      let score = pantryCoverage(r, pantry).ratio * 20;
      if ((r.tags || []).some(t => tags.includes(String(t).toLowerCase()))) score += 8;
      if (slot === 'lunch' && toNumber(r.prep_time_minutes, 30) <= 20) score += 4;
      if (planned.has(r.id)) score -= 25;
      const last = lastCooked.get(r.id);
      if (last) {
        const days = (parseISO(today) - parseISO(last)) / 86400000;
        if (days < 14) score -= (14 - days);
      }
      return { recipe: r, score };
    })
    .sort((a, b) => b.score - a.score || String(a.recipe.title).localeCompare(String(b.recipe.title)));
}

/**
 * Pick recipes for every empty slot in `dates`. Returns [{ date, slot, recipe_id }].
 * `random` picks among the top 3 so repeated runs vary; pass () => 0 for a stable result.
 */
export function autoPlan(entries, recipes, dates, ctx = {}, random = Math.random) {
  if (!recipes.length) return [];
  const planned = new Set(entries.filter(e => dates.includes(e.meal_date) && e.recipe_id).map(e => e.recipe_id));
  const picks = [];
  for (const date of dates) {
    for (const slot of SLOTS) {
      const e = entryAt(entries, date, slot);
      if (e && (e.recipe_id || e.custom_meal_title)) continue;
      const ranked = rankRecipes(recipes, { ...ctx, slot, planned });
      const top = ranked.slice(0, Math.min(3, ranked.length));
      const pick = top[Math.min(top.length - 1, Math.floor(random() * top.length))].recipe;
      planned.add(pick.id);
      picks.push({ date, slot, recipe_id: pick.id });
    }
  }
  return picks;
}
