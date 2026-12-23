# Better quests

Approved by Tiaan on 2026-12-23 ("Build all three", with the coins below).

**Why.** The Quests page showed the same two quests forever. The aim is a reason to come back each
day, each week and each month, always by doing real habits.

| Quest | Rule | Coins |
|---|---|---|
| Daily, three | Picked from your own habits: one you missed or are keeping up, a routine or hard habit, and a focus block or a number of habits. They take turns by date. | 5 each, 10 for all |
| Rival of the week | 1 XP of habits = 10 m. The rival runs 70% of what is planned that week, 5% more after a win (90% at most), 5% less after a loss. | 40 |
| 30-day transformation | One chosen habit, 30 times. A missed day never resets it. | 150 and a medal |

They replace "3 habits, +5" and "5 full days, +40". Habit XP and coins, the daily bonus, streaks and rest days did not change.

**Approach.** Paying compares what is reached with what was paid and settles the difference, so it can
run at any time, never pays twice, and takes back what an uncheck undoes. The app picks the day's
quests; the database checks the list, sets the rewards and pays. Picking in the database as well was
rejected: the same choice in two languages is easy to get out of step.

**Where.** `services/quests.js` (rules, signed out), `supabase/2026-12-23_better_quests.sql` (the same rules,
signed in), `ui/screens/quests.js`, `ui/sheets/habitQuest.js`. `data.rules` 3 = these quests; an account
whose database is not updated stays on 2 and shows the earlier quests.
