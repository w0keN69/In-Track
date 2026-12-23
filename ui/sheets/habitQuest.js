// Sheet: choose the habit for the 30-times quest (services/quests.js).
//
// Module contract (full version at the top of ui/app.js):
//   habitQuest(ctx)      -> sheet content
//   habitQuestActions    startHabitQuest: start it for the tapped habit (merged in through ui/screens/quests.js)

import {sendHabitQuest} from '../../services/cloudGame.js';
import {applyPlayer} from '../../services/cloudLink.js';
import {loadPlayerState} from '../../services/cloudSync.js';
import {HABIT_COINS, HABIT_TIMES, habitTimes, questTask, startHabitQuest} from '../../services/quests.js';
import {localDateKey} from '../../utils/date.js';
import {cloudErrorMessage, esc} from '../helpers.js';
import {icon} from '../icons.js';

export function habitQuest(ctx) {
  const {data} = ctx.s, now = data.quests.habit && questTask(data, data.quests.habit.task);
  const groups = Object.entries(data.routines).filter(([, tasks]) => tasks.length).map(([routine, tasks]) => `
    <h3 class="sheet-group">${esc(routine)}</h3>
    <div class="card flush">
      ${tasks.map(t => `
        <button type="button" class="row" data-action="startHabitQuest" data-id="${esc(t.id)}"${t === now ? ' disabled' : ''}>
          <span class="row-main"><span class="row-title">${esc(t.name)}</span></span>
          <span class="row-end">${t === now ? 'Chosen' : icon('chevron', 18)}</span>
        </button>`).join('')}
    </div>`).join('');
  return `
    <div>
      <h2 class="sheet-title">Choose your habit</h2>
      <p class="sheet-sub">Do it ${HABIT_TIMES} times to earn ${HABIT_COINS} coins and a medal. Pick the one that would change the most for you.</p>
    </div>
    ${groups}`;
}

export const habitQuestActions = {
  async startHabitQuest(el, _event, api) {
    const id = el.dataset.id, {data, completed} = api.store.get();
    const {habit} = data.quests, done = habit ? habitTimes(data, completed, habit) : 0;
    if (done > 0 && !confirm(`Switch habits? The ${done} of ${HABIT_TIMES} on the current one will be lost. Your check-offs stay.`)) return;

    if (api.cloud.expected()) {
      // The account keeps this quest, so it has to hear about it now.
      if (!api.cloud.ready()) return api.toast('Your account can\'t be reached. Try again when you are online.');
      try {
        await api.cloud.run(async session => {
          await api.cloud.pushContent(session); // a habit added a moment ago
          const today = localDateKey(), task = questTask(api.store.get().data, id);
          if (!task?.cloudId) throw new Error('This habit is still syncing. Try again in a moment.');
          await sendHabitQuest(task.cloudId, today);
          const player = await loadPlayerState(session, today), live = api.store.get();
          Object.assign(live.data, applyPlayer(live, player, today).data);
        });
      } catch (error) {
        console.error('Quest not started', error);
        return api.toast(cloudErrorMessage(error, 'Could not start the quest', navigator.onLine));
      }
    } else if (!startHabitQuest(data, id)) return;
    api.save();
    api.closeSheet();
    api.toast('Quest started. Every time counts.');
  }
};
