import { brandConfig } from './config.ts';
import { norm, rx } from './nlu.ts';
import { hmac } from './privacy.ts';
import type { Booking, Lang, Shipment } from './types.ts';

/**
 * The door word. At Indian doors the stranger asks the customer for a code, and fraudsters live on that habit.
 * Here the courier says a word to the customer first. The customer gets it in chat, the courier gets it in the note of
 * the TMS booking, and both come from the same keyed hash, so nothing extra is stored and a retry always sends the same one.
 * A picture and a number: easy to say in any language, and one guess in 1,800 for someone who does not have it.
 */
const THINGS: [string, Record<Lang, string>][] = ([
  ['🥭', 'Mango', 'Aam', 'आम', 'மாம்பழம்'], ['🐘', 'Elephant', 'Haathi', 'हाथी', 'யானை'], ['🪷', 'Lotus', 'Kamal', 'कमल', 'தாமரை'], ['🌙', 'Moon', 'Chaand', 'चाँद', 'நிலா'],
  ['☀️', 'Sun', 'Sooraj', 'सूरज', 'சூரியன்'], ['🐅', 'Tiger', 'Baagh', 'बाघ', 'புலி'], ['🦚', 'Peacock', 'Mor', 'मोर', 'மயில்'], ['🍎', 'Apple', 'Seb', 'सेब', 'ஆப்பிள்'],
  ['☂️', 'Umbrella', 'Chhata', 'छाता', 'குடை'], ['🗝️', 'Key', 'Chaabi', 'चाबी', 'சாவி'], ['🚂', 'Train', 'Train', 'ट्रेन', 'ரயில்'], ['⭐', 'Star', 'Taara', 'तारा', 'நட்சத்திரம்'],
  ['🪁', 'Kite', 'Patang', 'पतंग', 'பட்டம்'], ['🌹', 'Rose', 'Gulaab', 'गुलाब', 'ரோஜா'], ['🍌', 'Banana', 'Kela', 'केला', 'வாழைப்பழம்'], ['🦜', 'Parrot', 'Tota', 'तोता', 'கிளி'],
  ['🐪', 'Camel', 'Oont', 'ऊँट', 'ஒட்டகம்'], ['🚲', 'Cycle', 'Cycle', 'साइकिल', 'சைக்கிள்'], ['📖', 'Book', 'Kitaab', 'किताब', 'புத்தகம்'], ['🥁', 'Drum', 'Dhol', 'ढोल', 'மேளம்'],
] as const).map(([picture, en, hinglish, hi, ta]) => [picture, { en, hinglish, hi, ta }]);

export interface DoorWord { picture: string; number: number; say: Record<Lang, string> }
/** A new booking gets a new word, so one overheard at an earlier visit is useless. */
export function doorWord(s: Shipment, b: Booking | undefined = s.applied.booking): DoorWord | null {
  if (!b || !brandConfig(s.brand).doorWord) return null;
  const n = Number.parseInt(hmac(`door:${s.key}:${b.date}:${b.slot}`).slice(0, 12), 16);
  const [picture, names] = THINGS[n % THINGS.length], number = 10 + (Math.floor(n / THINGS.length) % 90);
  return { picture, number, say: Object.fromEntries(Object.entries(names).map(([l, w]) => [l, `${w} ${number}`])) as Record<Lang, string> };
}
/** Hindi and Tamil readers also see the English word, because that is what the courier's note says. */
export const showWord = (w: DoorWord, l: Lang) => `${w.picture} ${w.say[l]}${w.say[l] === w.say.en ? '' : ` (${w.say.en.split(' ')[0]})`}`;

