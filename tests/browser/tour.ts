import { writeFileSync } from 'node:fs';
import type { Page } from './chrome.ts';
import { wait } from './chrome.ts';

/** Follows the guided tour the way a first-time visitor would, pressing only the buttons on its card, on a laptop and on a phone. */
export async function tour(page: Page, a: { tms: any; svc: any; config: any; base: string }, say: (t: string) => void) {
  let bad = 0; const fail = (t: string) => { bad++; say('  ✖ ' + t); }, shots = process.env.SHOTS;
  for (const [name, size] of [['laptop', [1280, 800]], ['phone', [375, 812]]] as [string, [number, number]][]) {
    if (process.argv[3] && process.argv[3] !== name) continue;
    const card = "document.querySelector('.tour-card')", step = "(ndrTour.at() + ' ' + document.querySelector('.tour-card h2')?.textContent)"; let steps = 0;
    const quick = name === 'phone'; // this visitor presses every button the moment it appears
    const walk = async (last: string) => {
      for (;;) {
        await wait(quick ? 0 : 900); const at = await page.run<string>(step), box = await page.run<number[]>(`const r = ${card}.getBoundingClientRect(); return [r.left, r.top, innerWidth - r.right, innerHeight - r.bottom]`); steps++;
        if (box.some((x) => x < 0)) fail(`${name}: the card leaves the screen at "${at}": ${box.map(Math.round)}`);
        // The ring must surround what the step talks about. Compared after its short glide.
        await page.until(`return (() => { const s = ndrTour.steps[ndrTour.at()].at, e = typeof s === 'function' ? s() : s && document.querySelector(s), g = document.querySelector('.tour-ring'); if (!e || !e.getClientRects().length) return true; const a = e.getBoundingClientRect(), b = g.getBoundingClientRect(); return Math.abs((Math.max(4, a.left - 6)) - b.left) < 3 && Math.abs(Math.max(4, a.top - 6) - b.top) < 3; })()`, 30000).catch(() => fail(`${name}: the ring misses its target at "${at}"`));
        if (shots) writeFileSync(`${shots}/${name}-${String(steps).padStart(2, '0')}.png`, await page.shot());
        if (at.includes(last)) return;
        const acts = await page.run<boolean>(`!!ndrTour.steps[ndrTour.at()].act && !!ndrTour.steps[ndrTour.at()].until`);
        await page.run(`const b = ${card}.querySelector('button.primary'); if (!b) throw new Error('No button to press'); b.click(); return 1`);
        try { await page.until(`${step} !== ${JSON.stringify(at)}`, acts ? 40000 : 6000); if (acts) await wait(300); } catch (e) { if (acts) throw e; await page.run(`[...${card}.querySelectorAll('.tour-go button')].at(-1).click(); return 1`); await page.until(`${step} !== ${JSON.stringify(at)}`, 9000); }
      }
    };
    try {
      await page.go('/', size); await page.until("!!window.ndrTour && document.body.classList.contains('ready')", 40000);
      if (name === 'laptop' && !await page.run("!!document.querySelector('.tour-offer')")) fail('a first-time visitor is not offered the tour'); await page.run("document.getElementById('tour').click(); return 1");
      const before = a.tms.writes.length; await walk('Now see it from the desk'); const wrote = a.tms.writes.slice(before); if (wrote.length !== 1 || wrote[0].body.slot !== 'evening') fail(`${name}: expected one evening booking, got ${JSON.stringify(wrote.map((w: any) => w.action))}`);
      // The published test login of this project, on this computer only.
      await page.run(`await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ user: a.config.opsUser, password: a.config.opsPassword }))} }); return 1`);
      await page.go('/ops', size); await page.until("window.ndrTour?.at() === 1", 15000); await page.until(`chatNow?.shipment.awb === ${JSON.stringify(wrote[0]?.awb)}`, 9000);
      await walk('Last stop'); await page.go('/earth', size); await page.until('window.ndrTour?.at() === 0', 40000); await walk('That is the whole journey');
      await page.run(`[...${card}.querySelectorAll('.tour-go button')].at(-1).click(); return 1`); if (!await page.run(`${card}.hidden && ndrTour.at() < 0`)) fail(`${name}: the tour does not end`);
      await page.go('/', size); await page.until('!!window.ndrTour', 40000); if (await page.run("ndrTour.at() >= 0 || !!document.querySelector('.tour-offer')")) fail(`${name}: the tour comes back by itself`);
      say(`tour on a ${name}: ${steps} steps from failed delivery to world map`);
    } catch (e) { fail(`${name}: ${(e as Error).message.slice(0, 260)} | at ${await page.run(step).catch(() => '?')}`); }
  }
  return bad;
}
