# In Track Light UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace In Track's dark, minified single-file UI with a light, tab-based, readable UI in the reference style, keeping all features and saved data.

**Architecture:** Static ES modules, no build. `ui/app.js` owns the store, UI state, full re-render into `#app`, and one delegated click/change/input handler that dispatches on `data-action`. Pure view-model functions in `ui/viewModel.js` (unit-tested with `node --test`) feed one render module per screen/sheet. `services/*`, `core/*`, `data/*`, `utils/*` are reused unchanged.

**Tech Stack:** Vanilla JS ES modules, CSS custom properties, inline SVG icons, Node 20+ built-in test runner, Supabase JS (existing, via CDN).

**Spec:** `docs/superpowers/specs/2026-12-15-light-ui-redesign-design.md`

## Global Constraints

- Habits stay daily check-offs; no data-model, schema or RPC changes.
- Local storage key `productivityRPG_v2` and IndexedDB `ProductivityRPGDB` untouched; existing saves load unchanged.
- No build step; site still served from repo root on GitHub Pages.
- Accent `#2F6BF0`; page bg `#F4F5F8`; cards `#FFFFFF`; text `#16181D`; muted `#7A8090`; system font stack.
- Content column max-width `480px`, centred; bottom tab bar fixed; usable at 320px width.
- Tabs, in order: Today · Progress · Quests · Shop · Profile.
- All user/cloud strings rendered through `esc()`.
- No branding, artwork or name from the reference app.

## Review Focus

1. Old saves with HTML-ish or quoted names (`<b>Gym</b>`, `Mom's "list"`) render as text, never markup. → Task 1 `esc` test.
2. Routine names with spaces/slashes/quotes (`Work / Study`) work as chip filters. → Task 1 filter test (filter by name string, not DOM-parsed).
3. Tasks with a missing/unknown `difficulty` (older or cloud rows) show `+5 XP`, not `NaN`. → Task 1 test.
4. Timers (focus tick, reward countdown) never re-render the page while the user types in a form; they update text nodes only. → Task 5/6 manual check step.
5. 320px-wide phone: chips scroll horizontally, nothing overflows the viewport. → Task 8 browser check.

---

### Task 1: Test harness and view-model

**Files:**
- Create: `package.json`, `ui/viewModel.js`, `ui/helpers.js`, `tests/viewModel.test.js`

**Interfaces:**
- Consumes: `services/game.js` (`levelFromXp`, `xpForLevel`, `xpToNextLevel`, `XP`, `COINS`, `ACHIEVEMENTS`, `achievementUnlocked`, `dailyQuestProgress`, `weeklyQuestProgress`, `weekKey`), `utils/date.js` (`localDateKey`).
- Produces:
  - `helpers.js`: `esc(s): string`, `formatDateTime(iso): string`, `formatRemaining(ms): string` (`mm:ss` or `hh:mm:ss`), `isoWeek(date): number`.
  - `viewModel.js`:
    - `playerModel(data) -> {level, xp, xpInLevel, xpNeeded, pct, streak, coins}` (`xpNeeded` = level requirement, `pct` integer 0–100).
    - `todayModel(data, completed, filter='All', dateKey=localDateKey()) -> {total, done, allDone, bonusClaimed, chips:[{name,count,active}], groups:[{name, done, total, tasks:[{id, cloudId, name, priority, difficulty, done, xp, coins}]}]}`. Unknown filter → `'All'`. Unknown difficulty → `'easy'` values. `bonusClaimed = data.lastDailyBonusDate===dateKey`.
    - `questModel(data, completed) -> {week, daily:{done, target:3, pct}, weekly:{xp, target:100, pct}}`.
    - `weekBars(history, today=new Date()) -> [{key, label, xp, isToday}]` × 7, Monday first, labels `M T W T F S S`.
    - `achievementModel(data) -> [{id, name, description, xp, coins, unlocked, claimed}]`.

- [ ] **Step 1:** `package.json` = `{"name":"in-track","private":true,"type":"module","scripts":{"test":"node --test tests/"}}`.
- [ ] **Step 2: Write failing tests** in `tests/viewModel.test.js`:
  - `esc('<b>"x"</b>')` → `'&lt;b&gt;&quot;x&quot;&lt;/b&gt;'`.
  - `playerModel({xp:150,streak:4,coins:9})` → `level 2, xpInLevel 50, xpNeeded 150, pct 33`.
  - `todayModel` on routines `{Morning:[a,b], 'Work / Study':[c]}`, `completed={'2026-12-15_a':true}`, dateKey `'2026-12-15'`: `total 3, done 1, chips[0]={name:'All',count:3,active:true}`, chip `'Work / Study'` count 1; with filter `'Work / Study'` → one group named `'Work / Study'`; filter `'Nope'` → 2 groups, `chips[0].active===true`.
  - Task with `difficulty:'weird'` → `xp 5, coins 2`.
  - `weekBars([{date:'2026-12-15',xpEarned:30},{date:'2026-12-01',xpEarned:99}], new Date('2026-12-15T12:00'))` → length 7, `[0].key==='2026-12-14'`, `[1].xp===30`, `[1].isToday===true`, sum of xp `30`.
  - `questModel` with 5 done today → `daily.pct===100`.
  - `achievementModel({...defaults, xp:120, achievementRewards:['first-quest']})`: `first-quest` claimed, `100-xp` unlocked and not claimed, `500-xp` locked.
  - `isoWeek(new Date('2026-12-15T12:00'))===51`.
