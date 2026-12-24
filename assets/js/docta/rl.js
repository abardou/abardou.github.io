/*
 * Docta Ignorantia: maths and plotting helpers for "Uncertainty in reinforcement learning".
 * Works in the browser (window.DI.rl) and in Node (module.exports) for testing.
 * ES5 only: the Docker build minifies JS with uglifier.
 */
(function (root) {
  "use strict";

  var RL = {};
  var TAU = 2 * Math.PI;

  /* Randomness and densities -------------------------------------------------- */

  RL.rng = function (seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  RL.gauss = function (r) {
    var u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
  };

  RL.npdf = function (x, m, s) {
    var z = (x - m) / s;
    return Math.exp(-0.5 * z * z) / (s * Math.sqrt(TAU));
  };

  // Standard normal CDF (Abramowitz-Stegun 7.1.26, error below 1.5e-7).
  RL.ncdf = function (z) {
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    var e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  };

  /* Linear algebra (symmetric positive-definite systems) ------------------------ */

  function cholesky(A, n) {
    var L = new Float64Array(n * n);
    for (var i = 0; i < n; i++) {
      for (var j = 0; j <= i; j++) {
        var s = A[i * n + j];
        for (var k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
        if (i === j) L[i * n + i] = Math.sqrt(Math.max(s, 1e-12));
        else L[i * n + j] = s / L[j * n + j];
      }
    }
    return L;
  }
  function forward(L, n, b) {
    var z = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var s = b[i];
      for (var k = 0; k < i; k++) s -= L[i * n + k] * z[k];
      z[i] = s / L[i * n + i];
    }
    return z;
  }
  function backward(L, n, z) {
    var x = new Float64Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = z[i];
      for (var k = i + 1; k < n; k++) s -= L[k * n + i] * x[k];
      x[i] = s / L[i * n + i];
    }
    return x;
  }
  RL.cholesky = cholesky;
  RL.forward = forward;
  RL.backward = backward;

  /* 1. Two kinds of uncertainty: a Gaussian return with an unknown mean --------- */

  // Prior N(0, s0^2) on the mean, known noise sd sig: posterior after the observations ys.
  RL.posteriorMean = function (ys, n, sig, s0) {
    var sum = 0;
    for (var i = 0; i < n; i++) sum += ys[i];
    var v = 1 / (1 / (s0 * s0) + n / (sig * sig));
    return { m: v * sum / (sig * sig), v: v };
  };

  /* 2. The distributional Bellman backup ---------------------------------------- */

  // Categorical (C51) projection of a density sampled on a grid onto K atoms in [lo, hi]:
  // each bit of mass is split between its two neighbouring atoms (linear interpolation).
  RL.projectCategorical = function (xs, dens, K, lo, hi) {
    var dz = (hi - lo) / (K - 1), p = new Float64Array(K), tot = 0, dx = xs[1] - xs[0];
    for (var i = 0; i < xs.length; i++) {
      var m = dens[i] * dx;
      if (!(m > 0)) continue;
      tot += m;
      var b = (Math.min(hi, Math.max(lo, xs[i])) - lo) / dz, l = Math.floor(b), u = Math.ceil(b);
      if (l === u) p[l] += m;
      else { p[l] += m * (u - b); p[u] += m * (b - l); }
    }
    for (var k = 0; k < K; k++) p[k] /= tot;
    var atoms = [];
    for (k = 0; k < K; k++) atoms.push({ x: lo + k * dz, p: p[k] });
    return atoms;
  };

  /* 3. Risk: the cliff, CVaR by state augmentation ------------------------------- */

  var MOVES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  RL.MOVES = MOVES;

  /*
   * A W x H grid. Start bottom-left, goal bottom-right, cliff between them on the bottom row. Every step costs 1.
   * With probability slip, the walker moves in a uniformly random direction instead of the chosen one.
   * Reaching the goal after k steps gives the return -k; falling ends the episode with the return -fall.
   * Episodes are cut after K steps (return -K; this happens with negligible probability).
   */
  RL.Cliff = function (W, H, slip, fall, K) {
    this.W = W; this.H = H; this.NS = W * H; this.slip = slip; this.fall = fall; this.K = K;
    this.start = (H - 1) * W; this.goal = (H - 1) * W + W - 1;
    var T = [];
    for (var s = 0; s < this.NS; s++) {
      T.push([]);
      var x = s % W, y = (s / W) | 0;
      for (var a = 0; a < 4; a++) {
        var o = {}, list = [];
        for (var b = 0; b < 4; b++) {
          var pr = (b === a ? 1 - slip : 0) + slip / 4;
          var nx = Math.min(W - 1, Math.max(0, x + MOVES[b][0])), ny = Math.min(H - 1, Math.max(0, y + MOVES[b][1]));
          var s2 = ny * W + nx;
          o[s2] = (o[s2] || 0) + pr;
        }
        for (var k in o) list.push([+k, o[k], this.kind(+k)]);
        T[s].push(list);
      }
    }
    this.T = T;
  };
  // 0: free, 1: cliff, 2: goal
  RL.Cliff.prototype.kind = function (s) {
    var W = this.W, x = s % W, y = (s / W) | 0;
    if (y === this.H - 1 && x > 0 && x < W - 1) return 1;
    if (y === this.H - 1 && x === W - 1) return 2;
    return 0;
  };
  RL.Cliff.prototype.ret = function (term, k) { return term === 1 ? -this.fall : -k; };

  // For a threshold c, the policy on (state, steps so far) minimizing E[(c - G)+].
  RL.Cliff.prototype.shortfall = function (c) {
    var NS = this.NS, K = this.K, T = this.T, Wv = new Float64Array((K + 1) * NS), pol = new Int8Array((K + 1) * NS);
    for (var s = 0; s < NS; s++) Wv[K * NS + s] = Math.max(0, c + K);
    for (var k = K - 1; k >= 0; k--) {
      for (s = 0; s < NS; s++) {
        if (this.kind(s)) continue;
        var best = Infinity, ba = 0;
        for (var a = 0; a < 4; a++) {
          var v = 0, tr = T[s][a];
          for (var i = 0; i < tr.length; i++) {
            var t = tr[i];
            v += t[1] * (t[2] ? Math.max(0, c - this.ret(t[2], k + 1)) : Wv[(k + 1) * NS + t[0]]);
          }
          // ties: keep the first action (up), so that ties lean away from the cliff
          if (v < best - 1e-12) { best = v; ba = a; }
        }
        Wv[k * NS + s] = best;
        pol[k * NS + s] = ba;
      }
    }
    return { W: Wv, pol: pol };
  };

  // CVaR at level alpha (the mean of the worst alpha fraction of returns), maximized over policies
  // with the Rockafellar-Uryasev formula CVaR = max_c c - E[(c - G)+] / alpha (Bauerle and Ott, 2011).
  RL.Cliff.prototype.cvarPolicy = function (alpha) {
    var best = -Infinity, out = null;
    for (var c = -this.K; c <= 0; c++) {
      var r = this.shortfall(c), obj = c - r.W[this.start] / alpha;
      if (obj > best + 1e-9) { best = obj; out = { pol: r.pol, c: c, cvar: obj }; }
    }
    return out;
  };

  // Exact distribution of outcomes under a policy: arrivals after k steps, falls, cuts, and the expected visits per cell.
  RL.Cliff.prototype.outcomes = function (pol) {
    var NS = this.NS, K = this.K, cur = new Float64Array(NS), occ = new Float64Array(NS), arr = new Float64Array(K + 1), fall = 0;
    cur[this.start] = 1;
    for (var k = 0; k < K; k++) {
      var nx = new Float64Array(NS);
      for (var s = 0; s < NS; s++) {
        if (!cur[s]) continue;
        occ[s] += cur[s];
        var tr = this.T[s][pol[k * NS + s]];
        for (var i = 0; i < tr.length; i++) {
          var m = cur[s] * tr[i][1];
          if (tr[i][2] === 1) fall += m;
          else if (tr[i][2] === 2) arr[k + 1] += m;
          else nx[tr[i][0]] += m;
        }
      }
      cur = nx;
    }
    var cut = 0;
    for (s = 0; s < NS; s++) cut += cur[s];
    return { arr: arr, fall: fall, cut: cut, occ: occ };
  };

  // One random step of a walker: the next state and its kind.
  RL.Cliff.prototype.step = function (s, a, r) {
    var tr = this.T[s][a], u = r(), acc = 0;
    for (var i = 0; i < tr.length; i++) {
      acc += tr[i][1];
      if (u < acc) return tr[i];
    }
    return tr[tr.length - 1];
  };

  /* 4. Separating the two kinds: an ensemble of models that predict a mean and a noise level -------- */

  // Features whose inner products approximate an RBF kernel with lengthscale ell: f = theta . phi(x), theta ~ N(0, I).
  RL.Features = function (D, ell, seed) {
    var r = RL.rng(seed);
    this.D = D;
    this.w = new Float64Array(D);
    this.b = new Float64Array(D);
    for (var j = 0; j < D; j++) { this.w[j] = RL.gauss(r) / ell; this.b[j] = TAU * r(); }
    this.c = Math.sqrt(2 / D);
  };
  RL.Features.prototype.phi = function (x, out) {
    out = out || new Float64Array(this.D);
    for (var j = 0; j < this.D; j++) out[j] = this.c * Math.cos(this.w[j] * x + this.b[j]);
    return out;
  };

  /*
   * Heteroscedastic Bayesian linear regression on the features (prior N(0, I)), and an ensemble of members.
   * The noise level: a smoothed average of the squared residuals (corrected for leverage), pulled towards a
   * prior guess s0^2 away from the data: s2(x) = (a s0^2 + sum_i w_i(x) e_i) / (a + sum_i w_i(x)).
   * The mean: weighted least squares with the noise levels s2(x_i), alternated twice with the noise level.
   * Member k fits the targets y_i + s(x_i) eps_ik; with prior functions, it is pulled towards its own random
   * prior theta0_k instead of zero, which makes it an exact posterior sample (Osband et al., 2018).
   * eps_ik are stored on the data points, theta0_k on the members.
   */
  RL.fitHetero = function (feat, pts, members, opts) {
    var D = feat.D, n = pts.length, s0 = opts.s0, a = opts.a, h = opts.h, i, j, q, it;
    var Phi = pts.map(function (p) { return feat.phi(p.x); });
    var nv = pts.map(function () { return s0 * s0; }), e = new Float64Array(n), L = null, mean = null;
    function noise(x) {
      var num = a * s0 * s0, den = a;
      for (var q2 = 0; q2 < n; q2++) {
        var d = (x - pts[q2].x) / h, w = Math.exp(-0.5 * d * d);
        num += w * e[q2]; den += w;
      }
      return num / den;
    }
    function factor() {
      var A = new Float64Array(D * D);
      for (i = 0; i < D; i++) A[i * D + i] = 1;
      for (q = 0; q < n; q++) {
        var f = Phi[q], wq = 1 / nv[q];
        for (i = 0; i < D; i++) for (j = 0; j <= i; j++) A[i * D + j] += f[i] * f[j] * wq;
      }
      for (i = 0; i < D; i++) for (j = 0; j < i; j++) A[j * D + i] = A[i * D + j];
      return cholesky(A, D);
    }
    function solve(t, theta0) {
      var rhs = new Float64Array(D);
      for (var q2 = 0; q2 < n; q2++) {
        var res = t[q2];
        if (theta0) for (var j2 = 0; j2 < D; j2++) res -= theta0[j2] * Phi[q2][j2];
        for (var i2 = 0; i2 < D; i2++) rhs[i2] += Phi[q2][i2] * res / nv[q2];
      }
      var w = backward(L, D, forward(L, D, rhs));
      if (theta0) for (var i3 = 0; i3 < D; i3++) w[i3] += theta0[i3];
      return w;
    }
    var ys = pts.map(function (p) { return p.y; });
    for (it = 0; it < 3; it++) {
      L = factor();
      mean = solve(ys, null);
      if (it === 2) break;
      for (q = 0; q < n; q++) {
        var v = forward(L, D, Phi[q]), lev = 0;
        for (j = 0; j < D; j++) lev += v[j] * v[j];
        lev /= nv[q];
        var r = ys[q] - RL.dot(mean, Phi[q]);
        e[q] = r * r / Math.max(0.2, 1 - lev);
      }
      for (q = 0; q < n; q++) nv[q] = noise(pts[q].x);
    }
    var thetas = members.map(function (m, mk) {
      return solve(pts.map(function (p, q2) { return p.y + Math.sqrt(nv[q2]) * p.eps[mk]; }), opts.prior ? m.theta0 : null);
    });
    return {
      mean: mean, thetas: thetas, noise: n ? noise : function () { return s0 * s0; },
      // exact posterior variance of the mean return at x: phi^T A^{-1} phi
      variance: function (x) {
        var v = forward(L, D, feat.phi(x)), s = 0;
        for (var k = 0; k < D; k++) s += v[k] * v[k];
        return s;
      }
    };
  };
  RL.dot = function (a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  };

  /* 5. The greedy agent in a bandit: lock-in ------------------------------------------------- */

  /*
   * Arms with Gaussian rewards N(mu_a, sig^2); the agent knows sig and has a prior N(0, 1) on every mean.
   * Every agent first pulls each arm once. Then: "greedy" takes the highest posterior mean, "eps" does the
   * same but takes a uniformly random arm with probability eps, "ucb" takes the highest mean + sqrt(2 log t) sd,
   * "ts" (posterior sampling) the highest draw from the posterior. Returns the cumulative regret after each pull.
   */
  RL.bandit = function (mus, sig, kind, T, seed, eps) {
    var K = mus.length, r = RL.rng(seed), n = new Float64Array(K), s = new Float64Array(K), out = new Float32Array(T);
    var best = Math.max.apply(null, mus), reg = 0, t = 0, a;
    function pull(arm) { n[arm]++; s[arm] += mus[arm] + sig * RL.gauss(r); reg += best - mus[arm]; out[t++] = reg; }
    for (a = 0; a < K && t < T; a++) pull(a);
    while (t < T) {
      var ba = 0, bv = -Infinity, explore = kind === "eps" && r() < eps;
      for (a = 0; a < K; a++) {
        var prec = 1 + n[a] / (sig * sig), m = s[a] / (sig * sig) / prec, sd = 1 / Math.sqrt(prec), v;
        if (kind === "ucb") v = m + Math.sqrt(2 * Math.log(t + 1)) * sd;
        else if (kind === "ts") v = m + sd * RL.gauss(r);
        else v = m;
        if (v > bv) { bv = v; ba = a; }
      }
      if (explore) ba = Math.floor(r() * K);
      pull(ba);
    }
    return out;
  };

  /* 6. DeepSea: dithering against deep exploration -------------------------------- */

  /*
   * An N x N grid. The agent starts top-left and moves down one row per step, choosing left or right.
   * Moving right costs 0.01 / N; the transition into the bottom-right cell pays 1. The cells (row i, column j)
   * with j <= i are reachable; the N - 1 decisions are taken in rows 0 to N - 2. Transitions are known,
   * rewards are learned. Agents: "random" (uniformly random actions), "optimism" (estimated reward plus a
   * bonus 1 / sqrt(n + 1)) and "posterior" (posterior sampling: a Gaussian prior N(0, 1) on every reward,
   * noise sd 0.1, one sample of all rewards per episode).
   */
  RL.DeepSea = function (N, kind, seed) {
    this.N = N; this.kind = kind; this.r = RL.rng(seed);
    this.n = new Float64Array(N * N * 2);
    this.sum = new Float64Array(N * N * 2);
    this.visits = new Float64Array(N * N);
    this.ep = 0; this.found = 0;
  };
  RL.DeepSea.prototype.reward = function (i, j, a) {
    var N = this.N;
    return a === 1 ? -0.01 / N + (i === N - 2 && j === N - 2 ? 1 : 0) : 0;
  };
  RL.DeepSea.prototype.policy = function () {
    var N = this.N, rew = new Float64Array(N * N * 2), i, j, a, k;
    if (this.kind === "random") return null;
    for (i = 0; i < N - 1; i++) {
      for (j = 0; j <= i; j++) {
        for (a = 0; a < 2; a++) {
          k = (i * N + j) * 2 + a;
          var nk = this.n[k];
          if (this.kind === "optimism") rew[k] = (nk ? this.sum[k] / nk : 0) + 1 / Math.sqrt(nk + 1);
          else {
            var prec = 1 + nk / 0.01, mean = this.sum[k] / 0.01 / prec;
            rew[k] = mean + RL.gauss(this.r) / Math.sqrt(prec);
          }
        }
      }
    }
    var V = new Float64Array(N * N), pol = new Int8Array(N * N);
    for (i = N - 2; i >= 0; i--) {
      for (j = 0; j <= i; j++) {
        var best = -Infinity, ba = 0;
        for (a = 0; a < 2; a++) {
          var j2 = a ? j + 1 : Math.max(0, j - 1), q = rew[(i * N + j) * 2 + a] + V[(i + 1) * N + j2];
          if (q > best) { best = q; ba = a; }
        }
        V[i * N + j] = best;
        pol[i * N + j] = ba;
      }
    }
    return pol;
  };
  // Plays one episode and learns from it. Returns the columns visited in rows 0 to N - 1.
  RL.DeepSea.prototype.episode = function () {
    var N = this.N, pol = this.policy(), j = 0, path = [0], hit = false;
    this.ep++;
    this.visits[0]++;
    for (var i = 0; i < N - 1; i++) {
      var a = pol ? pol[i * N + j] : (this.r() < 0.5 ? 0 : 1), k = (i * N + j) * 2 + a;
      this.n[k]++;
      this.sum[k] += this.reward(i, j, a);
      if (i === N - 2 && j === N - 2 && a === 1) hit = true;
      j = a ? j + 1 : Math.max(0, j - 1);
      path.push(j);
      this.visits[(i + 1) * N + j]++;
    }
    if (hit && !this.found) this.found = this.ep;
    return path;
  };
  // Number of episodes until the treasure is first found (Infinity if not within maxEp).
  RL.deepSeaFirst = function (N, kind, seed, maxEp) {
    var ag = new RL.DeepSea(N, kind, seed);
    while (!ag.found && ag.ep < maxEp) ag.episode();
    return ag.found || Infinity;
  };

  /* 7. The optimizer's curse, and the imbalance of the logged data ------------------------------ */

  // 12 actions with true mean outcomes MU (sd 1 around them). The logging policy tried action 0 most;
  // action 2 is the best. The counts interpolate geometrically between a balanced log (NBAL each, at
  // imbalance 0) and a skewed one (NSKEW, at imbalance 1).
  RL.CURSE = {
    mu: [0.5, 0.4, 0.8, 0.45, 0.3, 0.4, 0.3, 0.35, 0.2, 0.3, 0.25, 0.2],
    skew: [200, 120, 50, 60, 25, 15, 10, 6, 4, 3, 2, 1],
    bal: 40
  };
  RL.curseCounts = function (imb) {
    var C = RL.CURSE;
    return C.skew.map(function (n) { return Math.max(1, Math.round(Math.exp((1 - imb) * Math.log(C.bal) + imb * Math.log(n)))); });
  };
  // Sample means of one logged dataset.
  RL.curseData = function (r, counts) {
    return RL.CURSE.mu.map(function (m, a) {
      var s = 0;
      for (var i = 0; i < counts[a]; i++) s += m + RL.gauss(r);
      return s / counts[a];
    });
  };
  RL.curseChoice = function (est, counts, kappa) {
    var best = -Infinity, ba = 0;
    for (var a = 0; a < est.length; a++) {
      var l = est[a] - kappa / Math.sqrt(counts[a]);
      if (l > best) { best = l; ba = a; }
    }
    return ba;
  };
  // Over M datasets: the average true and estimated value of the chosen action, for each kappa in ks.
  RL.curseCurve = function (ks, M, seed, counts) {
    var r = RL.rng(seed), tv = ks.map(function () { return 0; }), ev = tv.slice(), hit = tv.slice();
    for (var m = 0; m < M; m++) {
      var est = RL.curseData(r, counts);
      for (var i = 0; i < ks.length; i++) {
        var a = RL.curseChoice(est, counts, ks[i]);
        tv[i] += RL.CURSE.mu[a] / M;
        ev[i] += est[a] / M;
        if (a === 2) hit[i] += 1 / M;
      }
    }
    return { truth: tv, est: ev, best: hit };
  };

  /* 8. Curiosity and the noisy TV ------------------------------------------------------------ */

  /*
   * A grid of rooms ('#' walls). Every free cell shows a fixed signal c(s) ~ N(0, TAU2); the TV shows pure noise
   * N(0, sigTV^2) instead. At each step the agent moves to a neighbouring cell or stays, and watches its cell for
   * KF frames. Per cell, it estimates the noise level (pulled towards a prior guess S0 with NU pseudo-frames)
   * and the posterior variance of the mean signal (prior variance TAU2).
   * Bonus "error": its expected prediction error on the next frame, noise level + posterior variance (both kinds).
   * Bonus "disagree": the posterior variance alone (epistemic), what the disagreement of an ensemble measures.
   * The agent plans with value iteration, as if each bonus could be collected again on every visit.
   */
  RL.TV = { S0: 0.05, NU: 1, TAU2: 0.25, KF: 4, GAM: 0.8 };
  var MV5 = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  RL.TVWorld = function (map, seed) {
    this.H = map.length; this.W = map[0].length;
    var N = this.W * this.H, r = RL.rng(seed);
    this.free = new Uint8Array(N); this.c = new Float64Array(N); this.nfree = 0;
    for (var y = 0; y < this.H; y++) for (var x = 0; x < this.W; x++) {
      var s = y * this.W + x, ch = map[y].charAt(x);
      this.free[s] = ch !== "#" ? 1 : 0;
      if (this.free[s]) this.nfree++;
      if (ch === "S") this.start = s;
      if (ch === "T") this.tv = s;
      this.c[s] = Math.sqrt(RL.TV.TAU2) * RL.gauss(r);
    }
  };
  RL.Curious = function (world, kind, sigTV, seed) {
    var N = world.W * world.H;
    this.w = world; this.kind = kind; this.sigTV = sigTV; this.r = RL.rng(seed);
    this.n = new Float64Array(N); this.sum = new Float64Array(N); this.ss = new Float64Array(N); this.visits = new Float64Array(N);
    this.s = world.start; this.t = 0; this.explored = 1; this.atTV = 0; this.trail = [world.start]; this.curve = [1];
    this.visits[world.start] = 1;
    this.watch(world.start);
  };
  RL.Curious.prototype.watch = function (s) {
    for (var f = 0; f < RL.TV.KF; f++) {
      var y = this.w.c[s] + (s === this.w.tv ? this.sigTV * RL.gauss(this.r) : 0);
      this.n[s]++; this.sum[s] += y; this.ss[s] += y * y;
    }
  };
  // The two uncertainties of the agent about the next frame of cell s.
  RL.Curious.prototype.uncertainty = function (s) {
    var P = RL.TV, n = this.n[s], m = n ? this.sum[s] / n : 0, ss = n ? Math.max(0, this.ss[s] - n * m * m) : 0;
    var ale = (P.NU * P.S0 + ss) / (P.NU + n), epi = 1 / (1 / P.TAU2 + n / ale);
    return { ale: ale, epi: epi };
  };
  RL.Curious.prototype.bonus = function (s) {
    var u = this.uncertainty(s);
    return this.kind === "error" ? u.ale + u.epi : u.epi;
  };
  RL.Curious.prototype.step = function () {
    var w = this.w, W = w.W, N = W * w.H, b = new Float64Array(N), V = new Float64Array(N), V2, s, k, it, q, best;
    for (s = 0; s < N; s++) if (w.free[s]) b[s] = this.bonus(s);
    for (it = 0; it < 60; it++) {
      V2 = new Float64Array(N);
      for (s = 0; s < N; s++) {
        if (!w.free[s]) continue;
        best = 0;
        for (k = 0; k < 5; k++) {
          var s2 = s + MV5[k][0] + MV5[k][1] * W;
          if (w.free[s2] && (q = b[s2] + RL.TV.GAM * V[s2]) > best) best = q;
        }
        V2[s] = best;
      }
      V = V2;
    }
    var ba = this.s;
    best = -1;
    for (k = 0; k < 5; k++) {
      var s3 = this.s + MV5[k][0] + MV5[k][1] * W;
      if (w.free[s3] && (q = b[s3] + RL.TV.GAM * V[s3] + 1e-6 * this.r()) > best) { best = q; ba = s3; }
    }
    this.s = ba; this.t++;
    if (!this.visits[ba]) this.explored++;
    this.visits[ba]++;
    if (ba === w.tv) this.atTV++;
    this.watch(ba);
    this.trail.push(ba);
    if (this.trail.length > 14) this.trail.shift();
    this.curve.push(this.explored);
  };

  /* 9. One world, two agents: a small MDP ------------------------------------------------------
   * A grid world ('#' walls, 'S' start, 'a' small reward, 'B' large reward, '~' slippery cells).
   * The agent receives the reward of the cell it arrives in, at every step, plus Gaussian noise
   * (standard deviation SIG); it can also stay where it is. Moving from a slippery cell fails with
   * probability SLIP: the agent goes in one of the three other directions instead (aleatoric).
   * The agent knows the walls; it does not know the rewards or how slippery each cell is (epistemic).
   * Both agents hold the same posterior: N(0, TAU^2) on each mean reward (known noise), Beta(A0, B0)
   * on each slip probability. The greedy agent plans with the posterior mean and dithers with
   * probability EPS; posterior sampling plans with one draw of the whole world per episode.
   */
  RL.MDP = { H: 30, SIG: 0.1, TAU: 0.5, A0: 0.1, B0: 1.9, EPS: 0.1, RA: 0.3, RB: 1, SLIP: 0.3 };
  var DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

  RL.gammaDraw = function (r, k) {
    if (k < 1) return RL.gammaDraw(r, k + 1) * Math.pow(r() || 1e-12, 1 / k);
    var d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      var x = RL.gauss(r), v = 1 + c * x;
      if (v <= 0) continue;
      v = v * v * v;
      var u = r();
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  };
  RL.betaDraw = function (r, a, b) {
    var x = RL.gammaDraw(r, a), y = RL.gammaDraw(r, b);
    return x + y > 0 ? x / (x + y) : 0;
  };

  RL.World = function (map) {
    var P = RL.MDP;
    this.H = map.length; this.W = map[0].length;
    var N = this.N = this.W * this.H;
    this.free = new Uint8Array(N); this.rew = new Float64Array(N); this.slip = new Float64Array(N);
    this.nb = new Int32Array(N * 5); this.nfree = 0;
    for (var y = 0; y < this.H; y++) for (var x = 0; x < this.W; x++) {
      var s = y * this.W + x, ch = map[y].charAt(x);
      this.free[s] = ch !== "#" ? 1 : 0;
      if (!this.free[s]) continue;
      this.nfree++;
      if (ch === "S") this.start = s;
      if (ch === "a") { this.rew[s] = P.RA; this.small = s; }
      if (ch === "B") { this.rew[s] = P.RB; this.large = s; }
      if (ch === "~") this.slip[s] = P.SLIP;
    }
    this.slip0 = new Float64Array(this.slip);
    for (s = 0; s < N; s++) for (var k = 0; k < 5; k++) {
      var x2 = s % this.W + DIRS[k][0], y2 = ((s / this.W) | 0) + DIRS[k][1], t = y2 * this.W + x2;
      this.nb[5 * s + k] = x2 >= 0 && y2 >= 0 && x2 < this.W && y2 < this.H && this.free[t] ? t : s;
    }
  };
  RL.World.prototype.moveLarge = function (s) {
    if (!this.free[s] || s === this.start || s === this.small) return false;
    this.rew[this.large] = 0;
    this.slip[this.large] = this.slip0[this.large];
    this.slip[s] = 0;
    this.large = s;
    this.rew[s] = RL.MDP.RB;
    return true;
  };

  // Finite-horizon value iteration for a model (mean reward R, slip probability P of every cell).
  // Returns the policy pol[h * N + s] with h steps to go, and the values V[h * N + s].
  RL.planMDP = function (w, R, P, H, r) {
    var N = w.N, V = new Float64Array((H + 1) * N), pol = new Int8Array((H + 1) * N), U = new Float64Array(N);
    for (var h = 1; h <= H; h++) {
      var o = (h - 1) * N, s, k;
      for (s = 0; s < N; s++) U[s] = R[s] + V[o + s];
      for (s = 0; s < N; s++) {
        if (!w.free[s]) continue;
        var p = P[s], nb = 5 * s, s4 = U[w.nb[nb + 1]] + U[w.nb[nb + 2]] + U[w.nb[nb + 3]] + U[w.nb[nb + 4]];
        var best = U[s] + (r ? 1e-9 * r() : 0), bk = 0;
        for (k = 1; k < 5; k++) {
          var u = U[w.nb[nb + k]], q = (1 - p) * u + p * (s4 - u) / 3 + (r ? 1e-9 * r() : 0);
          if (q > best) { best = q; bk = k; }
        }
        V[h * N + s] = best; pol[h * N + s] = bk;
      }
    }
    return { V: V, pol: pol };
  };

  // The expected return of the optimal policy from the start, and its route when nothing slips.
  RL.optimalMDP = function (w) {
    var H = RL.MDP.H, pl = RL.planMDP(w, w.rew, w.slip, H);
    return { value: pl.V[H * w.N + w.start], route: RL.routeMDP(w, pl.pol, H, w.start) };
  };
  RL.routeMDP = function (w, pol, h, s) {
    var out = [s];
    for (; h > 0; h--) {
      var s2 = w.nb[5 * s + pol[h * w.N + s]];
      if (s2 === s && out.length > 1 && out[out.length - 1] === s) { out.push(s); continue; }
      out.push(s2); s = s2;
    }
    return out;
  };

  RL.MDPAgent = function (w, kind, seed, eps) {
    var P = RL.MDP, N = w.N;
    this.w = w; this.kind = kind; this.eps = eps === undefined ? P.EPS : eps; this.r = RL.rng(seed); this.env = RL.rng(seed + 7919);
    this.n = new Float64Array(N); this.sum = new Float64Array(N);
    this.sa = new Float64Array(N); this.sb = new Float64Array(N);
    for (var s = 0; s < N; s++) { this.sa[s] = P.A0; this.sb[s] = P.B0; }
    this.visits = new Float64Array(N);
    this.episode = 0; this.returns = []; this.found = -1;
    this.R = new Float64Array(N); this.P = new Float64Array(N);
    this.beginEpisode();
  };
  // Posterior over the mean reward of cell s: mean and variance.
  RL.MDPAgent.prototype.reward = function (s) {
    var P = RL.MDP, prec = 1 / (P.TAU * P.TAU) + this.n[s] / (P.SIG * P.SIG);
    return { m: this.sum[s] / (P.SIG * P.SIG) / prec, v: 1 / prec };
  };
  // Posterior over the slip probability of cell s: mean and variance.
  RL.MDPAgent.prototype.slipPost = function (s) {
    var a = this.sa[s], b = this.sb[s], t = a + b;
    return { m: a / t, v: a * b / (t * t * (t + 1)) };
  };
  // Epistemic uncertainty about cell s, relative to the prior: 1 before any data, towards 0 with data.
  RL.MDPAgent.prototype.fog = function (s) {
    var P = RL.MDP, t0 = P.A0 + P.B0, v0 = P.A0 * P.B0 / (t0 * t0 * (t0 + 1));
    return Math.max(this.reward(s).v / (P.TAU * P.TAU), this.slipPost(s).v / v0);
  };
  RL.MDPAgent.prototype.beginEpisode = function () {
    var w = this.w, N = w.N;
    for (var s = 0; s < N; s++) {
      if (!w.free[s]) continue;
      var rp = this.reward(s);
      if (this.kind === "sample") {
        this.R[s] = rp.m + Math.sqrt(rp.v) * RL.gauss(this.r);
        this.P[s] = RL.betaDraw(this.r, this.sa[s], this.sb[s]);
      } else {
        this.R[s] = rp.m;
        this.P[s] = this.slipPost(s).m;
      }
    }
    this.plan = RL.planMDP(w, this.R, this.P, RL.MDP.H, this.r);
    this.s = w.start; this.t = 0; this.ret = 0; this.trail = [w.start];
    this.visits[w.start]++;
  };
  RL.MDPAgent.prototype.step = function () {
    var w = this.w, P = RL.MDP, s = this.s, k = this.plan.pol[(P.H - this.t) * w.N + s], dith = false;
    if (this.kind === "greedy" && this.r() < this.eps) { k = Math.floor(this.r() * 5); dith = true; }
    var s2 = s;
    if (k > 0) {
      var target = w.nb[5 * s + k];
      if (this.env() < w.slip[s]) {
        var j = 1 + Math.floor(this.env() * 3);
        if (j >= k) j++;
        s2 = w.nb[5 * s + j];
      } else s2 = target;
      if (target !== s) { if (s2 === target) this.sb[s]++; else this.sa[s]++; }
    }
    var y = w.rew[s2] + P.SIG * RL.gauss(this.env);
    this.n[s2]++; this.sum[s2] += y;
    this.ret += y; this.s = s2; this.t++; this.visits[s2]++;
    this.trail.push(s2);
    this.dith = dith;
    if (s2 === w.large && this.found < 0) this.found = this.episode;
    if (this.t >= P.H) {
      this.returns.push(this.ret);
      this.episode++;
      return true;
    }
    return false;
  };
  RL.MDPAgent.prototype.runEpisode = function () {
    while (!this.step()) {}
    this.beginEpisode();
  };

  /* Plotting helpers (browser only) ------------------------------------------------- */

  var UI = RL.ui = {};
  UI.clear = function (node) { while (node.firstChild) node.removeChild(node.firstChild); };
  UI.path = function (pts) {
    var d = "";
    for (var i = 0; i < pts.length; i++) d += (i ? "L" : "M") + pts[i][0].toFixed(1) + "," + pts[i][1].toFixed(1);
    return d;
  };
  UI.area = function (top, base) {
    var d = UI.path(top);
    for (var i = base.length - 1; i >= 0; i--) d += "L" + base[i][0].toFixed(1) + "," + base[i][1].toFixed(1);
    return d + "Z";
  };
  // A titled SVG chart; box.frame(W, H) clears it and sets its viewBox.
  UI.chart = function (parent, title, label, cls) {
    var DI = root.DI, col = DI.el("div", cls || null, parent);
    if (title) col.titleEl = DI.el("div", "di-panel-title", col, title);
    var s = DI.svg("svg", { class: "di-plot", role: "img" }, col);
    DI.svg("title", {}, s).textContent = label;
    return {
      col: col, svg: s,
      frame: function (H) {
        var W = Math.max(260, Math.round(col.clientWidth));
        var t = s.firstChild;
        UI.clear(s);
        s.appendChild(t);
        s.setAttribute("viewBox", "0 0 " + W + " " + H);
        return W;
      }
    };
  };
  UI.text = function (s, x, y, txt, cls, anchor) {
    var t = root.DI.svg("text", { x: x, y: y, class: cls || "di-svg-label" }, s);
    if (anchor) t.setAttribute("text-anchor", anchor);
    t.textContent = txt;
    return t;
  };
  UI.legend = function (parent, items) {
    var DI = root.DI, el = DI.el("div", "di-legend", parent);
    return function () {
      var C = DI.colors();
      UI.clear(el);
      items.forEach(function (it) {
        var span = DI.el("span", "di-legend-item", el);
        var key = DI.el("i", it.dot ? "di-legend-dot" : "di-legend-line", span);
        var col = typeof it.color === "function" ? it.color(C) : C[it.color];
        if (it.dash) { key.style.background = "none"; key.style.borderTop = "2px dashed " + col; key.style.height = "0"; }
        else key.style.background = col;
        if (it.ring) { key.style.background = "none"; key.style.border = "1.5px solid " + col; key.style.boxSizing = "border-box"; }
        span.appendChild(document.createTextNode(it.label));
      });
    };
  };
  // Subscripts and superscripts in labels: {x} in an uppercase label keeps its case (see .di-sym).
  UI.symbolize = function (rootEl) {
    var DI = root.DI, els = rootEl.querySelectorAll(".di-field-label, .di-stat-label, .di-panel-title");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], nodes = [].slice.call(el.childNodes);
      for (var k = 0; k < nodes.length; k++) {
        var nd = nodes[k];
        if (nd.nodeType !== 3 || nd.nodeValue.indexOf("{") < 0) continue;
        var parts = nd.nodeValue.split(/[{}]/), frag = document.createDocumentFragment();
        for (var j = 0; j < parts.length; j++) {
          if (!parts[j]) continue;
          if (j % 2) DI.el("span", "di-sym", frag, parts[j]);
          else frag.appendChild(document.createTextNode(parts[j]));
        }
        el.replaceChild(frag, nd);
      }
    }
  };
  // A play loop on requestAnimationFrame that stops itself when tick() returns false.
  UI.loop = function (tick, onstop) {
    var id = null;
    function frame() {
      if (tick() === false) { id = null; if (onstop) onstop(); return; }
      id = requestAnimationFrame(frame);
    }
    return {
      start: function () { if (!id) id = requestAnimationFrame(frame); },
      stop: function () { if (id) cancelAnimationFrame(id); id = null; },
      running: function () { return !!id; }
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = RL;
  if (root) (root.DI || (root.DI = {})).rl = RL;
})(typeof window !== "undefined" ? window : null);
