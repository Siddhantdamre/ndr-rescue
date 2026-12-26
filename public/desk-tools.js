// The desk's tools. ops.js is a plain script, so its names (current, view, api, hooks, chatNow, rowsNow…) can be used here directly.
import { deskTour, learned, monthly } from './tour.js';
import { cover, csv, table, tally } from './handy.js';
import { aloud, ask, copy, el, full, keys, mine, panel, print, rows, save, toast, toolbox } from './tools.js';

export const LIST = table(`
# Move through the work
next | Next conversation | Opens the one below in the list | J
prev | Previous conversation | Opens the one above in the list | K
longest | Longest waiting customer | Opens whoever has waited most for a person | N
stranger | Somebody is at the door now | Opens a customer who says a stranger is at the door | D
last | Back to the one before | Switches between the last two conversations | B
search | Search | Puts the cursor in the search box | /
reply | Write a reply | Puts the cursor in the reply box | R
overview | Overview | Closes the conversation and shows the day so far | H
# Choose what the list shows
by_wait | Longest wait first | Orders the list by who has gone longest without news
by_amount | Highest value first | Orders the list by the money at stake
by_area | Group by area | Puts neighbours together, ordered by pincode
by_reason | Group by failure reason | Puts the same problem together, so one answer fits many
only_cod | Cash orders only | Hides orders already paid online
only_big | Orders above ₹2,000 | Hides smaller orders
only_star | Starred only | Shows only the conversations you starred
only_complaints | Complaints about a courier | Shows only customers who complained about how a courier behaved
same_area | Others in this area | Finds everyone with the pincode of the open conversation
same_brand | Others from this brand | Finds this brand’s other failed deliveries
same_reason | Others with this problem | Finds everyone with the same failure reason
save_view | Remember these filters | Keeps the current filters and search as your own view
my_view | My own view | Brings back the filters you kept | V
clear | Clear all filters | Shows the whole list again | C
worth | What is this list worth? | Adds up the cash and prepaid value of the rows shown
areas | Where are they? | Counts the rows shown by city and pincode
mix | What goes wrong here? | Counts the rows shown by failure reason
# This conversation
star | Star or unstar | Keeps it at the top of your list | S
note | Private note | Writes a note only you see, in this browser | E
later | Remind me in 15 minutes | Brings this conversation back to you | L
waited | How long has it been? | Shows how long the customer has waited, and since the failed visit
summary | Hand-over summary | A short account a colleague can read in ten seconds | U
hear | Read the chat aloud | Reads the last messages in the customer’s language
find | Find a word in the chat | Marks every place the word appears | F
theirs | Only the customer’s words | Hides the agent’s and the desk’s messages
wide | Wider chat | Hides the shipment panel beside the chat
area_map | See the area in 3D | Opens the world map at the door pin, or at the pincode’s area
# Copy, save and print
copy_awb | Copy the AWB | The parcel number, ready to paste | A
copy_address | Copy the address | Name, address and pincode, as on a label
copy_brief | Copy the courier brief | Slot, cash, change, door pin and wishes, for the hub
copy_chat | Copy the whole chat | Every message with its time
copy_link | Copy a link for a colleague | Opens this same conversation on their desk
save_chat | Save the chat as a file | A text file for a dispute or a refund team
print_chat | Print this conversation | Shipment, chat and timeline on paper
# Write to the customer, in their language
say_hello | I am reading your messages | Tells them a person is here now
say_wait | Thank you for waiting | Tells them you are checking with the hub
say_sorry | Sorry about the failed delivery | An apology without a promise
say_landmark | Ask for a landmark | A shop, school or temple nearby
say_slot | Ask for a day and time | Morning, afternoon or evening
say_phone | Keep your phone on | So the courier can reach them
say_who | Who will receive it? | Asks for the name of the person at home
say_word | Remind them of the door word | Do not pay before the courier says it
say_return | Try again or send back? | Asks for a clear choice, and changes nothing yet
say_done | All settled | Closes politely and leaves the door open
undo_say | Bring back what I had typed | Undoes the last ready-made reply
# Your shift
export | Save the list as a spreadsheet | Every row shown, ready for Excel
print_list | Print the list | A call sheet with space to tick and write
handover | Shift notes | What the next person should know, kept in this browser | W
mine_today | What have I done today? | Conversations you opened, answered and settled from this browser
bell | Sound for a new waiting customer | A short tone when somebody starts to wait
notify | Pop-up for a new waiting customer | Shows even while you work in another window
badge | Waiting count in the tab | Shows the number in the browser tab’s title
late | Mark long waits | Colours customers who have waited over 30 minutes
hold | Stop the list from moving | Pauses live updates while you read or call
now | Update now | Asks the server for the newest state
# How the desk looks
mask | Hide names and addresses | For a shared screen or a visitor
cover | Cover the screen | Blurs everything while you step away; press any key to return | X
big | Larger text | Everything about a fifth larger
tight | Fit more rows | Smaller rows, so more customers fit on the screen
dark | Dark desk | Easier on the eyes at night
sharp | Stronger contrast | Darker text and clearer lines
full | Full screen | Hides the browser’s own bars
learned | What it has learned | Times customers choose, new words, and a switch to turn it off
keys | Keyboard shortcuts | All keys on one page | ?
`);

