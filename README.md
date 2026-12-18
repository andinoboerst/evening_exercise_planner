# AndiNú

A private household app for two: a shared planner, meal prep with pantry and shopping list, shared lists, a note board, letters and a travel diary. Plain JavaScript with Vite, Supabase for data and sign-in, deployed on Vercel. Installable as a PWA.

## Pages

| Path | What it does | Code |
| --- | --- | --- |
| `/` | Today: tonight's sleep plan and events, tonight's dinner, recent list items and notes | `src/views/dashboard.js` |
| `/planner` | Week, day and month planner for both of you, sleep and alarms, Google Calendar feed | `src/views/planner/` |
| `/meals` | Meal prep: week plan, shopping list, pantry with amounts, recipe box | `src/views/meals/` |
| `/lists` | Shared lists (movies, records, places, anything) | `src/views/lists.js` |
| `/quotes` | Note board | `src/views/quotes.js` |
| `/journal` | Letters, including handwriting scans | `src/views/journal.js` |
| `/diary` | Travel diary | `src/views/diary.js` |
| `/routine` | Guided evening mat routine. Parked: not in the navigation, still reachable by URL | `src/views/routine.js`, `src/routine/` |

## Meal prep

The meal prep page follows one weekly loop: plan, shop, cook.

- **Week**: the next 7 days, lunch and dinner. A meal can be a recipe or free text ("Eating out"). Cooking extra turns later meals into leftovers. Past meals that were never marked ask "Did you cook it?".
- **Shop**: "Update from plan" adds what the plan needs minus what the pantry holds, grouped by aisle. Items you add by hand are never removed by an update. Ticking an item adds its amount to the pantry.
- **Pantry**: amounts per ingredient. Marking a meal cooked subtracts what it used; undo gives it back. Staples (oil, salt, spices, anything starred) are never subtracted.
- **Recipes**: grouped by category (Pasta & noodles, Soups & stews, your own ones), search, tags, servings (default 2), edit, and a paste box that understands lines like `1 1/2 cups rice` or `3 garlic cloves`. The calendar button on a recipe (or "Add to a day" inside it) puts it on any lunch or dinner of the coming week.

Code: pure logic in `ingredients.js` (units, parsing, aisles, amounts), `recipeCategories.js` (recipe categories and the guess for old recipes) and `planning.js` (shopping needs, pantry use, suggestions), both unit tested; data and sync in `store.js`; HTML in `render.js`; events in `index.js`. Changes sync between phones through Supabase realtime.

## Remind my partner

Every main page has a **Remind partner** button in its header. It opens a sheet with a picture of the latest changes and a friendly message for WhatsApp: the next meals or the shopping list, the next days in the planner, new list items, the newest note, that a letter is waiting (never its text), the newest diary story, or today on Home. On a phone, "Send on WhatsApp" opens the share menu with picture and text; on a laptop it copies the picture and opens WhatsApp Web. The partner's number is optional and stays on the phone.

Code: what each page shows and the message text in `src/components/remind/cards.js` (unit tested), the picture in `src/components/remind/image.js`, the button and sheet in `src/components/remindPartner.js`.

## Design system

`src/styles/16-design-system.css` holds the shared tokens (colours, spacing, radius, type) and components (`ui-btn`, `ui-input`, `ui-card`, `ui-chip`, `ui-tabs`, `ui-sheet`). Each page sets its own `--app-accent`. Toasts, the confirm dialog and Lucide icons come from `src/components/ui.js`. Fonts: Newsreader for headings, Plus Jakarta Sans for text, Caveat for handwriting.

## Setup

1. Copy `.env.example` to `.env` and fill in the Supabase URL and anon key. Set `VITE_ALLOWED_EMAILS` to your two Google accounts.
2. Apply the database migrations in `supabase/migrations` with `supabase db push`, or run them in order in the Supabase SQL editor. The latest ones (`20261213120000_meal_prep_amounts_and_history.sql` and `20261218120000_add_recipe_categories.sql`) are needed for the meal prep page.
3. Run it:

```bash
npm install
npm run dev     # local dev server
npm test        # unit tests (Vitest)
npm run build   # production build in dist/
```

Without Supabase settings the app runs in demo mode and keeps data in the browser.

Server routes in `api/` run on Vercel: the planner's calendar feed and alarms (`api/planner`) and the journal handwriting scan (`api/journal/transcribe.js`, needs `GEMINI_API_KEY`).
