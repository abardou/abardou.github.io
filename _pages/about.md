---
layout: about
title: Anthony Bardou
description: Anthony Bardou is a postdoctoral researcher at EPFL working on optimization under uncertainty, with Bayesian optimization and online learning, for problems with structure, problems that change over time, and real systems.
permalink: /

notes: 3              # number of latest Docta Ignorantia notes on the front page
news: true            # includes a list of news items
selected_papers: true # includes a list of papers marked as "selected={true}"
social: false         # contact links are in the intro
scripts:
  - /assets/js/home.js
---

<header class="home-intro">
  <img class="home-portrait" src="{{ '/assets/img/prof_pic.jpg' | relative_url }}" alt="Portrait of Anthony Bardou" width="220" height="220">
  <div class="home-intro-text">
    <h1 class="home-name">Anthony Bardou</h1>
    <p class="home-role">Postdoctoral researcher at <a href="https://www.epfl.ch/en/">EPFL</a>, <a href="https://indy.epfl.ch/">INDY Lab</a>, with <a href="https://people.epfl.ch/patrick.thiran">Prof. Patrick Thiran</a></p>
    <p class="home-lede">I study how to make good decisions with partial knowledge of a world that keeps changing.</p>
    <p class="home-summary">My work spans Bayesian optimization and online learning, from performance guarantees to deployments in wireless networks and autonomous gliders. I did my Ph.D. at <a href="https://www.ens-lyon.fr/">ENS Lyon</a>, and <a href="https://theses.hal.science/tel-04212534">my thesis</a> received the <a href="https://gdr-rsd.fr/laureats-du-prix-de-these-gdr-rsd-edition-2024/">GDR RSD/ASF Best Ph.D. Thesis Award</a>.</p>
    <p class="home-status"><span class="home-status-dot" aria-hidden="true"></span><strong>I am on the job market.</strong> <a href="{{ '/assets/pdf/cv.pdf' | relative_url }}">CV (PDF)</a> <span aria-hidden="true">·</span> <a href="mailto:{{ site.email | encode_email }}">Email</a></p>
    <nav class="home-links" aria-label="Profiles">
      <a href="{{ '/publications/' | relative_url }}">Publications</a>
      <a href="https://scholar.google.com/citations?user={{ site.scholar_userid }}"><i class="ai ai-google-scholar" aria-hidden="true"></i> Scholar</a>
      <a href="https://github.com/{{ site.github_username }}"><i class="fab fa-github" aria-hidden="true"></i> GitHub</a>
      <a href="https://www.linkedin.com/in/{{ site.linkedin_username }}"><i class="fab fa-linkedin" aria-hidden="true"></i> LinkedIn</a>
      <a href="https://orcid.org/{{ site.orcid_id }}"><i class="ai ai-orcid" aria-hidden="true"></i> ORCID</a>
      <a href="https://twitter.com/{{ site.twitter_username }}"><i class="fab fa-twitter" aria-hidden="true"></i> Twitter</a>
    </nav>
  </div>
</header>

