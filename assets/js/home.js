/*
 * Front page figures, in the visual language of the Docta Ignorantia notes:
 *   bo         a Bayesian optimizer (GP-UCB) on a random 1-D function;
 *   symmetry   a standard model next to one that knows the objective is mirror-symmetric;
 *   tracking   an optimizer following the maximum of a function that keeps changing.
 * Plus click-to-play videos. ES5 only: the Docker build minifies JS with uglifier.
 * Colours come from CSS (classes hb-*, hs-*), so dark mode needs no JS.
 */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* Helpers -------------------------------------------------------------- */

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gauss(rand) {
    var u = 1 - rand(), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function clamp01(t) { return t < 0 ? 0 : (t > 1 ? 1 : t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function lerpArr(a, b, t) {
    var out = new Array(a.length);
    for (var i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * t;
    return out;
  }

  function mean(a) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i];
    return s / a.length;
  }

  function grid(x0, x1, n) {
    var xs = [];
    for (var i = 0; i < n; i++) xs.push(x0 + (x1 - x0) * i / (n - 1));
    return xs;
  }

  // Squared-exponential kernel with unit variance.
  function se(ls) {
    return function (a, b) {
      var d = (a - b) / ls;
      return Math.exp(-0.5 * d * d);
    };
  }

  function el(name, cls, parent) {
    var node = document.createElementNS(NS, name);
    if (cls) node.setAttribute("class", cls);
    if (parent) parent.appendChild(node);
    return node;
  }

  function div(cls, parent, text) {
    var node = document.createElement("div");
    node.className = cls;
    if (text) node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  function newSeed() { return (Date.now() % 100000) + 7; }

  /* Gaussian process ----------------------------------------------------- */

  function cholesky(K, n) {
    var L = [], i, j, k, s;
    for (i = 0; i < n; i++) L.push(new Array(n));
    for (i = 0; i < n; i++) {
      for (j = 0; j <= i; j++) {
        s = K[i][j];
        for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) L[i][i] = Math.sqrt(Math.max(s, 1e-12));
        else L[i][j] = s / L[j][j];
      }
      for (j = i + 1; j < n; j++) L[i][j] = 0;
    }
    return L;
  }

  function solveLower(L, b, n) {
    var x = [], i, k, s;
    for (i = 0; i < n; i++) {
      s = b[i];
      for (k = 0; k < i; k++) s -= L[i][k] * x[k];
      x.push(s / L[i][i]);
    }
    return x;
  }

  // A zero-mean GP with a fixed unit-variance kernel; inputs are whatever the kernel takes.
  function GP(kern, noise) {
    this.kern = kern;
    this.noise = noise;
    this.n = 0;
  }

  GP.prototype.fit = function (X, Y) {
    var n = X.length, i, j, k;
    this.X = X.slice();
    this.n = n;
    if (!n) return this;
    var K = [];
    for (i = 0; i < n; i++) {
      K.push([]);
      for (j = 0; j < n; j++) K[i].push(this.kern(X[i], X[j]) + (i === j ? this.noise : 0));
    }
    this.L = cholesky(K, n);
    var z = solveLower(this.L, Y, n);
    this.alpha = new Array(n);
    for (i = n - 1; i >= 0; i--) {             // back substitution with L^T
      var s = z[i];
      for (k = i + 1; k < n; k++) s -= this.L[k][i] * this.alpha[k];
      this.alpha[i] = s / this.L[i][i];
    }
    return this;
  };

  GP.prototype.predict = function (xs) {
    var m = [], sd = [], n = this.n, i, j;
    for (i = 0; i < xs.length; i++) {
      if (!n) { m.push(0); sd.push(1); continue; }
      var kx = new Array(n), mu = 0, q = 0;
      for (j = 0; j < n; j++) { kx[j] = this.kern(xs[i], this.X[j]); mu += kx[j] * this.alpha[j]; }
      var v = solveLower(this.L, kx, n);
      for (j = 0; j < n; j++) q += v[j] * v[j];
      m.push(mu);
      sd.push(Math.sqrt(Math.max(1 - q, 0)));
    }
    return { mean: m, sd: sd };
  };

  // A draw from the GP prior with a squared-exponential kernel (random Fourier features).
  function draw1d(rand, ls, M) {
    var w = [], b = [], s = Math.sqrt(2 / M);
    for (var m = 0; m < M; m++) { w.push(gauss(rand) / ls); b.push(2 * Math.PI * rand()); }
    return function (x) {
      var y = 0;
      for (var m = 0; m < M; m++) y += Math.cos(w[m] * x + b[m]);
      return s * y;
    };
  }

  /* Strip: one plot in the house style ----------------------------------- */

  var Y_LO = -3, Y_HI = 3.2, BETA = 2;

  function Strip(host, x0, x1, hDesk, hMob) {
    this.host = host;
    this.x0 = x0;
    this.x1 = x1;
    this.hDesk = hDesk;
    this.hMob = hMob;
    var svg = this.svg = el("svg", "hb-svg", host);
    svg.setAttribute("aria-hidden", "true");
    this.band = el("path", "hb-band", svg);
    this.base = el("line", "hb-base", svg);
    this.under = el("g", null, svg);
    this.truth = el("path", "hb-truth", svg);
    this.mean = el("path", "hb-mean", svg);
    this.over = el("g", null, svg);
    this.dots = el("g", "hb-obs", svg);
    this.measure();
  }

  Strip.prototype.measure = function () {
    this.w = Math.max(this.host.clientWidth, 200);
    this.h = this.w < 520 ? this.hMob : this.hDesk;
    this.svg.setAttribute("viewBox", "0 0 " + this.w + " " + this.h);
    this.svg.setAttribute("width", this.w);
    this.svg.setAttribute("height", this.h);
  };

  Strip.prototype.px = function (x) { return 6 + (x - this.x0) / (this.x1 - this.x0) * (this.w - 12); };
  Strip.prototype.py = function (y) {
    var c = Math.max(Y_LO, Math.min(Y_HI, y));
    return 8 + (Y_HI - c) / (Y_HI - Y_LO) * (this.h - 16);
  };

  Strip.prototype.path = function (xs, ys) {
    var d = "";
    for (var i = 0; i < xs.length; i++) d += (i ? "L" : "M") + this.px(xs[i]).toFixed(1) + "," + this.py(ys[i]).toFixed(1);
    return d;
  };

  Strip.prototype.curves = function (xs, truth, m, sd) {
    var up = [], i;
    for (i = 0; i < xs.length; i++) up.push(m[i] + BETA * sd[i]);
    var d = this.path(xs, up);
    for (i = xs.length - 1; i >= 0; i--) d += "L" + this.px(xs[i]).toFixed(1) + "," + this.py(m[i] - BETA * sd[i]).toFixed(1);
    this.band.setAttribute("d", d + "Z");
    this.truth.setAttribute("d", this.path(xs, truth));
    this.mean.setAttribute("d", this.path(xs, m));
    this.base.setAttribute("x1", this.px(this.x0));
    this.base.setAttribute("x2", this.px(this.x1));
    this.base.setAttribute("y1", this.h - 0.5);
    this.base.setAttribute("y2", this.h - 0.5);
  };

  // pts: [{ x, y, o: opacity, ring: true for an echo }]
  Strip.prototype.points = function (pts) {
    var g = this.dots;
    while (g.childNodes.length > pts.length) g.removeChild(g.lastChild);
    while (g.childNodes.length < pts.length) el("circle", null, g);
    for (var i = 0; i < pts.length; i++) {
      var c = g.childNodes[i], p = pts[i];
      c.setAttribute("cx", this.px(p.x));
      c.setAttribute("cy", this.py(p.y));
      c.setAttribute("r", p.ring ? 3.3 : 3.6);
      c.setAttribute("class", p.ring ? "hb-echo" : "hb-dot");
      c.style.opacity = p.o === undefined ? 1 : p.o;
    }
  };

  Strip.prototype.vline = function (line, x, yTop) {
    var gx = this.px(x);
    line.setAttribute("x1", gx);
    line.setAttribute("x2", gx);
    line.setAttribute("y1", yTop === undefined ? 0 : this.py(yTop));
    line.setAttribute("y2", this.h);
  };

  /* Animation loop: runs only while the figure is on screen -------------- */

  function animate(host, tick) {
    var visible = true, last = null;
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
      }).observe(host);
    }
    function frame(now) {
      if (last === null) last = now;
      var dt = Math.min(now - last, 60);
      last = now;
      if (visible && !document.hidden) tick(dt);
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  function onResize(fn) {
    var timer = null;
    window.addEventListener("resize", function () {
      clearTimeout(timer);
      timer = setTimeout(fn, 100);
    });
  }

  /* Figure 1: a Bayesian optimizer at work ------------------------------- */

  var BO_LS = 0.075, BO_GRID = 241, BO_STEPS = 9;

  function BORun(seed) {
    var rand = rng(seed), xs = this.xs = grid(0, 1, BO_GRID), f, i, best = -Infinity, arg = 0;
    // Keep functions whose maximum is inside the domain and stands out a little.
    for (var tries = 0; tries < 40; tries++) {
      f = draw1d(rand, BO_LS, 90);
      best = -Infinity;
      for (i = 0; i < BO_GRID; i++) { var y = f(xs[i]); if (y > best) { best = y; arg = xs[i]; } }
      if (arg > 0.06 && arg < 0.94 && best > 1.2) break;
    }
    this.f = f;
    this.truth = [];
    for (i = 0; i < BO_GRID; i++) this.truth.push(f(xs[i]));
    this.gp = new GP(se(BO_LS), 1e-4);
    this.X = [];
    this.Y = [];
    this.observe(0.12 + 0.3 * rand());
    this.observe(0.58 + 0.3 * rand());
    this.post = this.gp.fit(this.X, this.Y).predict(xs);
  }

  BORun.prototype.observe = function (x) {
    this.X.push(x);
    this.Y.push(this.f(x));
  };

  // GP-UCB: query where the top of the band is highest.
  BORun.prototype.next = function () {
    var bi = 0, bv = -Infinity, m = this.post.mean, s = this.post.sd;
    for (var i = 0; i < BO_GRID; i++) {
      var u = m[i] + BETA * s[i];
      if (u > bv) { bv = u; bi = i; }
    }
    return { x: this.xs[bi], ucb: bv };
  };

  // Runs up to n evaluations; returns each step's query and the model before and
  // after it. Stops early once the optimizer would evaluate a point twice.
  BORun.prototype.plan = function (n) {
    var steps = [];
    for (var k = 0; k < n; k++) {
      var q = this.next(), before = this.post, repeat = false;
      for (var j = 0; j < this.X.length; j++) if (Math.abs(this.X[j] - q.x) < 0.006) repeat = true;
      if (repeat) break;
      this.observe(q.x);
      this.post = this.gp.fit(this.X, this.Y).predict(this.xs);
      steps.push({ q: q, before: before, after: this.post });
    }
    return steps;
  };

  BORun.prototype.bestIndex = function () {
    var b = 0;
    for (var i = 1; i < this.Y.length; i++) if (this.Y[i] > this.Y[b]) b = i;
    return b;
  };

  var T_AIM = 700, T_DROP = 450, T_SETTLE = 750, T_REST = 250;
  var T_STEP = T_AIM + T_DROP + T_SETTLE + T_REST;
  var T_HOLD = 2600, T_FADE = 450;

  function mountBO(host) {
    var strip = new Strip(host, 0, 1, 220, 170);
    var guide = el("line", "hb-guide", strip.over);
    var ring = el("circle", "hb-ucb", strip.over);
    var bestRing = el("circle", "hb-best", strip.over);
    ring.setAttribute("r", 5.5);
    bestRing.setAttribute("r", 9);
    var seed = newSeed(), run, steps, clock = 0;

    // Skip functions the optimizer solves in a couple of steps: too short to watch.
    function start() {
      for (var tries = 0; tries < 12; tries++) {
        run = new BORun(seed++);
        steps = run.plan(BO_STEPS);
        if (steps.length >= 5) break;
      }
      clock = 0;
    }

    function stateAt(t) {
      var k = Math.floor(t / T_STEP);
      if (k >= steps.length) {
        var h = t - steps.length * T_STEP;
        return {
          mean: run.post.mean, sd: run.post.sd, nObs: run.X.length,
          best: Math.min(1, h / 400),
          fade: h > T_HOLD ? Math.max(0, 1 - (h - T_HOLD) / T_FADE) : 1
        };
      }
      var st = steps[k], u = t - k * T_STEP, nObs = 2 + k;
      if (u < T_AIM) {
        return { mean: st.before.mean, sd: st.before.sd, nObs: nObs,
                 query: { x: st.q.x, ucb: st.q.ucb, t: ease(u / T_AIM) } };
      }
      u -= T_AIM;
      if (u < T_DROP) {
        return { mean: st.before.mean, sd: st.before.sd, nObs: nObs + 1,
                 drop: { from: st.q.ucb, t: ease(u / T_DROP) },
                 query: { x: st.q.x, ucb: st.q.ucb, t: 1 } };
      }
      u -= T_DROP;
      var e = ease(Math.min(1, u / T_SETTLE));
      return { mean: lerpArr(st.before.mean, st.after.mean, e), sd: lerpArr(st.before.sd, st.after.sd, e),
               nObs: nObs + 1, query: { x: st.q.x, ucb: st.q.ucb, t: 1 - e } };
    }

    function draw(s) {
      strip.curves(run.xs, run.truth, s.mean, s.sd);
      var pts = [];
      for (var i = 0; i < s.nObs; i++) {
        var y = run.Y[i];
        if (s.drop && i === s.nObs - 1) y = lerp(s.drop.from, y, s.drop.t);
        pts.push({ x: run.X[i], y: y });
      }
      strip.points(pts);
      var q = s.query;
      guide.style.opacity = q ? q.t * 0.9 : 0;
      ring.style.opacity = q ? q.t : 0;
      if (q) {
        strip.vline(guide, q.x, q.ucb);
        ring.setAttribute("cx", strip.px(q.x));
        ring.setAttribute("cy", strip.py(q.ucb));
      }
      bestRing.style.opacity = s.best || 0;
      if (s.best) {
        var b = run.bestIndex();
        bestRing.setAttribute("cx", strip.px(run.X[b]));
        bestRing.setAttribute("cy", strip.py(run.Y[b]));
      }
      strip.svg.style.opacity = s.fade === undefined ? 1 : s.fade;
    }

    start();

    if (reduceMotion) {
      // A still: the model after a few evaluations, and where it looks next.
      var shown = Math.min(4, steps.length - 1), s;
      if (shown < 1) {
        s = { mean: run.post.mean, sd: run.post.sd, nObs: run.X.length, best: 1 };
      } else {
        var still = steps[shown - 1].after, nq = steps[shown].q;
        s = { mean: still.mean, sd: still.sd, nObs: 2 + shown, query: { x: nq.x, ucb: nq.ucb, t: 1 } };
      }
      draw(s);
      onResize(function () { strip.measure(); draw(s); });
      return;
    }

    draw(stateAt(0));
    animate(host, function (dt) {
      clock += dt;
      if (clock > steps.length * T_STEP + T_HOLD + T_FADE) start();
      draw(stateAt(clock));
    });
    onResize(function () { strip.measure(); draw(stateAt(clock)); });
  }

  /* Figure 2: what a known symmetry buys --------------------------------- */

  var SYM_LS = 0.16, SYM_GRID = 241, SYM_N = 6;

  // An even function: a sum of cosines of x, so f(-x) = f(x).
  function evenDraw(rand) {
    var M = 80, w = [], a = [], s = Math.sqrt(2 / M);
    for (var m = 0; m < M; m++) { w.push(gauss(rand) / SYM_LS); a.push(gauss(rand)); }
    return function (x) {
      var y = 0;
      for (var m = 0; m < M; m++) y += a[m] * Math.cos(w[m] * x);
      return s * y;
    };
  }

  function SymRun(seed) {
    var rand = rng(seed), xs = this.xs = grid(-1, 1, SYM_GRID), f, i, k, peak, tries;
    for (tries = 0; tries < 40; tries++) {
      f = evenDraw(rand);
      peak = 0;
      for (i = 0; i < SYM_GRID; i++) peak = Math.max(peak, Math.abs(f(xs[i])));
      if (peak > 1.3 && peak < 2.7) break;
    }
    this.truth = [];
    for (i = 0; i < SYM_GRID; i++) this.truth.push(f(xs[i]));

    // Evaluations spread out, and away from each other's mirror images.
    var P = [];
    for (tries = 0; tries < 500 && P.length < SYM_N; tries++) {
      var x = -0.94 + 1.88 * rand(), ok = Math.abs(x) > 0.08;
      for (k = 0; k < P.length; k++) if (Math.abs(x - P[k]) < 0.12 || Math.abs(x + P[k]) < 0.12) ok = false;
      if (ok) P.push(x);
    }
    this.P = P;
    this.V = [];
    for (k = 0; k < P.length; k++) this.V.push(f(P[k]));

    // The symmetric model uses the max kernel, here k(|x|, |x'|): a GP on the folded line.
    var base = se(SYM_LS);
    var plain = new GP(base, 1e-4);
    var folded = new GP(function (a, b) { return base(Math.abs(a), Math.abs(b)); }, 1e-4);
    var prior = plain.predict(xs);
    this.plain = [prior];
    this.folded = [prior];
    for (k = 1; k <= P.length; k++) {
      this.plain.push(plain.fit(P.slice(0, k), this.V.slice(0, k)).predict(xs));
      this.folded.push(folded.fit(P.slice(0, k), this.V.slice(0, k)).predict(xs));
    }
  }

  var S_DROP = 450, S_ECHO = 700, S_SET = 650, S_REST = 400;
  var S_STEP = S_DROP + S_ECHO + S_SET + S_REST;
  var S_HOLD = 3000, S_FADE = 450;

  function mountSymmetry(host) {
    var names = [host.getAttribute("data-plain") || "Standard model",
                 host.getAttribute("data-folded") || "Knows the mirror symmetry"];
    var strips = [], stats = [];
    for (var i = 0; i < 2; i++) {
      var box = div("hs-strip", host), head = div("hs-head", box);
      div("hs-name", head, names[i]);
      stats.push(div("hs-stat", head));
      strips.push(new Strip(div("hs-plot", box), -1, 1, 118, 96));
    }
    var axis = el("line", "hb-axis", strips[1].under);
    var flyer = el("circle", "hb-echo", strips[1].over);
    flyer.setAttribute("r", 3.3);
    var seed = newSeed(), run, clock = 0;

    function start() { run = new SymRun(seed++); clock = 0; }

    function mix(a, b, t) { return { mean: lerpArr(a.mean, b.mean, t), sd: lerpArr(a.sd, b.sd, t) }; }

    function draw(t) {
      var n = run.P.length, k = Math.floor(t / S_STEP), fade = 1, i;
      var plainPost, foldPost, shown, echoes, drop = null, fly = null;
      if (k >= n) {
        var h = t - n * S_STEP;
        plainPost = run.plain[n];
        foldPost = run.folded[n];
        shown = echoes = n;
        fade = h > S_HOLD ? Math.max(0, 1 - (h - S_HOLD) / S_FADE) : 1;
      } else {
        var u = t - k * S_STEP;
        shown = k + 1;
        drop = ease(clamp01(u / S_DROP));
        plainPost = mix(run.plain[k], run.plain[k + 1], ease(clamp01((u - S_DROP) / S_SET)));
        if (u >= S_DROP && u < S_DROP + S_ECHO) fly = ease((u - S_DROP) / S_ECHO);
        echoes = u >= S_DROP + S_ECHO ? k + 1 : k;
        foldPost = mix(run.folded[k], run.folded[k + 1], ease(clamp01((u - S_DROP - S_ECHO) / S_SET)));
      }

      var pts = [];
      for (i = 0; i < shown; i++) {
        var y = run.V[i];
        if (drop !== null && i === k) y = lerp(Y_HI, y, drop);
        pts.push({ x: run.P[i], y: y });
      }
      strips[0].curves(run.xs, run.truth, plainPost.mean, plainPost.sd);
      strips[0].points(pts);

      var pts2 = pts.slice();
      for (i = 0; i < echoes; i++) pts2.push({ x: -run.P[i], y: run.V[i], ring: true });
      strips[1].curves(run.xs, run.truth, foldPost.mean, foldPost.sd);
      strips[1].points(pts2);
      strips[1].vline(axis, 0);

      // The new evaluation's mirror image, flying across the axis.
      flyer.style.opacity = fly === null ? 0 : 1;
      if (fly !== null) {
        var x0 = run.P[k];
        flyer.setAttribute("cx", strips[1].px(lerp(x0, -x0, fly)));
        flyer.setAttribute("cy", strips[1].py(run.V[k] + 1.4 * 4 * fly * (1 - fly)));
      }

      stats[0].textContent = "uncertainty left " + Math.round(100 * mean(plainPost.sd)) + "%";
      stats[1].textContent = "uncertainty left " + Math.round(100 * mean(foldPost.sd)) + "%";
      host.style.opacity = fade;
    }

    start();

    if (reduceMotion) {
      var still = Math.min(4, run.P.length) * S_STEP - 1;
      draw(still);
      onResize(function () { strips[0].measure(); strips[1].measure(); draw(still); });
      return;
    }

    draw(0);
    animate(host, function (dt) {
      clock += dt;
      if (clock > run.P.length * S_STEP + S_HOLD + S_FADE) start();
      draw(clock);
    });
    onResize(function () { strips[0].measure(); strips[1].measure(); draw(clock); });
  }

  /* Figure 3: tracking a moving optimum ---------------------------------- */

  var TV_LSX = 0.08;    // spatial lengthscale of the model
  var TV_LST = 1.0;     // temporal lengthscale of the model, in seconds of animation
  var TV_NOISE = 2e-3;
  var TV_GRID = 161;
  var TV_UCB = 1.0;     // greedier than the first figure: it has to keep up
  var TV_PERIOD = 0.25; // seconds between evaluations
  var TV_KEEP = 0.12;   // drop evaluations whose correlation with the present is below this
  var TV_SWAY = 0.24;   // how far the peak drifts to each side
  var TV_CYCLE = 16;    // seconds for the peak to drift there and back

  function mountTracking(host) {
    var strip = new Strip(host, 0, 1, 210, 165);
    var guide = el("line", "hb-guide", strip.over);
    var crosses = el("g", "hb-gone", strip.over);
    var rand = rng(newSeed());

    // f(x, t): a peak that drifts from side to side, over a background that slowly
    // changes shape (a draw from a GP prior with a product of squared-exponential kernels).
    var M = 120, w = [], v = [], b = [], s = Math.sqrt(2 / M), m;
    for (m = 0; m < M; m++) { w.push(gauss(rand) / 0.1); v.push(gauss(rand) / 6); b.push(2 * Math.PI * rand()); }
    var phase = 2 * Math.PI * rand(), width = 0.07 + 0.02 * rand();
    function f(x, t) {
      var y = 0, c = 0.5 + TV_SWAY * Math.sin(2 * Math.PI * t / TV_CYCLE + phase), d = (x - c) / width;
      for (var m = 0; m < M; m++) y += Math.cos(w[m] * x + v[m] * t + b[m]);
      return 1.9 * Math.exp(-0.5 * d * d) + 0.45 * s * y - 0.2;
    }

    var kx = se(TV_LSX), kt = se(TV_LST);
    var gp = new GP(function (p, q) { return kx(p[0], q[0]) * kt(p[1], q[1]); }, TV_NOISE);
    var xs = grid(0, 1, TV_GRID), now = 0, acc = 0, obs = [], gone = [], flash = null;

    function present(t) {
      var a = new Array(xs.length);
      for (var i = 0; i < xs.length; i++) a[i] = [xs[i], t];
      return a;
    }

    function refit() {
      var X = [], Y = [];
      for (var i = 0; i < obs.length; i++) { X.push([obs[i].x, obs[i].t]); Y.push(obs[i].y); }
      gp.fit(X, Y);
    }

    function query() {
      var keep = [], i;
      for (i = 0; i < obs.length; i++) {
        if (kt(obs[i].t, now) < TV_KEEP) gone.push({ x: obs[i].x, y: obs[i].y, age: 0 });
        else keep.push(obs[i]);
      }
      obs = keep;
      refit();
      var post = gp.predict(present(now)), bi = 0, bv = -Infinity;
      for (i = 0; i < xs.length; i++) {
        var u = post.mean[i] + TV_UCB * post.sd[i];
        if (u > bv) { bv = u; bi = i; }
      }
      var x = xs[bi];
      obs.push({ x: x, t: now, y: f(x, now) + Math.sqrt(TV_NOISE) * gauss(rand) });
      refit();
      flash = { x: x, top: bv, age: 0 };
    }

    function advance(sec) {
      now += sec;
      acc += sec;
      if (acc >= TV_PERIOD) { acc -= TV_PERIOD; query(); }
      if (flash) flash.age += sec;
      var still = [];
      for (var i = 0; i < gone.length; i++) { gone[i].age += sec; if (gone[i].age < 0.7) still.push(gone[i]); }
      gone = still;
    }

    function draw() {
      var post = gp.predict(present(now)), truth = new Array(xs.length), i;
      for (i = 0; i < xs.length; i++) truth[i] = f(xs[i], now);
      strip.curves(xs, truth, post.mean, post.sd);

      // Older evaluations fade with their correlation to the present.
      var pts = [];
      for (i = 0; i < obs.length; i++) pts.push({ x: obs[i].x, y: obs[i].y, o: Math.max(0.15, kt(obs[i].t, now)) });
      strip.points(pts);

      var g = flash ? Math.max(0, 1 - flash.age / 0.4) : 0;
      guide.style.opacity = g * 0.9;
      if (flash) strip.vline(guide, flash.x, flash.top);

      while (crosses.childNodes.length > gone.length) crosses.removeChild(crosses.lastChild);
      while (crosses.childNodes.length < gone.length) el("path", null, crosses);
      for (i = 0; i < gone.length; i++) {
        var cx = strip.px(gone[i].x), cy = strip.py(gone[i].y), r = 3.5, node = crosses.childNodes[i];
        node.setAttribute("d", "M" + (cx - r) + "," + (cy - r) + "L" + (cx + r) + "," + (cy + r) +
                               "M" + (cx + r) + "," + (cy - r) + "L" + (cx - r) + "," + (cy + r));
        node.style.opacity = Math.max(0, 1 - gone[i].age / 0.7);
      }
    }

    // Warm up, so that the first frame already shows an optimizer at work.
    for (var i = 0; i < 16; i++) { now += TV_PERIOD; query(); }
    gone = [];
    flash = null;

    if (reduceMotion) {
      draw();
      onResize(function () { strip.measure(); draw(); });
      return;
    }

    draw();
    animate(host, function (dt) { advance(dt / 1000); draw(); });
    onResize(function () { strip.measure(); draw(); });
  }

  /* Click-to-play videos ------------------------------------------------- */

  // Videos keep native controls without JS. With JS, a large play button covers the poster
  // until the first click. A browser that decodes none of the sources gets a download link.
  function mountVideo(wrap) {
    var video = wrap.querySelector("video");
    if (!video) return;
    var sources = video.getElementsByTagName("source"), playable = false, failed = false;
    for (var i = 0; i < sources.length; i++) if (video.canPlayType(sources[i].type)) playable = true;

    function fail() {
      if (failed) return;
      failed = true;
      video.controls = false;
      wrap.className += " has-error";
    }

    if (!playable || video.networkState === 3) { fail(); return; }   // 3: NETWORK_NO_SOURCE
    // Sources are tried in order, so an error on the last one means they all failed.
    if (sources.length) sources[sources.length - 1].addEventListener("error", fail);
    video.addEventListener("error", fail);

    var button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", "Play the video");
    button.appendChild(document.createElement("span")).setAttribute("aria-hidden", "true");
    wrap.appendChild(button);
    video.controls = false;

    button.addEventListener("click", function () {
      wrap.className += " is-playing";
      video.controls = true;
      video.focus();
      var p = video.play();
      if (p && p.then) p.then(null, function (e) { if (e && e.name === "NotSupportedError") fail(); });
    });
  }

  var FIGURES = { bo: mountBO, symmetry: mountSymmetry, tracking: mountTracking };

  function init() {
    var figs = document.querySelectorAll("[data-home-fig]");
    for (var i = 0; i < figs.length; i++) {
      var host = figs[i], mount = FIGURES[host.getAttribute("data-home-fig")];
      if (!mount) continue;
      host.setAttribute("role", "img");
      host.setAttribute("aria-label", host.getAttribute("data-label") || "");
      mount(host);
    }
    var vids = document.querySelectorAll(".home-video");
    for (var j = 0; j < vids.length; j++) mountVideo(vids[j]);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
