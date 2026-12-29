// The stadium's colours. Every colour theme has its own track, drawn with the
// same art: sunset for the Ember looks, bright daylight for the white themes and
// a floodlit night for the dark ones.
//
// scene.js asks trackFor(theme id) and paints with what it gets. To add a track,
// add a palette with the same keys as EMBER to TRACKS.
//
// Pure data and numbers only (no canvas, no DOM), so it can be unit-tested.

const WHITE = '#FFFFFF', INK = '#16181D';

/** The colour `part` (0..1) of the way from a to b, both #RRGGBB. */
export function mix(a, b, part) {
  const channel = i => {
    const from = parseInt(a.slice(i, i + 2), 16), to = parseInt(b.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * part).toString(16).padStart(2, '0');
  };
  return ('#' + channel(1) + channel(3) + channel(5)).toUpperCase();
}

/** Nine sky bands, top to horizon, blended evenly through the given colours. */
function skyBands(...stops) {
  return Array.from({length: 9}, (_, i) => {
    const at = i / 8 * (stops.length - 1);
    const from = Math.min(stops.length - 2, Math.floor(at));
    return mix(stops[from], stops[from + 1], at - from);
  });
}

/** Home Straight at sunset. */
const EMBER = {
  sky: ['#31214F','#563063','#894071','#C14D6D','#EF6960','#FF9054','#FFB95E','#FFCF70','#FFE39A'],
  halo: ['#FF8851','#FFAD54'],
  sun: ['#FFE185','#FFF4BD'],
  slats: '#FFA249',
  clouds: ['#DB5571','#FFAF61','#EF745A'],
  skyline: {wall: '#96506A', edge: '#D76765', window: '#FFC878'},
  roof: {fill: '#221932', edge: '#FA805A', strut: '#674061'},
  stand: {fill: '#382440', row: '#231C34'},
  crowd: ['#473057','#C95A5A','#241930','#E28B62','#6E3C58','#291F3F','#A76C71'],
  tower: '#221B36',
  lamp: '#FFF7CB',
  boards: {fill: '#19182D', panels: ['#903248','#FF6738'], text: '#FFEBCB'},
  lane: {fill: '#C74139', grain: ['#932E38','#F36547','#B32B36'], line: '#FFF0CD', dash: '#F8BF89', mark: '#FFC045'},
  shine: '#FF7745',
  specks: ['#FFB85F','#FFEAB7'],
  speed: '#FFE9B0',
  rival: '#B1F5FF',
  shadow: '#411429',
  dust: ['#FFE5AF','#EA8B55'],
  fans: {fill: '#1C142B', light: '#82354B', flag: '#F74F30'}
};

/** Shared sunset colours used by the other warm themes. */
const WARM = {
  sky: ['#3A0805', '#5A0C08', '#8B0F0A', '#B82410', '#E8380D', '#F26B1D', '#F58A1F', '#F5A623', '#FFC46B'],
  halo: ['#F7B24A', '#FFC46B'],                // around the sun: outer, inner
  sun: ['#FFD98A', '#FFEDC2'],                 // edge, middle
  slats: '#F58A1F',                            // stripes across the sun
  clouds: ['#C93A14', '#FF9A4A', '#E8380D'],   // two kinds, and their underside
  skyline: {wall: '#A8260F', edge: '#C93A14', window: '#F58A1F'},
  roof: {fill: '#2A0604', edge: '#6A1408', strut: '#4A0A06'},
  stand: {fill: '#5A0C08', row: '#3A0805'},
  crowd: ['#8B0F0A', '#F26B1D', '#2A0604', '#F5A623', '#B82410', '#3A0805', '#E6E0D6'],
  tower: '#1E0503',
  lamp: '#FFF2D0',
  boards: {fill: '#1A0806', panels: ['#8B0F0A', '#E8380D'], text: '#FFE9B0'},
  lane: {fill: '#B8320F', grain: ['#9C2A0C', '#C43C14', '#A3300E'], line: '#F5D7B8', dash: '#E0B090', mark: '#D9693A'},
  shine: '#D9501A',                            // sunlight on the track
  specks: ['#FFC46B', '#FFE9B0'],              // drifting in the air
  speed: '#FFE9B0',                            // speed lines
  rival: '#FFE9B0',                            // wash over your best race
  shadow: '#4A0E06',
  dust: ['#F5D7B8', '#DE8A5C'],                // fresh, settling
  fans: {fill: '#1A0504', light: '#8B2A10', flag: '#B82410'}
};

