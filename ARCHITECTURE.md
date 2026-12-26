# Architecture

```mermaid
flowchart LR
  TMS[(Dellivery TMS)]
  subgraph App[One Node process]
    Intake[NDR intake<br/>poll + webhook hint]
    Agent[Agent<br/>read → decide → read back]
    Rules[Rules reader<br/>4 languages, local]
    LLM[Model reader<br/>optional, masked input]
    Outbox[Outbox<br/>the only write path]
    Client[TMS client<br/>limit, retry, backoff]
    Worker[Clock workers<br/>reminder → voice → desk;<br/>ready for the visit?]
    Store[(SQLite or Postgres)]
    Hub[Live line<br/>something changed]
    Outside[Weather and alerts<br/>inform only]
  end
  Chat[Customer chat and voice page]
  Ops[Ops console]
  Judge[Test hooks /api/eval]
  TMS --> Client --> Intake --> Agent
  Chat <--> Agent
  Judge <--> Agent
  Ops <--> Agent
  Agent --> Rules
  Rules -. not understood .-> LLM
  Agent --> Outbox --> Client --> TMS
  Worker --> Agent
  Agent --> Store
  Outbox --> Store
  Store --> Hub --> Chat & Ops
  Web[Open-Meteo or MET Norway, NDMA] --> Outside --> Chat & Ops
  Else[Shop websites, other messengers] <--> Agent
```

## One message, end to end

1. The message joins that conversation's queue. Messages for one conversation run one at a time.
2. `nlu.ts` reads it with local rules: intent, date, slot, address, language.
   `situations.ts` reads the rest of what people say: "is this a scam?", "leave it with the guard", "your man asked for ₹50 extra", "not now". Each gets a fixed honest answer, a note to the courier, or a person. None of them can cause a TMS write by itself.
3. If the rules find nothing, and a key is set, and the text holds no address, `llm.ts` asks a model for a label. The input is masked. The output is a label, a date and a slot, never a sentence.
4. `agent.ts` decides. A complete outcome is read back to the customer as a summary.
5. On a yes, `outbox.ts` stores the intent and its idempotency key, then calls the TMS.
6. `choices.ts` offers one-tap replies for the open question. A tap sends plain text through the same path, so a button can do nothing that typing cannot. The eval hooks do not return them.
7. The reply says "done" only if the TMS accepted the write.

## Live, inside and outside

- **Instant pages:** every save passes `store.ts`, which tells `live.ts`, which signals the pages looking at that chat and the desks. The signal (Server-Sent Events) carries no data. The page then asks the normal, checked route, so a lost signal costs seconds and nothing private is in the stream. If the line drops, or all 400 lines are taken, pages ask on their own clock as before.
- **Always reading:** the TMS every minute and on each webhook, weather for up to 80 areas every 20 minutes (every hour from MET Norway, which takes over while Open-Meteo refuses us), official alerts every 5 minutes. Each source shows its age on the desk. A forecast older than 6 hours is not used.
- **Outside only informs:** `outside.ts` puts a warning beside a booking and lists it on the desk. It never writes to the customer or the TMS, so a wrong forecast cannot move a delivery, and the eval hooks answer the same with or without it.
- **Other places:** `widget.js` frames the chat page in a shop's site. It reaches the same `agent.receive`, so it has no rules of its own. Only the chat and its map may be framed by others; the desk may not. A site that can frame a chat already holds its secret link.

## The second witness

- `witness.ts` detects what customers say about the failed visit. It listens only while no summary is waiting for a yes, so "that's wrong" about a summary is never taken as a complaint.
- When the outcome is saved, `agent.ts` adds one question to the same message: did the courier call or come? The answer is stored on the conversation. It changes nothing in the TMS.
- `metrics.ts` ranks volunteered disputes by the lower end of a 95% interval. It passes the 1 and 2 answers to `audit.ts`, which estimates each area's share of attempts that never happened. An area is a city plus the first three pincode digits, because the feed has no hub or rider ID.

The error rates in `audit.ts` are assumptions until a pilot checks answers against call logs.

## The door word

At the door, the stranger usually asks the customer for a code, and cash-on-delivery fraud depends on that habit. Here it is the other way round: each booking has a word, such as "Mango 47", and the courier says it first. No app, no link, nothing to type, and it can be passed on to whoever is at home.

