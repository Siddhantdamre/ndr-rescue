# Who checks the courier? Measuring fake delivery attempts from the customer's word

Siddhant Damre, 23 December 2026. Pre-registration: [`PREREGISTRATION.md`](PREREGISTRATION.md), committed in `02578de` before any code below was written or run.

## Abstract

A failed cash-on-delivery attempt in India is recorded on one person's word: the courier's. If the courier never visited or called, the parcel still loses one of its two or three attempts, and the brand pays ₹150–200 for a return that nobody chose. The NDR rescue agent already messages the customer within minutes of that attempt, which makes the customer a second witness at no extra cost.

The hard part is not asking. It is turning noisy answers into a number someone can act on without wrongly accusing a courier team. Customers misremember or say "no" when an attempt was real. Groups are small, so a single angry reply can look like a pattern.

This study corrects for misreporting with a two-rate model, shrinks small groups towards each other by empirical Bayes, and flags groups only while the expected share of wrong flags stays at or below 10%. Eight predictions were committed before a simulation study of 200 courier groups.

**Seven of the eight predictions held.**
- **The raw rate overstates.** With the assumptions right, the raw share of customers saying "no" overstated the true fake share by 47% (13.0% against 8.8%). The corrected estimate was unbiased.
- **The flag rule keeps its promise.** Wrong flags stayed between 7% and 10% for every group size. A desk-style "more than 20% said no" rule had 50% wrong flags on small groups.
- **The weak point is l.** Everything rests on knowing how often customers say "no" after a real attempt. If that rate is double what we assume, half the flags are wrong.
- **The one failed prediction.** A calibration set of 200 attempts proven real did not fix that, and still left 21.5% wrong flags.
- **Silence matters.** If customers with a fake attempt answer more often than others, the pooled estimate runs 4 points high.
- **Follow-ups (exploratory).** A flat prior on l, once calibration data exist, removes most of P7's failure. A two-population prior cuts the excess that remains from 16% to 12% wrong flags, at a small cost in power.

The sandbox has no rider IDs or real customers, so this is a test of the instrument, not a measurement of Dellivery's couriers.

## 1. The problem

About 18% of COD orders fail on the first attempt (client brief). A failed attempt is recorded as a reason code and a remark: "Phone switched off, no answer at door", "Refused at door", "Customer asked to come later".

