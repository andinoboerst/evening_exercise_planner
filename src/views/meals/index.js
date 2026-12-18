// Meal prep page: Week, Shop, Pantry and Recipes, on top of the meal store.
import { createMealStore } from './store.js';
import {
  renderShell, renderSheet, renderRecipeCards, renderPickerList, ingredientEditRow, lowStock, slotName
} from './render.js';
import { parseIngredientLine, toNumber, amountLabel, categoryOf, CATEGORIES, ingredientKey } from './ingredients.js';
import {
  entryAt, windowDates, todayISO, rankRecipes, pendingQuestions, computeNeeds, isLinked, linkedTo, leftoverTargets
} from './planning.js';
import { toast, confirmDialog } from '../../components/ui.js';
import { wakeLockService } from '../../services/wakeLock.js';
import { setRemindSource } from '../../components/remindPartner.js';
import { mealCards } from '../../components/remind/cards.js';

const TAB_KEY = 'andinu_meals_tab';

export async function mountMeals(container) {
  container.innerHTML = '<p class="mp-loading">Loading your meals…</p>';
  const store = await createMealStore();
  const { state } = store;

  const ui = {
    tab: sessionStorage.getItem(TAB_KEY) || 'week',
    sheet: null,
    recipeQuery: '',
    recipeTag: '',
    recipeCategory: '',
    shopMode: false,
    busy: false
  };
  let today = todayISO();
  // Remind partner: next meals first, or the shopping list first when that tab is open
  setRemindSource(() => {
    const cards = mealCards({ entries: state.entries, recipes: store.recipeById(), shopping: state.shopping, today: todayISO() });
    return ui.tab === 'shop' ? cards.reverse() : cards;
  });

  // -------------------------------------------------------------------------
  // View model
  // -------------------------------------------------------------------------
  function viewModel() {
    const dates = windowDates(today);
    const recipes = store.recipeById();
    const needs = computeNeeds(state.entries, recipes, dates);
    return {
      ...ui,
      loaded: state.loaded,
      today,
      dates,
      recipes,
      recipeList: state.recipes,
      entries: state.entries,
      pantry: state.pantry,
      pantryKeys: new Set(state.pantry.map(ingredientKey)),
      shopping: state.shopping,
      lastCooked: state.lastCooked,
      toBuy: state.shopping.filter(s => !s.is_checked).length,
      questions: pendingQuestions(state.entries, today),
      low: lowStock(needs, state.pantry),
      needs,
      rank: (slot) => rankRecipes(state.recipes, {
        pantry: state.pantry, slot, lastCooked: state.lastCooked, today,
        planned: new Set(state.entries.filter(e => dates.includes(e.meal_date) && e.recipe_id).map(e => e.recipe_id))
      })
    };
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  function render({ keepFocus = false } = {}) {
    if (!container.isConnected) return;
    const y = window.scrollY;
    const active = keepFocus ? document.activeElement?.getAttribute('data-input') : null;
    const sheetScroll = container.querySelector('.ui-sheet-body')?.scrollTop || 0;
    const vm = viewModel();
    container.innerHTML = renderShell(vm) + renderSheet(vm);
    document.body.classList.toggle('ui-sheet-open', Boolean(ui.sheet));
    window.scrollTo(0, y);
    const body = container.querySelector('.ui-sheet-body');
    if (body) body.scrollTop = sheetScroll;
    if (active) {
      const el = container.querySelector(`[data-input="${active}"]`);
      el?.focus();
      el?.setSelectionRange?.(el.value.length, el.value.length);
    }
  }

  function openSheet(sheet) {
    ui.sheet = sheet;
    render();
    const first = container.querySelector('.ui-sheet [data-input], .ui-sheet input, .ui-sheet button');
    if (sheet.type === 'picker' || sheet.type === 'edit-recipe') first?.focus();
  }
  function closeSheet() { ui.sheet = null; render(); }

  async function run(fn) {
    if (ui.busy) return;
    ui.busy = true;
    try { await fn(); } finally { ui.busy = false; render(); }
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const entryFor = () => (ui.sheet ? entryAt(state.entries, ui.sheet.date, ui.sheet.slot) : null);

  async function toggleLeftover(date, slot) {
    const source = entryFor();
    if (!source) return;
    const current = linkedTo(state.entries, source).map(l => ({ date: l.meal_date, slot: l.slot_type }));
    const on = current.some(t => t.date === date && t.slot === slot);
    if (on) return store.setLeftovers(source, current.filter(t => !(t.date === date && t.slot === slot)));
    const target = leftoverTargets(state.entries, source, windowDates(today)).find(t => t.date === date && t.slot === slot);
    if (target?.taken) {
      const r = store.recipeById().get(target.entry.recipe_id);
      const ok = await confirmDialog({
        title: `Replace ${slotName(date, slot, today)}?`,
        message: `${r?.title || target.entry.custom_meal_title} is planned there. It will be replaced by leftovers.`,
        confirmLabel: 'Replace'
      });
      if (!ok) return;
    }
    return store.setLeftovers(source, [...current, { date, slot }], { overwrite: true });
  }

  /** From the recipe box: put a recipe in a slot, or take it off again if it is already there. */
  async function assignRecipe(recipeId, date, slot) {
    const recipe = store.recipeById().get(recipeId);
    if (!recipe) return;
    const where = slotName(date, slot, today);
    const inSentence = where.replace(/^(Today|Tomorrow)/, w => w.toLowerCase());
    const e = entryAt(state.entries, date, slot);
    if (e && e.recipe_id === recipeId && !isLinked(e)) {
      if (linkedTo(state.entries, e).length) {
        const ok = await confirmDialog({ title: `Take it off ${inSentence}?`, message: 'Its leftovers are removed too.', confirmLabel: 'Remove', danger: true });
        if (!ok) return;
      }
      if (await store.clearMeal(date, slot)) toast(`Taken off ${inSentence}.`);
      return;
    }
    if (e && (e.recipe_id || e.custom_meal_title)) {
      const current = store.recipeById().get(e.recipe_id)?.title || e.custom_meal_title;
      const ok = await confirmDialog({
        title: `Replace ${current}?`,
        message: `${where} already has ${isLinked(e) ? 'leftovers of ' : ''}${current}. ${recipe.title} takes its place.`,
        confirmLabel: 'Replace'
      });
      if (!ok) return;
    }
    if (await store.setMeal(date, slot, { recipe_id: recipeId })) toast(`${recipe.title} planned for ${inSentence}.`);
  }

  async function shareList() {
    const open = state.shopping.filter(s => !s.is_checked);
    const byAisle = new Map(CATEGORIES.map(c => [c, []]));
    open.forEach(i => byAisle.get(categoryOf(i)).push(`- ${i.ingredient_name}${amountLabel(i) ? ` (${amountLabel(i)})` : ''}`));
    const text = ['Shopping list', ...[...byAisle].filter(([, l]) => l.length).flatMap(([c, l]) => ['', c, ...l])].join('\n');
    try {
      if (navigator.share) await navigator.share({ title: 'Shopping list', text });
      else { await navigator.clipboard.writeText(text); toast('Shopping list copied.'); }
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Could not share the list.', { kind: 'error' });
    }
  }

  function readRecipeForm(form) {
    const rows = [...form.querySelectorAll('.mp-ing-edit')].map(row => ({
      quantity: row.querySelector('[name=qty]').value.trim(),
      unit: row.querySelector('[name=unit]').value.trim(),
      ingredient_name: row.querySelector('[name=name]').value.trim()
    })).filter(i => i.ingredient_name);
    return {
      id: ui.sheet?.id || null,
      title: form.title.value,
      prep_time_minutes: form.time.value,
      servings: form.servings.value,
      category: form.category.value,
      tags: form.tags.value.split(','),
      description: form.description.value,
      instructions: form.instructions.value,
      recipe_ingredients: rows.map(i => ({ ...i, quantity: i.quantity === '' ? 1 : toNumber(i.quantity) }))
    };
  }

  const handlers = {
    tab: (el) => { ui.tab = el.dataset.tab; sessionStorage.setItem(TAB_KEY, ui.tab); ui.sheet = null; render(); window.scrollTo(0, 0); },
    pick: (el) => openSheet({ type: 'picker', date: el.dataset.date, slot: el.dataset.slot, query: '', tag: '', category: '' }),
    'open-meal': (el) => openSheet({ type: 'meal', date: el.dataset.date, slot: el.dataset.slot }),
    'close-sheet': () => closeSheet(),
    'close-sheet-backdrop': (el, e) => { if (e.target === el) closeSheet(); },
    'picker-tag': (el) => { ui.sheet.tag = ui.sheet.tag === el.dataset.tag ? '' : el.dataset.tag; render(); },
    'picker-cat': (el) => { ui.sheet.category = el.dataset.category; render(); },
    'recipe-cat': (el) => { ui.recipeCategory = el.dataset.category; render(); },
    'plan-recipe': (el) => openSheet({ type: 'assign', id: el.dataset.id }),
    assign: (el) => run(() => assignRecipe(ui.sheet.id, el.dataset.date, el.dataset.slot)),
    'recipe-tag': (el) => { ui.recipeTag = ui.recipeTag === el.dataset.tag ? '' : el.dataset.tag; render(); },
    choose: (el) => run(async () => {
      const { date, slot } = ui.sheet;
      await store.setMeal(date, slot, { recipe_id: el.dataset.id });
      ui.sheet = { type: 'meal', date, slot };
    }),
    free: (el) => run(async () => {
      const { date, slot } = ui.sheet;
      await store.setMeal(date, slot, { custom_meal_title: el.dataset.title });
      ui.sheet = null;
    }),
    'clear-meal': () => run(async () => {
      const e = entryFor();
      if (e && !isLinked(e) && linkedTo(state.entries, e).length) {
        const ok = await confirmDialog({ title: 'Remove this meal?', message: 'Its leftovers are removed too.', confirmLabel: 'Remove', danger: true });
        if (!ok) return;
      }
      await store.clearMeal(ui.sheet.date, ui.sheet.slot);
      ui.sheet = null;
    }),
    'toggle-cooked': () => run(async () => {
      const e = entryFor();
      if (!e) return;
      const before = state.pantry.length;
      await store.setCooked(e, !e.is_cooked);
      if (e.is_cooked && !isLinked(e)) toast(state.pantry.length < before ? 'Marked cooked. Used-up ingredients left the pantry.' : 'Marked cooked. Pantry updated.');
    }),
    'toggle-leftover': (el) => run(() => toggleLeftover(el.dataset.date, el.dataset.slot)),
    answer: (el) => run(async () => {
      const e = state.entries.find(x => x.id === el.dataset.id);
      if (e) await store.answerPast(e, el.dataset.cooked === '1');
    }),
    autoplan: () => run(async () => {
      const n = await store.autoPlan();
      toast(n ? `Planned ${n} meal${n === 1 ? '' : 's'}. Tap any to change it.` : 'Every meal is already planned.');
    }),
    generate: () => run(async () => {
      const planned = state.entries.some(e => windowDates(today).includes(e.meal_date) && e.recipe_id);
      if (!planned) { toast('Plan at least one meal with a recipe first.'); return; }
      const n = await store.generateShopping();
      ui.tab = 'shop';
      sessionStorage.setItem(TAB_KEY, 'shop');
      toast(n ? `${n} item${n === 1 ? '' : 's'} to buy. Things you have were left off.` : 'You already have everything for the plan.');
    }),
    'share-list': () => shareList(),
    'shop-mode': (el) => {
      ui.shopMode = el.checked;
      if (ui.shopMode) wakeLockService.requestLock?.(); else wakeLockService.releaseLock?.();
      render();
    },
    'edit-shop': (el) => openSheet({ type: 'edit-item', kind: 'shop', id: el.dataset.id }),
    'edit-pantry': (el) => openSheet({ type: 'edit-item', kind: 'pantry', id: el.dataset.id }),
    'delete-shop': (el) => run(() => store.deleteShoppingItem(el.dataset.id)),
    'clear-bought': () => run(() => store.clearChecked()),
    'delete-pantry': (el) => run(() => store.deletePantryItem(el.dataset.id)),
    staple: (el) => run(() => store.toggleStaple(el.dataset.id)),
    'low-to-list': (el) => run(async () => {
      const l = viewModel().low.find(x => x.normalized_name === el.dataset.key);
      if (l) {
        await store.addShoppingItem({ ingredient_name: l.ingredient_name, quantity: l.missing.quantity, unit: l.missing.unit });
        toast(`${l.ingredient_name} added to the shopping list.`);
      }
    }),
    'view-recipe': (el) => openSheet({ type: 'recipe', id: el.dataset.id }),
    'new-recipe': () => openSheet({ type: 'edit-recipe', id: null }),
    'edit-recipe': (el) => openSheet({ type: 'edit-recipe', id: el.dataset.id }),
    'delete-recipe': (el) => run(async () => {
      const r = store.recipeById().get(el.dataset.id);
      const ok = await confirmDialog({ title: `Delete ${r?.title || 'this recipe'}?`, message: 'Upcoming meals with it are cleared. Past meals stay in your history.', confirmLabel: 'Delete', danger: true });
      if (!ok) return;
      await store.deleteRecipe(el.dataset.id);
      ui.sheet = null;
    }),
    'add-starters': () => run(async () => { await store.addStarterRecipes(); toast('Added 6 starter recipes.'); }),
    'add-ing-row': () => {
      container.querySelector('.mp-ing-rows')?.insertAdjacentHTML('beforeend', ingredientEditRow());
      container.querySelector('.mp-ing-rows .mp-ing-edit:last-child [name=qty]')?.focus();
    },
    'remove-ing-row': (el) => el.closest('.mp-ing-edit')?.remove(),
    'toggle-paste': () => { const p = container.querySelector('.mp-paste'); if (p) { p.hidden = !p.hidden; if (!p.hidden) p.querySelector('textarea').focus(); } },
    'parse-paste': () => {
      const ta = container.querySelector('.mp-paste textarea');
      const lines = (ta?.value || '').split('\n').map(parseIngredientLine).filter(Boolean);
      if (!lines.length) return;
      const rows = container.querySelector('.mp-ing-rows');
      // Drop untouched blank rows first
      rows.querySelectorAll('.mp-ing-edit').forEach(r => { if (![...r.querySelectorAll('input')].some(i => i.value.trim())) r.remove(); });
      rows.insertAdjacentHTML('beforeend', lines.map(ingredientEditRow).join(''));
      ta.value = '';
      container.querySelector('.mp-paste').hidden = true;
      toast(`Added ${lines.length} ingredient${lines.length === 1 ? '' : 's'}. Check the amounts.`);
    }
  };

  // -------------------------------------------------------------------------
  // Events (delegated once on the container)
  // -------------------------------------------------------------------------
  const onClick = (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !container.contains(el) || el.matches('input[type=checkbox]')) return;
    const fn = handlers[el.dataset.action];
    if (fn) fn(el, e);
  };

  const onChange = (e) => {
    const el = e.target;
    if (el.dataset.action === 'check') store.setShoppingChecked(el.dataset.id, el.checked).then(() => render());
    else if (el.dataset.action === 'shop-mode') handlers['shop-mode'](el);
  };

  const onInput = (e) => {
    const el = e.target;
    if (el.dataset.input === 'recipe-query') {
      ui.recipeQuery = el.value;
      const region = container.querySelector('[data-region="recipe-cards"]');
      if (region) region.innerHTML = renderRecipeCards(viewModel());
    } else if (el.dataset.input === 'picker-query' && ui.sheet) {
      ui.sheet.query = el.value;
      const region = container.querySelector('[data-region="picker-list"]');
      if (region) region.innerHTML = renderPickerList(viewModel(), ui.sheet);
    }
  };

  const onSubmit = (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.form;
    if (kind === 'add-shop' || kind === 'add-pantry') {
      const parsed = parseIngredientLine(form.line.value);
      if (!parsed) return;
      const hasNumber = /\d|^an?\s/i.test(form.line.value.trim());
      const item = { ingredient_name: parsed.ingredient_name, quantity: hasNumber ? parsed.quantity : null, unit: parsed.unit };
      run(async () => {
        if (kind === 'add-shop') await store.addShoppingItem(item);
        else await store.addPantryItem(item);
      }).then(() => container.querySelector(`[data-form="${kind}"] input`)?.focus());
    } else if (kind === 'free-meal') {
      const title = form.title.value.trim();
      if (!title) return;
      const { date, slot } = ui.sheet;
      run(async () => { await store.setMeal(date, slot, { custom_meal_title: title }); ui.sheet = null; });
    } else if (kind === 'recipe') {
      const data = readRecipeForm(form);
      if (!data.title.trim()) return;
      run(async () => {
        const saved = await store.saveRecipe(data);
        ui.sheet = { type: 'recipe', id: saved.id };
        toast('Recipe saved.');
      });
    } else if (kind === 'item') {
      const { kind: list, id } = ui.sheet;
      const patch = {
        ingredient_name: form.name.value.trim(),
        quantity: form.qty.value.trim(),
        unit: form.unit.value.trim(),
        category: form.category.value
      };
      run(async () => {
        if (list === 'shop') await store.updateShoppingItem(id, patch);
        else await store.updatePantryItem(id, patch);
        ui.sheet = null;
      });
    }
  };

  const onKey = (e) => { if (e.key === 'Escape' && ui.sheet) closeSheet(); };

  const onVisible = async () => {
    if (document.visibilityState !== 'visible') return;
    if (todayISO() !== today) today = todayISO();
    await store.reload();
    render();
  };

  container.addEventListener('click', onClick);
  container.addEventListener('change', onChange);
  container.addEventListener('input', onInput);
  container.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisible);

  // Don't redraw over a form someone is typing in; it redraws when the form closes
  const offChange = store.onChange(() => { if (!ui.busy && ui.sheet?.type?.startsWith('edit')) return; render({ keepFocus: true }); });
  const offError = store.onError((msg) => toast(msg, { kind: 'error' }));
  render();

  return function unmountMeals() {
    offChange();
    offError();
    store.destroy();
    wakeLockService.releaseLock?.();
    document.body.classList.remove('ui-sheet-open');
    container.removeEventListener('click', onClick);
    container.removeEventListener('change', onChange);
    container.removeEventListener('input', onInput);
    container.removeEventListener('submit', onSubmit);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

