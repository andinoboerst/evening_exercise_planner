import { describe, it, expect } from 'vitest';
import {
  whoAmI, partnerOf, mealCards, plannerCards, listCards, noteCards, letterCards, diaryCards, homeCards,
  messageFor, normalizePhone, whatsappUrl, dayName
} from '../src/components/remind/cards.js';

const today = '2026-12-18';

describe('who is sending', () => {
  it('uses the remembered author first, then the Google account', () => {
    expect(whoAmI({ email: 'someone@x.com' }, 'Núria')).toBe('Núria');
    expect(whoAmI({ user_metadata: { full_name: 'Nuria G' } })).toBe('Núria');
    expect(whoAmI({ email: 'andino@x.com' })).toBe('Andino');
    expect(partnerOf('Andino')).toBe('Núria');
    expect(partnerOf('Núria')).toBe('Andino');
  });
});

describe('meals', () => {
  const recipes = new Map([['r1', { id: 'r1', title: 'Pasta' }]]);
  const entries = [
    { id: 'a', meal_date: '2026-12-18', slot_type: 'dinner', recipe_id: 'r1' },
    { id: 'b', meal_date: '2026-12-19', slot_type: 'lunch', recipe_id: 'r1', source_meal_prep_id: 'a' },
    { id: 'c', meal_date: '2026-12-19', slot_type: 'dinner', custom_meal_title: 'Eating out' },
    { id: 'd', meal_date: '2026-12-25', slot_type: 'dinner', custom_meal_title: 'Too far ahead' }
  ];
  const shopping = [
    { id: 's1', ingredient_name: 'Garlic', quantity: 3, unit: 'cloves', is_checked: false },
    { id: 's2', ingredient_name: 'Milk', quantity: 1, unit: 'l', is_checked: false },
    { id: 's3', ingredient_name: 'Bread', is_checked: true }
  ];

  it('shows the next three days, skipping empty days', () => {
    const [week] = mealCards({ entries, recipes, shopping, today });
    expect(week.groups).toEqual([
      { heading: 'Today', items: ['Dinner: Pasta'] },
      { heading: 'Tomorrow', items: ['Lunch: Pasta (leftovers)', 'Dinner: Eating out'] }
    ]);
  });

  it('lists only what is still to buy, by aisle', () => {
    const [, shop] = mealCards({ entries, recipes, shopping, today });
    const all = shop.groups.flatMap(g => g.items);
    expect(all).toHaveLength(2);
    expect(all.some(i => i.startsWith('Garlic'))).toBe(true);
    expect(all.some(i => i.startsWith('Bread'))).toBe(false);
    expect(shop.intro).toContain('2 things');
  });

  it('says so when nothing is planned', () => {
    const [week] = mealCards({ today });
    expect(week.groups).toEqual([]);
    expect(week.intro).toContain('empty');
  });
});

describe('planner', () => {
  it('lists events of the next days in time order, all-day first', () => {
    const events = [
      { id: '1', title: 'Dinner with friends', event_date: '2026-12-18', start_time: '20:00:00', owner_type: 'together', recurrence_type: 'none' },
      { id: '2', title: 'Gym', event_date: '2026-12-18', start_time: '07:30:00', owner_type: 'her', recurrence_type: 'none' },
      { id: '3', title: 'Holiday', event_date: '2026-12-18', is_all_day: true, owner_type: 'together', recurrence_type: 'none' },
      { id: '4', title: 'Later', event_date: '2026-12-30', start_time: '10:00:00', owner_type: 'me', recurrence_type: 'none' }
    ];
    const [card] = plannerCards({ events, today });
    expect(card.groups).toEqual([{ heading: 'Today', items: ['All day · Holiday', '07:30 · Gym (Núria)', '20:00 · Dinner with friends'] }]);
  });
});