- **One source:** `doorword.ts` derives it from a keyed hash of the shipment, date and slot. The customer gets it in the booking message and the courier in the note of the same TMS write. Nothing extra is stored, and a retry always sends the same word. A new booking gets a new one.
- **If the word is missing:** the customer is told not to pay yet and to write to us. "He does not know the word" puts the chat at the top of the desk's queue. The parcel is not refused automatically, because an honest courier may not have read the note.
- **Checking it:** the customer can write what the visitor said ("he says Mango 47"). The right word gets a yes; a wrong one goes to a person at once.
- **The note itself:** `couriernote.ts` puts the word first, then change, wishes and the map pin, so a cut-off note loses the least. It never says that the customer disputed the last visit, because the same courier may read it. The desk sees that instead, next to the exact note that was sent.
- **After the booking:** the note cannot be edited without booking twice, so a later change (paid online, new address) puts a "call the hub" line on the desk's list. `arrival.ts` reads what customers write while the courier is there: lost, asks for a personal UPI, marked delivered but not received. A delivery that fails again, with a higher attempt number in the feed, starts a new conversation.
- **Limits:** it shows that the visitor can read the booking, not that they are honest. It depends on couriers reading the TMS note, so it needs a line in their training. A brand can turn it off with `doorWord` in `config/brands.json`.

## Ready on the day

A booked slot is not a delivered parcel: the second visit can fail for the same reasons as the first. So `check.ts` asks once per booked slot whether someone is at home and the cash is ready.

- **When:** 6 pm the evening before a morning visit, three hours before the others. Never once the visit has begun, in quiet hours, after STOP or a return, while the desk has the chat, or if the customer has written since it was due. The test hooks never send it.
- **What an answer does:** "yes" is only noted. "Change" and "no cash" open the usual conversation, so a new time or online payment still needs the read-back and a clear yes. The old visit stands until then.
- **Cost:** one more outbound message per booked delivery.
- **Not known yet:** whether it raises delivery on the second visit. That needs the pilot, against a control group that is not asked.

## What customers can tell and ask

Two tables hold 130 wishes for the courier (`src/words/courier.ts`) and 51 questions (`src/words/questions.ts`), each in four languages. One small engine, `doorstep.ts`, reads both. Adding a line adds a feature, and the tests pick it up by themselves.

- `agent.ts` takes a wish, a question or a door pin out of the message first and reads what is left as before, so "tomorrow evening, don't ring the bell" does both. STOP is checked before any of this.
- A wish is only a note. It is read back with the plan and reaches the TMS after the yes, inside the same write as the slot. At most six are kept.
- Answers are fixed texts filled with facts from the shipment. The model writes none of them.
- A door pin comes from coordinates, a Plus Code, a full Google Maps link or a tap on the map. It is refused when it is too far from the pincode in the address, which catches a pin of the wrong city.

## What it learns

`learn.ts` changes what is **offered**, never what is **done**. It has no way to write to the TMS, and a suggestion is only a button whose text goes through the same reading, read-back and yes as anything typed.

- **Times.** A small contextual bandit. The context is the failure reason, the arms are the slots and days that can be booked, and the reward is a confirmed booking. Every booking shows what the customer wanted, even when another time was offered, so it counts choices directly and explores with one offer in 20. Old bookings fade (about the last 200 count), so a habit that changes is relearned. Thompson sampling was tried first and did worse in `eval/learn.ts`, because it kept exploring what the bookings had already answered.
- **Returning customers.** The last slot and up to two courier wishes, stored under the phone hash for 180 days. STOP deletes them.
- **New words.** When a short message is not understood and the next one makes it clear, the pair is remembered once the customer says yes. It is used after three different customers agree, or when the desk approves it, and dropped when customers reject it. It can only mean a slot, a day or paying online: never a yes, a cancellation or a STOP. Demo visitors cannot switch a word on, and test and scripted chats neither teach nor use anything.
- **Asking.** A customer gets the question about the visit at most once in 30 days, and the desk gets one question a month.

## The world map

