# Discovery note: NDR rescue pilot

Sources: client brief, kick-off transcript, 2,000 NDR events, 300 sample conversations, and probing the TMS sandbox on 23 December 2026.

## The problem

About 18% of cash-on-delivery orders fail on the first attempt. A 40-person desk in Gurugram calls customers from a spreadsheet and reaches about 35% of them, usually after the courier has already marked the parcel for return. Each return costs the brand ₹150 to ₹200, and brands are leaving over it.

The desk is mostly late, so the pilot has to reach customers sooner. But there is a second problem underneath: **everyone acts on the courier's reason, and nobody checks it.** If "refused" or "not reachable" is false, a wanted parcel goes back and the real fault stays hidden. The customer is the only other witness, and the agent is already talking to them.

## Users

| User | What they need |
|---|---|
| Customer | A short chat in their own language that fixes the delivery and then stops |
| NDR desk (Fatima's team) | Only the cases that need a person, with the full story, and a way to step in |
| Ops head (Ritu) | How many parcels were rescued and what each rescue costs |
| TMS team (Karan) | No double bookings, and traffic within 30 requests a minute |
| Brand | No promises of money, and its own tone |

## Today, and with the pilot

- **Today:** failed attempt → row in a spreadsheet → a call hours later → a manual TMS entry, or a return.
- **Pilot:** failed attempt → NDR read from the TMS → chat opens → customer decides → agent reads it back → customer says yes → TMS updated. One reminder if there is no reply, then the desk.

## What the data says

| Failure reason | Events | Share | What usually fixes it |
|---|---|---|---|
| Not reachable | 757 | 38% | A new slot |
| Address issue | 462 | 23% | House number, landmark, pincode |
| Later date requested | 270 | 14% | A new slot |
| Refused | 266 | 13% | A return, or a new slot if it was a misunderstanding |
| Cash not ready | 245 | 12% | Online payment, or a new slot |

- 613 events (31%) have no preferred language, so the first message cannot rely on it. The agent opens in English, says other languages are fine, and follows the customer's language from the first reply.
- 21 of the 300 sample customers never reply. Silence is a normal outcome, not an error.

## Success metrics

| Metric | Today | Four-week target | Measured from |
|---|---|---|---|
| RTO rate on pilot brands | 31% | Below 24% | TMS final status, by brand, against non-pilot brands |
| Re-attempt success | Not given; needs a baseline in week 1 | Above 70% | Delivered ÷ re-attempts the agent booked |
| Time to resolve (median) | Not given | Under 2 hours | First message to outcome saved in the TMS |
| First message after failure | Hours | Under 30 minutes | TMS attempt time to first message |
| Cost per rescued shipment | Not given | Under ₹10 | Messages and model calls ÷ rescued |

The console's **rescued %** is an early signal: the customer confirmed and the TMS accepted it. It is not proof of delivery. The RTO rate is the number that counts.

**Guardrails, all zero:** double-booked re-attempts, messages after STOP, promises of money.

## Scope

**In:** all five failure reasons; English, Hindi, Hinglish and Tamil; new slot, corrected address, online payment, return and opt-out; one reminder; one question about the visit after the rescue; one check before the new visit; desk takeover; timeline; metrics; settings per brand.

**Out, and why:**

- **Real WhatsApp numbers.** Business verification and template approval take longer than the pilot build. The web chat uses the same agent interface.
- **Refunds, discounts and complaints.** The agent declines or hands over. Nobody may promise these.
- **Undoing a confirmed return.** The TMS allows it, but the parcel may already be moving, so a person decides.
- **Courier route planning, and any action against a courier.** The console shows where customers contradict the reason. A person checks GPS and call logs first.

## Risks

| Risk | What we do |
|---|---|
| TMS saves a booking but the response is lost | Same idempotency key on every retry, stored before the first send |
| TMS reports an outage | Tell the customer it is still being saved, retry in the background, never say "done" early |
| Webhook drops events | Polling is the source of truth; the webhook only speeds it up |
| Agent misreads a message | Nothing is written until the customer says yes to a summary |
| Customer data reaches an AI vendor | Addresses are parsed locally; names and numbers are masked before any model call |
| A customer wrongly blames a courier | Shown as a claim, never proof; areas are flagged only with enough answers |
| Late-night messages annoy customers | Open. The 30-minute target conflicts with quiet hours; Ritu and Legal need to choose |

## Questions still open for Dellivery

1. Should a STOP cover every brand for that phone number? We assumed yes.
2. Which hours do morning, afternoon and evening mean to couriers? The agent names the slot and promises no clock time.
3. Can the TMS feed carry a hub or rider ID? Without one, disputes can only be grouped by area.
4. After an address fix with no slot chosen, may we book the next working day? We ask, and pass it to the desk if there is no answer.
