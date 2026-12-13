import { describe, it, expect } from 'vitest';
import {
  parseIngredientLine, canonicalIngredientName, guessCategory, categoryOf, isStapleItem,
  aggregateIngredients, shortfall, subtractFromRow, addToRow, parseQuantity
} from '../src/views/meals/ingredients.js';

const parse = (s) => {
  const p = parseIngredientLine(s);
  return [p.quantity, p.unit, p.ingredient_name];
};

describe('parseIngredientLine', () => {
  it('does not read the start of a word as a unit', () => {
    expect(parse('2 large eggs')).toEqual([2, '', 'large eggs']);
    expect(parse('1 lemon')).toEqual([1, '', 'lemon']);
    expect(parse('4 carrots')).toEqual([4, '', 'carrots']);
  });

  it('moves a trailing count unit out of the name', () => {
    expect(parse('3 garlic cloves')).toEqual([3, 'cloves', 'garlic']);
  });

  it('reads fractions and mixed numbers', () => {
    expect(parse('1/2 tsp salt')).toEqual([0.5, 'tsp', 'salt']);
    expect(parse('1 1/2 cups rice')).toEqual([1.5, 'cup', 'rice']);
    expect(parse('½ lemon')).toEqual([0.5, '', 'lemon']);
    expect(parse('1½ kg potatoes')).toEqual([1.5, 'kg', 'potatoes']);
  });

  it('reads units glued to the number and "of"', () => {
    expect(parse('300g minced beef')).toEqual([300, 'g', 'minced beef']);
    expect(parse('2 cans of chopped tomatoes')).toEqual([2, 'cans', 'chopped tomatoes']);
    expect(parse('400 ml coconut milk')).toEqual([400, 'ml', 'coconut milk']);
  });

  it('reads amounts at the end and "a"/"an"', () => {
    expect(parse('Minced beef, 400 g')).toEqual([400, 'g', 'Minced beef']);
    expect(parse('Tomatoes (2 cans)')).toEqual([2, 'cans', 'Tomatoes']);
    expect(parse('a pinch of salt')).toEqual([1, 'pinches', 'salt']);
    expect(parse('apple')).toEqual([1, '', 'apple']);
  });

  it('guesses an aisle', () => {
    expect(parseIngredientLine('200 g feta').category).toBe('Dairy & eggs');
    expect(parseIngredientLine('1 onion').category).toBe('Produce');
  });

  it('parses quantities', () => {
    expect(parseQuantity('2,5')).toBe(2.5);
    expect(parseQuantity('')).toBe(null);
  });
});

describe('canonicalIngredientName', () => {
  it('merges plurals, descriptors and synonyms', () => {
    expect(canonicalIngredientName('Cherry Tomatoes')).toBe('cherry tomato');
    expect(canonicalIngredientName('Extra Virgin Olive Oil')).toBe('olive oil');
    expect(canonicalIngredientName('Fresh Basil')).toBe('basil');
    expect(canonicalIngredientName('ground beef')).toBe('minced beef');
    expect(canonicalIngredientName('Garlic cloves')).toBe('garlic');
    expect(canonicalIngredientName('cheeses')).toBe('cheese');
  });

  it('keeps words that end in s in the singular', () => {
    expect(canonicalIngredientName('asparagus')).toBe('asparagus');
    expect(canonicalIngredientName('hummus')).toBe('hummus');
    expect(canonicalIngredientName('couscous')).toBe('couscous');
  });
});

describe('categories and staples', () => {
  it('maps old categories and guesses unknown ones', () => {
    expect(categoryOf({ ingredient_name: 'Feta', category: 'Dairy' })).toBe('Dairy & eggs');
    expect(categoryOf({ ingredient_name: 'Jasmine rice', category: 'Pantry' })).toBe('Dry goods');
    expect(guessCategory('Salmon fillets')).toBe('Meat & fish');
  });

  it('does not treat everything added to the pantry by hand as a staple', () => {
    expect(isStapleItem({ ingredient_name: 'Jasmine rice', category: 'Pantry' })).toBe(false);
    expect(isStapleItem({ ingredient_name: 'Olive oil', category: 'Pantry' })).toBe(true);
    expect(isStapleItem({ ingredient_name: 'Rice', category: 'Pantry', is_staple: true })).toBe(true);
  });
});

describe('amounts', () => {
  it('adds the same ingredient across units of one dimension', () => {
    const out = aggregateIngredients([
      { ingredient_name: 'Garlic', quantity: 4, unit: 'cloves', source: 'Mon dinner' },
      { ingredient_name: 'garlic', quantity: 3, unit: 'clove', source: 'Tue dinner' },
      { ingredient_name: 'Rice', quantity: 600, unit: 'g' },
      { ingredient_name: 'Rice', quantity: 0.5, unit: 'kg' }
    ]);
    const garlic = out.find(o => o.normalized_name === 'garlic');
    expect([garlic.quantity, garlic.unit]).toEqual([7, 'cloves']);
    expect(garlic.sources).toEqual(['Mon dinner', 'Tue dinner']);
    const rice = out.find(o => o.normalized_name === 'rice');
    expect([rice.quantity, rice.unit]).toEqual([1.1, 'kg']);
  });

  it('buys only the shortfall', () => {
    const pantry = [{ ingredient_name: 'Garlic', quantity: 4, unit: 'cloves' }];
    expect(shortfall({ ingredient_name: 'garlic', quantity: 7, unit: 'cloves' }, pantry)).toEqual({ quantity: 3, unit: 'cloves' });
    expect(shortfall({ ingredient_name: 'garlic', quantity: 3, unit: 'cloves' }, pantry)).toBe(null);
    expect(shortfall({ ingredient_name: 'onion', quantity: 2, unit: '' }, pantry)).toEqual({ quantity: 2, unit: '' });
  });

  it('trusts a pantry row in a unit it cannot compare', () => {
    const pantry = [{ ingredient_name: 'Olive oil', quantity: 1, unit: 'bottle' }];
    expect(shortfall({ ingredient_name: 'olive oil', quantity: 4, unit: 'tbsp' }, pantry)).toBe(null);
  });

  it('subtracts and adds amounts', () => {
    expect(subtractFromRow({ quantity: 100, unit: 'g' }, { quantity: 40, unit: 'g' })).toEqual({ quantity: 60, unit: 'g' });
    expect(subtractFromRow({ quantity: 100, unit: 'g' }, { quantity: 0.2, unit: 'kg' })).toBe(null);
    expect(addToRow({ quantity: 200, unit: 'g' }, { quantity: 500, unit: 'g' })).toEqual({ quantity: 700, unit: 'g' });
    expect(addToRow({ quantity: 1, unit: 'kg' }, { quantity: 500, unit: 'g' })).toEqual({ quantity: 1.5, unit: 'kg' });
  });
});
