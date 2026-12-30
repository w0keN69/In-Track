// Track runner mini game UI: the Today card, the race and training sheets,
// and the Locker segment of the Shop.
//
// Module contract (full version at the top of ui/app.js):
//   race(ctx), train(ctx) -> sheet content (registered in app.js `sheets`)
//   runnerCard(ctx)       -> Today screen card
//   locker(ctx)           -> Shop > Locker: your gear (ui/screens/shopGear.js) and rank kits
//   actions               -> merged into the app registry
//
// Actions defined here:
//   openRace     open the race sheet (back to the start screen)
//   startRace    work out and play a race
//   sprint       sprint button during a race           (data-on="press")
//   skipRace     jump to the results
//   openTrain    open the training sheet
//   trainInput   live update while a slider moves     (data-on="input")
//   saveTraining save the stat build (form)
//   equipLook    wear an unlocked look                data-look
//
// Nothing here changes XP or coins. Training points come from
// services/runner.js (rule approved by Tiaan on 2026-12-18).

import {runnerModel, playerModel} from '../viewModel.js';
import {esc, plural, shortNumber} from '../helpers.js';
import {icon} from '../icons.js';
import {
  STAT_KEYS, STAT_INFO, STAT_MIN, STAT_MAX, lookModel, rankModel, checkBuild, normalizeRunner, buildCost,
  formatDistance, formatRaceTime, trainingPoints, simulateRace, raceTip
} from '../../services/runner.js';
import {SPRINTS, RATINGS, meterZones} from '../../services/sprint.js';
import {raceState, resetRace, startRace, skipRace, tapSprint, celebrateFinish} from '../runner/race.js';
import {spriteStyle} from '../runner/sprites.js';
import {SCENE_W, SCENE_H} from '../runner/scene.js';
import {localDateKey} from '../../utils/date.js';
import {sharePicture} from '../share.js';
import {gearStage, gearSections, relayCard} from '../screens/shopGear.js';

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** The pixel-art stadium canvas. `name` keeps its scroll across re-renders. */
export function scene(name, model, label) {
  return `<canvas class="runner-canvas" data-runner-scene="${name}" data-look="${esc(model.look)}" data-stage="${model.stage}"
    width="${SCENE_W}" height="${SCENE_H}" role="img" aria-label="${esc(label)}"></canvas>`;
}

function statBars(model) {
  return model.stats.map(s => `
    <div class="runner-stat">
      <span class="runner-stat-name">${s.name}</span>
      <b class="runner-stat-value">${s.value}</b>
      <div class="bar thin" role="progressbar" aria-label="${s.name}" aria-valuemin="${STAT_MIN}" aria-valuemax="${STAT_MAX}"
        aria-valuenow="${s.value}"><i style="width:${s.pct}%"></i></div>
    </div>`).join('');
}

// ---------------------------------------------------------------------------
// Today card
// ---------------------------------------------------------------------------

/** Level and XP along the bottom edge of the picture, over the crowd and clear of the runner's feet. */
function levelBar(p) {
  return `
    <div class="runner-level">
      <b>Level ${p.level}</b>
      <div class="bar" role="progressbar" aria-label="XP towards level ${p.level + 1}"
        aria-valuemin="0" aria-valuemax="${p.xpNeeded}" aria-valuenow="${p.xpInLevel}"><i style="width:${p.pct}%"></i></div>
      <span>${p.xpInLevel} / ${p.xpNeeded} XP</span>
    </div>`;
}

/** Streak (with the rest days left this week) and coins. A streak that is gone is left out, never shown as a bare zero. */
function playerPills(p) {
  const streak = p.streak || !p.best
    ? `<span>${icon('flame', 14)}<b>${p.streak}</b><span class="visually-hidden"> day streak</span></span>` : '';
  const rest = p.streak && p.rest
    ? `<span>${icon('shield', 14)}<b aria-hidden="true">${p.rest.left}</b><span class="visually-hidden">${plural(p.rest.left, 'rest day')} left this week</span></span>` : '';
  return `
    <div class="runner-tag runner-counts">${streak}${rest}
      <span class="coins">${icon('coin', 14)}<b aria-hidden="true">${shortNumber(p.coins)}</b><span class="visually-hidden">${p.coins} coins</span></span>
    </div>`;
}

