// "Remind my partner": what each page puts on the WhatsApp reminder.
// Pure functions only (no DOM), so they are unit tested. Each builder returns one or more
// cards; a card is what the share sheet previews, draws as an image and sends as text:
//   { key, label, page, emoji, accent, path, title, subtitle, groups: [{ heading, items: [] }],
//     quote?: { text, by }, empty, intro }
// The WhatsApp text is made from the card by messageFor().
import { CATEGORIES, categoryOf, amountLabel } from '../../views/meals/ingredients.js';
import { addDays, parseISO, SLOTS, SLOT_LABEL } from '../../views/meals/planning.js';
import { OWNER_TYPES, projectEventsForDate } from '../../utils/calendarSync.js';

export const PEOPLE = {
  Andino: { id: 'Andino', name: 'Andino', emoji: '🧉' },
  Núria: { id: 'Núria', name: 'Núria', emoji: '💗' }
};

const ACCENT = {
  home: '#C86D51', planner: '#03575E', meals: '#2D5A43', lists: '#2563EB',
  notes: '#D97706', letters: '#BE505A', diary: '#3F7D6E'
};

/** Who is holding the phone: the name the letters page remembers, else a guess from the Google account. */
export function whoAmI(user, remembered = '') {
  if (PEOPLE[remembered]) return remembered;
  const hay = `${user?.user_metadata?.full_name || ''} ${user?.email || ''}`.toLowerCase();
  return hay.includes('nuria') || hay.includes('núria') ? 'Núria' : 'Andino';
}
export const partnerOf = (me) => (me === 'Núria' ? 'Andino' : 'Núria');

// ---------------------------------------------------------------------------
// Dates and small helpers
// ---------------------------------------------------------------------------
export function dayName(iso, today) {
  if (iso === today) return 'Today';
  if (iso === addDays(today, 1)) return 'Tomorrow';
  return parseISO(iso).toLocaleDateString('en-GB', { weekday: 'long' });
}
const shortDate = (iso) => parseISO(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const longDate = (iso) => (iso ? parseISO(iso.slice(0, 10)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const byNewest = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));
const clip = (text, max) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Meals: next few days of meals, and the shopping list
// ---------------------------------------------------------------------------
export function mealCards({ entries = [], recipes = new Map(), shopping = [], today, days = 3 }) {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i));
  const groups = dates.map(date => ({
    heading: dayName(date, today),
    items: SLOTS.map(slot => {
      const e = entries.find(x => x.meal_date === date && x.slot_type === slot);
      const title = e ? (recipes.get(e.recipe_id)?.title || e.custom_meal_title) : '';
      if (!title) return null;
      return `${SLOT_LABEL[slot]}: ${title}${e.source_meal_prep_id ? ' (leftovers)' : ''}`;
    }).filter(Boolean)
  })).filter(g => g.items.length);

  const week = {
    key: 'meals-week', label: 'Next meals', page: 'Meals', emoji: '🍲', accent: ACCENT.meals, path: '/meals',
    title: 'What’s cooking', subtitle: `${shortDate(dates[0])} to ${shortDate(dates[dates.length - 1])}`,
    groups, empty: 'Nothing planned yet. Let’s pick some meals together!',
    intro: groups.length ? 'here’s what’s cooking the next few days 🍲' : 'our meal plan is empty for the next few days. Want to plan together? 🍲'
  };

  const open = shopping.filter(s => !s.is_checked);
  const byAisle = new Map(CATEGORIES.map(c => [c, []]));
  open.forEach(i => byAisle.get(categoryOf(i))?.push(`${i.ingredient_name}${amountLabel(i) ? ` (${amountLabel(i)})` : ''}`));
  const shop = {
    key: 'meals-shop', label: 'Shopping list', page: 'Meals', emoji: '🛒', accent: ACCENT.meals, path: '/meals',
    title: 'Shopping list', subtitle: open.length ? plural(open.length, 'thing') + ' to buy' : 'All done',
    groups: [...byAisle].filter(([, l]) => l.length).map(([heading, items]) => ({ heading, items })),
    empty: 'Nothing on the list right now.',
    intro: open.length ? `the shopping list has ${plural(open.length, 'thing')} on it 🛒 Could you have a look?` : 'the shopping list is empty 🛒'
  };
  return [week, shop];
}