- [ ] **Step 3:** Run `npm test` → FAIL (modules missing).
- [ ] **Step 4:** Implement `helpers.js` and `viewModel.js` to the interfaces above.
- [ ] **Step 5:** Run `npm test` → all PASS.
- [ ] **Step 6:** Commit `package.json ui/viewModel.js ui/helpers.js tests/`.

### Task 2: Visual system and app shell

**Files:**
- Create: `ui/app.js`, `ui/icons.js`, `.claude/launch.json`
- Rewrite: `ui/styles.css`
- Modify: `index.html` (light startup card, `theme-color #F4F5F8`, entry `ui/app.js?v=25`, error copy without third-party product names)

**Interfaces:**
- Produces (from `ui/app.js`): module-level `ui = {tab, sheet, sheetData, filter, collapsed:Set}`; `render()`; `save()`; `toast(msg)`; `openSheet(name, data?)`; `closeSheet()`; delegated handler: elements with `data-action="name"` call `actions[name](el, event)`; screens register via `screens = {Today, Progress, Quests, Shop, Profile}` each `(ctx) => html`, sheets via `sheets = {addHabit, editHabit, focus, notes, routine}` each `(ctx) => html`. `ctx = {s: store.get(), ui, auth: authSession}`.
- `icons.js`: `icon(name, size=22) -> svg string` for `today, progress, quests, shop, plus, check, chevron, flame, coin, timer, note, close, trash, edit, cloud, gear`.

- [ ] **Step 1:** Write `styles.css`: tokens from Global Constraints; components `.screen`, `.header`, `.card`, `.chip(.active)`, `.row`, `.check(.done)`, `.btn(.primary|.ghost|.danger)`, `.pill-btn`, `.tabbar` (5 equal items, active = accent, safe-area padding), `.fab` (56px accent circle, bottom-right above tab bar), `.sheet` + `.sheet-backdrop` (bottom sheet, 20px top radius, grab handle, max-height 88vh, scroll), `.toast`, `.badge`, `.live`, progress bar `.bar>i`.
- [ ] **Step 2:** `app.js`: init sequence copied from old `init()` (load local → render → persist → auth → cloud load → render); tab bar + FAB; screens stubbed to a header only.
- [ ] **Step 3:** `.claude/launch.json` config `static` → `python -m http.server 5173`.
- [ ] **Step 4:** Verify in browser at 375×812: tab bar shows 5 tabs, switching tabs changes header, no console errors.
- [ ] **Step 5:** Commit.

### Task 3: Today screen and habit sheets

**Files:**
- Create: `ui/screens/today.js`, `ui/sheets/habit.js`, `ui/templates.js`
- Modify: `ui/app.js` (actions)

**Interfaces:**
- Consumes: `todayModel`, `playerModel`, `gameToggle` (`toggleTask`), `completeCloudTask`, `loadCloudState`.
- Produces: actions `toggleTask, setFilter, toggleGroup, openAdd, addTemplate, addCustom, openEdit, saveEdit, deleteTask, addRoutine, deleteRoutine`.
- `templates.js`: `TEMPLATE_TABS = ['Suggested','Morning','Health','Mind']`; `TEMPLATES` entries `{name, emoji, color, tabs[], difficulty, priority}`: Meditate 🧘 `#BFD6FF`, Drink Water 💧 `#A9E3DC`, Read Books 📚 `#FFB7A6`, Morning Stretch 🤸 `#C9EFC0`, Journal ✍️ `#F9C9E2`, Walk 20 min 🚶 `#FFE3A3`, Plan Tomorrow 🗓️ `#D9CCFF`, Make Bed 🛏️ `#CFE8FF`, No Phone First Hour 📵 `#FFD1C2`.

