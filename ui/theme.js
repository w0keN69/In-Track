// Colour themes. Every theme uses the same red-to-amber palette; they differ
// in how dark the surfaces are and how much glow the gradients add.
//
// The choice is a setting for this device only, kept in localStorage (it is
// not part of the game data and is not synced to the cloud). index.html reads
// the same key before the stylesheet loads, so the page never flashes the
// wrong colours. The CSS for each theme lives at the end of ui/styles.css
// under html[data-theme="…"].

export const THEME_KEY = 'inTrack.theme';
export const DEFAULT_THEME = 'ember';

/** id, label, short description and the browser bar colour (meta theme-color). */
export const THEMES = [
  {id: 'ember', name: 'Ember', note: 'Warm dark cards with a crimson-to-amber glow', bar: '#0D0505'},
  {id: 'crimson', name: 'Crimson', note: 'Deep blood-red cards, warmer and moodier', bar: '#1A0504'},
  {id: 'glow', name: 'Glow glass', note: 'Blurred orange light behind frosted cards', bar: '#0D0505'},
  {id: 'blaze', name: 'Blaze', note: 'Bold orange blocks with black type', bar: '#0D0505'},
  {id: 'noir', name: 'Noir', note: 'Flat near-black, colour only where it matters', bar: '#0A0808'}
];

/** Pure: any unknown or missing value falls back to the default theme id. */
export function normalizeTheme(id) {
  return THEMES.some(t => t.id === id) ? id : DEFAULT_THEME;
}

/** The theme saved on this device (default if none or storage is blocked). */
export function getTheme() {
  try {
    return normalizeTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

/** Switch the page to a theme and remember it on this device. Returns the id used. */
export function applyTheme(id) {
  const theme = THEMES.find(t => t.id === normalizeTheme(id));
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  try {
    localStorage.setItem(THEME_KEY, theme.id);
  } catch {
    // Private mode or storage full: the theme still applies until reload.
  }
  return theme.id;
}
