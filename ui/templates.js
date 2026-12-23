// Habit templates shown as pastel tiles in the "Add a habit" sheet.
//
// Each template is a ready-made habit: tapping its tile adds a task with this
// name, difficulty and priority to the routine chosen in the sheet.
//   name        task name added to the routine
//   emoji       tile art (decorative)
//   color       pastel tile background (CSS colour, used as --tile)
//   tabs        which TEMPLATE_TABS list the tile appears under
//   difficulty  'easy' | 'medium' | 'hard' (keys of XP/COINS in services/game.js)
//   priority    'high' | 'medium' | 'low'

/** Category tabs above the tiles, in display order. */
export const TEMPLATE_TABS = ['Suggested', 'Morning', 'Health', 'Mind'];

export const TEMPLATES = [
  {name: 'Meditate', emoji: '🧘', color: '#BFD6FF', tabs: ['Suggested', 'Morning', 'Health', 'Mind'], difficulty: 'easy', priority: 'medium'},
  {name: 'Drink Water', emoji: '💧', color: '#A9E3DC', tabs: ['Suggested', 'Morning', 'Health'], difficulty: 'easy', priority: 'medium'},
  {name: 'Read Books', emoji: '📚', color: '#FFB7A6', tabs: ['Suggested', 'Mind'], difficulty: 'medium', priority: 'medium'},
  {name: 'Morning Stretch', emoji: '🤸', color: '#C9EFC0', tabs: ['Suggested', 'Morning', 'Health'], difficulty: 'easy', priority: 'low'},
  {name: '10 Push-ups', emoji: '💪', color: '#FFCF9E', tabs: ['Suggested', 'Health'], difficulty: 'medium', priority: 'medium'},
  {name: 'Journal', emoji: '✍️', color: '#F9C9E2', tabs: ['Mind'], difficulty: 'easy', priority: 'low'},
  {name: 'Walk 20 min', emoji: '🚶', color: '#FFE3A3', tabs: ['Suggested', 'Health'], difficulty: 'medium', priority: 'medium'},
  {name: 'Plan Tomorrow', emoji: '🗓️', color: '#D9CCFF', tabs: ['Mind'], difficulty: 'easy', priority: 'high'},
  {name: 'Make Bed', emoji: '🛏️', color: '#CFE8FF', tabs: ['Morning'], difficulty: 'easy', priority: 'low'},
  {name: 'No Phone First Hour', emoji: '📵', color: '#FFD1C2', tabs: ['Morning', 'Mind'], difficulty: 'hard', priority: 'high'}
];