/** Daylight: pale sky, light stands and a track in the theme's own colour. */
function day({deep, main, glow, amber}) {
  const pale = part => mix(main, WHITE, part);
  return {
    sky: skyBands(mix(amber, WHITE, 0.25), mix(amber, WHITE, 0.6), WHITE),
    halo: [mix(amber, WHITE, 0.55), mix(amber, WHITE, 0.3)],
    sun: [glow, mix(glow, amber, 0.6)],
    slats: mix(amber, WHITE, 0.75),
    clouds: [WHITE, WHITE, mix(amber, WHITE, 0.7)],
    skyline: {wall: pale(0.62), edge: pale(0.75), window: pale(0.88)},
    roof: {fill: deep, edge: main, strut: mix(deep, INK, 0.4)},
    stand: {fill: pale(0.8), row: pale(0.62)},
    crowd: [deep, glow, INK, WHITE, main, amber, '#5B6070'],
    tower: mix(deep, INK, 0.5),
    lamp: WHITE,
    boards: {fill: mix(deep, INK, 0.5), panels: [deep, main], text: WHITE},
    lane: {fill: main, grain: [mix(main, deep, 0.3), mix(main, glow, 0.35), mix(main, deep, 0.18)], line: WHITE, dash: pale(0.6), mark: pale(0.4)},
    shine: glow,
    specks: [glow, WHITE],
    speed: WHITE,
    rival: deep,                               // a pale one would vanish against the light stands
    shadow: mix(deep, INK, 0.5),
    dust: [WHITE, pale(0.6)],
    fans: {fill: mix(deep, INK, 0.7), light: glow, flag: glow}
  };
}

/** Night: dark sky with a big moon, and a floodlit track in the theme's colour. */
function night({base, deep, main, glow, amber}) {
  const dark = part => mix(base, deep, part);
  const light = part => mix(amber, WHITE, part);
  const track = mix(deep, main, 0.45);
  return {
    sky: skyBands(base, dark(0.55), deep, main, mix(glow, amber, 0.5)),
    halo: [mix(main, amber, 0.6), mix(main, amber, 0.85)],
    sun: [light(0.45), light(0.8)],
    slats: mix(glow, amber, 0.4),
    clouds: [mix(deep, main, 0.6), glow, main],
    skyline: {wall: dark(0.8), edge: mix(deep, main, 0.4), window: amber},
    roof: {fill: dark(0.15), edge: dark(0.8), strut: dark(0.5)},
    stand: {fill: dark(0.6), row: dark(0.25)},
    crowd: [deep, glow, dark(0.1), amber, main, dark(0.3), '#E4E7EE'],
    tower: base,
    lamp: WHITE,
    boards: {fill: base, panels: [deep, main], text: WHITE},
    lane: {fill: track, grain: [mix(track, base, 0.18), mix(track, main, 0.35), mix(track, base, 0.1)], line: light(0.65), dash: light(0.2), mark: mix(track, amber, 0.4)},
    shine: mix(track, glow, 0.6),
    specks: [amber, light(0.7)],
    speed: light(0.7),
    rival: light(0.6),
    shadow: dark(0.2),
    dust: [light(0.6), mix(track, amber, 0.6)],
    fans: {fill: base, light: mix(deep, main, 0.4), flag: main}
  };
}

