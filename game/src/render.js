// Pebble & Pine Curling — all canvas drawing. The sheet is seen from
// above between two clubhouse rails: scoreboard and shot log on the
// left, the skip's shot-calling panel on the right, end, hammer and
// score across the top. Ice, rings, granite and sweepers are drawn
// with code; there are no image assets. Drawing also registers the
// frame's clickable buttons for main.js to hit-test.

(function (global) {
  'use strict';
  var C = global.PPC, P = global.PPCPhysics;
  var SHEET = C.SHEET, TEAMS = C.TEAMS, clamp = C.clamp, dist = C.dist;

  var SERIF = 'Georgia, "Times New Roman", serif';
  var SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

  // Deterministic pebble speckle so the ice does not shimmer.
  var pebble = [];
  (function () {
    var rng = C.makeRng(20261228);
    for (var i = 0; i < 2600; i++) {
      pebble.push({
        x: SHEET.x0 + rng() * (SHEET.x1 - SHEET.x0),
        y: SHEET.y0 + rng() * (SHEET.y1 - SHEET.y0),
        r: 0.6 + rng() * 1.5, a: 0.05 + rng() * 0.13,
      });
    }
  })();

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function panel(ctx, x, y, w, h) {
    rr(ctx, x, y, w, h, 14);
    ctx.fillStyle = 'rgba(24,34,44,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,190,150,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function text(ctx, str, x, y, size, color, align, font, weight) {
    ctx.font = (weight || '') + ' ' + size + 'px ' + (font || SANS);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function button(state, ctx, x, y, w, h, id, label, opts) {
    opts = opts || {};
    var hover = state.hover && state.hover.x >= x && state.hover.x <= x + w &&
      state.hover.y >= y && state.hover.y <= y + h;
    rr(ctx, x, y, w, h, 9);
    ctx.fillStyle = opts.active ? '#b98a3e' : hover && !opts.disabled ? '#3d556b' : '#2c3f52';
    if (opts.primary) ctx.fillStyle = hover ? '#d64533' : '#c63b2e';
    if (opts.disabled) ctx.fillStyle = '#22303f';
    ctx.fill();
    ctx.strokeStyle = opts.active ? '#e8c98a' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = opts.active ? 2 : 1;
    ctx.stroke();
    text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 15,
      opts.disabled ? '#7d8b99' : '#f4ead8', 'center', SANS, '600');
    if (!opts.disabled) state.buttons.push({ x: x, y: y, w: w, h: h, id: id });
    return hover;
  }

  // ---- the rink -------------------------------------------------------

  function drawBackdrop(ctx) {
    var g = ctx.createLinearGradient(0, 0, 0, 720);
    g.addColorStop(0, '#17242f');
    g.addColorStop(0.55, '#1d2f3d');
    g.addColorStop(1, '#131e28');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1280, 720);
    // Pine boards around the sheet.
    ctx.fillStyle = '#4a3826';
    rr(ctx, SHEET.x0 - 18, SHEET.y0 - 14, SHEET.x1 - SHEET.x0 + 36, SHEET.y1 - SHEET.y0 + 28, 16);
    ctx.fill();
    ctx.fillStyle = '#5a4530';
    rr(ctx, SHEET.x0 - 12, SHEET.y0 - 8, SHEET.x1 - SHEET.x0 + 24, SHEET.y1 - SHEET.y0 + 16, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    for (var y = SHEET.y0; y < SHEET.y1; y += 46) {
      ctx.beginPath(); ctx.moveTo(SHEET.x0 - 12, y); ctx.lineTo(SHEET.x1 + 12, y); ctx.stroke();
    }
  }

  function drawIce(ctx, state) {
    var g = ctx.createLinearGradient(SHEET.x0, 0, SHEET.x1, 0);
    g.addColorStop(0, '#cfe0ea');
    g.addColorStop(0.5, '#eef5f9');
    g.addColorStop(1, '#c9dae6');
    ctx.fillStyle = g;
    ctx.fillRect(SHEET.x0, SHEET.y0, SHEET.x1 - SHEET.x0, SHEET.y1 - SHEET.y0);

    // Frost lying where the ice report says it lies.
    if (state.ice.frost === 'wings') {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(SHEET.x0, SHEET.y0, 52, SHEET.y1 - SHEET.y0);
      ctx.fillRect(SHEET.x1 - 52, SHEET.y0, 52, SHEET.y1 - SHEET.y0);
    } else if (state.ice.frost === 'centre') {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(SHEET.cx - 58, SHEET.y0, 116, SHEET.y1 - SHEET.y0);
    }

    // Polished lanes where the sweepers have been working this end.
    if (state.wear) {
      ctx.fillStyle = 'rgba(160,195,220,0.35)';
      for (var k in state.wear) {
        var parts = k.split(':');
        ctx.fillRect(+parts[0] * 34, +parts[1] * 34, 34, 34);
      }
    }

    ctx.fillStyle = '#ffffff';
    pebble.forEach(function (p) {
      ctx.globalAlpha = p.a;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // The house: 12-foot blue, 8-foot white, 4-foot red, button.
    var ringColors = ['#2e5fa3', '#f4f8fb', '#c63b2e', '#f4f8fb'];
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(SHEET.cx, SHEET.teeY, SHEET.rings[i], 0, 6.2832);
      ctx.fillStyle = ringColors[i];
      ctx.globalAlpha = i === 1 || i === 3 ? 0.92 : 0.82;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(30,50,70,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(SHEET.cx, SHEET.teeY, 4, 0, 6.2832);
    ctx.fillStyle = '#2e5fa3'; ctx.fill();

    // Lines: centre, tee, back, both hog lines.
    ctx.strokeStyle = 'rgba(46,95,163,0.55)';
    ctx.lineWidth = 2;
    line(ctx, SHEET.cx, SHEET.y0, SHEET.cx, SHEET.y1);
    line(ctx, SHEET.x0, SHEET.teeY, SHEET.x1, SHEET.teeY);
    ctx.strokeStyle = 'rgba(198,59,46,0.75)';
    ctx.lineWidth = 4;
    line(ctx, SHEET.x0, SHEET.hogFarY, SHEET.x1, SHEET.hogFarY);
    line(ctx, SHEET.x0, SHEET.hogNearY, SHEET.x1, SHEET.hogNearY);
    ctx.strokeStyle = 'rgba(30,50,70,0.5)';
    ctx.lineWidth = 2;
    line(ctx, SHEET.x0, SHEET.backY, SHEET.x1, SHEET.backY);
    text(ctx, 'HOG', SHEET.x0 + 22, SHEET.hogFarY - 11, 10, 'rgba(160,40,28,0.8)', 'center', SANS, '700');
    text(ctx, 'FREE GUARD ZONE', SHEET.cx, (SHEET.hogFarY + SHEET.teeY) / 2 + 52, 10,
      'rgba(40,70,100,0.45)', 'center', SANS, '700');

    // The hack.
    ctx.fillStyle = '#33475c';
    rr(ctx, SHEET.cx - 26, SHEET.hackY + 8, 52, 12, 5); ctx.fill();
    ctx.fillStyle = '#22303f';
    rr(ctx, SHEET.cx - 20, SHEET.hackY + 2, 14, 10, 3); ctx.fill();
    rr(ctx, SHEET.cx + 6, SHEET.hackY + 2, 14, 10, 3); ctx.fill();
  }

  function line(ctx, x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function drawBrushTrail(ctx, stone) {
    if (!stone.trail || stone.trail.length < 2) return;
    ctx.lineCap = 'round';
    for (var i = 1; i < stone.trail.length; i++) {
      var a = stone.trail[i - 1], b = stone.trail[i];
      var fade = i / stone.trail.length;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.16 + fade * 0.5) + ')';
      ctx.lineWidth = 15 * fade + 3;
      line(ctx, a.x - 9, a.y, b.x - 9, b.y);
      line(ctx, a.x + 9, a.y, b.x + 9, b.y);
    }
    ctx.lineCap = 'butt';
  }

  function drawStone(ctx, s, highlight) {
    if (!s.inPlay) return;
    var team = TEAMS[s.team];
    // Shadow, then granite body with a polished running band.
    ctx.beginPath();
    ctx.ellipse(s.x + 3, s.y + 5, SHEET.stoneR, SHEET.stoneR * 0.92, 0, 0, 6.2832);
    ctx.fillStyle = 'rgba(25,45,65,0.35)';
    ctx.fill();
    var g = ctx.createRadialGradient(s.x - 5, s.y - 6, 3, s.x, s.y, SHEET.stoneR);
    g.addColorStop(0, '#8d99a4');
    g.addColorStop(0.65, '#5d6873');
    g.addColorStop(1, '#3c454f');
    ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR, 0, 6.2832);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(20,30,40,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR - 3.5, 0, 6.2832);
    ctx.strokeStyle = 'rgba(230,238,244,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    // Team colour band and the handle, turned by the stone's rotation.
    ctx.beginPath(); ctx.arc(s.x, s.y, 9.5, 0, 6.2832);
    ctx.fillStyle = team.color; ctx.fill();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = team.handle;
    rr(ctx, -8, -2.6, 16, 5.2, 2.6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(6.5, 0, 1.8, 0, 6.2832); ctx.fill();
    ctx.restore();
    if (highlight) {
      ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR + 5, 0, 6.2832);
      ctx.strokeStyle = 'rgba(232,201,138,0.95)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // Two sweepers working the brush in front of the moving stone.
  function drawSweepers(ctx, state, t) {
    var s = state.slidingStone;
    if (!s || !s.moving) return;
    var team = TEAMS[s.team];
    var effort = state.sweeping ? 1 : 0.25;
    [-1, 1].forEach(function (side, idx) {
      var phase = t * (state.sweeping ? 13 : 5) + idx * 2.1;
      var bob = Math.sin(phase) * 3 * effort;
      var x = s.x + side * 30 + Math.sin(phase) * 4 * effort;
      var y = s.y - 26 + bob;
      // Legs in stride.
      ctx.strokeStyle = '#26313d'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
      line(ctx, x, y + 12, x - 6 + Math.sin(phase) * 5, y + 26);
      line(ctx, x, y + 12, x + 6 - Math.sin(phase) * 5, y + 26);
      // Jacket in team colours, head, cap.
      ctx.strokeStyle = team.color; ctx.lineWidth = 8;
      line(ctx, x, y - 6, x + side * 3, y + 12);
      ctx.beginPath(); ctx.arc(x, y - 13, 6.5, 0, 6.2832);
      ctx.fillStyle = '#e8b98f'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y - 15, 6.5, Math.PI, 6.2832);
      ctx.fillStyle = team.dark; ctx.fill();
      // Brush reaching to the ice in front of the stone.
      var bx = s.x + side * 10 + Math.sin(phase) * 7 * effort;
      var by = s.y - SHEET.stoneR - 6;
      ctx.strokeStyle = '#7a5c38'; ctx.lineWidth = 3;
      line(ctx, x + side * 3, y + 2, bx, by);
      ctx.strokeStyle = state.sweeping ? '#e8c98a' : '#b98a3e';
      ctx.lineWidth = 5;
      line(ctx, bx - 8, by, bx + 8, by);
      ctx.lineCap = 'butt';
    });
    if (state.sweeping) {
      text(ctx, 'SWEEP!', s.x, s.y - 58, 17, '#8e2418', 'center', SANS, '800');
    }
  }

  // ---- top bar: end, hammer, score -----------------------------------

  function drawTopBar(ctx, state) {
    ctx.fillStyle = 'rgba(16,24,32,0.95)';
    ctx.fillRect(0, 0, 1280, 62);
    ctx.fillStyle = '#b98a3e';
    ctx.fillRect(0, 62, 1280, 2);
    text(ctx, 'PEBBLE & PINE', 24, 24, 21, '#f4ead8', 'left', SERIF, '700');
    text(ctx, 'C U R L I N G   C L U B', 25, 46, 10, '#c9a86a', 'left', SANS, '700');

    if (state.mode === 'challenge') {
      text(ctx, 'DRAW TO THE BUTTON', 640, 22, 19, '#f4ead8', 'center', SERIF, '700');
      text(ctx, 'Stone ' + Math.min(10, state.challenge.thrown + 1) + ' of 10 · ' +
        state.challenge.total + ' points', 640, 45, 13, '#b9c9d6', 'center');
    } else if (state.mode === 'match' || state.mode === 'over') {
      var endLabel = state.end > state.endsTotal ? 'EXTRA END' :
        'END ' + state.end + ' OF ' + state.endsTotal;
      text(ctx, endLabel, 640, 20, 17, '#f4ead8', 'center', SERIF, '700');
      // Score, with the hammer marked beside the team holding it.
      text(ctx, TEAMS[0].name, 540, 45, 14, TEAMS[0].light, 'right', SANS, '700');
      text(ctx, state.score[0] + ' — ' + state.score[1], 640, 45, 22, '#ffffff', 'center', SANS, '800');
      text(ctx, TEAMS[1].name, 740, 45, 14, TEAMS[1].light, 'left', SANS, '700');
      var hx = state.hammer === 0 ? 458 : 822;
      drawHammer(ctx, hx, 45);
      text(ctx, 'hammer', hx, 45 + 0, 1, 'rgba(0,0,0,0)', 'center');
      // Stones left this end, as pips.
      [0, 1].forEach(function (team) {
        var left = C.MATCH.stonesPerEnd - state.thrown[team];
        for (var i = 0; i < C.MATCH.stonesPerEnd; i++) {
          var x = team === 0 ? 300 + i * 17 : 982 - i * 17;
          ctx.beginPath(); ctx.arc(x, 32, 6, 0, 6.2832);
          ctx.fillStyle = i < left ? TEAMS[team].color : 'rgba(255,255,255,0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
        }
      });
    }
    text(ctx, state.muted ? 'M · sound off' : 'M · sound on', 1256, 32, 12, '#8fa5b8', 'right');
  }

  function drawHammer(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.6);
    ctx.fillStyle = '#c9a86a';
    ctx.fillRect(-2, -2, 4, 16);
    ctx.fillStyle = '#e8c98a';
    rr(ctx, -8, -10, 16, 9, 2); ctx.fill();
    ctx.restore();
  }

  // ---- left rail: scoreboard, log, ice --------------------------------

  function drawLeftRail(ctx, state) {
    panel(ctx, 16, 78, 436, 628);
    var x = 36;
    text(ctx, 'SCOREBOARD', x, 104, 13, '#c9a86a', 'left', SANS, '800');
    // Per-end table.
    var colW = 30, tableX = x + 92;
    text(ctx, TEAMS[0].name, x, 132, 13, TEAMS[0].light, 'left', SANS, '700');
    text(ctx, TEAMS[1].name, x, 156, 13, TEAMS[1].light, 'left', SANS, '700');
    for (var e = 0; e < state.endsTotal; e++) {
      var cx = tableX + e * colW + colW / 2;
      text(ctx, String(e + 1), cx, 112, 11, e + 1 === state.end ? '#e8c98a' : '#7d8b99', 'center', SANS, '700');
      var rec = state.endScores[e];
      text(ctx, rec ? String(rec[0]) : '·', cx, 132, 15, '#f4ead8', 'center', SANS, '700');
      text(ctx, rec ? String(rec[1]) : '·', cx, 156, 15, '#f4ead8', 'center', SANS, '700');
    }
    var totX = tableX + state.endsTotal * colW + 22;
    text(ctx, 'TOT', totX, 112, 11, '#c9a86a', 'center', SANS, '800');
    text(ctx, String(state.score[0]), totX, 132, 17, '#ffffff', 'center', SANS, '800');
    text(ctx, String(state.score[1]), totX, 156, 17, '#ffffff', 'center', SANS, '800');
    if (state.hammer === 0) drawHammer(ctx, x + 62, 132);
    else drawHammer(ctx, x + 62, 156);

    // Who is counting right now.
    var counting = P.scoreEnd(state.stones);
    var countLabel = counting.team === -1 ? 'House is empty' :
      TEAMS[counting.team].name + ' counting ' + counting.points +
      (counting.team === state.hammer ? ' with hammer' : ' — a steal brewing');
    text(ctx, countLabel, x, 188, 15, counting.team === -1 ? '#b9c9d6' : TEAMS[counting.team].light,
      'left', SANS, '700');

    // Shot log, newest first.
    text(ctx, 'SHOT LOG', x, 222, 13, '#c9a86a', 'left', SANS, '800');
    var log = state.log.slice(-7).reverse();
    log.forEach(function (entry, i) {
      ctx.beginPath(); ctx.arc(x + 6, 248 + i * 24, 5, 0, 6.2832);
      ctx.fillStyle = TEAMS[entry.team].color; ctx.fill();
      text(ctx, entry.text, x + 20, 248 + i * 24, 13.5, '#d7e2ec', 'left');
    });

    // Club stats for the human side.
    var st = state.stats;
    var drawPct = st.draws ? Math.round(100 * st.drawsMade / st.draws) : 0;
    var hitPct = st.hits ? Math.round(100 * st.hitsMade / st.hits) : 0;
    text(ctx, 'YOUR NUMBERS', x, 440, 13, '#c9a86a', 'left', SANS, '800');
    text(ctx, 'Draws made ' + st.drawsMade + '/' + st.draws + ' (' + drawPct + '%)', x, 466, 14, '#d7e2ec', 'left');
    text(ctx, 'Takeouts made ' + st.hitsMade + '/' + st.hits + ' (' + hitPct + '%)', x, 490, 14, '#d7e2ec', 'left');
    text(ctx, 'Ends stolen ' + st.steals + ' · blanked ' + st.blanks, x, 514, 14, '#d7e2ec', 'left');

    // The ice report.
    text(ctx, 'ICE REPORT', x, 556, 13, '#c9a86a', 'left', SANS, '800');
    text(ctx, state.ice.name, x, 582, 16, '#f4ead8', 'left', SERIF, '700');
    wrapText(ctx, state.ice.note, x, 606, 396, 13.5, '#b9c9d6', 19);
    text(ctx, 'Curl ' + Math.round(state.ice.curl * 100) + '% · speed ' +
      Math.round((2 - state.ice.friction) * 100) + '%', x, 652, 13, '#8fa5b8', 'left');
    text(ctx, state.message || '', x, 682, 13.5, '#e8c98a', 'left', SANS, '600');
  }

  function wrapText(ctx, str, x, y, maxW, size, color, lh) {
    ctx.font = size + 'px ' + SANS;
    var words = str.split(' '), lineStr = '', yy = y;
    words.forEach(function (w) {
      if (ctx.measureText(lineStr + w).width > maxW && lineStr) {
        text(ctx, lineStr, x, yy, size, color, 'left');
        lineStr = ''; yy += lh;
      }
      lineStr += w + ' ';
    });
    if (lineStr) text(ctx, lineStr, x, yy, size, color, 'left');
    return yy;
  }

  // ---- right rail: the skip's panel -----------------------------------

  function drawRightRail(ctx, state, t) {
    panel(ctx, 828, 78, 436, 628);
    var x = 848, w = 396;
    var humanTurn = state.phase === 'aim' || state.phase === 'challengeAim';

    if (state.mode === 'challenge') {
      text(ctx, 'DRAW TO THE BUTTON', x, 106, 14, '#c9a86a', 'left', SANS, '800');
      wrapText(ctx, 'Ten stones, one button. 5 for the button, 4 in the ' +
        '4-foot, 3 in the 8-foot, 2 in the 12-foot, 1 for touching it.',
        x, 134, w, 14, '#d7e2ec', 20);
      state.challenge.scores.forEach(function (pts, i) {
        var cx = x + 20 + i * 39;
        ctx.beginPath(); ctx.arc(cx, 196, 15, 0, 6.2832);
        ctx.fillStyle = pts >= 4 ? '#b98a3e' : pts > 0 ? '#2c3f52' : '#22303f';
        ctx.fill();
        text(ctx, String(pts), cx, 197, 15, '#ffffff', 'center', SANS, '800');
      });
      text(ctx, 'Total ' + state.challenge.total + ' / 50', x, 234, 17, '#f4ead8', 'left', SANS, '800');
    } else {
      // Whose stone, and the rival skip's card.
      var turnTeam = TEAMS[state.turn];
      ctx.beginPath(); ctx.arc(x + 10, 106, 9, 0, 6.2832);
      ctx.fillStyle = turnTeam.color; ctx.fill();
      text(ctx, state.phase === 'endScore' ? 'End complete — measuring' : turnTeam.long + ' to throw', x + 28, 106, 17, '#f4ead8', 'left', SANS, '700');
      text(ctx, state.phase === 'endScore' ? 'All sixteen stones thrown' :
        'Stone ' + (state.thrown[state.turn] + 1) + ' of 8' +
        (state.hammer === state.turn ? ' · hammer' : ''), x + 28, 130, 13, '#b9c9d6', 'left');
      if (state.vsAI) {
        text(ctx, 'Skip ' + state.skip.name + ' · ' + state.skip.level, x, 158, 13.5, TEAMS[1].light, 'left', SANS, '600');
        wrapText(ctx, '"' + state.skip.line + '"', x, 180, w, 13, '#8fa5b8', 18);
      } else {
        text(ctx, 'Two players, one sheet — pass the mouse.', x, 158, 13.5, '#b9c9d6', 'left');
      }
    }

    // Called shot.
    text(ctx, 'THE CALL', x, 224, 13, '#c9a86a', 'left', SANS, '800');
    if (state.suggestedCall && humanTurn && state.mode === 'match') {
      text(ctx, 'skip suggests: ' + callName(state.suggestedCall), x + w, 224, 12.5, '#8fa5b8', 'right');
    }
    C.CALLS.forEach(function (call, i) {
      var bx = x + (i % 3) * 134, by = 240 + Math.floor(i / 3) * 44;
      button(state, ctx, bx, by, 126, 38, 'call:' + call.id, call.name, {
        active: state.call === call.id, disabled: !humanTurn, size: 14,
      });
    });
    var activeCall = C.CALLS.filter(function (c) { return c.id === state.call; })[0];
    if (activeCall) text(ctx, activeCall.blurb, x, 340, 13.5, '#b9c9d6', 'left');

    // Handle turn.
    text(ctx, 'HANDLE TURN', x, 374, 13, '#c9a86a', 'left', SANS, '800');
    button(state, ctx, x, 390, 192, 40, 'spin:-1', '↺ In-turn (Q)', {
      active: state.spin === -1, disabled: !humanTurn,
    });
    button(state, ctx, x + 204, 390, 192, 40, 'spin:1', 'Out-turn (E) ↻', {
      active: state.spin === 1, disabled: !humanTurn,
    });
    text(ctx, state.spin === 1 ? 'Bends right as it slows — aim left of the broom.' :
      'Bends left as it slows — aim right of the broom.', x, 448, 13, '#8fa5b8', 'left');

    // Weight.
    text(ctx, 'WEIGHT', x, 480, 13, '#c9a86a', 'left', SANS, '800');
    text(ctx, weightName(state.speed), x + w, 480, 14, '#e8c98a', 'right', SANS, '700');
    drawWeightSlider(state, ctx, x, 498, w, humanTurn);
    C.WEIGHTS.forEach(function (wt, wi) {
      var fx = x + (wt.speed - C.SPEED_MIN) / (C.SPEED_MAX - C.SPEED_MIN) * w;
      ctx.fillStyle = '#c9a86a';
      ctx.fillRect(fx - 1, 512, 2, 8);
      text(ctx, wt.name, fx, wi % 2 ? 544 : 530, 11, '#8fa5b8', 'center');
    });

    if (humanTurn) {
      button(state, ctx, x, 556, w, 54, 'throw', 'DELIVER THE STONE  (Space)', { primary: true, size: 17 });
      text(ctx, 'Move the mouse on the sheet to set the broom · ←/→ fine aim', x, 632, 12.5, '#8fa5b8', 'left');
      text(ctx, 'Hold mouse or Space while it slides to sweep', x, 654, 12.5, '#8fa5b8', 'left');
    } else if (state.phase === 'sliding' || state.phase === 'challengeSliding') {
      var s = state.slidingStone;
      var sp = s ? P.speedOf(s) : 0;
      text(ctx, state.sweeping ? 'SWEEPING — holding the line' : 'Hold mouse / Space to sweep',
        x, 576, 16, state.sweeping ? '#e8c98a' : '#d7e2ec', 'left', SANS, '700');
      text(ctx, 'Stone speed ' + sp.toFixed(0) + ' · swept ' + (s ? s.swept.toFixed(1) : '0.0') + 's',
        x, 604, 14, '#b9c9d6', 'left');
      if (state.splitTime) {
        text(ctx, 'Hog-to-hog split ' + state.splitTime.toFixed(2) + 's', x, 630, 14, '#b9c9d6', 'left');
      }
      // Speed bar.
      rr(ctx, x, 648, w, 12, 6); ctx.fillStyle = '#22303f'; ctx.fill();
      rr(ctx, x, 648, w * clamp(sp / 445, 0, 1), 12, 6);
      ctx.fillStyle = TEAMS[state.turn].color; ctx.fill();
    } else if (state.phase === 'ai') {
      text(ctx, state.skip.name + ' is reading the house…', x, 576, 16, '#d7e2ec', 'left', SANS, '600');
      var dots = '.'.repeat(1 + Math.floor(t * 2.4) % 3);
      text(ctx, 'calling the ' + callName(state.call) + dots, x, 604, 14, '#b9c9d6', 'left');
    }
    button(state, ctx, x, 676, 120, 30, 'menu', 'Clubhouse', { size: 13 });
    button(state, ctx, x + w - 120, 676, 120, 30, 'mute', state.muted ? 'Sound off' : 'Sound on', { size: 13 });
  }

  function callName(id) {
    var c = C.CALLS.filter(function (k) { return k.id === id; })[0];
    return c ? c.name : id;
  }

  function weightName(speed) {
    var best = C.WEIGHTS[0], bestD = Infinity;
    C.WEIGHTS.forEach(function (w) {
      var d = Math.abs(w.speed - speed);
      if (d < bestD) { bestD = d; best = w; }
    });
    if (speed > 380) return 'Peel-plus';
    return best.name + ' weight';
  }

  function drawWeightSlider(state, ctx, x, y, w, enabled) {
    rr(ctx, x, y, w, 14, 7);
    var g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#2e5fa3'); g.addColorStop(0.45, '#3f8f5f');
    g.addColorStop(0.75, '#b98a3e'); g.addColorStop(1, '#c63b2e');
    ctx.fillStyle = enabled ? g : '#33475c';
    ctx.fill();
    var fx = x + (state.speed - C.SPEED_MIN) / (C.SPEED_MAX - C.SPEED_MIN) * w;
    ctx.beginPath(); ctx.arc(fx, y + 7, 13, 0, 6.2832);
    ctx.fillStyle = '#f4ead8'; ctx.fill();
    ctx.strokeStyle = '#8e6a2e'; ctx.lineWidth = 2.5; ctx.stroke();
    state.slider = { x: x, y: y - 8, w: w, h: 30 };
  }

  // ---- aim guide --------------------------------------------------------

  function drawAim(ctx, state) {
    if (state.phase !== 'aim' && state.phase !== 'challengeAim') return;
    // The skip's broom on the tee line.
    ctx.strokeStyle = '#7a5c38'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    line(ctx, state.aimX, SHEET.teeY - 34, state.aimX, SHEET.teeY + 6);
    ctx.strokeStyle = '#e8c98a'; ctx.lineWidth = 7;
    line(ctx, state.aimX - 13, SHEET.teeY + 8, state.aimX + 13, SHEET.teeY + 8);
    ctx.lineCap = 'butt';
    text(ctx, 'BROOM', state.aimX, SHEET.teeY - 46, 10, 'rgba(90,60,20,0.85)', 'center', SANS, '800');

    // Predicted path from the real physics, fading where certainty ends.
    if (state.preview && state.preview.path.length > 1) {
      var path = state.preview.path;
      for (var i = 1; i < path.length; i++) {
        var fade = 1 - i / path.length;
        ctx.strokeStyle = 'rgba(198,59,46,' + (0.15 + fade * 0.65) + ')';
        ctx.lineWidth = 3;
        ctx.setLineDash([2, 7]);
        line(ctx, path[i - 1].x, path[i - 1].y, path[i].x, path[i].y);
      }
      ctx.setLineDash([]);
      var stop = path[path.length - 1];
      ctx.beginPath(); ctx.arc(stop.x, stop.y, SHEET.stoneR, 0, 6.2832);
      ctx.strokeStyle = 'rgba(198,59,46,0.75)'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    // The stone in the hack, ready.
    drawStone(ctx, {
      x: SHEET.cx, y: SHEET.hackY - 26, team: state.turn,
      angle: state.spin * 0.5, inPlay: true, trail: [],
    }, true);
  }

  // ---- overlays ---------------------------------------------------------

  function drawMenu(ctx, state) {
    ctx.fillStyle = 'rgba(10,16,22,0.82)';
    ctx.fillRect(0, 62, 1280, 658);
    panel(ctx, 240, 92, 800, 596);
    text(ctx, 'PEBBLE & PINE', 640, 142, 46, '#f4ead8', 'center', SERIF, '700');
    text(ctx, 'C U R L I N G   C L U B', 640, 178, 14, '#c9a86a', 'center', SANS, '800');
    text(ctx, 'Real curl, real sweeping, hammer and steals — against a skip who reads the house.',
      640, 208, 15, '#b9c9d6', 'center');

    text(ctx, 'MATCH', 300, 248, 13, '#c9a86a', 'left', SANS, '800');
    button(state, ctx, 300, 264, 220, 44, 'mode:ai', 'Vs rival skip', { active: state.menu.mode === 'ai' });
    button(state, ctx, 532, 264, 220, 44, 'mode:2p', 'Two players', { active: state.menu.mode === '2p' });
    button(state, ctx, 764, 264, 216, 44, 'mode:challenge', 'Draw to button', { active: state.menu.mode === 'challenge' });

    if (state.menu.mode === 'ai') {
      C.SKIPS.forEach(function (skip, i) {
        var bx = 300 + i * 232;
        var active = state.menu.skipIdx === i;
        rr(ctx, bx, 330, 216, 128, 12);
        ctx.fillStyle = active ? '#33506b' : '#22303f'; ctx.fill();
        ctx.strokeStyle = active ? '#e8c98a' : 'rgba(255,255,255,0.18)';
        ctx.lineWidth = active ? 2.5 : 1; ctx.stroke();
        text(ctx, skip.name, bx + 108, 356, 18, '#f4ead8', 'center', SERIF, '700');
        text(ctx, skip.level.toUpperCase(), bx + 108, 380, 11, '#c9a86a', 'center', SANS, '800');
        wrapCentered(ctx, skip.style, bx + 108, 406, 192, 12.5, '#b9c9d6', 17);
        state.buttons.push({ x: bx, y: 330, w: 216, h: 128, id: 'skip:' + i });
      });
    } else if (state.menu.mode === '2p') {
      text(ctx, 'Pine throws red, Slate throws blue. Alternate stones, pass the mouse,',
        640, 366, 15, '#d7e2ec', 'center');
      text(ctx, 'and argue about the measure like proper curlers.', 640, 392, 15, '#d7e2ec', 'center');
    } else {
      text(ctx, 'Ten draws at the button, scored by the ring you finish in.',
        640, 366, 15, '#d7e2ec', 'center');
      text(ctx, '45+ is club-champion form. Sweeping is your friend.', 640, 392, 15, '#d7e2ec', 'center');
    }

    if (state.menu.mode !== 'challenge') {
      text(ctx, 'ENDS', 300, 492, 13, '#c9a86a', 'left', SANS, '800');
      C.MATCH.endsChoices.forEach(function (n, i) {
        button(state, ctx, 300 + i * 104, 508, 92, 40, 'ends:' + n, n + ' ends',
          { active: state.menu.ends === n });
      });
      text(ctx, 'Ice: ' + state.ice.name, 980, 528, 14, '#b9c9d6', 'right');
    }
    button(state, ctx, 470, 572, 340, 58, 'start', 'TAKE THE ICE', { primary: true, size: 19 });
    text(ctx, 'Aim with the mouse · Q/E handle turn · Space deliver & sweep · M mute',
      640, 656, 13, '#8fa5b8', 'center');
  }

  function wrapCentered(ctx, str, cx, y, maxW, size, color, lh) {
    ctx.font = size + 'px ' + SANS;
    var words = str.split(' '), lineStr = '', yy = y;
    words.forEach(function (w) {
      if (ctx.measureText(lineStr + w).width > maxW && lineStr) {
        text(ctx, lineStr.trim(), cx, yy, size, color, 'center');
        lineStr = ''; yy += lh;
      }
      lineStr += w + ' ';
    });
    if (lineStr) text(ctx, lineStr.trim(), cx, yy, size, color, 'center');
  }

  function drawEndScore(ctx, state) {
    var result = state.endResult;
    if (!result) return;
    // Caliper lines from the button to every counting stone.
    result.counting.forEach(function (s) {
      ctx.strokeStyle = 'rgba(185,138,62,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      line(ctx, SHEET.cx, SHEET.teeY, s.x, s.y);
      ctx.setLineDash([]);
      drawStone(ctx, s, true);
    });
    panel(ctx, 452, 452, 376, 168);
    var title = result.team === -1 ? 'Blank end' :
      TEAMS[result.team].long + ' score ' + result.points;
    text(ctx, title, 640, 492, 26, '#f4ead8', 'center', SERIF, '700');
    var sub = result.team === -1 ? 'Hammer stays where it is.' :
      result.team === state.hammerBeforeScore ? 'With hammer, as drawn up.' : 'A steal — no hammer needed.';
    text(ctx, sub, 640, 524, 14.5, '#b9c9d6', 'center');
    text(ctx, 'Match: ' + TEAMS[0].name + ' ' + state.score[0] + ' — ' + state.score[1] + ' ' + TEAMS[1].name,
      640, 550, 15, '#e8c98a', 'center', SANS, '700');
    button(state, ctx, 540, 566, 200, 42, 'nextEnd',
      state.matchOver ? 'Final result' : 'Next end', { primary: true });
  }

  function drawMatchEnd(ctx, state) {
    ctx.fillStyle = 'rgba(10,16,22,0.78)';
    ctx.fillRect(0, 62, 1280, 658);
    panel(ctx, 340, 150, 600, 430);
    var winner = state.score[0] === state.score[1] ? -1 :
      state.score[0] > state.score[1] ? 0 : 1;
    if (state.mode === 'challenge') {
      text(ctx, 'DRAW TO THE BUTTON', 640, 206, 30, '#f4ead8', 'center', SERIF, '700');
      text(ctx, state.challenge.total + ' / 50', 640, 262, 54, '#e8c98a', 'center', SANS, '800');
      var grade = state.challenge.total >= 45 ? 'Club champion form.' :
        state.challenge.total >= 36 ? 'A skip would take that.' :
        state.challenge.total >= 26 ? 'Solid club curling.' :
        state.challenge.total >= 16 ? 'The ice was unkind.' : 'The pebble wins this round.';
      text(ctx, grade, 640, 316, 17, '#d7e2ec', 'center');
    } else {
      text(ctx, winner === -1 ? 'Honours even' : TEAMS[winner].long + ' take it',
        640, 206, 34, '#f4ead8', 'center', SERIF, '700');
      text(ctx, state.score[0] + ' — ' + state.score[1], 640, 266, 56, '#e8c98a', 'center', SANS, '800');
      text(ctx, TEAMS[0].name + '        ' + TEAMS[1].name, 640, 312, 14, '#b9c9d6', 'center', SANS, '700');
      var st = state.stats;
      text(ctx, 'Your draws ' + st.drawsMade + '/' + st.draws + ' · takeouts ' +
        st.hitsMade + '/' + st.hits + ' · steals ' + st.steals, 640, 356, 15, '#d7e2ec', 'center');
      if (state.vsAI) {
        text(ctx, '"' + (winner === 0 ? 'Well played. The valley will hear of this.' :
          'The sheet remembers. Come back Thursday.') + '" — ' + state.skip.name,
          640, 392, 14.5, '#8fa5b8', 'center');
      }
    }
    button(state, ctx, 440, 448, 190, 50, 'again', 'Play again', { primary: true });
    button(state, ctx, 650, 448, 190, 50, 'menu', 'Clubhouse', {});
  }

  // ---- frame ------------------------------------------------------------

  function draw(ctx, state, t) {
    state.buttons = [];
    drawBackdrop(ctx);
    drawIce(ctx, state);
    state.stones.forEach(function (s) { drawBrushTrail(ctx, s); });
    if (state.slidingStone) drawBrushTrail(ctx, state.slidingStone);
    drawAim(ctx, state);
    state.stones.forEach(function (s) { drawStone(ctx, s, false); });
    drawSweepers(ctx, state, t);
    drawTopBar(ctx, state);
    if (state.mode !== 'menu') {
      drawLeftRail(ctx, state);
      drawRightRail(ctx, state, t);
    }
    if (state.phase === 'endScore') drawEndScore(ctx, state);
    if (state.phase === 'menu') drawMenu(ctx, state);
    if (state.phase === 'matchEnd') drawMatchEnd(ctx, state);
  }

  global.PPCRender = { draw: draw, weightName: weightName, callName: callName };
})(typeof window !== 'undefined' ? window : globalThis);
