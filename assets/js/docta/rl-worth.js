/*
 * Docta Ignorantia: widgets for "Uncertainty in reinforcement learning", part 3 (confusing the two kinds,
 * and what exploiting them is worth). Requires core.js and rl.js. ES5 only: the Docker build minifies JS with uglifier.
 */
(function (root) {
  "use strict";

  var DI = root.DI, RL = DI.rl, UI = RL.ui;

  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }

  /* 9. Curiosity and the noisy TV ------------------------------------------------------------------
   * Two curious agents explore the same rooms. One is rewarded by its prediction error (aleatoric plus
   * epistemic), the other by the disagreement of its ensemble (epistemic only). The TV shows pure noise.
   */
  DI.mount("rl-noisytv", function (body, host) {
    var MAP = [
      "###################",
      "#.......#.........#",
      "#.......#.........#",
      "#.......#.........#",
      "#.................#",
      "#.......#.........#",
      "#.......#.........#",
      "####.#######.######",
      "#.......#.........#",
      "#.......#.........#",
      "#.S...............#",
      "#......T#.........#",
      "#.......#.........#",
      "###################"
    ];
    var STEPS = 600, SIGS = [0, 0.25, 0.5, 0.75, 1, 1.5];
    var world = new RL.TVWorld(MAP, 3), GW = world.W, GH = world.H;
    var LANES = [
      { kind: "error", name: "Bonus: prediction error", color: function (C) { return C.avg; } },
      { kind: "disagree", name: "Bonus: disagreement", color: function (C) { return C.base; } }
    ];
    var st = { si: 4, frame: 0 }, noiseR = RL.rng(9);

    var bar = DI.toolbar(body);
    var actions = DI.el("div", "di-actions", bar);
    var playBtn = DI.button(actions, "Explore", function () { loop.running() ? pause() : play(); }, true);
    DI.button(actions, "Restart", function () { reset(); play(); });
    DI.slider(bar, "Noise of the TV {σ}", { min: 0, max: SIGS.length - 1, step: 1, value: st.si, format: function (v) { return SIGS[v].toFixed(2); } },
      function (v) { st.si = v; reset(); drawAll(); });
    DI.el("p", "di-hint", body, "Click a cell of either map to move the TV there.");

    var duo = DI.el("div", "di-duo", body);
    duo.style.marginTop = "0";
    LANES.forEach(function (L) {
      var col = DI.el("div", null, duo), t = DI.el("div", "di-panel-title", col);
      L.key = DI.el("i", "di-key", t);
      t.appendChild(document.createTextNode(L.name));
      L.canvas = DI.canvas(col, GW / GH);
      L.canvas.classList.add("di-clickable");
      L.canvas.setAttribute("aria-label", L.name + ": a map of four rooms, how often the agent visited each cell, and a TV showing noise");
      L.read = DI.el("div", "di-readout", col);
      L.canvas.addEventListener("click", function (e) { moveTV(e, L.canvas); });
    });
    var chart = UI.chart(body, "Cells explored", "The number of cells explored by each agent as a function of the number of steps", "di-gap-top");

    function reset() {
      pause();
      LANES.forEach(function (L, i) { L.ag = new RL.Curious(world, L.kind, SIGS[st.si], 5 + i * 0); });
      st.frame = 0;
      playBtn.textContent = "Explore";
    }
    function moveTV(e, canvas) {
      var p = DI.pointer(e, canvas), g = geom(canvas.clientWidth, canvas.clientWidth / canvas._aspect);
      var x = Math.floor((p.x - g.ox) / g.cs), y = Math.floor((p.y - g.oy) / g.cs), s = y * GW + x;
      if (x < 0 || y < 0 || x >= GW || y >= GH || !world.free[s] || s === world.start) return;
      world.tv = s;
      reset();
      play();
    }
    var loop = UI.loop(function () {
      st.frame++;
      var t = LANES[0].ag.t, n = t < 30 ? (st.frame % 4 === 0 ? 1 : 0) : t < 120 ? 1 : 3;
      for (var k = 0; k < n && LANES[0].ag.t < STEPS; k++) LANES.forEach(function (L) { L.ag.step(); });
      drawAll();
      return LANES[0].ag.t < STEPS;
    }, function () { playBtn.textContent = "Explore again"; });
    function play() { if (LANES[0].ag.t >= STEPS) reset(); playBtn.textContent = "Pause"; loop.start(); }
    function pause() { loop.stop(); playBtn.textContent = LANES[0] && LANES[0].ag && LANES[0].ag.t ? "Continue" : "Explore"; }

    function geom(w, h) {
      var cs = Math.min((w - 4) / GW, (h - 4) / GH);
      return { cs: cs, ox: (w - cs * GW) / 2, oy: (h - cs * GH) / 2 };
    }

    function drawLane(L) {
      var C = DI.colors(), f = DI.fit(L.canvas), ctx = f.ctx, g = geom(f.w, f.h), ag = L.ag, dark = DI.isDark(), col = L.color(C);
      var rgb = DI.hexToRgb(col), vmax = 1, s, x, y;
      ctx.clearRect(0, 0, f.w, f.h);
      for (s = 0; s < GW * GH; s++) if (world.free[s] && s !== world.tv) vmax = Math.max(vmax, ag.visits[s]);
      for (y = 0; y < GH; y++) {
        for (x = 0; x < GW; x++) {
          s = y * GW + x;
          var px = g.ox + x * g.cs, py = g.oy + y * g.cs;
          if (!world.free[s]) {
            ctx.fillStyle = dark ? "#3b3c40" : "#c9c8c3";
            ctx.fillRect(px, py, g.cs, g.cs);
            continue;
          }
          ctx.fillStyle = dark ? "#2a2b2f" : "#ffffff";
          ctx.fillRect(px + 0.5, py + 0.5, g.cs - 1, g.cs - 1);
          var v = ag.visits[s];
          if (v > 0 && s !== world.tv) {
            ctx.fillStyle = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (0.15 + 0.6 * Math.log(1 + v) / Math.log(1 + vmax)).toFixed(3) + ")";
            ctx.fillRect(px + 0.5, py + 0.5, g.cs - 1, g.cs - 1);
          }
        }
      }
      // the TV: a screen of static (or a still image when it shows no noise)
      var tx = g.ox + (world.tv % GW) * g.cs, ty = g.oy + ((world.tv / GW) | 0) * g.cs, sig = SIGS[st.si], np = 4, ps = (g.cs - 4) / np;
      ctx.fillStyle = C.ink;
      ctx.fillRect(tx + 1, ty + 1, g.cs - 2, g.cs - 2);
      var still = RL.rng(world.tv);
      for (var i = 0; i < np; i++) {
        for (var j = 0; j < np; j++) {
          var u = sig > 0 ? noiseR() : still();
          var lv = Math.round(70 + 170 * (sig > 0 ? u : 0.35 + 0.3 * u));
          ctx.fillStyle = "rgb(" + lv + "," + lv + "," + lv + ")";
          ctx.fillRect(tx + 2 + i * ps, ty + 2 + j * ps, ps + 0.3, ps + 0.3);
        }
      }
      if (ag.atTV) {
        ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.strokeRect(tx + 1, ty + 1, g.cs - 2, g.cs - 2);
      }
      DI.label(ctx, tx + g.cs / 2, ty - 3, "TV", C, { align: "center", size: Math.max(10, Math.round(g.cs * 0.42)), color: C.ink });
      // the start, the trail and the agent
      var sx0 = g.ox + (world.start % GW + 0.5) * g.cs, sy0 = g.oy + (((world.start / GW) | 0) + 0.5) * g.cs;
      DI.ring(ctx, sx0, sy0, g.cs * 0.28, C.muted, C.surface);
      ctx.save();
      ctx.strokeStyle = C.ink; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5; ctx.lineJoin = "round";
      ctx.beginPath();
      ag.trail.forEach(function (c, k) {
        var cx = g.ox + (c % GW + 0.5) * g.cs, cy = g.oy + (((c / GW) | 0) + 0.5) * g.cs;
        if (k) ctx.lineTo(cx, cy); else ctx.moveTo(cx, cy);
      });
      ctx.stroke();
      ctx.restore();
      DI.dot(ctx, g.ox + (ag.s % GW + 0.5) * g.cs, g.oy + (((ag.s / GW) | 0) + 0.5) * g.cs, Math.max(3, g.cs * 0.26), C.ink, C.surface);
      L.key.style.background = col;
      L.read.textContent = "Explored " + ag.explored + " of " + world.nfree + " cells; " + ag.atTV + (ag.atTV === 1 ? " step" : " steps") + " in front of the TV";
    }

    function drawChart() {
      var C = DI.colors(), H = 200, W = chart.frame(H), s = chart.svg, M = { l: 40, r: 120, t: 12, b: 34 };
      var sx = lin(0, STEPS, M.l, W - M.r), sy = lin(0, world.nfree, H - M.b, M.t);
      [0, 60, 120, 180].forEach(function (v) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, String(v), null, "end");
      });
      [0, 200, 400, 600].forEach(function (v) { UI.text(s, sx(v), H - M.b + 16, String(v), null, "middle"); });
      UI.text(s, W - M.r, H - 3, "steps", null, "end");
      var ends = [];
      LANES.forEach(function (L) {
        var col = L.color(C), pts = [];
        L.ag.curve.forEach(function (v, t) { pts.push([sx(t), sy(v)]); });
        DI.svg("path", { d: UI.path(pts), stroke: col, class: "di-svg-series" }, s);
        var e = pts[pts.length - 1];
        DI.svg("circle", { cx: e[0], cy: e[1], r: 3.5, fill: col, class: "di-svg-end" }, s);
        ends.push({ y: e[1], col: col, name: L.kind === "error" ? "prediction error" : "disagreement" });
      });
      // labels at the right edge, kept apart
      ends.sort(function (a, b) { return a.y - b.y; });
      if (ends[1].y - ends[0].y < 16) ends[1].y = ends[0].y + 16;
      ends.forEach(function (e) { UI.text(s, W - M.r + 8, e.y + 4, e.name, "di-svg-label-strong").style.fill = e.col; });
    }

    function drawAll() { LANES.forEach(drawLane); drawChart(); }

    DI.onTheme(drawAll);
    DI.onResize(drawAll);
    UI.symbolize(body);
    reset();
    drawAll();
    DI.onVisible(host, function () { if (!DI.reducedMotion() && LANES[0].ag.t === 0) play(); });
  });

  /* 10. Published gains over agents that ignore uncertainty -----------------------------------------
   * Each row: one published comparison between an agent that exploits uncertainty and the same agent
   * (or the closest one) without it. Values copied from the cited tables.
   */
  var GROUPS = [
    "Atari, 55 games: median human-normalized score",
    "Montezuma's Revenge: score",
    "Other hard-exploration games: Rainbow with an RND bonus",
    "Offline, D4RL benchmark: normalized score",
    "Display advertising: regret in click-through rate"
  ];
  var ROWS = [
    { g: 0, label: "C51 vs DQN", kind: "ale", from: "79%", to: "178%", ratio: 178 / 79, src: "Nikolov et al. (2019), Table 1, collected from Bellemare et al. (2017); best agent over 200M frames" },
    { g: 0, label: "QR-DQN vs DQN", kind: "ale", from: "79%", to: "193%", ratio: 193 / 79, src: "Nikolov et al. (2019), Table 1, collected from Dabney et al. (2018)" },
    { g: 0, label: "IQN vs DQN", kind: "ale", from: "79%", to: "218%", ratio: 218 / 79, src: "Nikolov et al. (2019), Table 1, collected from Dabney et al. (2018)" },
    { g: 0, label: "Bootstrapped DQN vs Double DQN", kind: "epi", from: "118%", to: "139%", ratio: 139 / 118, src: "Nikolov et al. (2019), Table 1; the heads of Bootstrapped DQN use Double DQN targets" },
    { g: 0, label: "Information-directed vs Double DQN", kind: "epi", from: "118%", to: "187%", ratio: 187 / 118, src: "Nikolov et al. (2019), Table 1 (DQN-IDS, 3 seeds): bootstrapped heads, constant noise level" },
    { g: 0, label: "Information-directed, both kinds, vs Double DQN", kind: "both", from: "118%", to: "253%", ratio: 253 / 118, src: "Nikolov et al. (2019), Table 1 (C51-IDS, 3 seeds): bootstrapped heads for the epistemic part, C51 for the aleatoric part" },
    { g: 1, label: "PPO + RND bonus vs PPO", kind: "epi", from: "2,497", to: "8,152", ratio: 8152 / 2497, src: "Burda et al. (2019b), Table 1: final mean return, 3 seeds" },
    { g: 1, label: "Rainbow + RND bonus vs Rainbow", kind: "epi", from: "780", to: "5,199", ratio: 5199.2 / 780, src: "Taiga et al. (2020), Table 5: 200M frames, sticky actions" },
    { g: 1, label: "Rainbow + pseudo-count bonus vs Rainbow", kind: "epi", from: "780", to: "5,028", ratio: 5028.2 / 780, src: "Taiga et al. (2020), Table 5: 200M frames, sticky actions" },
    { g: 2, label: "Venture", kind: "epi", from: "1,592", to: "1,555", ratio: 1554.7 / 1591.7, src: "Taiga et al. (2020), Table 5: 200M frames" },
    { g: 2, label: "Solaris", kind: "epi", from: "1,793", to: "1,684", ratio: 1684.3 / 1792.5, src: "Taiga et al. (2020), Table 5: 200M frames" },
    { g: 2, label: "Private Eye", kind: "epi", from: "26,039", to: "19,422", ratio: 19421.7 / 26038.5, src: "Taiga et al. (2020), Table 5: 200M frames" },
    { g: 2, label: "Gravitar", kind: "epi", from: "1,999", to: "1,246", ratio: 1245.6 / 1999.3, src: "Taiga et al. (2020), Table 5: 200M frames" },
    { g: 3, label: "SAC-N (ensemble penalty) vs SAC, locomotion", kind: "epi", from: "16.2", to: "84.5", ratio: 84.5 / 16.2, src: "An et al. (2021), Table 1: mean over 18 locomotion datasets, 4 seeds; SAC is the same agent without the ensemble penalty" },
    { g: 3, label: "MOPO (model penalty) vs MBPO, locomotion", kind: "epi", from: "23.5", to: "36.7", ratio: 36.7 / 23.5, src: "Yu et al. (2020), Table 1: mean over its 12 locomotion datasets, computed here; MBPO is the same method without the penalty" },
    { g: 3, label: "CQL (pessimism) vs Decision Transformer, mazes", kind: "epi", from: "112.2", to: "303.6", ratio: 303.6 / 112.2, src: "Kostrikov et al. (2022), Table 1: total over the 6 AntMaze datasets; the Decision Transformer predicts the next action" },
    { g: 3, label: "CQL (pessimism) vs Decision Transformer, locomotion", kind: "epi", from: "672.6", to: "698.5", ratio: 698.5 / 672.6, src: "Kostrikov et al. (2022), Table 1: total over 9 datasets" },
    { g: 4, label: "Posterior sampling vs greedy", kind: "epi", from: "5.00%", to: "3.81%", ratio: 5.00 / 3.81, src: "Chapelle and Li (2011), Table 2: lower regret is better, the gain is the ratio of regrets" }
  ];

  DI.mount("rl-gains", function (body) {
    var KINDS = { ale: { label: "aleatoric", color: function (C) { return C.avg; } }, epi: { label: "epistemic", color: function (C) { return C.base; } }, both: { label: "both", color: function (C) { return C.max; } } };
    var chart = UI.chart(body, null, "Published gains of agents that exploit uncertainty over the same agents without it, on a logarithmic scale");
    var legend = UI.legend(body, [
      { label: "exploits aleatoric uncertainty", color: "avg", dot: true },
      { label: "epistemic", color: "base", dot: true },
      { label: "both", color: "max", dot: true }
    ]);
    var tip = DI.tooltip(body), hot = -1, layout = null;

    function draw() {
      var C = DI.colors(), Wc = Math.max(260, Math.round(chart.col.clientWidth)), narrow = Wc < 620;
      var RH = narrow ? 40 : 24, GHd = 30, labW = narrow ? 0 : Math.min(330, Math.round(Wc * 0.46));
      var H = 30, ys = [], gy = [], prev = -1;
      ROWS.forEach(function (r) {
        if (r.g !== prev) { gy.push(H); H += GHd; prev = r.g; }
        ys.push(H); H += RH;
      });
      H += 30;
      var W = chart.frame(H), s = chart.svg, M = { l: labW + 8, r: 58 };
      var lx = function (v) { return M.l + (Math.log(v) - Math.log(0.5)) / (Math.log(8) - Math.log(0.5)) * (W - M.l - M.r); };
      layout = { ys: ys, RH: RH, W: W, H: H };
      // the axis and the no-gain line
      [0.5, 1, 2, 4, 8].forEach(function (v) {
        DI.svg("line", { x1: lx(v), x2: lx(v), y1: 22, y2: H - 26, class: v === 1 ? "di-svg-axis" : "di-svg-grid" }, s);
        UI.text(s, lx(v), H - 10, (v === 0.5 ? "½" : String(v)) + "×", null, "middle");
        UI.text(s, lx(v), 14, v === 1 ? "no gain" : (v === 0.5 ? "½" : String(v)) + "×", v === 1 ? "di-svg-label-strong" : null, "middle");
      });
      GROUPS.forEach(function (name, gi) {
        DI.svg("text", { x: 0, y: gy[gi] + 20, class: "di-svg-label-strong" }, s).textContent = name;
      });
      ROWS.forEach(function (r, i) {
        var y = ys[i] + (narrow ? 27 : RH / 2), col = KINDS[r.kind].color(C), x = lx(r.ratio);
        if (i === hot) DI.svg("rect", { x: 0, y: ys[i], width: W, height: RH, fill: C.accent, opacity: 0.07, rx: 3 }, s);
        var lab = DI.svg("text", { x: narrow ? 8 : 8, y: narrow ? ys[i] + 12 : y + 4, class: "di-svg-label" }, s);
        lab.textContent = r.label;
        if (!narrow) {
          // trim labels that would overflow the label column
          var txt = r.label;
          while (lab.getComputedTextLength && lab.getComputedTextLength() > labW - 6 && txt.length > 8) { txt = txt.slice(0, -2); lab.textContent = txt + "…"; }
        }
        DI.svg("line", { x1: lx(1), x2: x, y1: y, y2: y, stroke: col, "stroke-width": 2, opacity: 0.55 }, s);
        DI.svg("circle", { cx: x, cy: y, r: 5, fill: col, class: "di-svg-end" }, s);
        UI.text(s, x + (r.ratio >= 1 ? 9 : -9), y + 4, (r.ratio < 1 ? "" : "") + r.ratio.toFixed(r.ratio < 1.1 ? 2 : 1) + "×", "di-svg-label-strong", r.ratio >= 1 ? "start" : "end");
      });
      legend();
    }

    chart.svg.addEventListener("pointermove", function (e) {
      if (!layout) return;
      var r = chart.svg.getBoundingClientRect(), y = (e.clientY - r.top) * layout.H / r.height, idx = -1;
      for (var i = 0; i < layout.ys.length; i++) if (y >= layout.ys[i] && y < layout.ys[i] + layout.RH) idx = i;
      if (idx !== hot) { hot = idx; draw(); }
      if (idx < 0) { tip.hide(); return; }
      var row = ROWS[idx], p = DI.pointer(e, body), C = DI.colors();
      tip.show(p.x, p.y, [
        { value: row.from + " → " + row.to, label: GROUPS[row.g].split(":")[1] ? GROUPS[row.g].split(":")[1].trim() : "", color: KINDS[row.kind].color(C) },
        { value: row.label },
        { value: "", label: row.src }
      ]);
    });
    chart.svg.addEventListener("pointerleave", function () { hot = -1; tip.hide(); draw(); });

    DI.onTheme(draw);
    DI.onResize(draw);
    draw();
  });
})(window);