/** One track per theme id (ui/theme.js). The colours given to day() and night() are the theme's own from ui/styles.css. */
export const TRACKS = {
  ember: EMBER,

  // Last red light of the day.
  crimson: {
    ...WARM,
    sky: skyBands('#1A0504', '#5A0A08', '#A3140E', '#E2462A'),
    halo: ['#D93A1E', '#EC5A34'],
    sun: ['#FF8A5C', '#FFB48A'],
    slats: '#C92A16',
    clouds: ['#8B120C', '#D9402A', '#A3140E'],
    skyline: {wall: '#6E0E0A', edge: '#8B1A12', window: '#F2643A'},
    lane: {fill: '#8E1610', grain: ['#78110C', '#9C1E15', '#82130E'], line: '#F2CDBE', dash: '#D99A88', mark: '#BF4A38'},
    shine: '#B32A1A'
  },

  // Hazy orange evening.
  glow: {
    ...WARM,
    sky: skyBands('#4A1408', '#A83A10', '#F26B1D', '#FFB057', '#FFD79A'),
    halo: ['#FFC27A', '#FFD79A'],
    sun: ['#FFE6B8', '#FFF5DF'],
    slats: '#FFB057',
    clouds: ['#D9621E', '#FFC080', '#F58A3A'],
    skyline: {wall: '#C95A24', edge: '#E07A3C', window: '#FFC46B'},
    lane: {fill: '#C24E1C', grain: ['#A94216', '#D05C28', '#B34819'], line: '#FFE6CC', dash: '#EDBB94', mark: '#E88A50'},
    shine: '#E87A34'
  },

  // Blazing sky over a black track.
  blaze: {
    ...WARM,
    sky: skyBands('#E8380D', '#F26B1D', '#F5A623', '#FFCF70'),
    halo: ['#FFC46B', '#FFD98A'],
    clouds: ['#FFB84A', '#FFD27A', '#F58A1F'],
    skyline: {wall: '#B82E0C', edge: '#D9480F', window: '#FFC46B'},
    roof: {fill: '#0D0505', edge: '#F5A623', strut: '#2A1208'},
    stand: {fill: '#2A1208', row: '#160805'},
    lane: {fill: '#26120C', grain: ['#1C0C08', '#321A11', '#200F0A'], line: '#F5A623', dash: '#C97A1C', mark: '#8A4A18'},
    shine: '#5A2A10',
    shadow: '#080302'
  },

  // Black and grey, with only the sun and the track in colour.
  noir: {
    ...WARM,
    sky: skyBands('#0A0808', '#1B1615', '#3A302D', '#5E504B'),
    halo: ['#7A2A1C', '#A32E18'],
    sun: ['#E8380D', '#F2552A'],
    slats: '#4A3E3A',
    clouds: ['#2C2523', '#6E605A', '#3A302D'],
    skyline: {wall: '#231D1B', edge: '#352C29', window: '#8A7A73'},
    roof: {fill: '#0A0808', edge: '#3A302D', strut: '#211B19'},
    stand: {fill: '#211B19', row: '#110D0C'},
    crowd: ['#4A3E3A', '#8A7A73', '#0A0808', '#C28A6A', '#C8280E', '#161211', '#D6CEC8'],
    tower: '#050404',
    boards: {fill: '#0A0808', panels: ['#2C2523', '#B8200B'], text: '#F5F0EB'},
    lane: {fill: '#7E1A0E', grain: ['#6A150B', '#8C2113', '#74180C'], line: '#E6DDD8', dash: '#B8A29A', mark: '#A8503E'},
    shine: '#A32814',
    specks: ['#8A7A73', '#D6CEC8'],
    shadow: '#1C0604',
    fans: {fill: '#070505', light: '#3A302D', flag: '#B8200B'}
  },

  'white-blue': day({deep: '#1B3FA0', main: '#2F6BF0', glow: '#4C86F5', amber: '#6FB1FF'}),
  'white-red': day({deep: '#8E0F1A', main: '#DB1F2D', glow: '#F2555F', amber: '#FF8A8F'}),
  'white-green': day({deep: '#07502E', main: '#0B8049', glow: '#22B573', amber: '#6ADBA0'}),
  'white-purple': day({deep: '#4A1A9C', main: '#7C3FE4', glow: '#9B6BF2', amber: '#D08BFF'}),

  'dark-blue': night({base: '#060B18', deep: '#12307E', main: '#2F6BF0', glow: '#4F8FFF', amber: '#7CC8FF'}),
  'dark-green': night({base: '#04110B', deep: '#07502E', main: '#0E9A5B', glow: '#2FCB86', amber: '#8CF0B8'}),
  'dark-purple': night({base: '#0B0616', deep: '#45158F', main: '#8B45F0', glow: '#B15CFF', amber: '#FF7AC8'})
};

/** The track for a theme id; anything unknown gets the original sunset. */
export function trackFor(theme) {
  return Object.hasOwn(TRACKS, theme) ? TRACKS[theme] : EMBER;
}
