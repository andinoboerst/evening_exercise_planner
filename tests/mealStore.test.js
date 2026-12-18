import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory Supabase: enough of the query builder for the meal store.
const db = {};
let failTable = null;
function table(name) { return (db[name] ||= []); }

function query(name) {
  const filters = [];
  let op = 'select';
  let payload = null;
  let upsertKey = 'id';
  let single = false;
  const q = {
    select() { return q; },
    order() { return q; },
    limit() { return q; },
    eq(col, v) { filters.push(r => r[col] === v); return q; },
    gte(col, v) { filters.push(r => r[col] >= v); return q; },
    in(col, vs) { filters.push(r => vs.includes(r[col])); return q; },
    insert(rows) { op = 'insert'; payload = [].concat(rows); return q; },
    upsert(rows, opts) { op = 'upsert'; payload = [].concat(rows); upsertKey = opts?.onConflict || 'id'; return q; },
    update(patch) { op = 'update'; payload = patch; return q; },
    delete() { op = 'delete'; return q; },
    maybeSingle() { single = true; return q; },
    single() { single = true; return q; },
    then(resolve, reject) {
      let result;
      if (failTable === name && op !== 'select') result = { data: null, error: { message: 'offline' } };
      else {
        const rows = table(name);
        const match = (r) => filters.every(f => f(r));
        let data;
        if (op === 'select') {
          data = rows.filter(match).map(r => name === 'recipes'
            ? { ...r, recipe_ingredients: table('recipe_ingredients').filter(i => i.recipe_id === r.id) }
            : { ...r });
        } else if (op === 'insert') {
          payload.forEach(r => rows.push({ id: r.id || crypto.randomUUID(), ...r }));
          data = payload;
        } else if (op === 'upsert') {
          const keys = upsertKey.split(',');
          data = payload.map(r => {
            const row = { id: r.id || crypto.randomUUID(), ...r };
            const existing = rows.find(x => keys.every(k => x[k] === row[k]));
            if (existing) Object.assign(existing, r); else rows.push(row);
            return existing || row;
          });
        } else if (op === 'update') {
          rows.filter(match).forEach(r => Object.assign(r, payload));
          data = null;
        } else if (op === 'delete') {
          db[name] = rows.filter(r => !match(r));
          data = null;
        }
        if (single) data = Array.isArray(data) ? data[0] ?? null : data;
        result = { data, error: null };
      }
      return Promise.resolve(result).then(resolve, reject);
    }
  };
  return q;
}

vi.mock('../src/services/supabase.js', () => ({
  isSupabaseConfigured: true,
  generateUUID: () => crypto.randomUUID(),
  getActiveHousehold: async () => ({ id: 'h1' }),
  supabase: { from: (t) => query(t) }
}));

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = {};

const { createMealStore } = await import('../src/views/meals/store.js');
const { todayISO, addDays } = await import('../src/views/meals/planning.js');

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  failTable = null;
});

