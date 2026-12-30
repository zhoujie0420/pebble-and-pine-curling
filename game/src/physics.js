// Pebble & Pine Curling — stone physics. A stone slides on pebbled ice:
// friction bleeds its speed, its handle turn bends the line (more as it
// slows, the way real curl finishes late), sweeping warms the pebble so
// the stone runs farther and straighter, and stones collide as equal
// granite masses. The same stepper drives live play, the aim preview and
// the skip AI's shot search, so what you preview is what you get.

(function (global) {
  'use strict';
  var C = global.PPC || (typeof require !== 'undefined' ? require('./config.js') : null);
  var SHEET = C.SHEET, clamp = C.clamp, dist = C.dist;

  var BASE_FRICTION = 60;      // px/s^2 of deceleration on fresh pebble
  var BASE_CURL = 25;          // px/s^2 of lateral bend at full finish
  var RESTITUTION = 0.92;      // granite on granite keeps most of its pace
  var STOP_SPEED = 3.2;        // below this a stone is at rest
  var SWEEP_FRICTION = 0.48;   // sweeping nearly halves the drag
  var SWEEP_CURL = 0.38;       // ...and holds the line much straighter

  var nextStoneId = 1;

  function makeStone(team, x, y) {
    return {
      id: nextStoneId++, team: team,
      x: x, y: y, vx: 0, vy: 0,
      spin: 0,               // -1 in-turn, +1 out-turn (bend direction)
      angle: 0,              // handle rotation, for drawing
      moving: false, inPlay: true, delivered: false,
      touched: false,        // has it met another stone?
      crossedHog: false,     // has it fully crossed the far hog line?
      swept: 0,              // seconds of sweeping this stone has had
      trail: [],             // brush marks left while sweeping
      born: 0,
    };
  }

  function cloneStones(stones) {
    return stones.map(function (s) {
      var c = {};
      for (var k in s) c[k] = s[k];
      c.trail = [];
      return c;
    });
  }

  function speedOf(s) { return Math.sqrt(s.vx * s.vx + s.vy * s.vy); }

  // Friction where a stone sits: the ice report's base, heavier on the
  // frosted lanes, and a touch quicker where sweepers have polished a
  // lane earlier in the end (the wear map the match keeps).
  function frictionAt(ice, wear, x, y) {
    var f = BASE_FRICTION * ice.friction;
    if (ice.frost === 'wings') {
      var off = Math.abs(x - SHEET.cx) / ((SHEET.x1 - SHEET.x0) / 2);
      if (off > 0.55) f *= 1 + (off - 0.55) * 0.35;
    } else if (ice.frost === 'centre') {
      var offC = Math.abs(x - SHEET.cx) / ((SHEET.x1 - SHEET.x0) / 2);
      if (offC < 0.4) f *= 1.05;
    }
    if (wear) {
      var cell = wearKey(x, y);
      var polished = wear[cell] || 0;
      if (polished > 0) f *= Math.max(0.9, 1 - polished * 0.012);
    }
    return f;
  }

  function wearKey(x, y) {
    return Math.floor(x / 34) + ':' + Math.floor(y / 34);
  }

  function polishIce(wear, x, y) {
    if (!wear) return;
    var k = wearKey(x, y);
    wear[k] = Math.min(6, (wear[k] || 0) + 1);
  }

  // Advance every stone by dt. `sweepingId` is the stone being swept (or
  // null). Returns events: collisions (with impact speed) for sound and
  // the shot log. Stones that leave the sheet are marked out of play.
  function stepStones(stones, ice, wear, dt, sweepingId, events) {
    var i, j, s;
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      if (!s.inPlay || !s.moving) continue;
      var sp = speedOf(s);
      if (sp <= STOP_SPEED) { s.vx = 0; s.vy = 0; s.moving = false; continue; }

      var swept = sweepingId === s.id;
      var fric = frictionAt(ice, wear, s.x, s.y) * (swept ? SWEEP_FRICTION : 1);

      // Curl: the bend grows as the stone slows — the late finish that
      // makes a draw swing in behind a guard in its last metres.
      var finish = clamp(1.25 - sp / 260, 0.22, 1);
      var curl = BASE_CURL * ice.curl * finish * (swept ? SWEEP_CURL : 1);
      // Bend is perpendicular to travel, toward the turn direction.
      var px = -s.vy / sp, py = s.vx / sp;
      s.vx += px * s.spin * curl * dt;
      s.vy += py * s.spin * curl * dt;

      // Friction opposes travel and never reverses the stone.
      var drop = Math.min(sp, fric * dt);
      s.vx -= (s.vx / sp) * drop;
      s.vy -= (s.vy / sp) * drop;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.spin * dt * (0.6 + sp / 220);
      if (swept) {
        s.swept += dt;
        if (!s.trail.length || dist(s.x, s.y, s.trail[s.trail.length - 1].x, s.trail[s.trail.length - 1].y) > 7) {
          s.trail.push({ x: s.x, y: s.y, a: 1 });
          if (s.trail.length > 90) s.trail.shift();
        }
        polishIce(wear, s.x, s.y);
      }
      if (s.y - SHEET.stoneR < SHEET.hogFarY) s.crossedHog = true;

      // Out of the sheet: over the back line, past the side lines, or
      // stopped short of the far hog line without touching anything.
      if (s.y < SHEET.backY - SHEET.stoneR || s.x < SHEET.x0 - 4 || s.x > SHEET.x1 + 4 || s.y > SHEET.y1) {
        s.inPlay = false; s.moving = false; s.vx = 0; s.vy = 0;
        if (events) events.push({ type: 'out', stone: s });
      }
    }

    // Granite on granite: separate overlaps, swap the normal component
    // of velocity (equal masses), keep a little tangential rub so hits
    // roll the way curlers expect.
    for (i = 0; i < stones.length; i++) {
      for (j = i + 1; j < stones.length; j++) {
        var a = stones[i], b = stones[j];
        if (!a.inPlay || !b.inPlay) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d2 = dx * dx + dy * dy, min = SHEET.stoneR * 2;
        if (d2 >= min * min || d2 === 0) continue;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        var overlap = (min - d) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        var rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rvn < 0) {
          var impulse = -(1 + RESTITUTION) / 2 * rvn;
          a.vx -= impulse * nx; a.vy -= impulse * ny;
          b.vx += impulse * nx; b.vy += impulse * ny;
          // A whisper of spin transfer: the struck stone takes some turn.
          b.spin = clamp(b.spin + a.spin * 0.25, -1, 1);
          a.spin = clamp(a.spin * 0.8, -1, 1);
          a.touched = b.touched = true;
          a.moving = speedOf(a) > STOP_SPEED;
          b.moving = speedOf(b) > STOP_SPEED;
          if (events) events.push({ type: 'hit', a: a, b: b, power: -rvn });
        }
      }
    }
  }

  function anyMoving(stones) {
    return stones.some(function (s) { return s.inPlay && s.moving; });
  }

  // Deliver a stone from the hack: aimX is where the skip's broom sits on
  // the tee line, speed the weight, spin the handle turn. The stone is
  // released a little in front of the hack, as in a real slide.
  function deliver(stone, aimX, speed, spin) {
    var fromX = SHEET.cx, fromY = SHEET.hackY - 26;
    var dx = aimX - fromX, dy = SHEET.teeY - fromY;
    var len = Math.sqrt(dx * dx + dy * dy);
    stone.x = fromX; stone.y = fromY;
    stone.vx = (dx / len) * speed;
    stone.vy = (dy / len) * speed;
    stone.spin = spin;
    stone.moving = true;
    stone.delivered = true;
    stone.touched = false;
    stone.crossedHog = false;
    stone.swept = 0;
    stone.trail = [];
    return stone;
  }

  // Run a whole shot headlessly on clones — the AI's imagination and the
  // aim preview share this. `sweepPlan` optionally sweeps the delivered
  // stone while it is slower than a threshold (how a skip calls weight).
  function simulateShot(stones, ice, wear, team, aimX, speed, spin, sweepPlan) {
    var sim = cloneStones(stones);
    var shot = makeStone(team, SHEET.cx, SHEET.hackY);
    sim.push(shot);
    deliver(shot, aimX, speed, spin);
    var path = [{ x: shot.x, y: shot.y }];
    var dt = 1 / 60, t = 0;
    while (anyMoving(sim) && t < 14) {
      var sweeping = null;
      if (sweepPlan && shot.moving && speedOf(shot) < sweepPlan.belowSpeed && shot.y > sweepPlan.fromY) {
        sweeping = shot.id;
      }
      stepStones(sim, ice, null, dt, sweeping, null);
      t += dt;
      if (shot.moving && t * 60 % 3 < 1) path.push({ x: shot.x, y: shot.y });
    }
    settle(sim);
    return { stones: sim, shot: shot, path: path, seconds: t };
  }

  // End-of-shot housekeeping: a stone that never crossed the far hog
  // line and touched nothing is removed, as the hog-line rule demands.
  function settle(stones) {
    stones.forEach(function (s) {
      if (s.inPlay && s.delivered && !s.crossedHog && !s.touched && !s.moving) {
        if (s.y - SHEET.stoneR >= SHEET.hogFarY) s.inPlay = false;
      }
    });
  }

  function inHouse(s) {
    return s.inPlay && dist(s.x, s.y, SHEET.cx, SHEET.teeY) <= SHEET.rings[0] + SHEET.stoneR;
  }

  // The free guard zone: in front of the house, between hog and tee,
  // not touching the house. Early guards there are protected.
  function inFreeGuardZone(s) {
    return s.inPlay && s.y < SHEET.hogFarY && s.y > SHEET.teeY &&
      dist(s.x, s.y, SHEET.cx, SHEET.teeY) > SHEET.rings[0] + SHEET.stoneR;
  }

  // Who is counting, and how many: the team with shot stone scores one
  // for every stone closer than the opponent's best.
  function scoreEnd(stones) {
    var ranked = stones.filter(inHouse).map(function (s) {
      return { stone: s, d: dist(s.x, s.y, SHEET.cx, SHEET.teeY) };
    }).sort(function (a, b) { return a.d - b.d; });
    if (!ranked.length) return { team: -1, points: 0, counting: [], ranked: ranked };
    var team = ranked[0].stone.team, points = 0, counting = [];
    for (var i = 0; i < ranked.length; i++) {
      if (ranked[i].stone.team !== team) break;
      points++; counting.push(ranked[i].stone);
    }
    return { team: team, points: points, counting: counting, ranked: ranked };
  }

  function shotStone(stones) {
    var best = null, bestD = Infinity;
    stones.forEach(function (s) {
      if (!inHouse(s)) return;
      var d = dist(s.x, s.y, SHEET.cx, SHEET.teeY);
      if (d < bestD) { bestD = d; best = s; }
    });
    return best;
  }

  global.PPCPhysics = {
    makeStone: makeStone, cloneStones: cloneStones, speedOf: speedOf,
    stepStones: stepStones, anyMoving: anyMoving, deliver: deliver,
    simulateShot: simulateShot, settle: settle, inHouse: inHouse,
    inFreeGuardZone: inFreeGuardZone, scoreEnd: scoreEnd,
    shotStone: shotStone, frictionAt: frictionAt,
    BASE_FRICTION: BASE_FRICTION,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.PPCPhysics;
})(typeof window !== 'undefined' ? window : globalThis);
