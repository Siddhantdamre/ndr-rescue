// Clicks every tool on every page in a real browser and checks what happened.
// Usage: npm run test:browser [desk|chat|earth|street|tour|live|people] [tool,tool]
import { app, chrome } from './chrome.ts';
import { chat } from './chat.ts';
import { desk } from './desk.ts';
import { live } from './live.ts';
import { earth, street } from './maps.ts';
import { people } from './people.ts';
import { tour } from './tour.ts';

const PAGES = { desk, chat, earth, street, tour, live, people }, wanted = process.argv[2], a = await app(), c = await chrome(); let bad = 0;
try { for (const [name, check] of Object.entries(PAGES)) { if (wanted && wanted !== name) continue; const p = await c.page(a.base); bad += await check(p, a, a.say); for (const e of p.errors) { bad++; a.say('  ✖ page error: ' + e.slice(0, 300)); } } }
catch (e) { bad++; a.say(String((e as Error).stack)); } finally { await c.close(); await a.close(); }
process.exit(bad ? 1 : 0);
