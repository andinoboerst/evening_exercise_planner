// Seed data for a household that opens the planner for the first time.
import { formatDateISO } from '../../utils/calendarSync.js';

// Starter / fallback Mon–Sun sleep template
export const DEFAULT_SLEEP_TEMPLATE = [
  { day_of_week: 1, sleep_location: 'her_place', bedtime: '23:00', wake_time: '07:15', my_wake_time: null, her_wake_time: null },
  { day_of_week: 2, sleep_location: 'her_place', bedtime: '23:00', wake_time: '07:15', my_wake_time: null, her_wake_time: null },
  { day_of_week: 3, sleep_location: 'apart', bedtime: '23:30', wake_time: '07:30', my_wake_time: '07:30', her_wake_time: '08:00' },
  { day_of_week: 4, sleep_location: 'my_place', bedtime: '23:30', wake_time: '07:30', my_wake_time: null, her_wake_time: null },
  { day_of_week: 5, sleep_location: 'my_place', bedtime: '00:00', wake_time: '09:00', my_wake_time: null, her_wake_time: null },
  { day_of_week: 6, sleep_location: 'my_place', bedtime: '00:30', wake_time: '09:30', my_wake_time: null, her_wake_time: null },
  { day_of_week: 7, sleep_location: 'her_place', bedtime: '23:00', wake_time: '07:15', my_wake_time: null, her_wake_time: null }
];

// Demo events for the week starting on `monday`
export function getStarterEvents(monday) {
  const d = (offsetDays) => {
    const dt = new Date(monday);
    dt.setDate(dt.getDate() + offsetDays);
    return formatDateISO(dt);
  };

  return [
    {
      id: 'ev-demo-1',
      title: 'Weekly Life & Meal Sync',
      notes: 'Review calendar, coordinate grocery run and dinner recipes',
      location: 'Kitchen table',
      owner_type: 'together',
      event_date: d(0), // Monday
      start_time: '19:30',
      end_time: '20:30',
      is_all_day: false,
      recurrence_type: 'weekly',
      recurrence_days: [1],
      excluded_dates: []
    },
    {
      id: 'ev-demo-2',
      title: 'Pilates Class',
      notes: 'At the studio near work',
      location: 'Studio Core',
      owner_type: 'her',
      event_date: d(1), // Tuesday
      start_time: '18:15',
      end_time: '19:15',
      is_all_day: false,
      recurrence_type: 'weekly',
      recurrence_days: [2],
      excluded_dates: []
    },
    {
      id: 'ev-demo-3',
      title: 'Climbing Gym Session',
      notes: 'Bouldering with friends',
      location: 'Sharma Climbing',
      owner_type: 'me',
      event_date: d(2), // Wednesday
      start_time: '19:00',
      end_time: '21:00',
      is_all_day: false,
      recurrence_type: 'weekly',
      recurrence_days: [3],
      excluded_dates: []
    },
    {
      id: 'ev-demo-4',
      title: 'Cook Homemade Pasta',
      notes: 'Making fresh pasta dough with truffle oil',
      location: 'My apartment',
      owner_type: 'together',
      event_date: d(3), // Thursday
      start_time: '20:00',
      end_time: '21:30',
      is_all_day: false,
      recurrence_type: 'none',
      recurrence_days: [],
      excluded_dates: []
    },
    {
      id: 'ev-demo-5',
      title: 'Friday Date Night & Vinyl',
      notes: 'New jazz record listening session + wine',
      location: 'Living room',
      owner_type: 'together',
      event_date: d(4), // Friday
      start_time: '20:30',
      end_time: '23:30',
      is_all_day: false,
      recurrence_type: 'weekly',
      recurrence_days: [5],
      excluded_dates: []
    },
    {
      id: 'ev-demo-6',
      title: 'Farmers Market & Coffee',
      notes: 'Grab fresh sourdough and seasonal fruits',
      location: 'Neighborhood market',
      owner_type: 'together',
      event_date: d(5), // Saturday
      start_time: '10:30',
      end_time: '12:00',
      is_all_day: false,
      recurrence_type: 'none',
      recurrence_days: [],
      excluded_dates: []
    },
    {
      id: 'ev-demo-7',
      title: 'Our Anniversary 🥂',
      notes: 'Celebrating our special day together! Candlelight dinner reservation.',
      location: 'Gourmet Bistro',
      owner_type: 'together',
      event_date: d(6), // Sunday
      start_time: null,
      end_time: null,
      is_all_day: true,
      recurrence_type: 'annually',
      recurrence_days: [],
      excluded_dates: []
    }
  ];
}