// ready-made replies: polite, true whatever happens next, and never a promise of money
export const SAY = {
  say_hello: ['Hello, a person from the support team is here now. I am reading your messages.', 'Namaste, ab support team se ek insaan yahan hai. Aapke messages padhe ja rahe hain.', 'नमस्ते, अब सपोर्ट टीम से एक व्यक्ति यहाँ है। आपके मैसेज पढ़े जा रहे हैं।', 'வணக்கம், இப்போது உதவிக் குழுவிலிருந்து ஒருவர் இங்கே இருக்கிறார். உங்கள் செய்திகள் படிக்கப்படுகின்றன.'],
  say_wait: ['Thank you for waiting. I am checking this with our delivery hub and will write to you here.', 'Intezaar ke liye dhanyavaad. Hum delivery hub se pata kar rahe hain, aur aapko yahin likhenge.', 'इंतज़ार के लिए धन्यवाद। हम डिलीवरी हब से पता कर रहे हैं और आपको यहीं लिखेंगे।', 'காத்திருந்ததற்கு நன்றி. எங்கள் டெலிவரி மையத்தில் விசாரிக்கிறேன், இங்கேயே எழுதுகிறேன்.'],
  say_sorry: ['We are sorry the delivery failed. Thank you for telling us what happened.', 'Delivery nahi ho paayi, iske liye maaf kijiye. Kya hua, yeh batane ke liye dhanyavaad.', 'डिलीवरी नहीं हो पाई, इसके लिए माफ़ कीजिए। क्या हुआ, यह बताने के लिए धन्यवाद।', 'டெலிவரி நடக்கவில்லை, அதற்கு வருந்துகிறோம். நடந்ததைச் சொன்னதற்கு நன்றி.'],
  say_landmark: ['Please tell us a landmark near your home, such as a shop, a school or a temple.', 'Apne ghar ke paas ka koi landmark bataiye, jaise dukaan, school ya mandir.', 'अपने घर के पास की कोई जानी-पहचानी जगह बताइए, जैसे दुकान, स्कूल या मंदिर।', 'உங்கள் வீட்டுக்கு அருகில் உள்ள ஓர் அடையாளத்தைச் சொல்லுங்கள்: கடை, பள்ளி அல்லது கோவில்.'],
  say_slot: ['Which day and time suits you: morning, afternoon or evening?', 'Kaunsa din aur time theek rahega: subah, dopahar ya shaam?', 'कौन सा दिन और समय ठीक रहेगा: सुबह, दोपहर या शाम?', 'எந்த நாள், எந்த நேரம் வசதி: காலை, மதியம் அல்லது மாலை?'],
  say_phone: ['Please keep your phone on at delivery time, so the courier can reach you.', 'Delivery ke time apna phone chalu rakhiye, taaki courier aapse baat kar sake.', 'डिलीवरी के समय अपना फ़ोन चालू रखिए, ताकि कूरियर आपसे बात कर सके।', 'டெலிவரி நேரத்தில் உங்கள் ஃபோனை ஆன் செய்து வையுங்கள், கூரியர் உங்களைத் தொடர்பு கொள்ள முடியும்.'],
  say_who: ['Who will be at home to receive the parcel? Please tell us their name.', 'Parcel lene ke liye ghar par kaun hoga? Unka naam bataiye.', 'पार्सल लेने के लिए घर पर कौन होगा? उनका नाम बताइए।', 'பார்சலை வாங்க வீட்டில் யார் இருப்பார்கள்? அவர்கள் பெயரைச் சொல்லுங்கள்.'],
  say_word: ['Please do not pay or share any code until the courier says your door word.', 'Jab tak courier aapka door word na bole, paise ya koi code mat dijiye.', 'जब तक कूरियर आपका डोर वर्ड न बोले, पैसे या कोई कोड मत दीजिए।', 'கூரியர் உங்கள் கதவுச் சொல்லைச் சொல்லும் வரை பணமோ எந்தக் குறியீடோ தர வேண்டாம்.'],
  say_return: ['Should we try to deliver again, or should the order go back to the seller? Nothing changes until you answer.', 'Hum dobara delivery ki koshish karein, ya order seller ko wapas jaaye? Aapke jawab tak kuch nahi badlega.', 'क्या हम दोबारा डिलीवरी की कोशिश करें, या ऑर्डर विक्रेता को वापस जाए? आपके जवाब तक कुछ नहीं बदलेगा।', 'மீண்டும் டெலிவரி செய்யவா, அல்லது ஆர்டரை விற்பனையாளருக்குத் திருப்பி அனுப்பவா? நீங்கள் பதில் சொல்லும் வரை எதுவும் மாறாது.'],
  say_done: ['This is settled now. If anything changes, please write to us here.', 'Yeh ab ho gaya hai. Kuch badle to yahin likh dijiye.', 'यह अब हो गया है। कुछ बदले तो यहीं लिख दीजिए।', 'இது இப்போது முடிந்தது. ஏதாவது மாறினால் இங்கேயே எழுதுங்கள்.'],
};
const LANGS = ['en', 'hinglish', 'hi', 'ta'], VOICE = { en: 'en-IN', hinglish: 'hi-IN', hi: 'hi-IN', ta: 'ta-IN' };

