// Pebble & Pine Curling — sheet geometry, teams, called shots, rival skips
// and ice reports. Everything the other modules agree on lives here, so the
// physics, the skip AI and the renderer can never drift apart.

(function (global) {
  'use strict';

  // The canvas is a fixed 1280x720 stage, scaled by CSS to fit the window.
  // The sheet runs bottom (hack) to top (house) down the middle, with the
  // scoreboard on the left rail and the shot-calling panel on the right.
  var STAGE = { w: 1280, h: 720 };

  var SHEET = {
    x0: 468, x1: 812,          // side lines of the sheet
    y0: 74, y1: 708,           // back boards
    cx: 640,                   // centre line
    teeY: 224,                 // tee line / centre of the house
    backY: 102,                // back line
    hogFarY: 374,              // far hog line (a stone must cross it)
    hogNearY: 546,             // near hog line (release must happen before it)
    hackY: 664,                // where stones are delivered from
    rings: [118, 79, 40, 13],  // 12-foot, 8-foot, 4-foot, button
    stoneR: 15,
  };

  // Two clubs with their own colours, granite and temperaments. Red is the
  // home club at Pebble & Pine; blue is whoever has come up the valley.
  var TEAMS = [
    {
      id: 0, name: 'PINE', long: 'Pebble & Pine', color: '#c63b2e',
      dark: '#8e2418', light: '#f0836f', handle: '#a52a1c',
    },
    {
      id: 1, name: 'SLATE', long: 'Slate Quarry', color: '#2e5fa3',
      dark: '#1c3f70', light: '#7fa8d8', handle: '#234e86',
    },
  ];

  // Named weights a skip actually calls, as delivery speeds in px/s.
  // The weight slider runs 185..445; these are the landmarks on it.
  var WEIGHTS = [
    { name: 'Guard', speed: 202, note: 'stops in front of the house' },
    { name: 'Draw', speed: 229, note: 'to the button' },
    { name: 'Hack', speed: 243, note: 'back of the house' },
    { name: 'Board', speed: 252, note: 'through the house' },
    { name: 'Peel', speed: 338, note: 'takeout weight' },
  ];
  var SPEED_MIN = 185;
  var SPEED_MAX = 445;

  // The shots a skip can call. The call colours the aim guide and tells
  // the AI what a good result looks like; the player may ignore it.
  var CALLS = [
    { id: 'draw', name: 'Draw', blurb: 'Slide it into the house and sit.' },
    { id: 'guard', name: 'Guard', blurb: 'Park one in front, on the centre line.' },
    { id: 'freeze', name: 'Freeze', blurb: 'Rest against their shot stone.' },
    { id: 'takeout', name: 'Takeout', blurb: 'Hit theirs and roll to cover.' },
    { id: 'peel', name: 'Peel', blurb: 'Clear the guard, both stones go.' },
  ];

  // Three rival skips to play against, weakest first. `error` is the
  // standard deviation they add to line and weight; `nerve` is how often
  // they choose the aggressive call when the house is against them.
  var SKIPS = [
    {
      id: 'mabel', name: 'Mabel Hart', club: 'Slate Quarry', level: 'Club night',
      error: 1.0, nerve: 0.35, sweep: 0.45,
      line: 'Forty years on this sheet. Be gentle with an old skip.',
      style: 'Draws first, hits only when she must.',
    },
    {
      id: 'tomas', name: 'Tomas Rye', club: 'Slate Quarry', level: 'Regional',
      error: 0.55, nerve: 0.6, sweep: 0.7,
      line: 'We play the percentages here. Mostly.',
      style: 'Guards the centre, freezes on shot stone.',
    },
    {
      id: 'ines', name: 'Ines Vahl', club: 'Slate Quarry', level: 'National',
      error: 0.28, nerve: 0.85, sweep: 0.92,
      line: 'Leave me a port and I will take the end from you.',
      style: 'Relentless takeouts, rolls to cover, steals ends.',
    },
  ];

  // The ice is re-pebbled between matches and reported like a real rink:
  // a speed (friction scale), a curl scale and where the frost is lying.
  var ICE_REPORTS = [
    { name: 'Fresh pebble', friction: 1.0, curl: 1.0, frost: 'none',
      note: 'Keen and honest. Draw weight is true.' },
    { name: 'Frost on the wings', friction: 1.04, curl: 1.12, frost: 'wings',
      note: 'The outside lanes are heavy and curl late.' },
    { name: 'Straight and quick', friction: 0.94, curl: 0.78, frost: 'none',
      note: 'Little curl today — takeouts run true.' },
    { name: 'Late-sheet swing', friction: 0.98, curl: 1.28, frost: 'centre',
      note: 'Big finish. Aim wide and trust the turn.' },
  ];

  var MATCH = {
    stonesPerEnd: 8,       // eight stones a side, alternating
    endsChoices: [4, 6, 8, 10],
    defaultEnds: 6,
    freeGuardStones: 5,    // five-rock rule: early guards are protected
  };

  // Deterministic RNG so screenshot staging and AI tie-breaks are stable
  // under ?seed=, while ordinary play seeds from the clock.
  function makeRng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  global.PPC = {
    STAGE: STAGE, SHEET: SHEET, TEAMS: TEAMS, WEIGHTS: WEIGHTS,
    SPEED_MIN: SPEED_MIN, SPEED_MAX: SPEED_MAX, CALLS: CALLS,
    SKIPS: SKIPS, ICE_REPORTS: ICE_REPORTS, MATCH: MATCH,
    makeRng: makeRng, clamp: clamp, lerp: lerp, dist: dist,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.PPC;
})(typeof window !== 'undefined' ? window : globalThis);
