// Six recipes to start an empty recipe box with (only when you ask for them).
// Each feeds 2. Aisle categories are guessed from the names.
export const STARTER_RECIPES = [
  {
    title: 'Spaghetti Aglio, Olio e Peperoncino',
    description: 'Classic Roman garlic, chili flakes, and golden olive oil pasta.',
    instructions: 'Cook spaghetti al dente.\nIn a pan, gently infuse olive oil with sliced garlic and red pepper flakes.\nToss pasta with emulsion of pasta water.\nTop with parsley & parmesan.',
    prep_time_minutes: 15,
    tags: ['quick', 'pasta', 'comfort', 'vegetarian'],
    recipe_ingredients: [
      { ingredient_name: 'Spaghetti', quantity: 250, unit: 'g' },
      { ingredient_name: 'Extra Virgin Olive Oil', quantity: 4, unit: 'tbsp' },
      { ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' },
      { ingredient_name: 'Red Chili Flakes', quantity: 1, unit: 'tsp' },
      { ingredient_name: 'Parmesan Cheese', quantity: 40, unit: 'g' }
    ]
  },
  {
    title: 'Mediterranean Chickpea & Avocado Bowl',
    description: 'Crisp cucumbers, cherry tomatoes, creamy avocado, and lemon herb chickpeas.',
    instructions: 'Rinse chickpeas.\nChop cucumbers, tomatoes, and avocado.\nToss with olive oil, lemon juice, salt, and crumbled feta.',
    prep_time_minutes: 20,
    tags: ['quick', 'healthy', 'vegetarian', 'salad'],
    recipe_ingredients: [
      { ingredient_name: 'Canned Chickpeas', quantity: 1, unit: 'can' },
      { ingredient_name: 'Avocado', quantity: 1, unit: 'whole' },
      { ingredient_name: 'Cherry Tomatoes', quantity: 150, unit: 'g' },
      { ingredient_name: 'Cucumber', quantity: 1, unit: 'whole' },
      { ingredient_name: 'Extra Virgin Olive Oil', quantity: 2, unit: 'tbsp' },
      { ingredient_name: 'Lemon', quantity: 1, unit: 'whole' }
    ]
  },
  {
    title: 'Sheet Pan Salmon & Roasted Greens',
    description: 'Tender honey-dijon glazed salmon fillets with broccolini and baby potatoes.',
    instructions: 'Roast halved potatoes 15 min at 200C.\nAdd salmon fillets brushed with mustard-honey glaze and broccolini.\nRoast 12-14 min until tender.',
    prep_time_minutes: 30,
    tags: ['healthy', 'weekend', 'high-protein'],
    recipe_ingredients: [
      { ingredient_name: 'Salmon Fillets', quantity: 2, unit: 'fillets' },
      { ingredient_name: 'Broccolini', quantity: 200, unit: 'g' },
      { ingredient_name: 'Baby Potatoes', quantity: 300, unit: 'g' },
      { ingredient_name: 'Extra Virgin Olive Oil', quantity: 2, unit: 'tbsp' },
      { ingredient_name: 'Dijon Mustard', quantity: 1, unit: 'tbsp' }
    ]
  },
  {
    title: 'Creamy Tomato & Basil Penne',
    description: 'Rich tomato cream sauce infused with garlic, shallots, and fresh basil.',
    instructions: 'Saute garlic and shallots in butter.\nPour in tomato passata and simmer.\nStir in heavy cream and parmesan.\nFold in boiled penne and fresh basil.',
    prep_time_minutes: 20,
    tags: ['pasta', 'comfort', 'quick', 'vegetarian'],
    recipe_ingredients: [
      { ingredient_name: 'Penne', quantity: 250, unit: 'g' },
      { ingredient_name: 'Tomato Passata', quantity: 400, unit: 'g' },
      { ingredient_name: 'Heavy Cream', quantity: 100, unit: 'ml' },
      { ingredient_name: 'Garlic', quantity: 3, unit: 'cloves' },
      { ingredient_name: 'Fresh Basil', quantity: 1, unit: 'handful' }
    ]
  },
  {
    title: 'Caprese Ciabatta Sandwich',
    description: 'Mozzarella, ripe tomato and basil pressed into toasted ciabatta.',
    instructions: 'Slice ciabatta and toast lightly.\nLayer mozzarella, tomato slices and basil.\nDrizzle with olive oil and press closed.',
    prep_time_minutes: 10,
    tags: ['quick', 'sandwich', 'vegetarian'],
    recipe_ingredients: [
      { ingredient_name: 'Ciabatta Roll', quantity: 1, unit: 'whole' },
      { ingredient_name: 'Mozzarella', quantity: 125, unit: 'g' },
      { ingredient_name: 'Tomato', quantity: 1, unit: 'whole' },
      { ingredient_name: 'Fresh Basil', quantity: 1, unit: 'handful' },
      { ingredient_name: 'Extra Virgin Olive Oil', quantity: 1, unit: 'tbsp' }
    ]
  },
  {
    title: 'Greek Orzo Salad',
    description: 'Lemony orzo with feta, olives, cucumber and herbs - great cold.',
    instructions: 'Boil orzo and rinse under cold water.\nToss with chopped cucumber, olives and feta.\nDress with lemon juice and olive oil.',
    prep_time_minutes: 20,
    tags: ['salad', 'quick', 'healthy', 'vegetarian'],
    recipe_ingredients: [
      { ingredient_name: 'Orzo', quantity: 200, unit: 'g' },
      { ingredient_name: 'Feta Cheese', quantity: 100, unit: 'g' },
      { ingredient_name: 'Kalamata Olives', quantity: 60, unit: 'g' },
      { ingredient_name: 'Cucumber', quantity: 1, unit: 'whole' },
      { ingredient_name: 'Lemon', quantity: 1, unit: 'whole' }
    ]
  }
];
