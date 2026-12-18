// HTML for the meal prep page. Every function takes a view model and returns a string;
// events are wired in index.js through data-action attributes.
import {
  Sun, Moon, Plus, Check, Clock, ShoppingCart, Search, X, Trash2, Pencil, Sparkles,
  Share2, Utensils, Users, Repeat, Star, CircleHelp, ListPlus, Refrigerator, BookOpen, CalendarPlus, Tag
} from 'lucide';
import { icon } from '../../components/ui.js';
import { remindButton } from '../../components/remindPartner.js';
import { escapeHtml as esc } from '../../utils/escapeHtml.js';
import {
  amountLabel, categoryOf, CATEGORIES, COMMON_UNITS, formatQty, toNumber, ingredientKey, isStapleItem, shortfall
} from './ingredients.js';
import {
  SLOTS, SLOT_LABEL, entryAt, isLinked, linkedTo, portionsOf, parseISO, addDays, pantryCoverage, leftoverTargets
} from './planning.js';
import { recipeCategoryOf, usedRecipeCategories, groupByRecipeCategory, categoryChoices } from './recipeCategories.js';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const SLOT_ICON = { lunch: Sun, dinner: Moon };
const fmt = (s, opts) => parseISO(s).toLocaleDateString(undefined, opts);
export const dayTitle = (date, today) => (date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : fmt(date, { weekday: 'long' }));
export const shortDate = (date) => fmt(date, { month: 'short', day: 'numeric' });
export const slotName = (date, slot, today) => `${dayTitle(date, today)} ${SLOT_LABEL[slot].toLowerCase()}`;

function sinceLabel(date, today) {
  if (!date) return 'Not cooked yet';
  const days = Math.round((parseISO(today) - parseISO(date)) / 86400000);
  if (days <= 0) return 'Cooked today';
  if (days === 1) return 'Cooked yesterday';
  if (days < 14) return `Cooked ${days} days ago`;
  if (days < 60) return `Cooked ${Math.round(days / 7)} weeks ago`;
  return `Cooked ${Math.round(days / 30)} months ago`;
}

const chip = (text, cls = '') => `<span class="ui-chip ${cls}">${text}</span>`;
const categoryChip = (r) => chip(`${icon(Tag, { size: 13 })}${esc(recipeCategoryOf(r))}`);
const timeChip = (r) => (r?.prep_time_minutes ? chip(`${icon(Clock, { size: 13 })}${esc(r.prep_time_minutes)} min`) : '');

function coverageChip(recipe, pantry) {
  const c = pantryCoverage(recipe, pantry);
  if (!c.total) return '';
  return chip(`${icon(Refrigerator, { size: 13 })}${c.have}/${c.total} at home`, c.ratio >= 0.75 ? 'accent' : '');
}

function emptyState(title, text, actions = '') {
  return `<div class="ui-empty"><h3>${esc(title)}</h3><p>${esc(text)}</p>${actions ? `<div class="mp-empty-actions">${actions}</div>` : ''}</div>`;
}

const unitOptions = () => `<datalist id="mp-units">${COMMON_UNITS.map(u => `<option value="${u}"></option>`).join('')}</datalist>`;

// ---------------------------------------------------------------------------
// Page shell
// ---------------------------------------------------------------------------
export function renderShell(vm) {
  const tabs = [
    ['week', 'Week', ''],
    ['shop', 'Shop', vm.toBuy ? `<span class="ui-badge">${vm.toBuy}</span>` : ''],
    ['pantry', 'Pantry', ''],
    ['recipes', 'Recipes', '']
  ];
  return `
    <div class="mp">
      <header class="mp-header">
        <div>
          <h1 class="ui-page-title">Meals</h1>
          <p class="mp-subtitle">${esc(shortDate(vm.dates[0]))} to ${esc(shortDate(vm.dates[6]))}</p>
        </div>
        ${remindButton()}
      </header>
      <nav class="ui-tabs mp-tabs" role="tablist" aria-label="Meal prep sections">
        ${tabs.map(([id, label, badge]) => `
          <button class="ui-tab ${vm.tab === id ? 'active' : ''}" role="tab" aria-selected="${vm.tab === id}" data-action="tab" data-tab="${id}">${label}${badge}</button>`).join('')}
      </nav>
      <div class="mp-body">${vm.loaded ? renderTab(vm) : '<p class="mp-loading">Loading your meals…</p>'}</div>
      ${unitOptions()}
    </div>`;
}

function renderTab(vm) {
  switch (vm.tab) {
    case 'shop': return renderShop(vm);
    case 'pantry': return renderPantry(vm);
    case 'recipes': return renderRecipes(vm);
    default: return renderWeek(vm);
  }
}

