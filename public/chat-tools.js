// What a customer's own phone can do with this chat: larger text, a calendar entry, the door word on a big screen. All of it happens on the phone.
// chat.js is a plain script, so its names (state, send, extras…) can be used here directly.
import { checker } from './suspect.js';
import { calendar, notesFor, slotStart } from './handy.js';
import { aloud, copy, el as node, mine, panel, print, rows, save, toast } from './tools.js';

/** id | English | Hinglish | Hindi | Tamil. A line that starts with # is a group. */
const WORDS = `
# Easier to read | Padhna aasaan | पढ़ना आसान | எளிதாகப் படிக்க
big | Larger text | Bade akshar | बड़े अक्षर | பெரிய எழுத்து
sharp | Stronger contrast | Saaf dikhne wale rang | साफ़ दिखने वाले रंग | தெளிவான நிறங்கள்
dark | Dark screen | Dark screen | गहरे रंग की स्क्रीन | இருண்ட திரை
airy | More space between lines | Lines ke beech zyada jagah | लाइनों के बीच ज़्यादा जगह | வரிகளுக்கு இடையே அதிக இடம்
calm | No moving parts | Kuch hile nahi | कुछ हिले नहीं | அசைவுகள் வேண்டாம்
tap | Bigger buttons | Bade button | बड़े बटन | பெரிய பட்டன்கள்
hide | Blur the chat when others are near | Paas koi ho to chat dhundhli karein | पास कोई हो तो चैट धुँधली करें | அருகில் யாராவது இருந்தால் சாட்டை மங்கலாக்கு
# Listen and speak | Suniye aur boliye | सुनिए और बोलिए | கேட்க, பேச
hear | Read the last message aloud | Aakhri message sunaiye | आख़िरी मैसेज सुनाइए | கடைசிச் செய்தியை வாசி
hear_plan | Read my delivery plan aloud | Meri delivery ki jaankari sunaiye | मेरी डिलीवरी की जानकारी सुनाइए | என் டெலிவரி விவரத்தை வாசி
hush | Stop reading | Sunana band karein | सुनाना बंद करें | வாசிப்பதை நிறுத்து
speak | Speak instead of typing | Likhne ke bajay boliye | लिखने के बजाय बोलिए | எழுதாமல் பேசுங்கள்
ping | Sound when a message comes | Message aane par awaaz | मैसेज आने पर आवाज़ | செய்தி வரும்போது ஒலி
awake | Keep the screen on | Screen chalu rakhein | स्क्रीन चालू रखें | திரையை அணைக்காதே
# At the door | Darwaze par | दरवाज़े पर | கதவருகே
show_word | Show my door word big | Mera door word bada dikhaiye | मेरा डोर वर्ड बड़ा दिखाइए | என் கதவுச் சொல்லைப் பெரிதாகக் காட்டு
show_order | Show my order number big | Mera order number bada dikhaiye | मेरा ऑर्डर नंबर बड़ा दिखाइए | என் ஆர்டர் எண்ணைப் பெரிதாகக் காட்டு
cash | Which notes should I keep? | Kaunse note rakhoon? | कौन से नोट रखूँ? | எந்த நோட்டுகளை வைக்க வேண்டும்?
left | How long until it comes? | Aane mein kitna time hai? | आने में कितना समय है? | வர எவ்வளவு நேரம்?
suspect | Is this message a trick? | Yeh message dhokha to nahi? | यह मैसेज धोखा तो नहीं? | இந்தச் செய்தி மோசடியா?
check | Before I open the door | Darwaza kholne se pehle | दरवाज़ा खोलने से पहले | கதவைத் திறக்கும் முன்
my_code | Show the code of my door | Mere darwaze ka code dikhaiye | मेरे दरवाज़े का कोड दिखाइए | என் கதவின் குறியீட்டைக் காட்டு
# Keep and share | Rakhiye aur bhejiye | रखिए और भेजिए | சேமிக்க, பகிர
calendar | Add it to my calendar | Mere calendar mein jodiye | मेरे कैलेंडर में जोड़िए | என் காலெண்டரில் சேர்
home_card | Send a card to whoever is at home | Ghar par jo hai, use card bhejiye | घर पर जो है, उसे कार्ड भेजिए | வீட்டில் இருப்பவருக்கு அட்டை அனுப்பு
share | Send the plan to my family | Ghar walon ko jaankari bhejiye | घरवालों को जानकारी भेजिए | குடும்பத்தினருக்கு விவரத்தை அனுப்பு
copy_plan | Copy the plan | Jaankari copy karein | जानकारी कॉपी करें | விவரத்தை நகலெடு
copy_order | Copy my order number | Order number copy karein | ऑर्डर नंबर कॉपी करें | ஆர்டர் எண்ணை நகலெடு
print | Print a slip for the door | Darwaze ke liye parchi chhapiye | दरवाज़े के लिए पर्ची छापिए | கதவுக்கு ஒரு சீட்டை அச்சிடு
save | Save this chat | Yeh chat save karein | यह चैट सेव करें | இந்த சாட்டைச் சேமி
# Find in this chat | Is chat mein dhoondhiye | इस चैट में खोजिए | இந்த சாட்டில் தேட
find | Find a word | Koi shabd dhoondhiye | कोई शब्द खोजिए | ஒரு சொல்லைத் தேடு
plan | Go to what I agreed | Jo maine haan kaha, wahan jaiye | जिस पर मैंने हाँ कहा, वहाँ जाइए | நான் ஒப்புக்கொண்ட இடத்துக்குச் செல்
top | Go to the first message | Pehle message par jaiye | पहले मैसेज पर जाइए | முதல் செய்திக்குச் செல்
`;
const LANGS = ['en', 'hinglish', 'hi', 'ta'];
export const ITEMS = WORDS.trim().split('\n').map((line) => { const [id, ...names] = line.replace(/^# /, '#|').split('|').map((x) => x.trim()); return { id, name: Object.fromEntries(LANGS.map((l, i) => [l, names[i]])) }; });
/** What people need most, shown before the full list. */
const FIRST = ['home_card', 'suspect', 'show_word', 'cash', 'calendar', 'big'].map((id) => ITEMS.find((x) => x.id === id));
/** Short answers, in the customer's language. */
export const SAID = {
  title: ['My phone', 'Mera phone', 'मेरा फ़ोन', 'என் ஃபோன்'], on: ['On.', 'Chalu.', 'चालू।', 'ஆன்.'], off: ['Off.', 'Band.', 'बंद।', 'ஆஃப்.'], copied: ['Copied.', 'Copy ho gaya.', 'कॉपी हो गया।', 'நகலெடுக்கப்பட்டது.'], saved: ['Saved on your phone.', 'Aapke phone mein save ho gaya.', 'आपके फ़ोन में सेव हो गया।', 'உங்கள் ஃபோனில் சேமிக்கப்பட்டது.'],
  no_slot: ['No delivery time is booked yet.', 'Abhi delivery ka time tay nahi hua hai.', 'अभी डिलीवरी का समय तय नहीं हुआ है।', 'டெலிவரி நேரம் இன்னும் முடிவாகவில்லை.'], no_pin: ['You have not shown your door on the map yet.', 'Aapne abhi map par darwaza nahi dikhaya hai.', 'आपने अभी मैप पर दरवाज़ा नहीं दिखाया है।', 'நீங்கள் இன்னும் வரைபடத்தில் கதவைக் காட்டவில்லை.'], no_cash: ['It is paid online. Do not pay anything at the door.', 'Paise online diye ja chuke hain. Darwaze par kuch mat dijiye.', 'पैसे ऑनलाइन दिए जा चुके हैं। दरवाज़े पर कुछ मत दीजिए।', 'ஆன்லைனில் பணம் செலுத்தப்பட்டது. கதவருகே எதுவும் தர வேண்டாம்.'],
  see_card: ['See the card', 'Card dekhiye', 'कार्ड देखिए', 'அட்டையைப் பார்க்க'], send_card: ['Send it', 'Bhejiye', 'भेजिए', 'அனுப்பு'], card_text: ['A parcel is coming to our home. This card shows when, how much cash, and the word the courier must say first:', 'Ghar par parcel aa raha hai. Is card mein time, nakad aur woh shabd hai jo courier ko pehle bolna hai:', 'घर पर पार्सल आ रहा है। इस कार्ड में समय, नकद और वह शब्द है जो कूरियर को पहले बोलना है:', 'வீட்டிற்குப் பார்சல் வருகிறது. நேரம், பணம், கூரியர் முதலில் சொல்ல வேண்டிய சொல் இந்த அட்டையில் உள்ளன:'],
  card_about: ['For your mother, a neighbour or the guard. It shows the time, the cash and the door word, and changes by itself if you change the plan. They cannot see this chat or your address.', 'Maa, padosi ya guard ke liye. Ismein time, nakad aur door word hai, aur plan badalne par yeh khud badal jaata hai. Unhe yeh chat ya aapka address nahi dikhega.', 'माँ, पड़ोसी या गार्ड के लिए। इसमें समय, नकद और डोर वर्ड है, और प्लान बदलने पर यह ख़ुद बदल जाता है। उन्हें यह चैट या आपका पता नहीं दिखेगा।', 'அம்மா, அண்டை வீட்டார் அல்லது காவலருக்கு. நேரம், பணம், கதவுச் சொல் இதில் உள்ளன; திட்டம் மாறினால் இதுவும் தானாக மாறும். இந்த சாட்டோ உங்கள் முகவரியோ அவர்களுக்குத் தெரியாது.'],
  none: ['Not found.', 'Nahi mila.', 'नहीं मिला।', 'கிடைக்கவில்லை.'], cannot: ['This phone or browser cannot do that.', 'Yeh phone ya browser yeh nahi kar sakta.', 'यह फ़ोन या ब्राउज़र यह नहीं कर सकता।', 'இந்த ஃபோன் அல்லது பிரௌசரால் இதைச் செய்ய முடியாது.'], listening: ['Listening. Please speak now.', 'Sun rahe hain. Ab boliye.', 'सुन रहे हैं। अब बोलिए।', 'கேட்கிறேன். இப்போது பேசுங்கள்.'], check_text: ['Read it, then press Send.', 'Padh lijiye, phir Bhejiye dabaiye.', 'पढ़ लीजिए, फिर भेजिए दबाइए।', 'படித்துவிட்டு, அனுப்பு என்பதை அழுத்துங்கள்.'],
  courier_first: ['The courier must say this word first. Keep it covered until then.', 'Courier ko yeh shabd pehle bolna hai. Tab tak ise chhupa kar rakhiye.', 'कूरियर को यह शब्द पहले बोलना है। तब तक इसे छिपाकर रखिए।', 'கூரியர்தான் முதலில் இந்தச் சொல்லைச் சொல்ல வேண்டும். அதுவரை மறைத்து வையுங்கள்.'], exact: ['Exact money', 'Poore paise', 'पूरे पैसे', 'சரியான தொகை'], total: ['Total', 'Kul', 'कुल', 'மொத்தம்'],
  check_1: ['Ask the courier for your door word before you open.', 'Kholne se pehle courier se door word poochiye.', 'खोलने से पहले कूरियर से डोर वर्ड पूछिए।', 'திறக்கும் முன் கூரியரிடம் கதவுச் சொல்லைக் கேளுங்கள்.'], check_2: ['Compare the order number on the parcel with yours.', 'Parcel par likha order number apne number se milaiye.', 'पार्सल पर लिखा ऑर्डर नंबर अपने नंबर से मिलाइए।', 'பார்சலில் உள்ள ஆர்டர் எண்ணை உங்கள் எண்ணுடன் ஒப்பிடுங்கள்.'], check_3: ['Pay only the amount shown in this chat.', 'Sirf utne hi paise dijiye jitne is chat mein likhe hain.', 'सिर्फ़ उतने ही पैसे दीजिए जितने इस चैट में लिखे हैं।', 'இந்த சாட்டில் உள்ள தொகையை மட்டும் கொடுங்கள்.'], check_4: ['Never share a bank code or an OTP to receive money back.', 'Paise wapas paane ke liye kabhi bank code ya OTP mat dijiye.', 'पैसे वापस पाने के लिए कभी बैंक कोड या OTP मत दीजिए।', 'பணத்தைத் திரும்பப் பெற வங்கிக் குறியீடோ OTP-யோ ஒருபோதும் தர வேண்டாம்.'],
  order: ['Order', 'Order', 'ऑर्डर', 'ஆர்டர்'], when: ['Delivery', 'Delivery', 'डिलीवरी', 'டெலிவரி'], pay: ['Pay in cash', 'Nakad dena hai', 'नकद देना है', 'ரொக்கமாகத் தர வேண்டியது'], paid: ['Already paid', 'Paise diye ja chuke hain', 'पैसे दिए जा चुके हैं', 'ஏற்கெனவே செலுத்தப்பட்டது'], word: ['The courier says first', 'Courier pehle bolega', 'कूरियर पहले बोलेगा', 'கூரியர் முதலில் சொல்வார்'], now: ['It is time now.', 'Ab time ho gaya hai.', 'अब समय हो गया है।', 'இப்போது நேரம் ஆகிவிட்டது.'], usual: ['Hours are approximate.', 'Time andaazan hai.', 'समय अनुमान से है।', 'நேரம் தோராயமானது.'],
};

if (typeof document !== 'undefined') {
  const on = {}, L = () => LANGS.indexOf(state.lang), say = (k) => SAID[k][L()], fail = (k) => { throw new Error(say(k)); }, SPOKEN = { en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' };
  const dayText = (b) => `${new Date(b.date).toLocaleDateString(LOCALE[state.lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${CARD[state.lang][b.slot]}`, code = () => /\b[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,3}\b/.exec(state.notes ?? '')?.[0];
  const plan = () => { const b = state.booking ?? fail('no_slot'), o = state.order; return [[say('order'), `${o.item}, ${o.awb}`], [say('when'), dayText(b)], o.cod ? [say('pay'), `₹${o.amount}`] : [say('paid'), `₹${o.amount}`], ...(state.doorWord ? [[say('word'), state.doorWord]] : [])]; }, planText = () => plan().map((x) => x.join(': ')).join('\n');
  const name = (id) => ITEMS.find((x) => x.id === id).name[state.lang], show = (id, text, note) => { panel(name(id), node('div', 'huge', text), note ? node('p', '', note) : null); };
  const from = (t) => (t ? (t.scrollIntoView({ block: 'center', behavior: on.calm ? 'auto' : 'smooth' }), '') : fail('none')), bubbles = () => [...document.querySelectorAll('#log .m')];
  const beep = () => { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 740; g.gain.setValueAtTime(0.1, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.4); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.4); o.onended = () => a.close(); navigator.vibrate?.(60); };
  let lock = null; const stayOn = async () => { if (on.awake && !document.hidden) lock = await navigator.wakeLock.request('screen').catch(() => null); }; document.addEventListener('visibilitychange', stayOn);
  const look = (c) => (x) => { document.body.classList.toggle('t-' + c, x); };
  const flip = { ...Object.fromEntries(['big', 'sharp', 'dark', 'airy', 'calm', 'tap', 'hide'].map((c) => [c, look(c)])), ping: (x) => { if (x) beep(); }, awake: async (x) => { if (!x) { await lock?.release(); lock = null; return; } if (!navigator.wakeLock) fail('cannot'); lock = await navigator.wakeLock.request('screen').catch(() => fail('cannot')); } };
  const run = {
    hear: () => aloud(state.messages.findLast((m) => m.from !== 'customer').text, SPOKEN[state.lang]) && '', hear_plan: () => aloud(plan().map((x) => x.join(', ')), SPOKEN[state.lang]) && '', hush: () => { speechSynthesis.cancel(); return say('off'); },
    speak: async () => { if (!Recognition) fail('cannot'); toast(say('listening')); const t = await listen(); if (!t) fail('none'); $('t').value = t; $('t').focus(); return say('check_text'); },
    show_word: () => show('show_word', state.doorWord ?? fail('no_slot'), say('courier_first')), show_order: () => show('show_order', state.order.awb), my_code: () => show('my_code', code() ?? fail('no_pin')),
    cash: () => { const o = state.order; if (!o.cod) fail('no_cash'); panel(name('cash'), rows([...notesFor(o.amount).map(([n, k]) => [`₹${n}`, `× ${k}`]), [say('total'), `₹${o.amount}`]]), state.change ? node('p', '', `${CARD[state.lang].pay}: ₹${state.change.pay} → ₹${state.change.back}`) : null); },
    left: () => { const b = state.booking ?? fail('no_slot'), ms = slotStart(b.date, b.slot) - Date.now(), h = ms / 3600e3; show('left', ms <= 0 ? say('now') : new Intl.RelativeTimeFormat(LOCALE[state.lang]).format(...(h < 36 ? [Math.max(1, Math.round(h)), 'hour'] : [Math.round(h / 24), 'day'])), `${dayText(b)}. ${say('usual')}`); },
    suspect: () => { panel(name('suspect'), checker(state.lang)); },
    home_card: async () => {
      if (!state.booking) fail('no_slot'); const url = location.origin + (await req('/home', {})).url, open = node('a', 'huge-link', say('see_card')), send = node('button', 'primary', say('send_card')); open.href = url; open.target = '_blank'; send.type = 'button';
      send.onclick = async () => { try { if (!navigator.share) throw new Error(); await navigator.share({ text: say('card_text'), url }); } catch (e) { if (e.name !== 'AbortError') { await copy(`${say('card_text')} ${url}`); toast(say('copied')); } } }; panel(name('home_card'), node('p', '', say('card_about')), node('div', 'send-row', send, open));
    },
    check: () => { panel(name('check'), node('ol', '', ...[1, 2, 3, 4].map((i) => node('li', '', say('check_' + i))))); },
    calendar: () => { const b = state.booking ?? fail('no_slot'); save(`delivery-${state.order.awb}.ics`, calendar({ id: state.order.awb, title: `${say('when')}: ${state.order.item}`, note: planText(), ...b }), 'text/calendar'); return say('saved'); },
    share: async () => { const text = planText(); if (!navigator.share) { await copy(text); return say('copied'); } try { await navigator.share({ text }); } catch (e) { if (e.name !== 'AbortError') { await copy(text); return say('copied'); } } return ''; },
    copy_plan: async () => { await copy(planText()); return say('copied'); }, copy_order: async () => { await copy(state.order.awb); return say('copied'); }, print: () => { print(state.brand, rows(plan()), node('ol', '', ...[1, 2, 3, 4].map((i) => node('li', '', say('check_' + i))))); return ''; },
    save: () => { save(`chat-${state.order.awb}.txt`, state.messages.map((m) => `${new Date(m.at).toLocaleString(LOCALE[state.lang])}  ${m.from === 'customer' ? '>' : state.brand}: ${m.text}`).join('\n\n') + '\n'); return say('saved'); },
    find: () => { const f = node('form', 'ask'), i = node('input', 'wide'), b = node('button', 'primary', '→'); i.type = 'search'; i.setAttribute('aria-label', name('find')); f.append(i, b); const d = panel(name('find'), f); i.focus(); f.onsubmit = (e) => { e.preventDefault(); const t = i.value.trim().toLowerCase(), hits = t ? bubbles().filter((m) => m.textContent.toLowerCase().includes(t)) : []; d.close(); for (const m of bubbles()) m.style.outline = hits.includes(m) ? '3px solid #ffb547' : ''; if (hits[0]) hits.at(-1).scrollIntoView({ block: 'center' }); toast(hits.length ? `${hits.length} ✓` : say('none')); }; },
    plan: () => from(bubbles().findLast((m) => m.querySelector('.facts'))), top: () => { $('log').scrollTo({ top: 0, behavior: on.calm ? 'auto' : 'smooth' }); },
  };
  const turn = async (id, x) => { await flip[id](x); on[id] = x; mine.set('chat:' + id, x || null); };
  async function go(id) { if ($('sheet').open) $('sheet').close(); try { let said; if (flip[id]) { await turn(id, !on[id]); said = say(on[id] ? 'on' : 'off'); } else said = await run[id](); if (said) toast(said); return said ?? ''; } catch (e) { toast(e.message); return 'Error: ' + e.message; } }
  extras = {
    go,
    title: (l) => SAID.title[LANGS.indexOf(l)],
    items(l, q, whole) {
      const out = []; let head = '', used = true;
      for (const x of q || whole ? ITEMS : FIRST) {
        if (x.id === '#') { head = x.name[l]; used = false; continue; } if (q && !`${x.name[l]} ${head}`.toLowerCase().includes(q)) continue; if (!used) { out.push(node('h3', '', head)); used = true; }
        const b = node('button', '', x.name[l]); b.type = 'button'; b.dataset.id = x.id; if (flip[x.id]) b.setAttribute('aria-pressed', String(!!on[x.id])); b.onclick = () => go(x.id); out.push(b);
      }
      return out;
    },
    arrived: () => { if (on.ping) beep(); },
  };
  for (const id of Object.keys(flip)) if (mine.get('chat:' + id)) turn(id, true).catch(() => {});
  (window.ndrTools ??= {}).chat = { go, list: ITEMS.filter((x) => x.id !== '#'), is: (id) => !!on[id], has: (id) => !!(run[id] || flip[id]) };
}
