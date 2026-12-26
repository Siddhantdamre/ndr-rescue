// The same check as in the chat, for anybody who got a strange message.
import { checker, SUSPECT } from './suspect.js';
const pick = document.getElementById('lang'), box = document.getElementById('box'), code = { en: 'en', hinglish: 'hi-Latn', hi: 'hi', ta: 'ta' };
const draw = () => { const old = box.querySelector('textarea')?.value ?? '', h = document.createElement('h1'), f = checker(pick.value); h.textContent = SUSPECT[pick.value].title; document.documentElement.lang = code[pick.value]; f.querySelector('textarea').value = old; box.replaceChildren(h, f); if (old) f.requestSubmit(); };
const own = navigator.language.slice(0, 2); if (own === 'hi' || own === 'ta') pick.value = own; pick.onchange = draw; draw();
