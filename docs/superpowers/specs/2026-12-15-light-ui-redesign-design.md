# In Track — Light UI Redesign (short design)

Date: 2026-12-15 · Status: approved

## Intent
Rebuild In Track's interface so it looks and feels like a modern, polished habit app
(reference: light, white cards, single bright-blue accent, pill chips, round check
circles, bottom tab bar, floating + button, bottom sheet of pastel habit templates,
challenge-style quest cards). Keep the RPG layer (XP, coins, levels, streaks,
achievements, rewards) underneath. The goal is an app the owner enjoys opening daily.

## Goals
- New light visual system: light grey page, white rounded cards, blue `#2F6BF0` accent,
  system font, phone-width column centred on desktop.
- Replace the top "Menu" dropdown with a 5-tab bottom bar:
  Today · Progress · Quests · Shop · Profile (initial avatar).
- Make the UI code readable: split the minified `ui/render.js` into one module per
  screen plus shared helpers/components.
- Keep every existing feature reachable (routines, tasks, quests, achievements,
  rewards + timers, notes, focus timer + presets, profile, cloud auth, migration,
  backup/import/reset).

## Non-goals
- No change to the habit model: habits stay simple daily check-offs
  (no counts/minutes, no weekly/monthly habits, no browsing past days).
- No Supabase schema or RPC changes.
- No framework or build step.

## Anti-goals (failure even if it "works")
- Any user losing saved progress (local key `productivityRPG_v2`, IndexedDB copy,
  or cloud data).
- Breaking GitHub Pages deploy from repo root, or the PWA/offline cache.
- Copying the reference app's branding, artwork or name.

## Constraints
- Vanilla ES modules served as static files; GitHub Pages from `main` / root.
- `services/*`, `core/store.js`, `data/defaults.js`, `utils/date.js` keep their
  public behaviour; signed-in task completion still goes through `complete_task` RPC.
- Service worker asset list and cache version must cover the new files.

## Approaches
1. **Restyle + restructure, same data model (picked).** New screens and styles over
   existing services. Fast; cloud sync untouched.
2. Richer habits (counts, minutes, periods, date browsing). Closer to the reference
   but needs Supabase schema + migration work the owner must apply. Deferred.
3. Framework rewrite (React/Vite). Rejected: adds a build step and breaks the
   zero-build Pages deploy for no user-visible gain.

## Screens (as approved)
- **Today:** header with date; Focus-timer and Notes icon buttons top-right. Compact
  level strip (level, XP bar, streak, coins). Routine chips ("All N", one per routine,
  "+ New Routine") filter the list. Habit rows grouped under collapsible routine
  headers: circle check, name, "Easy · +5 XP", priority dot. Blue gradient card for
  the daily bonus ("Finish all N → +25 coins"). Floating + opens the add sheet.
- **Add sheet (bottom sheet):** category tabs, pastel template tiles with emoji art
  (Meditate, Drink Water, Read, Stretch, …), "Create Custom Habit" button.
- **Quests:** large gradient cards for daily and weekly quests with progress and a
  "LIVE" badge; achievements grid with locked items greyed.
- **Progress:** stat tiles, weekly bar chart from history, recent days list.
- **Shop:** coin balance, rewards with redeem, active reward timers, add reward,
  recent redemptions. Tab shows a coin badge.
- **Profile:** name, cloud sign-in/up/out, cloud migration, backup export/import,
  reset.
- Focus and Notes open as full-screen sheets from the Today header.

## Left to the builder
Exact spacing/type scale, template list and categories, chart drawing method
(inline SVG/CSS), sheet animations, edit/delete affordances on habit rows
(tap row → edit sheet), empty states, toast styling, icon set (inline SVG).