<section class="home-section home-research" aria-labelledby="home-research-title">
  <p class="home-label">Research</p>
  <h2 class="home-h2" id="home-research-title">Optimization under uncertainty</h2>
  <p class="home-section-intro">Uncertainty is at the heart of my research. An optimizer rarely knows its objective exactly: it observes it through noise, often without knowing its structure, and the objective itself may change as it learns. I study how to quantify what a model does not know yet, and how to turn this uncertainty into good decisions: where to look next, what to trust, and what to forget.</p>

  <figure class="home-bo">
    <div class="home-fig-plot" data-home-fig="bo" data-label="Animation: a Bayesian optimizer evaluates a one-dimensional function step by step; its uncertainty band shrinks around each evaluation until it finds the maximum."></div>
    <figcaption><span class="hb-key hb-key-truth"></span> The unknown objective, <span class="hb-key hb-key-mean"></span> the model's estimate and <span class="hb-key hb-key-band"></span> its uncertainty. Each new <span class="hb-key hb-key-obs"></span> evaluation goes where the top of the band is highest: where the maximum could still be.</figcaption>
  </figure>

  <div class="home-threads">

    <article class="home-thread">
      <div class="home-thread-text">
        <p class="home-kicker">Structure</p>
        <h3>Gray-box optimization</h3>
        <p>Real objectives are rarely black boxes: many are symmetric, or decompose into smaller parts. I look for ways to infer this structure and build it into the model, which makes the optimizer more sample-efficient.</p>
        <ul class="home-refs">
          <li><a href="{{ '/assets/pdf/ICLR26.pdf' | relative_url }}">Symmetry-aware Bayesian optimization via max kernels</a> <span class="home-venue">ICLR 2026</span> <a class="home-ref-extra" href="https://github.com/abardou/max-kernel">code</a></li>
          <li><a href="{{ '/assets/pdf/ICLR24_CamReady.pdf' | relative_url }}">Relaxing the additivity constraints in decentralized no-regret high-dimensional Bayesian optimization</a> <span class="home-venue">ICLR 2024</span> <a class="home-ref-extra" href="https://github.com/abardou/dumbo">code</a></li>
          <li class="home-ref-note"><a href="{{ site.baseurl }}{% post_url 2026-11-22-symmetries-as-an-inductive-bias %}">{% include blog/emblem.html variant="mark" %} Interactive note: Symmetries as an inductive bias for a Bayesian optimizer</a></li>
        </ul>
      </div>
      <figure class="home-thread-media">
        <div class="home-fig-plot" data-home-fig="symmetry" data-plain="Standard model" data-folded="Knows the mirror symmetry" data-label="Animation: two models of the same symmetric function receive the same evaluations; the one that knows the symmetry copies each evaluation to its mirror image and its uncertainty shrinks much faster."></div>
        <figcaption>The same <span class="hb-key hb-key-obs"></span> evaluations, two models. The second knows the objective is symmetric: it copies each evaluation to its <span class="hb-key hb-key-echo"></span> mirror image, and its uncertainty shrinks much faster.</figcaption>
      </figure>
    </article>

    <article class="home-thread">
      <div class="home-thread-text">
        <p class="home-kicker">Dynamics</p>
        <h3>Learning in a changing world</h3>
        <p>An optimizer deployed in a changing world must keep adapting. I study the fundamental limits of what it can achieve there, as well as the questions practitioners face: when do old observations become misleading, and how often should the system be sampled?</p>
        <ul class="home-refs">
          <li><a href="{{ '/assets/pdf/NeurIPS24_CameraReady.pdf' | relative_url }}">This too shall pass: removing stale observations in dynamic Bayesian optimization</a> <span class="home-venue">NeurIPS 2024</span></li>
          <li><a href="https://arxiv.org/abs/2505.13012">Asymptotic performance of time-varying Bayesian optimization</a> <span class="home-venue">arXiv 2025</span></li>
          <li class="home-ref-note"><a href="{{ site.baseurl }}{% post_url 2026-11-23-chasing-a-moving-optimum %}">{% include blog/emblem.html variant="mark" %} Interactive note: Chasing a moving optimum</a></li>
        </ul>
      </div>
      <figure class="home-thread-media">
        <div class="home-fig-plot" data-home-fig="tracking" data-label="Animation: an optimizer follows the maximum of a function that keeps changing; old evaluations fade and are dropped, and the uncertainty band reopens where the optimizer looked earlier."></div>
        <figcaption>The objective keeps changing. Stale evaluations fade, then are dropped (<span class="hb-key hb-key-x"></span>). Wherever the optimizer looked a moment ago, the band reopens: some uncertainty about the present always remains.</figcaption>
      </figure>
    </article>

    <article class="home-thread">
      <div class="home-thread-text">
        <p class="home-kicker">Real systems</p>
        <h3>From theory to deployment</h3>
        <p>Nothing excites me more than deploying my research on a real system and witnessing its impact firsthand. During my Ph.D., these systems were wireless networks; today, I also work on autonomous gliders, and I am always open to contribute to new domains.</p>
        <ul class="home-refs">
          <li><a href="{{ '/assets/pdf/MSWIM22_CameraReady_NoCopyright.pdf' | relative_url }}">INSPIRE: distributed Bayesian optimization for improving spatial reuse in dense WLANs</a> <span class="home-venue">MSWiM 2022</span> <span class="home-award">Best Paper Award</span></li>
          <li><a href="{{ '/assets/pdf/ToWC25.pdf' | relative_url }}">Assessing the performance of NOMA in a multi-cell context</a> <span class="home-venue">IEEE TWC 2025</span></li>
          <li><a href="https://theses.hal.science/tel-04212534">Online learning for the black-box optimization of wireless networks</a> <span class="home-venue">Ph.D. thesis 2023</span> <span class="home-award">Best Ph.D. Thesis Award</span></li>
        </ul>
      </div>
      <figure class="home-thread-media">
        <div class="home-video">
          <video controls preload="none" playsinline poster="{{ '/assets/vid/posters/launch_drone.jpg' | relative_url }}" width="1280" height="720">
            <source src="{{ '/assets/vid/launch_drone.webm' | relative_url }}" type='video/webm; codecs="vp9"'>
            <source src="{{ '/assets/vid/launch_drone.mp4' | relative_url }}" type='video/mp4; codecs="avc1.640032"'>
          </video>
          <p class="home-video-fallback">This browser cannot play the video. <a href="{{ '/assets/vid/launch_drone.mp4' | relative_url }}">Download it (MP4)</a></p>
        </div>
        <figcaption>First outdoor test flight of our autonomous soaring algorithm, in Switzerland.</figcaption>
      </figure>
      <figure class="home-thread-media home-thread-wide">
        <div class="home-video">
          <video controls preload="none" playsinline poster="{{ '/assets/vid/posters/planner_rayskala.jpg' | relative_url }}" width="1280" height="720">
            <source src="{{ '/assets/vid/planner_rayskala.webm' | relative_url }}" type='video/webm; codecs="vp9"'>
            <source src="{{ '/assets/vid/planner_rayskala.mp4' | relative_url }}" type='video/mp4; codecs="avc1.64001F"'>
          </video>
          <p class="home-video-fallback">This browser cannot play the video. <a href="{{ '/assets/vid/planner_rayskala.mp4' | relative_url }}">Download it (MP4)</a></p>
        </div>
        <figcaption>Over Rayskala, Finland, the glider updates its map of rising air in flight and replans its route to the goal through the thermals it finds.</figcaption>
      </figure>
    </article>

  </div>
</section>
