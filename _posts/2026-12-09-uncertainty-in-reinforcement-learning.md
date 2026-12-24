---
layout: post
title: "Aleatoric and epistemic uncertainty in reinforcement learning"
description: "A reinforcement learning agent faces uncertainty about the outcomes of its actions: the world is unknown, and it may be intrisically random. Most agents do not account for this uncertainty, and act greedily on a single prediction as if it were exact. What would they gain by taking into account this uncertainty? This blog post is a tentative answer to this question based on my readings. I regularly update it as I encounter more papers on the matter. We look for the answer in small interactive problems, then in published benchmarks."
date: 2026-12-09 00:00:00+0100
interactive: true
scripts:
  - /assets/js/docta/core.js
  - /assets/js/docta/rl.js
  - /assets/js/docta/rl-widgets.js
  - /assets/js/docta/rl-epistemic.js
  - /assets/js/docta/rl-worth.js
  - /assets/js/docta/rl-world.js
---

Most reinforcement learning agents make one prediction per decision. For example, a deep Q-network predicts the expected return of each action and takes the highest; a policy network, or a sequence model trained on logged trajectories, directly predicts the next action. Either way, the prediction is a single best guess, and the agent acts as if it were exact. Yet the consequences of an action are uncertain, for two different reasons. First, the world may be intrinsically random: a robot's foot may slip, a user may or may not click. This is **aleatoric uncertainty**. It remains even for an agent that knows everything about its environment, and no amount of data removes it. Second, the agent may not know the world well: it has not tried an action, or not often enough to know its effect. This is **epistemic uncertainty**, and it shrinks as the agent collects data.

An agent that makes a single prediction cannot tell the two kinds of uncertainty apart. It is not obvious that it needs to: representing uncertainty has a cost, and most deep agents do without it. Yet the questions it ignores are real. Should an agent trust its own estimates, especially early on? Should it avoid an action because its outcome is random, or because it has never tried it?

This note looks for answers in small problems, simple enough to be visualized, where an agent that ignores uncertainty meets agents that exploit it.

## Two kinds of uncertainty

At each step, the agent observes the state $$s$$ of its environment, takes an action $$a$$ and receives a reward $$r$$, and the environment moves to a next state $$s'$$ drawn from a transition distribution $$P(s' \mid s, a)$$: this is a Markov decision process (MDP). A policy $$\pi$$ chooses the actions. The return is the discounted sum of the rewards, $$G = \sum_{t \geq 0} \gamma^t r_t$$, with a discount factor $$\gamma \in [0, 1)$$. The value of an action is its expected return when the policy $$\pi$$ is followed afterwards, $$Q^\pi(s, a) = \mathbb{E}[G \mid s_0 = s, a_0 = a]$$. Classical RL learns values with the Bellman equation,

$$
Q^\pi(s, a) = \mathbb{E}\big[r + \gamma\, Q^\pi(s', a')\big], \qquad a' \sim \pi(s'),
$$

and improves the policy by choosing the actions with the highest values.

The **greedy agent** estimates the value of each action with a single number, $$\hat{Q}(s, a)$$, and takes the action with the highest estimate, as if the estimate were exact. Control theory calls this *certainty equivalence*. An agent that predicts the next action directly, such as a policy trained to imitate logged decisions, is in the same position: it makes one prediction, with no measure of how reliable it is. Throughout this note, the baseline is the greedy agent, along with its dithering variant, $$\epsilon$$-greedy, which takes a random action with probability $$\epsilon$$ to force exploration.

Write $$\theta$$ for everything the agent does not know about its environment: the transition distribution $$P$$ and the distribution of the rewards. Even when $$\theta$$ is known, the return is random, because rewards and transitions are. A Bayesian agent holds a posterior distribution $$p(\theta \mid \mathcal{D})$$ over environments, given its data $$\mathcal{D}$$. By the law of total variance, the variance of its prediction of the return splits into two terms:

$$
\mathrm{Var}[G \mid \mathcal{D}] = \underbrace{\mathbb{E}\big[\mathrm{Var}[G \mid \theta] \,\big|\, \mathcal{D}\big]}_{\text{aleatoric}} + \underbrace{\mathrm{Var}\big[\mathbb{E}[G \mid \theta] \,\big|\, \mathcal{D}\big]}_{\text{epistemic}}.
$$

The aleatoric term is the variance of the return within an environment, averaged over the plausible environments. The epistemic term measures how much the plausible environments disagree about the expected return; it vanishes when the posterior concentrates on the true environment. Below, a single action has a Gaussian return, with a known standard deviation $$\sigma$$ and an unknown mean $$\mu$$ whose prior is standard normal.

<figure class="di-widget di-wide" data-di-widget="rl-two">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>One action whose return is Gaussian, with a standard deviation σ known to the agent and an unknown mean (standard normal prior). Left: the observed returns (histogram, and one tick per observation), the true distribution of the return (orange) and the posterior distribution of its mean (blue); both curves are scaled to the same height, and the tick on the axis marks the true mean. Right: the variance of the agent's prediction of the next return, split into its aleatoric part σ² and its epistemic part s²ₙ. Dashed: the same quantities for all n up to 1000.</figcaption>
</figure>