/** The runner with everything about the player on the picture. `player` = playerModel(), `goal` = nextGoal() or null. */
export function runnerCard(ctx, player, goal) {
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  // A race is saved the moment it starts. Until it is over, keep showing the old best here.
  const r = raceState();
  const record = r.status === 'running' ? r.prevBest : m.best;
  const pb = record ? formatDistance(record.distance) : 'No race yet';
  return `
    <section class="card runner-card" aria-label="Your runner">
      <div class="runner-view">
        ${scene('today', m, 'Your runner in the ' + m.lookName + ' kit, jogging on the track')}
        <span class="runner-tag">${esc(m.rankName)} · ${esc(m.stageName)}</span>
        <span class="runner-pb">${icon('flag', 14)} ${esc(pb)}</span>
        ${playerPills(player)}
        ${levelBar(player)}
      </div>
      ${goal ? `<p class="next-goal">${icon('flag', 14)}<span>${esc(goal.text)}</span></p>` : ''}
      <div class="runner-actions">
        <button type="button" class="btn primary" data-action="openRace">${icon('bolt', 20)} Race</button>
        <button type="button" class="btn" data-action="openTrain">
          Train${m.free ? `<span class="badge accent">${m.free}</span><span class="visually-hidden"> points to spend</span>` : ''}
        </button>
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Race sheet
// ---------------------------------------------------------------------------

export function race(ctx) {
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  const r = raceState();
  const running = r.status === 'running';
  const best = r.prevBest ? formatDistance(r.prevBest.distance) : '';
  const head = `
    <h2 class="sheet-title">Race</h2>
    <div class="runner-view big${r.status === 'done' ? ' is-done' : ''}">
      ${scene('race', m, 'Race view: your runner on the track' + (r.rival ? ', next to a see-through copy of your best race' : ''))}
      ${running && r.rival ? '<span class="runner-tag" data-race-gap>Level with your best</span>' : ''}
      ${!running && r.rival ? `<span class="runner-pb">${icon('flag', 14)} Best ${esc(best)}</span>` : ''}
      <span class="race-callout" data-race-callout role="status"></span>
    </div>`;

  if (running) {
    return head + hud() + sprintBox(r) + `
      <button type="button" class="btn block race-skip" data-action="skipRace">Skip to results</button>`;
  }

  if (r.status === 'done' && r.result) return head + raceResult(r, best, m);

  const formPct = Math.round(m.form * 10);
  // Start button above the stats, so it is on screen without scrolling on small phones.
  return head + `
    <p class="race-note muted">${r.rival ? `Your rival is your own best race: ${esc(best)}.` : 'Your first race sets the distance to beat.'}
      You get ${SPRINTS} sprints. Tap when the marker is in the gold.</p>
    <button type="button" class="btn primary block" data-action="startRace">${icon('bolt', 20)} Start race</button>
    <div class="card race-ready">
      <div class="runner-stats">${statBars(m)}</div>
      <p class="race-form">${icon('flame', 16)} ${m.formTotal ? `Today's form: ${m.formDone} of ${m.formTotal} habits done` : m.form ? 'Nothing planned today: fresh legs' : 'Add habits to build your form'}
        <b>+${formPct}% stamina</b></p>
    </div>`;
}

function raceResult(r, best, m) {
  const res = r.result;
  const diff = r.prevBest ? res.distance - r.prevBest.distance : 0;
  const versus = !r.prevBest ? 'This is now the race to beat.'
    : diff > 0 ? `${formatDistance(diff)} further than your old best of ${best}`
      : diff < 0 ? `${formatDistance(-diff)} short of your best (${best})`
        : `Level with your best (${best})`;
  const gained = res.distance - r.plain;
  const sprints = r.sprints.length
    ? `${r.sprints.map(x => `<span class="sprint-chip" data-rating="${x.rating}">${RATINGS[x.rating].name}</span>`).join('')}
       <span class="muted">+${esc(formatDistance(gained))} from sprints</span>`
    : '<span class="muted">No sprints used</span>';
  return `
      <section class="card gradient race-result" aria-live="polite">
        ${r.isBest ? `<span class="live pb-badge">New personal best</span>
          <span class="sparks" aria-hidden="true">${Array.from({length: 14}, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>` : ''}
        <p class="muted race-eyebrow">Distance</p>
        <p class="race-distance"><span data-race-total aria-hidden="true">${esc(formatDistance(res.distance))}</span><span class="visually-hidden">${esc(formatDistance(res.distance))}</span></p>
        <p class="race-versus">${esc(versus)}</p>
        <div class="race-sprints">${sprints}</div>
        <div class="race-totals">
          <div><span class="muted">Time</span><b>${esc(formatRaceTime(res.time))}</b></div>
          <div><span class="muted">Laps</span><b>${res.laps}</b></div>
          <div><span class="muted">Best lap</span><b>${esc(formatRaceTime(res.bestLap))}</b></div>
        </div>
      </section>
      <button type="button" class="btn block" data-action="shareRace">${icon('share', 20)} Share this race</button>
      ${raceTipLine(m)}
      <p class="race-note muted">Races give no coins. You earn those with habits and focus blocks.</p>
      <div class="btn-row sheet-cta">
        <button type="button" class="btn" data-action="openTrain">Train</button>
        <button type="button" class="btn primary" data-action="startRace">Race again</button>
      </div>`;
}

/** How to get further next time: the change that adds the most metres. */
function raceTipLine(m) {
  const tip = raceTip(m.build, m.form, m.free);
  if (!tip) return '';
  const metres = `<b>+${esc(formatDistance(tip.metres))}</b>`;
  const stat = tip.stat ? STAT_INFO[tip.stat].name : '';
  const open = m.formTotal - m.formDone;
  const text = tip.kind === 'form'
    ? `Finish ${open === 1 ? 'your last open habit' : `your ${open} open habits`} and race again: about ${metres}.`
    : tip.kind === 'points'
      ? `Put your free training points into ${stat}: about ${metres}.`
      : `Your next habit earns a training point. In ${stat} it adds about ${metres}.`;
  return `<p class="race-tip">${icon('flag', 16)}<span>${text}</span></p>`;
}

/** Distance without sprints, for the training sheet. */
const estimate = (build, form) => formatDistance(simulateRace(build, form).distance);

/** Live numbers under the picture (ui/runner/race.js keeps them up to date). */
function hud() {
  return `
    <div class="race-hud">
      <span data-race-lap>Lap 1</span>
      <b data-race-dist>0 m</b>
      <span data-race-time>0:00.0</span>
      <span class="race-stamina" role="progressbar" aria-label="Stamina" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
        <i data-race-stamina style="width:100%"></i>
      </span>
    </div>`;
}

/** Sprint meter and button. The whole box is one big button, so it is easy to hit. */
function sprintBox(r) {
  const {perfect, good} = meterZones();
  const zone = (name, z) => `<i class="sprint-zone ${name}" style="left:${z.left}%;width:${z.width}%"></i>`;
  const dots = Array.from({length: SPRINTS}, (_, i) =>
    `<i class="sprint-dot" data-sprint-dot data-rating="${r.sprints[i]?.rating || ''}"></i>`).join('');
  return `
    <div class="sprint-box" data-sprint-box data-state="wait">
      <button type="button" class="sprint-btn" data-action="sprint" data-on="press" aria-disabled="true">
        <span class="sprint-meter" aria-hidden="true">
          ${zone('good', good)}${zone('perfect', perfect)}
          <span class="sprint-marker" data-sprint-marker></span>
        </span>
        <span class="sprint-row">
          <span class="sprint-label">${icon('bolt', 20)} <span data-sprint-label>Get ready</span></span>
          <span class="sprint-dots" aria-hidden="true">${dots}</span>
        </span>
      </button>
    </div>`;
}

// ---------------------------------------------------------------------------
// Training sheet
// ---------------------------------------------------------------------------

export function train(ctx) {
  const m = runnerModel(ctx.s.data, ctx.s.completed);
  const next = m.nextStage
    ? `${m.nextStage.left} more point${m.nextStage.left === 1 ? '' : 's'} to the ${esc(m.nextStage.name)} body`
    : 'Your runner has the most defined body';
  const sliders = m.stats.map(s => `
    <div class="train-row">
      <label class="train-label" for="train-${s.key}">
        <span>${s.name}<small>${esc(s.note)}</small></span>
        <b data-train-val="${s.key}">${s.value}</b>
      </label>
      <input id="train-${s.key}" class="slider" type="range" name="${s.key}" min="${STAT_MIN}" max="${STAT_MAX}" step="1"
        value="${s.value}" data-action="trainInput" data-on="input">
    </div>`).join('');

  return `
    <h2 class="sheet-title">Train your runner</h2>
    <form class="train-form" data-action="saveTraining" data-points="${m.points}" data-form="${m.form}">
      <div class="card train-points">
        <p>${m.maxed ? '<b>Fully trained.</b> Every stat is at the top' : `<b data-train-free>${m.free}</b> of ${m.points} training points free`}</p>
        <p class="muted">${next}</p>
        <p class="train-estimate">Race distance before sprints: <b data-train-estimate>${esc(estimate(m.build, m.form))}</b></p>
      </div>
      ${sliders}
      <p class="field-hint">You earn points from habits you check off, focus blocks, full days and streaks.
        Adding points is always fine. Moving points out of a stat works once a day.</p>
      <button type="submit" class="btn primary block">Save</button>
    </form>`;
}

// ---------------------------------------------------------------------------
// Shop > Locker
// ---------------------------------------------------------------------------

export function locker(ctx) {
  const stage = gearStage(ctx, 'Locker', `
      <button type="button" class="btn block" data-action="openCreator">${icon('edit', 18)} Edit your runner</button>`);
  // An open section has the page to itself, like in the Shop.
  if (ctx.ui.gearSlot) return stage + gearSections(ctx, 'Locker');

  const d = ctx.s.data;
  const m = runnerModel(d, ctx.s.completed);
  const level = playerModel(d).level;
  const rank = rankModel(d);

  // Rank ladder: one tile per rank, lowest first. Reached ranks can be worn.
  const tiles = rank.ranks.map((r, i) => {
    const worn = r.id === m.look;
    const isCurrent = i === rank.index;
    const button = worn
      ? `<span class="pill-btn solid" aria-current="true">${icon('check', 16)} Wearing</span>`
      : r.unlocked
        ? `<button type="button" class="pill-btn" data-action="equipLook" data-look="${r.id}">Wear kit</button>`
        : `<span class="pill-btn locked">${icon('lock', 14)} ${esc(r.how)}</span>`;
    const tag = isCurrent ? '<span class="rank-tag current">Your rank</span>'
      : r.unlocked ? '<span class="rank-tag">Reached</span>' : '';
    return `
      <div class="card look-tile${r.unlocked ? '' : ' is-locked'}${worn ? ' is-worn' : ''}">
        <div class="look-art">
          <span class="look-sprite" style="${spriteStyle(r.id, m.stage, 0)}" aria-hidden="true"></span>
          <span class="rank-num">Rank ${r.number}</span>
        </div>
        <p class="look-name">${esc(r.name)}</p>
        ${tag}
        <p class="look-note muted">${esc(r.note)}</p>
        ${button}
      </div>`;
  }).join('');

  // Highlight card: current rank and the road to the next one.
  const n = rank.next;
  const nextLine = !n
    ? 'Top rank reached. You are an Iron Man Runner.'
    : n.levelsLeft === 0
      ? `${esc(n.name)} is ready.`
      : `${n.levelsLeft === 1 ? '1 more level' : n.levelsLeft + ' more levels'} to ${esc(n.name)} at Level ${n.level + n.levelsLeft}`
        + (n.streak ? `, or reach a ${n.streak} day streak (best so far ${n.bestStreak})` : '') + '.';
  const pctDone = n ? n.pct : 100;
  const progress = `
    <section class="card gradient rank-card" aria-label="Your runner rank">
      <p class="rank-kicker">Rank ${rank.current.number} of ${rank.total}</p>
      <p class="rank-title">${esc(rank.current.name)}</p>
      <div class="bar" role="progressbar" aria-label="Progress to the next rank"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctDone}"><i style="width:${pctDone}%"></i></div>
      <p class="rank-next">${nextLine}</p>
    </section>`;

  return `
    ${stage}
    ${relayCard(d.runner)}
    <h2 class="section-title shop-heading">Your gear</h2>
    ${gearSections(ctx, 'Locker')}
    <h2 class="section-title shop-heading">Runner rank</h2>
    <p class="muted locker-intro">Rank up as you level, from Rookie to Iron Man. Every rank unlocks its kit for your runner. Your body gets more defined as you train.</p>
    ${progress}
    <div class="look-grid">${tiles}</div>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Read the four sliders of the training form. */
