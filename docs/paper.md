# Whose word counts? A failed-delivery agent that writes safely and asks the second witness

23 December 2026. Code, data and scripts are in this repository; [section 9](#9-reproduce-it) says how to rerun them. An AI coding assistant (Claude) wrote most of the code and drafted this text under the repository owner's direction. It has not been peer reviewed.

## Abstract

When a cash-on-delivery parcel fails in India, one person says why: the courier. The brand, the support desk and the customer all act on that word, and nobody checks it. An automated agent makes this worse if it repeats the courier's reason as fact, books a visit twice, or saves something the customer never agreed to.

We built a WhatsApp-style agent for English, Hindi, Hinglish and Tamil around two rules. **Nothing is written until the customer says yes to a summary**, and **the customer is asked for their side**. We then removed the protections one at a time to see what each is worth.

- **Retrying needs a key.** With 20% of replies lost, retrying without an idempotency key double-booked 19.4% of customers. With the key it was 0 of 6,000 across all loss rates (95% upper bound 0.06%).
- **The key must describe the change, not only its content.** When customers changed from slot A to B and back to A, a content-only key left all 200 on the wrong slot. Ours left none.
- **Read-back is only as good as the reader.** It cuts wrong bookings from ε to ε(1−α)/(1−εα), where ε is how often the agent misreads and α how often the customer notices. If nobody reads the summary, it does nothing.
- **Storage and keys protect different people.** After a crash, the derived key prevented doubles even with no saved state. Saved state finished the bookings of customers who had already left.
- **Typing errors exposed two real bugs.** A mistyped STOP was ignored in 97 of 300 cases. With the current rules it is 3 of 300, on different random typos.
- **The second witness costs no extra message**, because the question travels with the confirmation.

Everything here is simulated or replayed. No real customer, courier or parcel was involved.

## 1. The problem

The client brief says about 18% of cash-on-delivery orders fail on the first attempt, a desk of 40 reaches about 35% of those customers, and each return costs ₹150 to ₹200.

The usual framing is speed: reach the customer sooner. We think there is a deeper problem. **The failure reason is a claim by one interested party.** "Customer refused" and "customer not reachable" are typed by the person who would otherwise have to explain a missed visit. If the claim is false:

- the parcel loses one of its few attempts, or goes back, although the customer wanted it;
- the desk fixes the wrong thing, such as a new slot for someone who was at home;
- the courier's real problem stays invisible, because the only record is the courier's own.

**How common is it?** We found no reliable public number. ClickPost, which sells NDR software, tells brands to expect 15–25% of courier-reported reasons to need reclassifying [1]. Sellers' blogs describe fake attempts often, without a method. We found no peer-reviewed measurement for India. For scale, a study of home delivery reports first-attempt failure rates between 12% and 60% depending on the setting [2].

**A trap in the data.** In the client's 2,000 sample events, 902 attempts (45%) are logged between 9 pm and 8 am, and 401 on a Sunday. That looks like proof of fake visits. It is not: timestamps drawn evenly over the day would give 11/24 = 45.8%. The sample's clock is synthetic, and we use none of it as evidence.

## 2. Related work

**Agents that act.** τ-bench tests agents that talk to a user and change a database under a policy, and finds them unreliable over repeated trials [3]. Later work tests agents under failing tools [4, 5, 6], enforces policy outside the model [7, 8, 9], and asks agents to verify more and reason less [10]. "Idempotency Is Not Recovery" reports 0 of 200 repeated effects with durable recovery against 117 of 200 without it [11]. Section 5.3 tests the same separation in our setting.

**Exactly-once effects.** The ideas are old. The end-to-end argument says that only the endpoints can guarantee correctness [12]. Helland explains why receivers must be idempotent [13].

**Confirmation and repair.** When to act and when to ask is a classic trade-off [14, 15]. We always ask, because a wrong booking costs a visit and a question costs almost nothing. For understanding, the model only labels and code decides, as in CALM [16]. Code-mixed speech is a known weak point [17], as are corrections and disfluencies [18].

**Testing.** We borrow perturbation tests from CheckList [19] and fault injection from chaos engineering [20].

What we add is small and practical: a removal study of one complete write path, a formula for what read-back buys, and a way to collect the customer's account of a failed visit without delaying the rescue.

## 3. The system

A message goes through four steps.

1. **Read.** Local rules extract intent, day, slot, address and language. If they find nothing, a language model may choose a label from a fixed list. It sees masked text and writes no replies. All results here are with rules only.
2. **Read back.** A complete outcome is summarised, and the customer must say yes.
3. **Write.** The intent and its key are saved first. Then the transport system (TMS) is called, with retries.
4. **Tell.** The agent says "done" only after the TMS accepts.

**The key** is built from shipment, change number, action and payload. The change number lets a customer return to an earlier choice.

**The second witness** has three parts.

- *An open door.* The first message states the courier's reason and adds "If that is not what happened, please tell me." It does not state the reason as fact.
- *Volunteered accounts.* Rules in four languages detect statements such as "nobody came", "koi call nahi aaya" and "I never refused". They also detect admissions, such as "my phone was off". A disputed "refused" is treated as a parcel still wanted.
- *One question, last.* After the outcome is saved, the same message asks whether the courier called or came: 1 yes, 2 no, 3 not sure. It cannot delay a rescue. It is asked once, and skipped if the customer already said.

The desk sees both. For volunteered disputes, areas are ranked by the lower end of a 95% Wilson interval, so three angry replies cannot top the list. For the question, an estimator corrects for people who say "no" after a real visit and flags areas while limiting false flags. That method was pre-registered and is studied separately in [`research/attempt-audit.md`](research/attempt-audit.md). A flag says "check GPS and call logs". It is never a verdict on a courier.

## 4. Method

All runs use the real agent code against a mock TMS that copies the sandbox behaviour we observed. It can fail before a write, or apply the write and lose the reply. Random seeds are fixed, though timing still varies a little between runs. Intervals are 95% Wilson [21].

| | Experiment | What is removed or changed | Size |
|---|---|---|---|
| E1 | Lost replies | The key; the retries | 18 cells × 1,000 customers |
| E2 | A → B → A | The change number in the key | 2 × 200 customers |
| E3 | Process killed mid-write | Disk storage; the derived key; the re-read; the customer's return | 7 × 400 customers |
| E4 | Read-back | The summary; the customer's attention | 20 cells × 970 customers |
| E5 | Typing errors | One edit in a share p of words | 4 × 1,395 conversations |
| E6 | Request budget | TMS health | 6 × 300 customers |
| E7 | Hearing a dispute | n/a | 94 labelled messages, 499 pilot turns |

E4 and E5 use the client's 300 pilot conversations, which are private and not in this repository. They contain only 130 distinct turn sequences, so they are less varied than their number suggests.

## 5. Results: writing safely

### 5.1 Lost replies (E1)

![Extra bookings against lost replies](figures/writes.svg)

| Replies lost | As shipped: double-booked | Retry without a key: double-booked | One attempt: saved, but customer not told |
|---|---|---|---|
| 0% | 0 / 1,000 | 0 / 1,000 | 0 / 1,000 |
| 10% | 0 / 1,000 | 99 / 1,000 | 108 / 1,000 |
| 20% | 0 / 1,000 | 194 / 1,000 | 189 / 1,000 |
| 30% | 0 / 1,000 | 280 / 1,000 | 256 / 1,000 |
| 40% | 0 / 1,000 | 406 / 1,000 | 360 / 1,000 |
| 50% | 0 / 1,000 | 474 / 1,000 | 460 / 1,000 |

A further 10% of requests failed before any write. Without a key, extra bookings follow theory: about q/(1−q) per customer when a share q of replies is lost. Giving up after one attempt avoids doubles, but about 10% of bookings never land and many customers are left unsure. No variant told a customer "done" when nothing was saved.

### 5.2 Changing one's mind (E2)

A customer picks evening, then morning, then evening again. A key made only of the content repeats the first key, so the TMS replays its first answer and keeps "morning". **All 200 customers ended on the wrong slot, and the agent believed it had succeeded.** With the change number, 200 of 200 ended on the slot they chose.

### 5.3 Killing the process (E3)

The process was killed once the TMS had applied a random number of 20 bookings in progress, then restarted. Each row is 400 customers.

| Storage | Key | Re-reads TMS on restart | Customers | Double-booked | Booking missing |
|---|---|---|---|---|---|
| Disk | Derived | Yes | Come back | 0 | 0 |
| Memory | Derived | Yes | Come back | 0 | 0 |
| Memory | Random | Yes | Come back | 0 | 0 |
| Memory | Derived | No | Come back | 0 | 0 |
| Memory | Random | No | Come back | **222** | 0 |
| Disk | Derived | Yes | Are gone | 0 | 34 |
| Memory | Derived | Yes | Are gone | 0 | **120** |

The first row is the system as shipped. For zero of 400, the 95% upper bound is 1.0%.

This was not what we expected. We thought disk storage prevented double bookings. It does not need to: **a key derived from the choice, or a fresh look at the TMS, is enough on its own.** Doubles appeared only with neither, and then in every one of the 222 cases where the first booking had landed.

What storage buys is **the customer who has gone**. If they said yes and left, only a saved intent can finish the job. The 34 still missing with disk storage are customers whose "yes" was not yet processed at the kill. None had been answered, and none had a saved intent. The memory version lost 120, also none answered.

So durability and safe retries solve different problems, and a design needs both. That agrees with [11] on the need for both, though here repeated effects came from the key and not from storage.

## 6. Results: understanding safely

### 6.1 What read-back buys (E4)

![Wrong bookings against misread messages](figures/readback.svg)

Suppose the agent misreads with chance ε, and the customer notices a wrong summary with chance α and repeats the request. A booking is then wrong with chance

  W = ε(1 − α) / (1 − εα).

Without read-back, W = ε. The simulation agrees within about three points. It has one consistent gap: with ε = 30% and every customer attentive, the formula gives 0 but 0.9% of bookings were wrong. We traced it. Many customers start with "yes, I want it", so if the agent misreads two messages the same way, the second sounds like a yes to the first mistake. The formula assumes that errors are independent. Real misreadings tend to repeat, so it is optimistic. At ε = 10%, wrong bookings were 10.1% without read-back, 4.7% when half of customers notice, and 1.4% when nine in ten do. The cost is about one more customer message.

At α = 0 the summary buys nothing. **So the summary should be written to be read**: one line, with the weekday and date rather than "tomorrow". We did not measure α with people. That is the most useful thing a pilot could measure.

### 6.2 Typing errors (E5)

One letter was dropped, doubled, swapped or replaced in a share p of words with three or more letters. The scripted customer says yes to any summary (α = 0), which is the worst case.

| Words with a typo | Right | Asked again, nothing written | Wrong write | STOP missed |
|---|---|---|---|---|
| *First run* 10% | 89.4% | 8.7% | 1.9% | 5 / 75 |
| 20% | 78.0% | 20.5% | 1.5% | 20 / 75 |
| 30% | 67.5% | 30.3% | 2.2% | 25 / 75 |
| 50% | 47.5% | 50.8% | 1.6% | 47 / 75 |
| *Current rules, different typos* 10% | 91.1% | 8.3% | 0.6% | 0 / 75 |
| 20% | 82.4% | 17.0% | 0.6% | 0 / 75 |
| 30% | 72.6% | 26.9% | 0.5% | 1 / 75 |
| 50% | 51.5% | 47.8% | 0.6% | 2 / 75 |

The first run found two bugs that 408 clean conversations had not:

- **"STP" was not STOP.** The customer got a clarifying question instead of silence. Now a message that is one slip away from STOP counts as STOP.
- **"Day afer tomorrow" booked tomorrow.** The damaged word was skipped, and what remained was a clear but different request. This is the dangerous kind of error: confident and wrong.

Typos mostly cost an extra question, not a wrong booking. But rules are brittle: at 20% damaged words, about one conversation in six needed another try. A model reader may do better. We have not measured it.

### 6.3 Hearing a dispute (E7)

We labelled 94 messages before writing the detector. The first version found 46 of 48 disputes with no false alarms, and got 90 of 94 labels right. All four misses were Tamil word endings. After that fix it scores 94 of 94, which now measures coverage and not generalisation. On the 499 pilot turns it raised no dispute, and a check of its output found no false alarm. The pilot conversations therefore cannot show dispute rates: **we do not know how often customers dispute a courier**.

### 6.4 From answers to areas

This is the companion study, [`research/attempt-audit.md`](research/attempt-audit.md), written and pre-registered separately. In simulation, the raw share of "no" answers overstated the fake share by 47%. With correct assumptions, the corrected rule kept wrong flags at 7–10%, against 36–50% for a simple threshold on small areas. One of its eight predictions failed: when the assumed rate of false "no" answers was wrong, 200 checked attempts still left 21.5% of flags wrong. The console therefore shows a range and an answer rate, and asks a person to check records.

## 7. Capacity and cost

| TMS state | Requests per re-attempt | Requests for address, then re-attempt |
|---|---|---|
| Healthy | 1.0 | 3.0 |
| 10% errors, 20% lost replies | 1.3 | 3.7 |
| 30% errors, 30% lost replies | 1.8 | 5.1 |

At 29 requests a minute, even the worst row allows 338 conversations an hour, before counting background polling.

On the pilot conversations, messages cost ₹118.90 for 300 contacts, or ₹0.40 each, at an unconfirmed reseller rate of ₹0.145 per message. Against a ₹150 return, the messages pay for themselves if **one contact in about 375** is saved from being returned. This leaves out hosting and desk time. It is a break-even, not a forecast.

## 8. Limits

- **No field data.** We do not know the real rate of false reasons, disputes, misreadings or attention.
- **A customer can be wrong or untruthful too.** They may miss a call or prefer to blame the courier. The method gives a second account, not the truth.
- **Asking changes answers.** Inviting disagreement may produce some. A pilot should compare wordings.
- **Areas are coarse.** The TMS feed has no courier or hub ID, so we group by city and the first three pincode digits. One bad courier in a good area will be diluted.
- **The same author wrote the rules and the tests.** First-run scores (102 of 108 held-out conversations, 90 of 94 dispute labels) are the fairer guide.
- **The mock may differ from the real TMS.** It copies behaviour we probed, not its code.
- **No model baseline.** We had no API key, so we cannot say how a model-only agent compares.
- **Hindi and Tamil wording has not been checked by native speakers.**

## 9. Reproduce it

```sh
npm ci
npm test                 # failures, safety, HTTP, disputes, held-out conversations
npm run eval:public      # held-out conversations and dispute labels
npm run experiments      # E1, E3 and E6; also E4 and E5 if you hold the pilot conversations
node eval/experiments/figures.ts
```

A full second run on the same day reached the same conclusions. Counts moved a little, because the timing of retries varies: 18.7% double-booked without a key at 20% lost replies, against 19.4% above, and again 0 of 6,000 with it. A third run, after the reading rules were extended, gave 21.3% and 0 of 6,000. E4 and E5 depend on those rules, so their numbers above come from that later run. Raw numbers for the tables above are in [`results/`](results/). `noise-before-fix.json` holds the first typing-error run.

## 10. What a pilot should measure first

1. **α, attention:** in a small random share of chats, compare what was agreed with what the customer says at the door.
2. **The false-reason rate:** check customers' answers against call logs and GPS for a random sample, not only for disputes.
3. **Whether it matters:** compare returns in areas where flags were acted on with areas where they were not.

## References

1. ClickPost, guidance on NDR reason codes. Vendor source.
2. Song et al. *Transportation Research Record*, 2009.
3. Yao et al. τ-bench. arXiv:2406.12045, 2024.
4. Gupta. ReliabilityBench: Evaluating LLM agent reliability under production-like stress conditions. arXiv:2601.06112, 2026.
5. Iannillo et al. Tool-calling LLM agents under realistic MCP faults: scale does not purchase fault tolerance. arXiv:2610.32555, 2026.
6. Kaynar et al. When tools fail, agents fabricate. arXiv:2611.28341, 2026.
7. Palumbo et al. Formal policy enforcement for agentic systems. arXiv:2602.16708, 2026.
8. Zwerdling et al. Towards enforcing company policy adherence in agentic workflows. arXiv:2507.16459, 2025.
9. Uddin et al. LedgerAgent: Tracking observations and verifying actions for tool-calling language agents. arXiv:2606.20529, 2026.
10. Reddy et al. Reason less, verify more: deterministic gates recover a silent policy-violation failure mode. arXiv:2607.07405, 2026.
11. Xu. Idempotency is not recovery: a fault-injection study of language-model agent tool actions. arXiv:2611.23353, 2026.
12. Saltzer, Reed, Clark. End-to-end arguments in system design. *ACM TOCS* 2(4), 1984, 277–288.
13. Helland. Idempotence is not a medical condition. *ACM Queue* 10(4), 2012.
14. Horvitz. Principles of mixed-initiative user interfaces. *CHI '99*, 159–166.
15. Bohus. Error awareness and recovery in conversational spoken language interfaces. PhD thesis, CMU-CS-07-124, 2007.
16. Bocklisch et al. Task-oriented dialogue with in-context learning. arXiv:2402.12234, 2024.
17. Agarwal et al. CST5: Data augmentation for code-switched semantic parsing. arXiv:2211.07514, 2022.
18. Goel et al. PRESTO: A multilingual dataset for parsing realistic task-oriented dialogs. arXiv:2303.08954, 2023.
19. Ribeiro et al. Beyond accuracy: CheckList. *ACL 2020*, 4902–4912.
20. Basiri et al. Chaos engineering. *IEEE Software* 33(3), 2016, 35–41.
21. Brown, Cai, DasGupta. Interval estimation for a binomial proportion. *Statistical Science* 16(2), 2001, 101–133.
