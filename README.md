# NDR Rescue

When a cash-on-delivery parcel fails, this agent messages the customer on a WhatsApp-style chat in English, Hindi, Hinglish or Tamil, fixes the problem, and writes the result back to Dellivery's transport system (TMS). The NDR desk sees every conversation and can take over any of them.

Built for India AI Open, Round 2, Forward Deployed Engineer.

- [docs/discovery.md](docs/discovery.md): users, process, metrics, scope, risks
- [ARCHITECTURE.md](ARCHITECTURE.md): diagram, data model, trade-offs
- [docs/runbook.md](docs/runbook.md): health, deploys, incidents, and what is left before real customers
- [docs/paper.md](docs/paper.md): what each protection is worth, measured by removing it
- [docs/research/attempt-audit.md](docs/research/attempt-audit.md): turning customers' answers into a fake-attempt rate

**The idea behind it.** Everyone acts on the courier's reason for a failed delivery, and nobody checks it. This agent rescues the parcel first, then asks the only other witness: "did our delivery partner call you or come to your door?" The desk sees where customers keep contradicting the courier.

## Where to check each requirement

| | Requirement | Where to see it | Code and tests |
|---|---|---|---|
| M1 | Discovery note | [docs/discovery.md](docs/discovery.md), two pages | |
| M2 | TMS client: retries, backoff, rate limit, pagination, idempotent writes | Desk: open a chat, **Compare with TMS** | `src/tms.ts`, `src/outbox.ts`; `tests/tms.test.ts` |
| M3 | Conversation agent: four languages, read-back, pincode check, one reminder, polite close | `/`: choose a reason and a language, press **Rescue a failed delivery** | `src/agent.ts`, `src/nlu.ts`; `npm run eval` |
| M4 | Write-back and timeline | Desk: open a chat, right-hand panel | `src/outbox.ts` |
| M5 | Ops console: live list, filters, takeover, metrics | `/ops`, test login below | `public/ops.js`; `tests/desk.test.ts` |
| M6 | Masking, no promises, STOP | Ask for a discount, then send STOP | `src/privacy.ts`; `tests/worstcase.test.ts` |
| G1 | Eval harness, cost per rescue | [Results](#results); desk, top row | `eval/` |
| G2 | Settings per brand | | `config/brands.json` |
| Bonus | Pincode serviceability check | Reason **Address issue**, then send an address with pincode 560001 | `src/agent.ts` |
| Bonus | Replies in Hindi and Tamil script | Choose Hindi or Tamil | `src/replies.ts` |
| Bonus | Voice call to customers who do not reply | In the web page (Chrome and a microphone), not over the phone network | `public/chat.js` |
| Hooks | `/api/eval/...` | [Test hooks](#test-hooks); on for the live link | `src/server.ts` |

Beyond the brief, live on the same link:

| | Where to see it | Code |
|---|---|---|
| Pages update the moment something changes | Open a customer chat next to the desk, and write in either | `src/live.ts`, `public/live.js`; `tests/live.test.ts` |
| **The desk when the client's system is down.** It says so, opens on practice deliveries that can be finished, and keeps what is booked on real ones until it can be sent. The app checks by itself every 5 minutes and switches back | Desk, `/ops`, while their sandbox refuses saves | `probe` and `stock` in `src/service.ts`; `tests/desk-outage.test.ts` |
| **What a reply is worth.** The chat says once, plainly, that a reply keeps the parcel and silence may send it back, then celebrates when it is saved. No money, points or countdown, because the client forbids promises; no jokes for anyone with a complaint | Chat page, before the first reply and after booking | `winKind` in `public/chat.js`; `tests/browser/people.ts` |
| **No WhatsApp, no smartphone, no internet.** A customer can send an SMS, or call and press keys, in the same four languages. A caller's number can be faked, so returns and new addresses go to a person and nothing private is read out | Off until `PHONE_AUTH_TOKEN` is set. Tested with signed requests in Twilio's format, **not yet with a real phone number** | `src/phone.ts`; `tests/phone.test.ts` |
| **Ready on the day.** Before each booked visit the agent asks once: is someone at home, is the cash ready? One tap says yes, changes the time or pays online, while there is still time to act. The desk sees the answer | Book a slot in the chat, then **Demo: ask me now**. Real deliveries are asked by the clock: 6 pm the evening before a morning visit, three hours before the others | `src/check.ts`; `tests/check.test.ts` |
| A card for whoever is at home: time, cash and door word in their own language, with "Did they say it?". It follows every change of plan and shows no chat, name or address | Book a slot in the chat, then **Someone else at home?** | `public/home.js`, `/api/home` in `src/server.ts` |
| Is this delivery message a trick? Paste it and see the warning signs. The text never leaves the phone | [`/check`](https://ndr-rescue-oapc.onrender.com/check), or **+** in the chat | `public/suspect.js`; `tests/suspect.test.ts` |
| Live weather for each booked slot, and official disaster alerts | Desk, start page: **Live sources**. A warning appears on the chat's booking card when bad weather is likely | `src/outside.ts` |
| Installs like an app on a phone or laptop: icon, full screen, shortcuts to the desk and the map. It is this website, not a store app, and needs a connection | Browser menu, **Install** or **Add to Home Screen** | `public/app.webmanifest` |
| The chat inside any website, with one line | [`/shop`](https://ndr-rescue-oapc.onrender.com/shop) | `public/widget.js` |

## Try it

**Live:** https://ndr-rescue-oapc.onrender.com (free hosting, kept awake; if the host happens to be restarting it, reload after a minute)

**In a hurry?** Press **Tour** on the first page. It follows one parcel from failed delivery to booked slot, then to the desk and the world map, in about two minutes.

1. Open `/` for the 3D street. It is a real one: Sector 17C Road, Gurugram, with 2,037 building outlines, the roads, parks and water from OpenStreetMap. Building heights are estimated, the fronts, trees and parked vehicles are typical rather than photographed, and the hub, the desk and the delivery are staged. Drag to look around, scroll to move closer, and use the route bar or arrow keys to visit the hub, the van, the doorstep, the customer and the desk. **Two stories** shows one failed visit as the courier recorded it and as the customer tells it. **Pattern** shows a stretch where neighbours agree that nobody came; its answers are made up.
   Then pick a failure reason and a language, press **Rescue a failed delivery**, and chat as the customer. This creates a real NDR in the TMS sandbox. If the sandbox cannot save (it could not for hours on 26 December 2026), the demo runs on a built-in practice system instead and says so on the chat and the desk; see [Worst cases](ARCHITECTURE.md#worst-cases). If you say that nobody came, the street shows both accounts. When the TMS accepts a slot, the street plays that visit at the booked time of day. A browser without WebGL gets the same form and opens the plain chat.
   Once the slot is booked, the chat shows a **door word**. Reply "he does not know the word" to see what happens when a stranger is at the door.
2. Open `/ops` to work the desk. **Test login** (or press **Fill in the test login** there):
   - Email: `ops@dellivery.test` ("dellivery" has two l's)
   - Password: `rescue-demo-2026`
3. Press **Simulate customers** to play eight scripted customers against sandbox shipments. They are labelled "Simulated".
4. Open a conversation, press **Take over**, reply, book a slot or correct the address, then press **Compare with TMS**.
5. Press **Tools** (or Ctrl + K) on the desk, the street or the world map, and **+** in the chat, to see what else each page can do. [The full list](docs/features.md) counts 328 different things: 181 the customer can say or ask, and 147 tools. Each menu opens with the few that matter most; the rest is behind **Show all** or the search. **What it has learned**, under the desk's numbers, shows what the app picked up from customers' choices.
6. Open **Map** to see every failed delivery by pincode over real streets and 3D buildings. Filter by who is waiting, disputed or rescued, and open a pincode's conversations from it.
7. Press **Dispute the courier** in the top row to see where customers contradict the failure reason.

## Run it

Needs Node 22.18 or newer. There is no build step.

```sh
npm ci
cp .env.example .env     # set APP_SECRET to any long random string
npm run dev              # http://localhost:8080
```

With no `TMS_API_KEY`, the app creates a sandbox key on first start and remembers it. The first full sync of 2,000 NDRs takes a few minutes, because background polling stays well under the TMS limit of 30 requests a minute.

```sh
npm test                                   # failures, safety, HTTP, held-out conversations
npm run eval:public                        # held-out conversations and dispute labels
npm run eval:messy                         # messy real-world messages (add messy2 to messy16 for the other sets)
npm run eval                               # the 300 pilot conversations, against a bad mock TMS (see below)
npm run experiments                        # the paper's experiments; takes several minutes
npm run load                               # 500 customers, 50 new ones a second
npm run eval:sandbox -- https://your-url   # a running deployment, checked against the real sandbox
```

The 300 pilot conversations came with the client brief and are not ours to publish. To run `npm run eval`, copy them from the pilot pack to `eval/data/sample_conversations.jsonl`.

## Deploy

`Dockerfile` runs anywhere. `render.yaml` is a Render blueprint. Set `DATABASE_URL` to a Postgres database so data survives deploys, `APP_SECRET`, and `EVAL_HOOKS=1`. Run one instance only. `render.yaml` uses the free plan. Render stops a free server after 15 idle minutes, and a stopped one sometimes answers 502 before it starts, so the app visits its own address every 5 minutes (`KEEP_AWAKE_MINUTES`, 0 turns it off). That uses about 744 of the 750 free hours a month, so keep no other free web service in the same Render workspace. For a real pilot, use a paid plan.

## Everywhere else

**On a website or in an app.** One line on the order page, with that order's chat link:

```html
<script src="https://ndr-rescue-oapc.onrender.com/widget.js" data-chat="https://ndr-rescue-oapc.onrender.com/c/…" async></script>
```

The chat stays in a frame on our server, so the shop can neither read nor change it. The same link works in an SMS, an email or a QR code. `EMBED_SITES` limits which sites may show it.

## Test hooks

Enabled by `EVAL_HOOKS=1`.

```
POST /api/eval/conversations                {"awb","tms_api_key"} → {"conversation_id","messages":[{"text"}]}
POST /api/eval/conversations/{id}/messages  {"text"}              → {"messages":[{"text"}]}
```

A reply is returned after any TMS write has finished. After STOP, `messages` is empty.

## Results

| Check | Result |
|---|---|
| 300 pilot conversations, final TMS state | 300 / 300 |
| Held-out conversations, written separately | 108 / 108 after fixes; 102 / 108 on first run |
| 790 messy real-world chats: suspicion, anger, "leave it with the guard", "I didn't say yes", other languages | 790 / 790 after fixes, 0 wrong TMS writes. First runs on unseen messages were lower (see below) |
| Double bookings with up to 50% of replies lost | 0 of 6,000; without the idempotency key, 19% at 20% lost |
| Wrong bookings when 10% to 50% of words have a typo | 0.5% to 0.6%, with a customer who says yes to everything |
| Customer disputes of the courier's reason, 94 labelled messages | 94 / 94 after fixes; 90 / 94 on first run |
| Reply time with 50 new customers a second, on a laptop with a mock TMS | 95% within 165 ms; 500 of 500 booked once. At 200 a second: 95% within 1.4 s, 2,000 of 2,000 booked once |
| Outages (`tests/outage.test.ts`): 40 customers over the web address while the TMS fails and recovers at random and our server restarts twice; every visit shown on a screen exists in the system behind it, none twice. A practice delivery is checked against the practice system | 28 / 28 different runs |
| Random days (`tests/anything.test.ts`): customers in four languages, the desk, clock jumps, network faults and restarts mixed at random; nothing unasked, nothing twice, nothing after STOP, both sides agree at the end | 2,000 days, 0 broken rules on the last run; 48 in every test run |
| Whole deliveries on a 320 px phone (`npm run test:browser -- people`): every reason in every language, weak 3G, a dropped line, keyboard only, and the desk from sign-in to booking | 27 / 27 |
| World map against published figures, 24 landmarks on six continents (26 Dec) | An outline on the spot for 23, the last 22 m away. Height close to the published one for 16; missing or too low in the open data for 8. Most Indian homes have no recorded height, so theirs are estimates, and the page says so |
| Speed on an ordinary laptop (Intel Iris Xe): 3D street and world map | 60 frames a second; about 45 with the processor slowed 4 times. Without a graphics card the pictures get smaller by themselves |
| Speed of the chat with the processor slowed 4 times | your words on screen in 10 ms, the answer in 35 ms (local server) |
| Every tool on every page, used in a real Chrome (`npm run test:browser`) | 168 / 168 on the last run; the phone tools in all four languages, and the guided tour on a laptop and a phone |
| First one-tap time is the one the customer wants, 1,200 **made-up** customers with hidden habits (`npm run eval:learn`) | 4% if it always offers the earliest time; 56% after learning, where the best possible is about 55%. After every habit changes it falls to 3% and returns to 56%. 0 wrong bookings |
| Estimated cost per rescued shipment | ₹0.65 with no model calls |

The rules were tuned on the 300 pilot conversations, so that score shows coverage, not generalisation. The first-run scores are the fairer guide to new phrasing.

The messy messages came in sixteen sets, each written before the rules were changed for it, and all by the same author as the rules. Real customers will differ, so expect the first-run scores, not the final ones:

| Unseen when scored | Agent before this work | Agent on first run | Wrong TMS writes, before → first run → after fixes |
|---|---|---|---|
| Set 2 (64) | 27 | 49 | 0 → not counted → 0 |
| Set 3 (50) | 17 | 28 | 2 → 2 → 0 |
| Set 4 (72) | not run | 68 | not run → 1 → 0 |
| Set 5 (36) | not run | 33 | not run → 1 → 0 |
| Set 6 (30), nearly all doubtful answers to "is this correct?" | not run | 26 | not run → 4 → 0 |
| Set 7 (28) | not run | 24 | not run → 0 → 0 |
| Set 8 (80) | not run | 75 | not run → 3 → 0 |
| Set 9 (60) | not run | 54 | not run → 0 → 0 |
| Set 10 (40), written after sitting in the customer's chair | not run | 31 | not run → 1 → 0 |
| Set 11 (60), written as a judge would test | not run | 57 | not run → 2 → 0 |
| Set 12 (44), harder: corrected addresses, other places | not run | 36 | not run → 6 → 0 |
| Set 13 (33), after fixing what set 12 found | not run | 31 | not run → 0 → 0 |
| Set 14 (40) | not run | 31 | not run → 2 → 0 |
| Set 15 (40) | not run | 36 | not run → 2 → 0 |
| Set 16 (40) | not run | 36 | not run → 2 → 0 |

Sets 4 to 6 showed the costliest kind of mistake: "I didn't say yes", "why should I confirm?" and "I will confirm later" were each taken as a yes. A booking now needs a clear yes with no doubt, condition or question beside it. The four misses in set 7 were wrong labels, not wrong replies, and the labels were corrected: one asked for a day outside the booking window, and three added a request, which the agent rightly reads back first. One label in set 9 was corrected for the same reason. Set 10 also checks what the reply says and who acts next, on subjects the agent had just been improved for, so its first run is less independent than the others. Sets 11 and 12 showed that words around an address ("it should be…", "we have moved to…") were saved inside it, and that "deliver it to my office" booked the old address. Three of their labels were corrected too: how one landmark is worded, one house number, and one "opposite". Set 14 found the worst one: "बस स्टॉप के सामने" (opposite the bus stop) was read as STOP and opted the customer out. Set 16 found that "if it's not tomorrow morning, I don't want it" was read as a cancellation. Across sets 4 to 16, a new conversation was handled fully right 538 times out of 603 (89%) on the first run.

Two labels in set 3 were corrected after its first run: the language of one message, and the landmark wording of one address. A miss usually means the agent asks again. After any misunderstanding the chat offers a "Talk to a person" button, and after three it hands over by itself.

Cost counts every outbound message at ₹0.145, a rate published by a WhatsApp reseller for India from October 2026, not confirmed against Meta's rate card. It excludes desk time and hosting.

## Feature status

M1 to M6, G1 and G2 are done and work on the live link, and so are the three bonuses, with the limit on voice noted in the first table. Everything else:

| | Feature | Status |
|---|---|---|
| Beyond the brief | Customer's side of the failed visit: disputes, one question after the rescue, areas to check | Done; error rates are assumed until a pilot measures them |
| Beyond the brief | **Door word:** the courier says a word to the customer before asking for money | Done; needs couriers to read the TMS note |
| Beyond the brief | **Change ready:** the customer says "500 note", and the courier's note says how much change to bring | Done; needs couriers to read the TMS note |
| Beyond the brief | **Show my door:** the customer taps their building on a 3D map (or sends coordinates, a Plus Code or a full Google Maps link), and the exact spot goes into the courier's note. A pin too far from the address is refused | Done. Short `maps.app.goo.gl` links are not opened |
| Beyond the brief | **130 wishes for the courier** ("don't ring the bell", "lift is broken") and **51 questions** about the order, in four languages, by tap or typed. Lists: `src/words/` | Done; every one is tested in every language. Hindi and Tamil wording not yet checked by a native speaker |
| Beyond the brief | Tools for the desk, the phone and the maps: private notes, ready-made replies in the customer's language, spreadsheets, calendar entries, measuring, landmarks | Done; [listed here](docs/features.md). The times in calendar entries assume morning 9–12, afternoon 12–4 and evening 4–8 |
| Beyond the brief | **Learns from choices:** which time to offer first, what a returning customer likes, and words it did not know. The desk can see it, correct it or switch it off | Done. It only changes what is offered; every plan is still read back and needs a yes. How much it helps real customers is unknown |
| Beyond the brief | Asks for feedback rarely: a customer at most once in 30 days, the desk at most once a month | Done |
| Beyond the brief | Guided tour on the street, the desk and the world map | Done, in English |
| Beyond the brief | World map at `/earth`: buildings anywhere they are mapped, road routes from any start to a door, turn by turn, and a drive to it | Done; needs the open services listed below |
| Beyond the brief | Map of failed deliveries on real streets and 3D buildings | Done; needs openfreemap.org, and the lists work without it |
| Optional | Model reader for messages the rules miss | Built and tested with a stub; needs `ANTHROPIC_API_KEY` |

Known limits: weather and alerts only inform, and no booking moves because of them; Open-Meteo's free service is for non-commercial use, so a paying pilot needs its paid plan; MET Norway asks heavy users for a contact address in each request, which a pilot must add; alerts are matched by city name; one server instance, whose memory holds roughly 20,000 conversations in 500 MB; many sandbox pincodes do not exist on the open map, so the desk shows those at their city's centre and says how many; quiet hours exist but are off until Dellivery picks them (`QUIET_HOURS`); customer data is never deleted automatically; hand-written rules miss new phrasings, which is what the optional model reader is for; it has only been tested with a stub.

## Map data

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, under the Open Database License (ODbL). `public/world/place.json` and `config/pincodes.json` are derived from it and stay under that licence. `npm run map:build` makes both again. The desk's map tiles come from [OpenFreeMap](https://openfreemap.org).

The world map also uses:

- Buildings, house numbers and names of shops, schools and temples: [Overture Maps](https://docs.overturemaps.org/attribution), which joins OpenStreetMap, Google Open Buildings and Microsoft outlines. Shapes and places are real. Where nobody recorded a height, the map estimates one from the size of the building and says so. Names Overture is unsure of are paler and show only close up; closed places and names it hardly trusts are left out. Places nobody has mapped stay empty.
- Hills: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). Satellite pictures from far away: [EOxCloudless](https://cloudless.eox.at) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017).
- Search: [Photon](https://photon.komoot.io); when it is down, [Nominatim](https://nominatim.org) answers once you press Go. Routes: OSRM at [routing.openstreetmap.de](https://routing.openstreetmap.de). All are free shared services, so our server asks for each visitor, keeps the answers and limits the pace. A busy pilot should run its own.
- Google's photorealistic 3D is not built in: it covers selected cities only and needs a billed key. Links open the same spot in Google Maps, Street View and Google Earth instead.

Weather: [Open-Meteo](https://open-meteo.com/) and, while it refuses us, [MET Norway](https://api.met.no/) (both CC BY 4.0). MET Norway gives no fog or gusts for India. They get coordinates rounded to about 11 km. Alerts: [NDMA Sachet](https://sachet.ndma.gov.in/). It gets nothing about us but the request.

A customer's address is never sent to any of these services. When customers open "Show my door", the map loads the area of their pincode, and the tile hosts can see which area that is.

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Probing the sandbox, writing nearly all of the code, tests, eval harness and interface, testing as each kind of user, and drafting these documents, from the brief and my direction |
| Blender 5.2, driven by scripts Claude wrote | Modelling and rendering the 3D street's vehicles, people, trees, building fronts and surfaces (`scripts/blender/`) |
| Claude API (optional at runtime) | Labelling messages the rules do not understand. Off unless a key is set, and off on the live link |

**Where AI was not trusted.** No model writes to a customer or to the TMS. Replies are fixed texts, addresses are read by local rules, and a booking needs the customer's yes to a summary.

**How its work was checked, and what that caught:**

- New conversations were written before the rules were changed for them, and first-run scores were kept. They caught "I didn't say yes" being taken as a yes.
- The mock TMS loses replies to writes that succeeded. Removing the idempotency key there double-books 19%.
- Playing customer, desk, courier and judge found what tests had missed: a second failed visit was ignored, and the courier's note repeated the customer's complaint about the courier.
- Reading the finished code line by line found faults no test had hit: one broken item could block the retry queue, and a reset sandbox would have stopped the live demo. `tests/recovery.test.ts` covers them.
- A cleverer learning method (Thompson sampling) was measured, did worse than the simple one, and was dropped.
- Not checked: Hindi and Tamil wording by a native speaker, and the live model.