function formBuild(form) {
  const build = {};
  for (const key of STAT_KEYS) build[key] = Number(form.elements[key]?.value) || STAT_MIN;
  return build;
}

export const actions = {
  openRace(_el, _event, api) {
    // A race that ended while its sheet was closed shows its result first.
    const showResult = raceState().status === 'done' && raceState().unseen;
    if (!showResult) resetRace(api);
    api.openSheet('race');
    if (showResult) celebrateFinish();
  },

  startRace(_el, _event, api) {
    startRace(api);
  },

  /** Runs on press, not release, so the timing is fair. */
  sprint(_el, event, api) {
    // event.timeStamp is when the finger touched; very old browsers use another clock there.
    const now = performance.now();
    const touched = event.timeStamp;
    tapSprint(api, touched > now - 250 && touched <= now ? touched : now);
  },

  shareRace(_el, _event, api) {
    const r = raceState();
    if (r.status !== 'done' || !r.result) return undefined;
    const s = api.store.get(), m = runnerModel(s.data, s.completed);
    const distance = formatDistance(r.result.distance);
    return sharePicture({
      name: 'in-track-race', look: m.look, stage: m.stage, label: r.isBest ? 'New personal best' : 'My race', big: distance,
      facts: [['Time', formatRaceTime(r.result.time)], ['Laps', String(r.result.laps)], ['Rank', m.rankName]]
    }, api);
  },

  skipRace(_el, _event, api) {
    skipRace(api);
  },

  openTrain(_el, _event, api) {
    api.openSheet('train', {fromRace: api.ui.sheet === 'race'});
  },

  /** Slider moved: keep the build inside the free points and update the numbers (no re-render). */
  trainInput(el) {
    const form = el.form;
    if (!form) return;
    const points = Number(form.dataset.points) || 0;
    const build = formBuild(form);
    const over = buildCost(build) - points;
    if (over > 0) el.value = String(Math.max(STAT_MIN, Number(el.value) - over));
    const fixed = formBuild(form);
    for (const key of STAT_KEYS) {
      const out = form.querySelector(`[data-train-val="${key}"]`);
      if (out) out.textContent = String(fixed[key]);
    }
    const free = form.querySelector('[data-train-free]');
    if (free) free.textContent = String(Math.max(0, points - buildCost(fixed)));
    const distance = form.querySelector('[data-train-estimate]');
    if (distance) distance.textContent = estimate(fixed, Number(form.dataset.form) || 0);
  },

  saveTraining(form, _event, api) {
    const s = api.store.get();
    const runner = normalizeRunner(s.data.runner);
    const points = trainingPoints(s.data, s.completed);
    const today = localDateKey();
    const check = checkBuild(formBuild(form), runner.build, points, today, runner.lastRespec);
    if (!check.ok) {
      api.toast(check.reason);
      return;
    }
    runner.build = check.build;
    if (check.respec) runner.lastRespec = today;
    s.data.runner = runner;
    api.store.set(s);
    api.save();
    // Came from the race: go back there, ready to run with the new stats.
    if (api.ui.sheetData?.fromRace) {
      resetRace(api);
      api.openSheet('race');
    } else {
      api.closeSheet();
    }
    api.toast('Training saved');
  },

  equipLook(el, _event, api) {
    const s = api.store.get();
    const look = lookModel(s.data).find(l => l.id === el.dataset.look);
    if (!look || !look.unlocked) return;
    s.data.runner = normalizeRunner(s.data.runner);
    s.data.runner.look = look.id;
    s.data.runner.worn.kits = null;   // a kit from the Shop would hide the rank kit
    api.store.set(s);
    api.save();
    api.render();
    api.toast(look.name + ' kit on');
  }
};
