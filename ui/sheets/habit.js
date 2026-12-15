// Habit sheets: add a habit (templates + custom form), edit a habit, manage routines.
// Stubs from Task 2 (app shell); Task 3 fills them in.
//
// Module contract (full version at the top of ui/app.js):
//   one function per sheet, named like the sheet: (ctx) -> HTML for the sheet's
//   content only (app.js adds backdrop, panel, grab handle and close button).
//   ctx.ui.sheetData holds the data passed to openSheet(name, data).
//   actions -> {name(el, event, api)} handlers merged into the app registry.

export function addHabit(_ctx) {
  return '<h2 class="sheet-title">Add a habit</h2>';
}

export function editHabit(_ctx) {
  return '<h2 class="sheet-title">Edit habit</h2>';
}

export function routine(_ctx) {
  return '<h2 class="sheet-title">Routines</h2>';
}

export const actions = {};