// ---------------------------------------------------------------------------
// Planner: the next few days of events
// ---------------------------------------------------------------------------
export function eventLabel(ev) {
  const time = ev.is_all_day || !ev.start_time ? 'All day' : ev.start_time.slice(0, 5);
  const owner = OWNER_TYPES[ev.owner_type]?.label;
  const who = owner && ev.owner_type !== 'together' ? ` (${owner})` : '';
  return `${time} · ${ev.title}${who}`;
}

export function plannerCards({ events = [], today, days = 3 }) {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i));
  const sortKey = (ev) => (ev.is_all_day || !ev.start_time ? '00:00' : ev.start_time);
  const groups = dates.map(date => ({
    heading: dayName(date, today),
    items: projectEventsForDate(events, date)
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
      .map(eventLabel)
  })).filter(g => g.items.length);
  return [{
    key: 'planner', label: 'Next days', page: 'Planner', emoji: '📅', accent: ACCENT.planner, path: '/planner',
    title: 'Coming up', subtitle: `${shortDate(dates[0])} to ${shortDate(dates[dates.length - 1])}`,
    groups, empty: 'Nothing in the calendar yet. A free few days!',
    intro: groups.length ? 'here’s what’s coming up the next few days 📅' : 'the next few days are still free in our planner 📅 Shall we plan something?'
  }];
}

// ---------------------------------------------------------------------------
// Lists: the newest open items
// ---------------------------------------------------------------------------
export function listCards({ categories = [], items = [], limit = 6 }) {
  const recent = items.filter(i => !i.is_completed).sort(byNewest).slice(0, limit);
  const catOf = (i) => categories.find(c => c.id === i.category_id);
  const groups = [];
  recent.forEach(i => {
    const c = catOf(i);
    const heading = `${c?.icon || '📋'} ${c?.name || 'List'}`;
    let g = groups.find(x => x.heading === heading);
    if (!g) groups.push(g = { heading, items: [] });
    g.items.push(i.subtitle_or_note ? `${i.title} (${clip(i.subtitle_or_note, 40)})` : i.title);
  });
  const newest = recent[0];
  return [{
    key: 'lists', label: 'New on our lists', page: 'Lists', emoji: '✨', accent: ACCENT.lists, path: '/lists',
    title: 'New on our lists', subtitle: newest ? `Latest: ${newest.title}` : '',
    groups, empty: 'Our lists are waiting for ideas.',
    intro: newest ? `*${newest.title}* is new on our ${catOf(newest)?.name || 'shared'} list ✨ Have a look!` : 'our shared lists need some new ideas ✨'
  }];
}

// ---------------------------------------------------------------------------
// Notes: the newest note on the board
// ---------------------------------------------------------------------------
export function noteCards({ quotes = [] }) {
  const latest = [...quotes].sort(byNewest)[0];
  return [{
    key: 'notes', label: 'Newest note', page: 'Note Board', emoji: '📌', accent: ACCENT.notes, path: '/quotes',
    title: 'A new note on the board', subtitle: latest?.context_or_location || '',
    groups: [], quote: latest ? { text: clip(latest.quote_text, 220), by: latest.author_speaker || '' } : null,
    empty: 'The board is empty. Stick the first note!',
    intro: latest ? 'there’s a new note on our board 📌 Go have a look!' : 'our note board misses you 📌'
  }];
}

