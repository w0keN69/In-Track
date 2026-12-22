// Colour themes, in three families: the original red-to-amber "Ember" looks,
// white themes with one accent colour, and dark themes in other colours.
//
// The choice is a setting for this device only, kept in localStorage (it is
// not part of the game data and is not synced to the cloud). index.html reads
// the same key before the stylesheet loads, so the page never flashes the
// wrong colours. The CSS for each theme lives at the end of ui/styles.css
// under html[data-theme="…"].

export const THEME_KEY = 'inTrack.theme';
export const DEFAULT_THEME = 'ember';

/** Headings in the theme picker, in order. */
export const THEME_FAMILIES = [
  {id: 'ember', name: 'Ember'},
  {id: 'white', name: 'White'},
  {id: 'dark', name: 'Dark colours'}
];

/**
 * id, family, label, short description and the browser bar colour (meta theme-color).
 * Ids that start with "white-" or "dark-" share base styles in ui/styles.css.
 */
export const THEMES = [
  {id: 'ember', family: 'ember', name: 'Ember', note: 'Warm dark cards with a crimson-to-amber glow', bar: '#0D0505'},
  {id: 'crimson', family: 'ember', name: 'Crimson', note: 'Deep blood-red cards, warmer and moodier', bar: '#1A0504'},
  {id: 'glow', family: 'ember', name: 'Glow glass', note: 'Blurred orange light behind frosted cards', bar: '#0D0505'},
  {id: 'blaze', family: 'ember', name: 'Blaze', note: 'Bold orange blocks with black type', bar: '#0D0505'},
  {id: 'noir', family: 'ember', name: 'Noir', note: 'Flat near-black, colour only where it matters', bar: '#0A0808'},
  {id: 'white-blue', family: 'white', name: 'White & blue', note: 'Clean white cards with bright blue', bar: '#F3F6FC'},
  {id: 'white-red', family: 'white', name: 'White & red', note: 'White cards with a bold racing red', bar: '#FBF5F5'},
  {id: 'white-green', family: 'white', name: 'White & green', note: 'White cards with a fresh track green', bar: '#F2F8F5'},
  {id: 'white-purple', family: 'white', name: 'White & purple', note: 'White cards with vivid purple', bar: '#F7F5FC'},
  {id: 'dark-blue', family: 'dark', name: 'Midnight blue', note: 'Deep navy with electric blue', bar: '#060B18'},
  {id: 'dark-green', family: 'dark', name: 'Dark green', note: 'Near-black green with a mint glow', bar: '#04110B'},
  {id: 'dark-purple', family: 'dark', name: 'Purple night', note: 'Dark violet with a pink glow', bar: '#0B0616'}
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

/**
 * Colour the phone's status bar / browser bar. While the dark launch screen or
 * intro still covers the app the bar stays dark too, and changes when
 * ui/intro.js announces that the app is showing.
 */
function setBrowserBar(colour) {
  const covered = document.querySelector('#launch, .intro:not(.intro-out)');
  if (covered) {
    // Reads the theme again, in case it was changed in the meantime.
    window.addEventListener('intrack:revealed', () => applyTheme(getTheme()), {once: true});
    return;
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour);
}

/** Switch the page to a theme and remember it on this device. Returns the id used. */
export function applyTheme(id) {
  const theme = THEMES.find(t => t.id === normalizeTheme(id));
  document.documentElement.dataset.theme = theme.id;
  setBrowserBar(theme.bar);
  try {
    localStorage.setItem(THEME_KEY, theme.id);
  } catch {
    // Private mode or storage full: the theme still applies until reload.
  }
  return theme.id;
}
