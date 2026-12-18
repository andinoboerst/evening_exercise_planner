import { describe, it, expect } from 'vitest';
import {
  guessRecipeCategory, recipeCategoryOf, normalizeRecipeCategory, usedRecipeCategories, groupByRecipeCategory, categoryChoices
} from '../src/views/meals/recipeCategories.js';
import { STARTER_RECIPES } from '../src/views/meals/starterRecipes.js';

describe('recipe categories', () => {
  it('guesses from tags and title', () => {
    expect(guessRecipeCategory({ title: 'Aglio e olio', tags: ['pasta'] })).toBe('Pasta & noodles');
    expect(guessRecipeCategory({ title: 'Sheet Pan Salmon', tags: ['healthy'] })).toBe('Fish & seafood');
    expect(guessRecipeCategory({ title: 'Red lentil soup', tags: ['vegetarian'] })).toBe('Soups & stews');
    expect(guessRecipeCategory({ title: 'Chickpea bowl', tags: ['vegetarian'] })).toBe('Salads & bowls');
    expect(guessRecipeCategory({ title: 'Mystery', tags: [] })).toBe('Other');
  });

  it('gives every starter recipe a real category', () => {
    for (const r of STARTER_RECIPES) expect(guessRecipeCategory(r)).not.toBe('Other');
  });

  it('prefers a chosen category over the guess', () => {
    expect(recipeCategoryOf({ title: 'Pasta salad', tags: ['pasta'], category: 'Salads & bowls' })).toBe('Salads & bowls');
    expect(recipeCategoryOf({ title: 'Pasta salad', tags: ['pasta'], category: '  ' })).toBe('Pasta & noodles');
  });

  it('matches typed categories to built-in ones and keeps your own', () => {
    expect(normalizeRecipeCategory(' pasta & NOODLES ')).toBe('Pasta & noodles');
    expect(normalizeRecipeCategory('Sunday  roasts')).toBe('Sunday roasts');
    expect(normalizeRecipeCategory('')).toBeNull();
  });

  it('orders groups built-in first, your own next, Other last', () => {
    const recipes = [
      { title: 'Mystery' },
      { title: 'Roast', category: 'Sunday roasts' },
      { title: 'Soup' },
      { title: 'Spaghetti' }
    ];
    expect(usedRecipeCategories(recipes)).toEqual(['Pasta & noodles', 'Soups & stews', 'Sunday roasts', 'Other']);
    expect(groupByRecipeCategory(recipes).map(([c, l]) => [c, l.length])).toEqual([
      ['Pasta & noodles', 1], ['Soups & stews', 1], ['Sunday roasts', 1], ['Other', 1]
    ]);
    const choices = categoryChoices(recipes);
    expect(choices).toContain('Sunday roasts');
    expect(choices.at(-1)).toBe('Other');
  });
});