`/earth` shows any place on Earth and finds the way to a door. `earth-tiles.js` is a worker that reads building, house number and place name tiles from Overture's newest monthly file, straight from its public store, and cuts them down to what the map draws. If that fails, the plainer buildings of OpenFreeMap stay. `routes.ts` asks the shared OSRM server for a route, one request a second at most, and remembers the answer. Only the page `/earth` and its workers may reach the outside map hosts; the content policy blocks them everywhere else.

The map shows what somebody has mapped. Most heights in India are estimates, and the page says so. Where a city has measured at least 2% of its buildings, an unmeasured home takes the middle height of its nearest measured neighbours of similar size. Tried on buildings with a known height, the average miss fell from 22.7 to 11.5 m in New York and from 15.9 to 9.1 m in Tokyo. The number of buildings around a door comes from every tile the 500 m circle touches, each building once.

## Tools on each page

Each page has a list of tools and one function for each id: `desk-tools.js`, `chat-tools.js`, `earth-tools.js`, `world/tools.js`. `tools.js` draws the panel and handles search, keys and remembered settings; `handy.js` holds the sums and file formats. Stars, notes and settings stay in the browser and never reach the server. `npm run features` writes [docs/features.md](docs/features.md) from the same lists, and a test fails if the two differ.

`npm run test:browser` starts the app with a mock TMS, opens each page in the Chrome on this computer and uses every tool. A tool without a check fails. It is not part of CI, because the world map needs the open tile servers.

## The tour

`tour.js` holds the steps as data: what to point at, two sentences, and either a button that does it or a condition that moves on by itself. It blocks nothing, keeps its place while the visitor changes page, and is offered once. `npm run test:browser tour` follows it on a laptop and a phone size, checks that the ring surrounds its target, and that exactly one booking reached the TMS.

## The 3D street

`public/world/` draws the front page with three.js. The place is real: Sector 17C Road, Gurugram, from OpenStreetMap. The vehicles, people, trees, building fronts and ground surfaces were modelled in Blender by two scripts in `scripts/blender/`, so nothing is taken from an asset library and anyone can remake them. The results are kept in `public/world/art/`: there is no CDN and no build step. The server sends three.js and the fonts from `node_modules` through a fixed allow-list, compressed.

- `scripts/blender/surfaces.py` renders an apartment front (4 bays by 4 floors) in Cycles, with a second picture for relief and a third that marks which parts take the building's paint and which light up at night. The same picture therefore covers 2,037 buildings without looking the same. `models.py` works out how much sky each corner sees and stores it in the vertex colours, which gives soft shade for no cost while drawing.
- `art.js` loads them, asking twice before giving up. If they still fail, the page shows its plain version, where a delivery can be failed and chatted about as usual.
- `kit.js` holds the materials and merges static parts into one mesh per material and block of ground, so blocks out of view cost nothing.
- `scripts/build-map.ts` fetches the neighbourhood once and writes `place.json` (outlines, roads, parks, water; 115 KB), so the page never calls a map service. Only 3 of the 2,037 buildings have a mapped height; the rest are estimated.
- `city.js` raises the outlines into buildings. Plots facing the street get full detail and the rest get the rendered front. The hub, the desk and the customer's house stand in for real plots and are staged.
- `street.js` is the road itself, `actors.js` the vehicles and people, `daylight.js` the sun and sky for any hour, `story.js` what the van, courier and customer do, `witness.js` the example answers over the rooftops.
- `main.js` moves the camera and listens to the chat. The chat is the same `/c/{token}` page in a frame. It reports the status, outcome, booking and whether the customer disputed the visit, as the server returned them, and the street plays a delivery only when the TMS holds that booking.

The street is an illustration of the next visit, not tracking. The courier's version of a disputed visit is drawn as a see-through figure because it is a claim, and so is the customer's: neither is shown as proven. Trade-off: it costs about 360 KB of script and 3.1 MB of pictures and models on first load. On an ordinary laptop (Intel Iris Xe) every stop ran at 60 frames a second. It draws finer than the screen while every frame is on time, lowers its own resolution on slow machines, stops when the tab is hidden, and stays still for people who ask for reduced motion.

## Why a double booking cannot happen

