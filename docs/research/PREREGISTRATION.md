# Pre-registration: measuring fake delivery attempts from one customer question

Written and committed on 23 December 2026, before the estimator or the simulation was written or run.
Results, and any change to this plan, go in `docs/research/attempt-audit.md`, with each deviation listed.

## The problem

A failed cash-on-delivery attempt ends in a return unless someone fixes it. A courier can record a failed attempt ("customer not reachable", "refused at door") without visiting or calling. Then the parcel loses one of its two or three attempts, and the brand pays for a return the customer never chose. Vendors put fake attempts at about 15% of failed deliveries, but nobody publishes how that number was measured. The NDR desk cannot tell a fake attempt from a real one: the TMS only holds the courier's word.

The rescue agent already talks to the customer within minutes of the attempt. So it can ask the only other witness. The hard part is turning the answers into a number a manager can act on. Customers misremember and sometimes lie, groups are small, and a wrong accusation against a courier team is costly.

## The question the agent asks

The question comes only after the customer's outcome is saved in the TMS, so it can never delay or change a rescue:

> One quick question, to help us improve: did our delivery partner call you or come to your door? Reply 1 for yes, 2 for no, 3 if you are not sure.

The agent also records disputes the customer volunteers ("nobody came", "koi aaya hi nahi").

## The model

For a courier group g (a hub, a rider, or a brand-and-pincode cell, whichever the TMS identifies), let f_g be the share of its failed attempts that were fake. A customer whose attempt was fake says "no" with probability s (sensitivity). A customer whose attempt was real says "no" anyway with probability l (false-dispute rate). Then the chance of a "no" is

  p_g = l + f_g (s − l).

"Not sure" and silence are dropped. This assumes they are unrelated to whether the attempt was fake (missing at random); scenario C breaks that on purpose.

**Estimator (fixed now):**
- s and l get Beta priors, l ~ Beta(3, 47) (mean 0.06) and s ~ Beta(17, 3) (mean 0.85), unless a calibration set exists. A calibration set is attempts proven real, for example by a call log or GPS at the door. Then l's prior is updated with the "no" count among them.
- f_g gets a Beta(a, b) prior shared by all groups. a and b come from the data by marginal maximum likelihood over a grid (empirical Bayes).
- Posterior for each f_g on a 201-point grid, averaged over 64 draws of (s, l).
- **Flag rule:** flag group g when P(f_g > τ) is high. Take groups in order of that probability and flag the largest set whose mean of (1 − P) is at most q. Fixed values: τ = 0.10, q = 0.10. This is Bayesian false-discovery control: on average at most 10% of flagged groups are clean.

**Baselines:**
- Naive rate: the "no" share k/n.
- Naive flag: k/n > 0.20 with n ≥ 3.

## Simulation design (fixed now)

- 200 groups. The number of answers per group is Poisson with mean m ∈ {5, 10, 20, 40}.
- True f_g: 85% of groups are clean, f ~ Beta(1, 30) (mean 3%); 15% are bad, f ~ Beta(6, 9) (mean 40%).
- True s = 0.85, true l = 0.06. 200 replications per cell, seeded.
- A group is truly bad if f_g > τ.

| Scenario | What changes |
|---|---|
| A, correct | Truth as above; the estimator's priors match it |
| B, wrong false-dispute rate | True l = 0.12; the estimator still assumes Beta(3, 47) |
| B+cal | As B, plus a calibration set of 200 proven-real attempts |
| C, informative silence | Customers with a fake attempt answer 80% of the time, others 50% |

**Metrics:**
- Bias of the pooled fake-rate estimate.
- Per-group RMSE.
- 90% interval coverage.
- Realised false-discovery proportion among flagged groups, averaged over replications.
- Power: the share of truly bad groups flagged.

## Predictions (committed before running)

| # | Prediction | Fails if |
|---|---|---|
| P1 | In A, the naive pooled rate overstates the true fake rate by more than 30% (relative); the corrected pooled estimate is within ±1.5 points | either half fails at m = 20 |
| P2 | In A at m = 10, per-group RMSE of the corrected estimate is at least 20% lower than naive | ratio > 0.8 |
| P3 | In A, realised FDR of the flag rule is ≤ 0.12 at every m; the naive flag rule exceeds 0.20 at m = 5 | any cell breaks |
| P4 | In A, 90% intervals cover 85–95% at m = 20 | outside the band |
| P5 | In A at m = 20, the flag rule finds at least 60% of truly bad groups | power < 0.6 |
| P6 | In B, FDR rises above 0.20 at m = 40 (the method is only as good as its false-dispute rate) | FDR ≤ 0.20 |
| P7 | In B+cal, FDR returns to ≤ 0.12 at m = 40 | FDR > 0.12 |
| P8 | In C, the pooled corrected estimate is biased upward by more than 2 points (silence matters, and the write-up must say so) | bias ≤ 2 points |

A failed prediction gets reported as failed. Wrong predictions are not rewritten after the fact.

## What this study cannot show

The TMS sandbox has no rider IDs, no call logs and no real customers, so nothing here measures the real fake-attempt rate at Dellivery. The study shows whether the measuring instrument works, and where it breaks, before it is pointed at real data. The pilot gives the real number.
