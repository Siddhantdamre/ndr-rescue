# Runbook

For whoever keeps the pilot running. One web service and one Postgres database.

## Is it healthy?

`GET /healthz`

| Field | Healthy | If not |
|---|---|---|
| `ok` | `true` | `false` with status 503: a newer server has taken over. Normal for a minute during a deploy |
| `store` | `postgres` | `sqlite` in production means `DATABASE_URL` is missing, and data is lost on the next deploy |
| `databaseFailingSince` | `null` | The database is refusing saves. See below |
| `unsaved` | `0`, or briefly more | Changes held in memory. **Do not restart** while this is above 0 |
| `lastPollAt` | Under 5 minutes old | The TMS is not answering. `lastError` says why |

`.github/workflows/uptime.yml` checks these on a schedule (GitHub often runs it hours late), and GitHub emails the repo's owner when a check fails. Its log says what the site answered.

## Deploy and roll back

- **Deploy:** push to `main`. CI runs the tests on real Postgres and starts the Docker image. Turn on "deploy after CI passes" at the host.
- **During a deploy** two servers overlap. The new one takes ownership in the database. The old one then refuses to save, call the TMS or answer, and callers get a 503 with `Retry-After: 5`. Nothing a customer was told is lost.
- **Roll back:** redeploy the last good commit from the host's dashboard. There are no schema migrations; every record is a JSON document.
- **One instance only.** Two would keep taking ownership from each other.

## When something breaks

| Symptom | What the system does | What to do |
|---|---|---|
| 502 with `x-render-routing: no-deploy` | Render stopped the free server and has not started it again. The app prevents this by visiting itself every 5 minutes | Reload a few times. If it stays, press **Manual Deploy** in Render. A paid plan ends it |
| Database asleep or restarting when the app starts | Opens the pages, holds requests for up to 25 seconds, keeps trying to connect | Nothing |
| The sandbox was reset (TMS answers 401) | Makes itself a new sandbox key and reads everything again. A key set in `TMS_API_KEY` is never replaced | Nothing, or set a new `TMS_API_KEY` |
| `outbox.skipped` in the logs | One saved update cannot be finished. The ones behind it carry on | Search the logs for it, open that chat, press **Compare with TMS** |
| TMS is down | Tells customers it is still saving, retries with the same key | Nothing. Watch `lastPollAt`; the queue drains by itself |
| Database is down | Answers 503, holds changes in memory, keeps retrying | Restore the database. Do not restart the app first |
| "I was booked for the wrong day" | | Open the conversation, read the timeline, press **Compare with TMS**. Take over and book the right slot |
| A customer says STOP was ignored | | Search the order number. The timeline shows `CUSTOMER_OPTED_OUT` and when |
| "Something went wrong (ref ab12cd34)" | | Search the logs for the ref |
| The agent must stop now | | Set `WORKER=0` and redeploy: no first messages, reminders or calls. Customers who write still get answers. TMS writes waiting for a retry also wait until it is back on |

## Secrets

| Name | To change it |
|---|---|
| `APP_SECRET` | Changing it signs everyone out, makes stored TMS keys unreadable, and **breaks the stored opt-out list**, which is keyed with it. Do not change it during a pilot without carrying the opt-outs over |
| `TMS_API_KEY` | Set the new key and redeploy |
| `OPS_PASSWORD` | Set and redeploy. People already signed in stay signed in for up to 12 hours |
| `DATABASE_URL` | Reset the password at the database host, then set the new URL |

## Before real customers

The public deployment is a demonstration on sandbox data. These are not done, and each needs a decision or an account from Dellivery:

- [ ] Change `OPS_PASSWORD`: the current one is printed in the README for the judges. Give each person their own login.
- [ ] Set `EVAL_HOOKS=0`.
- [ ] Once `TMS_API_KEY` is the client's own key, **Simulate customers** uses practice deliveries only, never real parcels. The demo button on the first page still asks their system for a test delivery, so check with them that it refuses, or take the page down.
- [ ] Set `QUIET_HOURS` (for example `21-9`) once Operations and Legal agree on the hours.
- [ ] Connect a WhatsApp Business number with approved templates.
- [ ] For SMS and keypad calls: buy an Indian number, set `PHONE_AUTH_TOKEN` and `PUBLIC_URL`, point it at `/api/phone/sms` and `/api/phone/call`, then try all four voices on a real phone. Messages the desk or the agent starts are not sent by SMS yet: the desk phones instead.
- [ ] Agree how long to keep names, addresses and messages. Nothing is deleted automatically today.
- [ ] Turn on database backups and practise a restore.
- [ ] Have native speakers review the Hindi and Tamil replies.
- [ ] Compare a sample of "nobody came" answers with GPS and call logs before trusting the area flags.