// ---------------------------------------------------------------------------
// Week
// ---------------------------------------------------------------------------
function renderQuestions(vm) {
  if (!vm.questions.length) return '';
  return `
    <section class="mp-questions">
      ${vm.questions.slice(0, 3).map(e => {
        const r = vm.recipes.get(e.recipe_id);
        return `
          <div class="mp-question ui-card">
            <span class="mp-question-icon">${icon(CircleHelp)}</span>
            <p>Did you cook <strong>${esc(r?.title || 'this meal')}</strong> for ${esc(fmt(e.meal_date, { weekday: 'long' }))} ${SLOT_LABEL[e.slot_type].toLowerCase()}?</p>
            <div class="mp-question-actions">
              <button class="ui-btn ui-btn-sm ui-btn-secondary" data-action="answer" data-id="${e.id}" data-cooked="0">No</button>
              <button class="ui-btn ui-btn-sm ui-btn-primary" data-action="answer" data-id="${e.id}" data-cooked="1">Yes, cooked</button>
            </div>
          </div>`;
      }).join('')}
    </section>`;
}

function renderSlotRow(vm, date, slot) {
  const e = entryAt(vm.entries, date, slot);
  const r = e ? vm.recipes.get(e.recipe_id) : null;
  const label = `<span class="mp-slot-label">${icon(SLOT_ICON[slot], { size: 16 })}${SLOT_LABEL[slot]}</span>`;

  if (!e || (!r && !e.custom_meal_title)) {
    return `
      <div class="mp-slot is-empty">
        ${label}
        <button class="mp-slot-add" data-action="pick" data-date="${date}" data-slot="${slot}">${icon(Plus, { size: 16 })}Add ${SLOT_LABEL[slot].toLowerCase()}</button>
      </div>`;
  }

  const meta = [];
  if (isLinked(e)) {
    const src = vm.entries.find(s => s.id === e.source_meal_prep_id);
    meta.push(chip(`${icon(Repeat, { size: 13 })}Leftovers${src ? ` from ${esc(fmt(src.meal_date, { weekday: 'short' }))}` : ''}`, 'accent'));
  } else if (r) {
    meta.push(timeChip(r));
    const extra = linkedTo(vm.entries, e).length;
    if (extra) meta.push(chip(`${icon(Repeat, { size: 13 })}+${extra} for later`, 'accent'));
  }
  if (e.is_cooked) meta.push(chip(`${icon(Check, { size: 13 })}${isLinked(e) ? 'Eaten' : 'Cooked'}`, 'accent'));

  return `
    <div class="mp-slot ${e.is_cooked ? 'is-done' : ''}">
      ${label}
      <button class="mp-slot-meal" data-action="open-meal" data-date="${date}" data-slot="${slot}">
        <span class="mp-slot-title">${esc(r?.title || e.custom_meal_title)}</span>
        ${meta.length ? `<span class="mp-meta">${meta.join('')}</span>` : ''}
      </button>
    </div>`;
}

function renderWeek(vm) {
  const planned = vm.dates.reduce((n, d) => n + SLOTS.filter(s => {
    const e = entryAt(vm.entries, d, s);
    return e && (e.recipe_id || e.custom_meal_title);
  }).length, 0);
  const left = vm.dates.length * SLOTS.length - planned;

  return `
    ${renderQuestions(vm)}
    <section class="mp-summary ui-card">
      <div>
        <p class="mp-summary-main">${planned} of ${vm.dates.length * SLOTS.length} meals planned</p>
        <p class="mp-summary-sub">${vm.toBuy ? `${vm.toBuy} item${vm.toBuy === 1 ? '' : 's'} on the shopping list` : 'Shopping list is empty'}</p>
      </div>
      <div class="mp-summary-actions">
        ${left && vm.recipeList.length ? `<button class="ui-btn ui-btn-secondary" data-action="autoplan">${icon(Sparkles, { size: 18 })}Plan the rest</button>` : ''}
        <button class="ui-btn ui-btn-primary" data-action="generate">${icon(ShoppingCart, { size: 18 })}Make shopping list</button>
      </div>
    </section>
    <div class="mp-days">
      ${vm.dates.map(d => `
        <section class="mp-day ui-card ${d === vm.today ? 'is-today' : ''}">
          <header class="mp-day-head">
            <h2>${esc(dayTitle(d, vm.today))}</h2>
            <span>${esc(d === vm.today || d === addDays(vm.today, 1) ? fmt(d, { weekday: 'short', month: 'short', day: 'numeric' }) : shortDate(d))}</span>
          </header>
          ${SLOTS.map(s => renderSlotRow(vm, d, s)).join('')}
        </section>`).join('')}
    </div>`;
}

// ---------------------------------------------------------------------------
// Shop
// ---------------------------------------------------------------------------
function groupByAisle(items) {
  const groups = new Map(CATEGORIES.map(c => [c, []]));
  for (const i of items) groups.get(categoryOf(i))?.push(i) ?? groups.get('Other').push(i);
  return [...groups].filter(([, list]) => list.length);
}

