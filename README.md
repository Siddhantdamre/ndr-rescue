# NDR Rescue

When a cash-on-delivery parcel fails, this agent messages the customer on a WhatsApp-style chat in English, Hindi, Hinglish or Tamil, fixes the problem, and writes the result back to Dellivery's transport system (TMS). The NDR desk sees every conversation and can take over any of them.

Built for India AI Open, Round 2, Forward Deployed Engineer.

- [docs/discovery.md](docs/discovery.md): users, process, metrics, scope, risks
- [ARCHITECTURE.md](ARCHITECTURE.md): diagram, data model, trade-offs

## Try it

1. Open `/` for the 3D street. Drag to look around, scroll to move closer, and use the route bar or arrow keys to visit the hub, the van, the doorstep, the customer and the desk.
   Then pick a failure reason and a language, press **Fail a delivery**, and chat as the customer. This creates a real NDR in the TMS sandbox. When the TMS accepts a slot, the street plays that visit at the booked time of day. A browser without WebGL gets the same form and opens the plain chat.
2. Open `/ops` to work the desk. **Test login:** `ops@dellivery.test` / `rescue-demo-2026`
3. Press **Simulate customers** to play eight pilot-pack customers against sandbox shipments. They are labelled "Simulated".
4. Open a conversation, press **Take over**, reply, book a slot, then press **Compare with TMS**.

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
npm run eval                               # the 300 pilot conversations, against a bad mock TMS
npm run eval:sandbox -- https://your-url   # a running deployment, checked against the real sandbox
```

## Deploy

`Dockerfile` runs anywhere. `render.yaml` is a Render blueprint. Set `DATABASE_URL` to a Postgres database so data survives deploys, `APP_SECRET`, and `EVAL_HOOKS=1`. Run one instance only. Use a plan that does not sleep: a sleeping server sends no reminders and answers its first request slowly.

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
| Duplicate writes with 20% of responses lost and 10% errors | 0 of 224 |
| Estimated cost per rescued shipment | ₹0.65 with no model calls |

The rules were tuned on the 300 pilot conversations, so that score shows coverage, not generalisation. The held-out first-run score is the fairer guide to new phrasing.

Cost counts every outbound message at ₹0.145, a rate published by a WhatsApp reseller for India from October 2026, not confirmed against Meta's rate card. It excludes desk time and hosting.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Discovery note | Done |
| M2 | TMS client: retries, backoff, rate limit, pagination, idempotency | Done |
| M3 | Conversation agent, read-back, one reminder, polite close | Done |
| M4 | Write-back and timeline | Done |
| M5 | Ops console: filters, takeover, metrics | Done |
| M6 | Masking, no promises, STOP | Done |
| G1 | Eval harness and cost per rescue | Done |
| G2 | Brand settings in `config/brands.json`: tone, allowed actions, languages | Done |
| Bonus | Pincode serviceability check; replies in Hindi and Tamil script | Done |
| Bonus | Voice call to customers who do not reply | In the web page (Chrome and a microphone), not over the phone network |
| Optional | Model reader for messages the rules miss | Built and tested with a stub; needs `ANTHROPIC_API_KEY` |

Known limits: one server instance; no quiet hours; the desk cannot edit an address from the console.

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Probing the sandbox, writing the code, tests, eval harness and interface, and drafting these documents, from the brief and my direction |
| Claude API (optional at runtime) | Labelling messages the rules do not understand. Off unless a key is set |
