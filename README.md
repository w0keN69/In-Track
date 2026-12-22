# In Track

A modular PWA for routines, quests, XP, coins, streaks, rewards, achievements, history, and JSON backup/restore.

## Architecture
- core/ state management
- data/ defaults and normalization
- services/ persistence, game rules, auth and cloud sync
- ui/ the interface (no build step, plain ES modules)
  - app.js: store, UI state, render loop and one delegated event handler
  - viewModel.js: pure view-model functions (unit-tested)
  - helpers.js, icons.js, templates.js, focus.js: shared helpers, SVG icons, habit template data, focus timer
  - screens/: one module per tab (Today, Progress, Quests, Shop, Profile)
  - sheets/: bottom sheets (habit, focus, notes)
  - styles.css: design system and colour themes (theme.js lists the themes)
- utils/ date helpers
- public/ PWA icons
- root manifest.webmanifest and sw.js for correct root PWA scope

## Development
- `npm test` runs the unit tests (`node --test tests/`).
- Serve the repo root locally with `python -m http.server 5173`, then open http://localhost:5173.
- When files change, bump `CACHE` in `sw.js` and the `?v=` on the script in `index.html`, and keep the `ASSETS` list in `sw.js` in sync with the files the app loads.

Countdown is intentionally postponed until the core architecture is stable. Notes and profile/sign-in are built.

## GitHub Pages
Enable Pages from repository Settings → Pages → Deploy from branch → main / root.

*To be Continued*