function shopRow(item) {
  const amount = amountLabel(item);
  return `
    <li class="mp-row ${item.is_checked ? 'is-checked' : ''}">
      <label class="mp-check">
        <input type="checkbox" data-action="check" data-id="${item.id}" ${item.is_checked ? 'checked' : ''} aria-label="Bought ${esc(item.ingredient_name)}" />
        <span class="mp-check-box">${icon(Check, { size: 16, strokeWidth: 3 })}</span>
      </label>
      <button class="mp-row-main" data-action="edit-shop" data-id="${item.id}">
        <span class="mp-row-name">${esc(item.ingredient_name)}</span>
        ${item.note ? `<span class="mp-row-note">${esc(item.note)}</span>` : ''}
      </button>
      ${amount ? `<button class="mp-row-amount" data-action="edit-shop" data-id="${item.id}">${esc(amount)}</button>` : ''}
      <button class="ui-icon-btn danger" data-action="delete-shop" data-id="${item.id}" aria-label="Remove ${esc(item.ingredient_name)}">${icon(Trash2, { size: 18 })}</button>
    </li>`;
}

function renderShop(vm) {
  const open = vm.shopping.filter(s => !s.is_checked);
  const done = vm.shopping.filter(s => s.is_checked);
  return `
    <section class="mp-toolbar">
      <button class="ui-btn ui-btn-primary" data-action="generate">${icon(ShoppingCart, { size: 18 })}Update from plan</button>
      <button class="ui-btn ui-btn-secondary" data-action="share-list" ${open.length ? '' : 'disabled'}>${icon(Share2, { size: 18 })}Share</button>
      <label class="mp-toggle"><input type="checkbox" data-action="shop-mode" ${vm.shopMode ? 'checked' : ''} /> Shop mode</label>
    </section>
    <form class="mp-add ui-card" data-form="add-shop">
      <input class="ui-input" name="line" placeholder="Add something, e.g. 500 g rice" autocomplete="off" aria-label="Add to shopping list" required />
      <button class="ui-btn ui-btn-primary" type="submit" aria-label="Add">${icon(Plus, { size: 18 })}</button>
    </form>
    <p class="mp-hint">Ticking an item adds it to the pantry.</p>
    ${open.length ? groupByAisle(open).map(([aisle, list]) => `
      <section class="mp-group ${vm.shopMode ? 'is-big' : ''}">
        <h3 class="mp-group-title">${esc(aisle)}</h3>
        <ul class="mp-list ui-card">${list.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name)).map(shopRow).join('')}</ul>
      </section>`).join('')
    : emptyState(done.length ? 'All bought' : 'Nothing to buy yet', done.length ? 'Everything is in the pantry.' : 'Plan some meals, then tap "Update from plan". Things you already have are left off.')}
    ${done.length ? `
      <section class="mp-group">
        <div class="mp-group-head">
          <h3 class="mp-group-title">Bought (${done.length})</h3>
          <button class="ui-btn ui-btn-ghost ui-btn-sm" data-action="clear-bought">Clear</button>
        </div>
        <ul class="mp-list ui-card">${done.map(shopRow).join('')}</ul>
      </section>` : ''}`;
}

// ---------------------------------------------------------------------------
// Pantry
// ---------------------------------------------------------------------------
function pantryRow(item) {
  const staple = isStapleItem(item);
  return `
    <li class="mp-row">
      <button class="mp-row-main" data-action="edit-pantry" data-id="${item.id}">
        <span class="mp-row-name">${esc(item.ingredient_name)}</span>
      </button>
      <button class="mp-row-amount" data-action="edit-pantry" data-id="${item.id}">${esc(amountLabel(item) || 'some')}</button>
      <button class="ui-icon-btn ${staple ? 'is-on' : ''}" data-action="staple" data-id="${item.id}" aria-pressed="${staple}" aria-label="${staple ? 'Staple, never used up automatically' : 'Mark as staple'}" title="${staple ? 'Staple: never used up automatically' : 'Mark as staple'}">${icon(Star, { size: 18 })}</button>
      <button class="ui-icon-btn danger" data-action="delete-pantry" data-id="${item.id}" aria-label="Remove ${esc(item.ingredient_name)}">${icon(Trash2, { size: 18 })}</button>
    </li>`;
}

