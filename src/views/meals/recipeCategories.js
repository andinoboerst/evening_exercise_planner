// Recipe categories: one per recipe, shown as groups and filters in the recipe box.
// A recipe saved before categories existed gets a guess from its tags and title
// until someone picks one in the editor.

export const RECIPE_CATEGORIES = [
  'Pasta & noodles',
  'Rice & grains',
  'Soups & stews',
  'Curries',
  'Salads & bowls',
  'Sandwiches & wraps',
  'Meat',
  'Fish & seafood',
  'Vegetarian',
  'Breakfast',
  'Snacks & sides',
  'Desserts',
  'Other'
];

// First match wins, so the more specific dishes come before the broad ones.
const GUESSES = [
  ['Breakfast', /\b(breakfast|brunch|porridge|oats|oatmeal|granola|pancakes?|omelett?e|frittata|eggs benedict)\b/],
  ['Desserts', /\b(dessert|cake|cookies?|brownies?|pie|tart|pudding|ice cream|sweet)\b/],
  ['Soups & stews', /\b(soup|stew|chowder|broth|ramen|pho|chili|chilli)\b/],
  ['Curries', /\b(curry|curries|dal|dhal|masala|korma|tikka)\b/],
  ['Pasta & noodles', /\b(pasta|spaghetti|penne|linguine|tagliatelle|fusilli|lasagne|lasagna|gnocchi|noodles?|udon|carbonara|macaroni)\b/],
  ['Sandwiches & wraps', /\b(sandwich|toastie|wrap|burrito|tacos?|quesadilla|burger|panini|bagel)\b/],
  ['Salads & bowls', /\b(salad|bowl|poke)\b/],
  ['Rice & grains', /\b(rice|risotto|paella|quinoa|couscous|bulgur|grain|fried rice)\b/],
  ['Fish & seafood', /\b(fish|salmon|tuna|cod|prawns?|shrimp|seafood|mussels|hake|trout)\b/],
  ['Meat', /\b(chicken|beef|pork|lamb|steak|sausages?|bacon|turkey|meatballs?|mince)\b/],
  ['Snacks & sides', /\b(snack|side|dip|hummus|fries|chips|bread)\b/],
  ['Vegetarian', /\b(vegetarian|vegan|veggie|tofu|lentils?|chickpeas?)\b/]
];

const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

/** Guess a category from a recipe's tags and title. */
export function guessRecipeCategory(recipe) {
  const text = [...(recipe?.tags || []), recipe?.title || ''].join(' ').toLowerCase();
  for (const [category, re] of GUESSES) if (re.test(text)) return category;
  return 'Other';
}

/** A recipe's category: the one it was given, else a guess. */
export function recipeCategoryOf(recipe) {
  return clean(recipe?.category) || guessRecipeCategory(recipe);
}

/** Tidy a typed category: trimmed, matched to a built-in one regardless of case, or null. */
export function normalizeRecipeCategory(value) {
  const v = clean(value);
  if (!v) return null;
  return RECIPE_CATEGORIES.find(c => c.toLowerCase() === v.toLowerCase()) || v;
}

/** Categories in use, in the built-in order, then your own ones alphabetically, "Other" last. */
export function usedRecipeCategories(recipes) {
  const used = new Set(recipes.map(recipeCategoryOf));
  const builtIn = RECIPE_CATEGORIES.filter(c => c !== 'Other' && used.has(c));
  const own = [...used].filter(c => !RECIPE_CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b));
  return [...builtIn, ...own, ...(used.has('Other') ? ['Other'] : [])];
}

/** [[category, recipes]] for the categories that have recipes, in display order. */
export function groupByRecipeCategory(recipes) {
  return usedRecipeCategories(recipes)
    .map(c => [c, recipes.filter(r => recipeCategoryOf(r) === c)])
    .filter(([, list]) => list.length);
}

/** Every category to offer in the editor: built-in ones plus any you made up. */
export function categoryChoices(recipes) {
  const own = usedRecipeCategories(recipes).filter(c => !RECIPE_CATEGORIES.includes(c));
  return [...RECIPE_CATEGORIES.filter(c => c !== 'Other'), ...own, 'Other'];
}
