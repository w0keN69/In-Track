// Focus sheet (full height): ring timer, quick lengths, presets, recent sessions.
// Stub from Task 2 (app shell); Task 6 fills it in.
//
// Module contract (full version at the top of ui/app.js):
//   one function per sheet, named like the sheet: (ctx) -> HTML for the sheet's
//   content only (app.js adds backdrop, panel, grab handle and close button).
//   actions -> {name(el, event, api)} handlers merged into the app registry.

export function focus(_ctx) {
  return '<h2 class="sheet-title">Focus</h2>';
}

export const actions = {};
