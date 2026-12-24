/*
 * Docta Ignorantia: widgets for "Uncertainty in reinforcement learning", part 1 (randomness in the world).
 * Requires core.js and rl.js. ES5 only: the Docker build minifies JS with uglifier.
 */
(function (root) {
  "use strict";

  var DI = root.DI, RL = DI.rl, UI = RL.ui, TAU = 2 * Math.PI;

  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }
  function alpha(hex, a) { var c = DI.hexToRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }

  /* 1. Two kinds of uncertainty ---------------------------------------------------------
   * One action whose return is Gaussian, G ~ N(mu, sig^2). The agent knows sig but not mu (prior N(0, 1)).
   * Observations shrink the posterior over mu (epistemic), never the spread of G (aleatoric).
   */
  DI.mount("rl-two", function (body, host) {
    var NMAX = 1000, XL = -5, XR = 5;
    var st = { sig: 0.8, seed: 3, n: 0, frame: 0, drop: null };
    var eps = [], mu = 0;

    var bar = DI.toolbar(body);
    var actions = DI.el("div", "di-actions", bar);
    var playBtn = DI.button(actions, "Observe", function () { loop.running() ? pause() : play(); }, true);
    DI.button(actions, "New action", function () { st.seed += 1; reset(); play(); });
    DI.slider(bar, "Aleatoric noise {σ}", { min: 0.2, max: 1.5, step: 0.05, value: st.sig, format: function (v) { return v.toFixed(2); } },
      function (v) { st.sig = v; draw(); });

    var grid = DI.el("div", "di-split-wide", body);
    var cMain = UI.chart(grid, "Returns of the action", "The observed returns of one action, the true distribution of its return, and the posterior distribution of its mean return");
    var cVar = UI.chart(grid, "Variance of the next return", "The predictive variance of the next return as a function of the number of observations, split into its aleatoric and epistemic parts");
    var legend = UI.legend(body, [
      { label: "observed returns", color: function (C) { return alpha(C.avg, 0.45); }, dot: true },
      { label: "true distribution of the return (aleatoric)", color: "avg" },
      { label: "posterior of the mean return (epistemic)", color: "base" }
    ]);
    var stats = DI.stats(body, [
      { key: "n", label: "Observations {n}" },
      { key: "ale", label: "Aleatoric variance {σ²}", color: DI.colors().avg },
      { key: "epi", label: "Epistemic variance {s²ₙ}", color: DI.colors().base }
    ]);

    function reset() {
      var r = RL.rng(st.seed * 7919 + 17);
      do { mu = RL.gauss(r); } while (Math.abs(mu) > 1.3);
      eps = [];
      for (var i = 0; i < NMAX; i++) eps.push(RL.gauss(r));
      st.n = 0; st.frame = 0; st.drop = null;
      pause();
      draw();
    }
    function ys() { var out = []; for (var i = 0; i < st.n; i++) out.push(mu + st.sig * eps[i]); return out; }

    function observe() { if (st.n < NMAX) { st.n++; st.drop = { i: st.n - 1, t: 0 }; } }
    var loop = UI.loop(function () {
      st.frame++;
      var n = st.n;
      if (n < 8) { if (st.frame % 26 === 0) observe(); }
      else if (n < 40) { if (st.frame % 6 === 0) observe(); }
      else if (n < 200) observe();
      else { for (var k = 0; k < 5; k++) observe(); }
      if (st.drop) st.drop.t++;
      draw();
      return st.n < NMAX;
    }, function () { playBtn.textContent = "Observe again"; });
    function play() { if (st.n >= NMAX) { st.n = 0; } playBtn.textContent = "Pause"; loop.start(); }
    function pause() { loop.stop(); playBtn.textContent = st.n ? "Continue" : "Observe"; }

    function drawMain() {
      var C = DI.colors(), H = 270, W = cMain.frame(H), s = cMain.svg, M = { l: 12, r: 12, t: 16, b: 52 };
      var sx = lin(XL, XR, M.l, W - M.r), yb = H - M.b, top = M.t;
      var data = ys(), post = RL.posteriorMean(data, st.n, st.sig, 1), sd = Math.sqrt(post.v);
      var peak = 1 / (st.sig * Math.sqrt(TAU)), sy = lin(0, peak * 1.12, yb, top);
      // histogram of the observed returns, as a density
      if (st.n) {
        var bw = 0.25, nb = Math.round((XR - XL) / bw), cnt = new Float64Array(nb);
        data.forEach(function (y) { var b = Math.floor((y - XL) / bw); if (b >= 0 && b < nb) cnt[b]++; });
        for (var b = 0; b < nb; b++) {
          if (!cnt[b]) continue;
          var h = cnt[b] / (st.n * bw), y0 = Math.max(top, sy(h));
          DI.svg("rect", { x: sx(XL + b * bw) + 0.5, y: y0, width: Math.max(0.5, sx(XL + bw) - sx(XL) - 1), height: yb - y0, fill: alpha(C.avg, 0.28) }, s);
        }
      }
      // the true distribution of the return
      var pts = [], k, x;
      for (k = 0; k <= 300; k++) { x = XL + (XR - XL) * k / 300; pts.push([sx(x), sy(RL.npdf(x, mu, st.sig))]); }
      DI.svg("path", { d: UI.path(pts), stroke: C.avg, class: "di-svg-series" }, s);
      // the posterior of the mean, drawn at the same height (its width is what matters)
      var pp = [], base = [], ppk = 1 / (sd * Math.sqrt(TAU)), syp = lin(0, ppk * 1.12, yb, top);
      for (k = 0; k <= 600; k++) {
        x = XL + (XR - XL) * k / 600;
        pp.push([sx(x), syp(RL.npdf(x, post.m, sd))]);
        base.push([sx(x), yb]);
      }
      DI.svg("path", { d: UI.area(pp, base), fill: C.base, opacity: 0.16 }, s);
      DI.svg("path", { d: UI.path(pp), stroke: C.base, class: "di-svg-series" }, s);
      DI.svg("line", { x1: M.l, x2: W - M.r, y1: yb, y2: yb, class: "di-svg-axis" }, s);
      // the true mean
      DI.svg("line", { x1: sx(mu), x2: sx(mu), y1: yb, y2: yb + 6, stroke: C.ink, "stroke-width": 2 }, s);
      // rug of every observation, the newest one dropping in
      var rugY = yb + 14;
      for (var i = 0; i < st.n; i++) {
        var xi = sx(Math.max(XL, Math.min(XR, data[i])));
        if (st.drop && st.drop.i === i && st.drop.t < 18 && st.n < 40) continue;
        DI.svg("line", { x1: xi, x2: xi, y1: rugY - 4, y2: rugY + 4, stroke: C.avg, "stroke-width": 1, opacity: st.n > 100 ? 0.25 : 0.7 }, s);
      }
      if (st.drop && st.n < 40) {
        var yd = data[st.drop.i], f = Math.min(1, st.drop.t / 18), yy = top + (rugY - top) * DI.ease(f);
        DI.svg("circle", { cx: sx(Math.max(XL, Math.min(XR, yd))), cy: yy, r: 4, fill: C.avg, class: "di-svg-end" }, s);
      }
      [-4, -2, 0, 2, 4].forEach(function (t) { UI.text(s, sx(t), H - 14, String(t), null, "middle"); });
      UI.text(s, W - M.r, H - 1, "return", null, "end");
      UI.text(s, sx(mu) + 5, yb + 2, "", null);
      return post;
    }

    function drawVar() {
      var C = DI.colors(), H = 270, W = cVar.frame(H), s = cVar.svg, M = { l: 40, r: 14, t: 16, b: 52 };
      var s2 = st.sig * st.sig, ymax = (s2 + s2 / (1 + s2)) * 1.15;
      var sx = function (n) { return M.l + Math.log(n) / Math.log(NMAX) * (W - M.l - M.r); }, sy = lin(0, ymax, H - M.b, M.t);
      function epi(n) { return 1 / (1 + n / s2); }
      // at most four gridlines at round values
      var stepT = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1].filter(function (d) { return ymax / d <= 4; })[0] || 1;
      for (var v = 0; v <= ymax + 1e-9; v += stepT) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, v.toFixed(stepT < 0.1 ? 2 : stepT < 1 ? (stepT === 0.25 ? 2 : 1) : 0), null, "end");
      }
      [1, 10, 100, 1000].forEach(function (n) { UI.text(s, sx(n), H - M.b + 16, String(n), null, "middle"); });
      UI.text(s, W - M.r, H - M.b + 32, "observations n", null, "end");
      // the full curves (dashed), and the filled areas up to the current n
      var ale = [], top = [], baseL = [], n, nn = Math.max(1, st.n);
      for (n = 1; n <= NMAX; n = n < 20 ? n + 1 : Math.ceil(n * 1.05)) { top.push([sx(n), sy(s2 + epi(n))]); }
      top.push([sx(NMAX), sy(s2 + epi(NMAX))]);
      DI.svg("path", { d: UI.path(top), stroke: C.base, class: "di-svg-series di-svg-ref-curve" }, s);
      var fillTop = [], fillMid = [];
      for (n = 1; n <= nn; n = n < 20 ? n + 1 : Math.ceil(n * 1.05)) { fillTop.push([sx(n), sy(s2 + epi(n))]); fillMid.push([sx(n), sy(s2)]); baseL.push([sx(n), sy(0)]); }
      fillTop.push([sx(nn), sy(s2 + epi(nn))]); fillMid.push([sx(nn), sy(s2)]); baseL.push([sx(nn), sy(0)]);
      ale.push([sx(1), sy(s2)], [sx(NMAX), sy(s2)]);
      DI.svg("path", { d: UI.path(ale), stroke: C.avg, class: "di-svg-series di-svg-ref-curve" }, s);
      if (st.n) {
        DI.svg("path", { d: UI.area(fillMid, baseL), fill: C.avg, opacity: 0.3 }, s);
        DI.svg("path", { d: UI.area(fillTop, fillMid), fill: C.base, opacity: 0.3 }, s);
        var xe = sx(nn);
        DI.svg("line", { x1: xe, x2: xe, y1: sy(0), y2: sy(s2 + epi(nn)), stroke: C.ink, "stroke-width": 1.25 }, s);
        DI.svg("circle", { cx: xe, cy: sy(s2 + epi(nn)), r: 4, fill: C.base, class: "di-svg-end" }, s);
      }
      DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(0), y2: sy(0), class: "di-svg-axis" }, s);
      UI.text(s, W - M.r - 4, sy(s2) - 6, "aleatoric σ²", "di-svg-label-strong", "end").style.fill = C.avg;
      UI.text(s, sx(1.6), sy(s2 + epi(2)) - 8, "epistemic s²ₙ", "di-svg-label-strong").style.fill = C.base;
    }

    function draw() {
      var C = DI.colors(), post = drawMain();
      drawVar();
      legend();
      stats.n.textContent = String(st.n);
      stats.ale.textContent = (st.sig * st.sig).toFixed(3);
      stats.epi.textContent = post.v.toFixed(post.v < 0.01 ? 4 : 3);
      stats.aleKey.style.background = C.avg;
      stats.epiKey.style.background = C.base;
    }

    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    reset();
    DI.onVisible(host, function () { if (!DI.reducedMotion() && st.n === 0) play(); });
  });

  /* 1b. Telling the two kinds apart, state by state -----------------------------------------
   * The return of a state x is truth(x) plus Gaussian noise of sd noise(x), large in a band of states. An
   * ensemble of ten models predicts it: their spread is the epistemic part, the noise level they predict the
   * aleatoric part. Clicking observes the return of a state, drawn from the true distribution.
   */
  DI.mount("rl-map", function (body) {
    var D = 80, ELL = 0.1, KM = 10, YL = -3.2, YH = 3.2, VMAX = 1.6, NG = 160;
    var OPTS = { s0: 0.3, a: 0.5, h: 0.03, prior: true };
    var feat = new RL.Features(D, ELL, 5), rng = RL.rng(42), members = [], pts = [], k;
    for (var m = 0; m < KM; m++) {
      var th = new Float64Array(D);
      for (var j = 0; j < D; j++) th[j] = RL.gauss(rng);
      members.push({ theta0: th });
    }
    function truth(x) { return 1.3 * Math.sin(TAU * 0.85 * x + 0.4) + 0.4 * Math.cos(TAU * 2.1 * x); }
    function noise(x) { var d = (x - 0.55) / 0.1; return 0.08 + 0.72 * Math.exp(-0.5 * d * d); }
    var obs = RL.rng(19);
    function observe(x) {
      var e = [];
      for (k = 0; k < KM; k++) e.push(RL.gauss(rng));
      pts.push({ x: x, y: truth(x) + noise(x) * RL.gauss(obs), eps: e });
    }
    function resetData() {
      pts = [];
      obs = RL.rng(19);
      // evenly spaced states up to 0.68, and a few more in the noisy band
      for (var i = 0; i <= 16; i++) observe(0.04 + 0.04 * i);
      for (i = 0; i < 6; i++) observe(0.47 + 0.032 * i);
    }
    var st = { truth: false, hover: null }, fit = null;

    var bar = DI.toolbar(body);
    var actions = DI.el("div", "di-actions", bar);
    DI.button(actions, "Observe 10 random states", function () { for (var i = 0; i < 10; i++) observe(rng()); refit(); }, true);
    DI.button(actions, "Reset", function () { resetData(); refit(); });
    DI.toggle(bar, "Random priors", OPTS.prior, function (v) { OPTS.prior = v; refit(); });
    DI.toggle(bar, "Show the truth", st.truth, function (v) { st.truth = v; draw(); });
    var hint = DI.el("p", "di-hint", body, "Click a state to observe its return; hold to keep observing.");
    var main = UI.chart(body, "Ten models fitted to the same observed returns", "Ten ensemble members fitted to the observed returns, with the noise level they predict");
    main.svg.classList.add("di-clickable");
    var strip = UI.chart(body, "Variance of the next return, by state", "The variance of the predicted return at each state, split into the predicted noise (aleatoric) and the disagreement of the members (epistemic)");
    var legend = UI.legend(body, [
      { label: "ensemble members: their spread is epistemic", color: "base" },
      { label: "predicted noise, ±2 sd: aleatoric", color: function (C) { return alpha(C.avg, 0.5); } },
      { label: "observed returns", color: "ink", dot: true }
    ]);
    var tip = DI.tooltip(body);
    var M = { l: 36, r: 12, t: 12, b: 30 }, geo = null;

    function refit() { fit = RL.fitHetero(feat, pts, members, OPTS); draw(); }

    function draw() {
      var C = DI.colors(), H = 290, W = main.frame(H), s = main.svg, i, x;
      var sx = lin(0, 1, M.l, W - M.r), sy = lin(YL, YH, H - M.b, M.t);
      function cy(v) { return sy(Math.max(YL - 0.2, Math.min(YH + 0.2, v))); }
      geo = { sx: sx, sy: sy, W: W, H: H };
      [-2, 0, 2].forEach(function (v) {
        DI.svg("line", { x1: M.l, x2: W - M.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, M.l - 6, sy(v) + 4, String(v), null, "end");
      });
      [0, 0.25, 0.5, 0.75, 1].forEach(function (v) { UI.text(s, sx(v), H - M.b + 16, String(v), null, "middle"); });
      UI.text(s, W - M.r, H - 1, "state", null, "end");
      UI.text(s, M.l, 9, "return", null);
      // per state: the members, their mean, their variance, the predicted noise
      var curves = fit.thetas.map(function () { return []; }), up = [], lo = [], ale = [], epi = [], exact = [];
      for (i = 0; i <= NG; i++) {
        x = i / NG;
        var ph = feat.phi(x), a1 = 0, a2 = 0;
        fit.thetas.forEach(function (th, kk) { var v = RL.dot(th, ph); curves[kk].push([sx(x), cy(v)]); a1 += v; a2 += v * v; });
        a1 /= KM;
        var nv = fit.noise(x), sd = Math.sqrt(nv);
        up.push([sx(x), cy(a1 + 2 * sd)]); lo.push([sx(x), cy(a1 - 2 * sd)]);
        ale.push(nv);
        epi.push(Math.max(0, a2 / KM - a1 * a1) * KM / (KM - 1));
        exact.push(fit.variance(x));
      }
      DI.svg("path", { d: UI.area(up, lo), fill: C.avg, opacity: 0.2 }, s);
      if (st.truth) {
        var tu = [], tl = [], tm = [];
        for (i = 0; i <= NG; i++) { x = i / NG; tm.push([sx(x), sy(truth(x))]); tu.push([sx(x), sy(truth(x) + 2 * noise(x))]); tl.push([sx(x), sy(truth(x) - 2 * noise(x))]); }
        [tm, tu, tl].forEach(function (p, q) { DI.svg("path", { d: UI.path(p), stroke: C.ink, class: "di-svg-series di-svg-dashed", "stroke-width": q ? 1 : 1.5, opacity: q ? 0.45 : 0.7 }, s); });
      }
      curves.forEach(function (c) { DI.svg("path", { d: UI.path(c), stroke: C.base, class: "di-svg-series", "stroke-width": 1.3, opacity: 0.7 }, s); });
      pts.forEach(function (p) { DI.svg("circle", { cx: sx(p.x), cy: cy(p.y), r: pts.length > 80 ? 2.6 : 3.8, class: "di-svg-obs" }, s); });
      if (st.hover !== null) DI.svg("line", { x1: sx(st.hover), x2: sx(st.hover), y1: M.t, y2: H - M.b, class: "di-svg-guide" }, s);

      // the strip: stacked variances, aleatoric at the bottom, epistemic on top
      var H2 = 150, W2 = strip.frame(H2), s2 = strip.svg, sx2 = lin(0, 1, M.l, W2 - M.r), sy2 = lin(0, VMAX, H2 - 24, 8);
      function cv(v) { return sy2(Math.min(VMAX, v)); }
      [0, 0.5, 1, 1.5].forEach(function (v) {
        DI.svg("line", { x1: M.l, x2: W2 - M.r, y1: sy2(v), y2: sy2(v), class: "di-svg-grid" }, s2);
        UI.text(s2, M.l - 6, sy2(v) + 4, String(v), null, "end");
      });
      var base = [], la = [], le = [], lx = [];
      for (i = 0; i <= NG; i++) {
        var X = sx2(i / NG);
        base.push([X, sy2(0)]); la.push([X, cv(ale[i])]); le.push([X, cv(ale[i] + epi[i])]); lx.push([X, cv(ale[i] + exact[i])]);
      }
      DI.svg("path", { d: UI.area(la, base), fill: C.avg, opacity: 0.55 }, s2);
      DI.svg("path", { d: UI.area(le, la), fill: C.base, opacity: 0.45 }, s2);
      DI.svg("path", { d: UI.path(le), stroke: C.base, class: "di-svg-series", "stroke-width": 1.5 }, s2);
      if (!OPTS.prior) {
        DI.svg("path", { d: UI.path(lx), stroke: C.ink, class: "di-svg-series di-svg-dashed", "stroke-width": 1.25, opacity: 0.6 }, s2);
        var im = 0;
        for (i = 0; i <= NG; i++) if (exact[i] > exact[im]) im = i;
        UI.text(s2, Math.min(W2 - M.r - 4, sx2(im / NG)), cv(ale[im] + exact[im]) - 6, "what the ensemble should say", null, "end");
      }
      pts.forEach(function (p) { DI.svg("line", { x1: sx2(p.x), x2: sx2(p.x), y1: H2 - 24, y2: H2 - 19, stroke: C.ink, "stroke-width": 1, opacity: 0.6 }, s2); });
      UI.text(s2, W2 - M.r, H2 - 4, "state", null, "end");
      // label each part where it is thickest
      var ia = 0, ie = 0;
      for (i = 0; i <= NG; i++) { if (ale[i] > ale[ia]) ia = i; if (epi[i] > epi[ie]) ie = i; }
      if (ale[ia] > 0.12) UI.text(s2, sx2(ia / NG), cv(ale[ia] / 2) + 4, "aleatoric", "di-svg-label-strong", "middle").style.fill = DI.isDark() ? C.ink : "#5a2a0f";
      if (epi[ie] > 0.15) UI.text(s2, sx2(ie / NG), cv(ale[ie] + epi[ie] / 2) + 4, "epistemic", "di-svg-label-strong", "middle").style.fill = DI.isDark() ? C.ink : "#0d2c5a";
      if (st.hover !== null) {
        var hi = Math.round(st.hover * NG);
        DI.svg("line", { x1: sx2(st.hover), x2: sx2(st.hover), y1: 8, y2: H2 - 24, class: "di-svg-guide" }, s2);
        st.readout = { ale: ale[hi], epi: epi[hi] };
      }
      legend();
    }

    // press to observe the return of a state; holding keeps observing it
    var holdTimer = null, holdX = null;
    function stateAt(e) {
      if (!geo) return null;
      var r = main.svg.getBoundingClientRect(), px = (e.clientX - r.left) * geo.W / r.width;
      var x = (px - M.l) / (geo.W - M.l - M.r);
      return x < 0 || x > 1 ? null : x;
    }
    function stopHold() { if (holdTimer) clearInterval(holdTimer); holdTimer = null; }
    main.svg.addEventListener("pointerdown", function (e) {
      holdX = stateAt(e);
      if (holdX === null) return;
      e.preventDefault();
      observe(holdX); refit();
      stopHold();
      holdTimer = setInterval(function () { observe(holdX); refit(); }, 90);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { main.svg.addEventListener(ev, stopHold); });
    function hover(e, el) {
      var r = el.getBoundingClientRect(), W = +el.getAttribute("viewBox").split(" ")[2];
      var x = ((e.clientX - r.left) * W / r.width - M.l) / (W - M.l - M.r);
      if (x < 0 || x > 1) { st.hover = null; tip.hide(); draw(); return; }
      st.hover = x;
      draw();
      var C = DI.colors(), p = DI.pointer(e, body);
      tip.show(p.x, p.y, [
        { value: st.readout.ale.toFixed(3), label: "aleatoric (predicted noise variance)", color: C.avg },
        { value: st.readout.epi.toFixed(3), label: "epistemic (variance across members)", color: C.base },
        { value: "state " + x.toFixed(2) }
      ]);
    }
    [main.svg, strip.svg].forEach(function (el) {
      el.addEventListener("pointermove", function (e) { hover(e, el); });
      el.addEventListener("pointerleave", function () { st.hover = null; tip.hide(); draw(); });
    });

    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    resetData();
    refit();
    hint.style.marginTop = "0.2rem";
  });

  /* 2. One distributional Bellman backup ------------------------------------------------
   * Z(s, a) = r + gamma Z(S'), S' = s1 with probability p, s2 otherwise. Stages: the next returns,
   * discount, reward, mix, projection onto a categorical representation (C51).
   */
  DI.mount("rl-backup", function (body) {
    var XL = -2, XR = 10, NX = 600, GAMMA = 0.8, R = 1, VMIN = -1, VMAX = 9;
    var xs = [];
    for (var i = 0; i <= NX; i++) xs.push(XL + (XR - XL) * i / NX);
    function f1(x) { return RL.npdf(x, 6, 0.7); }
    function f2(x) { return 0.5 * RL.npdf(x, 1.2, 0.5) + 0.5 * RL.npdf(x, 5, 0.6); }
    var M1 = 6, M2 = 0.5 * 1.2 + 0.5 * 5;
    var STAGES = [
      { value: 0, label: "Next returns", g: 1, r: 0, hint: "The returns from the two possible next states, s₁ and s₂, each weighted by its probability." },
      { value: 1, label: "Discount", g: GAMMA, r: 0, hint: "Discount: future returns are multiplied by γ = 0.8, which shrinks both distributions towards zero." },
      { value: 2, label: "Reward", g: GAMMA, r: R, hint: "Reward: the reward r = 1 is added to every return, which shifts both distributions." },
      { value: 3, label: "Mix", g: GAMMA, r: R, hint: "Mix: the two weighted distributions are summed. This is the target distribution of Z(s, a)." },
      { value: 4, label: "Project", g: GAMMA, r: R, hint: "" }
    ];
    var st = { stage: 0, from: 0, t: 1, p: 0.5, K: 21, raf: null };

    var bar = DI.toolbar(body);
    var stepSeg = DI.segmented(bar, "Step", STAGES, st.stage, function (v) { go(v); });
    stepSeg.el.classList.add("di-steps");
    var bar2 = DI.toolbar(body);
    DI.slider(bar2, "Probability of {s₁}", { min: 0.1, max: 0.9, step: 0.05, value: st.p, format: function (v) { return v.toFixed(2); } }, function (v) { st.p = v; draw(); });
    // changing the number of atoms jumps to the projection step
    function toProjection() { if (st.stage < 4) { stepSeg.set(4, true); go(4); } else draw(); }
    DI.slider(bar2, "Atoms", { min: 5, max: 41, step: 2, value: st.K, format: function (v) { return String(v); } }, function (v) { st.K = v; toProjection(); });
    var hint = DI.el("p", "di-hint", body);
    var chart = UI.chart(body, null, "The distributions of the returns during one distributional Bellman backup");
    var legend = UI.legend(body, [
      { label: "from s₁ (probability p)", color: "base" },
      { label: "from s₂ (probability 1 − p)", color: "max" },
      { label: "target Z(s, a)", color: "ink" },
      { label: "atoms of the representation", color: "accent", dot: true },
      { label: "mean", color: "ink", dash: true }
    ]);

    function go(v) {
      // start from wherever the drawing is, even in the middle of a transition
      st.from = st.from + (st.stage - st.from) * DI.ease(st.t);
      st.stage = v;
      st.t = 0;
      if (st.raf) cancelAnimationFrame(st.raf);
      if (DI.reducedMotion()) { st.t = 1; draw(); return; }
      var t0 = null, dur = Math.min(1400, 300 + 450 * Math.abs(v - st.from));
      function frame(ts) {
        if (t0 === null) t0 = ts;
        st.t = Math.min(1, (ts - t0) / dur);
        draw();
        if (st.t < 1) st.raf = requestAnimationFrame(frame); else st.raf = null;
      }
      st.raf = requestAnimationFrame(frame);
    }

    // the state of the drawing at a continuous stage u in [0, 4]
    function stateAt(u) {
      var a = Math.floor(Math.min(u, 3.999)), f = u - a, A = STAGES[a], B = STAGES[Math.min(4, a + 1)];
      return {
        g: A.g + (B.g - A.g) * f, r: A.r + (B.r - A.r) * f,
        mix: u <= 3 ? Math.max(0, u - 2) : 1,
        proj: Math.max(0, u - 3)
      };
    }

    function draw() {
      var C = DI.colors(), H = 300, W = chart.frame(H), s = chart.svg, M = { l: 12, r: 12, t: 14, b: 36 };
      var u = st.from + (st.stage - st.from) * DI.ease(st.t), S = stateAt(u), p = st.p;
      var sx = lin(XL, XR, M.l, W - M.r), yb = H - M.b;
      // densities after the affine map x -> r + g x
      var d1 = [], d2 = [], tot = [], k;
      for (k = 0; k <= NX; k++) {
        var z = (xs[k] - S.r) / S.g;
        d1.push(p * f1(z) / S.g);
        d2.push((1 - p) * f2(z) / S.g);
        tot.push(d1[k] + d2[k]);
      }
      var peak = 0;
      for (k = 0; k <= NX; k++) peak = Math.max(peak, d1[k] + S.mix * d2[k], d2[k]);
      var top = Math.max(peak, 0.42) * 1.1, sy = lin(0, top, yb, M.t);
      var fade = 1 - 0.7 * S.proj;
      var base = [], c1 = [], c2b = [], c2 = [];
      for (k = 0; k <= NX; k++) {
        var X = sx(xs[k]);
        base.push([X, yb]);
        c1.push([X, sy(d1[k])]);
        c2b.push([X, sy(S.mix * d1[k])]);
        c2.push([X, sy(S.mix * d1[k] + d2[k])]);
      }
      DI.svg("path", { d: UI.area(c1, base), fill: C.base, opacity: 0.22 * fade }, s);
      DI.svg("path", { d: UI.path(c1), stroke: C.base, class: "di-svg-series", opacity: fade }, s);
      DI.svg("path", { d: UI.area(c2, c2b), fill: C.max, opacity: 0.22 * fade }, s);
      DI.svg("path", { d: UI.path(c2), stroke: C.max, class: "di-svg-series", opacity: fade }, s);
      // once mixed, the outline is the target distribution
      if (S.mix > 0) DI.svg("path", { d: UI.path(c2), stroke: C.ink, class: "di-svg-series", "stroke-width": 2.25, opacity: S.mix * fade }, s);
      DI.svg("line", { x1: M.l, x2: W - M.r, y1: yb, y2: yb, class: "di-svg-axis" }, s);
      // projection: stems with heights proportional to their probabilities
      var atoms = null;
      if (S.proj > 0) {
        atoms = RL.projectCategorical(xs, tot, st.K, VMIN, VMAX);
        var pmax = 0;
        atoms.forEach(function (a) { pmax = Math.max(pmax, a.p); });
        var scale = (yb - M.t) * 0.86 / pmax * S.proj;
        DI.svg("line", { x1: sx(VMIN), x2: sx(VMAX), y1: yb + 6, y2: yb + 6, stroke: C.muted, "stroke-width": 1, opacity: 0.6 * S.proj }, s);
        atoms.forEach(function (a) {
          var X = sx(a.x), Y = yb - a.p * scale;
          DI.svg("line", { x1: X, x2: X, y1: yb, y2: Y, stroke: C.accent, "stroke-width": 2 }, s);
          DI.svg("circle", { cx: X, cy: Y, r: 3.2, fill: C.accent, class: "di-svg-end" }, s);
        });
      }
      // the mean of the (unprojected) distribution: all that expected-value RL keeps
      var mean = S.r + S.g * (p * M1 + (1 - p) * M2), xm = sx(mean);
      DI.svg("line", { x1: xm, x2: xm, y1: M.t + 14, y2: yb, stroke: C.ink, "stroke-width": 1.25, "stroke-dasharray": "4 4", opacity: 0.75 }, s);
      UI.text(s, xm + 5, M.t + 12, "mean " + mean.toFixed(2), "di-svg-label-strong");
      [-2, 0, 2, 4, 6, 8, 10].forEach(function (t) { UI.text(s, sx(t), H - 14, String(t), null, "middle"); });
      UI.text(s, W - M.r, H - 1, "return", null, "end");
      if (st.stage === 4) {
        hint.textContent = "Project: the target is replaced by " + st.K + " atoms at fixed returns between −1 and 9; only their probabilities are learned (C51). The projection keeps the mean.";
      } else hint.textContent = STAGES[st.stage].hint;
      legend();
    }

    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    draw();
  });

  /* 3. Risk: walkers on a slippery cliff ----------------------------------------------------
   * The policy maximizes the CVaR of the return at level alpha: the mean of the worst alpha fraction of returns.
   */
  DI.mount("rl-cliff", function (body, host) {
    var GW = 12, GH = 4, SLIP = 0.1, FALL = 25, K = 90, NWALK = 120;
    var ALPHAS = [1, 0.5, 0.3, 0.2, 0.1, 0.05];
    var M = new RL.Cliff(GW, GH, SLIP, FALL, K), cache = {};
    var st = { ai: 0, walkers: [], frame: 0, seed: 1 };
    function solved() {
      var a = ALPHAS[st.ai];
      if (!cache[a]) {
        var p = M.cvarPolicy(a), o = M.outcomes(p.pol), mean = -FALL * o.fall;
        for (var k = 1; k <= K; k++) mean -= k * o.arr[k];
        cache[a] = { pol: p.pol, cvar: p.cvar, out: o, mean: mean };
      }
      return cache[a];
    }

    var bar = DI.toolbar(body);
    DI.slider(bar, "Risk level {α}", { min: 0, max: ALPHAS.length - 1, step: 1, value: st.ai, format: function (v) { return ALPHAS[v] === 1 ? "1 (the mean)" : String(ALPHAS[v]); } },
      function (v) { st.ai = v; st.walkers = []; draw(); });
    var actions = DI.el("div", "di-actions", bar);
    var walkBtn = DI.button(actions, "Release " + NWALK + " walkers", function () { release(); }, true);

    var canvas = DI.canvas(body, GW / GH * 0.92);
    canvas.setAttribute("aria-label", "A grid with a cliff along the bottom edge between the start and the goal, the route of the policy and the expected visits of each cell");
    var count = DI.el("div", "di-readout", body);
    var hist = UI.chart(body, "Distribution of the return", "The exact distribution of the return of the policy, with the worst alpha fraction shaded");
    var stats = DI.stats(body, [
      { key: "mean", label: "Mean return" },
      { key: "cvar", label: "Mean of the worst {α}" },
      { key: "fall", label: "Probability of falling" }
    ]);

    function geom(f) {
      var pad = 6, cw = (f.w - 2 * pad) / GW, ch = (f.h - 2 * pad) / GH;
      return { pad: pad, cw: cw, ch: ch, cx: function (s) { return pad + ((s % GW) + 0.5) * cw; }, cy: function (s) { return pad + (((s / GW) | 0) + 0.5) * ch; } };
    }

    function drawGrid() {
      // taller cells on narrow screens
      canvas._aspect = canvas.clientWidth < 520 ? 2.2 : GW / GH * 0.92;
      var C = DI.colors(), f = DI.fit(canvas), ctx = f.ctx, g = geom(f), S = solved(), dark = DI.isDark();
      ctx.clearRect(0, 0, f.w, f.h);
      var occMax = 0, s;
      for (s = 0; s < M.NS; s++) if (!M.kind(s)) occMax = Math.max(occMax, S.out.occ[s]);
      for (s = 0; s < M.NS; s++) {
        var x = g.pad + (s % GW) * g.cw, y = g.pad + ((s / GW) | 0) * g.ch, kd = M.kind(s);
        ctx.fillStyle = kd === 1 ? alpha(C.critical, dark ? 0.32 : 0.2) : dark ? "#2a2b2f" : "#ffffff";
        ctx.fillRect(x + 1, y + 1, g.cw - 2, g.ch - 2);
        if (!kd && S.out.occ[s] > 0) {
          ctx.fillStyle = alpha(C.accent, 0.42 * Math.sqrt(S.out.occ[s] / occMax));
          ctx.fillRect(x + 1, y + 1, g.cw - 2, g.ch - 2);
        }
      }
      // the cliff label, start and goal
      ctx.save();
      ctx.font = "600 12px Roboto, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = C.critical;
      ctx.fillText("cliff", g.pad + GW / 2 * g.cw, g.cy(M.start));
      ctx.fillStyle = C.ink;
      ctx.fillText("start", g.cx(M.start), g.cy(M.start));
      ctx.fillText("goal", g.cx(M.goal), g.cy(M.goal));
      ctx.restore();
      // the route: the intended moves from the start
      var s1 = M.start, k = 0, pts = [[g.cx(s1), g.cy(s1)]];
      while (!M.kind(s1) && k < 40) {
        var a = S.pol[k * M.NS + s1], xx = s1 % GW + RL.MOVES[a][0], yy = ((s1 / GW) | 0) + RL.MOVES[a][1];
        xx = Math.min(GW - 1, Math.max(0, xx)); yy = Math.min(GH - 1, Math.max(0, yy));
        s1 = yy * GW + xx; k++;
        pts.push([g.cx(s1), g.cy(s1)]);
      }
      ctx.save();
      ctx.strokeStyle = C.accent; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath();
      pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.globalAlpha = st.walkers.length ? 0.35 : 0.9;
      ctx.stroke();
      ctx.restore();
      // walkers
      var walking = 0, done = 0, fell = 0;
      st.walkers.forEach(function (w) {
        var t = DI.ease(Math.min(1, w.t)), x0 = g.cx(w.from) + w.jx * g.cw, y0 = g.cy(w.from) + w.jy * g.ch;
        var x1 = g.cx(w.s) + w.jx * g.cw, y1 = g.cy(w.s) + w.jy * g.ch, X = x0 + (x1 - x0) * t, Y = y0 + (y1 - y0) * t;
        if (w.state === "fell") {
          fell++;
          ctx.globalAlpha = Math.max(0.25, 1 - w.age / 40);
          DI.dot(ctx, X, Y, 2.6, C.critical, C.surface);
          ctx.globalAlpha = 1;
        } else {
          if (w.state === "done") done++; else walking++;
          DI.dot(ctx, X, Y, 2.6, C.ink, C.surface);
        }
      });
      if (st.walkers.length) count.textContent = NWALK + " walkers: " + done + " reached the goal, " + fell + " fell" + (walking ? ", " + walking + " still walking" : "") + ".";
      else count.textContent = "Shaded cells: how often the policy visits them. Line: its route when it does not slip.";
    }

    function drawHist() {
      var C = DI.colors(), S = solved(), H = 210, W = hist.frame(H), s = hist.svg, Mg = { l: 40, r: 14, t: 18, b: 36 };
      var lo = -42, hi = -11, sx = lin(lo - 0.5, hi + 0.5, Mg.l, W - Mg.r), bw = sx(1) - sx(0);
      var mass = {}, k, pmax = 0;
      for (k = 1; k <= K; k++) if (S.out.arr[k] > 0) mass[-k] = (mass[-k] || 0) + S.out.arr[k];
      var fallM = S.out.fall;
      for (k = lo; k <= hi; k++) pmax = Math.max(pmax, (mass[k] || 0) + (k === -FALL ? fallM : 0));
      var sy = lin(0, Math.max(pmax, 0.25) * 1.08, H - Mg.b, Mg.t);
      [0, 0.1, 0.2, 0.3].forEach(function (v) {
        if (v > Math.max(pmax, 0.25) * 1.08) return;
        DI.svg("line", { x1: Mg.l, x2: W - Mg.r, y1: sy(v), y2: sy(v), class: "di-svg-grid" }, s);
        UI.text(s, Mg.l - 6, sy(v) + 4, v.toFixed(1), null, "end");
      });
      // the worst alpha of the outcomes: a band from the left up to the point where their mass reaches alpha
      var a = ALPHAS[st.ai], left = a, outs = [], xTail = null;
      for (k = lo; k <= hi; k++) {
        var mk = mass[k] || 0, fk = k === -FALL ? fallM : 0;
        if (fk) outs.push({ k: k, m: fk, fall: true });
        if (mk) outs.push({ k: k, m: mk, fall: false });
      }
      var tot = {};
      outs.forEach(function (o) { tot[o.k] = (tot[o.k] || 0) + o.m; });
      for (k = lo; k <= hi && xTail === null; k++) {
        if (!tot[k]) continue;
        if (tot[k] >= left - 1e-12) xTail = sx(k) - bw * 0.42 + bw * 0.84 * Math.min(1, left / tot[k]);
        else left -= tot[k];
      }
      if (a < 1 && xTail !== null) {
        DI.svg("rect", { x: Mg.l, y: Mg.t, width: xTail - Mg.l, height: sy(0) - Mg.t, fill: C.accent, opacity: 0.09 }, s);
        DI.svg("line", { x1: xTail, x2: xTail, y1: Mg.t, y2: sy(0), stroke: C.accent, "stroke-width": 1, opacity: 0.5 }, s);
        UI.text(s, Mg.l + 6, Mg.t + 12, "worst " + Math.round(a * 100) + "%", "di-svg-label-strong").style.fill = C.accent;
      }
      var stackAt = {};
      outs.forEach(function (o) {
        var y0 = stackAt[o.k] || 0, x = sx(o.k) - bw * 0.42, w = bw * 0.84;
        DI.svg("rect", { x: x, y: sy(y0 + o.m), width: w, height: sy(y0) - sy(y0 + o.m), fill: o.fall ? C.critical : C.muted, opacity: o.fall ? 0.85 : 0.5 }, s);
        stackAt[o.k] = y0 + o.m;
      });
      DI.svg("line", { x1: Mg.l, x2: W - Mg.r, y1: sy(0), y2: sy(0), class: "di-svg-axis" }, s);
      [-40, -35, -30, -25, -20, -15].forEach(function (t) { UI.text(s, sx(t), H - Mg.b + 15, String(t), null, "middle"); });
      UI.text(s, W - Mg.r, H - 3, "return", null, "end");
      UI.text(s, Mg.l, 10, "probability", null);
      UI.text(s, sx(-FALL), sy(stackAt[-FALL] || 0) - 6, "fell", "di-svg-label-strong", "middle").style.fill = C.critical;
      // mean and CVaR
      function vline(v, label, col, dy) {
        var x = sx(v);
        DI.svg("line", { x1: x, x2: x, y1: Mg.t, y2: sy(0), stroke: col, "stroke-width": 1.5, "stroke-dasharray": "4 4" }, s);
        UI.text(s, x + 4, Mg.t + dy, label, "di-svg-label-strong").style.fill = col;
      }
      vline(S.mean, "mean", C.ink, 4);
      if (a < 1) vline(S.cvar, "their mean", C.accent, 18);
      stats.mean.textContent = S.mean.toFixed(1);
      stats.cvar.textContent = S.cvar.toFixed(1);
      stats.fall.textContent = (100 * S.out.fall).toFixed(1) + "%";
    }

    function draw() { drawGrid(); drawHist(); }

    var rng = RL.rng(11);
    function release() {
      st.walkers = [];
      for (var i = 0; i < NWALK; i++) {
        st.walkers.push({ s: M.start, from: M.start, k: 0, t: 1, state: "walk", age: 0, jx: (rng() - 0.5) * 0.5, jy: (rng() - 0.5) * 0.5 });
      }
      st.frame = 0;
      walkBtn.disabled = true;
      loop.start();
    }
    var STEP = 9;
    var loop = UI.loop(function () {
      var S = solved(), any = false;
      st.frame++;
      st.walkers.forEach(function (w) {
        w.t += 1 / STEP;
        if (w.state === "fell") w.age++;
      });
      if (st.frame % STEP === 0) {
        st.walkers.forEach(function (w) {
          if (w.state !== "walk") return;
          var tr = M.step(w.s, S.pol[w.k * M.NS + w.s], rng);
          w.from = w.s; w.s = tr[0]; w.k++; w.t = 0;
          if (tr[2] === 1) w.state = "fell";
          else if (tr[2] === 2) w.state = "done";
          else if (w.k >= K - 1) w.state = "done";
        });
      }
      st.walkers.forEach(function (w) { if (w.state === "walk" || w.t < 1 || (w.state === "fell" && w.age < 40)) any = true; });
      drawGrid();
      return any;
    }, function () { walkBtn.disabled = false; });

    DI.onTheme(draw);
    DI.onResize(draw);
    UI.symbolize(body);
    draw();
    DI.onVisible(host, function () { if (!DI.reducedMotion() && !st.walkers.length) release(); });
  });
})(window);
