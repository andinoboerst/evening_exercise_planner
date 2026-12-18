-- ==============================================================================
-- Recipe categories: one per recipe (Pasta & noodles, Soups & stews, ...).
-- Recipes saved before this get a category guessed from their tags and title,
-- the same guess the app makes (src/views/meals/recipeCategories.js).
-- ==============================================================================

ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS category TEXT;

UPDATE public.recipes r
SET category = CASE
  WHEN t ~ '\m(breakfast|brunch|porridge|oats|oatmeal|granola|pancakes?|omelett?e|frittata)\M' THEN 'Breakfast'
  WHEN t ~ '\m(dessert|cake|cookies?|brownies?|pie|tart|pudding|ice cream|sweet)\M' THEN 'Desserts'
  WHEN t ~ '\m(soup|stew|chowder|broth|ramen|pho|chili|chilli)\M' THEN 'Soups & stews'
  WHEN t ~ '\m(curry|curries|dal|dhal|masala|korma|tikka)\M' THEN 'Curries'
  WHEN t ~ '\m(pasta|spaghetti|penne|linguine|tagliatelle|fusilli|lasagne|lasagna|gnocchi|noodles?|udon|carbonara|macaroni)\M' THEN 'Pasta & noodles'
  WHEN t ~ '\m(sandwich|toastie|wrap|burrito|tacos?|quesadilla|burger|panini|bagel)\M' THEN 'Sandwiches & wraps'
  WHEN t ~ '\m(salad|bowl|poke)\M' THEN 'Salads & bowls'
  WHEN t ~ '\m(rice|risotto|paella|quinoa|couscous|bulgur|grain)\M' THEN 'Rice & grains'
  WHEN t ~ '\m(fish|salmon|tuna|cod|prawns?|shrimp|seafood|mussels|hake|trout)\M' THEN 'Fish & seafood'
  WHEN t ~ '\m(chicken|beef|pork|lamb|steak|sausages?|bacon|turkey|meatballs?|mince)\M' THEN 'Meat'
  WHEN t ~ '\m(snack|side|dip|hummus|fries|chips|bread)\M' THEN 'Snacks & sides'
  WHEN t ~ '\m(vegetarian|vegan|veggie|tofu|lentils?|chickpeas?)\M' THEN 'Vegetarian'
  ELSE 'Other'
END
FROM (
  SELECT id, lower(array_to_string(coalesce(tags, '{}'), ' ') || ' ' || title) AS t
  FROM public.recipes
) src
WHERE r.id = src.id AND r.category IS NULL;