| Failure | Protection |
|---|---|
| Response lost after the write succeeded | The retry uses the same `Idempotency-Key`, so the TMS returns the existing booking |
| Process dies mid-write | The key was saved first; the worker resumes with it after restart. A new conversation also re-reads the TMS |
| Customer sends "yes" twice, or two at once | The queue runs them in order, and the second finds nothing pending |
| Same slot confirmed in a second conversation | The shipment's `applied` record already holds it, so nothing is sent |
| Customer changes A → B → A | Each change has a new sequence number in its key. The sandbox ignores a changed payload under a used key, so reusing keys would silently keep the old slot |

| Two servers overlap during a deploy | The newest one claims the data in Postgres. Every save by the old one checks that claim in the same statement, so it can neither overwrite newer data nor reach the TMS |

The overlap is tested in `tests/production.test.ts`, on real Postgres in CI. The others are in `tests/tms.test.ts`.

## Data model

Documents are held in memory and written through to one table, `docs(kind, id, doc)`, in SQLite or Postgres.

| Kind | Holds |
|---|---|
| `shipment` | NDR details, phone as a keyed hash plus last 4 digits, `applied` (what the TMS holds), `timeline` |
| `conversation` | Messages, language, status (who acts next), outcome (what was achieved), draft, pending summary, cost |
| `outbox` | Idempotency key as id, action, payload, state, attempts |
| `tenant` | TMS key, encrypted with AES-256-GCM |
| `optout` | Phone hash |
| `meta` | The live tenant, what the app has learned, and per phone hash the last habit and the last time we asked for feedback |

## TMS client

- **Rate limit:** one limiter per key, 29 requests a minute. Background polling may use only 60% of it, so a customer who is waiting always has room. A 429 pauses the whole key for `Retry-After`.
- **Retries:** up to 6 attempts with exponential backoff and jitter, on 5xx, 429, timeouts and dropped connections. Other 4xx responses are never retried.
- **Polling:** the first pass reads every page. After that, only the last pages, because new NDRs are appended. A full pass every 45 minutes catches anything missed.
- **Webhook:** it has no signature, so its body is treated as a hint and the NDR is read back from the TMS.

Sandbox behaviour found by testing, not in its docs: page size is capped at 50; an address or payment change leaves the NDR open, so a slot is still needed; every write fails after opt-out; a re-attempt overrides a confirmed return.

## The desk map

`GET /api/ops/map` groups failed deliveries by pincode and returns counts only: no names, AWBs or street addresses. `geo.ts` places a pincode at the median of its mapped addresses (`config/pincodes.json`, 1,269 pincodes in 13 cities). A pincode that is not mapped goes to its city's centre, and the page says how many did. It never guesses.

`public/map.js` draws them with MapLibre, served from this server. The streets and 3D buildings are tiles from OpenFreeMap, the only outside service the browser calls. That host learns which area the desk is looking at, and nothing about customers. The content policy allows it for the desk page and the map's worker and nowhere else. If it is down, the map offers to try again and the lists keep working.

## Safety

- **No promises:** every sentence a customer can receive is in `replies.ts`. The model writes none of them. A test scans the whole table.
- **Personal data:** addresses are parsed locally and never sent to a model. Names, phones, emails, UPI IDs and long numbers are masked. Logs carry event names and codes, not message text.
- **STOP:** blocked locally first, then in the TMS, so it holds during an outage. It also works while a person has taken over, and it is never refused for coming after too many messages in a minute. A customer may have said it elsewhere, to the call centre for example, and the feed still calls that parcel open. So the shipment is read before the first message; outreach waits until it can be read (`greet` in `service.ts`, `tests/history.test.ts`). The test hook waits 3 seconds at most and then starts, because it has a caller waiting.
- **Prompt injection:** the model can only pick a label from a fixed list, and every outcome needs the customer's yes.

## Worst cases

Nobody waits for a broken TMS: a customer or the desk gets an answer within about five seconds, and at once when the outage is already known (`hurry` in `src/tms.ts`). The save goes on in the background under its first key. The test hooks keep the longer patience, because they promise an answer after the write.

**The demo has a practice copy of the TMS** (`src/practice.ts`). It is another `TmsClient` with its own tenant, so the agent, the outbox and the desk run the same code. A new demo uses it only when the sandbox cannot create a delivery, or when its last save failed on every try in the past ten minutes. The chat and the desk say "Practice", its deliveries are left out of the rescue numbers, and the test hooks and real outreach never use it. The next demo returns to the sandbox by itself. A chat that already started on the sandbox stays there and waits for its save.