function renderPantry(vm) {
  const regular = vm.pantry.filter(p => !isStapleItem(p));
  const staples = vm.pantry.filter(isStapleItem);
  return `
    <form class="mp-add ui-card" data-form="add-pantry">
      <input class="ui-input" name="line" placeholder="What do you have? e.g. 1 kg potatoes" autocomplete="off" aria-label="Add to pantry" required />
      <button class="ui-btn ui-btn-primary" type="submit" aria-label="Add">${icon(Plus, { size: 18 })}</button>
    </form>
    ${vm.low.length ? `
      <section class="mp-group">
        <h3 class="mp-group-title">Not enough for this week</h3>
        <ul class="mp-list ui-card">
          ${vm.low.map(l => `
            <li class="mp-row">
              <span class="mp-row-main static"><span class="mp-row-name">${esc(l.ingredient_name)}</span><span class="mp-row-note">${esc(amountLabel(l.missing))} more needed${l.note ? ` ${esc(l.note)}` : ''}</span></span>
              <button class="ui-btn ui-btn-sm ui-btn-secondary" data-action="low-to-list" data-key="${esc(l.normalized_name)}">${icon(ListPlus, { size: 16 })}Add</button>
            </li>`).join('')}
        </ul>
      </section>` : ''}
    ${regular.length ? groupByAisle(regular).map(([aisle, list]) => `
      <section class="mp-group">
        <h3 class="mp-group-title">${esc(aisle)}</h3>
        <ul class="mp-list ui-card">${list.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name)).map(pantryRow).join('')}</ul>
      </section>`).join('')
    : emptyState('The pantry is empty', 'Add what you have at home, or tick items off the shopping list.')}
    ${staples.length ? `
      <section class="mp-group">
        <h3 class="mp-group-title">Staples</h3>
        <p class="mp-hint">Oil, salt, spices and anything you star are never used up automatically.</p>
        <ul class="mp-list ui-card">${staples.sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name)).map(pantryRow).join('')}</ul>
      </section>` : ''}`;
}

/** Ingredients the plan needs more of than the pantry holds (only ones the pantry already tracks). */
export function lowStock(needs, pantry) {
  const keys = new Set(pantry.map(ingredientKey));
  return needs
    .filter(n => keys.has(n.normalized_name))
    .map(n => ({ ...n, missing: shortfall(n, pantry), note: n.sources.length ? `for ${n.sources.join(', ')}` : '' }))
    .filter(n => n.missing);
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------
export function filterRecipes(list, query, tag, category = '') {
  const q = query.trim().toLowerCase();
  return list.filter(r => {
    if (tag && !(r.tags || []).includes(tag)) return false;
    if (category && recipeCategoryOf(r) !== category) return false;
    if (!q) return true;
    return r.title.toLowerCase().includes(q)
      || recipeCategoryOf(r).toLowerCase().includes(q)
      || (r.tags || []).some(t => t.includes(q))
      || (r.recipe_ingredients || []).some(i => i.ingredient_name.toLowerCase().includes(q));
  });
}

export function topTags(recipes, n = 8) {
  const count = new Map();
  recipes.forEach(r => (r.tags || []).forEach(t => count.set(t, (count.get(t) || 0) + 1)));
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([t]) => t);
}

function categoryFilter(recipes, active, action) {
  const cats = usedRecipeCategories(recipes);
  if (cats.length < 2) return '';
  const btn = (value, label) => `<button class="mp-tag mp-cat ${active === value ? 'active' : ''}" data-action="${action}" data-category="${esc(value)}" aria-pressed="${active === value}">${esc(label)}</button>`;
  return `<div class="mp-tagbar mp-catbar" role="group" aria-label="Filter by category">
    ${btn('', 'All')}${cats.map(c => btn(c, c)).join('')}
  </div>`;
}

function tagFilter(tags, active, action) {
  if (!tags.length) return '';
  return `<div class="mp-tagbar" role="group" aria-label="Filter by tag">
    ${tags.map(t => `<button class="mp-tag ${active === t ? 'active' : ''}" data-action="${action}" data-tag="${esc(t)}" aria-pressed="${active === t}">${esc(t)}</button>`).join('')}
  </div>`;
}

function plannedLabel(vm, recipeId) {
  const next = vm.dates
    .flatMap(d => SLOTS.map(s => ({ d, s, e: entryAt(vm.entries, d, s) })))
    .find(x => x.e && x.e.recipe_id === recipeId && !isLinked(x.e));
  return next ? `Planned ${slotName(next.d, next.s, vm.today).replace(/^\w/, c => c.toLowerCase())}` : '';
}

function recipeCard(vm, r) {
  const planned = plannedLabel(vm, r.id);
  return `
    <div class="mp-recipe-wrap">
      <button class="mp-recipe ui-card" data-action="view-recipe" data-id="${r.id}">
        <span class="mp-recipe-title">${esc(r.title)}</span>
        ${r.description ? `<span class="mp-recipe-desc">${esc(r.description)}</span>` : ''}
        <span class="mp-meta">${timeChip(r)}${chip(`${icon(Users, { size: 13 })}${esc(r.servings || 2)}`)}${coverageChip(r, vm.pantry)}</span>
        <span class="mp-recipe-foot">${esc(planned || sinceLabel(vm.lastCooked.get(r.id), vm.today))}</span>
      </button>
      <button class="ui-icon-btn mp-recipe-plan" data-action="plan-recipe" data-id="${r.id}" aria-label="Add ${esc(r.title)} to a day" title="Add to a day">${icon(CalendarPlus, { size: 18 })}</button>
    </div>`;
}

