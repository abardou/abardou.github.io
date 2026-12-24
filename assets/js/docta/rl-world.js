/*
 * Docta Ignorantia: "Uncertainty in reinforcement learning", the whole picture: one small world, two agents.
 * The ground truth of a grid MDP, what the greedy agent believes about it (posterior means, drawn with the same
 * confidence everywhere) and what posterior sampling believes (the same means, plus a fog where it does not know,
 * and the world it imagines this episode). Requires core.js and rl.js. ES5 only: the Docker build minifies JS
 * with uglifier.
 */
(function (root) {
  "use strict";

  var DI = root.DI, RL = DI.rl, UI = RL.ui;

  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }

  DI.mount("rl-world", function (body, host) {
    var MAP = [
      "....#.....",
      ".a..#.~~..",
      "......~~.B",
      "S...#.~~..",
      "....#.....",
      "....#....."
    ];
    var E = 150, RUNS = 40, SHOW = 23, P = RL.MDP;
    var EPSS = [{ value: 0, label: "never" }, { value: 0.1, label: "10%" }, { value: 0.3, label: "30%" }];
    var world = new RL.World(MAP), GW = world.W, GH = world.H, N = world.N;
    var st = { eps: 0.1, frame: 0, opt: null };
    var seedOf = function (r) { return 1000 + 13 * r; };

    var bar = DI.toolbar(body);
    var actions = DI.el("div", "di-actions", bar);
    var playBtn = DI.button(actions, "Run", function () { loop.running() ? pause() : play(); }, true);
    DI.button(actions, "Restart", function () { restart(); play(); });
    DI.segmented(bar, "The greedy agent dithers", EPSS, st.eps, function (v) { st.eps = v; restart(); play(); });
    DI.el("p", "di-hint", body, "Click the world to move the large reward. Hover a cell to read what each agent believes about it.");

    var trio = DI.el("div", "di-trio di-trio-stack", body);
    var PANELS = [
      { kind: "truth", name: "The world" },
      { kind: "greedy", name: "What the greedy agent believes", color: function (C) { return C.ink; } },
      { kind: "sample", name: "What posterior sampling believes", color: function (C) { return C.max; } }
    ];
    PANELS.forEach(function (L) {
      var col = DI.el("div", null, trio), t = DI.el("div", "di-panel-title", col);
      if (L.color) L.key = DI.el("i", "di-key", t);
      t.appendChild(document.createTextNode(L.name));
      L.canvas = DI.canvas(col, GW / GH);
      L.canvas.setAttribute("role", "img");
      L.read = DI.el("div", "di-readout", col);
      L.canvas.addEventListener("pointermove", function (e) { hover(e, L); });
      L.canvas.addEventListener("pointerleave", function () { tip.hide(); });
      if (L.kind === "truth") {
        L.canvas.classList.add("di-clickable");
        L.canvas.addEventListener("click", function (e) { moveLarge(e, L.canvas); });
        L.canvas.setAttribute("aria-label", "The world: a grid of cells with walls, a small and a large reward, and slippery cells; click to move the large reward");
      } else {
        L.canvas.setAttribute("aria-label", L.name + ": its estimate of the reward and of the chance of slipping in every cell");
      }
    });
    var legendEl = DI.el("div", "di-legend", body);
    var chart = UI.chart(body, "Return per episode", "The return of each agent in every episode: this run, and the mean over many runs", "di-gap-top");
    var stats = DI.stats(body, [
      { key: "g", label: "Greedy agent: mean return so far", color: "#000" },
      { key: "p", label: "Posterior sampling", color: "#000" },
      { key: "o", label: "Best possible" },
      { key: "f", label: "Runs that found the large reward" }
    ]);
    var tip = DI.tooltip(body);

    /* The run on display, and the mean over many runs, computed in the background ------------------ */

    var ags = {}, bg = null;
    function restart() {
      pause();
      st.opt = RL.optimalMDP(world);
      ags.greedy = new RL.MDPAgent(world, "greedy", seedOf(SHOW), st.eps);
      ags.sample = new RL.MDPAgent(world, "sample", seedOf(SHOW));
      st.frame = 0;
      bg = { r: 0, k: 0, ag: null, sum: { greedy: new Float64Array(E), sample: new Float64Array(E) }, done: { greedy: 0, sample: 0 }, found: { greedy: [], sample: [] }, timer: null };
      schedule();
      playBtn.textContent = "Run";
      drawAll();
    }
    var KINDS = ["greedy", "sample"];
    function schedule() {
      var job = bg;
      job.timer = setTimeout(function () { work(job); }, 0);
    }
    function work(job) {
      if (job !== bg) return;
      var t0 = Date.now(), changed = false;
      while (job.r < RUNS && Date.now() - t0 < 12) {
        var kind = KINDS[job.k];
        if (!job.ag) job.ag = new RL.MDPAgent(world, kind, seedOf(job.r), kind === "greedy" ? st.eps : undefined);
        job.ag.runEpisode();
        if (job.ag.episode >= E) {
          for (var e = 0; e < E; e++) job.sum[kind][e] += job.ag.returns[e];
          job.done[kind]++;
          job.found[kind].push(job.ag.found);
          job.ag = null;
          changed = true;
          if (++job.k === 2) { job.k = 0; job.r++; }
        }
      }
      if (changed) drawChart();
      if (job.r < RUNS) job.timer = setTimeout(function () { work(job); }, 0);
    }

    /* Animation: slow for the first episodes, then faster ------------------------------------------ */

    function stepBoth() {
      var end = false;
      KINDS.forEach(function (k) { end = ags[k].step() || end; });
      if (end) {
        KINDS.forEach(function (k) { if (ags[k].episode < E) ags[k].beginEpisode(); });
        drawChart();
      }
    }
    var loop = UI.loop(function () {
      st.frame++;
      var ep = ags.greedy.episode;
      if (ep >= E) return false;
      if (ep < 2) { if (st.frame % 5 === 0) stepBoth(); }
      else if (ep < 20) { stepBoth(); stepBoth(); }
      else { for (var i = 0; i < P.H && ags.greedy.episode === ep; i++) stepBoth(); }
      drawAgents();
      return ags.greedy.episode < E;
    }, function () { playBtn.textContent = "Run again"; });
    function play() {
      if (ags.greedy.episode >= E) restart();
      playBtn.textContent = "Pause";
      loop.start();
    }
    function pause() {
      loop.stop();
      playBtn.textContent = ags.greedy && (ags.greedy.episode || ags.greedy.t) ? "Continue" : "Run";
    }

    /* Interaction ----------------------------------------------------------------------------- */

    function geom(w, h) {
      var cs = Math.min((w - 4) / GW, (h - 4) / GH);
      return { cs: cs, ox: (w - cs * GW) / 2, oy: (h - cs * GH) / 2 };
    }
    function cellAt(e, canvas) {
      var p = DI.pointer(e, canvas), g = geom(canvas.clientWidth, canvas.clientWidth / canvas._aspect);
      var x = Math.floor((p.x - g.ox) / g.cs), y = Math.floor((p.y - g.oy) / g.cs);
      return x < 0 || y < 0 || x >= GW || y >= GH ? -1 : y * GW + x;
    }
    function moveLarge(e, canvas) {
      var s = cellAt(e, canvas);
      if (s < 0 || !world.moveLarge(s)) return;
      tip.hide();
      restart();
      play();
    }
    function pct(v) { return Math.round(100 * v) + "%"; }
    function hover(e, L) {
      var s = cellAt(e, L.canvas);
      if (s < 0 || !world.free[s]) { tip.hide(); return; }
      var rows = [], C = DI.colors(), p = DI.pointer(e, body);
      if (L.kind === "truth") {
        rows.push({ value: world.rew[s] ? DI.fmt(world.rew[s], 1) + " per step" : "no reward", label: world.rew[s] ? "reward, give or take " + P.SIG : "" });
        rows.push({ value: world.slip[s] ? pct(world.slip[s]) : "never slips", label: world.slip[s] ? "chance of slipping" : "" });
      } else {
        var ag = ags[L.kind], rp = ag.reward(s), sp = ag.slipPost(s), unc = L.kind === "sample";
        rows.push({ value: DI.fmt(rp.m) + (unc ? " ± " + DI.fmt(Math.sqrt(rp.v)) : ""), label: "estimated reward per step", color: L.color(C) });
        rows.push({ value: pct(sp.m) + (unc ? " ± " + pct(Math.sqrt(sp.v)) : ""), label: "estimated chance of slipping" });
        if (unc) rows.push({ value: DI.fmt(ag.R[s]) + ", " + pct(ag.P[s]), label: "in the world it imagines this episode" });
        rows.push({ value: String(ag.visits[s]), label: ag.visits[s] === 1 ? "visit" : "visits" });
      }
      tip.show(p.x, p.y, rows);
    }

    /* Drawing --------------------------------------------------------------------------------- */

    function palette() {
      var C = DI.colors(), dark = DI.isDark();
      return {
        C: C, dark: dark,
        floor: dark ? "#2a2b2f" : "#ffffff",
        wall: dark ? "#3b3c40" : "#c9c8c3",
        gold: dark ? "#e2b33b" : "#d39e0b",
        goldEdge: dark ? "#8a6a12" : "#9a7300",
        fog: dark ? [78, 86, 104] : [196, 205, 221]
      };
    }
    function cellXY(g, s) { return { x: g.ox + (s % GW) * g.cs, y: g.oy + ((s / GW) | 0) * g.cs }; }
    function center(g, s) { return [g.ox + (s % GW + 0.5) * g.cs, g.oy + (((s / GW) | 0) + 0.5) * g.cs]; }
    function hatch(ctx, px, py, cs, p, col) {
      var a = 0.9 * Math.pow(Math.min(1, p / P.SLIP), 1.5);
      if (a < 0.01) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(px + 0.5, py + 0.5, cs - 1, cs - 1); ctx.clip();
      ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = Math.max(1, cs / 18);
      ctx.beginPath();
      for (var i = -cs; i < cs; i += cs / 4) { ctx.moveTo(px + i, py + cs); ctx.lineTo(px + i + cs, py); }
      ctx.stroke();
      ctx.restore();
    }
    function coin(ctx, cx, cy, r, K) {
      if (r < 0.6) return;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      ctx.fillStyle = K.gold; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = K.goldEdge; ctx.stroke();
    }
    function coinR(g, m) { return g.cs * 0.36 * Math.sqrt(Math.max(0, Math.min(1.3, m / P.RB))); }
    function polyline(ctx, g, cells, col, alpha, width, dash) {
      if (cells.length < 2) return;
      ctx.save();
      ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      cells.forEach(function (c, k) { var p = center(g, c); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.stroke();
      ctx.restore();
    }
    var fogOff = document.createElement("canvas");
    function drawPanel(L) {
      var K = palette(), C = K.C, f = DI.fit(L.canvas), ctx = f.ctx, g = geom(f.w, f.h), s, xy, ag = ags[L.kind];
      ctx.clearRect(0, 0, f.w, f.h);
      for (s = 0; s < N; s++) {
        xy = cellXY(g, s);
        if (!world.free[s]) { ctx.fillStyle = K.wall; ctx.fillRect(xy.x, xy.y, g.cs, g.cs); continue; }
        ctx.fillStyle = K.floor;
        ctx.fillRect(xy.x + 0.5, xy.y + 0.5, g.cs - 1, g.cs - 1);
        hatch(ctx, xy.x, xy.y, g.cs, L.kind === "truth" ? world.slip[s] : ag.slipPost(s).m, C.avg);
      }
      for (s = 0; s < N; s++) {
        if (!world.free[s]) continue;
        var c = center(g, s), m = L.kind === "truth" ? world.rew[s] : ag.reward(s).m;
        coin(ctx, c[0], c[1], coinR(g, m), K);
      }
      if (L.kind === "sample") {
        // the fog: epistemic uncertainty relative to the prior, smoothed between cell centres
        if (fogOff.width !== GW || fogOff.height !== GH) { fogOff.width = GW; fogOff.height = GH; }
        var fctx = fogOff.getContext("2d"), img = fctx.createImageData(GW, GH);
        var fa = new Float64Array(N);
        for (s = 0; s < N; s++) if (world.free[s]) fa[s] = Math.min(1, Math.pow(ag.fog(s), 0.6)) * 0.9;
        for (s = 0; s < N; s++) {
          var a = fa[s];
          if (!world.free[s]) {
            // walls take the fog of their free neighbours, so that the smoothing does not thin it next to them
            var tot = 0, cnt = 0;
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
              var x = s % GW + d[0], y = ((s / GW) | 0) + d[1], t = y * GW + x;
              if (x >= 0 && y >= 0 && x < GW && y < GH && world.free[t]) { tot += fa[t]; cnt++; }
            });
            a = cnt ? tot / cnt : 0;
          }
          img.data[4 * s] = K.fog[0]; img.data[4 * s + 1] = K.fog[1]; img.data[4 * s + 2] = K.fog[2]; img.data[4 * s + 3] = Math.round(255 * a);
        }
        fctx.putImageData(img, 0, 0);
        ctx.save();
        ctx.beginPath();
        for (s = 0; s < N; s++) if (world.free[s]) { xy = cellXY(g, s); ctx.rect(xy.x, xy.y, g.cs, g.cs); }
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(fogOff, g.ox, g.oy, g.cs * GW, g.cs * GH);
        ctx.restore();
        // the rewards it imagines this episode, where it is still uncertain
        ctx.save();
        ctx.setLineDash([3, 2.5]);
        ctx.strokeStyle = K.gold; ctx.lineWidth = 1.6;
        for (s = 0; s < N; s++) {
          if (!world.free[s] || ag.R[s] < 0.2 || ag.fog(s) < 0.05) continue;
          var cc = center(g, s);
          ctx.beginPath(); ctx.arc(cc[0], cc[1], Math.max(3, coinR(g, ag.R[s])), 0, 2 * Math.PI); ctx.stroke();
        }
        ctx.restore();
      }
      var st0 = center(g, world.start);
      DI.ring(ctx, st0[0], st0[1], g.cs * 0.3, C.muted, K.floor);
      if (L.kind === "truth") {
        polyline(ctx, g, st.opt.route, C.ink, 0.55, 1.6, [2, 4]);
        L.read.textContent = "The best policy collects " + DI.fmt(st.opt.value, 1) + " per episode, on average";
        return;
      }
      var col = L.color(C), h = P.H - ag.t;
      if (ag.t > 0) polyline(ctx, g, ag.trail, col, 0.5, 2, null);
      if (h > 0) polyline(ctx, g, RL.routeMDP(world, ag.plan.pol, h, ag.s), col, 0.9, 1.6, [2, 4]);
      var pa = center(g, ag.s);
      DI.dot(ctx, pa[0], pa[1], Math.max(3.5, g.cs * 0.2), col, K.floor);
      L.key.style.background = col;
      var last = ag.returns.length ? ag.returns[ag.returns.length - 1] : null;
      L.read.textContent = "Episode " + Math.min(E, ag.episode + 1) + " of " + E + (last === null ? "" : "; last return " + DI.fmt(last, 1)) +
        (ag.found >= 0 ? "; found the large reward in episode " + (ag.found + 1) : "");
    }
    function drawAgents() { drawPanel(PANELS[1]); drawPanel(PANELS[2]); }

    function drawLegend() {
      var K = palette(), C = K.C;
      UI.clear(legendEl);
      function item(label, styler) {
        var span = DI.el("span", "di-legend-item", legendEl), key = DI.el("i", "di-legend-swatch", span);
        key.style.display = "inline-block"; key.style.width = "14px"; key.style.height = "14px"; key.style.marginRight = "0.4rem"; key.style.verticalAlign = "-0.15em"; key.style.boxSizing = "border-box";
        styler(key.style);
        span.appendChild(document.createTextNode(label));
      }
      item("reward per step", function (s) { s.background = K.gold; s.borderRadius = "50%"; s.border = "1px solid " + K.goldEdge; });
      item("chance of slipping", function (s) { s.background = "repeating-linear-gradient(135deg, " + C.avg + " 0 1.5px, transparent 1.5px 4px)"; s.border = "1px solid " + C.rule; });
      item("not known yet", function (s) { s.background = "rgb(" + K.fog.join(",") + ")"; s.border = "1px solid " + C.rule; });
      item("imagined this episode", function (s) { s.border = "1.6px dashed " + K.gold; s.borderRadius = "50%"; });
      item("plan for this episode", function (s) { s.borderTop = "2px dotted " + C.ink; s.height = "0"; s.verticalAlign = "0.3em"; });
    }

    function means(kind) {
      var n = bg.done[kind], out = [];
      if (!n) return null;
      for (var e = 0; e < E; e++) out.push(bg.sum[kind][e] / n);
      return out;
    }
    function avg(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t / a.length; }

    function drawChart() {
      var C = DI.colors(), H = 230, W = chart.frame(H), s = chart.svg, M = { l: 40, r: W < 520 ? 112 : 128, t: 12, b: 34 };
      var top = Math.max(25, Math.ceil((st.opt.value + 3) / 5) * 5);
      var sx = lin(1, E, M.l, W - M.r), sy = lin(-2, top, H - M.b, M.t);
      for (var v = 0; v <= top; v += 5) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: v === 0 ? "di-svg-axis" : "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, String(v), null, "end");
      }
      [1, 50, 100, 150].forEach(function (e) { UI.text(s, sx(e), H - M.b + 16, String(e), null, "middle"); });
      UI.text(s, W - M.r, H - 3, "episode", null, "end");
      DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(st.opt.value), y2: sy(st.opt.value), stroke: C.muted, "stroke-width": 1.5, "stroke-dasharray": "5 4" }, s);
      var ends = [{ y: sy(st.opt.value), col: C.muted, name: "best possible" }];
      KINDS.forEach(function (k) {
        var col = k === "greedy" ? C.ink : C.max, ag = ags[k];
        // this run: one dot per episode
        ag.returns.forEach(function (r, e) {
          DI.svg("circle", { cx: sx(e + 1), cy: sy(Math.max(-2, r)), r: 1.8, fill: col, opacity: 0.4 }, s);
        });
        var mu = means(k), upto = ags.greedy.returns.length;
        if (!mu || upto < 1) return;
        var pts = mu.slice(0, upto).map(function (m, e) { return [sx(e + 1), sy(m)]; });
        if (pts.length === 1) pts.push([pts[0][0] + 0.5, pts[0][1]]);
        DI.svg("path", { d: UI.path(pts), stroke: col, class: "di-svg-series" }, s);
        ends.push({ y: pts[pts.length - 1][1], col: col, name: k === "greedy" ? "greedy agent" : "posterior sampling" });
      });
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
      ends.forEach(function (e) { UI.text(s, W - M.r + 8, e.y + 4, e.name, "di-svg-label-strong").style.fill = e.col; });
      drawStats();
      var n = Math.min(bg.done.greedy, bg.done.sample);
      chart.col.titleEl.textContent = "Return per episode: this run (dots) and the mean of " + (n < RUNS ? n + " runs so far" : RUNS + " runs") + " (lines)";
    }

    // Averages over the episodes played so far by the run on display, and over the runs computed so far.
    function drawStats() {
      var C = DI.colors(), upto = ags.greedy.returns.length, g = means("greedy"), p = means("sample");
      stats.gKey.style.background = C.ink; stats.pKey.style.background = C.max;
      stats.o.textContent = DI.fmt(st.opt.value, 1);
      if (!upto || !g || !p) { stats.g.textContent = stats.p.textContent = stats.f.textContent = "…"; return; }
      var ga = avg(g.slice(0, upto)), pa = avg(p.slice(0, upto));
      function by(kind) {
        var n = 0;
        bg.found[kind].forEach(function (f) { if (f >= 0 && f < upto) n++; });
        return pct(n / bg.found[kind].length);
      }
      stats.g.textContent = DI.fmt(ga, 1) + " per episode";
      stats.p.textContent = DI.fmt(pa, 1) + (ga > 0.05 ? " (" + (pa / ga).toFixed(1) + "×)" : "");
      stats.f.textContent = by("greedy") + " vs " + by("sample");
    }

    function drawAll() { drawPanel(PANELS[0]); drawAgents(); drawLegend(); drawChart(); }

    DI.onTheme(drawAll);
    DI.onResize(drawAll);
    UI.symbolize(body);
    restart();
    DI.onVisible(host, function () { if (!DI.reducedMotion() && ags.greedy.episode === 0 && ags.greedy.t === 0) play(); });
  });
})(window);
