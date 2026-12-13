import { describe, it, expect } from 'vitest';
import {
  computeNeeds, buildShoppingList, planConsumption, planRestock, ingredientsUsed,
  pendingQuestions, rankRecipes, autoPlan, weekStart, leftoverTargets, windowDates
} from '../src/views/meals/planning.js';

const pasta = {
  id: 'r1', title: 'Pasta', tags: ['pasta'], prep_time_minutes: 15,
  recipe_ingredients: [
    { ingredient_name: 'Spaghetti', quantity: 250, unit: 'g' },
    { ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' },
    { ingredient_name: 'Olive oil', quantity: 4, unit: 'tbsp' },
    { ingredient_name: 'Parmesan', quantity: 40, unit: 'g' }
  ]
};
const salad = {
  id: 'r2', title: 'Salad', tags: ['salad', 'quick'], prep_time_minutes: 10,
  recipe_ingredients: [{ ingredient_name: 'Cucumber', quantity: 1, unit: 'whole' }, { ingredient_name: 'Garlic', quantity: 1, unit: 'clove' }]
};
const byId = new Map([[pasta.id, pasta], [salad.id, salad]]);
const dates = windowDates('2026-12-14', 7);

describe('shopping needs', () => {
  const entries = [
    { id: 'a', meal_date: '2026-12-14', slot_type: 'dinner', recipe_id: 'r1', servings_multiplier: 2 },
    { id: 'b', meal_date: '2026-12-15', slot_type: 'lunch', recipe_id: 'r1', servings_multiplier: 0, source_meal_prep_id: 'a' },
    { id: 'c', meal_date: '2026-12-16', slot_type: 'lunch', recipe_id: 'r2', servings_multiplier: 1 },
    { id: 'd', meal_date: '2026-12-30', slot_type: 'lunch', recipe_id: 'r2', servings_multiplier: 1 }
  ];

  it('scales meal prep, skips leftovers and days outside the window', () => {
    const needs = computeNeeds(entries, byId, dates);
    const garlic = needs.find(n => n.normalized_name === 'garlic');
    expect([garlic.quantity, garlic.unit]).toEqual([9, 'cloves']);
    expect(needs.find(n => n.normalized_name === 'spaghetti').quantity).toBe(500);
    expect(needs.find(n => n.normalized_name === 'cucumber').quantity).toBe(1);
  });

  it('subtracts the pantry and keeps manual items', () => {
    const needs = computeNeeds(entries, byId, dates);
    const pantry = [{ ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' }, { ingredient_name: 'Spaghetti', quantity: 1, unit: 'kg' }];
    const list = buildShoppingList(needs, pantry, [{ ingredient_name: 'Cucumbers', is_checked: false }]);
    const names = list.map(i => i.normalized_name).sort();
    expect(names).toEqual(['garlic', 'olive oil', 'parmesan']);
    expect(list.find(i => i.normalized_name === 'garlic').quantity).toBe(5);
    expect(list.every(i => i.source === 'plan')).toBe(true);
  });
});

describe('pantry use', () => {
  const pantry = [
    { id: 'p1', ingredient_name: 'Parmesan', quantity: 100, unit: 'g' },
    { id: 'p2', ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' },
    { id: 'p3', ingredient_name: 'Olive oil', quantity: 1, unit: 'bottle' }
  ];

  it('subtracts only what was used and never touches staples', () => {
    const used = ingredientsUsed({ servings_multiplier: 1 }, pasta);
    expect(used.map(u => u.ingredient_name)).toEqual(['Spaghetti', 'Garlic', 'Parmesan']);
    const plan = planConsumption(pantry, used);
    expect(plan.updates).toEqual([{ id: 'p1', quantity: 60, unit: 'g' }]);
    expect(plan.removals).toEqual(['p2']);
  });

  it('gives amounts back, creating rows that were used up', () => {
    const plan = planRestock([pantry[0]], [{ ingredient_name: 'Parmesan', quantity: 40, unit: 'g' }, { ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' }]);
    expect(plan.updates).toEqual([{ id: 'p1', quantity: 140, unit: 'g' }]);
    expect(plan.inserts[0]).toMatchObject({ ingredient_name: 'Garlic', quantity: 4, unit: 'cloves', category: 'Produce' });
  });

  it('asks about past meals that were not marked', () => {
    const entries = [
      { id: 'x', meal_date: '2026-12-12', slot_type: 'dinner', recipe_id: 'r1' },
      { id: 'y', meal_date: '2026-12-12', slot_type: 'lunch', recipe_id: 'r1', is_cooked: true },
      { id: 'z', meal_date: '2026-12-13', slot_type: 'lunch', recipe_id: 'r1', source_meal_prep_id: 'x' },
      { id: 'w', meal_date: '2026-12-11', slot_type: 'dinner', recipe_id: 'r2', skipped: true }
    ];
    expect(pendingQuestions(entries, '2026-12-14').map(e => e.id)).toEqual(['x']);
  });
});

describe('suggestions', () => {
  it('prefers lunch-friendly recipes for lunch and avoids recent ones', () => {
    expect(rankRecipes([pasta, salad], { slot: 'lunch' })[0].recipe.id).toBe('r2');
    const recent = new Map([['r2', '2026-12-13']]);
    expect(rankRecipes([pasta, salad], { slot: 'lunch', lastCooked: recent, today: '2026-12-14' })[0].recipe.id).toBe('r1');
  });

  it('fills only empty slots', () => {
    const entries = [{ meal_date: '2026-12-14', slot_type: 'lunch', custom_meal_title: 'Eating out' }];
    const picks = autoPlan(entries, [pasta, salad], ['2026-12-14'], {}, () => 0);
    expect(picks).toEqual([{ date: '2026-12-14', slot: 'dinner', recipe_id: 'r1' }]);
  });
});

describe('dates and leftovers', () => {
  it('finds the Monday of a week', () => {
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });

  it('offers later slots for leftovers and marks taken ones', () => {
    const src = { id: 'a', meal_date: '2026-12-14', slot_type: 'dinner', recipe_id: 'r1' };
    const entries = [src, { id: 'b', meal_date: '2026-12-15', slot_type: 'lunch', recipe_id: 'r2' }];
    const t = leftoverTargets(entries, src, dates.slice(0, 2));
    expect(t.map(x => `${x.date} ${x.slot} ${x.taken}`)).toEqual(['2026-12-15 lunch true', '2026-12-15 dinner false']);
  });
});
