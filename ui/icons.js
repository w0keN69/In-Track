// Inline SVG icon set for In Track. Drawn for this app on a 24×24 grid as
// rounded 2px strokes in `currentColor`, so an icon takes the colour of its
// parent (e.g. the active tab turns its icon blue).
//
//   icon('today')        -> '<svg …>…</svg>' at 22px
//   icon('plus', 28)     -> same icon at 28px
//
// Icons are decorative (aria-hidden): give the surrounding button an
// aria-label or visible text. Add new icons to PATHS below.

const PATHS = {
  // Calendar page with a check mark (Today tab).
  today: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15.2 2 2 4-4"/>',

  // House (Today tab, the centre home button).
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h3.5v-6h3v6H17a1.5 1.5 0 0 0 1.5-1.5V9.5"/>',

  // Three rising bars (Progress tab).
  progress: '<path d="M5.5 20v-6M12 20V5M18.5 20v-9.5"/>',

  // Waving flag on a pole (Quests tab).
  quests: '<path d="M5.5 21V4"/><path d="M5.5 4.5c4.5-2.6 8 2.6 13 0v9c-5 2.6-8.5-2.6-13 0"/>',

  // Shopping bag (Shop tab).
  shop: '<path d="M5.2 8h13.6l-1.1 11.2a2 2 0 0 1-2 1.8H8.3a2 2 0 0 1-2-1.8L5.2 8z"/><path d="M9 10.5V7a3 3 0 0 1 6 0v3.5"/>',

  // Magnifier (zoom in the Shop) and an empty choice.
  zoomIn: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M7.8 10.5h5.4M10.5 7.8v5.4"/>',
  zoomOut: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M7.8 10.5h5.4"/>',
  none: '<circle cx="12" cy="12" r="8.5"/><path d="m6 18 12-12"/>',

  plus: '<path d="M12 5v14M5 12h14"/>',

  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',

  // Points right; rotate with CSS for down/left/up.
  chevron: '<path d="m9.5 6 6 6-6 6"/>',

  // Streak flame.
  flame: '<path d="M12 21c-3.9 0-7-2.8-7-6.6 0-2.9 1.7-5 3.6-6.8.4 1.9 1.4 3.1 2.6 3.6C11 7.6 12.4 4.8 15.4 3c-.3 2.8.8 4.6 2 6.2 1 1.4 1.6 3 1.6 4.9C19 18 15.9 21 12 21z"/>',

  // Coin with a four-point sparkle.
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8.2l1.1 2.7 2.7 1.1-2.7 1.1-1.1 2.7-1.1-2.7L8.2 12l2.7-1.1z"/>',

  // Stopwatch (focus timer).
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10M9.5 2.5h5M18.6 6.9l1.4-1.4"/>',

  // Page with a folded corner and two lines.
  note: '<path d="M6 3.5h8.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M14 3.5V8h5M8.5 12.5h7M8.5 16h5"/>',

  // Finish flag on a pole (personal best).
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4h12l-2.5 4 2.5 4h-12"/>',

  // Shield (rest days keeping the streak).
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.700 7-9V6z"/>',

  // Bell (daily reminder).
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',

  // Arrow out of a tray (share).
  share: '<path d="M12 14.5v-11M8 7l4-4 4 4"/><path d="M5 12v6.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V12"/>',

  // Lightning bolt (race).
  bolt: '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z"/>',

  // Padlock (locked look).
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',

  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',

  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.2a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8L18 7M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',

  // Pencil.
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="m13.5 6.5 4 4"/>',

  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.4A3.3 3.3 0 0 0 7 18.5z"/>',

  // Eight-tooth cog (settings).
  gear: '<path d="M10.26 5.01 10.59 2.61h2.82l.33 2.4 1.97.82 1.93-1.47 2 2-1.47 1.93.82 1.97 2.4.33v2.82l-2.4.33-.82 1.97 1.47 1.93-2 2-1.93-1.47-1.97.82-.33 2.4h-2.82l-.33-2.4-1.97-.82-1.93 1.47-2-2 1.47-1.93-.82-1.97-2.4-.33v-2.82l2.4-.33.82-1.97-1.47-1.93 2-2 1.93 1.47z"/><circle cx="12" cy="12" r="3"/>',

  // Head and shoulders (Profile tab before a name is set).
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="9" cy="15" r="1.2" fill="currentColor"/>',
  // Settings rows on Profile
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7h2a4 4 0 0 0 4-4c0-4-3.8-7.2-8.5-7.2z"/><circle cx="7.6" cy="11.5" r="1.1" fill="currentColor"/><circle cx="10.4" cy="7.6" r="1.1" fill="currentColor"/><circle cx="15" cy="7.8" r="1.1" fill="currentColor"/>',
  sync: '<path d="M19.5 9.5A7.5 7.5 0 0 0 6 7.2L4.5 9"/><path d="M4.5 4.5V9H9"/><path d="M4.5 14.5A7.5 7.5 0 0 0 18 16.8l1.5-1.8"/><path d="M19.5 19.5V15H15"/>',
  backup: '<path d="M4.5 14.5v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3.5"/><path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5"/>',
  // Floppy disk (save).
  save: '<path d="M5.5 3.5h10l5 5v10a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"/><path d="M7.5 20.5v-7h9v7M8 3.5V8h6.5V3.5"/>',
  back: '<path d="m14.5 6-6 6 6 6"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>'
};

/** Return an inline SVG string for a named icon, or '' (with a console warning) for an unknown name. */
export function icon(name, size = 22) {
  const body = PATHS[name];
  if (!body) {
    console.warn('Unknown icon:', name);
    return '';
  }
  return '<svg class="icon icon-' + name + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24"'
    + ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
    + ' aria-hidden="true" focusable="false">' + body + '</svg>';
}