async function storeWithPasta() {
  const store = await createMealStore();
  const recipe = await store.saveRecipe({
    title: 'Pasta', prep_time_minutes: 15, servings: 2, tags: ['pasta'],
    recipe_ingredients: [
      { ingredient_name: 'Spaghetti', quantity: 250, unit: 'g' },
      { ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' },
      { ingredient_name: 'Olive oil', quantity: 2, unit: 'tbsp' }
    ]
  });
  return { store, recipe };
}

describe('meal store with Supabase', () => {
  it('saves a meal into the plan for its own week and keeps leftovers linked', async () => {
    const { store, recipe } = await storeWithPasta();
    const today = todayISO();
    await store.setMeal(today, 'dinner', { recipe_id: recipe.id });
    const dinner = store.state.entries[0];
    await store.setLeftovers(dinner, [{ date: addDays(today, 1), slot: 'lunch' }]);

    expect(db.meal_plans.length).toBeGreaterThanOrEqual(1);
    const rows = db.meal_plan_days;
    expect(rows).toHaveLength(2);
    const src = rows.find(r => r.slot_type === 'dinner');
    const lunch = rows.find(r => r.slot_type === 'lunch');
    expect(Number(src.servings_multiplier)).toBe(2);
    expect(lunch.source_meal_prep_id).toBe(src.id);
    expect(Number(lunch.servings_multiplier)).toBe(0);
  });

  it('keeps hand-added items when the list is regenerated and buys only the shortfall', async () => {
    const { store, recipe } = await storeWithPasta();
    await store.addPantryItem({ ingredient_name: 'Garlic', quantity: 2, unit: 'cloves' });
    await store.addShoppingItem({ ingredient_name: 'Eggs', quantity: 6, unit: '' });
    await store.setMeal(todayISO(), 'dinner', { recipe_id: recipe.id });
    await store.generateShopping();
    await store.generateShopping();

    const names = db.meal_shopping_items.map(i => `${i.ingredient_name} ${i.quantity}${i.unit} ${i.source}`).sort();
    expect(names).toEqual(['Eggs 6 manual', 'Garlic 2cloves plan', 'Olive oil 2tbsp plan', 'Spaghetti 250g plan']);
  });

  it('adds bought amounts to the pantry and takes them out again on untick', async () => {
    const { store } = await storeWithPasta();
    await store.addPantryItem({ ingredient_name: 'Rice', quantity: 200, unit: 'g' });
    await store.addShoppingItem({ ingredient_name: 'Rice', quantity: 500, unit: 'g' });
    const item = db.meal_shopping_items[0];
    await store.setShoppingChecked(item.id, true);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Rice').quantity).toBe(700);
    await store.setShoppingChecked(item.id, false);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Rice').quantity).toBe(200);
  });

  it('subtracts what cooking used and gives it back on undo', async () => {
    const { store, recipe } = await storeWithPasta();
    await store.addPantryItem({ ingredient_name: 'Spaghetti', quantity: 1, unit: 'kg' });
    await store.addPantryItem({ ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' });
    await store.setMeal(todayISO(), 'dinner', { recipe_id: recipe.id });
    const e = store.state.entries[0];

    await store.setCooked(e, true);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Spaghetti').quantity).toBe(750);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Garlic')).toBeUndefined();

    await store.setCooked(e, false);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Spaghetti').quantity).toBe(1);
    expect(db.pantry_items.find(p => p.ingredient_name === 'Garlic').quantity).toBe(4);
  });

  it('reports a failed save and reloads the saved state', async () => {
    const { store } = await storeWithPasta();
    const errors = [];
    store.onError(m => errors.push(m));
    failTable = 'pantry_items';
    await store.addPantryItem({ ingredient_name: 'Rice', quantity: 1, unit: 'kg' });
    expect(errors).toHaveLength(1);
    expect(store.state.pantry).toHaveLength(0);
  });

  it('saves a recipe category, matching built-in names and guessing when left empty', async () => {
    const { store, recipe } = await storeWithPasta();
    expect(db.recipes.find(r => r.id === recipe.id).category).toBe('Pasta & noodles');
    await store.saveRecipe({ ...recipe, category: 'soups & STEWS' });
    expect(db.recipes.find(r => r.id === recipe.id).category).toBe('Soups & stews');
    await store.saveRecipe({ ...recipe, category: 'Date night' });
    expect(db.recipes.find(r => r.id === recipe.id).category).toBe('Date night');
  });

  it('plans a recipe on a chosen day straight from the recipe box', async () => {
    const { store, recipe } = await storeWithPasta();
    const day = addDays(todayISO(), 2);
    await store.setMeal(day, 'lunch', { recipe_id: recipe.id });
    expect(db.meal_plan_days).toHaveLength(1);
    expect(db.meal_plan_days[0]).toMatchObject({ meal_date: day, slot_type: 'lunch', recipe_id: recipe.id });
  });

  it('never re-adds starter recipes on its own', async () => {
    const store = await createMealStore();
    expect(store.state.recipes).toEqual([]);
    await store.addStarterRecipes();
    expect(db.recipes).toHaveLength(6);
    await store.addStarterRecipes();
    expect(db.recipes).toHaveLength(6);
  });
});