const WORD = rx(`door ?words?|code ?word|secret word|password|(?:the |that |this |any |right |wrong |galat |my |mera )?(?:word|shabd|sabd|(?<!(?:pin|zip|gate|area|postal) )code)`, `(?:डोर ?वर्ड|शब्द|कोड|पासवर्ड|वर्ड)`, `(?:வார்த்தை|டோர் ?வேர்ட்|கோட்)\\S*`);
const NOT = rx(`doesn'?t|does not|don'?t|do not|didn'?t|did not|not|never|no|wrong|different|can'?t|cannot|won'?t|refus\\w*|nahi|nahin|nhi|nai|galat|alag|teriya(?:la|adhu|villai)|sollala|thappu`, `नहीं|नही|गलत|अलग`, `தெரிய(?:வில்லை|ல|லை|ாது)\\S*|சொல்ல(?:வில்லை|ல|லை)\\S*|தப்பு|தப்பான|தவறான|வேற`);
const MINE = rx(`i|me|my|mera|meri|mujhe|maine|main|enakku|naan`, `मैं|मैंने|मुझे|मेरा`, `எனக்கு|நான்|என்`);
const THEM = rx(`he|she|they|him|courier|delivery|guy|man|boy|person|driver|rider|usko|use|uske|wo|woh|vo|avar\\w*|bhaiya`, `उसे|उसको|उसने|वो|वह|कूरियर|डिलीवरी`, `அவர்\\S*|கூரியர்\\S*|டெலிவரி`);
const AGAIN = rx(`what|which|forgot\\w*|lost|again|repeat|send|tell me|kya|bhool\\w*|bhul\\w*|dobara|phir|enna|marandh\\w*`, `क्या|भूल\\S*|दोबारा|फिर`, `என்ன|மறந்\\S*|மீண்டும்`);
const NAMED = rx(`door ?words?|code ?word`, `डोर ?वर्ड`, `டோர் ?வேர்ட்`);

/** "The courier is here": the moment the word is for. */
const HERE = rx(
  `(?:courier|delivery (?:boy|man|guy|person|agent)|rider|driver)(?: guy| boy| wala| wale)?(?: (?:is|has|has just|just|now))* (?:here|outside|reached|arrived|come|at (?:my |the |our )?(?:door|gate|house|home))(?: now)?(?= ?$)|(?:courier|delivery) ?(?:wala|wale|boy)? (?:aa gaya|aa gaye|aaya hai|bahar hai|gate (?:pe|par) hai|darwaze (?:pe|par) hai)(?= ?$)`,
  `(?:कूरियर|डिलीवरी)(?: \\S+)? (?:आ गया|आ गए|आया है|बाहर है|(?:गेट|दरवाजे) पर है)(?= ?$)`, `(?:கூரியர்|டெலிவரி)(?: \\S+)? (?:வந்துட்டார்|வந்துவிட்டார்|வாசலில் இருக்கிறார்)`);

const NAMES = [...new Set(THINGS.flatMap(([, n]) => Object.values(n)).map((x) => norm(x)))].sort((a, b) => b.length - a.length).join('|');
const SPOKEN = new RegExp(`(?<![\\p{L}\\p{M}])(${NAMES})(?![\\p{L}\\p{M}])(?: number)?(?: ?([0-9]{1,3}))?(?![0-9])`, 'u'), TOLD = rx('says?|said|saying|told|tells|bola|bole|bol|bolta|keh|kaha|kehta|sonnar|solrar|word|is it|correct', 'बोल\\S*|कह\\S*|बता\\S*|शब्द', 'சொன்ன\\S*|சொல்\\S*|வார்த்தை');
/** The customer repeats what the visitor said. Only the full word counts as right; half of it gets the whole word shown again. */
export function spokenWord(text: string, w: DoorWord): 'right' | 'failed' | 'lost' | null {
  const t = norm(text).replace(/[^\p{L}\p{M}\p{N}'\s]+/gu, ' ').replace(/\s+/g, ' ').trim(), m = SPOKEN.exec(t);
  // "Book", "key" and "star" are also everyday words, so they need to be all there is, or be reported speech.
  if (!m || !(m[0].trim() === t || TOLD.test(t)) || (NOT.test(t) && !m[2])) return null;
  const same = Object.values(w.say).some((x) => norm(x).replace(/ [0-9]+$/, '') === m[1]);
  return !same ? 'failed' : !m[2] ? 'lost' : Number(m[2]) === w.number ? 'right' : 'failed';
}

/** After a booking: is someone at the door who cannot say the word, or has the customer lost it? */
export function aboutWord(text: string): 'failed' | 'lost' | null {
  const t = norm(text).replace(/[^\p{L}\p{M}\p{N}'\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (HERE.test(t)) return 'lost';
  if (!WORD.test(t)) return null;
  const mine = MINE.test(t) && !THEM.test(t);
  if (NOT.test(t) && !mine) return 'failed';
  return NAMED.test(t) || AGAIN.test(t) || NOT.test(t) ? 'lost' : null;
}
