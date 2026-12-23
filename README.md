# In Track: Daily habit tracker

**Build unstoppable habits, level up your runner and transform your life.**

**[Open In Track](https://w0ken69.github.io/productivity-rpg/)** in your phone's browser. To use it like an app, choose "Add to Home Screen" or "Install app" in the browser menu.

![Four screens of In Track: Today, Quests, Shop and Progress](docs/images/screens.webp)

## Don't settle for a little better. Become the best version of you.

In Track turns your habits into a game where the character you level up is you. Tick off a habit, earn XP and coins, and watch your runner get faster and stronger as you do.

Start where you are. Build momentum. Then see how far you can go.

### Your habits power your runner

- Earn XP and coins for every habit you finish
- Build streaks that make your runner stronger
- Climb the ranks from Rookie to Iron Man
- Unlock new gear with the coins you earn
- Race against your own best run

### Always a reason to come back

- Daily and weekly quests that pay coins
- Medals for the milestones you reach
- A celebration when you finish your whole day
- A daily reminder when a habit is still open (needs a free account)

### Missed a day? Keep going.

Life happens. Rest days protect your streak, and a comeback bonus welcomes you back. One bad day never has to become a bad month.

### Everything in one place

- Choose which days each habit counts
- Focus timer for deep work
- Notes for your thoughts and plans
- Progress you can see at a glance
- 12 colour themes

### Why I made it

I built In Track to keep myself on track and become the best version of myself. Small steps are only how you start. As your habits get stronger, your steps get bigger, and that's when everything changes.

Your only rival is who you were yesterday.

**Get your habits together. Get In Track.**

## Your data

- Without an account, everything stays on your device, and the app works offline.
- With an account, your habits, progress and runner are kept in the cloud and follow you to other devices.
- You can save a backup file at any time under Profile > Cloud & backup.

---

## For developers

In Track is a web app (PWA) in plain JavaScript and CSS, with no framework and no build step. The cloud part runs on [Supabase](https://supabase.com).

### Run it on your computer

```
python -m http.server 5173
```

Run that in the repository folder, then open http://localhost:5173. Run the tests with `npm test` (works with Node.js 22).

### Where things are

| Folder or file | What it holds |
| --- | --- |
| `core/` | The state store |
| `data/` | Default data, and the repair of older saves |
| `services/` | Game rules, quests, runner, gear, saving, sign-in and cloud sync |
| `ui/` | The interface: `app.js` starts it, `screens/` has one file per tab, `sheets/` the pop-ups, `runner/` the pixel-art runner and races |
| `utils/` | Date and fingerprint helpers |
| `public/` | Icons, fonts, intro and runner pictures |
| `supabase/` | Database files and the reminder sender, with [setup steps](supabase/README.md) |
| `tests/` | Tests of the rules |
| `sw.js` | Makes the app work offline |

### Changing the app

- When an app file changes, raise `CACHE` in `sw.js` and the `?v=` on the script in `index.html`. When a file is added, renamed or removed, update the `ASSETS` list in `sw.js` too.
- The game rules exist twice and must match: in `services/` for playing without an account, and in the `supabase/` SQL files for playing signed in.
- `config.js` holds only the public Supabase key. Never put a `service_role` key in it.
- GitHub Pages publishes the `main` branch from the repository root.