// ---------------------------------------------------------------------------
// Letters: only that a letter is waiting (the text stays a surprise)
// ---------------------------------------------------------------------------
export function letterCards({ entries = [] }) {
  const latest = [...entries].sort((a, b) => `${b.entry_date}${b.created_at}`.localeCompare(`${a.entry_date}${a.created_at}`))[0];
  const from = latest && PEOPLE[latest.author];
  return [{
    key: 'letters', label: 'New letter', page: 'Letters', emoji: '💌', accent: ACCENT.letters, path: '/journal',
    title: 'A letter is waiting for you', subtitle: latest ? longDate(latest.entry_date) : '',
    groups: latest ? [{ heading: from ? `From ${from.name} ${from.emoji}` : 'New letter', items: [latest.title ? `“${clip(latest.title, 80)}”` : 'Open it in the app'] }] : [],
    empty: 'No letters yet. Maybe write the first one?',
    intro: latest ? 'a new letter is waiting for you 💌' : 'our letter box is still empty 💌'
  }];
}

// ---------------------------------------------------------------------------
// Diary: the newest story
// ---------------------------------------------------------------------------
export function diaryCards({ entries = [] }) {
  const latest = [...entries].sort(byNewest)[0];
  const firstText = latest ? (latest.blocks || []).find(b => b.type === 'text' && b.text)?.text : '';
  return [{
    key: 'diary', label: 'New story', page: 'Diary', emoji: '📖', accent: ACCENT.diary, path: '/diary',
    title: latest ? latest.title : 'Our Diary',
    subtitle: latest ? [latest.location ? `📍 ${latest.location}` : '', longDate(latest.start_date)].filter(Boolean).join(' · ') : '',
    groups: [], quote: firstText ? { text: clip(firstText, 220), by: '' } : null,
    empty: 'No stories yet. Where shall we go next?',
    intro: latest ? `there’s a new story in our diary: *${latest.title}* 📖` : 'our diary is waiting for our next adventure 📖'
  }];
}

// ---------------------------------------------------------------------------
// Home: a short look at today
// ---------------------------------------------------------------------------
export function homeCards({ tonightMeal = null, events = [], sleep = null, latestQuote = null }) {
  const groups = [];
  const dinner = tonightMeal?.recipes?.title || tonightMeal?.custom_meal_title;
  if (dinner) groups.push({ heading: 'Dinner tonight', items: [dinner] });
  if (events.length) groups.push({ heading: 'Today', items: events.map(e => `${e.timeLabel ? `${e.timeLabel} · ` : ''}${e.title}`) });
  if (sleep) groups.push({ heading: 'Tonight', items: [`${sleep.icon} ${sleep.desc} · bed ${sleep.bedtime}`] });
  return [{
    key: 'home', label: 'Today', page: 'Home', emoji: '🏡', accent: ACCENT.home, path: '/',
    title: 'Our day', subtitle: new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    groups, quote: latestQuote ? { text: clip(latestQuote.quote_text, 140), by: latestQuote.author_speaker || '' } : null,
    empty: 'A quiet day. Take a peek at the app!',
    intro: 'here’s our day in AndiNú ✨ Take a peek!'
  }];
}

// ---------------------------------------------------------------------------
// WhatsApp text and link
// ---------------------------------------------------------------------------
export const GREETING = 'Hola amor! 🩵';

/** The text that goes with the picture (and on its own for "text only"). */
export function messageFor(card, { origin = '', maxLines = 8 } = {}) {
  const intro = card.intro.charAt(0).toUpperCase() + card.intro.slice(1);
  const lines = [`${GREETING} ${intro}`];
  const items = card.groups.flatMap(g => g.items.map(i => (card.groups.length > 1 ? `${g.heading}: ${i}` : i)));
  if (items.length) {
    lines.push('');
    items.slice(0, maxLines).forEach(i => lines.push(`• ${i}`));
    if (items.length > maxLines) lines.push(`…and ${items.length - maxLines} more`);
  }
  if (origin) lines.push('', `${origin}${card.path}`);
  return lines.join('\n');
}

/** Keep the digits of a phone number, as wa.me wants them (country code, no +, no spaces). */
export function normalizePhone(raw = '') {
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits.length >= 7 ? digits : '';
}

export function whatsappUrl(text, phone = '') {
  const n = normalizePhone(phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
