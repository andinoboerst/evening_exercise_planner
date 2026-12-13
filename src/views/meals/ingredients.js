// Pure ingredient helpers: units, names, parsing, categories and amount maths.
// No DOM and no Supabase here, so everything in this file is unit tested.

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------
// type: weight (base g), volume (base ml), count (base = 1 of that unit), custom
const UNIT_DEFS = [
  ['g', 'weight', 1, ['g', 'gr', 'gram', 'grams', 'gramm', 'gramos']],
  ['kg', 'weight', 1000, ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms']],
  ['oz', 'weight', 28.35, ['oz', 'ounce', 'ounces']],
  ['lb', 'weight', 453.59, ['lb', 'lbs', 'pound', 'pounds']],
  ['ml', 'volume', 1, ['ml', 'mls', 'milliliter', 'milliliters', 'millilitre', 'millilitres']],
  ['cl', 'volume', 10, ['cl', 'centiliter', 'centilitre']],
  ['dl', 'volume', 100, ['dl', 'deciliter', 'decilitre']],
  ['l', 'volume', 1000, ['l', 'liter', 'liters', 'litre', 'litres', 'lt']],
  ['tbsp', 'volume', 15, ['tbsp', 'tbs', 'tablespoon', 'tablespoons']],
  ['tsp', 'volume', 5, ['tsp', 'teaspoon', 'teaspoons']],
  ['cup', 'volume', 240, ['cup', 'cups']],
  ['cloves', 'count', 1, ['clove', 'cloves']],
  ['cans', 'count', 1, ['can', 'cans', 'tin', 'tins']],
  ['slices', 'count', 1, ['slice', 'slices']],
  ['pieces', 'count', 1, ['piece', 'pieces', 'pc', 'pcs']],
  ['packs', 'count', 1, ['pack', 'packs', 'package', 'packages', 'packet', 'packets']],
  ['bunches', 'count', 1, ['bunch', 'bunches']],
  ['bottles', 'count', 1, ['bottle', 'bottles']],
  ['jars', 'count', 1, ['jar', 'jars']],
  ['pots', 'count', 1, ['pot', 'pots']],
  ['pinches', 'count', 1, ['pinch', 'pinches']],
  ['handfuls', 'count', 1, ['handful', 'handfuls']],
  ['stalks', 'count', 1, ['stalk', 'stalks']],
  ['heads', 'count', 1, ['head', 'heads']],
  ['fillets', 'count', 1, ['fillet', 'fillets']],
  ['sprigs', 'count', 1, ['sprig', 'sprigs']],
  ['whole', 'count', 1, ['whole', 'x']]
];

export const UNIT_MAP = {};
for (const [canonical, type, toBase, aliases] of UNIT_DEFS) {
  for (const a of aliases) UNIT_MAP[a] = { canonical, type, toBase };
}

/** Units offered in the unit pickers. */
export const COMMON_UNITS = ['g', 'kg', 'ml', 'l', 'tbsp', 'tsp', 'cup', 'whole', 'cloves', 'cans', 'slices', 'packs', 'bunches', 'jars'];

export function normalizeUnit(rawUnit) {
  if (!rawUnit) return { canonical: '', type: 'count', toBase: 1 };
  const cleaned = String(rawUnit).trim().toLowerCase().replace(/\.$/, '');
  if (!cleaned) return { canonical: '', type: 'count', toBase: 1 };
  return UNIT_MAP[cleaned] || { canonical: cleaned, type: 'custom', toBase: 1 };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------
const SYNONYMS = [
  [/^(minced beef|beef mince|ground beef)$/, 'minced beef'],
  [/^(minced pork|pork mince|ground pork)$/, 'minced pork'],
  [/^(minced chicken|chicken mince|ground chicken)$/, 'minced chicken'],
  [/^(minced turkey|turkey mince|ground turkey)$/, 'minced turkey'],
  [/^(scallion|spring onion|green onion)s?$/, 'spring onion'],
  [/^(coriander|cilantro)( leaves)?$/, 'coriander'],
  [/^(courgette|zucchini)s?$/, 'courgette'],
  [/^(aubergine|eggplant)s?$/, 'aubergine'],
  [/^(heavy cream|double cream|whipping cream)$/, 'cream'],
  [/^(garlic clove|clove of garlic|garlic cloves|cloves of garlic)$/, 'garlic'],
  [/^(chickpea|garbanzo bean)s?$/, 'chickpea']
];

// Words that describe an ingredient but do not change what you buy
const DESCRIPTORS = /\b(fresh|freshly|large|small|medium|big|ripe|chopped|diced|sliced|grated|minced|crushed|peeled|finely|roughly|thinly|extra[- ]virgin|organic|canned|tinned|good quality|to taste|optional)\b/g;

// Words that end in "s" in the singular
const KEEP_S = new Set(['hummus', 'couscous', 'asparagus', 'molasses', 'swiss', 'brussels', 'quinoa', 'grits', 'oats', 'lentils', 'peas', 'beans']);
const IRREGULAR = { leaves: 'leaf', loaves: 'loaf', halves: 'half', knives: 'knife' };

function singularWord(w) {
  if (w.length <= 3 || KEEP_S.has(w)) return w;
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.endsWith('oes')) return w.slice(0, -2);
  if (/(ch|sh|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('ss') || w.endsWith('us') || w.endsWith('is')) return w;
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/**
 * The key two ingredient names are matched by: lower case, descriptors removed,
 * synonyms merged and the last word made singular ("Fresh Cherry Tomatoes" -> "cherry tomato").
 */
export function canonicalIngredientName(name) {
  let s = String(name || '').toLowerCase().trim();
  if (!s) return '';
  s = s.replace(/^[-\s*•]+/, '').replace(/\([^)]*\)/g, ' ').replace(/,.*$/, '');
  for (const [re, out] of SYNONYMS) if (re.test(s.trim())) return out;
  const stripped = s.replace(DESCRIPTORS, ' ').replace(/\s+/g, ' ').trim();
  if (stripped) s = stripped;
  for (const [re, out] of SYNONYMS) if (re.test(s)) return out;
  const words = s.split(' ');
  words[words.length - 1] = singularWord(words[words.length - 1]);
  s = words.join(' ');
  for (const [re, out] of SYNONYMS) if (re.test(s)) return out;
  return s;
}

/** Stable key for an item that may carry an old normalized_name. */
export const ingredientKey = (item) => canonicalIngredientName(item?.ingredient_name || item?.normalized_name);

// ---------------------------------------------------------------------------
// Categories (supermarket aisles)
// ---------------------------------------------------------------------------
export const CATEGORIES = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Dry goods', 'Canned & jars', 'Frozen', 'Spices', 'Oils & condiments', 'Drinks', 'Other'];

const CATEGORY_WORDS = [
  ['Spices', /\b(salt|pepper(corns?)?|paprika|cumin|cinnamon|oregano|thyme|rosemary|turmeric|nutmeg|chil+i flakes?|chil+i powder|curry powder|bay lea(f|ves)|cardamom|clove powder|spice|seasoning|herbes|dried (basil|parsley|dill|mint))\b/],
  ['Oils & condiments', /\b(oil|vinegar|mustard|ketchup|mayo|mayonnaise|soy sauce|honey|sauce|pesto|stock|bouillon|broth|syrup|tahini|jam|miso)\b/],
  ['Frozen', /\bfrozen\b/],
  ['Canned & jars', /\b(canned|tinned|passata|chopped tomatoes|tomato paste|olives?|capers|chickpeas?|coconut milk|beans in)\b/],
  ['Meat & fish', /\b(beef|pork|chicken|turkey|lamb|bacon|ham|sausages?|chorizo|salmon|tuna|cod|prawns?|shrimps?|fish|mince|steak|fillets?)\b/],
  ['Dairy & eggs', /\b(milk|cheese|parmesan|mozzarella|feta|cheddar|burrata|ricotta|cream|butter|yogh?urt|eggs?|skyr|kefir)\b/],
  ['Bakery', /\b(bread|ciabatta|baguette|rolls?|buns?|tortillas?|wraps?|pita|naan|croissants?)\b/],
  ['Dry goods', /\b(pasta|spaghetti|penne|orzo|fusilli|rigatoni|noodles|rice|quinoa|couscous|flour|sugar|oats|lentils|bulgur|polenta|breadcrumbs|yeast|baking|cereal|nuts?|almonds?|walnuts?|seeds?|cocoa|chocolate)\b/],
  ['Drinks', /\b(wine|beer|juice|water|coffee|tea)\b/],
  ['Produce', /\b(tomato(es)?|onions?|garlic|potato(es)?|carrots?|cucumbers?|avocados?|lemons?|limes?|apples?|bananas?|berr(y|ies)|lettuce|spinach|kale|rocket|arugula|basil|parsley|coriander|cilantro|mint|dill|chives|ginger|peppers?|courgettes?|zucchini|aubergines?|broccoli(ni)?|cauliflower|mushrooms?|celery|leeks?|cabbage|squash|pumpkin|sweet potato(es)?|shallots?|spring onions?|beetroot|fennel|asparagus|peas|green beans|corn|fruit|oranges?|pears?|grapes?|mango(es)?|salad)\b/]
];

const LEGACY_CATEGORIES = {
  produce: 'Produce', dairy: 'Dairy & eggs', 'meat & seafood': 'Meat & fish', meat: 'Meat & fish', seafood: 'Meat & fish',
  'dry goods': 'Dry goods', 'canned goods': 'Canned & jars', canned: 'Canned & jars', spices: 'Spices', spice: 'Spices',
  condiments: 'Oils & condiments', oils: 'Oils & condiments', sauces: 'Oils & condiments', bakery: 'Bakery',
  frozen: 'Frozen', drinks: 'Drinks', baking: 'Dry goods'
};

/** Best-guess supermarket aisle for an ingredient name. */
export function guessCategory(name) {
  const s = String(name || '').toLowerCase();
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(s)) return cat;
  return 'Other';
}

/** A known aisle for a stored item: its own category when meaningful, else a guess from the name. */
export function categoryOf(item) {
  const raw = String(item?.category || '').trim();
  if (CATEGORIES.includes(raw) && raw !== 'Other') return raw;
  const legacy = LEGACY_CATEGORIES[raw.toLowerCase()];
  if (legacy) return legacy;
  return guessCategory(item?.ingredient_name || item?.normalized_name);
}

// ---------------------------------------------------------------------------
// Staples: bought in bulk, use per dish unknown -> never subtracted automatically
// ---------------------------------------------------------------------------
const STAPLE_CATEGORIES = new Set(['Spices', 'Oils & condiments']);
const STAPLE_WORDS = /\b(oil|salt|pepper|vinegar|flour|sugar|spices?|seasoning|paprika|cumin|cinnamon|oregano|thyme|rosemary|turmeric|nutmeg|chil+i flakes|chil+i powder|mustard|ketchup|mayo|mayonnaise|soy sauce|honey|stock|bouillon|baking powder|baking soda|yeast|cornstarch|sesame|curry powder)\b/i;

export function isStapleName(name, category) {
  if (STAPLE_WORDS.test(String(name || ''))) return true;
  return STAPLE_CATEGORIES.has(categoryOf({ ingredient_name: name, category }));
}

/** A pantry row is a staple when the user said so, otherwise by name and aisle. */
export const isStapleItem = (p) => (p?.is_staple != null ? Boolean(p.is_staple) : isStapleName(p?.ingredient_name, p?.category));

// ---------------------------------------------------------------------------
// Parsing free text ("300g minced beef", "1 1/2 cups rice", "2 large eggs")
// ---------------------------------------------------------------------------
const UNICODE_FRACTIONS = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8' };
const UNIT_ALTERNATION = Object.keys(UNIT_MAP).sort((a, b) => b.length - a.length).map(u => u.replace('.', '\\.')).join('|');
// Mixed fractions first, then fractions, then decimals, so "1 1/2" is not read as "1"
const QTY = '(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|an?(?=\\s))';
// A unit only counts as a unit when a space, the end, or punctuation follows it ("2 large" is not 2 l)
const UNIT = `(?:(${UNIT_ALTERNATION})\\.?(?=[\\s,)]|$))?`;
const START_RE = new RegExp(`^${QTY}\\s*(?:-\\s*\\d+(?:[.,]\\d+)?\\s*)?${UNIT}\\s*(?:of\\s+)?(.+)$`, 'i');
const END_RE = new RegExp(`^(.+?)[,\\s(]+${QTY}\\s*${UNIT}\\s*\\)?$`, 'i');

export function parseQuantity(str) {
  if (str == null || str === '') return null;
  const s = String(str).trim().toLowerCase().replace(',', '.');
  if (s === 'a' || s === 'an') return 1;
  if (/^\d+\s+\d+\/\d+$/.test(s)) {
    const [whole, frac] = s.split(/\s+/);
    return Number(whole) + parseQuantity(frac);
  }
  if (/^\d+\/\d+$/.test(s)) {
    const [n, d] = s.split('/').map(Number);
    return d ? n / d : null;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function buildParsed(name, qty, unit) {
  let ingredient = name.replace(/^of\s+/i, '').trim();
  let canonicalUnit = normalizeUnit(unit).canonical;
  // "3 garlic cloves" -> 3 cloves of garlic
  if (!canonicalUnit) {
    const m = ingredient.match(new RegExp(`^(.+?)\\s+(${UNIT_ALTERNATION})$`, 'i'));
    if (m && normalizeUnit(m[2]).type === 'count' && normalizeUnit(m[2]).canonical !== 'whole') {
      ingredient = m[1];
      canonicalUnit = normalizeUnit(m[2]).canonical;
    }
  }
  return {
    ingredient_name: ingredient,
    normalized_name: canonicalIngredientName(ingredient),
    quantity: qty ?? 1,
    unit: canonicalUnit,
    category: guessCategory(ingredient)
  };
}

/** Parse one line of an ingredient list. Returns null for an empty line. */
export function parseIngredientLine(line) {
  let s = String(line || '').trim().replace(/^[-*•]\s*/, '');
  if (!s) return null;
  s = s.replace(/(\d)?\s*([½⅓⅔¼¾⅛])/g, (_, d, f) => (d ? `${d} ${UNICODE_FRACTIONS[f]}` : UNICODE_FRACTIONS[f]));

  const start = s.match(START_RE);
  if (start && start[3].trim()) return buildParsed(start[3], parseQuantity(start[1]), start[2]);

  const end = s.match(END_RE);
  if (end) return buildParsed(end[1], parseQuantity(end[2]), end[3]);

  return buildParsed(s, 1, '');
}

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------
export function toNumber(q, fallback = 1) {
  if (typeof q === 'number') return Number.isFinite(q) ? q : fallback;
  const n = parseFloat(String(q ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

/** The dimension an amount can be added in: weight and volume convert, other units only match themselves. */
export function amountKind(unit) {
  const u = normalizeUnit(unit);
  return u.type === 'weight' || u.type === 'volume' ? u.type : `unit:${u.canonical}`;
}

/** Amount in base units (g, ml, or count of that unit). */
export const toBase = (qty, unit) => toNumber(qty) * normalizeUnit(unit).toBase;

export const round2 = (n) => Math.round(n * 100) / 100;

/** Pick a readable unit for a base amount: 1500 g -> 1.5 kg, 45 ml -> 3 tbsp when the source was tbsp. */
export function fromBase(base, kind, preferredUnit = '') {
  const pref = normalizeUnit(preferredUnit);
  if (kind === 'weight') {
    if (base >= 1000) return { quantity: round2(base / 1000), unit: 'kg' };
    if (pref.type === 'weight' && pref.canonical !== 'g' && pref.canonical !== 'kg') return { quantity: round2(base / pref.toBase), unit: pref.canonical };
    return { quantity: round2(base), unit: 'g' };
  }
  if (kind === 'volume') {
    if (['tbsp', 'tsp', 'cup'].includes(pref.canonical)) return { quantity: round2(base / pref.toBase), unit: pref.canonical };
    if (base >= 1000) return { quantity: round2(base / 1000), unit: 'l' };
    return { quantity: round2(base), unit: 'ml' };
  }
  return { quantity: round2(base), unit: kind.startsWith('unit:') ? kind.slice(5) : '' };
}

export function formatQty(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  return String(round2(n));
}

export function amountLabel(item) {
  const unit = item?.unit || '';
  if (item?.quantity == null || item.quantity === '' || !Number.isFinite(Number(item.quantity))) return unit;
  return `${formatQty(Number(item.quantity))} ${unit}`.trim();
}

/**
 * Add up ingredient lines by ingredient and dimension.
 * Each input: { ingredient_name, quantity, unit, category?, ...extra }.
 * Returns one line per (ingredient, kind) with summed quantity, a readable unit and `sources`
 * (any `source` values passed in, de-duplicated).
 */
export function aggregateIngredients(items) {
  const groups = new Map();
  for (const item of items) {
    const key = ingredientKey(item);
    if (!key) continue;
    const kind = amountKind(item.unit);
    const gk = `${key}|${kind}`;
    const base = toBase(item.quantity, item.unit);
    if (!groups.has(gk)) {
      groups.set(gk, { key, kind, base: 0, ingredient_name: item.ingredient_name, unit: item.unit, category: categoryOf(item), sources: [] });
    }
    const g = groups.get(gk);
    g.base += base;
    if (item.source && !g.sources.includes(item.source)) g.sources.push(item.source);
  }
  return Array.from(groups.values()).map(g => ({
    ingredient_name: g.ingredient_name,
    normalized_name: g.key,
    ...fromBase(g.base, g.kind, g.unit),
    category: g.category,
    sources: g.sources
  }));
}

/**
 * How much of `need` is still missing after what the pantry holds.
 * Pantry rows without a quantity, or in a unit that cannot be compared, count as "enough".
 * Returns the missing amount as { quantity, unit }, or null when nothing is missing.
 */
export function shortfall(need, pantryRows) {
  const key = ingredientKey(need);
  const kind = amountKind(need.unit);
  const rows = pantryRows.filter(p => ingredientKey(p) === key);
  if (!rows.length) return { quantity: round2(toNumber(need.quantity)), unit: need.unit || '' };
  const comparable = rows.filter(p => amountKind(p.unit) === kind && p.quantity != null && p.quantity !== '');
  if (comparable.length < rows.length) return null; // have some in another unit: trust it
  const have = comparable.reduce((sum, p) => sum + toBase(p.quantity, p.unit), 0);
  const missing = toBase(need.quantity, need.unit) - have;
  if (missing <= 1e-9) return null;
  return fromBase(missing, kind, need.unit);
}

/**
 * Subtract `amount` from a pantry row. Returns the new { quantity, unit }, or null when it is used up.
 * A row in an incomparable unit is used up entirely, the safe old behaviour.
 */
export function subtractFromRow(row, amount) {
  const kind = amountKind(row.unit);
  if (kind !== amountKind(amount.unit) || row.quantity == null || row.quantity === '') return null;
  const left = toBase(row.quantity, row.unit) - toBase(amount.quantity, amount.unit);
  if (left <= 1e-9) return null;
  return fromBase(left, kind, row.unit);
}

/** Add `amount` to a pantry row. Incomparable units keep the row's amount. */
export function addToRow(row, amount) {
  const kind = amountKind(row.unit);
  if (kind !== amountKind(amount.unit) || row.quantity == null || row.quantity === '') {
    return { quantity: row.quantity, unit: row.unit };
  }
  return fromBase(toBase(row.quantity, row.unit) + toBase(amount.quantity, amount.unit), kind, row.unit);
}