`tests/anything.test.ts` mixes everything at random and checks the rules after every step. A failure prints its seed, and `SEED=… DAYS=1` plays that day again. What it found is kept as plain cases in `tests/lessons.test.ts`. `tests/channels.test.ts` does the same for one customer who uses the page, SMS and a phone call at the same moment while the desk works on the chat.

`tests/worstcase.test.ts` breaks things on purpose. Each row is a test that must end with nothing booked twice and nothing booked unasked.

| What goes wrong | What happens |
|---|---|
| The server dies at any save, or is killed again and again under load | The outbox resumes with the same key: one booking each |
| The TMS stays down | The customer is told it is not booked yet; the write waits. One timeline line, not one per retry |
| The customer changes the slot while the old one is being retried | Retries wait in the conversation's own queue, so the newer choice is always sent last. If the TMS hangs, the customer may wait up to 8 seconds longer for that. A request that timed out here can still arrive after the newer one, so the TMS is read back after about 30 seconds, 2 minutes and 10 minutes. If it holds the old choice, the latest one is sent again. A change made by somebody else is left alone |
| The slot passes while the write waits | The TMS is asked whether the booking had landed. If not, it is dropped and the customer is asked for a new time |
| The yes arrives after the slot has passed | The rest of the plan is kept and only a new time is asked |
| A delivery in the feed has missing fields, or one chat is broken | That one is skipped or gets plain defaults; the others carry on |
| The same start arrives several times at once | One conversation |
| A flood of fake webhooks | They use the background share of the TMS limit, never the part kept for customers |
| The optional model fails, hangs or returns rubbish | After 8 seconds the rules' answer is used. The model cannot turn a written doubt into a yes |
| The sandbox cannot create new deliveries (happened on 26 Dec 2026) | The public demo uses one of its waiting deliveries with the same reason |
| The TMS reads but refuses every write (happened on 26 Dec 2026) | The customer is told it is being saved. Waiting writes take turns, three tries a round, up to two minutes apart, so reading and other customers keep their share of the limit |
| The weather or alert service is down, slow or returns rubbish | The last reading is used while fresh, then no warning is shown. Nothing else changes |
| Hostile or malformed requests | A 4xx answer, never a crash |

These run against a mock TMS on one machine. They do not cover a real WhatsApp number, the live model, or a loss of the hosting region.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Rules first, model second | Free, instant, testable, works without a key | A lexicon to maintain; unusual phrasing gets a clarifying question or a model call |
| Fixed replies instead of generated ones | No invented promises | Less natural small talk |
| One process with in-memory state | Simple, easy to reason about, no lock service | One instance only. Scaling out needs row locks and a shared rate limiter |
| Always read back before writing | Wrong reschedules become rare and explainable | One extra message per rescue |
| Address saved before a slot is chosen | The fix is never lost if the customer goes quiet | The parcel stays an open NDR until someone picks a slot |
| A signal with no data (Server-Sent Events) instead of websockets | Instant, private, and works through ordinary proxies | One extra request per change; pages fall back to asking on a clock |
| Voice call inside the web page | Works live with no telephony account | Needs Chrome and a microphone; a phone call needs a telephony provider |

STOP applies per phone number for live conversations, and per shipment for test and demo ones, because the sandbox gives every created NDR the same phone number.

## SMS, phone calls and sign-in safety

- `src/phone.ts` turns an SMS or a pressed key into text for `Agent.receive`. The keys are the chat page's buttons, so a call can do nothing the chat could not.
- Requests carry the provider's signature. A phone number alone is weak proof, because a caller can fake it. So a return or a new address goes to the desk, and a call never reads out a name, an address or the door word.
- Each key press carries the length of the chat when the list was read out. If the chat has moved on, the key is ignored and the new list is read.
- A desk session ends at sign-out on the server, not only in the browser, and all sessions end when the password changes.
- The link of a settled chat stops opening after 60 days (`LINK_DAYS`).
- Known limits: no real phone number has been connected, and only replies go out by SMS, not reminders or desk messages.