if (typeof document !== 'undefined') {
  const open = () => { if (!chatNow) throw new Error('Open a conversation first.'); return chatNow; }, rupees = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
  const stars = () => mine.get('stars', []), notes = () => mine.get('notes', {}), today = () => new Date().toLocaleDateString('en-CA'), since = (iso) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} minutes` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 1440)} days`; };
  const address = (s) => [s.address.line1, s.address.landmark, `${s.address.city} ${s.address.pincode}`].filter(Boolean).join('\n'), slotOf = (c) => { const b = c.shipment.applied.booking; return b ? `${new Date(b.date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}, ${b.slot}` : 'No slot booked yet'; };
  const who = (m, c) => ({ customer: c.shipment.name, agent: 'Agent', human: 'Desk' })[m.from], chatText = (c) => c.messages.map((m) => `${clock(m.at)}  ${who(m, c)}: ${m.text}`).join('\n\n');
  const doorPin = (c) => c.pinLink && `${c.pin.code} ${c.pinLink}`;
  const brief = (c) => [`AWB ${c.shipment.awb} (${c.brand})`, `Slot: ${slotOf(c)}`, `${c.shipment.paymentMode === 'COD' ? 'Collect' : 'Paid online, collect nothing. Value'}: ₹${c.shipment.amount}`, c.change && `Bring change: ₹${c.change.back} (customer pays with ₹${c.change.pay})`, c.doorWord && `Say this word first: ${c.doorWord}`, `Address: ${address(c.shipment).replaceAll('\n', ', ')}`, doorPin(c) && `Door pin: ${doorPin(c)}`, c.request && `Request: ${REQUESTS[c.request]}`, c.noCalls && 'Do not phone the customer', ...(c.courierNotes ?? []).map((x) => 'Customer asks: ' + x)].filter(Boolean).join('\n');
  // ---- the list
  let order = null, only = null; const reload = async () => { await refresh(); return rowsNow.length; };
  const kind = { by_wait: (a, b) => (a.at ?? a.attemptedAt).localeCompare(b.at ?? b.attemptedAt), by_amount: (a, b) => b.amount - a.amount, by_area: (a, b) => a.pincode.localeCompare(b.pincode), by_reason: (a, b) => a.reason.localeCompare(b.reason) };
  const keep = { only_cod: (r) => r.cod, only_big: (r) => r.amount > 2000, only_star: (r) => stars().includes(r.id), only_complaints: (r) => r.complaint };
  hooks.order = (all) => { const s = stars(), out = all.filter((r) => !only || keep[only](r)); if (order) out.sort(kind[order]); return out.sort((a, b) => Number(s.includes(b.id)) - Number(s.includes(a.id))); };
  hooks.row = (b, r) => {
    if (r.id && stars().includes(r.id)) b.querySelector('.top b').prepend('★ '); const n = r.id && notes()[r.id]; if (n) b.append(el('small', 'mynote', '✎ ' + n));
    if (order === 'by_amount' || only === 'only_big') b.querySelector('small').append(` · ${rupees(r.amount)}`); if (order === 'by_area') b.querySelector('small').append(` · ${r.city} ${r.pincode}`); if (order === 'by_reason') b.querySelector('small').append(` · ${NAMES.reason[r.reason]}`);
    if (box.is('late') && view === 'urgent' && tab === 'chats' && r.at && Date.now() - Date.parse(r.at) > 30 * 60000) { b.classList.add('late'); b.querySelector('time').textContent = since(r.at); }
    if (box.is('mask')) { const n2 = b.querySelector('.top b'); n2.textContent = cover(n2.textContent); }
  };
  hooks.listed = (d) => { if (only || order) $('count').textContent = `Showing ${rowsNow.length} of ${d.total} · ${[order, only].filter(Boolean).map((x) => LIST.find((t) => t.id === x).name).join(', ')}`; watch(d); };
  const sorted = (id) => async () => { order = order === id ? null : id; const n = await reload(); return order ? `${LIST.find((x) => x.id === id).name}. ${n} shown. Choose it again to undo.` : 'Back to the usual order.'; };
  const kept = (id) => async () => { only = only === id ? null : id; const n = await reload(); return only ? `${n} shown. Choose it again to see all.` : 'Showing all again.'; };
  const step = (by) => async () => { if (!rowsNow.length) throw new Error('The list is empty.'); const i = rowsNow.findIndex((r) => (r.id ?? r.key) === current), at = i < 0 ? 0 : i + by; if (at < 0 || at >= rowsNow.length) return by > 0 ? 'That was the last one.' : 'That was the first one.'; await openRow(rowsNow[at]); document.querySelector('.row[aria-current=true]')?.scrollIntoView({ block: 'nearest' }); return ''; };
  const like = (set) => async () => { const c = open(); for (const k of FILTERS) if (k !== 'source') $(k).value = ''; $('q').value = ''; view = ''; order = only = null; setTab('chats'); set(c); return `${await reload()} found.`; };
  const first = async (test, none) => { if (tab !== 'chats') setTab('chats'); const d = await api('ops/conversations?' + new URLSearchParams({ view: 'urgent', source: $('source').value })), r = d.rows.find(test); if (!r) return none; view = 'urgent'; await openRow(r); return ''; };
  // ---- watching for somebody new
  let known = null; const seenUrgent = () => mine.get('today', {});
  const tone = () => { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 660; o.frequency.setValueAtTime(880, a.currentTime + 0.14); g.gain.setValueAtTime(0.12, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.5); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.5); o.onended = () => a.close(); };
  function watch(d) { const n = d.views?.urgent; if (n === undefined) return; document.title = (box.is('badge') && n ? `(${n}) ` : '') + 'NDR desk · Dellivery'; if (known !== null && n > known) { if (box.is('bell')) tone(); if (box.is('notify') && document.hidden) new Notification('A customer is waiting for a person', { body: `${n} waiting now.`, tag: 'ndr' }); } known = n; }
  // ---- what I did today
  const count = (what, id) => { const t = seenUrgent(), d = t.day === today() ? t : { day: today() }; d[what] = [...new Set([...(d[what] ?? []), id])]; mine.set('today', d); };
  let before = null, here = null, typed = null;
  hooks.chat = (c) => { if (c.id !== here) { before = here; here = c.id; mark = ''; } count('opened', c.id); if (c.messages.some((m) => m.from === 'human')) count('answered', c.id); if (c.outcome) count('settled', c.id); dress(c); };
  let mark = '';
  /** Marks on the open conversation: my note, a found word, and covered names. They are put back each time it is redrawn. */
  function dress(c) {
    const n = notes()[c.id], thread = document.querySelector('#detail .thread'); document.querySelector('#detail .private')?.remove(); if (n) document.querySelector('#detail .side')?.prepend(el('p', 'private', el('b', '', 'My note: '), n));
    if (mark) for (const m of thread.querySelectorAll('.msg')) { const node = m.firstChild, t = node.textContent, bits = t.split(new RegExp(`(${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'giu')); if (bits.length > 1) node.replaceWith(...bits.map((x, i) => (i % 2 ? el('mark', '', x) : x))); }
    if (box.is('mask')) { const h = document.querySelector('#detail h2'); h.textContent = cover(c.shipment.name); for (const dt of document.querySelectorAll('#detail dt')) if (['Phone', 'Address', 'Door on the map'].includes(dt.textContent)) dt.nextElementSibling.textContent = 'Hidden'; }
  }
  const redraw = async () => { detailKey = ''; await refresh(); };
  const cls = (name) => (on) => { document.body.classList.toggle(name, on); };
  const fillIn = (id) => () => { const c = open(), i = document.querySelector('.compose form input'); if (c.status !== 'human' || !i) throw new Error('Take over first, then choose a reply.'); typed = i.value; i.value = SAY[id][LANGS.indexOf(c.lang)]; i.focus(); return 'Ready to send. Read it, change it if you like, then press Send.'; };
  const listRows = () => { if (!rowsNow.length) throw new Error('The list is empty.'); return rowsNow; };
  const countPanel = (title, pairs, of) => { panel(title, rows(pairs.slice(0, 30).map(([k, n]) => [k, `${n} (${Math.round((100 * n) / of)}%)`]))); };

  const run = {
    next: step(1), prev: step(-1), longest: () => first(() => true, 'Nobody is waiting for a person.'), stranger: () => first((r) => r.atDoor, 'Nobody reports a stranger at the door.'),
    last: async () => { if (!before) throw new Error('You have opened only one conversation so far.'); await openRow({ id: before }); }, search: () => { if (tab === 'map') { setTab('chats'); list(); } $('q').focus(); }, reply: () => { open(); const i = document.querySelector('.compose form input'); if (!i || chatNow.status !== 'human') throw new Error('Take over first to reply.'); i.focus(); }, overview: () => { home(); },
    ...Object.fromEntries(Object.keys(kind).map((id) => [id, sorted(id)])), ...Object.fromEntries(Object.keys(keep).map((id) => [id, kept(id)])),
    same_area: like((c) => { $('q').value = c.shipment.address.pincode; }), same_brand: like((c) => { $('brand').value = c.brand; }), same_reason: like((c) => { $('reason').value = c.reason; }),
    save_view: () => { mine.set('view', { view, order, only, q: $('q').value, f: FILTERS.map((k) => $(k).value) }); return 'Kept. Press V to come back to it.'; },
    my_view: async () => { const v = mine.get('view'); if (!v) throw new Error('Nothing kept yet. Set your filters, then choose “Remember these filters”.'); setTab('chats'); ({ view, order, only } = v); $('q').value = v.q; FILTERS.forEach((k, i) => { $(k).value = v.f[i]; }); return `${await reload()} shown.`; },
    clear: async () => { for (const k of FILTERS) $(k).value = k === 'source' ? 'pilot' : ''; $('q').value = ''; view = ''; order = only = null; return `${await reload()} shown.`; },
    worth: () => { const all = listRows(), cod = all.filter((r) => r.cod), sum = (x) => x.reduce((a, r) => a + r.amount, 0), top = [...all].sort((a, b) => b.amount - a.amount)[0]; panel('What this list is worth', rows([['Cash to collect', `${rupees(sum(cod))} in ${cod.length} orders`], ['Already paid online', `${rupees(sum(all) - sum(cod))} in ${all.length - cod.length} orders`], ['Average order', rupees(sum(all) / all.length)], ['Largest', `${rupees(top.amount)}, ${top.item}, AWB ${top.awb}`]])); },
    areas: () => { const all = listRows(); countPanel('Where they are', tally(all, (r) => `${r.city} ${r.pincode}`), all.length); }, mix: () => { const all = listRows(); countPanel('What goes wrong here', tally(all, (r) => NAMES.reason[r.reason]), all.length); },
    star: async () => { const c = open(), s = stars(), on = !s.includes(c.id); mine.set('stars', on ? [...s, c.id].slice(-200) : s.filter((x) => x !== c.id)); await reload(); return on ? 'Starred. It stays at the top of your list.' : 'Star removed.'; },
    note: async () => { const c = open(), t = await ask('Private note', notes()[c.id] ?? '', { long: true, hint: 'Only in this browser. The customer and the courier never see it.' }); if (t === null) return ''; const n = notes(); if (t.trim()) n[c.id] = t.trim(); else delete n[c.id]; mine.set('notes', n); await redraw(); return t.trim() ? 'Note kept.' : 'Note removed.'; },
    later: () => { const c = open(); mine.set('later', [...mine.get('later', []).filter((x) => x.id !== c.id), { id: c.id, name: c.shipment.name, at: Date.now() + 15 * 60000 }]); return 'You will be reminded in 15 minutes, while the desk is open.'; },
    waited: () => { const c = open(), l = c.messages.findLast((m) => m.from === 'customer'), us = c.messages.findLast((m) => m.from !== 'customer'); panel('How long it has been', rows([['Customer last wrote', l ? since(l.at) + ' ago' : 'Has not written yet'], ['We last wrote', us ? since(us.at) + ' ago' : '–'], ['Failed visit', since(c.shipment.attemptedAt) + ' ago'], ['Attempts so far', c.shipment.attemptNo]])); },
    summary: () => { const c = open(), l = c.messages.findLast((m) => m.from === 'customer'), text = [`${c.shipment.name}, AWB ${c.shipment.awb}, ${c.brand}, ${c.shipment.item}, ₹${c.shipment.amount} ${c.shipment.paymentMode}`, `Problem: ${NAMES.reason[c.reason]} (${c.shipment.remark})`, `Now: ${NAMES.status[c.status]}${c.handoffReason ? `, because: ${c.handoffReason}` : ''}`, `Delivery: ${slotOf(c)}`, c.account && `Customer’s account: ${NAMES.account[c.account.verdict]}`, l && `Last said: “${l.text}”`, notes()[c.id] && `Note: ${notes()[c.id]}`].filter(Boolean).join('\n'), b = el('button', 'primary', 'Copy'); b.onclick = async () => toast(await copy(text)); panel('Hand-over summary', ...text.split('\n').map((x) => el('p', '', x)), el('p', '', b)); },
    hear: () => { const c = open(); return aloud(c.messages.slice(-4).map((m) => m.text), VOICE[c.lang]); },
    find: async () => { const c = open(), t = (await ask('Find in this chat', mark, { button: 'Find' }))?.trim(); if (t === undefined) return ''; mark = t; await redraw(); const n = document.querySelectorAll('#detail mark').length; document.querySelector('#detail mark')?.scrollIntoView({ block: 'center' }); return mark ? `Found ${n} time${n === 1 ? '' : 's'}.` : 'Marks removed.'; },
    area_map: () => { const c = open(), p = c.pin ? { ...c.pin, zoom: 17.5 } : c.near; if (!p) throw new Error('This pincode is not on the open map.'); window.open(`/earth#${p.lat.toFixed(5)},${p.lon.toFixed(5)},${p.zoom}`, '_blank'); return c.pin ? 'Opened at the customer’s own door pin.' : 'Opened at the area of the pincode. The exact door is not known.'; },
    copy_awb: () => copy(open().shipment.awb, 'AWB copied.'), copy_address: () => copy(`${open().shipment.name}\n${address(chatNow.shipment)}`, 'Address copied.'), copy_brief: () => copy(brief(open()), 'Courier brief copied.'), copy_chat: () => copy(chatText(open()), 'Chat copied.'), copy_link: () => copy(`${location.origin}/ops#${open().id}`, 'Link copied. Your colleague needs to sign in to open it.'),
    save_chat: () => { const c = open(); return save(`chat-${c.shipment.awb}.txt`, `${brief(c)}\n\n${chatText(c)}\n`); },
    print_chat: () => { const c = open(); return print(`${c.shipment.name}, AWB ${c.shipment.awb}`, el('p', '', brief(c)), rows(c.messages.map((m) => [`${clock(m.at)}\n${who(m, c)}`, m.text])), el('h2', '', 'Timeline'), rows(c.shipment.timeline.map((e) => [clock(e.at), `${e.type} ${e.detail}`]))); },
    ...Object.fromEntries(Object.keys(SAY).map((id) => [id, fillIn(id)])), undo_say: () => { const i = document.querySelector('.compose form input'); if (typed === null || !i) throw new Error('Nothing to bring back.'); i.value = typed; typed = null; i.focus(); return 'Your own words are back.'; },
    export: () => save(`ndr-${tab === 'queue' ? 'not-contacted' : view || 'all'}-${today()}.csv`, csv([['AWB', 'Name', 'Brand', 'Item', 'Amount', 'Payment', 'City', 'Pincode', 'Reason', 'Status', 'Outcome', 'Last activity', 'My note'], ...listRows().map((r) => [r.awb, r.name, r.brand, r.item, r.amount, r.cod ? 'COD' : 'Prepaid', r.city, r.pincode, NAMES.reason[r.reason], r.status ? NAMES.status[r.status] : 'Not contacted', NAMES.outcome[r.outcome] ?? '', r.at ?? r.attemptedAt, notes()[r.id] ?? ''])]), 'text/csv'),
    print_list: () => print(`NDR call sheet, ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`, el('p', '', `${listRows().length} customers`), rows(listRows().map((r) => ['☐ ' + r.name, r.awb, `${r.city} ${r.pincode}`, `${r.item}, ${rupees(r.amount)}${r.cod ? ' cash' : ' paid'}`, NAMES.reason[r.reason], '____________']))),
    handover: async () => { const t = await ask('Shift notes', mine.get('shift', ''), { long: true, hint: 'Kept in this browser until you change them. Copy them for a colleague on another computer.' }); if (t === null) return ''; mine.set('shift', t); return t ? copy(t, 'Kept, and copied so you can paste it to a colleague.') : 'Shift notes cleared.'; },
    mine_today: () => { const t = seenUrgent().day === today() ? seenUrgent() : {}; panel('Today, from this browser', rows([['Conversations opened', (t.opened ?? []).length], ['With an answer from the desk', (t.answered ?? []).length], ['Settled', (t.settled ?? []).length], ['Starred', stars().length]])); },
    learned, now: async () => { await refresh(); return 'Up to date.'; }, cover: () => { const d = el('div', '', el('p', '', 'The desk is covered. Press any key or click to return.')); d.id = 'covered'; const off = (e) => { e.preventDefault(); e.stopImmediatePropagation(); d.remove(); removeEventListener('keydown', off, true); }; d.onclick = off; setTimeout(() => addEventListener('keydown', off, true), 50); document.body.append(d); }, full, keys: () => keys(LIST),
  };
  const flip = {
    theirs: cls('only-theirs'), wide: cls('wide-chat'), bell: (on) => { if (on) tone(); }, notify: async (on) => { if (on && (await Notification.requestPermission()) !== 'granted') throw new Error('The browser did not allow pop-ups for this site.'); }, badge: () => { setTimeout(() => refresh().catch(() => {}), 50); }, late: () => { setTimeout(() => refresh().catch(() => {}), 50); },
    hold: (on) => { hooks.paused = on; document.body.classList.toggle('held', on); return on ? 'The list stands still. Choose it again to go live.' : 'Live again.'; }, mask: () => { setTimeout(() => redraw().catch(() => {}), 50); }, big: cls('big'), tight: cls('tight'), dark: cls('dark'), sharp: cls('sharp'),
  };
  const box = toolbox({ page: 'desk', list: LIST, run, flip, title: 'Desk tools', top: ['longest', 'stranger', 'note', 'summary', 'copy_brief', 'handover'], button: $('tools'), ready: () => !$('app').hidden });
  setInterval(() => { const all = mine.get('later', []), due = all.filter((x) => x.at <= Date.now()); if (!due.length || $('app').hidden) return; mine.set('later', all.filter((x) => x.at > Date.now())); for (const x of due) { const b = el('button', 'primary', 'Open'); b.onclick = () => { document.getElementById('tool-panel').close(); setTab('chats'); openRow({ id: x.id }); }; panel('You asked to be reminded', el('p', '', x.name), el('p', '', b)); } }, 5000);
  // A link from a colleague opens the same conversation, once they are signed in.
  const linked = setInterval(() => { const id = location.hash.slice(1); if (!id) return clearInterval(linked); if ($('app').hidden) return; clearInterval(linked); history.replaceState(null, '', location.pathname); if (/^[\w-]{4,60}$/.test(id)) openRow({ id }); }, 400);
  hooks.learned = () => learned().catch((e) => toast(e.message)); if (!current) detailKey = '';
  if ($('source').value) refresh().catch(() => {});
  deskTour(); const due = setInterval(() => { if ($('app').hidden) return; clearInterval(due); monthly().catch(() => {}); }, 2000);
}
