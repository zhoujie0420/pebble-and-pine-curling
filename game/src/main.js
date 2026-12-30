// Pebble & Pine Curling — match flow and input. A match is ends of eight
// stones a side, alternating, hammer to the team that did not score;
// the five-rock free-guard rule protects early guards, a blank end keeps
// the hammer, and a tied match goes to an extra end. Modes: against a
// rival skip, two players on one sheet, and Draw to the Button.

(function () {
  'use strict';
  var C = window.PPC, P = window.PPCPhysics, AI = window.PPCAI;
  var R = window.PPCRender, AU = window.PPCAudio;
  var SHEET = C.SHEET, TEAMS = C.TEAMS, clamp = C.clamp;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var params = new URLSearchParams(location.search);
  var seed = params.has('seed') ? parseInt(params.get('seed'), 10) : (Date.now() % 1000000007);
  var rng = C.makeRng(seed);

  var state = {
    mode: 'menu', phase: 'menu',
    menu: { mode: 'ai', skipIdx: 1, ends: C.MATCH.defaultEnds },
    stones: [], wear: {}, ice: C.ICE_REPORTS[0],
    turn: 0, hammer: 1, hammerBeforeScore: 1,
    end: 1, endsTotal: C.MATCH.defaultEnds,
    score: [0, 0], endScores: [], thrown: [0, 0],
    aimX: SHEET.cx - 55, speed: 229, spin: 1, call: 'draw', suggestedCall: 'draw',
    slidingStone: null, sweeping: false, sweepHeld: false,
    preview: null, splitTime: null, splitStart: null,
    log: [], message: '', muted: false,
    stats: { draws: 0, drawsMade: 0, hits: 0, hitsMade: 0, steals: 0, blanks: 0 },
    vsAI: true, skip: C.SKIPS[1],
    challenge: { thrown: 0, total: 0, scores: [] },
    endResult: null, matchOver: false,
    buttons: [], hover: null, slider: null, frozen: false,
    aiTimer: 0, aiPlan: null, protectedGuards: [], shotCall: 'draw',
  };

  function humanTurn() {
    if (state.mode === 'challenge') return true;
    return !state.vsAI || state.turn === 0;
  }

  function pickIce() {
    state.ice = C.ICE_REPORTS[Math.floor(rng() * C.ICE_REPORTS.length)];
  }

  function newMatch() {
    pickIce();
    state.score = [0, 0];
    state.endScores = [];
    state.end = 1;
    state.endsTotal = state.menu.ends;
    state.vsAI = state.menu.mode === 'ai';
    state.skip = C.SKIPS[state.menu.skipIdx];
    state.hammer = rng() < 0.5 ? 0 : 1;   // coin toss for first hammer
    state.stats = { draws: 0, drawsMade: 0, hits: 0, hitsMade: 0, steals: 0, blanks: 0 };
    state.log = [];
    state.matchOver = false;
    state.mode = state.menu.mode === 'challenge' ? 'challenge' : 'match';
    if (state.mode === 'challenge') {
      state.challenge = { thrown: 0, total: 0, scores: [] };
      state.stones = []; state.wear = {}; state.thrown = [0, 0];
      state.turn = 0; state.hammer = 0;
      beginAim();
      state.message = 'Ten stones. Find the button.';
    } else {
      startEnd();
      state.message = TEAMS[state.hammer].long + ' won the toss and hold hammer.';
    }
  }

  function startEnd() {
    state.stones = [];
    state.wear = {};
    state.thrown = [0, 0];
    state.turn = 1 - state.hammer;      // without hammer throws first
    state.endResult = null;
    state.splitTime = null;
    beginTurn();
  }

  function beginTurn() {
    if (humanTurn()) {
      state.phase = 'aim';
      state.suggestedCall = AI.suggestCall(state, rng);
      setCall(state.suggestedCall, true);
    } else {
      state.phase = 'ai';
      state.aiTimer = 0;
      state.aiPlan = null;
    }
  }

  function beginAim() {
    state.phase = state.mode === 'challenge' ? 'challengeAim' : 'aim';
    setCall('draw', true);
  }

  // Choosing a call presets a sensible broom and weight for it; the
  // player then fine-tunes line, turn and weight before delivering.
  function setCall(callId, preset) {
    state.call = callId;
    if (!preset) return;
    var shot = P.shotStone(state.stones);
    var targetX = SHEET.cx;
    if ((callId === 'takeout' || callId === 'freeze') && shot) targetX = shot.x;
    if (callId === 'peel') {
      var guard = state.stones.filter(function (s) {
        return s.team !== state.turn && P.inFreeGuardZone(s);
      })[0];
      if (guard) targetX = guard.x;
    }
    state.aimX = clamp(targetX - state.spin * 55, SHEET.x0 + 30, SHEET.x1 - 30);
    state.speed = { draw: 229, guard: 202, freeze: 224, takeout: 332, peel: 356 }[callId] || 229;
    refreshPreview();
  }

  function refreshPreview() {
    if (state.phase !== 'aim' && state.phase !== 'challengeAim') { state.preview = null; return; }
    state.preview = P.simulateShot(state.stones, state.ice, state.wear,
      state.turn, state.aimX, state.speed, state.spin, null);
  }

  function deliverStone(aimX, speed, spin, call) {
    // Snapshot protected guards for the five-rock rule.
    var thrownTotal = state.thrown[0] + state.thrown[1];
    state.protectedGuards = [];
    if (thrownTotal < C.MATCH.freeGuardStones) {
      state.stones.forEach(function (s) {
        if (s.team !== state.turn && P.inFreeGuardZone(s)) {
          state.protectedGuards.push({ stone: s, x: s.x, y: s.y });
        }
      });
    }
    var stone = P.makeStone(state.turn, SHEET.cx, SHEET.hackY);
    state.stones.push(stone);
    P.deliver(stone, aimX, speed, spin);
    state.slidingStone = stone;
    state.shotCall = call;
    state.sweeping = false;
    state.splitTime = null;
    state.splitStart = null;
    state.phase = state.mode === 'challenge' ? 'challengeSliding' : 'sliding';
    state.preview = null;
    AU.ensure(); AU.release();
  }

  function finishShot() {
    var stone = state.slidingStone;
    P.settle(state.stones);
    AU.hush();
    state.sweeping = false;

    // Five-rock rule: a protected guard knocked out is restored and the
    // delivered stone is removed.
    var restored = false;
    state.protectedGuards.forEach(function (g) {
      if (!g.stone.inPlay) {
        g.stone.inPlay = true; g.stone.x = g.x; g.stone.y = g.y;
        g.stone.vx = 0; g.stone.vy = 0; g.stone.moving = false;
        restored = true;
      }
    });
    if (restored && stone) {
      stone.inPlay = false;
      state.message = 'Free guard zone — guard restored, stone removed.';
    }
    state.protectedGuards = [];

    if (state.mode === 'challenge') { finishChallengeStone(stone); return; }

    logShot(stone, restored);
    state.thrown[state.turn]++;
    state.slidingStone = null;

    var done = state.thrown[0] >= C.MATCH.stonesPerEnd &&
      state.thrown[1] >= C.MATCH.stonesPerEnd;
    if (done) { scoreTheEnd(); return; }
    state.turn = 1 - state.turn;
    beginTurn();
  }

  function logShot(stone, restored) {
    var team = state.turn;
    var call = state.shotCall;
    var counting = P.scoreEnd(state.stones);
    var text;
    if (restored) text = 'Guard protected — stone removed';
    else if (!stone.inPlay) text = R.callName(call) + ' — through / out';
    else if (P.inHouse(stone)) {
      var d = C.dist(stone.x, stone.y, SHEET.cx, SHEET.teeY);
      text = R.callName(call) + (d < SHEET.rings[2] ? ' — buried in the 4-foot'
        : counting.team === team ? ' — counting' : ' — in the house');
    } else if (P.inFreeGuardZone(stone)) text = R.callName(call) + ' — guard set';
    else text = R.callName(call) + ' — short / wide';
    state.log.push({ team: team, text: TEAMS[team].name + ' ' + text });

    if (team === 0 || !state.vsAI) {
      if (call === 'draw' || call === 'freeze' || call === 'guard') {
        state.stats.draws++;
        if (stone.inPlay && (P.inHouse(stone) || P.inFreeGuardZone(stone))) state.stats.drawsMade++;
      }
      if (call === 'takeout' || call === 'peel') {
        state.stats.hits++;
        if (stone.touched) state.stats.hitsMade++;
      }
    }
  }

  function scoreTheEnd() {
    var result = P.scoreEnd(state.stones);
    state.endResult = result;
    state.hammerBeforeScore = state.hammer;
    if (result.team === -1) {
      state.stats.blanks++;
      state.endScores[state.end - 1] = [0, 0];
      // Blank end: hammer stays.
    } else {
      state.score[result.team] += result.points;
      var rec = [0, 0]; rec[result.team] = result.points;
      state.endScores[state.end - 1] = rec;
      if (result.team !== state.hammer && result.team === 0) state.stats.steals++;
      state.hammer = 1 - result.team;
      AU.scored(result.team, result.points);
    }
    if (result.team === -1) AU.blankEnd();
    state.matchOver = state.end >= state.endsTotal && state.score[0] !== state.score[1];
    state.phase = 'endScore';
  }

  function nextEnd() {
    if (state.matchOver) {
      state.mode = 'over';
      state.phase = 'matchEnd';
      return;
    }
    state.end++;
    startEnd();
    state.message = state.end > state.endsTotal ? 'Extra end — winner takes the match.' :
      'End ' + state.end + '. ' + TEAMS[state.hammer].name + ' hold hammer.';
  }

  function finishChallengeStone(stone) {
    var pts = 0;
    if (stone && stone.inPlay) {
      var d = C.dist(stone.x, stone.y, SHEET.cx, SHEET.teeY) - SHEET.stoneR;
      if (d <= SHEET.rings[3]) pts = 5;
      else if (d <= SHEET.rings[2]) pts = 4;
      else if (d <= SHEET.rings[1]) pts = 3;
      else if (d <= SHEET.rings[0]) pts = 2;
      else if (d <= SHEET.rings[0] + SHEET.stoneR) pts = 1;
    }
    state.challenge.scores.push(pts);
    state.challenge.total += pts;
    state.challenge.thrown++;
    state.message = pts === 5 ? 'On the button! 5 points.' :
      pts > 0 ? pts + ' points.' : 'No score — that one got away.';
    if (pts >= 4) AU.scored(0, pts);
    state.slidingStone = null;
    if (state.challenge.thrown >= 10) {
      state.phase = 'matchEnd';
      return;
    }
    // Clear the sheet for the next draw, as in a real draw contest.
    setTimeout(function () {
      if (state.mode === 'challenge' && state.phase === 'challengeSliding') {
        state.stones = [];
        beginAim();
      }
    }, state.frozen ? 0 : 900);
    state.phase = 'challengeSliding';
  }

  // ---- per-frame update -------------------------------------------------

  var lastTs = 0, clock = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    clock += dt;
    if (!state.frozen) update(dt);
    R.draw(ctx, state, clock);
  }

  function update(dt) {
    if (state.phase === 'ai') {
      state.aiTimer += dt;
      if (!state.aiPlan && state.aiTimer > 0.55) {
        state.aiPlan = AI.planShot(state, state.skip, rng);
        state.call = state.aiPlan.call;
        state.aimX = state.aiPlan.aimX;
        state.speed = state.aiPlan.speed;
        state.spin = state.aiPlan.spin;
      }
      if (state.aiPlan && state.aiTimer > 1.35) {
        var plan = state.aiPlan;
        state.aiPlan = null;
        deliverStone(plan.aimX, plan.speed, plan.spin, plan.call);
        state.aiSweepPlan = plan.sweepPlan;
      }
      return;
    }

    if (state.phase === 'sliding' || state.phase === 'challengeSliding') {
      var stone = state.slidingStone;
      if (!stone) return;
      // Who is sweeping: the human holding mouse/Space, or the rival
      // skip's sweepers judging weight by her plan.
      if (humanTurn()) {
        state.sweeping = state.sweepHeld && stone.moving;
      } else if (state.aiSweepPlan) {
        state.sweeping = stone.moving &&
          P.speedOf(stone) < state.aiSweepPlan.belowSpeed &&
          stone.y > state.aiSweepPlan.fromY && stone.y < SHEET.teeY + 160;
      }
      var events = [];
      var steps = 3, sdt = dt / steps;
      for (var i = 0; i < steps; i++) {
        P.stepStones(state.stones, state.ice, state.wear, sdt,
          state.sweeping ? stone.id : null, events);
      }
      events.forEach(function (ev) {
        if (ev.type === 'hit') AU.clack(ev.power);
      });
      // Hog-to-hog split, the skip's stopwatch for weight.
      if (state.splitStart === null && stone.y < SHEET.hogNearY) state.splitStart = clock;
      if (state.splitStart !== null && state.splitTime === null && stone.y < SHEET.hogFarY) {
        state.splitTime = clock - state.splitStart;
      }
      AU.slide(P.speedOf(stone), state.sweeping);
      if (!P.anyMoving(state.stones)) finishShot();
    }
  }

  // ---- input --------------------------------------------------------------

  function toStage(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / rect.width * C.STAGE.w,
      y: (ev.clientY - rect.top) / rect.height * C.STAGE.h,
    };
  }

  var sliderDrag = false;
  canvas.addEventListener('mousemove', function (ev) {
    var p = toStage(ev);
    state.hover = p;
    if (sliderDrag && state.slider) {
      var f = clamp((p.x - state.slider.x) / state.slider.w, 0, 1);
      state.speed = Math.round(C.SPEED_MIN + f * (C.SPEED_MAX - C.SPEED_MIN));
      refreshPreview();
      return;
    }
    if ((state.phase === 'aim' || state.phase === 'challengeAim') &&
        p.x > SHEET.x0 - 30 && p.x < SHEET.x1 + 30 && p.y > 70) {
      state.aimX = clamp(p.x, SHEET.x0 + 24, SHEET.x1 - 24);
      refreshPreview();
    }
  });

  canvas.addEventListener('mousedown', function (ev) {
    AU.ensure();
    var p = toStage(ev);
    if (state.slider && (state.phase === 'aim' || state.phase === 'challengeAim') &&
        p.x >= state.slider.x - 6 && p.x <= state.slider.x + state.slider.w + 6 &&
        p.y >= state.slider.y && p.y <= state.slider.y + state.slider.h) {
      sliderDrag = true;
      var f = clamp((p.x - state.slider.x) / state.slider.w, 0, 1);
      state.speed = Math.round(C.SPEED_MIN + f * (C.SPEED_MAX - C.SPEED_MIN));
      refreshPreview();
      return;
    }
    for (var i = state.buttons.length - 1; i >= 0; i--) {
      var b = state.buttons[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        handleButton(b.id);
        return;
      }
    }
    if (state.phase === 'sliding' || state.phase === 'challengeSliding') {
      state.sweepHeld = true;
    }
  });
  window.addEventListener('mouseup', function () {
    sliderDrag = false;
    state.sweepHeld = false;
  });

  function handleButton(id) {
    AU.ensure(); AU.click();
    if (id.indexOf('mode:') === 0) state.menu.mode = id.slice(5);
    else if (id.indexOf('skip:') === 0) state.menu.skipIdx = parseInt(id.slice(5), 10);
    else if (id.indexOf('ends:') === 0) state.menu.ends = parseInt(id.slice(5), 10);
    else if (id === 'start' || id === 'again') newMatch();
    else if (id === 'menu') { state.mode = 'menu'; state.phase = 'menu'; state.stones = []; }
    else if (id === 'mute') state.muted = AU.toggleMute();
    else if (id.indexOf('call:') === 0) setCall(id.slice(5), true);
    else if (id.indexOf('spin:') === 0) {
      state.spin = parseInt(id.slice(5), 10);
      AU.turn();
      setCall(state.call, true);
    } else if (id === 'throw') {
      if (state.phase === 'aim' || state.phase === 'challengeAim') {
        deliverStone(state.aimX, state.speed, state.spin, state.call);
      }
    } else if (id === 'nextEnd') nextEnd();
  }

  window.addEventListener('keydown', function (ev) {
    var k = ev.key.toLowerCase();
    if (k === 'm') { state.muted = AU.toggleMute(); return; }
    if (state.phase === 'aim' || state.phase === 'challengeAim') {
      if (k === 'q') { state.spin = -1; setCall(state.call, true); }
      if (k === 'e') { state.spin = 1; setCall(state.call, true); }
      if (k === 'arrowleft') { state.aimX = clamp(state.aimX - 3, SHEET.x0 + 24, SHEET.x1 - 24); refreshPreview(); }
      if (k === 'arrowright') { state.aimX = clamp(state.aimX + 3, SHEET.x0 + 24, SHEET.x1 - 24); refreshPreview(); }
      if (k === 'arrowup') { state.speed = clamp(state.speed + 3, C.SPEED_MIN, C.SPEED_MAX); refreshPreview(); }
      if (k === 'arrowdown') { state.speed = clamp(state.speed - 3, C.SPEED_MIN, C.SPEED_MAX); refreshPreview(); }
      var callIdx = parseInt(k, 10) - 1;
      if (callIdx >= 0 && callIdx < C.CALLS.length) setCall(C.CALLS[callIdx].id, true);
      if (k === ' ') {
        ev.preventDefault();
        AU.ensure();
        deliverStone(state.aimX, state.speed, state.spin, state.call);
      }
    } else if (k === ' ' && (state.phase === 'sliding' || state.phase === 'challengeSliding')) {
      ev.preventDefault();
      state.sweepHeld = true;
    }
  });
  window.addEventListener('keyup', function (ev) {
    if (ev.key === ' ') state.sweepHeld = false;
  });

  // ---- deterministic screenshot staging (?shot=cover|aim|measure|menu) --

  function place(team, x, y, angle) {
    var s = P.makeStone(team, x, y);
    s.delivered = true; s.crossedHog = true; s.angle = angle || 0;
    state.stones.push(s);
    return s;
  }

  function stageMatch() {
    state.mode = 'match';
    state.vsAI = true;
    state.skip = C.SKIPS[2];
    state.ice = C.ICE_REPORTS[0];
    state.end = 5; state.endsTotal = 6;
    state.score = [4, 3];
    state.endScores = [[2, 0], [0, 1], [1, 0], [1, 2]];
    state.hammer = 0;
    state.thrown = [5, 5];
    state.turn = 0;
    state.stats = { draws: 14, drawsMade: 11, hits: 6, hitsMade: 5, steals: 1, blanks: 1 };
    state.log = [
      { team: 1, text: 'SLATE Draw — counting' },
      { team: 0, text: 'PINE Guard — guard set' },
      { team: 1, text: 'SLATE Takeout — in the house' },
      { team: 0, text: 'PINE Draw — buried in the 4-foot' },
      { team: 1, text: 'SLATE Freeze — counting' },
    ];
    state.message = 'End 5. PINE hold hammer.';
    // A house worth arguing about: shot stone buried, guards up.
    place(0, SHEET.cx - 16, SHEET.teeY + 12, 0.7);
    place(1, SHEET.cx + 34, SHEET.teeY - 20, 2.1);
    place(0, SHEET.cx + 58, SHEET.teeY + 44, 1.3);
    place(1, SHEET.cx - 84, SHEET.teeY - 30, 0.2);
    place(0, SHEET.cx + 46, SHEET.teeY + 132, 2.8);  // centre guard, port open left
    place(1, SHEET.cx + 84, SHEET.teeY + 96, 1.9);   // corner guard
    place(1, SHEET.cx - 96, SHEET.teeY + 30, 0.9);
    place(0, SHEET.cx + 22, SHEET.teeY - 74, 2.4);
  }

  function stageShot(name) {
    state.frozen = true;
    if (name === 'menu') {
      state.mode = 'menu'; state.phase = 'menu';
      state.menu = { mode: 'ai', skipIdx: 2, ends: 6 };
      state.ice = C.ICE_REPORTS[0];
      return;
    }
    stageMatch();
    if (name === 'cover') {
      // Mid-delivery: stone sliding with sweepers working and a brush
      // trail behind it, house full at the far end.
      state.phase = 'sliding';
      state.call = 'draw'; state.shotCall = 'draw';
      var stone = P.makeStone(0, SHEET.cx - 38, 452);
      stone.delivered = true; stone.crossedHog = false;
      stone.vx = 14; stone.vy = -168; stone.spin = 1; stone.moving = true;
      stone.angle = 0.8; stone.swept = 1.4;
      for (var i = 0; i < 26; i++) {
        stone.trail.push({ x: SHEET.cx - 52 + i * 0.55, y: 612 - i * 6.4, a: 1 });
      }
      state.stones.push(stone);
      state.slidingStone = stone;
      state.sweeping = true;
      state.splitTime = 3.42;
    } else if (name === 'aim') {
      state.phase = 'aim';
      state.suggestedCall = 'draw';
      state.spin = 1;
      setCall('draw', true);
    } else if (name === 'measure') {
      state.thrown = [8, 8];
      state.hammerBeforeScore = 0;
      state.endResult = P.scoreEnd(state.stones);
      state.score = [5, 3];
      state.endScores[4] = [1, 0];
      state.phase = 'endScore';
    }
  }

  if (params.has('shot')) stageShot(params.get('shot'));
  window.__ppc = state;
  requestAnimationFrame(frame);
})();