describe('lists, notes, letters, diary, home', () => {
  it('shows the newest open list items, grouped by list', () => {
    const categories = [{ id: 'm', name: 'Movies', icon: '🎬' }, { id: 'p', name: 'Places', icon: '✈️' }];
    const items = [
      { id: '1', category_id: 'm', title: 'Old movie', created_at: '2026-12-01' },
      { id: '2', category_id: 'p', title: 'Kyoto', created_at: '2026-12-17' },
      { id: '3', category_id: 'm', title: 'Seen it', created_at: '2026-12-18', is_completed: true }
    ];
    const [card] = listCards({ categories, items });
    expect(card.groups[0]).toEqual({ heading: '✈️ Places', items: ['Kyoto'] });
    expect(card.intro).toContain('*Kyoto* is new');
    expect(card.intro).toContain('Places');
  });

  it('shows the newest note', () => {
    const [card] = noteCards({ quotes: [
      { quote_text: 'old', created_at: '2026-12-01' },
      { quote_text: 'new one', author_speaker: 'Núria 💗', created_at: '2026-12-18' }
    ] });
    expect(card.quote).toEqual({ text: 'new one', by: 'Núria 💗' });
  });

  it('never puts the text of a letter on the reminder', () => {
    const [card] = letterCards({ entries: [{ author: 'Andino', title: 'For you', body: 'secret words', entry_date: '2026-12-18' }] });
    expect(JSON.stringify(card)).not.toContain('secret');
    expect(card.groups[0].heading).toBe('From Andino 🧉');
  });

  it('shows the newest diary story with the start of its text', () => {
    const [card] = diaryCards({ entries: [
      { title: 'Lisbon', location: 'Portugal', start_date: '2026-11-01', created_at: '2026-12-18', blocks: [{ type: 'text', text: 'We walked all day.' }] },
      { title: 'Older', start_date: '2026-12-01', created_at: '2026-12-02' }
    ] });
    expect(card.title).toBe('Lisbon');
    expect(card.quote.text).toBe('We walked all day.');
  });

  it('home shows tonight and today', () => {
    const [card] = homeCards({ tonightMeal: { recipes: { title: 'Soup' } }, events: [{ title: 'Yoga', timeLabel: '18:00' }] });
    expect(card.groups.map(g => g.heading)).toEqual(['Dinner tonight', 'Today']);
  });
});

describe('WhatsApp text', () => {
  const card = {
    intro: 'here’s what’s cooking 🍲', path: '/meals',
    groups: [{ heading: 'Today', items: ['Dinner: Pasta'] }, { heading: 'Tomorrow', items: ['Lunch: Salad'] }]
  };

  it('greets the partner, lists the items and links the page', () => {
    const text = messageFor(card, { me: 'Andino', origin: 'https://andinu.cc' });
    expect(text.split('\n')).toEqual([
      'Hey Núria 💗 here’s what’s cooking 🍲', '', '• Today: Dinner: Pasta', '• Tomorrow: Lunch: Salad', '', 'https://andinu.cc/meals'
    ]);
    expect(messageFor(card, { me: 'Núria' })).toMatch(/^Hey Andino 🧉/);
  });

  it('shortens long lists', () => {
    const long = { ...card, groups: [{ heading: 'x', items: Array.from({ length: 12 }, (_, i) => `item ${i}`) }] };
    expect(messageFor(long, { maxLines: 8 })).toContain('…and 4 more');
  });

  it('builds wa.me links with or without a number', () => {
    expect(normalizePhone('+34 600 12 34 56')).toBe('34600123456');
    expect(normalizePhone('0049 170 1234567')).toBe('491701234567');
    expect(normalizePhone('123')).toBe('');
    expect(whatsappUrl('Hi & bye', '+34 600 123 456')).toBe('https://wa.me/34600123456?text=Hi%20%26%20bye');
    expect(whatsappUrl('Hi')).toBe('https://wa.me/?text=Hi');
  });

  it('names days', () => {
    expect(dayName(today, today)).toBe('Today');
    expect(dayName('2026-12-19', today)).toBe('Tomorrow');
    expect(dayName('2026-12-20', today)).toBe('Sunday');
  });
});