export function renderRecipeCards(vm) {
  const list = filterRecipes(vm.recipeList, vm.recipeQuery, vm.recipeTag, vm.recipeCategory);
  if (!list.length) return emptyState('No recipes match', 'Try another word, tag or category.');
  return groupByRecipeCategory(list).map(([category, recipes]) => `
    <section class="mp-group">
      <h3 class="mp-group-title">${esc(category)} <span class="mp-group-count">${recipes.length}</span></h3>
      <div class="mp-recipes">${recipes.map(r => recipeCard(vm, r)).join('')}</div>
    </section>`).join('');
}

function renderRecipes(vm) {
  if (!vm.recipeList.length) {
    return emptyState('No recipes yet', 'Add your own, or start with six simple ones for two.', `
      <button class="ui-btn ui-btn-primary" data-action="new-recipe">${icon(Plus, { size: 18 })}New recipe</button>
      <button class="ui-btn ui-btn-secondary" data-action="add-starters">${icon(BookOpen, { size: 18 })}Add starter recipes</button>`);
  }
  return `
    <section class="mp-toolbar">
      <div class="mp-search">
        ${icon(Search, { size: 18 })}
        <input class="ui-input" type="search" data-input="recipe-query" value="${esc(vm.recipeQuery)}" placeholder="Search recipes or ingredients" aria-label="Search recipes" />
      </div>
      <button class="ui-btn ui-btn-primary" data-action="new-recipe">${icon(Plus, { size: 18 })}New</button>
    </section>
    ${categoryFilter(vm.recipeList, vm.recipeCategory, 'recipe-cat')}
    ${tagFilter(topTags(vm.recipeList), vm.recipeTag, 'recipe-tag')}
    <div class="mp-recipe-groups" data-region="recipe-cards">${renderRecipeCards(vm)}</div>`;
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------
function sheet({ kicker = '', title, body, foot = '', label }) {
  return `
    <div class="ui-sheet-backdrop" data-action="close-sheet-backdrop">
      <div class="ui-sheet" role="dialog" aria-modal="true" aria-label="${esc(label || title)}">
        <div class="ui-sheet-head">
          <div>${kicker ? `<div class="ui-sheet-kicker">${esc(kicker)}</div>` : ''}<h2 class="ui-sheet-title">${esc(title)}</h2></div>
          <button class="ui-icon-btn" data-action="close-sheet" aria-label="Close">${icon(X)}</button>
        </div>
        <div class="ui-sheet-body">${body}</div>
        ${foot ? `<div class="ui-sheet-foot">${foot}</div>` : ''}
      </div>
    </div>`;
}

export function renderSheet(vm) {
  const s = vm.sheet;
  if (!s) return '';
  switch (s.type) {
    case 'picker': return pickerSheet(vm, s);
    case 'meal': return mealSheet(vm, s);
    case 'recipe': return recipeSheet(vm, s);
    case 'edit-recipe': return recipeEditor(vm, s);
    case 'edit-item': return itemEditor(vm, s);
    case 'assign': return assignSheet(vm, s);
    default: return '';
  }
}

export function renderPickerList(vm, s) {
  const ranked = vm.rank(s.slot).map(x => x.recipe);
  const list = filterRecipes(ranked, s.query || '', s.tag || '', s.category || '');
  if (!list.length) return `<p class="mp-hint">No recipes match.</p>`;
  return list.map((r, i) => `
    <button class="mp-pick" data-action="choose" data-id="${r.id}">
      <span class="mp-pick-title">${esc(r.title)}${!s.query && !s.tag && !s.category && i < 3 ? ` ${chip('Suggested', 'accent')}` : ''}</span>
      <span class="mp-meta">${timeChip(r)}${coverageChip(r, vm.pantry)}${chip(esc(sinceLabel(vm.lastCooked.get(r.id), vm.today)))}</span>
    </button>`).join('');
}

function pickerSheet(vm, s) {
  const e = entryAt(vm.entries, s.date, s.slot);
  const body = vm.recipeList.length ? `
    <div class="mp-search">
      ${icon(Search, { size: 18 })}
      <input class="ui-input" type="search" data-input="picker-query" value="${esc(s.query || '')}" placeholder="Search recipes or ingredients" aria-label="Search recipes" />
    </div>
    ${categoryFilter(vm.recipeList, s.category || '', 'picker-cat')}
    ${tagFilter(topTags(vm.recipeList), s.tag, 'picker-tag')}
    <div class="mp-picks" data-region="picker-list">${renderPickerList(vm, s)}</div>
    <form class="mp-free" data-form="free-meal">
      <label class="ui-label" for="mp-free-input">Or something without a recipe</label>
      <div class="mp-free-row">
        <input id="mp-free-input" class="ui-input" name="title" placeholder="e.g. Pizza night" autocomplete="off" />
        <button class="ui-btn ui-btn-secondary" type="submit">Add</button>
      </div>
      <div class="mp-free-quick">
        <button type="button" class="mp-tag" data-action="free" data-title="Eating out">${icon(Utensils, { size: 14 })}Eating out</button>
        <button type="button" class="mp-tag" data-action="free" data-title="Leftovers">${icon(Repeat, { size: 14 })}Leftovers</button>
      </div>
    </form>`
    : emptyState('No recipes yet', 'Add a recipe first, or use one of the quick options below.', `
      <button class="ui-btn ui-btn-secondary" data-action="add-starters">${icon(BookOpen, { size: 18 })}Add starter recipes</button>
      <button class="ui-btn ui-btn-secondary" data-action="free" data-title="Eating out">Eating out</button>`);
  return sheet({
    kicker: slotName(s.date, s.slot, vm.today),
    title: e && (e.recipe_id || e.custom_meal_title) ? 'Change meal' : 'Choose a meal',
    body
  });
}

function ingredientList(vm, recipe, mult) {
  return `<ul class="mp-ings">${(recipe.recipe_ingredients || []).map(ing => {
    const need = { ...ing, quantity: toNumber(ing.quantity) * mult };
    const has = vm.pantryKeys.has(ingredientKey(ing));
    const missing = has ? shortfall(need, vm.pantry) : null;
    const status = !has ? '' : missing ? `<span class="mp-ing-status low">${esc(amountLabel(missing))} short</span>` : `<span class="mp-ing-status ok">${icon(Check, { size: 14 })}at home</span>`;
    return `<li><span class="mp-ing-qty">${esc(amountLabel({ quantity: need.quantity, unit: ing.unit }))}</span><span class="mp-ing-name">${esc(ing.ingredient_name)}</span>${status}</li>`;
  }).join('')}</ul>`;
}

function steps(recipe) {
  const list = String(recipe.instructions || '').split(/\n+/).map(s => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
  return list.length ? `<h3 class="mp-h">Steps</h3><ol class="mp-steps">${list.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '';
}

function mealSheet(vm, s) {
  const e = entryAt(vm.entries, s.date, s.slot);
  if (!e) return '';
  const r = vm.recipes.get(e.recipe_id);
  const kicker = slotName(s.date, s.slot, vm.today);

  if (!r) {
    return sheet({
      kicker, title: e.custom_meal_title || 'Meal',
      body: '<p class="mp-hint">No recipe, so nothing is added to the shopping list.</p>',
      foot: `<button class="ui-btn ui-btn-ghost" data-action="clear-meal">${icon(Trash2, { size: 18 })}Remove</button>
             <button class="ui-btn ui-btn-secondary" data-action="pick" data-date="${s.date}" data-slot="${s.slot}">Change</button>`
    });
  }

  if (isLinked(e)) {
    const src = vm.entries.find(x => x.id === e.source_meal_prep_id);
    return sheet({
      kicker, title: r.title,
      body: `
        <div class="mp-note">${icon(Repeat, { size: 18 })}<p>Leftovers from <strong>${src ? esc(slotName(src.meal_date, src.slot_type, vm.today)) : 'an earlier meal'}</strong>. The ingredients are counted there, so there is nothing to buy or cook.</p></div>
        ${src ? `<button class="ui-btn ui-btn-secondary ui-btn-block" data-action="open-meal" data-date="${src.meal_date}" data-slot="${src.slot_type}">Open the cooked meal</button>` : ''}`,
      foot: `<button class="ui-btn ui-btn-ghost" data-action="clear-meal">${icon(Trash2, { size: 18 })}Remove</button>
             <button class="ui-btn ${e.is_cooked ? 'ui-btn-secondary' : 'ui-btn-primary'}" data-action="toggle-cooked">${e.is_cooked ? 'Not eaten yet' : `${icon(Check, { size: 18 })}Mark eaten`}</button>`
    });
  }

  const mult = portionsOf(e) || 1;
  const targets = leftoverTargets(vm.entries, e, vm.dates).slice(0, 8);
  const body = `
    <div class="mp-meta">${timeChip(r)}${chip(`${icon(Users, { size: 13 })}Cooks for ${esc((r.servings || 2) * mult)}`)}${(r.tags || []).map(t => chip(esc(t))).join('')}</div>
    <h3 class="mp-h">Cook extra for later</h3>
    <p class="mp-hint">Pick the meals this one also covers. They show up as leftovers and the amounts below scale up.</p>
    <div class="mp-targets">
      ${targets.length ? targets.map(t => {
        const on = t.entry?.source_meal_prep_id === e.id;
        const takenBy = t.taken ? (vm.recipes.get(t.entry.recipe_id)?.title || t.entry.custom_meal_title) : '';
        return `<button class="mp-tag ${on ? 'active' : ''}" data-action="toggle-leftover" data-date="${t.date}" data-slot="${t.slot}" aria-pressed="${on}" ${takenBy ? `title="Replaces ${esc(takenBy)}"` : ''}>
          ${on ? icon(Check, { size: 14 }) : ''}${esc(slotName(t.date, t.slot, vm.today))}${takenBy ? ' *' : ''}</button>`;
      }).join('') : '<p class="mp-hint">No later meals in this week.</p>'}
    </div>
    ${targets.some(t => t.taken) ? '<p class="mp-hint">* already has a meal, which would be replaced.</p>' : ''}
    <h3 class="mp-h">Ingredients${mult > 1 ? ` <span class="ui-chip accent">x${formatQty(mult)}</span>` : ''}</h3>
    ${ingredientList(vm, r, mult)}
    ${steps(r)}`;
  return sheet({
    kicker, title: r.title, body,
    foot: `<button class="ui-btn ui-btn-ghost" data-action="clear-meal" aria-label="Remove from plan">${icon(Trash2, { size: 18 })}</button>
           <button class="ui-btn ui-btn-secondary" data-action="pick" data-date="${s.date}" data-slot="${s.slot}">Change</button>
           <button class="ui-btn ${e.is_cooked ? 'ui-btn-secondary' : 'ui-btn-primary'}" data-action="toggle-cooked">${e.is_cooked ? 'Undo cooked' : `${icon(Check, { size: 18 })}Cooked`}</button>`
  });
}

function recipeSheet(vm, s) {
  const r = vm.recipes.get(s.id);
  if (!r) return '';
  return sheet({
    kicker: sinceLabel(vm.lastCooked.get(r.id), vm.today),
    title: r.title,
    body: `
      ${r.description ? `<p class="mp-lead">${esc(r.description)}</p>` : ''}
      <div class="mp-meta">${categoryChip(r)}${timeChip(r)}${chip(`${icon(Users, { size: 13 })}Serves ${esc(r.servings || 2)}`)}${(r.tags || []).map(t => chip(esc(t))).join('')}</div>
      <h3 class="mp-h">Ingredients</h3>
      ${ingredientList(vm, r, 1)}
      ${steps(r)}`,
    foot: `<button class="ui-btn ui-btn-ghost" data-action="delete-recipe" data-id="${r.id}" aria-label="Delete recipe">${icon(Trash2, { size: 18 })}</button>
           <button class="ui-btn ui-btn-secondary" data-action="edit-recipe" data-id="${r.id}">${icon(Pencil, { size: 18 })}Edit</button>
           <button class="ui-btn ui-btn-primary" data-action="plan-recipe" data-id="${r.id}">${icon(CalendarPlus, { size: 18 })}Add to a day</button>`
  });
}

export function ingredientEditRow(i = {}) {
  return `
    <div class="mp-ing-edit">
      <input class="ui-input" name="qty" inputmode="decimal" value="${esc(i.quantity ?? '')}" placeholder="Qty" aria-label="Quantity" />
      <input class="ui-input" name="unit" list="mp-units" value="${esc(i.unit ?? '')}" placeholder="Unit" aria-label="Unit" />
      <input class="ui-input" name="name" value="${esc(i.ingredient_name ?? '')}" placeholder="Ingredient" aria-label="Ingredient" />
      <button type="button" class="ui-icon-btn danger" data-action="remove-ing-row" aria-label="Remove ingredient">${icon(X, { size: 18 })}</button>
    </div>`;
}

function recipeEditor(vm, s) {
  const r = s.id ? vm.recipes.get(s.id) : null;
  const ings = r?.recipe_ingredients?.length ? r.recipe_ingredients : [{}, {}, {}];
  return sheet({
    kicker: 'Recipe box',
    title: r ? r.title : 'New recipe',
    body: `
      <form class="mp-form" data-form="recipe" id="mp-recipe-form">
        <label class="ui-label" for="rf-title">Name</label>
        <input id="rf-title" class="ui-input" name="title" value="${esc(r?.title || '')}" required placeholder="e.g. Lentil curry" />
        <div class="mp-form-row">
          <div><label class="ui-label" for="rf-time">Minutes</label><input id="rf-time" class="ui-input" name="time" inputmode="numeric" value="${esc(r?.prep_time_minutes ?? 30)}" /></div>
          <div><label class="ui-label" for="rf-servings">Serves</label><input id="rf-servings" class="ui-input" name="servings" inputmode="numeric" value="${esc(r?.servings ?? 2)}" /></div>
        </div>
        <label class="ui-label" for="rf-category">Category</label>
        <input id="rf-category" class="ui-input" name="category" list="mp-recipe-categories" value="${esc(r ? recipeCategoryOf(r) : '')}" placeholder="e.g. Pasta & noodles" autocomplete="off" />
        <datalist id="mp-recipe-categories">${categoryChoices(vm.recipeList).map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
        <label class="ui-label" for="rf-tags">Tags</label>
        <input id="rf-tags" class="ui-input" name="tags" value="${esc((r?.tags || []).join(', '))}" placeholder="quick, pasta, vegetarian" />
        <label class="ui-label" for="rf-desc">Short description</label>
        <input id="rf-desc" class="ui-input" name="description" value="${esc(r?.description || '')}" />

        <div class="mp-form-head">
          <span class="ui-label">Ingredients</span>
          <button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-action="toggle-paste">Paste a list</button>
        </div>
        <div class="mp-paste" hidden>
          <textarea class="ui-textarea" name="paste" placeholder="300 g minced beef&#10;3 garlic cloves&#10;1 1/2 cups rice"></textarea>
          <button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-action="parse-paste">Add these lines</button>
        </div>
        <div class="mp-ing-rows">${ings.map(ingredientEditRow).join('')}</div>
        <button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-action="add-ing-row">${icon(Plus, { size: 16 })}Add ingredient</button>

        <label class="ui-label" for="rf-steps">Steps (one per line)</label>
        <textarea id="rf-steps" class="ui-textarea" name="instructions" rows="5">${esc(r?.instructions || '')}</textarea>
      </form>`,
    foot: `<button class="ui-btn ui-btn-secondary" data-action="close-sheet">Cancel</button>
           <button class="ui-btn ui-btn-primary" type="submit" form="mp-recipe-form">Save</button>`
  });
}

function itemEditor(vm, s) {
  const list = s.kind === 'shop' ? vm.shopping : vm.pantry;
  const item = list.find(i => i.id === s.id);
  if (!item) return '';
  return sheet({
    kicker: s.kind === 'shop' ? 'Shopping list' : 'Pantry',
    title: item.ingredient_name,
    body: `
      <form class="mp-form" data-form="item" id="mp-item-form">
        <label class="ui-label" for="it-name">Name</label>
        <input id="it-name" class="ui-input" name="name" value="${esc(item.ingredient_name)}" required />
        <div class="mp-form-row">
          <div><label class="ui-label" for="it-qty">Amount</label><input id="it-qty" class="ui-input" name="qty" inputmode="decimal" value="${esc(item.quantity ?? '')}" /></div>
          <div><label class="ui-label" for="it-unit">Unit</label><input id="it-unit" class="ui-input" name="unit" list="mp-units" value="${esc(item.unit || '')}" /></div>
        </div>
        <label class="ui-label" for="it-cat">Aisle</label>
        <select id="it-cat" class="ui-select" name="category">
          ${CATEGORIES.map(c => `<option ${categoryOf(item) === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </form>`,
    foot: `<button class="ui-btn ui-btn-secondary" data-action="close-sheet">Cancel</button>
           <button class="ui-btn ui-btn-primary" type="submit" form="mp-item-form">Save</button>`
  });
}

// Put a recipe on one or more days of the coming week, from the recipe box.
function assignSheet(vm, s) {
  const r = vm.recipes.get(s.id);
  if (!r) return '';
  const slotButton = (date, slot) => {
    const e = entryAt(vm.entries, date, slot);
    const mine = e && e.recipe_id === r.id && !isLinked(e);
    const other = e && !mine && (e.recipe_id || e.custom_meal_title);
    const what = other
      ? (isLinked(e) ? `Leftovers: ${vm.recipes.get(e.recipe_id)?.title || 'meal'}` : (vm.recipes.get(e.recipe_id)?.title || e.custom_meal_title))
      : mine ? 'Planned' : 'Free';
    return `
      <button class="mp-assign-slot ${mine ? 'is-on' : ''} ${other ? 'is-taken' : ''}" data-action="assign" data-date="${date}" data-slot="${slot}" aria-pressed="${Boolean(mine)}"
        aria-label="${esc(slotName(date, slot, vm.today))}: ${esc(what)}">
        <span class="mp-assign-label">${mine ? icon(Check, { size: 16 }) : icon(SLOT_ICON[slot], { size: 16 })}${SLOT_LABEL[slot]}</span>
        <span class="mp-assign-what">${esc(what)}</span>
      </button>`;
  };
  return sheet({
    kicker: 'Add to a day',
    title: r.title,
    body: `
      <p class="mp-hint">Tap a meal to plan it. Tap it again to take it off. A meal that is already planned is replaced.</p>
      <div class="mp-assign">
        ${vm.dates.map(d => `
          <div class="mp-assign-day">
            <div class="mp-assign-date"><strong>${esc(dayTitle(d, vm.today))}</strong><span>${esc(shortDate(d))}</span></div>
            <div class="mp-assign-slots">${SLOTS.map(slot => slotButton(d, slot)).join('')}</div>
          </div>`).join('')}
      </div>`,
    foot: `<button class="ui-btn ui-btn-secondary" data-action="view-recipe" data-id="${r.id}">Back to recipe</button>
           <button class="ui-btn ui-btn-primary" data-action="close-sheet">Done</button>`
  });
}