After a thousand observations, the posterior of the mean has shrunk to a spike, while the histogram of the returns has converged to their true distribution. After $$n$$ observations, the posterior variance of $$\mu$$ is $$s_n^2 = 1/(1 + n/\sigma^2)$$, which decreases like $$\sigma^2/n$$. The variance of the return stays $$\sigma^2$$. More data tells the agent what to expect on average, never exactly what it will get next. Note also that the total variance never goes below $$\sigma^2$$. So an agent that measures its uncertainty by its prediction error cannot tell an action it does not know from an action that is merely noisy.

Where the line between the two kinds falls depends on the agent's model, not only on the world: aleatoric is whatever the model treats as random once $$\theta$$ is known.[^compute] For instance, when the agent does not observe the full state of its environment, part of what looks like randomness is a hidden state that it could infer from its observations. Its belief about this hidden state is epistemic uncertainty; such a problem is a partially observable MDP ([Kaelbling, Littman and Cassandra, 1998](https://doi.org/10.1016/S0004-3702%2898%2900023-X)). Epistemic uncertainty does not always vanish, either. When the world keeps changing in ways that its past does not predict, the agent's uncertainty about the present stays above a floor, however long it observes, as a [previous note](/blog/2026/chasing-a-moving-optimum/) showed for time-varying optimization. This uncertainty is about the state of the world, so it is epistemic, yet no amount of data removes it.

## Telling the two kinds of uncertainty apart

