// One panel of tools, shared by the desk, the world map and the street. A page hands in a list (see handy.js, table) and one function for each id:
// run[id]() does something and may return a line to show; flip[id](on) switches something, and the choice is remembered in this browser.
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
export { el };

/** What this browser remembers for the person using it. Nothing here is sent anywhere. */
export const mine = {
  get(key, other = null) { try { return JSON.parse(localStorage.getItem('ndr:' + key)) ?? other; } catch { return other; } },
  set(key, value) { try { if (value === null) localStorage.removeItem('ndr:' + key); else localStorage.setItem('ndr:' + key, JSON.stringify(value)); return true; } catch { return false; } },
};
let quiet = 0;
export function toast(text) { let t = document.getElementById('toast'); if (!t) { t = el('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } const inside = [...document.querySelectorAll('dialog[open]')].at(-1); (inside ?? document.body).append(t); t.textContent = text; t.hidden = false; clearTimeout(quiet); quiet = setTimeout(() => { t.hidden = true; }, 4200); }
export async function copy(text, said = 'Copied.') { try { await navigator.clipboard.writeText(text); return said; } catch { panel('Copy this', el('textarea', 'wide', text)); const t = document.querySelector('#tool-panel textarea'); t.select(); return 'This browser would not copy by itself. The text is selected; press Ctrl+C.'; } }
export function save(name, data, type = 'text/plain') { const a = el('a'), url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' })); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000); return `Saved as ${name}.`; }
/** Prints only what is handed in, not the page around it. */
export function print(title, ...kids) { document.getElementById('paper')?.remove(); const p = el('section', '', el('h1', '', title), ...kids); p.id = 'paper'; document.body.append(p); window.print(); return 'Sent to the printer window.'; }
/** A window for an answer. */
export function panel(title, ...kids) {
  let d = document.getElementById('tool-panel'); if (!d) { d = el('dialog', 'toolbox small'); d.id = 'tool-panel'; d.setAttribute('aria-labelledby', 'tool-title'); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); document.body.append(d); }
  const shut = el('button', 'shut', '×'), h = el('h2', '', title); h.id = 'tool-title'; shut.type = 'button'; shut.setAttribute('aria-label', 'Close'); shut.onclick = () => d.close();
  d.replaceChildren(el('div', 'top', h, shut), el('div', 'inside', ...kids)); if (!d.open) d.showModal(); return d;
}
export const rows = (list) => el('table', '', el('tbody', '', ...list.map((r) => el('tr', '', ...r.map((c, i) => el(i ? 'td' : 'th', '', c instanceof Node ? c : String(c)))))));
/** Asks for one line or a longer text. Gives null when the person closes it. The close event of an earlier panel can arrive late, so it is ignored while this question is open. */
export function ask(title, value = '', { long = false, button = 'Save', hint = '' } = {}) {
  return new Promise((ok) => {
    const box = el(long ? 'textarea' : 'input', 'wide'); box.value = value; box.maxLength = 2000; box.setAttribute('aria-label', title); const f = el('form', 'ask', hint ? el('p', '', hint) : null, box, el('button', 'primary', button)), d = panel(title, f); let answer = null;
    f.onsubmit = (e) => { e.preventDefault(); answer = box.value; d.close(); }; const shut = () => { if (d.open && f.isConnected) return; d.removeEventListener('close', shut); ok(answer); }; d.addEventListener('close', shut); box.focus(); box.select();
  });
}
export const full = async () => { if (document.fullscreenElement) { await document.exitFullscreen(); return 'Back to the window.'; } await document.documentElement.requestFullscreen(); return 'Full screen. Press Esc to leave.'; };
let voice = 0;
/** Reads text aloud in the nearest voice the computer has. */
export function aloud(lines, lang = 'en-IN') { if (!window.speechSynthesis) throw new Error('This browser cannot read aloud.'); speechSynthesis.cancel(); const mineNow = ++voice; for (const t of [lines].flat()) { const u = new SpeechSynthesisUtterance(t.replace(/https?:\S+/g, '').replace(/[^\p{L}\p{M}\p{N}\p{P}\s₹]/gu, '')); u.lang = lang; const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith(lang.slice(0, 2))); if (v) u.voice = v; if (mineNow === voice) speechSynthesis.speak(u); } return 'Reading aloud. Choose it again to start over.'; }

export function toolbox({ page, list, top = [], run, flip = {}, title = 'Tools', button, ready = () => true }) {
  const state = {}, d = el('dialog', 'toolbox'), find = el('input'), box = el('div', 'inside'), shut = el('button', 'shut', '×'); d.id = 'toolbox'; d.setAttribute('aria-label', title);
  find.type = 'search'; find.placeholder = 'What do you want to do?'; find.setAttribute('aria-label', 'Search the tools'); shut.type = 'button'; shut.setAttribute('aria-label', 'Close'); shut.onclick = () => d.close(); d.append(el('div', 'top', find, shut), box); document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  async function go(id) {
    if (d.open) d.close();
    try {
      const used = mine.get('used:' + page) ?? {}; used[id] = (used[id] ?? 0) + 1; mine.set('used:' + page, used);
      let said; if (flip[id]) { const on = !state[id]; said = await flip[id](on); state[id] = on; mine.set(`${page}:${id}`, on || null); said ??= `${list.find((x) => x.id === id).name}: ${on ? 'on' : 'off'}.`; } else said = await run[id]();
      if (said) toast(said); return said ?? '';
    } catch (e) { const said = e?.message || 'That did not work.'; toast(said); return 'Error: ' + said; }
  }
  let all = false; // the few that matter first; everything else is one tap or a search away
  function draw() {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean), out = []; let group = '';
    // Learned from use, kept in this browser: what this person opens most comes first.
    const used = mine.get('used:' + page) ?? {}, most = words.length ? [] : list.filter((x) => used[x.id] > 1).sort((a, b) => used[b.id] - used[a.id]).slice(0, 5).map((x) => ({ ...x, group: 'You use these most' })), few = !words.length && !all && top.length, first = top.map((id) => list.find((x) => x.id === id)).filter((x) => !most.some((m) => m.id === x.id)).map((x) => ({ ...x, group: 'Start here' }));
    for (const x of [...most, ...(few ? first : list)]) {
      if (!words.every((w) => `${x.name} ${x.note} ${x.group}`.toLowerCase().includes(w))) continue; if (x.group !== group) out.push(el('h3', '', group = x.group));
      const b = el('button', 'tool', el('b', '', x.name), x.key ? el('kbd', '', x.key === ' ' ? 'Space' : x.key) : null, el('small', '', x.note)); b.type = 'button'; b.dataset.id = x.id; if (flip[x.id]) b.setAttribute('aria-pressed', String(!!state[x.id])); b.onclick = () => go(x.id); out.push(b);
    }
    if (few) { const b = el('button', 'more', `Show all ${list.length} tools`); b.type = 'button'; b.onclick = () => { all = true; draw(); box.querySelector('.tool')?.focus({ preventScroll: true }); }; out.push(b); }
    box.replaceChildren(...(out.length ? out : [el('p', '', 'No tool matches. Try another word.')])); box.scrollTop = 0;
  }
  const open = () => { if (!ready()) return; find.value = ''; all = false; draw(); d.showModal(); find.focus(); };
  find.oninput = draw; find.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); box.querySelector('.tool')?.click(); } if (e.key === 'ArrowDown') { e.preventDefault(); box.querySelector('.tool')?.focus(); } };
  box.onkeydown = (e) => { const all = [...box.querySelectorAll('.tool')], i = all.indexOf(document.activeElement); if (i < 0 || !['ArrowDown', 'ArrowUp'].includes(e.key)) return; e.preventDefault(); if (e.key === 'ArrowUp' && !i) find.focus(); else all[Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))].focus(); };
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (d.open) d.close(); else if (!document.querySelector('dialog[open]')) open(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !ready() || document.querySelector('dialog[open]') || e.target.closest?.('input,select,textarea,iframe,[contenteditable]')) return;
    const x = list.find((t) => t.key && t.key.toLowerCase() === e.key.toLowerCase()); if (x) { e.preventDefault(); go(x.id); }
  });
  if (button) button.onclick = open;
  // Choices about how the page looks come back the next time it opens.
  for (const id of Object.keys(flip)) if (mine.get(`${page}:${id}`)) Promise.resolve().then(() => flip[id](true)).then(() => { state[id] = true; }).catch(() => mine.set(`${page}:${id}`, null));
  const api = { go, open, list, is: (id) => !!state[id], has: (id) => !!(run[id] || flip[id]) }; (window.ndrTools ??= {})[page] = api; return api;
}
export const keys = (list) => { panel('Keyboard shortcuts', rows([['Ctrl + K', 'Open the tools'], ...list.filter((x) => x.key).map((x) => [el('kbd', '', x.key === ' ' ? 'Space' : x.key), x.name])])); };