Nothing checks that remark. Vendors selling NDR tools describe couriers who mark "customer not available" without visiting, to meet attempt quotas. One widely repeated estimate puts fake attempts at about 15% of failed deliveries, but none of the sources say how it was measured ([iCarry](https://www.icarry.in/pages/blog/fake-delivery-attempts.html); [Cybiqon](https://cybiqon.in/blog/fake-delivery-attempt-ndr-india)). All such sources sell verification tools, so the figure is indicative at best.

Today the desk cannot tell a fake attempt from a real one: the TMS holds only the courier's word. Courier-side evidence (GPS at the door, masked-call logs) helps where it exists. But it is missing, coarse or owned by a third-party courier in most of the network.

**What makes this simple.** The rescue agent is already talking to the one other person who knows whether the doorbell rang. One question, asked after the rescue is saved, costs one message (about ₹0.15) and can never delay a delivery.

**What makes it hard.** The answer is evidence, not proof:
1. Some customers with a real attempt still say "no". They missed the call, a family member answered, or they want to blame someone. Call that rate l.
2. Some customers with a fake attempt say "yes" or "not sure". Call the rate of saying "no" after a fake attempt s.
3. Courier groups are small. A hub with five answers this week and two "no"s has a raw rate of 40%, which is mostly noise.
4. Accusing a courier team wrongly is expensive: it costs trust, a grievance, and possibly a job. The output must control the share of wrong flags, not only the error per group.

## 2. Method

For courier group g with fake share f_g, a customer says "no" with probability

  p_g = l + f_g (s − l).

The raw "no" rate p_g overstates f_g whenever l > 0 and f_g is small. That is the usual case: with f = 10%, s = 0.85 and l = 0.06, about 14% of customers say "no".

**Uncertain rates.** s ~ Beta(17, 3) and l ~ Beta(3, 47). The l prior is updated by any calibration set of attempts proven real, for example ones with a masked-call log or a GPS fix at the door. The likelihood on a 201-point grid of f is averaged over 64 joint draws.

**Sharing strength.** f_g ~ Beta(a, b), with (a, b) chosen by marginal maximum likelihood over a grid of means and concentrations. A group with few answers is pulled towards the network; a group with many keeps its own rate.

**Flagging.** Each group gets P(f_g > τ) with τ = 10%. Groups are sorted by that probability, and the largest set is flagged whose average (1 − P) is at most q = 10%. That average is the posterior expected share of flagged groups that are actually clean: Bayesian false-discovery control (Newton et al. 2004; Efron 2010).

**Pooled rate.** Rogan–Gladen: f = (p − l) / (s − l) (Rogan and Gladen 1978). The interval draws s, l and p together, so it carries every source of doubt.

**Baselines.**
- The raw "no" share.
- A rule a desk might use: "flag if more than 20% of at least three customers say no".

Code: [`src/audit.ts`](../../src/audit.ts), tests in [`tests/audit.test.ts`](../../tests/audit.test.ts), simulation in [`research/audit-sim.ts`](../../research/audit-sim.ts).

## 3. Simulation study

The design is as pre-registered:
- 200 groups.
- Answers per group Poisson with mean m ∈ {5, 10, 20, 40}.
- 85% clean groups with f ~ Beta(1, 30); 15% bad groups with f ~ Beta(6, 9).
- s = 0.85, l = 0.06.
- 200 seeded replications per cell.

Scenarios:
- **A:** the estimator's assumptions are right.
- **B:** the true false-dispute rate is 0.12, double the assumed rate.
- **B+cal:** as B, plus 200 proven-real attempts for calibration.
- **C:** customers with a fake attempt answer 80% of the time, others 50%.

| Scenario | m | True fake share | Raw no share | Corrected | RMSE corrected / raw | 90% coverage | Flags wrong (FDR) | Bad groups found | Raw rule: FDR / found |
|---|---|---|---|---|---|---|---|---|---|
| A | 5 | 8.7% | 12.9% | 8.7% | 0.113 / 0.168 | 87.4% | 7.4% | 18.0% | 50.4% / 58.0% |
| A | 10 | 8.9% | 13.0% | 8.9% | 0.092 / 0.118 | 89.2% | 7.0% | 41.7% | 36.1% / 71.5% |
| A | 20 | 8.8% | 13.0% | 8.9% | 0.071 / 0.089 | 90.0% | 8.7% | 66.3% | 21.1% / 76.8% |
| A | 40 | 8.7% | 12.9% | 8.7% | 0.051 / 0.072 | 90.6% | 9.9% | 79.9% | 8.3% / 79.3% |
| B | 5 | 8.7% | 18.3% | 15.6% | 0.141 / 0.215 | 56.4% | 40.5% | 42.4% | 63.5% / 64.8% |
| B | 10 | 8.8% | 18.5% | 15.9% | 0.129 / 0.164 | 57.1% | 44.8% | 65.6% | 58.3% / 79.3% |
| B | 20 | 8.8% | 18.4% | 15.7% | 0.111 / 0.134 | 58.3% | 47.2% | 83.2% | 50.9% / 85.7% |
| B | 40 | 8.8% | 18.5% | 15.8% | 0.098 / 0.120 | 53.2% | 50.1% | 91.3% | 41.3% / 88.7% |
| B+cal | 5 | 8.7% | 18.4% | 10.2% | 0.125 / 0.217 | 82.4% | 12.5% | 15.3% | 63.3% / 63.2% |
| B+cal | 10 | 8.8% | 18.5% | 10.4% | 0.107 / 0.163 | 84.9% | 17.0% | 37.5% | 58.3% / 78.2% |
| B+cal | 20 | 8.8% | 18.5% | 10.0% | 0.084 / 0.135 | 87.9% | 17.3% | 62.4% | 50.7% / 85.2% |
| B+cal | 40 | 8.6% | 18.3% | 10.2% | 0.064 / 0.120 | 87.7% | 21.5% | 79.8% | 42.1% / 88.8% |
| C | 5 | 7.7% | 15.3% | 11.8% | 0.110 / 0.181 | 90.5% | 14.0% | 37.0% | 51.1% / 67.4% |
| C | 10 | 7.8% | 15.5% | 12.1% | 0.091 / 0.132 | 91.7% | 18.4% | 65.4% | 42.2% / 81.6% |
| C | 20 | 7.8% | 15.4% | 11.8% | 0.071 / 0.101 | 91.8% | 19.8% | 82.4% | 28.0% / 86.7% |
| C | 40 | 7.7% | 15.3% | 11.8% | 0.058 / 0.086 | 91.0% | 21.1% | 90.5% | 16.5% / 89.1% |

"Flags wrong" is the share of flagged groups that were actually clean (f ≤ 10%), averaged over replications. Raw data: [`sim-results.json`](sim-results.json); log: [`sim-log.txt`](sim-log.txt).

## 4. Pre-registered predictions

| # | Result | Verdict |
|---|---|---|
| P1 | naive overstates by 47.2%; corrected bias +0.0 pts (m = 20) | held |
| P2 | RMSE ratio 0.78 (m = 10) | held |
| P3 | FDR by m: 7.4%, 7.0%, 8.7%, 9.9%; naive FDR 50.4% at m = 5 | held |
| P4 | coverage 90.0% (m = 20) | held |
| P5 | power 66.3% (m = 20) | held |
| P6 | FDR 50.1% (B, m = 40) | held |
| P7 | FDR 21.5% (B+cal, m = 40) | **failed** |
| P8 | pooled bias +4.0 pts (C, m = 20) | held |

7 of 8 predictions held.

Scored mechanically by [`research/score.ts`](../../research/score.ts).

**P7 failed, and it is the most useful result.** I predicted that 200 proven-real attempts would bring the wrong-flag rate back to 12% when the assumed false-dispute rate is wrong. It reached 21.5%: better than 50% without calibration, but not near the target. The prediction stays as written; the follow-up below explains it.

### Exploratory follow-up (not pre-registered)

Written after P7 failed: [`research/calibration.ts`](../../research/calibration.ts), 100 replications per cell, scenario B (true l = 0.12).

| Answers per group | Prior on l | 200 | 500 | 1,000 | 2,000 proven-real attempts |
|---|---|---|---|---|---|
| 20 | Beta(3,47) | 20.0% (64%) | 15.4% (62%) | 15.2% (60%) | 13.8% (60%) |
| 20 | Beta(1,1) | 12.2% (53%) | 12.2% (59%) | 12.4% (56%) | 14.4% (60%) |
| 40 | Beta(3,47) | 22.6% (80%) | 19.6% (78%) | 17.5% (77%) | 16.5% (79%) |
| 40 | Beta(1,1) | 13.9% (74%) | 14.9% (76%) | 16.4% (77%) | 14.8% (78%) |

Cells: share of wrong flags (share of bad groups found). Without calibration, wrong flags were 47% at m = 20 and 50% at m = 40.

What the follow-up shows:
1. **Calibration removes most of the damage.** Wrong flags fall from about 50% with no calibration to 12–23% with it.
2. **The informative prior on l slows calibration down.** Beta(3, 47) counts as 50 imaginary attempts at 6%. Next to 200 real ones at 12%, it holds the estimate near 10.7%, and wrong flags stay at 20–23%. With a flat prior, the same 200 attempts give 12–14%. **Fix for the product:** once proven-real attempts exist, switch to a flat prior on l.
3. **More calibration does not finish the job.** With a flat prior, wrong flags stay at 12–16% from 200 to 2,000 calibration attempts, though l is then known almost exactly. So the remaining excess over the 10% target does not come from l. My hypothesis, not yet tested: the shared Beta prior on f assumes one population of groups, while the simulation, like reality, mixes clean groups and bad ones. When l is higher, the gap between "no" after a fake and "no" after a real attempt shrinks (s − l = 0.73 rather than 0.79), and the misfit starts to show. The next subsection tests this.

### Testing the hypothesis: a two-population prior (exploratory)

I added an exploratory option to the estimator, `shape: 'mixture'`. The shared prior becomes a clean population and a bad population, each a Beta, mixed in a proportion fitted from the data. The pre-registered default, `'beta'`, is unchanged.

Each replication scores the same simulated data both ways, 60 replications per row ([`research/mixture.ts`](../../research/mixture.ts); raw data in [`mixture-results.json`](mixture-results.json)).

| Setting | Answers per group | One-population prior: wrong flags / found | Two-population prior: wrong flags / found | RMSE one / two |
|---|---|---|---|---|
| A (assumptions right) | 10 | 9.7% / 42.8% | 4.6% / 38.0% | 0.093 / 0.092 |
| A (assumptions right) | 20 | 7.7% / 64.9% | 3.3% / 57.8% | 0.070 / 0.068 |
| A (assumptions right) | 40 | 10.0% / 80.6% | 3.7% / 73.8% | 0.051 / 0.050 |
| B + 2,000 calibration, flat prior on l | 20 | 12.7% / 61.0% | 9.6% / 57.5% | 0.079 / 0.079 |
| B + 2,000 calibration, flat prior on l | 40 | 16.2% / 77.4% | 11.6% / 74.4% | 0.060 / 0.058 |

**The hypothesis is partly supported.**
- **It cuts the excess.** With l well calibrated, wrong flags fall from 12.7% to 9.6% at 20 answers per group and from 16.2% to 11.6% at 40. At 40 that is still above the 10% target, so the prior shape explains part of the excess, not all of it.
- **It costs power.** It finds 3–7 points fewer bad groups in every row.
- **It overcorrects when nothing is wrong.** With the assumptions right, wrong flags drop to about 4%, well under the 10% budget, which wastes power.

**Verdict:** the pre-registered default stays. The two-population prior is worth switching on only where l is uncertain and wrong accusations are costlier than missed ones.

With 60 replications, each wrong-flag figure carries roughly ±1.5 points of simulation error, so differences under about 3 points should not be over-read.

## 5. What this means for the product

- **Ask, then correct.** The raw share of "no" answers is the number a dashboard would show, and it overstates the problem by about half. The corrected rate is what the ops head should see.
- **Small groups are where the method earns its keep.** At 5–10 answers per group, the raw rule produced 36–50% wrong flags. The corrected rule held at about 7%, but found fewer bad groups (18–42%). It refuses to accuse on thin evidence, and it found more of them as answers built up (80% at 40 answers). At 40 answers, the raw rule is about as good: the statistics matter most in the first weeks of a pilot, when groups are small.
- **Choose the prior by the cost of a wrong accusation.** Where l is still uncertain, the two-population prior trades a few points of power for fewer wrong flags (16% → 12% at 40 answers in the test above).
- **Measure l before trusting flags.** The whole method stands on the false-dispute rate. The pilot should collect proven-real attempts from day one, with a flat prior on l once they exist. Proven-real means doorstep GPS within 50 m, or a masked call that connected. Until that set holds a few hundred attempts, flags should go to a person as "check GPS and call logs", never to a courier.
- **Report response rates by group.** If one hub's customers answer far more often than others', the scenario C bias applies there. The panel should show the answer rate next to every flag.
- **Attempt times are not evidence here.** In the sandbox pack, attempt times are spread evenly over 24 hours (902 of 2,000 fall outside 8 am to 9 pm), so "attempted at 2 am" cannot be used to spot fakes in this data.
- **The scale of the problem is consistent with industry reports.** ClickPost reports that 15–25% of carrier-reported failure reasons need reclassifying (cited from the NDR rescue agent's notes; not independently checked).

## 6. Limits

- **Simulated, not measured.** The sandbox gives no rider IDs, no call logs and no real customers. Nothing here estimates Dellivery's real fake-attempt rate.
- **The question itself can change answers.** Asking "did they come?" right after a rescue may lead some customers to say "no" more readily. The pilot should A/B the wording and measure l on calibration attempts.
- **Groups need an identity.** The TMS exposes no rider or hub ID. The working proxy is city plus the first three pincode digits (the sorting district). The audit is only as sharp as the grouping.
- **A flag is a reason to look, never a verdict.** The output goes to the operations head as "check these hubs' GPS and call logs", not to a courier as an accusation.

## References

- Rogan, W. J. and Gladen, B. (1978). Estimating prevalence from the results of a screening test. *American Journal of Epidemiology* 107(1), 71–76.
- Newton, M. A., Noueiry, A., Sarkar, D. and Ahlquist, P. (2004). Detecting differential gene expression with a semiparametric hierarchical mixture method. *Biostatistics* 5(2), 155–176.
- Efron, B. (2010). *Large-Scale Inference: Empirical Bayes Methods for Estimation, Testing, and Prediction.* Cambridge University Press.
- Warner, S. L. (1965). Randomized response: a survey technique for eliminating evasive answer bias. *JASA* 60(309), 63–69.
- Flor, M., Weiß, M., Selhorst, T., Müller-Graf, C. and Greiner, M. (2020). Comparison of Bayesian and frequentist methods for prevalence estimation under misclassification. *BMC Public Health* 20, 1135.
