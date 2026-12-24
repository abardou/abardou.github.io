/*
 * Docta Ignorantia: widgets for "Uncertainty in reinforcement learning", part 2 (what the agent does not know).
 * Requires core.js and rl.js. ES5 only: the Docker build minifies JS with uglifier.
 */
(function (root) {
  "use strict";

  var DI = root.DI, RL = DI.rl, UI = RL.ui, TAU = 2 * Math.PI;

  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }
  function alpha(hex, a) { var c = DI.hexToRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
  function gold() { return DI.isDark() ? "#d9a92e" : "#c58f0e"; }
  var SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  function pow10(e) { return e === 0 ? "1" : e === 1 ? "10" : "10" + String(e).split("").map(function (c) { return SUP[c]; }).join(""); }

  /* 4. The greedy agent locks in: a two-armed bandit ------------------------------------------
   * Arm means 0.5 and 0, Gaussian rewards with sd sigma (known to the agents, prior N(0, 1) on the means).
   * Each panel draws the cumulative regret of many runs of one agent; the dark line is their mean.
   */
  DI.mount("rl-lockin", function (body, host) {
    var MUS = [0.5, 0], T = 1000, NRUN = 300, NDRAW = 80, GAP = 0.5, SIGS = [0.25, 0.5, 0.75, 1, 1.5, 2];
    var AGENTS = [
      { kind: "greedy", name: "Greedy", color: function (C) { return C.ink; } },
      { kind: "eps", name: "Dithering (random action 10% of the time)", color: function (C) { return C.muted; } },
      { kind: "ucb", name: "Optimism", color: function (C) { return C.base; } },
      { kind: "ts", name: "Posterior sampling", color: function (C) { return C.max; } }
    ];
    var st = { si: 3, seed: 1, t: T }, cache = {};

    var bar = DI.toolbar(body);
    DI.slider(bar, "Aleatoric noise {σ}", { min: 0, max: SIGS.length - 1, step: 1, value: st.si, format: function (v) { return SIGS[v].toFixed(2); } },
      function (v) { st.si = v; st.t = T; draw(); });
    var actions = DI.el("div", "di-actions", bar);
    DI.button(actions, "New runs", function () { st.seed++; cache = {}; replay(); }, true);

    var quad = DI.el("div", "di-quad", body);
    AGENTS.forEach(function (A) {
      var col = DI.el("div", null, quad), t = DI.el("div", "di-panel-title", col);
      A.key = DI.el("i", "di-key", t);
      t.appendChild(document.createTextNode(A.name));
      A.canvas = DI.canvas(col, 2.3);
      A.canvas.setAttribute("aria-label", A.name + ": the cumulative regret of " + NDRAW + " runs over " + T + " steps");
      A.read = DI.el("div", "di-readout", col);
    });
    var chart = UI.chart(body, "Mean regret after 1000 steps", "Mean cumulative regret of each agent after 1000 steps, over " + NRUN + " runs", "di-gap-top");

    function runs() {
      var key = st.si + ":" + st.seed;
      if (!cache[key]) {
        var out = {};
        AGENTS.forEach(function (A, ai) {
          var paths = [], mean = new Float64Array(T), locked = 0;
          for (var r = 0; r < NRUN; r++) {
            var p = RL.bandit(MUS, SIGS[st.si], A.kind, T, st.seed * 100003 + r * 7 + ai, 0.1);
            if (r < NDRAW) paths.push(p);
            for (var t = 0; t < T; t++) mean[t] += p[t] / NRUN;
            // locked in: the worse arm was pulled in most of the last half of the run
            if (p[T - 1] - p[T / 2 - 1] > GAP * T / 4) locked++;
          }
          out[A.kind] = { paths: paths, mean: mean, locked: locked / NRUN };
        });
        cache[key] = out;
      }
      return cache[key];
    }

    function drawPanel(A, R) {
      var C = DI.colors(), f = DI.fit(A.canvas), ctx = f.ctx, col = A.color(C), m = { l: 34, r: 8, t: 8, b: 22 };
      var sx = lin(0, T, m.l, f.w - m.r), sy = lin(0, GAP * T, f.h - m.b, m.t), upto = Math.max(2, Math.min(T, Math.round(st.t)));
      ctx.clearRect(0, 0, f.w, f.h);
      ctx.save();
      ctx.font = "11px Roboto, sans-serif"; ctx.fillStyle = C.muted; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
      [0, 250, 500].forEach(function (v) {
        ctx.beginPath(); ctx.moveTo(m.l, sy(v)); ctx.lineTo(f.w - m.r, sy(v)); ctx.stroke();
        ctx.fillText(String(v), m.l - 5, sy(v));
      });
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      [0, 500, 1000].forEach(function (v) { ctx.textAlign = v === 1000 ? "right" : "center"; ctx.fillText(String(v), v === 1000 ? f.w - m.r : sx(v), f.h - 6); });
      ctx.restore();
      var rgb = DI.hexToRgb(col), step = Math.max(1, Math.floor(T / 250));
      ctx.save();
      ctx.lineWidth = 1; ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0.22)";
      R.paths.forEach(function (p) {
        ctx.beginPath();
        for (var t = 0; t < upto; t += step) { if (t) ctx.lineTo(sx(t + 1), sy(p[t])); else ctx.moveTo(sx(1), sy(p[0])); }
        ctx.lineTo(sx(upto), sy(p[upto - 1]));
        ctx.stroke();
      });
      ctx.restore();
      ctx.save();
      ctx.lineWidth = 2.5; ctx.strokeStyle = col; ctx.lineJoin = "round";
      ctx.beginPath();
      for (var t = 0; t < upto; t += step) { if (t) ctx.lineTo(sx(t + 1), sy(R.mean[t])); else ctx.moveTo(sx(1), sy(R.mean[0])); }
      ctx.lineTo(sx(upto), sy(R.mean[upto - 1]));
      ctx.stroke();
      ctx.restore();
      DI.dot(ctx, sx(upto), sy(R.mean[upto - 1]), 3.5, col, C.surface);
      DI.label(ctx, Math.min(f.w - m.r - 2, sx(upto) - 6), sy(R.mean[upto - 1]) - 9, R.mean[upto - 1].toFixed(0), C, { align: "right", size: 12, color: col });
      // the share of runs that locked in: they all end on the same line, so say how many they are
      if (R.locked >= 0.01 && upto > T / 3) {
        var lockedEnd = R.paths.filter(function (p) { return p[T - 1] - p[T / 2 - 1] > GAP * T / 4; }).map(function (p) { return p[upto - 1]; });
        if (lockedEnd.length) {
          // along the locked line, above it, where the panel is empty
          var tl = Math.round(upto * 0.62), yl = Math.max.apply(null, R.paths.filter(function (p) { return p[T - 1] - p[T / 2 - 1] > GAP * T / 4; }).map(function (p) { return p[tl - 1]; }));
          DI.label(ctx, sx(tl) - 10, sy(yl) - 6, Math.round(100 * R.locked) + "% of runs locked in", C, { align: "right", size: 11, color: col, weight: "500" });
          DI.label(ctx, sx(upto) - 4, sy(0) - 7, Math.round(100 * (1 - R.locked)) + "% of runs", C, { align: "right", size: 11, color: col, weight: "500" });
        }
      }
      A.key.style.background = col;
      A.read.textContent = st.t >= T ? "Mean regret " + R.mean[T - 1].toFixed(0) + "; locked on the worse arm in " + Math.round(100 * R.locked) + "% of the runs" : "Step " + upto;
    }

    function drawChart(all) {
      var C = DI.colors(), H = 150, W = chart.frame(H), s = chart.svg, M = { l: 132, r: 70, t: 8, b: 22 };
      var vmax = 0;
      AGENTS.forEach(function (A) { vmax = Math.max(vmax, all[A.kind].mean[T - 1]); });
      var sx = lin(0, vmax * 1.05, M.l, W - M.r), bh = (H - M.t - M.b) / AGENTS.length, g = all.greedy.mean[T - 1];
      AGENTS.forEach(function (A, i) {
        var v = all[A.kind].mean[T - 1], y = M.t + i * bh, col = A.color(C);
        UI.text(s, M.l - 8, y + bh / 2 + 4, A.name.replace(/ \(.*\)/, ""), null, "end");
        DI.svg("rect", { x: M.l, y: y + bh * 0.2, width: Math.max(1, sx(v) - M.l), height: bh * 0.6, fill: col, opacity: A.kind === "eps" ? 0.7 : 0.85, rx: 2 }, s);
        var lab = v.toFixed(0) + (A.kind === "greedy" ? "" : "   (" + (g / v).toFixed(1) + "× less)");
        UI.text(s, sx(v) + 6, y + bh / 2 + 4, lab, "di-svg-label-strong");
      });
      DI.svg("line", { x1: M.l, x2: M.l, y1: M.t, y2: H - M.b, class: "di-svg-axis" }, s);
      UI.text(s, W - M.r, H - 4, "cumulative regret", null, "end");
    }

    function draw() {
      var all = runs();
      AGENTS.forEach(function (A) { drawPanel(A, all[A.kind]); });
      drawChart(all);
    }
    var loop = UI.loop(function () { st.t += 12; AGENTS.forEach(function (A) { drawPanel(A, runs()[A.kind]); }); return st.t < T; }, function () { st.t = T; draw(); });
    function replay() {
      st.t = 2;
      if (DI.reducedMotion()) { st.t = T; draw(); return; }
      draw();
      loop.start();
    }

    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    draw();
    DI.onVisible(host, function () { if (!DI.reducedMotion()) replay(); });
  });

  /* 5. DeepSea: dithering against deep exploration ---------------------------------------- */
  DI.mount("rl-deepsea", function (body, host) {
    var LANES = [
      { kind: "random", name: "Dithering (random actions)", color: function (C) { return C.muted; } },
      { kind: "optimism", name: "Optimism", color: function (C) { return C.base; } },
      { kind: "posterior", name: "Posterior sampling", color: function (C) { return C.max; } }
    ];
    var NS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32], CAP = 60000;
    var st = { N: 10, seed: 1, row: 0, frame: 0 };

    var bar = DI.toolbar(body);
    var actions = DI.el("div", "di-actions", bar);
    var playBtn = DI.button(actions, "Run", function () { loop.running() ? pause() : play(); }, true);
    DI.button(actions, "New seeds", function () { st.seed++; reset(); play(); });
    DI.slider(bar, "Depth {N}", { min: 6, max: 20, step: 2, value: st.N, format: function (v) { return String(v); } }, function (v) { st.N = v; reset(); drawChart(); });

    var trio = DI.el("div", "di-trio", body);
    LANES.forEach(function (L) {
      var col = DI.el("div", null, trio), t = DI.el("div", "di-panel-title", col);
      L.key = DI.el("i", "di-key", t);
      t.appendChild(document.createTextNode(L.name));
      L.canvas = DI.canvas(col, 1);
      L.canvas.setAttribute("aria-label", L.name + ": the cells visited so far, darker for more visits, and the current episode");
      L.read = DI.el("div", "di-readout", col);
    });
    var chart = UI.chart(body, "Episodes until the treasure is first found", "Episodes until the treasure is first found, as a function of the depth N, on a logarithmic scale", "di-gap-top");
    var legend = UI.legend(body, LANES.map(function (L) { return { label: L.name, color: L.color, dot: true }; }));

    function reset() {
      pause();
      LANES.forEach(function (L, i) { L.ag = new RL.DeepSea(st.N, L.kind, st.seed * 31 + i * 7); L.path = null; L.shown = 0; });
      st.row = 0; st.frame = 0;
      playBtn.textContent = "Run";
      drawLanes();
    }

    // one episode for every lane that has not finished
    function episodeAll() {
      LANES.forEach(function (L) { if (!done(L)) { L.path = L.ag.episode(); } });
    }
    function done(L) { return L.ag.found > 0 || L.ag.ep >= CAP; }
    function allDone() { return LANES.every(function (L) { return done(L) && (L.kind === "random" || L.ag.found); }); }

    var loop = UI.loop(function () {
      st.frame++;
      var ep = LANES[0].ag.ep;
      if (ep < 4) {
        // slow: a row at a time
        if (st.frame % 5 === 0) {
          if (!LANES[0].path || st.row >= st.N - 1) { episodeAll(); st.row = 0; } else st.row++;
        }
      } else if (ep < 40) {
        if (st.frame % 3 === 0) { episodeAll(); st.row = st.N - 1; }
      } else {
        var t0 = Date.now();
        do { episodeAll(); } while (Date.now() - t0 < 12 && !LANES.every(done));
        st.row = st.N - 1;
      }
      drawLanes();
      return !LANES.every(done);
    }, function () { playBtn.textContent = "Run again"; });
    function play() { if (LANES.every(done)) reset(); playBtn.textContent = "Pause"; loop.start(); }
    function pause() { loop.stop(); playBtn.textContent = "Run"; }

    function drawLane(L) {
      var C = DI.colors(), f = DI.fit(L.canvas), ctx = f.ctx, N = st.N, ag = L.ag, col = L.color(C), dark = DI.isDark();
      var pad = 6, cs = (f.w - 2 * pad) / N;
      ctx.clearRect(0, 0, f.w, f.h);
      var vmax = 1;
      for (var q = 0; q < N * N; q++) vmax = Math.max(vmax, ag.visits[q]);
      var rgb = DI.hexToRgb(col);
      for (var i = 0; i < N; i++) {
        for (var j = 0; j <= i; j++) {
          var v = ag.visits[i * N + j], x = pad + j * cs, y = pad + i * cs;
          ctx.fillStyle = dark ? "#2a2b2f" : "#ffffff";
          ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          if (v > 0) {
            ctx.fillStyle = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (0.18 + 0.72 * Math.log(1 + v) / Math.log(1 + vmax)).toFixed(3) + ")";
            ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          }
        }
      }
      // the treasure
      var tx = pad + (N - 1 + 0.5) * cs, ty = pad + (N - 1 + 0.5) * cs, rr = cs * 0.32;
      ctx.save();
      ctx.beginPath();
      for (var k = 0; k < 10; k++) {
        var ang = -Math.PI / 2 + k * Math.PI / 5, rad = k % 2 ? rr * 0.45 : rr;
        ctx.lineTo(tx + rad * Math.cos(ang), ty + rad * Math.sin(ang));
      }
      ctx.closePath();
      ctx.fillStyle = ag.found ? gold() : "transparent";
      ctx.strokeStyle = gold();
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // the current episode
      if (L.path) {
        var upto = Math.min(st.row, N - 1);
        ctx.save();
        ctx.strokeStyle = C.ink; ctx.lineWidth = 1.75; ctx.lineJoin = "round"; ctx.globalAlpha = 0.8;
        ctx.beginPath();
        for (var r = 0; r <= upto; r++) {
          var px = pad + (L.path[r] + 0.5) * cs, py = pad + (r + 0.5) * cs;
          if (r) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
        DI.dot(ctx, pad + (L.path[upto] + 0.5) * cs, pad + (upto + 0.5) * cs, Math.max(2.5, cs * 0.18), C.ink, C.surface);
      }
      L.key.style.background = col;
      var exp = L.kind === "random" ? " (expected: " + Math.pow(2, N - 1).toLocaleString("en-US") + ")" : "";
      L.read.textContent = ag.found ? "Found at episode " + ag.found.toLocaleString("en-US") + exp
        : ag.ep >= CAP ? "Not found in " + CAP.toLocaleString("en-US") + " episodes" + exp
          : "Episode " + ag.ep.toLocaleString("en-US") + exp;
    }
    function drawLanes() { LANES.forEach(drawLane); }

    // the chart: random actions need 2^(N-1) episodes on average; the other two are simulated (8 seeds)
    var sim = null;
    function simulate() {
      sim = { optimism: [], posterior: [] };
      NS.forEach(function (N) {
        sim.optimism.push(RL.deepSeaFirst(N, "optimism", 1, 1e6));
        var t = 0;
        for (var s = 0; s < 8; s++) t += RL.deepSeaFirst(N, "posterior", 100 + s, 1e6);
        sim.posterior.push(t / 8);
      });
    }
    function drawChart() {
      var C = DI.colors(), H = 230, W = chart.frame(H), s = chart.svg, M = { l: 44, r: 118, t: 14, b: 34 };
      var sx = lin(4, 32, M.l, W - M.r), sy = function (v) { return lin(0, 9, H - M.b, M.t)(Math.log(v) / Math.LN10); };
      [0, 3, 6, 9].forEach(function (e) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(Math.pow(10, e)), y2: sy(Math.pow(10, e)), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(Math.pow(10, e)) + 4, pow10(e), null, "end");
      });
      [4, 8, 12, 16, 20, 24, 28, 32].forEach(function (n) { UI.text(s, sx(n), H - M.b + 16, String(n), null, "middle"); });
      UI.text(s, W - M.r, H - 3, "depth N", null, "end");
      var xg = sx(st.N);
      DI.svg("line", { x1: xg, x2: xg, y1: M.t, y2: H - M.b, class: "di-svg-guide" }, s);
      function series(vals, col, name, dy) {
        var pts = [];
        NS.forEach(function (N, i) { var v = vals(N, i); if (isFinite(v) && v <= 1e9) pts.push([sx(N), sy(Math.max(1, v))]); });
        DI.svg("path", { d: UI.path(pts), stroke: col, class: "di-svg-series" }, s);
        pts.forEach(function (p) { DI.svg("circle", { cx: p[0], cy: p[1], r: 2.6, fill: col }, s); });
        var e = pts[pts.length - 1];
        UI.text(s, e[0] + 8, e[1] + 4 + (dy || 0), name, "di-svg-label-strong").style.fill = col;
      }
      series(function (N) { return Math.pow(2, N - 1); }, C.muted, "dithering");
      if (sim) {
        series(function (N, i) { return sim.optimism[i]; }, C.base, "optimism", -6);
        series(function (N, i) { return sim.posterior[i]; }, C.max, "posterior sampling", 6);
      }
      legend();
    }

    DI.onTheme(function () { drawLanes(); drawChart(); });
    DI.onResize(function () { drawLanes(); drawChart(); });
    UI.symbolize(body);
    reset();
    drawChart();
    DI.onVisible(host, function () {
      if (!sim) { simulate(); drawChart(); }
      if (!DI.reducedMotion() && !loop.running() && LANES[0].ag.ep === 0) play();
    });
  });

  /* 6. The value of information: a signpost ---------------------------------------------------
   * A corridor of L cells on each side of the start; the treasure is at one end (50/50). A side branch of
   * length D leads to a sign showing the side. Posterior sampling (and optimism) bet on a side: each bet
   * is drawn as a walker of weight 1/2. The Bayes-optimal agent reads the sign when 2D < L.
   */
  DI.mount("rl-signpost", function (body, host) {
    var L = 7, DMAX = 7;
    var st = { D: 2, side: 1, seed: 1, t: 0 };
    var LANES = [
      { kind: "ps", name: "Posterior sampling", color: function (C) { return C.max; } },
      { kind: "bayes", name: "Bayes-optimal", color: function (C) { return C.accent; } }
    ];

    var bar = DI.toolbar(body);
    DI.slider(bar, "Distance to the sign {D}", { min: 1, max: DMAX, step: 1, value: st.D, format: function (v) { return String(v); } }, function (v) { st.D = v; plan(); drawAll(); });
    var actions = DI.el("div", "di-actions", bar);
    var runBtn = DI.button(actions, "Run", function () { start(); }, true);

    var duo = DI.el("div", "di-duo", body);
    duo.style.marginTop = "0";
    LANES.forEach(function (Ln) {
      var col = DI.el("div", null, duo), t = DI.el("div", "di-panel-title", col);
      Ln.key = DI.el("i", "di-key", t);
      t.appendChild(document.createTextNode(Ln.name));
      Ln.canvas = DI.canvas(col, 1.7);
      Ln.canvas.setAttribute("aria-label", Ln.name + ": a corridor with a chest at each end and a side branch leading to a sign");
      Ln.read = DI.el("div", "di-readout", col);
    });
    var chart = UI.chart(body, "Expected number of steps to the treasure", "Expected number of steps to the treasure as a function of the distance to the sign, for both strategies", "di-gap-top");

    // cells: the corridor (c, 0) with c in [-L, L], the branch (0, b) with b in [1, D]
    function route(bet, read) {
      var p = [[0, 0]], b, ev = {};
      function walkTo(cx) { var d = cx > p[p.length - 1][0] ? 1 : -1; while (p[p.length - 1][0] !== cx) p.push([p[p.length - 1][0] + d, 0]); }
      if (read) {
        for (b = 1; b <= st.D; b++) p.push([0, b]);
        ev[p.length - 1] = "read";
        for (b = st.D - 1; b >= 0; b--) p.push([0, b]);
        walkTo(st.side * L);
      } else {
        walkTo(bet * L);
        if (bet !== st.side) walkTo(st.side * L);
      }
      return { path: p, events: ev, w: read ? 1 : 0.5 };
    }
    function plan() {
      st.side = RL.rng(st.seed * 977 + 3)() < 0.5 ? -1 : 1;
      LANES.forEach(function (Ln) {
        Ln.reads = Ln.kind === "bayes" && 2 * st.D < L;
        Ln.walkers = Ln.reads ? [route(0, true)] : [route(-1, false), route(1, false)];
      });
      st.t = 0;
    }
    function longest() {
      var m = 0;
      LANES.forEach(function (Ln) { Ln.walkers.forEach(function (w) { m = Math.max(m, w.path.length - 1); }); });
      return m;
    }

    var loop = UI.loop(function () {
      st.t += 1 / 7;
      drawLanes();
      return st.t < longest() + 0.5;
    }, function () { runBtn.disabled = false; runBtn.textContent = "Run again"; });
    function start() {
      if (st.t > 0) { st.seed++; plan(); }
      runBtn.disabled = true;
      if (DI.reducedMotion()) { st.t = 1e3; drawLanes(); runBtn.disabled = false; return; }
      loop.start();
    }

    function drawLane(Ln) {
      // the canvas is as tall as the branch needs
      Ln.canvas._aspect = (2 * L + 1) / (st.D + 1.8);
      var C = DI.colors(), f = DI.fit(Ln.canvas), ctx = f.ctx, dark = DI.isDark(), col = Ln.color(C);
      var top = 18, cs = Math.min((f.w - 8) / (2 * L + 1), (f.h - top - 6) / (st.D + 1)), ox = f.w / 2, oy = top + cs * 0.5;
      function X(c) { return ox + c * cs; }
      function Y(b) { return oy + b * cs; }
      ctx.clearRect(0, 0, f.w, f.h);
      ctx.fillStyle = dark ? "#2a2b2f" : "#ffffff";
      var c, b, k;
      for (c = -L; c <= L; c++) ctx.fillRect(X(c) - cs / 2 + 1, Y(0) - cs / 2 + 1, cs - 2, cs - 2);
      for (b = 1; b <= st.D; b++) ctx.fillRect(X(0) - cs / 2 + 1, Y(b) - cs / 2 + 1, cs - 2, cs - 2);
      // what the walkers have seen so far
      var seen = {}, read = false;
      Ln.walkers.forEach(function (w) {
        var upto = Math.min(w.path.length - 1, Math.floor(st.t));
        for (k = 0; k <= upto; k++) { seen[w.path[k][0] + "," + w.path[k][1]] = true; if (w.events[k] === "read") read = true; }
      });
      // trails
      Ln.walkers.forEach(function (w) {
        var upto = Math.min(w.path.length - 1, Math.floor(st.t));
        ctx.save();
        ctx.strokeStyle = col; ctx.globalAlpha = 0.45 * w.w + 0.15; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.beginPath();
        for (k = 0; k <= upto; k++) { var px = X(w.path[k][0]), py = Y(w.path[k][1]); if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
        ctx.stroke();
        ctx.restore();
      });
      // chests: closed (?) until visited, then empty or with the treasure
      [-1, 1].forEach(function (sd) {
        var x = X(sd * L), y = Y(0), opened = seen[sd * L + ",0"], has = sd === st.side;
        ctx.save();
        ctx.font = "600 " + Math.round(cs * 0.5) + "px Roboto, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        if (opened && has) {
          ctx.fillStyle = gold();
          ctx.beginPath(); ctx.arc(x, y, cs * 0.34, 0, TAU); ctx.fill();
        } else {
          ctx.strokeStyle = C.muted; ctx.lineWidth = 1.5;
          ctx.strokeRect(x - cs * 0.32, y - cs * 0.26, cs * 0.64, cs * 0.52);
          ctx.fillStyle = C.muted;
          ctx.fillText(opened ? "×" : "?", x, y + 1);
        }
        ctx.restore();
      });
      // the sign: a board on a post, with an arrow once read
      var sx0 = X(0), sy0 = Y(st.D), wS = cs * 0.8, hS = cs * 0.42;
      ctx.save();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx0, sy0 + cs * 0.42); ctx.lineTo(sx0, sy0); ctx.stroke();
      ctx.fillStyle = read ? C.ink : C.muted;
      ctx.fillRect(sx0 - wS / 2, sy0 - hS, wS, hS);
      if (read) {
        var d = st.side, ay = sy0 - hS / 2;
        ctx.strokeStyle = C.surface; ctx.fillStyle = C.surface; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx0 - d * wS * 0.3, ay); ctx.lineTo(sx0 + d * wS * 0.12, ay); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx0 + d * wS * 0.34, ay); ctx.lineTo(sx0 + d * wS * 0.1, ay - hS * 0.3); ctx.lineTo(sx0 + d * wS * 0.1, ay + hS * 0.3); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = C.surface; ctx.font = "600 " + Math.round(hS * 0.8) + "px Roboto, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("?", sx0, sy0 - hS / 2 + 1);
      }
      ctx.restore();
      ctx.save();
      ctx.font = "11px Roboto, sans-serif"; ctx.fillStyle = C.muted; ctx.textAlign = "center";
      ctx.fillText("start", X(0), Y(0) - cs * 0.5 - 4);
      ctx.restore();
      // walkers; a bet is drawn with half the weight, and labelled 1/2
      Ln.walkers.forEach(function (w) {
        var n = w.path.length - 1, s0 = Math.min(n, Math.floor(st.t)), e = st.t >= n ? 0 : DI.ease(st.t - s0);
        var a = w.path[s0], bn = w.path[Math.min(n, s0 + 1)], x = X(a[0] + (bn[0] - a[0]) * e), y = Y(a[1] + (bn[1] - a[1]) * e);
        ctx.save();
        ctx.globalAlpha = w.w < 1 ? 0.75 : 1;
        DI.dot(ctx, x, y, Math.max(3.5, cs * 0.2), col, C.surface);
        ctx.restore();
        if (w.w < 1) DI.label(ctx, x, y - cs * 0.32, "½", C, { align: "center", size: 11, color: col });
      });
      Ln.key.style.background = col;
      if (Ln.reads) Ln.read.textContent = "Reads the sign, then walks to the treasure: " + (2 * st.D + L) + " steps";
      else Ln.read.textContent = (Ln.kind === "bayes" ? "The sign is too far: it bets. " : "Bets on a side: ") + L + " steps if right, " + 3 * L + " if wrong, " + 2 * L + " on average";
    }
    function drawLanes() { LANES.forEach(drawLane); }

    function drawChart() {
      var C = DI.colors(), H = 190, W = chart.frame(H), s = chart.svg, M = { l: 36, r: 130, t: 12, b: 34 };
      var sx = lin(1, DMAX, M.l, W - M.r), sy = lin(6, 2 * L + 3, H - M.b, M.t);
      [8, 12, 16].forEach(function (v) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, String(v), null, "end");
      });
      for (var d = 1; d <= DMAX; d++) UI.text(s, sx(d), H - M.b + 16, String(d), null, "middle");
      UI.text(s, W - M.r, H - 3, "distance to the sign D", null, "end");
      DI.svg("rect", { x: sx(1), y: M.t, width: sx(L / 2) - sx(1), height: H - M.b - M.t, fill: C.accent, opacity: 0.07 }, s);
      UI.text(s, sx(1) + 6, M.t + 13, "reading the sign pays", null).style.fill = C.accent;
      var ps = [], bo = [];
      for (d = 1; d <= DMAX; d++) { ps.push([sx(d), sy(2 * L)]); bo.push([sx(d), sy(Math.min(2 * L, 2 * d + L))]); }
      DI.svg("path", { d: UI.path(ps), stroke: C.max, class: "di-svg-series" }, s);
      DI.svg("path", { d: UI.path(bo), stroke: C.accent, class: "di-svg-series" }, s);
      UI.text(s, W - M.r + 8, sy(2 * L) - 5, "posterior sampling", "di-svg-label-strong").style.fill = C.max;
      UI.text(s, W - M.r + 8, sy(2 * L) + 12, "Bayes-optimal", "di-svg-label-strong").style.fill = C.accent;
      DI.svg("circle", { cx: sx(st.D), cy: sy(2 * L), r: 4.5, fill: C.max, class: "di-svg-end" }, s);
      DI.svg("circle", { cx: sx(st.D), cy: sy(Math.min(2 * L, 2 * st.D + L)), r: 4.5, fill: C.accent, class: "di-svg-end" }, s);
    }
    function drawAll() { drawLanes(); drawChart(); }

    DI.onTheme(drawAll);
    DI.onResize(drawAll);
    UI.symbolize(body);
    plan();
    drawAll();
    DI.onVisible(host, function () { if (!DI.reducedMotion() && st.t === 0) start(); });
  });

  /* 7. The optimizer's curse: greedy against pessimistic selection on logged data ----------------
   * The imbalance slider interpolates between a balanced log (40 outcomes per action) and a skewed one.
   */
  DI.mount("rl-curse", function (body) {
    var CU = RL.CURSE, KA = CU.mu.length, KS = [], IMB = [0, 0.25, 0.5, 0.75, 1];
    var IMBL = ["none", "mild", "medium", "strong", "very strong"];
    for (var q = 0; q <= 24; q++) KS.push(q * 0.25);
    var st = { kappa: 0, seed: 4, ii: 4 }, est = null, curves = {};

    var bar = DI.toolbar(body);
    DI.slider(bar, "Imbalance of the log", { min: 0, max: IMB.length - 1, step: 1, value: st.ii, format: function (v) { return IMBL[v]; } }, function (v) { st.ii = v; sample(); draw(); });
    DI.slider(bar, "Pessimism {κ}", { min: 0, max: 6, step: 0.25, value: st.kappa, format: function (v) { return v.toFixed(2); } }, function (v) { st.kappa = v; draw(); });
    var actions = DI.el("div", "di-actions", bar);
    DI.button(actions, "New dataset", function () { st.seed++; sample(); draw(); });

    var grid = DI.el("div", "di-split-wide", body);
    var cA = UI.chart(grid, "Twelve actions in a logged dataset", "For each action: its true value, its estimated value and the lower bound used for the choice");
    var cK = UI.chart(grid, "True value of the chosen action", "Average true value of the chosen action over 4000 datasets, as a function of the pessimism, for the current imbalance");
    var legend = UI.legend(body, [
      { label: "estimate and its lower bound", color: "base" },
      { label: "true value", color: "ink", ring: true, dot: true },
      { label: "chosen action", color: "accent", dot: true }
    ]);
    var stats = DI.stats(body, [
      { key: "n", label: "Data on the chosen action" },
      { key: "tru", label: "Its true value" },
      { key: "gain", label: "Gain of the best {κ} over greedy" }
    ]);

    function counts() { return RL.curseCounts(IMB[st.ii]); }
    function curve() {
      if (!curves[st.ii]) curves[st.ii] = RL.curseCurve(KS, 4000, 77, counts());
      return curves[st.ii];
    }
    function sample() { est = RL.curseData(RL.rng(st.seed * 131 + 9), counts()); }

    function draw() {
      var C = DI.colors(), H = 280, W = cA.frame(H), s = cA.svg, M = { l: 36, r: 10, t: 12, b: 44 }, n = counts(), cv = curve();
      var a = RL.curseChoice(est, n, st.kappa), YL = -1.5, YH = 2.5, sy = lin(YL, YH, H - M.b, M.t);
      var bw = (W - M.l - M.r) / KA;
      function cx(i) { return M.l + (i + 0.5) * bw; }
      function clip(v) { return Math.max(YL, Math.min(YH, v)); }
      [-1, 0, 1, 2].forEach(function (v) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, String(v), null, "end");
      });
      DI.svg("rect", { x: M.l + a * bw + 1, y: M.t, width: bw - 2, height: H - M.b - M.t, fill: C.accent, opacity: 0.09, rx: 4 }, s);
      for (var i = 0; i < KA; i++) {
        var lb = est[i] - st.kappa / Math.sqrt(n[i]), x = cx(i), col = i === a ? C.accent : C.base;
        DI.svg("line", { x1: x, x2: x, y1: sy(clip(est[i])), y2: sy(clip(lb)), stroke: col, "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.55 }, s);
        DI.svg("line", { x1: x - 5, x2: x + 5, y1: sy(clip(lb)), y2: sy(clip(lb)), stroke: col, "stroke-width": 2 }, s);
        DI.svg("circle", { cx: x, cy: sy(clip(est[i])), r: 4.5, fill: col, class: "di-svg-end" }, s);
        DI.svg("circle", { cx: x, cy: sy(CU.mu[i]), r: 5, class: "di-svg-obs-hollow" }, s);
        UI.text(s, x, H - M.b + 16, String(n[i]), i === a ? "di-svg-label-strong" : null, "middle");
      }
      UI.text(s, W - M.r, H - 6, "logged outcomes of each action", null, "end");

      // the true value of the choice as a function of kappa, at this imbalance
      var H2 = 280, W2 = cK.frame(H2), s2 = cK.svg, M2 = { l: 36, r: 14, t: 12, b: 44 };
      var sx2 = lin(0, 6, M2.l, W2 - M2.r), sy2 = lin(0.3, 0.85, H2 - M2.b, M2.t);
      [0.4, 0.5, 0.6, 0.7, 0.8].forEach(function (v) {
        DI.svg("line", { x1: M2.l, x2: W2 - M2.r, y1: sy2(v), y2: sy2(v), class: "di-svg-grid" }, s2);
        UI.text(s2, M2.l - 6, sy2(v) + 4, v.toFixed(1), null, "end");
      });
      [0, 2, 4, 6].forEach(function (v) { UI.text(s2, sx2(v), H2 - M2.b + 16, String(v), null, "middle"); });
      UI.text(s2, W2 - M2.r, H2 - 6, "pessimism κ", null, "end");
      DI.svg("line", { x1: M2.l, x2: W2 - M2.r, y1: sy2(0.8), y2: sy2(0.8), class: "di-svg-ref" }, s2);
      UI.text(s2, W2 - M2.r, sy2(0.8) - 5, "best action", null, "end");
      var g = cv.truth[0];
      DI.svg("line", { x1: M2.l, x2: W2 - M2.r, y1: sy2(g), y2: sy2(g), stroke: C.muted, "stroke-width": 1, "stroke-dasharray": "2 3" }, s2);
      UI.text(s2, W2 - M2.r, sy2(g) + 14, "greedy (κ = 0)", null, "end");
      var pt = [], bi = 0;
      KS.forEach(function (k, i) { pt.push([sx2(k), sy2(cv.truth[i])]); if (cv.truth[i] > cv.truth[bi]) bi = i; });
      DI.svg("path", { d: UI.area(pt, KS.map(function (k) { return [sx2(k), sy2(g)]; })), fill: C.accent, opacity: 0.1 }, s2);
      DI.svg("path", { d: UI.path(pt), stroke: C.accent, class: "di-svg-series" }, s2);
      var ki = Math.round(st.kappa / 0.25), xk = sx2(st.kappa);
      DI.svg("line", { x1: xk, x2: xk, y1: M2.t, y2: H2 - M2.b, class: "di-svg-guide" }, s2);
      DI.svg("circle", { cx: xk, cy: sy2(cv.truth[ki]), r: 4.5, fill: C.accent, class: "di-svg-end" }, s2);
      legend();
      stats.n.textContent = n[a] + (n[a] === 1 ? " outcome" : " outcomes");
      stats.tru.textContent = CU.mu[a].toFixed(2);
      var gain = cv.truth[bi] - g;
      stats.gain.textContent = gain < 0.005 ? "none" : "+" + gain.toFixed(2) + " (κ = " + KS[bi].toFixed(2) + ")";
    }

    sample();
    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    draw();
  });
})(window);
