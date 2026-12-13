-- ==============================================================================
-- Meal prep overhaul: real pantry amounts, kept history, servings, live sync
-- ==============================================================================

-- 1. Recipes: how many people a recipe feeds (default: the two of us)
ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS servings INTEGER NOT NULL DEFAULT 2;

-- 2. Plan entries: "we did not cook this" is now an explicit answer, and past
--    entries are kept as history instead of being deleted by the app.
ALTER TABLE public.meal_plan_days
  ADD COLUMN IF NOT EXISTS skipped BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_meal_plan_days_recipe ON public.meal_plan_days(recipe_id);

-- 3. Shopping items: remember where an item came from so regenerating the list
--    never deletes what someone added by hand, plus a short "for Tue dinner" note.
ALTER TABLE public.meal_shopping_items
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS note TEXT;

ALTER TABLE public.meal_shopping_items DROP CONSTRAINT IF EXISTS chk_meal_shopping_items_source;
ALTER TABLE public.meal_shopping_items
  ADD CONSTRAINT chk_meal_shopping_items_source CHECK (source IN ('manual', 'plan'));

-- Rows the old app generated from a plan
UPDATE public.meal_shopping_items SET source = 'plan' WHERE meal_plan_id IS NOT NULL AND source = 'manual';

-- 4. Ticking an item now ADDS its amount to the pantry (with unit conversion),
--    and unticking subtracts it again. That maths lives in the app
--    (src/views/meals/ingredients.js), so the old trigger, which overwrote the
--    pantry amount and deleted the whole row on untick, is removed.
DROP TRIGGER IF EXISTS trg_shopping_item_pantry_sync ON public.meal_shopping_items;

-- 5. Live sync between phones
DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['recipes', 'recipe_ingredients', 'pantry_items', 'meal_plan_days', 'meal_shopping_items'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
