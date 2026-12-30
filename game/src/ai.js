// Pebble & Pine Curling — the rival skip. She reads the house the way a
// skip does (who is shot, where the guards sit, who holds hammer, how
// many stones are left), calls a shot, then searches line, weight and
// turn by simulating each candidate on the real physics and scoring the
// position it leaves. Her personality bends both the call and the error
// she throws with, so Mabel, Tomas and Ines genuinely play differently.

(function (global) {
  'use strict';
  var C = global.PPC, P = global.PPCPhysics;
  var SHEET = C.SHEET, clamp = C.clamp, dist = C.dist;

  // How good is this position for `team`? Counting stones are worth the
  // most, shot stone a bonus, guards in front of our stones protect them,
  // and an opponent stone buried behind a guard is a problem to price in.
  function evaluatePosition(stones, team, hammerTeam, stonesLeft) {
    var score = P.scoreEnd(stones);
    var value = 0;
    if (score.team === team) value += 3.2 * score.points;
    else if (score.team !== -1) value -= 3.2 * score.points;

    stones.forEach(function (s) {
      if (!s.inPlay) return;
      var d = dist(s.x, s.y, SHEET.cx, SHEET.teeY);
      var mine = s.team === team;
      if (P.inHouse(s)) {
        var worth = 2.4 * Math.max(0, 1 - d / (SHEET.rings[0] + SHEET.stoneR));
        value += mine ? worth : -worth;
        if (d < SHEET.rings[2]) value += mine ? 0.9 : -0.9;   // buried in the 4-foot
      } else if (P.inFreeGuardZone(s)) {
        // A centre guard is a wall; a corner guard is a suggestion.
        var centrality = 1 - Math.abs(s.x - SHEET.cx) / 150;
        var guardWorth = 0.85 * clamp(centrality, 0.15, 1);
        value += mine ? guardWorth : -guardWorth;
      }
    });

    // With hammer and stones running out, a blank end is fine; without
    // hammer, giving up two is the disaster to avoid.
    if (stonesLeft <= 2 && score.team !== -1 && score.team !== team && score.points >= 2) {
      value -= hammerTeam === team ? 1.2 : 2.6;
    }
    return value;
  }

  // Read the house and call the shot. Returns a call id from config.
  function callShot(state, skip, rng) {
    var stones = state.stones, team = state.turn;
    var shot = P.shotStone(stones);
    var thrown = state.thrown[0] + state.thrown[1];
    var myGuards = stones.filter(function (s) { return s.team === team && P.inFreeGuardZone(s); });
    var theirGuards = stones.filter(function (s) { return s.team !== team && P.inFreeGuardZone(s); });
    var score = P.scoreEnd(stones);
    var weCount = score.team === team;
    var hammer = state.hammer === team;
    var lastStones = state.thrown[team] >= 6;

    if (!shot) {
      // Empty house: with hammer, guard the centre and build; without,
      // draw in and make them chase.
      if (hammer && thrown < 6) return 'guard';
      return 'draw';
    }
    if (weCount) {
      // Protect what we have: guard the shot stone, or freeze on it if
      // it sits open and the end is young.
      if (!myGuards.length && !lastStones) return 'guard';
      if (score.points >= 2 && rng() < skip.nerve) return 'guard';
      return rng() < 0.5 ? 'guard' : 'draw';
    }
    // They are counting. Buried shot stone behind their guard is a
    // freeze or a draw around; an open one gets hit, harder with nerve.
    var shotD = dist(shot.x, shot.y, SHEET.cx, SHEET.teeY);
    var buried = shotD < SHEET.rings[2] && theirGuards.length > 0;
    if (buried && !lastStones) return rng() < 0.55 ? 'freeze' : 'draw';
    if (theirGuards.length && thrown < C.MATCH.freeGuardStones) {
      // Their guard is protected by the five-rock rule: go around it.
      return rng() < 0.5 ? 'draw' : 'freeze';
    }
    if (rng() < 0.25 + skip.nerve * 0.65) return theirGuards.length && rng() < 0.3 ? 'peel' : 'takeout';
    return 'draw';
  }

  // Candidate deliveries for a call: aim points across the house, weights
  // around the call's landmark, both turns. The search simulates each
  // one and keeps the best resulting position, with a small preference
  // for the shot that was called actually coming off.
  function candidatesFor(call) {
    var aims = [], speeds = [];
    var x;
    if (call === 'guard') {
      for (x = -70; x <= 70; x += 14) aims.push(SHEET.cx + x);
      speeds = [192, 198, 204, 210, 216];
    } else if (call === 'draw' || call === 'freeze') {
      for (x = -110; x <= 110; x += 11) aims.push(SHEET.cx + x);
      speeds = [216, 222, 228, 234, 240, 247];
    } else if (call === 'takeout') {
      for (x = -90; x <= 90; x += 10) aims.push(SHEET.cx + x);
      speeds = [292, 312, 332, 356, 384];
    } else { // peel
      for (x = -80; x <= 80; x += 10) aims.push(SHEET.cx + x);
      speeds = [330, 356, 384, 414];
    }
    return { aims: aims, speeds: speeds };
  }

  function callBonus(call, before, after, team) {
    var shotBefore = P.shotStone(before);
    var shotAfter = P.shotStone(after);
    var bonus = 0;
    if (call === 'guard') {
      var guards = after.filter(function (s) { return s.team === team && P.inFreeGuardZone(s); });
      if (guards.length) bonus += 0.8;
    }
    if ((call === 'takeout' || call === 'peel') && shotBefore && shotBefore.team !== team) {
      var stillThere = after.some(function (s) { return s.id === shotBefore.id && s.inPlay && P.inHouse(s); });
      if (!stillThere) bonus += 1.4;
      if (shotAfter && shotAfter.team === team) bonus += 0.8;  // hit and roll to shot
    }
    if (call === 'freeze' && shotBefore) {
      var frozen = after.some(function (s) {
        return s.team === team && s.inPlay &&
          dist(s.x, s.y, shotBefore.x, shotBefore.y) < SHEET.stoneR * 2.6 && P.inHouse(s);
      });
      if (frozen) bonus += 1.1;
    }
    if (call === 'draw' && shotAfter && shotAfter.team === team) bonus += 0.9;
    return bonus;
  }

  // Plan and "throw" the AI's stone: returns the delivery to animate,
  // with the skip's error folded in, plus her sweeping plan.
  function planShot(state, skip, rng) {
    var team = state.turn;
    var call = callShot(state, skip, rng);
    var cand = candidatesFor(call);
    var stonesLeft = (C.MATCH.stonesPerEnd - state.thrown[team]) +
      (C.MATCH.stonesPerEnd - state.thrown[1 - team]);
    var best = null;

    [1, -1].forEach(function (spin) {
      cand.aims.forEach(function (aimX) {
        cand.speeds.forEach(function (speed) {
          var sim = P.simulateShot(state.stones, state.ice, state.wear, team, aimX, speed, spin, null);
          var value = evaluatePosition(sim.stones, team, state.hammer, stonesLeft) +
            callBonus(call, state.stones, sim.stones, team);
          // A stone thrown through the house for nothing is a wasted rock.
          if (!sim.shot.inPlay && (call === 'draw' || call === 'guard' || call === 'freeze')) value -= 1.6;
          if (!best || value > best.value) {
            best = { value: value, aimX: aimX, speed: speed, spin: spin, call: call };
          }
        });
      });
    });

    // Fold in the skip's hands: line error in px, weight error in px/s,
    // both scaled by her level. Ines barely misses; Mabel sprays a bit.
    function gauss() { return (rng() + rng() + rng() - 1.5) / 1.5; }
    best.aimX += gauss() * 17 * skip.error;
    best.speed += gauss() * 9.5 * skip.error;
    best.speed = clamp(best.speed, C.SPEED_MIN, C.SPEED_MAX);
    // Her sweepers judge weight: they sweep a draw that is dying and
    // leave a heavy one alone, better the higher her level.
    best.sweepPlan = {
      belowSpeed: 120 + skip.sweep * 70,
      fromY: SHEET.hogFarY + 90,
      quality: skip.sweep,
    };
    return best;
  }

  // The call the game suggests to the human skip, using the same reading
  // of the house (a decent club skip's advice, not the perfect line).
  function suggestCall(state, rng) {
    var clubSkip = { nerve: 0.55 };
    return callShot(state, clubSkip, rng || Math.random);
  }

  global.PPCAI = {
    evaluatePosition: evaluatePosition, callShot: callShot,
    planShot: planShot, suggestCall: suggestCall,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.PPCAI;
})(typeof window !== 'undefined' ? window : globalThis);
