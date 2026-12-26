import type { Page } from './chrome.ts';
import { evening } from '../mock-tms.ts';
import { every } from './chrome.ts';

const panel = "(document.getElementById('tool-panel')?.innerText ?? '')", clip = "(await navigator.clipboard.readText()).replaceAll('\\r', '')", style = (sel: string, what: string) => `getComputedStyle(document.querySelector('${sel}')).${what}`;
const CHECKS: Record<string, string | [string, string]> = {
  big: `Number(${style('.app', 'zoom')}) > 1.1`, sharp: `${style('.m', 'borderTopWidth')} !== '0px'`, dark: `${style('.app', 'filter')}.includes('invert')`, airy: `parseFloat(${style('.m', 'letterSpacing')}) > 0`, calm: ["document.querySelector('.m').classList.add('new')", `${style('.m.new', 'animationName')} === 'none'`], tap: `parseFloat(${style('#more', 'width')}) === 60`, hide: `${style('.m', 'filter')}.includes('blur')`,
  hear: "did.say.length === 1 && did.say[0][1].length > 20", hear_plan: "did.say.length >= 3 && did.say.some((x) => x[1].includes(state.order.awb))", hush: 'said', speak: ["Recognition.prototype.start = function () { setTimeout(() => this.onresult({ results: [[{ transcript: 'kal subah' }]] }), 20); }", "said && document.getElementById('t').value === 'kal subah'"], ping: "ndrTools.chat.is('ping')", awake: "ndrTools.chat.is('awake')",
  suspect: ["setTimeout(() => { const i = document.querySelector('#tool-panel textarea'); i.value = 'Pay Rs 25 for redelivery http://x.top/a'; i.form.requestSubmit(); }, 300)", "document.querySelector('#tool-panel .found')?.dataset.verdict === 'trick'"], home_card: "/\\/h\\//.test(document.querySelector('#tool-panel a')?.href)",
  show_word: `${panel}.includes(state.doorWord)`, show_order: `${panel}.includes(state.order.awb)`, cash: `${panel}.includes('₹' + state.order.amount) && ${panel}.includes('×')`, left: `/\\d|\\p{L}/u.test(${panel}) && document.querySelector('#tool-panel .huge').textContent.length > 3`, check: "document.querySelectorAll('#tool-panel li').length === 4", my_code: `/[2-9CFGHJMPQRVWX]{8}\\+/.test(${panel})`,
  calendar: "did.file[0]?.text.startsWith('BEGIN:VCALENDAR') && did.file[0].text.includes(state.booking.date.replaceAll('-', ''))", share: ["window.__shared = ''; navigator.share = async (x) => { __shared = x.text; }", '__shared.includes(state.doorWord)'], copy_plan: `said && ${clip}.includes(state.order.awb) && ${clip}.includes(state.doorWord)`, copy_order: `said && ${clip} === state.order.awb`, print: 'did.print[0]?.includes(state.order.awb)', save: 'did.file[0]?.text.split("\\n\\n").length >= state.messages.length',
  find: `(() => { const f = document.querySelector('#tool-panel[open] form'); if (f) { f.querySelector('input').value = state.order.awb; f.requestSubmit(); return false; } return [...document.querySelectorAll('.m')].some((m) => m.style.outline); })()`, plan: ["$('log').scrollTop = 0", "$('log').scrollTop > 0"], top: ["$('log').scrollTop = 1e6", "$('log').scrollTop === 0"],
};
export async function chat(page: Page, a: { tms: any; svc: any }, say: (t: string) => void) {
  const TALK: Record<string, string[]> = { en: ['My door is at 18.994100, 72.826900', evening.en, 'yes'], hinglish: ['Mera darwaza yahan hai: 18.994100, 72.826900', evening.hinglish, 'haan'], hi: ['मेरा दरवाज़ा यहाँ है: 18.994100, 72.826900', evening.hi, 'हाँ'], ta: ['என் கதவு இங்கே: 18.994100, 72.826900', evening.ta, 'ஆம்'] }; let bad = 0;
  for (const [lang, texts] of Object.entries(TALK)) {
    const awb = a.tms.add('CUSTOMER_NOT_REACHABLE', lang), c = await a.svc.startEval(awb, 'k'); Object.assign(a.svc.agent.shipmentOf(c).address, { city: 'Mumbai', pincode: '400013' }); for (const t of texts) await a.svc.agent.receive(c.id, t);
    await page.go('/c/' + c.token, [390, 800]); await page.until('!!window.ndrTools?.chat && !!state?.booking');
    bad += await every(page, 'chat', CHECKS, (t) => say(t.replace(/^chat/, `chat in ${lang}`)), "for (const x of ndrTools.chat.list) if (ndrTools.chat.is(x.id)) await ndrTools.chat.go(x.id)");
  }
  // The sheet lists all three kinds, and a tap on a wish sends it.
  await page.run("document.getElementById('more').click(); return 1"); await page.until("document.querySelectorAll('#tabs button').length === 3 && document.querySelectorAll('#list button').length === 10"); await page.run("document.querySelector('#list .more').click(); return 1"); await page.until("document.querySelectorAll('#list button').length > 100"); const n = await page.run<number>("document.querySelectorAll('#tabs button')[2].click(); document.querySelector('#list .more').click(); return document.querySelectorAll('#list button').length");
  if (n !== Object.keys(CHECKS).length) { bad++; say(`  ✖ the phone tab shows ${n} tools`); } return bad;
}