An agent that predicts a single number per action measures neither kind. To measure both, it needs two things: a model of the distribution of the return, whose spread estimates the aleatoric part, and a distribution over such models, whose spread estimates the epistemic part. The most common choice is an ensemble of $$K$$ networks, trained on the same data, each predicting a mean $$\mu_k(s)$$ and a variance $$\sigma_k^2(s)$$ ([Lakshminarayanan, Pritzel and Blundell, 2017](https://arxiv.org/abs/1612.01474); [Chua et al., 2018](https://arxiv.org/abs/1805.12114)). The two terms of the decomposition are then estimated by ([Depeweg et al., 2018](https://arxiv.org/abs/1710.07283))

$$
\underbrace{\frac{1}{K}\sum_{k} \sigma_k^2(s)}_{\text{aleatoric}} \quad\text{and}\quad \underbrace{\frac{1}{K}\sum_{k} \big(\mu_k(s) - \bar{\mu}(s)\big)^2}_{\text{epistemic}}, \qquad \bar{\mu}(s) = \frac{1}{K}\sum_k \mu_k(s).
$$

Below, an ensemble of ten models learns the return of each state in a one-dimensional state space. The return is noisier in a band of states in the middle, and there are no observations on the right side.

<figure class="di-widget di-wide" data-di-widget="rl-map">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>Ten models fitted to the same observed returns. Top: the models (blue) and the noise they predict around their mean (orange). Bottom: the variance of the next return in each state, split into the predicted noise (aleatoric, orange) and the disagreement between the models (epistemic, blue); the ticks mark the observations.</figcaption>
</figure>

Press and hold on the noisy band: the blue part shrinks, while the orange part converges to the variance of the noise and stays there. Now hold on the right side, where there are no observations yet: the blue part shrinks there too. The prediction error of a single model measures the sum of the two parts. This sum can be the same in a noisy state that the agent knows well and in a quiet state that it has never seen. Only the split tells the agent where it can still learn something.

Members of an ensemble disagree only if something makes them differ. Data make them agree, which is the point. Away from the data, something else must make them differ: a prior. With randomized prior functions, each member is the sum of a trained network and a fixed, random prior network ([Osband, Aslanides and Cassirer, 2018](https://arxiv.org/abs/1806.03335)). For linear models with Gaussian noise, an ensemble trained this way, on targets perturbed by noise, produces exact posterior samples. Switch the random priors off: away from the data, all members fall back on the same guess, and the ensemble becomes confidently ignorant.

Exact posteriors are intractable for deep networks, so agents use cheaper estimates of epistemic uncertainty. Bootstrapped DQN trains several value heads on resampled data ([Osband et al., 2016](https://arxiv.org/abs/1602.04621)). Epistemic neural networks add a small network that produces ensemble-like samples at a fraction of the cost ([Osband et al., 2023](https://arxiv.org/abs/2107.08924)). Monte Carlo dropout is even cheaper, but its spread does not necessarily shrink with data ([Gal and Ghahramani, 2016](https://arxiv.org/abs/1506.02142)). The crudest estimates measure novelty: visit counts, pseudo-counts derived from density models ([Bellemare et al., 2016](https://arxiv.org/abs/1606.01868); [Ostrovski et al., 2017](https://arxiv.org/abs/1703.01310)), or random network distillation (RND), which trains a network to predict the output of a fixed random network; its error decreases as a state is visited more often ([Burda et al., 2019b](https://arxiv.org/abs/1810.12894)).

## Exploiting randomness

### Learning the whole distribution of the return

Classical RL learns the expected return. Distributional RL ([Bellemare, Dabney and Munos, 2017](https://arxiv.org/abs/1707.06887)) learns its whole distribution: the return $$Z(s, a)$$ of action $$a$$ in state $$s$$ is a random variable that satisfies a distributional Bellman equation,

$$
Z(s, a) \overset{D}{=} r + \gamma\, Z(S', A'),
$$

where $$\overset{D}{=}$$ means that both sides have the same distribution, and $$S'$$ and $$A'$$ are the random next state and action. The right-hand side transforms the distributions of the next returns in three operations: shrink them by $$\gamma$$, shift them by $$r$$, and mix them according to the probabilities of the next states. For a fixed policy, repeating this backup converges to the true distribution of the return. A distribution has infinitely many degrees of freedom, so a practical agent projects the result onto a finite representation. C51 places atoms at fixed returns and learns their probabilities ([Bellemare et al., 2017](https://arxiv.org/abs/1707.06887)). QR-DQN does the opposite: its atoms have equal probabilities, and it learns their positions, which are the quantiles of the return ([Dabney et al., 2018a](https://arxiv.org/abs/1710.10044)). Implicit quantile networks (IQN) learn the whole quantile function, with a network that takes the quantile level as input ([Dabney et al., 2018b](https://arxiv.org/abs/1806.06923)).

<figure class="di-widget di-wide" data-di-widget="rl-backup">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>One backup of Z(s, a) = r + γ Z(S′), where the next state S′ is s₁ with probability p and s₂ otherwise, with r = 1 and γ = 0.8. The return from s₁ is unimodal and the return from s₂ is bimodal. The five steps go through the backup; the dashed line is the mean, which is all that classical RL keeps. The projection uses 5 to 41 atoms at fixed returns between −1 and 9, as in C51. The heights of the stems are proportional to the probabilities of the atoms.</figcaption>
</figure>

The learned distribution estimates aleatoric uncertainty. It is the agent's best guess of the distribution of the return, not a measure of its confidence in that guess: with more data, its spread converges to the spread of the true return, not to zero. An agent that acts on the mean, as DQN does, would seem to have no use for the rest of the distribution. Yet on the 57 games of the Atari benchmark, replacing the output of DQN by a categorical distribution raised its median human-normalized score from 79% to 178%, and quantile representations raised it further, to 193% for QR-DQN and 218% for IQN ([Dabney et al., 2018b](https://arxiv.org/abs/1806.06923), Table 1). The gain has nothing to do with risk, since these agents still act on the mean. In tabular and linear settings, distributional and classical RL behave identically; the difference only appears with deep networks ([Lyle, Castro and Bellemare, 2019](https://arxiv.org/abs/1901.11084)). Predicting a whole distribution gives a richer learning signal, which shapes better representations.

### Acting on the spread: risk-sensitive RL

An agent that maximizes the expected return is risk-neutral: it accepts a small chance of disaster for a slightly better average. Risk-sensitive RL replaces the expectation by a risk measure of the return. Examples are the mean–variance criterion $$\mathbb{E}[G] - \lambda\, \mathrm{Var}[G]$$, the exponential utility $$-\frac{1}{\beta}\log \mathbb{E}\big[e^{-\beta G}\big]$$, and, most common in recent work, the **conditional value at risk** (CVaR) at level $$\alpha \in (0, 1]$$, the mean of the worst $$\alpha$$ fraction of returns ([Rockafellar and Uryasev, 2000](https://doi.org/10.21314/JOR.2000.038)). At $$\alpha = 1$$ it is the mean; as $$\alpha \to 0$$, it approaches the worst case.

CVaR has a subtlety. Halfway through an episode, how cautious the agent should be depends on how well the episode has gone so far. So the policy that optimizes the CVaR of the whole return does not optimize the CVaR of the remaining return, and it is not Markov in the original state. It becomes Markov again once the return accumulated so far is added to the state, which allows dynamic programming (Bäuerle and Ott, 2011; [Chow et al., 2015](https://arxiv.org/abs/1506.02188)). A distributional agent can also act on a distorted expectation of its quantile function, which includes CVaR ([Dabney et al., 2018b](https://arxiv.org/abs/1806.06923)). Below, a walker must cross a grid along a cliff. Each step costs 1, and falling off the cliff ends the episode badly. The policy maximizes the CVaR of the return at level $$\alpha$$, computed exactly by adding the number of steps taken to the state.

<figure class="di-widget di-wide" data-di-widget="rl-cliff">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>A 12 × 4 grid. The walker starts bottom-left and must reach the goal bottom-right; each step costs 1, and with probability 0.1 the walker moves in a uniformly random direction instead of the chosen one. Falling off the cliff ends the episode with a return of −25. Top: the route of the policy when it does not slip (line), how often it visits each cell (shading), and walkers that follow it. Bottom: the exact distribution of the return of the policy; the worst α fraction of the returns is shaded, and the dashed lines mark the mean and the mean of the worst α (the CVaR).</figcaption>
</figure>

The risk-neutral walker ($$\alpha = 1$$) walks along the cliff: it saves two steps and falls 23% of the time. At $$\alpha = 0.5$$, it walks one row higher: its mean return drops by only 0.24, and it falls less than 5% of the time. At $$\alpha = 0.05$$, it takes the top row; the remaining falls happen next to the start and the goal, which are on the edge of the cliff.

## Exploiting ignorance

Epistemic uncertainty tells the agent where its estimates cannot be trusted. The greedy agent has no such information.

### The simplest problem: two actions

Take a single state and two actions: a two-armed bandit. Each action gives a Gaussian reward, with mean 0.5 for one action and 0 for the other, and a standard deviation $$\sigma$$ that the agent knows. The agent does not know the means. Its performance is measured by its **regret**: the reward it loses compared with always taking the better action, summed over steps.

The greedy agent tries each action once, then always takes the one with the higher estimated mean, and updates its estimates as rewards come in. The dithering agent does the same, but takes a random action 10% of the time.

Two families of strategies use epistemic uncertainty instead.

**Optimism in the face of uncertainty.** The agent adds to each estimate a bonus that grows with its epistemic uncertainty, then takes the best action. An action that has rarely been tried gets a large bonus, so it looks attractive until it has been tried enough. Here, the bonus is $$\sqrt{2 \log t}$$ posterior standard deviations, as in the upper confidence bounds of [Auer, Cesa-Bianchi and Fischer (2002)](https://doi.org/10.1023/A:1013689704352).

**Posterior sampling.** The agent draws a plausible mean for each action from its posterior, and takes the best action for this draw (Thompson, 1933). Each action is then taken with the probability that it is the best one.

The greedy agent never wastes a step on an action that it believes to be worse. Is it better off for it?

<figure class="di-widget di-wide" data-di-widget="rl-lockin">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>A two-armed bandit with Gaussian rewards of means 0.5 and 0. All agents know σ and start from a standard normal prior on each mean. Each panel shows the cumulative regret of one agent: 80 runs (thin lines) and the mean over 300 runs (thick line). A run is locked in if it took the worse action most of the time in its second half. Bottom: the mean regret after 1000 steps.</figcaption>
</figure>

Half of the greedy runs are flawless: after their first two steps, they never take the worse action again. But with $$\sigma = 1$$, about one run in five takes the worse action for good, and these runs alone give the greedy agent the highest mean regret of the four.

They all start the same way. The better action gets an unlucky first reward, lower than that of the worse action. The greedy agent switches to the worse action, and from then on it only learns about the worse action. Its estimate of the worse action becomes accurate, while its estimate of the better action stays where the unlucky reward left it, since the agent never takes that action again. The mistake hides itself: it stops the agent from collecting the data that would reveal it.

The greedy agent falls into this trap because it compares two estimates without knowing what each is worth: an estimate built on one reward and an estimate built on five hundred look the same to it. What it is missing is its epistemic uncertainty. Aleatoric noise makes the first estimate wrong, but ignoring epistemic uncertainty makes the error permanent. Raise $$\sigma$$, and the first rewards mislead more often, so more greedy runs lock in.

Optimism and posterior sampling know that their estimate of the better action rests on a single reward. Optimism gives it a large bonus, and posterior sampling sometimes draws a high value for it. Either way, the agent takes the better action again, sees that its first reward was unlucky, and switches back. The dithering agent escapes too, but blindly: it keeps taking random actions at the same rate long after it has learned which action is better.

The gap grows with time. A locked-in run loses the same reward at every step, so the regret of the greedy agent grows linearly with the number of steps, and so does that of the dithering agent, more slowly. Optimism and posterior sampling keep checking the worse action, but less and less often, since each check makes them more confident. Their regret grows only logarithmically, which is the best possible rate ([Lai and Robbins, 1985](https://doi.org/10.1016/0196-8858%2885%2990002-8); [Agrawal and Goyal, 2012](https://arxiv.org/abs/1111.1797)).

Exploration is not always worth it, though. When the situations an agent faces vary enough on their own, its greedy choices already produce the data that correct its mistakes. In contextual bandits whose contexts are diverse enough, the greedy agent is as good as any other, up to constants ([Bastani, Bayati and Khosravi, 2021](https://arxiv.org/abs/1704.09011)).

### Deep exploration

In a bandit, every action reveals its own reward. In an MDP, information can lie far away, at the end of a sequence of actions. The DeepSea problem puts it at the end of a long one ([Osband et al., 2019](https://arxiv.org/abs/1703.07608); [Osband et al., 2020](https://arxiv.org/abs/1908.03568)): to reach the only reward, the agent must choose "right" $$N - 1$$ times in a row, paying a small cost each time.

<figure class="di-widget di-wide" data-di-widget="rl-deepsea">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>DeepSea with depth N. The agent starts top-left and moves down one row per step, choosing left or right; moving right costs 0.01/N, and the only reward, 1, is in the bottom-right cell (star), reached by moving right N − 1 times in a row. Transitions are known and rewards are learned. Each panel shows the cells visited so far (stronger color for more visits) and the current episode. Dithering: uniformly random actions, the best that dithering can do here. Optimism: plans with every estimated reward plus a bonus 1/√(n + 1), where n is the number of times the action was taken. Posterior sampling: draws every reward from its posterior (prior N(0, 1)) once per episode and plans with the draw. Bottom: the number of episodes until the treasure is first found; 2^(N−1) on average for random actions, simulated for the others (the average over 8 seeds for posterior sampling).</figcaption>
</figure>

The greedy agent's estimates say that moving right only costs, so it always moves left. Dithering makes it move right now and then, but one step at a time, and the chance that random steps line up into the right sequence falls exponentially with its length. Since its greedy choice is "left", a dithering agent moves right with probability at most ½ at each step, so it succeeds with probability at most $$2^{-(N-1)}$$ per episode. At depth 20, that is half a million episodes on average. Optimism needs 120, and posterior sampling about 50. Both scale polynomially with the depth, because they commit to a plan that leads to what they do not know. This is **deep exploration**.

With optimism, planning carries the bonuses of untried actions back to the start, so the plan leads straight to the unknown, however far it is. Optimism also has the strongest guarantees in RL: E³ and R-max learn near-optimal policies in polynomial time (Kearns and Singh, 2002; [Brafman and Tennenholtz, 2002](https://www.jmlr.org/papers/v3/brafman02a.html)), UCRL2 has a regret of order $$\sqrt{T}$$ after $$T$$ steps ([Jaksch, Ortner and Auer, 2010](https://jmlr.org/papers/v11/jaksch10a.html)), and UCBVI matches the minimax lower bound for episodic problems up to logarithmic factors ([Azar, Osband and Munos, 2017](https://arxiv.org/abs/1703.05449)). With posterior sampling, the agent draws a whole environment at the start of each episode and follows the optimal policy for this draw until the episode ends (Strens, 2000; [Osband, Russo and Van Roy, 2013](https://arxiv.org/abs/1306.0940)). If the draw puts a reward far away, the agent goes all the way there.

### Seeking information itself

Do optimism and posterior sampling explore as well as possible? Suppose that the environment $$\theta$$ is drawn from a known prior. Adding the agent's posterior to the state then gives a new MDP, called Bayes-adaptive. Its optimal policy maximizes the expected return under the prior: it is **Bayes-optimal**, and it solves the exploration–exploitation trade-off exactly (Duff, 2002). Below, a treasure lies at one end of a corridor, and a sign at the end of a side branch tells which end. Which agent reads the sign?

<figure class="di-widget di-wide" data-di-widget="rl-signpost">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>The treasure is at one end of a corridor, left or right with equal probability; the corridor extends 7 cells on each side of the start. A sign at the end of a side branch of length D shows the side of the treasure. Posterior sampling bets on a side drawn from its posterior, and walks back if it is wrong; optimism behaves the same way, since both sides are equally promising. Its two possible bets are drawn as two walkers, each with probability ½. The Bayes-optimal agent reads the sign when the detour, 2D steps, is shorter than the expected detour of a bet, 7 steps (half of the time, the 14 steps back). Bottom: the expected number of steps to the treasure of both strategies, as a function of D.</figcaption>
</figure>

Neither posterior sampling nor optimism ever reads it. Each acts optimally in a single environment, a sampled one or the most favorable one, and in a known environment, an action whose only value is information is never the best choice. The Bayes-optimal agent values the information itself: it takes the detour when the detour is shorter than the expected cost of a wrong bet. Bayes-optimal policies are intractable in general. They are approximated by tree search over sampled environments ([Guez, Silver and Dayan, 2012](https://arxiv.org/abs/1205.3109)), or learned by meta-RL, with a recurrent policy trained on many environments drawn from the prior ([Duan et al., 2016](https://arxiv.org/abs/1611.02779); [Wang et al., 2016](https://arxiv.org/abs/1611.05763); [Zintgraf et al., 2020](https://arxiv.org/abs/1910.08348)).

Information-directed sampling also values information, at a much lower cost ([Russo and Van Roy, 2014](https://arxiv.org/abs/1403.5556)). For each action, it weighs two quantities: the regret that the action is expected to cost, and how much it reveals about which action is best. It then takes the action with the lowest ratio of the squared regret to the information. It uses both kinds of uncertainty explicitly. For a Gaussian return, one more observation of an action brings $$\tfrac{1}{2}\log\big(1 + s^2/\sigma^2\big)$$ nats of information about its mean, where $$s^2$$ is the epistemic variance and $$\sigma^2$$ the aleatoric one. An action the agent knows little about is worth trying, unless it is so noisy that one try teaches nothing. In deep RL, information-directed exploration estimates $$s^2$$ with an ensemble and $$\sigma^2$$ with a distributional critic ([Nikolov et al., 2019](https://arxiv.org/abs/1812.07544)).

### Other uses of ignorance

Model-based agents plan with a learned model, and a planner that searches for the best actions in it finds the places where the model is wrong. PILCO propagates the uncertainty of a Gaussian-process model through its predicted trajectories (Deisenroth and Rasmussen, 2011). PETS samples trajectories through an ensemble of networks that each predict a mean and a variance, the same kind of ensemble as in the uncertainty map above ([Chua et al., 2018](https://arxiv.org/abs/1805.12114)). MBPO keeps simulated trajectories short ([Janner et al., 2019](https://arxiv.org/abs/1906.08253)). Optimistic planning over the plausible models explores efficiently in continuous control ([Curi, Berkenkamp and Krause, 2020](https://arxiv.org/abs/2006.08684)). Robust MDPs maximize the value in the worst environment of a confidence set (Iyengar, 2005; Nilim and El Ghaoui, 2005), and EPOpt maximizes the CVaR of the return over an ensemble of simulators ([Rajeswaran et al., 2017](https://arxiv.org/abs/1610.01283)). These are risk measures over the posterior: unlike risk measures over the return, they become risk-neutral as the posterior concentrates. Safe exploration combines both attitudes: it seeks epistemic uncertainty, but only in states that its model certifies as safe with high confidence ([Turchetta, Berkenkamp and Krause, 2016](https://arxiv.org/abs/1606.04753); [Berkenkamp et al., 2017](https://arxiv.org/abs/1705.08551)).

## When the two kinds are confused

Curiosity-driven agents explore without any external reward: they reward themselves for observations that their model predicts poorly. The prediction error is a natural bonus. It is large where the agent has not been, and it shrinks as the agent learns. But as the first figure showed, the expected squared error of a prediction is the total variance, which never goes below $$\sigma^2$$. Therefore, a curious agent may struggle when the aleatoric uncertainty is high. This is the noisy-TV problem.

Below, two curious agents explore four rooms without any reward. Each cell shows a fixed signal, except the TV, which shows noise. Both agents use the decomposition of the first figure in each cell. They differ only in their bonus: one is rewarded by its prediction error, the other by the disagreement between its models, which is the epistemic part alone.

<figure class="di-widget di-wide" data-di-widget="rl-noisytv">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>A grid of 180 free cells. Every cell shows a fixed signal drawn from N(0, 0.25), except the TV, which shows a fresh draw from N(0, σ²) at every frame. At each step, an agent moves to a neighboring cell or stays, and watches its cell for four frames. For each cell, it estimates the noise level of the signal (pulled towards a prior guess, variance 0.05) and the posterior variance of its mean (prior variance 0.25). Prediction error: the bonus of a cell is the error the agent expects on its next frame, the sum of both variances. Disagreement: the bonus is the posterior variance alone, which is what the disagreement of an ensemble measures. Both agents plan with a discount of 0.8, as if each bonus could be collected again. Shading: how often each cell was visited. Bottom: the number of cells explored.</figcaption>
</figure>

With $$\sigma = 1$$, the agent rewarded by its prediction error finds the TV at step 20, having explored 21 cells, and never leaves it. Its prediction error there never decreases, because it is aleatoric. Lower the noise, and the TV captures it later, or not at all. The agent stays in front of the TV as long as the error it expects there is larger than what it expects from the nearest unexplored cells, discounted by their distance. The agent rewarded by disagreement watches the TV for two steps, moves on, and explores all 180 cells. It comes back to the TV only when there is nothing left to explore, since the mean of a noisy signal is the slowest to learn.

[Burda et al. (2019a)](https://arxiv.org/abs/1808.04355) tested the noisy-TV problem with deep curious agents in a 3D maze: they added a TV whose channel the agent could change, and learning slowed down drastically. The TV does not even need to be truly random: a pseudorandom one is just as unpredictable to the agent, and captures it just as well. A bonus that measures epistemic uncertainty avoids the trap. The disagreement between models trained on the same data vanishes once each model has learned the average of the noise ([Pathak, Gandhi and Gupta, 2019](https://arxiv.org/abs/1906.04161)). So do the information gain about the dynamics ([Houthooft et al., 2016](https://arxiv.org/abs/1605.09674)) and a prediction error with the aleatoric part removed ([Mavor-Parker et al., 2022](https://arxiv.org/abs/2102.04399)). A prediction-error bonus rewards the agent for randomness; an epistemic bonus rewards it for structure that it has not learned yet. Real environments are full of noisy TVs: leaves in the wind, other agents, the agent's own stochastic actions.

The same confusion appears in two other forms. First, a learned distribution of returns is not a posterior. Using its spread as an exploration bonus rewards noisy actions, for the same reason. Methods that combine distributional RL with exploration therefore estimate epistemic uncertainty separately, with an ensemble of distributional critics, as information-directed exploration does. Second, entropy is not uncertainty. Maximum-entropy RL, such as soft actor-critic, adds the entropy of the policy to the reward ([Haarnoja et al., 2018](https://arxiv.org/abs/1801.01290)), but the randomness of the resulting policy does not shrink as the agent learns about its environment. It is dithering, however principled, and it can fail on simple deep-exploration problems ([O'Donoghue et al., 2020](https://arxiv.org/abs/2001.00805)).

## Two maps of the same world

Each problem so far isolates one effect. A real environment mixes them all, so let us put a greedy agent and posterior sampling in one. The world below is a small MDP on a grid. The agent starts on the left, in a room with a small reward three steps away. A door leads to a second room, with a large reward on the far side and a patch of slippery cells on the way. At every step, the agent moves to a neighboring cell or stays where it is, and receives the reward of the cell it is in, plus a little noise. An episode lasts 30 steps. On a slippery cell, a move fails 30% of the time and sends the agent in one of the other directions. The agent knows the walls, but neither the rewards nor which cells are slippery.

Both agents hold the same posterior over the world and plan with the same algorithm. They differ in one line of code. The greedy agent plans with the mean of its posterior, and dithers 10% of the time. Posterior sampling draws one world from its posterior at the start of each episode, and plans with it until the episode ends. Each map shows what one agent believes, with the same symbols as the world. Only the map of posterior sampling shows the fog of what the agent does not know, since the greedy agent ignores it. What will each agent find?

<figure class="di-widget di-wide" data-di-widget="rl-world">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>A 10 × 6 grid. Small reward: 0.3 per step; large reward: 1 per step; Gaussian noise with standard deviation 0.1 on every reward. Slippery cells: a move fails with probability 0.3. Episodes of 30 steps, all starting from the ring. Both agents put a N(0, 0.5²) prior on the mean reward of every cell and a Beta(0.1, 1.9) prior on its chance of slipping (mean 5%), and plan by finite-horizon value iteration. The greedy agent plans with the posterior means; posterior sampling with one draw per episode. Maps: gold discs show the mean reward, stripes the chance of slipping, fog the epistemic uncertainty relative to the prior; dashed rings show the rewards that posterior sampling imagines this episode, and dotted lines the plan for the rest of the episode. Bottom: the return of every episode in the run on display (dots) and the mean over 40 runs (lines), computed in your browser.</figcaption>
</figure>

The greedy agent usually finds the small reward in its first episode, and stays there for good. On its map, every cell starts with a mean reward of zero and the small reward is the only one above it, so the best plan is to walk there and stay. The second room shows no reward, exactly like the empty cells that the agent has checked: a mean does not say how much data it rests on. Dithering does not help. As in DeepSea, random steps scatter instead of lining up into the long walk to the second room, and when one does cross the door, the plan pulls the agent straight back.

Posterior sampling plans in a world drawn from its posterior. In the fog, the draw can be anything the prior allows, so it puts high rewards on some unexplored cells: the dashed rings. The agent walks to the most promising one, and usually finds it empty. The fog clears there, and later draws stop putting rewards on it: each episode rules out a guess for good. Nearby guesses come first, since their reward can be collected for longer, so the first room is cleared before the second.

Checking guesses earns little, so posterior sampling starts below the greedy agent on the chart. But there are only so many guesses to check, while the large reward, once found, pays about 1 per step instead of 0.3 in every episode that follows. From then on, a guess is worth a trip only if it could beat the large reward, and few draws do: posterior sampling explores as long as the unknown might beat what it knows, and no longer. In the end, it collects about 2.5 times more per episode than the greedy agent.

On the map of posterior sampling, the fog also lifts over the slippery cells, more slowly, but the stripes stay: the agent has learned that it will slip there, and no further visit will change that. It crosses them anyway, because the detour costs more.

Now click the first room to move the large reward there. The greedy agent may now stumble on it before it settles on the small reward, and the gain of posterior sampling shrinks. Knowing what one does not know is worth the most behind a door that the greedy agent has no reason to open.

## What is it worth?

Each problem above gave its own answer to the question of this note. All of them are simple enough to compute the gain over the greedy agent, exactly or from many runs:

| Problem | Greedy agent | Agent that exploits uncertainty | Gain |
|---|---|---|---|
| Two-armed bandit, σ = 1, 1000 steps | regret 98 (37 if it dithers) | posterior sampling: 16 | 6 times less regret, growing linearly with the horizon |
| DeepSea, depth 20 | never finds the reward; dithering: 524,288 episodes | posterior sampling: about 50 | exponential in the depth |
| Noisy TV, σ = 1 | prediction-error bonus: 21 of 180 cells | disagreement bonus: 180 of 180 | the difference between exploring and not |
| Small world, 150 episodes | 6.6 per episode | posterior sampling: 16.2 | 2.5 times more, out of 19.4 possible |
| Slippery cliff | falls 23% of the time | CVaR at α = 0.5: falls 4.7% | a safer tail, for 0.24 of mean return |

Published benchmarks tell a more mixed story. Each row below compares an agent that exploits uncertainty with the same agent without it, or the closest one, from the same paper or table.

<figure class="di-widget di-wide" data-di-widget="rl-gains">
  <noscript><p class="di-caption">This figure is interactive and needs JavaScript.</p></noscript>
  <figcaption>Gain of an agent that exploits uncertainty over the same agent without it, as the ratio of their scores (of their regrets for display advertising), on a logarithmic scale; hover for the values and sources. Atari: median human-normalized score of the best agent over 200 million frames, on 55 games, as collected by Nikolov et al. (2019); Bootstrapped DQN and the information-directed agents are compared with Double DQN, whose targets they use. Montezuma's Revenge and the other hard-exploration games: raw scores. D4RL: normalized scores, averaged (SAC-N, MOPO) or summed (CQL) over datasets. Display advertising: regret in click-through rate, from logged contexts and simulated clicks.</figcaption>
</figure>

Four takeaways stand out. First, the gains of distributional RL are large and consistent, between ×2 and ×3 on the Atari median, although they come from better learning rather than from acting on risk. Second, exploration pays most where the greedy agent cannot correct its own mistakes. On Montezuma's Revenge, whose rewards lie behind long sequences of actions, exploration bonuses multiply the score by 3 to 7. Across the Atari suite, where dithering finds the rewards of most games, the epistemic agents gain much less: Bootstrapped DQN improves the median over Double DQN by only 18%, although it reaches human performance 30% faster ([Osband et al., 2016](https://arxiv.org/abs/1602.04621)). On the other hard-exploration games, the same bonuses that excel on Montezuma's Revenge do no better than ε-greedy, and sometimes worse ([Taiga et al., 2020](https://arxiv.org/abs/2109.11052)). Bonuses are crude estimates of epistemic uncertainty, tuned on one game, so part of this disappointment is theirs rather than the principle's. Third, using both kinds pays: information-directed exploration, which weighs epistemic uncertainty by the aleatoric noise, gains ×2.1 over Double DQN, while the same agent with a constant noise level gains ×1.6. Fourth, when the agent learns from a fixed dataset and cannot explore, the opposite attitude pays: **pessimism**, which avoids the actions whose value is uncertain. It is what makes learning from fixed data work at all. On the 18 locomotion datasets of the D4RL benchmark, the same actor-critic agent averages a normalized score of 16.2 without a penalty on the disagreement of its critics, and 84.5 with one ([An et al., 2021](https://arxiv.org/abs/2110.01548)). Compared with an agent that only predicts the next action, pessimism makes no difference on locomotion, where the logged trajectories already contain good behavior. On mazes, where a good policy must stitch together pieces of different trajectories, it multiplies the score by 2.7 ([Kostrikov, Nair and Levine, 2022](https://arxiv.org/abs/2110.06169)).

So the value of epistemic uncertainty is the cost of the mistakes that the greedy agent cannot correct by itself. It comes late, since exploration costs before it pays off. It is zero when the greedy agent's own data correct its mistakes, as with diverse contexts. It grows linearly with the horizon when an unlucky estimate can lock the greedy agent in, and exponentially with the depth when the information lies behind a sequence of actions. It decides whether learning works at all when noise can capture the agent's curiosity, or when the data are fixed. In a world that keeps changing, it never vanishes: estimates go stale, and the agent must keep checking them. Aleatoric uncertainty is valuable in another way. It changes what the agent optimizes when the agent cares about the tail of its returns, and it helps deep agents learn even when they do not.

## Summary

| Family | Uncertainty | What it does with it | Examples |
|---|---|---|---|
| Distributional RL | aleatoric | learns it, as a richer learning signal | C51, QR-DQN, IQN |
| Risk-sensitive RL | aleatoric | avoids it, as a preference | mean–variance, exponential utility, CVaR |
| Ensembles, posteriors | both | separates them | ensembles of distributional models, randomized priors, epistemic networks |
| Optimism | epistemic | seeks it, through bonuses | UCB, R-max, UCRL2, UCBVI, count and novelty bonuses |
| Posterior sampling | epistemic | seeks it, through samples | Thompson sampling, PSRL, randomized value functions, bootstrapped DQN |
| Information-directed and Bayes-adaptive RL | both | values information | information-directed sampling, Bayes-adaptive search, meta-RL |
| Offline pessimism | epistemic | avoids it | lower confidence bounds, ensemble penalties, CQL, MOPO, MOReL |
| Robust and safe RL | epistemic | hedges against it | robust MDPs, EPOpt, safe sets from Gaussian processes |

For further reading: the survey on Bayesian RL by [Ghavamzadeh et al. (2015)](https://arxiv.org/abs/1609.04436), the book on distributional RL by [Bellemare, Dabney and Rowland (2023)](https://distributional-rl.org/), the tutorial on offline RL by [Levine et al. (2020)](https://arxiv.org/abs/2005.01643), the review of uncertainty in deep RL by [Lockwood and Si (2022)](https://arxiv.org/abs/2208.09052), and the introduction to aleatoric and epistemic uncertainty by [Hüllermeier and Waegeman (2021)](https://arxiv.org/abs/1910.09457).

[^compute]: The line also depends on what the agent can compute. A coin toss follows deterministic mechanics, and a pseudorandom generator produces a sequence fixed by its seed. Yet to an agent that cannot simulate the toss, or does not know the seed, both are random, and its model is right to treat them as aleatoric. [Finzi et al. (2026)](https://arxiv.org/abs/2601.03220) build a theory of information on this observation. For an observer with a given computational budget, they split the information in data into two parts: its *epiplexity*, the structure that the observer can learn, and its time-bounded entropy, what remains random to it. In these terms, aleatoric uncertainty is what remains random to the agent, and epistemic uncertainty points at structure that it has not learned yet.