- [ ] **Step 1:** Today: header "Today" + long date, icon buttons Focus/Notes; player strip (level badge, XP bar, streak 🔥, coins); chips row (`All N`, routines, `+ New Routine`); grouped rows with collapsible headers; daily-bonus gradient card (`Finish all N → +25 coins`, or `Daily bonus claimed` when `bonusClaimed`); empty state.
- [ ] **Step 2:** Toggle: signed-in → existing cloud flow from old `bind()`; else `toggleTask` + toast messages identical to old app. Checking animates the circle.
- [ ] **Step 3:** Add sheet: template tabs + 2-col pastel tiles; tap tile → adds to chosen routine (select at top, default `data.selectedRoutine`); "Create Custom Habit" opens form (name, routine, priority, difficulty with XP labels). Tap a row → edit sheet (rename, priority, difficulty, routine move, delete with confirm). Routine sheet: add name (dupes rejected), delete (keep ≥1, confirm).
- [ ] **Step 4:** Verify in browser: add template, add custom, check/uncheck (XP and coins move by `XP/COINS[difficulty]`), complete all → bonus toast and card flips, filter `Work / Study`, collapse group, edit, delete; reload keeps state.
- [ ] **Step 5:** Commit.

### Task 4: Quests and Progress screens

**Files:** Create `ui/screens/quests.js`, `ui/screens/progress.js`

**Interfaces:** Consumes `questModel`, `achievementModel`, `weekBars`, `isoWeek`.

- [ ] **Step 1:** Quests: header "Quests", `W{week}, {year}` caption; horizontal scroller of two gradient cards (Daily: "Complete 3 habits", Weekly: "Earn 100 XP") with `LIVE` badge and progress; "Achievements" 2-col grid (emoji medal, name, reward, `Claimed`/`Ready`/locked grey).
- [ ] **Step 2:** Progress: stat tiles (days completed, habits done, XP earned, longest streak, focus sessions, focus minutes — same formulas as old `history()`); weekly bar chart (CSS bars from `weekBars`, today highlighted); recent 14 days list.
- [ ] **Step 3:** Verify in browser with seeded history (set via devtools); commit.

### Task 5: Shop screen

**Files:** Create `ui/screens/shop.js`; modify `ui/app.js` (actions `redeem, addReward, deleteReward`, reward ticker).

- [ ] **Step 1:** Balance hero card; active timers (`data-reward-timer`); reward cards with Redeem / `Need N more`; add-reward form; recent redemptions. Tab bar Shop item shows coin badge.
- [ ] **Step 2:** Port redeem logic (local + cloud) verbatim from old `bind()`. Ticker updates only `[data-reward-timer]` text and saves when one expires, then re-renders only if no input has focus.
- [ ] **Step 3:** Verify: redeem with timer, countdown ticks, typing in add-reward form while a timer runs is not wiped; commit.

### Task 6: Focus and Notes sheets

**Files:** Create `ui/sheets/focus.js`, `ui/sheets/notes.js`; move focus timer state + `completeFocusPhase` from old render.js into `ui/focus.js`.

**Interfaces:** `ui/focus.js` exports `focusState`, `startFocus(min)`, `startPreset(p)`, `toggleFocus()`, `resetFocus()`, `skipBreak()`, and accepts `onTick()` / `onPhaseDone()` callbacks from app.js.

- [ ] **Step 1:** Focus sheet: large ring timer (SVG stroke progress), phase label, Start/Pause, Reset, Skip break, quick chips 5/15/25/50, saved presets, create preset form, recent sessions. Ticks update ring + text only.
- [ ] **Step 2:** Notes sheet: add form, pinned-first pastel note cards, pin/edit/delete (cloud calls as before).
- [ ] **Step 3:** Verify: 1-min focus completes → +15 XP +5 coins toast; notes CRUD survives reload; commit.

### Task 7: Profile screen

**Files:** Create `ui/screens/profile.js`; modify `ui/app.js` (actions `saveProfile, signIn, signUp, signOut, migrate, exportBackup, importBackup, resetAll`).

- [ ] **Step 1:** Avatar circle (initial) + name + level; grouped settings list cards: Profile, Cloud account (status/sign-in form/sign-out), Cloud migration, Backup & data.
- [ ] **Step 2:** Port each handler once from old `bind()` (old file binds signIn/signUp/signOut twice; keep the guarded `authLoading` versions only).
- [ ] **Step 3:** Verify profile save, export download, import of that file, reset with confirm; commit.

### Task 8: PWA, cleanup, full check

**Files:** Modify `sw.js`, `manifest.webmanifest`, `public/icons/icon.svg`, `README.md`; delete `ui/render.js`.

- [ ] **Step 1:** `sw.js`: `CACHE='in-track-v25'`, ASSETS lists every new module (not render.js); manifest `background_color`/`theme_color` `#F4F5F8`; icon → blue `#2F6BF0` rounded square with white check.
- [ ] **Step 2:** `npm test` → PASS.
- [ ] **Step 3:** Browser at 320×640, 375×812 and desktop: every tab, every sheet, no horizontal overflow, no console errors; load an old-format save (default data + custom routine `Work / Study`) and confirm it renders.
- [ ] **Step 4:** Commit.
