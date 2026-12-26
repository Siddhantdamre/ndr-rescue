import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { evening } from '../mock-tms.ts';
import { wait, type app, type Page } from './chrome.ts';

/** Instant updates and the chat inside a shop's page, as people meet them. A picture of each page goes to LIVE_SHOTS when that is set. */
export async function live(p: Page, a: Awaited<ReturnType<typeof app>>, say: (t: string) => void) {
  const bad: string[] = [], step = async (name: string, job: () => Promise<void>) => { try { await job(); } catch (e) { bad.push(`${name}: ${(e as Error).message.slice(0, 200)}`); } }, open = async (lang: string, text?: string) => { const c = await a.svc.startDemo('CUSTOMER_NOT_REACHABLE', lang, 'Asha Rao'); if (text) await a.svc.agent.receive(c.id, text); return c; };
  const picture = async (name: string) => { if (process.env.LIVE_SHOTS) (await import('node:fs')).writeFileSync(`${process.env.LIVE_SHOTS}/${name}.png`, await p.shot()); };
  const rain = (on: boolean) => { for (const x of (a.svc.outside as unknown as { areas: Map<string, { at: number; hours: Map<string, unknown> }> }).areas.values()) { x.at = Date.now(); x.hours.clear(); if (on) for (let d = 0; d < 5; d++) for (let h = 0; h < 24; h++) x.hours.set(`${new Date(Date.now() + 19_800_000 + d * 86_400_000).toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}`, { rain: 9, code: 65, gust: 20, temp: 24, sight: 4000 }); } a.svc.outside.onNews(); };
  await step('a message from the desk shows at once', async () => {
    const c = await open('en', evening.en); await p.go(`/c/${c.token}`, [390, 780]); await p.until('line.on && !!state'); await a.svc.agent.take(c, 'ops'); await wait(300);
    const from = Date.now(); await a.svc.agent.humanSay(c, 'Your parcel is at the hub.'); await p.until(`document.getElementById('log').textContent.includes('at the hub')`, 1500); if (Date.now() - from > 1200) throw new Error('slow');
  });
  await step('without the line the page asks by itself', async () => { const c = await open('en', evening.en); await p.go(`/c/${c.token}`, [390, 780]); await p.until('!!state'); await p.run('line.close(); return 1'); await a.svc.agent.receive(c.id, 'yes'); await p.until(`state.status === 'resolved'`, 6000); });
  await step('live weather appears on an open chat, in the customer’s language', async () => {
    for (const [lang, word] of [['en', 'Heavy rain'], ['hi', 'तेज़ बारिश'], ['ta', 'கனமழை'], ['hinglish', 'tez baarish']] as const) {
      const c = await open(lang, evening[lang]); await p.go(`/c/${c.token}`, [375, 740]); await p.until('line.on && !!state'); rain(true); await p.until(`document.querySelector('#order .sky')?.textContent.includes(${JSON.stringify(word)})`, 2000); await picture('chat-' + lang);
      if (await p.run('document.documentElement.scrollWidth > innerWidth')) throw new Error(lang + ' is wider than the screen'); rain(false); await p.until(`!document.querySelector('#order .sky')`, 2000);
    }
  });
  await step('the desk shows what happens, and what may get in the way', async () => {
    const c = await open('en', evening.en); await a.svc.agent.receive(c.id, 'yes'); await p.go('/ops'); await p.run(`await api('login', ${JSON.stringify({ user: a.config.opsUser, password: a.config.opsPassword })}); await start(true); return 1`); await p.until('line.on');
    a.svc.outside.alerts = [{ id: '1', city: 'Jaipur', event: 'Dense Fog', severity: 'Severe', text: 'Dense fog over Jaipur.', by: 'Rajasthan-SDMA', until: new Date(Date.now() + 3600_000).toISOString(), url: 'https://sachet.ndma.gov.in/' }]; rain(true);
    await p.until(`document.querySelectorAll('.live .sky li').length >= 2 && document.querySelectorAll('.live .now li').length > 0`, 3000); await picture('desk');
    const n = a.svc.store.all('conversation').length; await open('en'); await p.until(`latest.contacted === ${n + 1}`, 2500); await p.go('/ops', [375, 800]); await p.until(`document.querySelectorAll('.live .now li').length > 0`); await picture('desk-phone'); if (await p.run('document.documentElement.scrollWidth > innerWidth')) throw new Error('wider than the phone');
    await p.run(`document.querySelector('.live .now button').click(); return 1`); await p.until('!!current && !!chatNow'); a.svc.outside.alerts = []; rain(false);
  });
  await step('one line puts the chat into another site', async () => {
    const c = await open('en'), room = 'chat:' + c.id, shop = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><title>Shop</title><body style="font:16px serif"><h1>Some other shop</h1><script src="${a.base}/widget.js" data-chat="${a.base}/c/${c.token}" async></script>`); }).listen(0, 'localhost'); await new Promise((r) => shop.once('listening', r));
    try {
      const root = `document.getElementById('delivery-chat').shadowRoot`; await p.go(`http://localhost:${(shop.address() as AddressInfo).port}/`, [1100, 760]); await p.until(`!!${root}`); await p.run(`${root}.getElementById('open').click(); return 1`);
      const inside = () => (a.svc.hub as unknown as { rooms: Map<string, unknown> }).rooms.has(room); for (let i = 0; i < 100 && !inside(); i++) await wait(100); if (!inside()) throw new Error('the chat did not start inside the other site'); await wait(400); await picture('other-site');
      await p.run(`${root}.getElementById('open').click(); return 1`); await a.svc.agent.receive(c.id, evening.en); await p.until(`${root}.getElementById('open').classList.contains('new')`, 3000);
    } finally { shop.closeAllConnections(); shop.close(); }
  });
  await step('the sample shop', async () => { for (const size of [[1100, 760], [375, 740]] as [number, number][]) { await p.go('/shop', size); await p.run(`document.getElementById('fix').click(); return 1`); await p.until(`document.getElementById('delivery-chat')?.shadowRoot.querySelector('iframe')?.contentDocument?.querySelectorAll('.m').length > 0`); await wait(300); await picture('shop-' + size[0]); if (await p.run('document.documentElement.scrollWidth > innerWidth')) throw new Error('wider than the screen'); } });
  say(`live: ${6 - bad.length} of 6 checks passed`); for (const b of bad) say('  ✖ ' + b); return bad.length;
}
