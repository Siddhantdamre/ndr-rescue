import { checkDate, earliest, istDate, offsetOf, weekday } from './dates.ts';
import { looksLikeAddress } from './privacy.ts';
import type { AddressParts, Lang, Slot } from './types.ts';

/** Lower-cases and removes spelling variants (nukta, chandrabindu, native digits) so one lexicon entry matches them all. */
const fold = (s: string) => s
  .normalize('NFD').replace(/[\u093c\u0300-\u036f\u200b-\u200d\ufe0f]/g, '').replace(/ँ/g, 'ं').replace(/[’‘`]/g, "'")
  .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[௦-௯]/g, (d) => String(d.charCodeAt(0) - 0xbe6));
export const norm = (s: string) => fold(s).toLowerCase();

/** One slip of the finger: a letter dropped, added, replaced, or swapped with its neighbour. */
export function oneSlip(a: string, b: string): boolean {
  if (a === b) return true;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const L = String.raw`(?<![\p{L}\p{M}\p{N}])`, R = String.raw`(?![\p{L}\p{M}\p{N}])`;
/** fold, not norm: lower-casing a pattern would turn \S into \s. Latin and Hindi match whole words. Tamil glues suffixes onto words, so Tamil entries match as prefixes
 *  (and their final pulli is optional, because it disappears when a suffix is added). */
export const rx = (latin: string, hindi = '', tamil = '') =>
  new RegExp([latin && `${L}(?:${latin})${R}`, hindi && `${L}(?:${fold(hindi)})${R}`, tamil && `${L}(?:${fold(tamil).replace(/்(?=\||\)|$)/g, '்?')})`].filter(Boolean).join('|'), 'u');

// ---------------------------------------------------------------- language
const HINGLISH = rx(`ruko|rukiye|haan|han|haa|ji|nahi|nahin|nai|hai|hain|tha|thi|kal|parso|parson|subah|shaam|sham|dopahar|raat|aaj|abhi|bhej|bhejo|bhejna|aao|aana|aa jao|ghar|pe|par|mein|mera|meri|mere|maine|main|mai|mujhe|hum|humko|tum|aap|kya|kyu|kyun|kyon|kab|kahan|kaun|kaise|kitna|kitne|karo|kardo|kar do|karna|karke|chahiye|chaiye|chahie|galat|sahi|theek|thik|bhai|bhaiya|yaar|paas|baad|pehle|wapas|dedo|do na|dunga|lunga|raha|rahe|rahi|bolo|batao|mat|aur|lekin|abhi|jaldi|paisa|paise|bakwas|bekaar|bekar|pagal|chutiya|chutiye|saale|kamine|baje|ka|ki|ke|ko|se|le lo|le jao|nahi|udya|sakali|dupari|sandhyakali|nako|pathva|ye|asli|tumko|aapko|kisne|maang[ea]?|maange|rupaye|ladk[ea]|kabhi|bhi|shukriy?a|dhanya\\w+|accha|achha|acha|arre|arey|hafte|karung[ai]|karenge|dungi|denge|lungi|hu|naye|gaye|gaya`);
const TANGLISH = rx(`naalai\\w*|nalai\\w*|naalaikk?u|nalaikk?u|innaikk?u|inniki|kaalai\\w*|kalaila|maalai\\w*|saayangalam|sayangalam|sayanthiram|madhiyam|mathiyam|venum|vendum|vendam|venda|venaam|venam|aama|aamam|illa|illai|seri|sari|vaanga|vanga|anuppunga|panna|pannunga|enakku|naan|ippo|epdi|enna|mugavari|veetla|konjam|yaaru|neenga|pann?(?:ren|ringa)|panam|kaasu|katt?iten|katt?itten|eppo|appuram|iruk\\w*|kud(?:unga|uthidunga)`);
export function detectLang(text: string, current: Lang): Lang {
  const t = norm(text);
  if (/[\u0b80-\u0bff]/.test(t)) return 'ta';
  if (/[\u0900-\u097f]/.test(t)) return 'hi';
  if (TANGLISH.test(t)) return 'ta';
  const words = t.match(/[a-z']+/g) ?? [];
  const hinglish = words.filter((w) => HINGLISH.test(w)).length;
  if (hinglish >= 2 || (hinglish && (words.length <= 5 || hinglish / words.length > 0.2))) return 'hinglish';
  // A lone "ok", "STOP" or a bare number says nothing about language, so stay with the current one.
  const neutral = words.every((w) => /^(ha|hmm|y|k|ok|okay|stop|yes|no|sorry|thanks|thank|you|u|cod|upi|online|cancel|hi|hello|hey|pin|pincode|please|confirm|done|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(w));
  return neutral || looksLikeAddress(text) && words.length < 12 && !/\b(the|is|it|my|wrong|please|house|full|address)\b/.test(t) ? current : 'en';
}

// ---------------------------------------------------------------- intent lexicons
const MSG = `messages?|messag\\w+|msgs?|texts?|texting|sms|whatsapp\\w*|notifications?|spam\\w*|updates|update(?! (?:my|the|it|this|that|address|kar|karo|karna|kijiye|ho|your))|contact\\w*|chats?`;
const OPT_OUT = [
  new RegExp(`^\\W*(?:(?:please|pls|plz|ok|okay|just|bas)\\W+)*(?:stop|unsubscribe|opt[\\s-]?out|stop (?:all|it|this|karo|now|please|pls|plz))\\W*(?:(?:please|pls|plz|now|karo|kar do|kardo)\\W*)*$`, 'u'),
  rx(`(?<!don'?t |dont |not )stop (?!by |at |near |over |ke |ka |se |par |pe )(?:\\S+ ){0,4}(?:${MSG}|bhej\\w*)|stop (?:sending|bothering|contacting|messaging|texting)(?! the (?:courier|delivery)| (?:\\S+ ){0,3}(?:to|at) (?:\\S+ )?(?:old|wrong|previous|other|office) )|(?:don'?t|do not|dont|never|no more) (?:ever |send (?:me )?(?:any )?(?:more )?|want (?:any |more |your |these )*)?(?:${MSG})|unsubscribe|opt(?:ing)?[\\s-]?(?:me )?out|remove (?:my|me|this) (?:number|from (?:\\S+ ){0,2}(?:list|system|database|records?|contacts?))|(?:take|get) (?:me|my (?:number|name)|us) off(?: \\S+){0,3} (?:list|system|database)|(?:${MSG}) (?:\\S+ )?(?:mat|band|bandh|na)(?!(?: \\S+){0,2} (?:guard|unko|usko|padosi|wife|papa|mummy)(?![a-z]))(?: (?:karo|karna|bhejo|bhejna|kar do|kardo|kijiye|bhejiye))?|(?:mat|band) (?:karo |kar do )?(?:${MSG})|bhejna (?:band|bandh)|(?:message|msg|contact|text)(?: \\S+){0,8} (?:band|bandh) kar\\w*|dobara (?:message|msg|contact|text) (?:kiya|kiye|mat|na)(?: \\S+)?|(?:if you )?(?:message|text|contact|msg) me (?:again|any ?more|once more)(?: (?:and|i will|i'll|or))|(?:${MSG}) (?:nahi|nahin|nhi) chahiye|stop (?:karo|kar do|kardo)|(?:message|msg) (?:anuppa vendam|anuppatheenga|vendam)`),
  rx('', `स्टॉप(?! (?:के|से|तक|वाल))|(?:मैसेज|मेसेज|संदेश|मेसेजेस|एसएमएस)(?: \\S+){0,2} (?:मत|बंद|नहीं चाहिए|न भेजें|ना भेजो)(?: \\S+)*|(?:मत|बंद) (?:करो |करें )?(?:मैसेज|मेसेज|संदेश)|भेजना बंद(?: \\S+)*`, `ஸ்டாப்(?! (?:அரு|பக்க|எதிர|பின்|கிட்ட))|(?:மெசேஜ்|மெசேஜ|மெசெஜ்|செய்தி|குறுஞ்செய்தி)\\S*(?: \\S+){0,2} (?:வேண்டாம்|அனுப்பாதீ|அனுப்ப வேண்டாம்|நிறுத்து)`),
  new RegExp(`^\\W*(?:${norm('बंद करो|बंद करें|बंद कीजिए|நிறுத்து|நிறுத்துங்கள்|நிறுத்தவும்')})\\W*$`, 'u'),
];
const BUS_STOP = new RegExp(`(?:bus|metro|auto|tram)[\\s-]+stop(?![a-z])|bas stop(?= (?:ke|ka|par|pe|near)(?![a-z]))|(?:${norm('बस|मेट्रो|ऑटो')}) ${norm('स्टॉप')}(?! ?(?:${norm('करो|कीजिए|कर|करें')}))|(?:${norm('பஸ்|பேருந்து|மெட்ரோ')}) ${norm('ஸ்டாப்')}`, 'giu'), BAS_STOP = new RegExp(`^(?:bas stop|${norm('बस स्टॉप')})$`, 'u');
/** "If it's not tomorrow morning, I don't want it" asks for tomorrow morning. Read as a cancellation, one yes would send the parcel back. */
const ONLY_IF = [/\bif (?:it'?s|it is|its|you (?:can'?t|cannot|don'?t) (?:come|deliver|bring it|send it)(?: it)?)(?: not)?\s+(.+?),?\s+(?:then\s+)?(?:i\s+)?(?:don'?t|do not|dont|won'?t|will not)\s+(?:want|need|take|accept)(?:\s+it)?/iu, /\bagar\s+(.+?)\s+(?:tak\s+)?(?:nahi|nahin|nhi)(?:\s+\S+){0,2}\s+(?:to|toh)(?:\s+\S+)?\s+(?:nahi|nahin|nhi)\s+(?:chahiye|lunga|lungi|lenge)/iu, /अगर\s+(.+?)\s+(?:तक\s+)?नहीं(?:\s+\S+){0,2}\s+तो(?:\s+\S+)?\s+नहीं\s+(?:चाहिए|लूंगा|लूँगा|लूंगी|लेंगे)/u];
const ABUSE = rx(
  `idiots?|stupid|useless|moron\\w*|bloody|bastards?|f+u+c+k\\w*|fck\\w*|shit\\w*|bullshit|crap|asshole\\w*|go to hell|hell with you|screw you|shut up|get lost|worst|pathetic|rubbish|garbage|nonsense|scam\\w*|fraud\\w*|cheats?|cheaters?|thieves|wast(?:e|ing) (?:of )?my time|pagal|pagl\\w*|bekaa?r|bakwaa?s|chut\\w*|chu+tiy\\w*|mada?r\\s?cho\\w*|b[he]+n\\s?cho\\w*|bhosd\\w*|bc|mc|gaa?ndu?|kutt[aeo]|kamin[aeo]\\w*|saal[aeo]|haram\\w*|gadh[aeo]|bewa?ku+f\\w*|chor|dimaa?g (?:mat|na)?\\s?(?:kha\\w*|kharab)|pareshaan (?:mat|na) \\w+|pareshan (?:mat|na) \\w+|baar baar (?:message|msg|call|phone) k\\w+|bhaad mein jao|loosu|muttal\\w*|thollai\\w*|naaye|why (?:do|are) you (?:keep|people)(?: \\S+){0,3}(?:messaging|calling|disturbing)`,
  `बेकार|बेवकूफ|बेवकूफों|पागल|गधे|गधा|कुत्ते|कुत्ता|कमीने|कमीना|साले|साला|हरामी|हरामखोर|चूतिया|चूतिये|मादरचोद|बहनचोद|भेनचोद|बकवास|घटिया|चोर|धोखेबाज|परेशान मत(?: \\S+)?|दिमाग मत(?: \\S+)?|भाड़ में जाओ|समय बर्बाद|टाइम वेस्ट`,
  `பயனற்ற|முட்டாள்|தொல்லை|லூசு|நாயே|நாய்|மோசமான|கேவல|திருட|ஏமாற்று|பைத்திய|தொந்தரவு`);
const DISCOUNT = rx(
  `discounts?|\\d+ ?(?:%|percent|per cent)(?: off)?|refunds?|refunded|cash ?back|coupons?|promo(?: code)?|voucher|free delivery|free shipping|delivery free|compensat\\w+|price (?:kam|less|reduce|down)|(?:kam|less|reduce|lower|cut) (?:the |some |karo |kar do |kardo )?(?:price|rate|amount|money|daam)|(?:rate|price|daam|paise|amount) (?:thoda |kuch )?kam|sasta|cheaper|paise wapas|paisa wapas|money back|kuch off|thallupadi|tallupadi`,
  `छूट|डिस्काउंट|रिफंड|रिफ़ंड|कैशबैक|कूपन|ऑफर|पैसे वापस|पैसा वापस|दाम कम|कीमत कम|पैसे कम|मुफ्त|फ्री डिलीवरी|मुआवजा`,
  `தள்ளுபடி|டிஸ்கவுண்ட்|ரீஃபண்ட்|ரிஃபண்ட்|பணத்தை திரும்ப|பணம் திரும்ப|கேஷ்பேக்|கூப்பன்|இலவச|விலை குறை|விலையை குறை|சலுகை`);
const NOT_ORDERED = rx(
  `(?:do not|don'?t|dont|can'?t|cannot) (?:remember|recall)(?: \\S+){0,2} (?:order\\w*|buying|placing|purchas\\w*)|(?:never|did ?n[o']?t|did not|didnt|haven'?t|have not|had ?n[o']?t|not) (?:\\S+ ){0,3}(?:order(?:ed)?|buy|bought|purchased?|place[d]?)|no order (?:from|by) me|(?:order|mangwaya|mangaya|mangaaya) (?:hi |toh |to |kabhi )?(?:nahi|nahin|nai|nhi)(?: kiya| kia| diya)?|(?:order|mangwaya|mangaya) (?:kiya |kia |diya )?(?:hi|toh|to) (?:nahi|nahin|nai|nhi)|order (?:kiya|kia) (?:nahi|nahin|nai|nhi)(?: hai| tha)?$|(?:nahi|nahin|nai|nhi) (?:order kiya|mangwaya|mangaya|kiya order)|not my order|not mine|mera (?:order )?(?:nahi|nahin|nhi)(?: hai)?|order pannala|order panna(?:ve)? illa`,
  `ऑर्डर (?:ही |तो |कभी )?नहीं(?: किया| दिया)?|नहीं (?:मंगाया|मंगवाया|ऑर्डर किया)|(?:मंगाया|मंगवाया) (?:ही |तो )?नहीं|मेरा (?:ऑर्डर )?नहीं(?: है)?`,
  `ஆர்டர் (?:செய்யவே|பண்ணவே) (?:இல்லை|இல்ல)|ஆர்டர் செய்யவில்லை|(?:என்|எங்கள்|என்னுடைய) ஆர்டர் (?:இல்லை|இல்ல|அல்ல)|ஆர்டர் செய்யல|ஆர்டர் பண்ணவில்லை|ஆர்டர் பண்ணல|ஆர்டரே செய்ய|என்னுடையது இல்லை|என்னோடது இல்ல`);
const KEEP = rx(`(?:don'?t|do not|dont|never|not) (?:want to )?(?:cancel|return|refuse)\\w*|(?:cancel|return|wapas) (?:mat|nahi|nahin|na)(?: \\S+)?|cancel (?:nahi|nahin) karna|didn'?t (?:refuse|cancel|reject)\\w*|never (?:refused|cancelled|rejected)|not refused|mana nahi kiya|(?:never|didn'?t|did not) (?:say|said|tell|told)(?: \\S+){0,4} (?:don'?t want|do not want|didn'?t want|cancel\\w*|return\\w*)(?: (?:it|this))?|(?:nahi|nahin) chahiye (?:aisa )?(?:kabhi )?(?:nahi|nahin) (?:bola|kaha)`, `(?:कैंसिल|कैंसल|रद्द|वापस|मना) (?:मत|नहीं|न)(?: \\S+)?|नहीं चाहिए (?:ऐसा )?(?:कभी )?नहीं (?:कहा|बोला)`, `வேண்டாம்(?: என்று|னு) (?:\\S+ )?சொல்ல(?:வில்லை|ல)|ரத்து செய்ய வேண்டாம்|கேன்சல் வேண்டாம்|கேன்சல் செய்ய வேண்டாம்|மறுக்கவில்லை`);
const CANCEL_STRONG = rx(
  `cancel\\w*|return (?:it|this|the order|order|karo|kar do|kardo|kar dijiye|please|to sender|back)|(?:please )?return|send it back|take it back|refus(?:e|ing)|reject(?: it)?|wapas (?:le|bhej|kar|lo)\\w*(?: \\S+)?|vapas (?:le|bhej|kar|lo)\\w*|rakh lo apne paas|thiruppi\\w*|do not deliver|don'?t deliver|dont deliver|no need to deliver`,
  `रद्द|कैंसिल|कैंसल|कैन्सल|वापस (?:ले|भेज|कर|लो)\\S*(?: \\S+)?|लौटा \\S+|रिटर्न`,
  `ரத்து|கேன்சல்|திருப்பி|திரும்ப அனுப்ப|ரிட்டர்ன்|திரும்ப எடு`);
const CANCEL_WEAK = rx(
  `(?:do not|don'?t|dont|didn'?t|not|no longer|never) (?:want|need|wanting|interested|require)(?: (?:it|this|that|anymore|the \\S+|any more))*|not interested|no longer (?:want|need|interested)|no need|changed my mind|(?:nahi|nahin|nai|nhi) (?:chahiye|chaiye|chahie|chaahiye|lena|lunga|lungi|mangta)|chahiye (?:hi )?nahi|mat (?:bhejo|bhejna|lao)|(?:it is |it's )?not (?:needed|required)(?: anymore| any more| now)?|(?:zaroorat|zarurat|jarurat|jaroorat|zarurath) (?:nahi|nahin|nhi)|vendaa?m?|venaa?m|nako|bought (?:it |one )?(?:elsewhere|from)`,
  `नहीं (?:चाहिए|लेना|लूंगा|लूंगी|चाहिये)|नको|मत भेज\\S*|(?:अब )?जरूरत नहीं|नही चाहिए`,
  `வேண்டாம்|தேவையில்லை|தேவை இல்லை|வேணாம்`);
const NO_ONLINE = rx(`(?:don'?t|do not|dont|not|no|can'?t|cannot|won'?t) (?:want to |wanna |going to |have |use )?(?:pay online|online|upi|prepaid|gpay|paytm|phonepe)(?: payment)?|(?:online|upi|prepaid) (?:payment )?(?:nahi|nahin|nhi|mat|vendam|venda)(?: \\S+)?|only (?:cash|cod)|(?:cash|cod) only|cash hi (?:dunga|dungi|denge)`, `ऑनलाइन (?:भुगतान |पेमेंट )?नहीं(?: \\S+)?|(?:नकद|कैश) ही(?: \\S+)?`, `ஆன்லைன் வேண்டாம்|ஆன்லைனில் வேண்டாம்|ஆன்லைனில் முடியாது`);
const PREPAID = rx(
  `(?:pay|paying|payment|paid)(?: \\S+){0,2} (?:online|digitally|upi|card|gpay|now)|online(?: hi| se| me| mein)? (?:pay\\w*|payment|kar\\w*|dunga|dungi|de)|online|upi(?: \\S+)?|g ?pay|google pay|phone ?pe|paytm|bhim|net ?banking|(?:credit|debit) card|by card|card se|(?:payment|pay|qr|upi) ?(?:link|code)|link (?:bhej\\w*|send|do|de|dedo|anuppu\\w*)|send(?: me)?(?: the| a)? link|prepaid|pre-paid|scan(?:ner)?`,
  `ऑनलाइन|ऑनलाईन|यूपीआई|यूपीआइ|गूगल पे|जीपे|फोनपे|फोन पे|पेटीएम|लिंक|प्रीपेड|कार्ड से`, `ஆன்லைன்|யுபிஐ|யூபிஐ|ஜிபே|கூகுள் பே|போன்பே|பேடிஎம்|லிங்க்|ப்ரீபெய்ட்|கார்டில்`);
/** "I thought it was prepaid" explains the refusal. It does not ask to pay online. */
const WAS_PREPAID = rx(`(?:thought|think|assumed|was|laga|socha)(?: \\S+){0,3} (?:prepaid|pre-paid|paid online|paid)`, `(?:लगा|सोचा)(?: \\S+){0,3} (?:प्रीपेड|ऑनलाइन)`);
const NO_CASH = rx(`(?:no|without|not have|don'?t have|didn'?t have|did not have|dont have|short of|out of)(?: \\S+){0,2} (?:cash|money|change)|cash (?:nahi|nahin|nhi|khatam|ready nahi)(?: \\S+)?|paise nahi(?: \\S+)?|cash illa\\w*|panam illa\\w*`, `(?:नकद|कैश|पैसे|पैसा) (?:तैयार |नहीं|खत्म)(?: \\S+)?`, `பணம் இல்லை|பணம் இல்ல|காசு இல்ல|கேஷ் இல்ல`);
const HUMAN = rx(`(?:talk|speak|connect|chat)(?: \\S+){0,3} (?:human|person|agent|someone|executive|representative|support|manager|supervisor|team)|human|agent|real person|customer (?:care|support|service)|call me(?: back)?|(?:give|call|phone) (?:me )?a call|(?:kisi|insaan|agent|manager)(?: \\S+)? se baat(?: \\S+)?|baat kar\\w*|call kar\\w*|phone kar\\w*|escalate|complaint|consumer court|legal notice|pesanum|call pannunga`, `(?:किसी|इंसान|एजेंट|मैनेजर)(?: \\S+)? से बात(?: \\S+)?|बात कर\\S+|कॉल कर\\S+|फोन कर\\S+|शिकायत`, `பேச வேண்டும்|பேசணும்|பேசவேண்டும்|கால் பண்ண|அழைக்கவும்|அழையுங்கள்|புகார்|மேலாளர்`);
const WRONG_PERSON = rx(`wrong (?:number|person|no)|(?:i am|i'm|im) not (?!(?:there|here|home|in|available|around|free|sure|ready|able|well|ok|okay|interested|happy|busy|satisfied|going|coming)$)\\[?\\w+\\]?$|galat number|kisi aur ka number|who is this order for|thappana number`, `गलत नंबर|रॉन्ग नंबर`, `தவறான எண்|ராங் நம்பர்|தப்பான நம்பர்`);
const ALREADY = rx(`already (?:paid|received|got|delivered|picked)|(?:have|has been|was) (?:received|delivered)|i (?:have )?paid|(?:mil|aa) (?:gaya|chuka|gayi)(?: hai)?|payment (?:ho gaya|kar diya|done)|pay kar (?:diya|chuka)|kidaichiduchu|vandhuruchu`, `मिल (?:गया|चुका|गई)(?: है)?|भुगतान (?:हो गया|कर दिया)|पेमेंट (?:हो गया|कर दिया)`, `கிடைத்துவிட்டது|கிடைச்சிருச்சு|வந்துவிட்டது|பணம் கட்டிவிட்டேன்|செலுத்திவிட்டேன்`);
const ASK_AMOUNT = rx(`how much|what(?:'s| is) the (?:amount|price|total|cost)|(?:kitna|kitne|kitni)(?! ba+[jr])(?: \\S+){0,3}|amount (?:kya|kitna)|evlo|evvalavu`, `कितना|कितने(?! बजे)|कितनी(?! बार)`, `எவ்வளவு|எத்தனை ரூபாய்`);
const ASK_ITEM = rx(`(?:what|whats)(?:'s| is| all is)? (?:inside|in (?:it|this|that|the \\S+))|who (?:sent|has sent|is sending)(?: \\S+){0,2}|(?:who|whom|where) is (?:it|this) from|kis ?ne bheja(?: \\S+)?|(?:isme|ismein|andar)(?: \\S+){0,2} kya (?:hai|h)|(?:isme|ismein|andar) hai kya|kya hai (?:isme|ismein|andar)|ulla enna(?: \\S+)?|yaar anuppin\\w*|(?:which|what)(?: \\S+){0,2} (?:order|product|item|parcel|package|delivery)|what (?:did i|have i) order\\w*|(?:kaun ?sa|kon ?sa|konsa|kya)(?: \\S+){0,1} (?:order|product|item|parcel|saman|samaan)|kya (?:hai|order)(?: \\S+)? (?:isme|ismein|tha)|enna order|entha order`, `किसने भेजा(?: \\S+)?|(?:इसमें|अंदर|इसके अंदर) क्या(?: \\S+)?|(?:कौन सा|कौनसा|क्या) (?:ऑर्डर|सामान|पार्सल|प्रोडक्ट)|क्या मंगाया`, `என்ன ஆர்டர்|எந்த ஆர்டர்|என்ன பொருள்|எந்த பார்சல்`);
const ASK_WHO = rx(`who (?:are you|is this|r u)|are you (?:a )?(?:bot|robot|real|human|ai|genuine|legit)|is this (?:a )?(?:bot|real|genuine|legit|scam)|(?:kaun|kon) (?:ho|hai|bol)(?: \\S+){0,2}|yaaru? (?:neenga|nee|idhu|ithu|pes\\w+)`, `(?:कौन|कोन) (?:हो|हैं|है|बोल)\\S*(?: \\S+)?`, `யார் நீங்க|நீங்கள் யார்|யார் பேசு`);
const ASK_WHERE = rx(`where(?:'s| is)(?: \\S+){0,2} (?:order|parcel|package|delivery|it|courier)|(?:order )?status|track\\w*|when will (?:it|you|my)(?: \\S+){0,4}|kab (?:aayega|aaega|ayega|milega|tak|aaoge)(?: \\S+)?|(?:order|parcel) kahan? (?:hai|tak)|eppo varum|enga irukku`, `कब (?:आएगा|आयेगा|मिलेगा|तक)|कहां है|कहाँ है`, `எப்போது வரும்|எப்ப வரும்|எங்கே இருக்கு|எங்கே`);
const OFF_TOPIC = rx(`cricket|score|match|ipl|football|weather|news|movie|film|song|joke|recipe|homework|stock|share market|bitcoin|election|politics|(?:good|best|accha|achha|acha) (?:phone|mobile|laptop)|phone (?:batao|suggest)|recommend|horoscope|girlfriend|who won|kaun jeeta|capital of|write (?:a|me)|poem`, `मैच|क्रिकेट|स्कोर|मौसम|फिल्म|गाना|चुटकुला|समाचार|अच्छा (?:फोन|फ़ोन|मोबाइल)(?: \\S+)?`, `மேட்ச்|கிரிக்கெட்|ஸ்கோர்|வானிலை|படம்|பாட்டு|ஜோக்|நல்ல (?:போன்|ஃபோன்|மொபைல்)|செய்திகள்`);
const THANKS = rx(`thanks?|thank you|thank u|thx|ty|tysm|dhanyawaa?d|shukriya|nandri|welcome|bye|(?:is )?any ?(?:one|body) (?:there|here)|are you there|(?:you|u) there|koi hai(?: kya)?|good (?:morning|night|day)|hi|hello|hey|namaste|vanakkam`, `धन्यवाद|शुक्रिया|नमस्ते|थैंक यू`, `நன்றி|வணக்கம்`);

const AFFIRM = rx(`yes|yess+|yeah|yea|yep|yup|ya|yah|y|ok|okay|okey|k|kk|okk+|correct|right|sure|confirm|confirmed|done|fine|perfect|great|good|absolutely|exactly|definitely|agreed?|go ahead|please do|proceed|sounds good|(?:that|this|it) works|works for me|looks good|that'?s it|that is it|that'?s all|haan|haa+n?|han|ha|hn|ji|jee|sahi|theek|thik|tik|teek|bilkul|pakka|chalega|zaroor|kar do|kardo|aama|aamaa|aamam|ama|seri|sari|correct ah`, `हां|हा|जी|सही|ठीक|बिल्कुल|बिलकुल|पक्का|ओके|कर दो|कर दीजिए|चलेगा|जरूर|यस|कन्फर्म`, `ஆம்|ஆமா|சரி|ஓகே|ஓக்கே|உறுதி|கண்டிப்பா|எஸ்`);
const NEGATE = rx(`no|nope|nah|na|not|wrong|incorrect|isn'?t|don'?t|dont|never|nahi|nahin|nai|nhi|galat|mat|illa|illai|thappu|thavaru|change|badlo|badal\\w*|edit`, `नहीं|नही|ना|गलत|मत|बदल\\S*`, `இல்லை|இல்ல|தவறு|தப்பு|மாற்ற|மாத்து`);
const UNSAID = rx(`(?:never|didn'?t|did not|haven'?t|have not|don'?t|do not) (?:\\S+ )?(?:say|said|confirm\\w*|agree\\w*|book|schedule) ?(?:yes|ok|okay|it|that|this|to (?:it|that|this|any\\w*))?|(?:haan|han|ha|yes|ok) (?:to |toh )?(?:nahi|nahin|nhi) (?:bola|kaha|kiya)|(?:maine )?kab (?:haan|yes) (?:bola|kaha)`, `हां (?:तो )?नहीं (?:कहा|बोला|की)|कब हां (?:कहा|बोला)`, `(?:ஆம்|ஆமா|சரி)(?:னு| என்று)? சொல்ல(?:வில்லை|ல)`);
const HOLD_ON = rx(`(?<!will |can |i'll |ll |to )wait|hold on|(?:one|1|a) (?:sec|second|min|minute|moment)|let me (?:check|think|ask|see|confirm)|ruko|rukiye|ruk jao|ruk ja|ek (?:min|minute|second|sec)|soch\\w* (?:ke|kar) \\S+|konjam iru\\w*|iru(?:nga)?`, `रुको|रुकिए|रुक जाओ|एक मिनट|सोच कर|सोचकर`, `இருங்க|பொறுங்க|ஒரு நிமிஷம்`);
/** A condition, a delay or a doubt next to the yes. */
const DOUBT = rx(`if|unless|later|afterwards|maybe|perhaps|might|probably|depends|not sure|unsure|(?:don'?t|do not|dont) know|no idea|will (?:confirm|check|tell|see|let you know|think)|(?:i'?ll|ill) (?:confirm|check|tell|see|let you know|think)|or no|baad (?:me|mein|m)|agar|shayad|pata nahi|pata nhi|dekhta\\w*|dekhte|dekhunga|bata(?:ta|ti|unga|ungi|te)|soch\\w*|apram|appuram|theriyal\\w*|theriyadhu`, `अगर|शायद|बाद में|पता नहीं|देखता|देखते|देखती|बताता|बताती|बताऊंगा|बताऊंगी|सोच\\S*`, `தெரியல|தெரியவில்லை|தெரியாது|அப்புறம்|பிறகு|பார்க்கலாம்|யோசி|ஒருவேளை|இருந்தால்`);
/** Words that may surround a yes without changing it. More than one word beyond these, in a message that does not open with the yes, is not taken as one. */
const AROUND = new Set(norm("i we you he she that this it its it's thats that's is are was am be all the a an details detail everything looks look please pls plz and so do did very much thanks thank you ty sir madam bhai bhaiya ji hai h hain he sab kuch address date time day slot delivery order parcel my your for me now just book send deliver bring come will be with to at on in of by both same also then well now works work it's kar do dena dijiye karo bhej bhejo aa jao jaldi jana le aao yeh ye wo woh bilkul ekdum है हैं यह सब कुछ भाई धन्यवाद शुक्रिया कर दो दीजिए भेज भेजो जल्दी डिलीवरी पता अभी நன்றி அனுப்புங்க அனுப்புங்கள் வாங்க வாருங்கள் எல்லாம் இது").split(/\s+/));
const EVERY_YES = new RegExp(AFFIRM.source, 'gu');
const OPENS = new RegExp(`^(?:please |pls |ok |oh |arre |are |bhai )*(?:${AFFIRM.source})`, 'u');
/** "Why should I confirm?" asks; it does not agree. "Yes, when will it come?" starts with the yes and is one. */
const ASKING = new RegExp(`^(?:but |and |so |par |lekin |लेकिन |पर )?(?:why|what|whats|what's|how|when|where|who|which|should|is|are|am|do|does|did|will|would|kya|kyu|kyun|kyon|kab|kaise|kaun|kisne|${norm('क्या|क्यों|कब|कैसे|कौन|किसने|ஏன்|என்ன|எப்படி|எப்போ|யார்')})(?![\\p{L}\\p{M}])(?! not| nahi| nhi| ${norm('नहीं')})`, 'u');
/** "Yes, but is it free?" holds the yes back until that is answered. "Yes but call me first" is still a yes. */
const YES_BUT = new RegExp(`${L}(?:but|par|lekin|magar|${fold('पर|लेकिन|मगर|ஆனா|ஆனால்')}) (?=.*\\?|${ASKING.source.slice(1).replace(/^\(\?:but.*?\)\?/u, '')})`, 'u');
/** Marathi "yes". Inside a Hindi sentence the same word means "are" or "be", so it counts only on its own. */
const BARE_HO = /^(?:ho|hoy|हो|होय)$/u;
const WANTS = rx(`(?:i |still |yes )?(?:want|need) (?:it|this|the|my|to receive)(?: \\S+)?|chahiye|chaiye|chahie|deliver|redeliver\\w*|re-?deliver\\w*|re-?attempt|re-?schedule|try again|bhej\\w*|send(?: it)?|bring(?: it)?|come|aa jao|aao|aa jaiye|venum|vendum|vaanga|anuppunga|dobara|phir se`, `चाहिए|चाहिये|भेज\\S*|आ जाइए|आ जाओ|आइए|दोबारा|डिलीवर\\S*`, `வேண்டும்|வேணும்|அனுப்ப|வாருங்கள்|வாங்க|கொண்டு வா|மீண்டும்`);

// ---------------------------------------------------------------- dates and slots
const PAST = rx(`tha|thi|the(?= )(?!)|was|were|missed|had|went|gaya|gayi|yesterday|came|aaye|aaya`, `था|थी|थे|गया|गई|आए थे`, `இருந்தேன்|இல்லாமல்|வந்தார்|நேற்று`);
const DATE_NEG = rx(`not|no|don'?t|dont|can'?t|cannot|won'?t|isn'?t|except|instead of|nahi|nahin|nai|nhi|mat|vendam|venda|mudiyathu|mudiyadhu|busy|unavailable|out of (?:town|station)`, `नहीं|नही|मत`, `வேண்டாம்|முடியாது|இல்லை|இல்ல`);
const TOMORROW = String.raw`tom+or+ow|tomo?r+ow|tmr+w?|tmw|tomm?|2moro|2morrow`;
const REL: [RegExp, number][] = [
  [rx(`day after (?:the )?(?:${TOMORROW})|day after(?! \\p{L}+day)|dayafter|overmorrow|parso|parson|parsoo?n?|(?:in|after) (?:2|two) days|(?:2|do|two) din(?: ke)? ba+d|(?:2|two) days (?:later|from now)|naalai? ?maru ?naal\\w*|naalaikk?u maru ?naal\\w*|naala?n?nikk?[iu]|nala?n?nikk?[iu]|(?:give|wait|need|want|take)(?: me| for)? (?:2|two|a couple of) (?:more )?days|(?:2|do|two) din (?:ruk\\w*|wait|lag\\w*|me|mein|do|de do|dijiye)|parva`, `परसों|परसो|परवा|(?:दो|2) दिन (?:रुक|में)\\S*|(?:दो|2) दिन(?: के)? बाद`, `நாளை மறுநாள்|நாளைமறுநாள்|நாளை மறுதினம்|நாளை மறு நாள்|நாளன்னிக்கு|நாளை கழித்து|(?:இரண்டு|ரெண்டு|2) நாள்`), 2],
  [rx(`(?:in|after) (?:3|three) days|(?:3|teen|three) din(?: ke)? ba+d|(?:3|three) days (?:later|from now)|(?:give|wait|need|want|take)(?: me| for)? (?:3|three) (?:more )?days|(?:3|teen|three) din (?:ruk\\w*|wait|lag\\w*|me|mein)|narso\\w*|tarso\\w*`, `नरसों|तरसों|(?:तीन|3) दिन(?: के)? बाद`, `(?:மூன்று|மூணு|3) நாள்`), 3],
  [rx(`next week|agle hafte|agle week|next month|(?:in|after) (?:a|one|1) week|adutha vaaram`, `अगले (?:हफ्ते|सप्ताह|महीने)`, `அடுத்த வாரம்|அடுத்த மாதம்`), 8],
  [rx(`(?:${TOMORROW})|kal|naalaikk?u|nalaikk?u|naalai|nalai|naalaila|next day|udya`, `कल|उद्या`, `நாளை`), 1],
  [rx(`today|tdy|tonight|aaj|aj|innaikk?u|innikk?[iu]`, `आज`, `இன்று|இன்னைக்கு|இன்றைக்கு|இன்னிக்கு`), 0],
];
const ASAP = rx(`asap|as soon as possible|right now|immediately|abhi|jaldi|jald|soon|earliest|now|ippove|seekiram`, `अभी|जल्दी|जल्द|तुरंत`, `இப்போது|இப்போ|உடனே|சீக்கிரம்`);
const WEEK: RegExp[] = [
  rx('sunday|ravi?v?w?aa?r|itwaar|itvaar|nyayiru', 'रविवार|इतवार|संडे', 'ஞாயிறு|ஞாயிற்று'), rx('monday|mon|som[vw]aa?r|somwaar|somwar|somvaar', 'सोमवार|मंडे', 'திங்கள்|திங்கட்'),
  rx('tuesday|tues?|mangal[vw]aa?r', 'मंगलवार|ट्यूसडे', 'செவ்வாய்'), rx('wednesday|wed|budh[vw]aa?r', 'बुधवार|वेडनेसडे', 'புதன்'),
  rx('thursday|thur?s?|guru[vw]aa?r|brihaspati[vw]aa?r|veer[vw]aa?r', 'गुरुवार|गुरूवार|बृहस्पतिवार|थर्सडे', 'வியாழன்|வியாழக்'), rx('friday|fri|shukra?[vw]aa?r|velli', 'शुक्रवार|फ्राइडे', 'வெள்ளி'),
  rx('saturday|sat|weekend|shani[vw]aa?r|sani', 'शनिवार|सैटरडे', 'சனி'),
];
const MONTH = ['jan|जनवरी|ஜனவரி', 'feb|फरवरी|பிப்ரவரி', 'mar|मार्च|மார்ச்', 'apr|अप्रैल|ஏப்ரல்', 'may|मई|மே', 'jun|जून|ஜூன்', 'jul|जुलाई|ஜூலை', 'aug|अगस्त|ஆகஸ்ட்', 'sep|सितंबर|செப்டம்பர்', 'oct|अक्टूबर|அக்டோபர்', 'nov|नवंबर|நவம்பர்', 'dec|दिसंबर|டிசம்பர்'].map(norm);

function explicitDate(c: string, now: Date): string | null {
  const today = istDate(now);
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  let d = 0, m = 0;
  for (let i = 0; i < 12 && !m; i++) {
    const hit = c.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ?(?:${MONTH[i]})`, 'u')) ?? c.match(new RegExp(`(?:${MONTH[i]})\\p{L}* (\\d{1,2})(?!\\d)`, 'u'));
    if (hit) { d = Number(hit[1]); m = i + 1; }
  }
  if (!m) {
    const slash = c.match(/(?<!\d)(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?(?!\d)/) ?? c.match(/(?<!\d)(\d{1,2})\.(\d{1,2})\.(?:20)?\d{2}(?!\d)/);
    if (slash && Number(slash[2]) <= 12) { d = Number(slash[1]); m = Number(slash[2]); }
  }
  if (!m && /new year(?:'?s)? eve/.test(c)) { d = 31; m = 12; } else if (!m && /(?:\bon|new year(?:'?s)? day)/.test(c) && /(?<!(?:after|before|happy) (?:the )?)new year/.test(c)) { d = 1; m = 1; }
  if (!m) {
    const ord = c.match(new RegExp(`(?<!\\d)(\\d{1,2})(?:(?:st|nd|rd|th)(?! (?:cross|floor|main|street|block|lane|sector|phase|stage|time|attempt|call|delivery|baa?r|day|person|one)(?!\\p{L}))|(?:st|nd|rd|th)? ?(?:tarikh|tareekh|${norm('तारीख')}|${norm('தேதி')}|${norm('ஆம் தேதி')})|(?= (?:ko|ku|${norm('को')})(?!\\p{L}))(?<!(?:no|flat|house|number|room) \\d{1,2}))`, 'u'));
    if (ord) { d = Number(ord[1]); m = d >= Number(today.slice(8)) ? month : (month % 12) + 1; }
  }
  if (!m || d < 1 || d > 31) return null;
  const y = m < month - 6 ? year + 1 : year;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return Number.isNaN(Date.parse(iso)) || new Date(iso).getUTCDate() !== d ? null : iso;
}

const SLOT_RX: [RegExp, Slot][] = [
  [rx(`first thing|mornings?|mornin|subah|subh|savere|kaalai\\w*|kalaila|forenoon|before noon|sakali`, `सुबह|सवेरे|सकाळ\\S*`, `காலை`), 'morning'],
  [rx(`afternoons?|after noon|noon|lunch ?time|(?:post|after) lunch|lunch ke baa?d|dupari|dopahar|dopehar|dupahar|dophar|madhiyam|mathiyam|madhyanam`, `दोपहर|दुपहर|दुपार\\S*`, `மதிய|மத்தியான|பிற்பகல்`), 'afternoon'],
  [rx(`evenings?|evng|eve|nights?|tonight|shaam|sham|saam|raat|maalai\\w*|saa?yangalam|saa?yanth?h?iram|sandhyakali|after (?:work|office|college|school)|(?:office|kaam) ke baa?d`, `शाम|सायं|रात|संध्याकाळ\\S*`, `மாலை|சாயங்காலம்|சாயந்திரம்|இரவு`), 'evening'],
];
/** "Back from work around 8", "in office till 7", "ghar 8 baje ke baad aata hu": the hour is when they get home, so it is a pm hour. */
const HOME_AT = /(?:back|return\w*|reach home|get home|come home)(?: \S+){0,5} \d|(?:office|work|busy|out|away|meeting|class)(?: \S+){0,4} (?:till|until) \d|\d{1,2} (?:baje |bje )?(?:tak (?:office|bahar|busy|kaam)|(?:ke )?ba+d (?:hi )?(?:aa?t|ghar|milu|pahuch|pahunch))|not (?:at )?home (?:till|until) \d/u;
/** Two times in one breath: "subah nahi shaam" and "not morning evening" drop the first, "evening not morning" the second. */
function wantedOf<K>(raw: string, at: { i: number; k: K }[]): K | undefined {
  const order = at.filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  const kept = order.filter((x) => !/(?:not|instead of|rather than|except) (?:in |the |on )*$/.test(raw.slice(0, x.i)));
  return (kept.length ? kept : order).at(-1)?.k;
}
function findSlots(c: string, homeLate = false): Slot[] {
  const text = c.replace(/good (morning|afternoon|evening|night)/g, ' ').replace(/(?<!\d)(1[0-2]|[1-9])([0-5]\d) ?(?=am|pm)/g, '$1:$2 ');
  const found = SLOT_RX.filter(([r]) => r.test(text)).map(([, s]) => s);
  if (found.length) return found;
  const t = text.match(new RegExp(`(?<![\\d/.-])(\\d{1,2})(?::(\\d{2})|\\.(\\d{2}))? ?(am|pm|a\\.m|p\\.m|baje|bje|o'?clock|mani|${norm('बजे')}|${norm('மணி')})`, 'u'))
    ?? text.match(/(?:after|before|by|around|post|at|till|until) (\d{1,2})(?::(\d{2}))?()()(?![\d%/]| ?(?:days?|din|st|nd|rd|th|dec|jan))/)
    ?? text.match(/(?<![\d/.-])(\d{1,2})(?::(\d{2}))?()() ?(?:ke baa?d|se pehle|के बाद|से पहले)/);
  if (!t) return [];
  let h = Number(t[1]);
  if (h > 23) return [];
  if ((/^p/.test(t[4] ?? '') || (homeLate && h > 4 && !/^a/.test(t[4] ?? ''))) && h < 12) h += 12;
  else if (!/^a/.test(t[4] ?? '') && h >= 1 && h <= 7) h += 12; // "5 baje" on a delivery chat means 5 pm
  return [h < 12 ? 'morning' : h < 16 ? 'afternoon' : 'evening'];
}

const TIME_WORDS = ['morning', 'afternoon', 'evening', 'tomorrow', 'dopahar', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
/** "Evning", "aftrnoon", "thrusday": one slip in a word that decides the booking. "Before noon" is the morning, although it names noon. */
const tidyTime = (t: string) => t.replace(/[a-z]{5,}/g, (w) => (TIME_WORDS.includes(w) ? w : TIME_WORDS.find((x) => x[0] === w[0] && Math.abs(x.length - w.length) < 2 && oneSlip(w, x)) ?? w))
  .replace(/(\d{1,2}) ?(?:to|till|until|-) ?(\d{1,2})(?=.{0,25}after (?:that|it)\b)(.{0,25})after (?:that|it)\b/, '$3after $2').replace(/\b(?:before|by|till|until) (?:noon|lunch|afternoon)\b|\b(?:dopahar|lunch|dupari) (?:se|ke|chya) (?:pehle|pahle|aadhi)\b/g, 'morning').replace(new RegExp(`(?:${fold('दोपहर')}) से (?:पहले)`, 'gu'), fold('सुबह')).replace(new RegExp(`${fold('மதிய')}\\S* ${fold('முன்')}\\S*`, 'gu'), fold('காலை'));
const LEADING_NO = new RegExp(`^(?:(?:no|nope|nahi|nahin|nhi|${norm('नहीं|नही|இல்லை|இல்ல')})[\\s,.]+)+`, 'u');
interface When { date?: string; slot?: Slot; conflict: boolean; excluded: string[] }
export function parseWhen(text: string, now: Date): When {
  // "day aftr tomorrow" must not be read as "tomorrow": the leftover word would still look like a clear answer.
  let t = tidyTime(norm(text).trim().replace(/(?<![\p{L}])(?:bola|bole|kaha|bataya|likha) (?:tha|thi)(?![\p{L}])/gu, ' ').replace(/between (\d{1,2}) (?:and|to|-) (\d{1,2})(?! ?(?:am|pm|:|\d))/g, 'around $1')).replace(new RegExp(`(\\p{L}+) (\\p{L}+) (?=(?:${TOMORROW})(?!\\p{L}))`, 'gu'), (all, a, b) => (oneSlip(a, 'day') && oneSlip(b, 'after') ? 'day after ' : all));
  // "nahi subah" / "no, morning" rejects the old time and names the new one, unlike "kal nahi".
  const lead = t.match(LEADING_NO);
  if (lead) { const tail = t.slice(lead[0].length); if ([...REL.map(([r]) => r), ...SLOT_RX.map(([r]) => r), ...WEEK].some((r) => tail.search(r) === 0)) t = tail; }
  const clauses = t.split(/[,;!?\n।]+|\.(?!\d)|(?<![\p{L}])(?:but|instead|rather|lekin|magar|par(?= )(?= (?:kal|aaj|parso))|balki|aana(?=$)|लेकिन|मगर|ஆனால்)(?![\p{L}\p{M}])/u).map((c) => c.trim()).filter(Boolean);
  const homeLate = HOME_AT.test(t);
  const hits: { date?: string; slots: Slot[]; bad: boolean; past: boolean }[] = [];
  for (const raw of clauses) {
    // "instead of tomorrow" / "not tomorrow" rules a day out; what remains of the clause may still name the wanted day.
    let c = raw;
    const dates: string[] = [];
    const explicit = explicitDate(c, now);
    if (explicit) dates.push(explicit);
    for (const [r, off] of REL) { const m = c.match(r); if (m) { dates.push(istDate(now, off)); c = c.replace(new RegExp(r.source, 'gu'), ' '); } }
    WEEK.forEach((r, day) => { if (r.test(c)) { const d = (/\bnext\b|agle/.test(c) ? [1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6]).map((o) => istDate(now, o)).find((x) => weekday(x) === day)!; if (!dates.includes(d) && !explicit) dates.push(d); } });
    let slots = findSlots(raw, homeLate);
    if (!dates.length && !slots.length) continue;
    let bad = DATE_NEG.test(raw);
    const past = PAST.test(raw);
    if (bad && slots.length > 1 && dates.length < 2 && !/^\W*(?:not|no|don'?t|dont)\b/.test(raw)) { slots = [wantedOf(raw, SLOT_RX.map(([r, k]) => ({ i: raw.search(r), k })))!]; bad = false; }
    if (!dates.length) hits.push({ slots, bad, past });
    else if (dates.length > 1 && bad) {
      // both days in one breath: "kal nahi parso", "not today, tomorrow" - the word next to the negation loses
      const wanted = wantedOf(raw, REL.map(([r, off]) => ({ i: raw.search(r), k: istDate(now, off) })).filter((x) => dates.includes(x.k))) ?? dates.at(-1)!;
      hits.push({ date: wanted, slots, bad: false, past: false }, ...dates.filter((d) => d !== wanted).map((date) => ({ date, slots: [] as Slot[], bad: true, past: false })));
    } else for (const date of dates) hits.push({ date, slots, bad, past });
  }
  const good = hits.filter((h) => !h.bad && !h.past);
  // One unpunctuated sentence can hold both the past and the request ("ghar pe nahi tha kal shaam ko bhej do").
  const usable = good.length ? good : WANTS.test(t) ? hits.filter((h) => h.past || clauses.length === 1) : [];
  const dates = [...new Set(usable.map((h) => h.date).filter(Boolean))] as string[];
  const slots = [...new Set(usable.flatMap((h) => h.slots))];
  const excluded = hits.filter((h) => h.bad && h.date && !dates.includes(h.date)).map((h) => h.date!);
  const either = rx('or|ya', 'या', 'அல்லது').test(t);
  let date = dates.length > 1 && !either ? dates.at(-1) : dates[0];
  let slot = slots.length > 1 && !either ? slots.at(-1) : slots[0];
  if (!date && ASAP.test(t) && !DATE_NEG.test(t) && !hits.length && WANTS.test(t)) ({ date, slot } = earliest(now));
  return { date, slot, conflict: dates.length > 1 || slots.length > 1, excluded };
}

// ---------------------------------------------------------------- addresses
const TIMEISH = new RegExp([...REL.map(([r]) => r), ...SLOT_RX.map(([r]) => r), ...WEEK].map((r) => r.source).join('|'), 'giu');
const ADDRESS_LEAD = /^(?:[\s,:.-]+|(?:the|my|our|a)\s+(?=.*address)|(?:correct|full|complete|right|actual|proper|updated|current|sahi|poora|pura|mera|meri)\s+(?=\S)|(?:new|naya)\s+(?=(?:address|one|pata|place|home|house|flat|location|wala|is|hai)(?![\p{L}])|\d)|the\s+(?=(?:correct|right|new|actual|proper|full|complete|updated|current)\s)|one\s+is\b|wala\s+(?:hai|ye hai|yeh hai)\b|pata\s*(?:hai|ye hai|yeh hai|is)?(?=[\s:,-]|$)|(?:it|that|this)?\s*(?:should|must|has to) be\b|kindly\b|note\s+(?:it\s+|this\s+)?down\b|here(?:'s| is| it is)\b|(?:i|we)(?:'ve| have)?\s+(?:just\s+|now\s+|recently\s+)?(?:moved|shifted|relocated)\s+(?:to|at|in)\b|address\s*(?:is|hai|ye hai|yeh hai|to)?(?=[\s:,-]|$)|it'?s\b|it is\b|its\b|is\b|(?:please\s+)?(?:deliver|send|bring|come|ship|change|update|bhej\w*)\s+(?:it\s+)?(?:to|at|on)?\b|(?:to|at|on)\b(?=\s+\S*\d)|please\b|pls\b|sorry\b|actually\b|yes\b|yeah\b|no\b|ok\b|okay\b|haan\b|ji\b|hai\b|ye\b|yeh\b|(?:i|we) (?:are|am|live|stay) (?:in|at|on)\b(?: the lane\b)?|i live (?:at|in)\b|i stay (?:at|in)\b|ghar ka\b|(?:सही|पूरा|मेरा|हमारा)\s+|नया\s+(?=(?:पता|एड्रेस|घर|मकान|\d))|पता\s*(?:है|यह है|ये है)?(?=[\s:,-]|$)|हाँ|हां|जी\b|(?:சரியான|முழு|என்|எங்கள்)\s+|புதிய\s+(?=(?:முகவரி|வீடு|\d))|முகவரி(?=[\s:,-]|$)|ஆம்|mugavari\b|use\b|है(?=\s)|சரியானது(?=[\s:,-]))/iu;
const ADDRESS_TAIL = /(?:[\s,:.-]+|\s(?:hai|है|please|pls|par|pe|mein|me|pe bhej\w*|par bhej\w*|bhej\w*(?: do| dena| dijiye)?|भेज\S*(?: दीजिए| दो)?|पर|में|and|aur|और|with|ka|deliver(?: it)?|send(?: it)?|come|है।|அனுப்ப\S*|on|in the|by|at))$/iu;
/** "The flat number was wrong, it is …": what went wrong comes before the address and is not part of it. Only words, no digits, and only when a whole address follows. */
const COMPLAINT = /^[^\d,.;:।!?\n]{0,60}(?<![\p{L}\p{M}])(?:wrong|incorrect|not correct|galat|ghalat|(?:moved|shifted)(?=\s*[,.;:!\n-])|(?:badal|change)(?: (?:gaya|gayi|liya|diya|ho gaya|kar liya))|गलत|ग़लत|बदल (?:गया|गई|लिया|दिया)|தவறு|தவறானது|தவறாக|மாறிவிட்டது)(?![\p{L}\p{M}])[^\d,.;:।!?\n]{0,30}(?:[,.;:।!?\n]|\s-)\s*(?=[^\n]*\d)/iu;
const strip = (s: string) => { let out = s, prev; do { prev = out; out = out.replace(ADDRESS_LEAD, '').replace(ADDRESS_TAIL, ''); } while (out !== prev); return out.trim(); };
const PIN_WORD = String.raw`(?:pin\s*-?\s*code|pin|zip(?:\s*code)?|postal code|पिन\s*कोड|पिनकोड|पिन|பின்\s*கோடு|பின்கோடு|பின்)`;
const END = String.raw`(?=\s*(?:[,;।\n]|\.(?:\s|$)|$|\b(?:and|aur|pin|pincode|zip)\b|पिन|பின்|\d{3}\s?\d{3}(?!\d)))`;

const NO_LANDMARK = /\b(?:no|koi|without)\s+landmark(?:\s+(?:nahi|nahin|nhi)(?:\s+hai)?)?\b|\blandmark\s*(?:is\s+|[:=-]\s*)?(?:none|nil|nahi|nahin|nhi|not there)(?:\s+hai)?\b|(?:कोई )?लैंडमार्क (?:कोई )?(?:नहीं|नही)(?: है)?|(?:லேண்ட்மார்க்|அடையாளம்)(?: எதுவும்| ஒன்றும்)? இல்லை/giu;
export interface ParsedAddress extends AddressParts { badPin?: string }
/** Local extraction only. Addresses are never sent to a model. `expecting` lets a bare answer fill the field we asked for. */
const onlyTime = (v: string, now: Date) => { const w = norm(v).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [], w2 = parseWhen(v, now); return !!(w2.date || w2.slot) && w.every((x) => /^(?:\d{1,2}|day|after|around|before|at|by|in|the|on|am|pm|baje|ke|baad|ko|se|tak|mein|me|please|pls|come|aao|aana)$/.test(x) || !!parseWhen(x, now).date || !!parseWhen(x, now).slot); };
/** "Yes" to "is there a landmark?" is an answer, not the name of a place. */
const bareYes = (v: string) => { const w = norm(v).match(/[\p{L}\p{M}']+/gu) ?? []; return w.length > 0 && w.length <= 4 && w.every((x) => AFFIRM.test(x) || /^(?:there|is|one|hai|h|he|a|है|இருக்கு|உள்ளது)$/.test(x)); };
/** The address we hold is right. "Address sahi karo" asks for the opposite. */
const SAME_ADDRESS = rx(`same address|wahi address|(?:address|pata) (?:is |to |toh |bilkul |ekdum |hi |ye |already )*(?:correct|right|sahi|theek|same)(?! (?:nahi|nahin|nai|nhi|kar|karo|karna|karke|kar do))`, `पता (?:तो |बिल्कुल |ही )*(?:सही|ठीक) (?:ही )?है(?! नहीं)`, `முகவரி சரிதான்`);
/** One building number or flat corrected: the rest of the address stays. A street sent after the flat, before any pincode, continues it. */
export function mergeLine(old: string | undefined, line: string, open: boolean): string {
  if (!old || old === line) return line;
  const [first, ...rest] = old.split(', '), words = (s: string): string[] => norm(s).match(/[\p{L}\p{M}]{3,}/gu) ?? [], GENERIC = /^(?:road|street|lane|marg|gali|nagar|colony|sector|block|the|near)$/;
  if (!line.includes(',') && rest.length && words(line).some((w) => !GENERIC.test(w) && words(first).includes(w))) return [line, ...rest].join(', ');
  return open && !/^\W*(?:\d|(?:flat|house|plot|door|room|shop|no|h|makan|मकान|फ्लैट|வீடு)(?![\p{L}\p{M}]))/iu.test(line) && !words(line).some((w) => !GENERIC.test(w) && words(old).includes(w)) ? `${old}, ${line}`.slice(0, 200) : line;
}
/** A question, or the little words left over from "the pincode is …", is not part of an address. */
const notPlace = (v: string) => /\?\s*$/.test(v) || /^\W*(?:what|why|how|who|when|where|which|can|could|do|does|did|is|are|kya|kyu\w*|kaise|kab|kaun)\s/i.test(v) || (norm(v).match(/[\p{L}\p{M}\p{N}']+/gu) ?? []).every((w) => /^(?:the|my|is|a|it|its|it's|this|that|mera|meri|hai|h|ye|yeh|ka|ki|please|pls|sorry|ok|okay|and|aur|है|मेरा|any|anytime|time|day|asap|soon|hello|hi|hey|there|bhai|sir|madam|thanks|thank|you|yes|no|haan|nahi|i|dont|don't|know|pata|पता|மாதிரி|தெரியாது|தெரியல|हाँ|हां|नहीं|ஆம்|இல்லை|சரி)$/.test(w));
export function parseAddress(input: string, expecting?: 'line1' | 'landmark' | 'pincode'): ParsedAddress {
  const out: ParsedAddress = {};
  let t = input.normalize('NFC').replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[௦-௯]/g, (d) => String(d.charCodeAt(0) - 0xbe6))
    .replace(/\s*[()[\]]\s*/g, ', ').replace(/\s*\n\s*/g, ', ').replace(/(?:\+?91[\s-]?)?(?<!\d)[6-9]\d{9}(?!\d)/g, ' ').replace(/\b(h\.?\s?no|no|st|rd|dr|opp|apt|blk|sec|nr)\.\s?/gi, '$1 ');

  const told = t.replace(COMPLAINT, ''); if (told !== t && /,/.test(told) && (told.match(/[\p{L}\p{M}]{2,}/gu) ?? []).length > 3) t = told;
  t = t.replace(NO_LANDMARK, ' ')
    .replace(/\b(?:only\s+)?(?:the\s+|my\s+)?landmark\s+(?:is\s+|was\s+)?(?:wrong|incorrect|not correct|galat)(?:\s+hai)?[\s,.]*|(?:लैंडमार्क|लैंडमार्क)\s+गलत(?:\s+है)?[\s,।]*/giu, ' ')
    .replace(/(?<![\d/])\d+[a-z]?\s+(?:is |was )?(?:wrong|incorrect|galat|गलत)(?:\s+(?:hai|है))?[\s,.]*(?:sorry[\s,.]*)?/giu, ' ')
    // "18 hai, 81 nahi" and "81 nahi, 18 hai"
    .replace(/(\d+[a-z]?)\s+(?:hai|है)[\s,]+\d+[a-z]?\s+(?:nahi|nahin|nhi|नहीं)(?![\p{L}\p{M}])/iu, '$1').replace(/(?<![\d/])\d+[a-z]?\s+(?:nahi|nahin|nhi|नहीं)[\s,]+(\d+[a-z]?)(?:\s+(?:hai|है)(?![\p{L}\p{M}]))?/iu, '$1')
    .replace(new RegExp(`(?:correct|change|update|fix)\\s+(?:my\\s+|the\\s+)?(${PIN_WORD})\\s+(?:to|as)\\s`, 'iu'), '$1 ')
    .replace(/\b(?:and\s+)?(?:the\s+|my\s+)?(house|flat|plot|door)\s+(?:no|number)\.?\s+is\s+(?=\S*\d)/iu, ', $1 ');
  const pinPhrase = new RegExp(`[,\\s]*${PIN_WORD}\\s*(?:is|hai|no|number|=|:|-|है)*\\s*(\\d[\\d\\s]{2,8}\\d)(?!\\d)`, 'iu');
  const pins = [...t.matchAll(/(?<![\d/-])(\d{3})\s?(\d{3})(?!\d)/g)];
  const labelled = t.match(pinPhrase);
  // The last pincode wins: "not 400001, it is 400021".
  if (pins.length) { out.pincode = pins.at(-1)![1] + pins.at(-1)![2]; }
  else if (labelled) out.badPin = labelled[1].replace(/\s/g, '');
  else {
    const loose = t.match(/(?:^|[,\s])(\d{4,5}|\d{7,8})\s*\.?\s*(?:hai|है)?$/);
    if (loose && (expecting === 'pincode' || /[,]/.test(t))) out.badPin = loose[1];
  }
  t = t.replace(new RegExp(pinPhrase.source, 'giu'), ' ').replace(new RegExp(`${PIN_WORD}(?=\\s|$|[:,-])`, 'giu'), ' ');
  for (const p of pins) t = t.replace(p[0], ' ');
  if (out.badPin) t = t.replace(out.badPin, ' ');

  const landmark: [RegExp, (m: RegExpMatchArray) => string][] = [
    [new RegExp(`\\blandmark\\s*(?:is|hai|:|-|=)*\\s*(?:near(?: by| to)?\\s+)?(.+?)${END}`, 'iu'), (m) => m[1]],
    [new RegExp(`(?:लैंडमार्क|लैंडमार्क|லேண்ட்மார்க்|அடையாளம்)\\s*(?:है|:|-)*\\s*(.+?)${END}`, 'iu'), (m) => m[1]],
    [new RegExp(`\\b(near(?: by| to)?|close to|next to|beside|opposite(?: to)?|opp|behind|in front of|nr)\\s+(.+?)${END}`, 'iu'), (m) => (/^(near|close|next|beside|nr)/i.test(m[1]) ? m[2] : `${m[1]} ${m[2]}`)],
    [/(?:^|[,.;।]\s*)([^,.;।]+?)\s+(?:ke\s+(?:paas|pass|pas|bagal\s*(?:mein|me)?|nazdeek|najdik)|k\s+(?:paas|pass)|के\s+(?:पास|नजदीक|नज़दीक|बगल में)|pakkathula|kitta|அருகில்|அருகே|பக்கத்தில்)/iu, (m) => m[1]],
    [/(?:^|[,.;।]\s*)([^,.;।]+?\s+(?:ke\s+(?:samne|saamne|peeche|piche)|के\s+(?:सामने|पीछे)|எதிரில்|எதிரே|பின்னால்))/iu, (m) => m[1]],
  ];
  for (const [r, pick] of landmark) {
    const m = t.match(r);
    if (!m) continue;
    const value = strip(pick(m).replace(TIMEISH, ' ').replace(/\s+/g, ' '));
    if (value.length > 1) out.landmark = value.slice(0, 120);
    t = t.replace(m[0], ', ');
    break;
  }

  const sentences = t.split(/[.।;]+(?=\s|$)|:(?=\s)/u).map((s) => s.trim()).filter(Boolean);
  const keep = sentences.filter((s) => {
    const rest = s.replace(TIMEISH, ' ').replace(/\d+\s*(?:am|pm|baje|बजे)/gi, ' ');
    return /\d/.test(rest) || (looksLikeAddress(rest) && /,/.test(rest));
  });
  let line = strip(keep.join(', ').replace(TIMEISH, ' ').replace(/\s*,(?:\s*,)*\s*/g, ', ').replace(/\s+/g, ' '));
  if (!line && expecting === 'line1' && sentences.length && !notPlace(sentences.join(' '))) line = strip(sentences.join(', '));
  line = line.replace(/[\s,]+(?:and\s+)?not\s+(?:\S+\s+)?\S*\d\S*$/iu, ''); // "21 Lake Road, not 12"
  const isPinOnly = !/[\p{L}]{2,}/u.test(line) && !/\d/.test(line);
  if (line && !isPinOnly && (looksLikeAddress(line) || /^\S*\d/.test(line) || expecting === 'line1') && line.length >= 3) out.line1 = line.slice(0, 200);
  if (expecting === 'landmark' && !out.landmark && out.line1 === undefined) {
    const v = strip(t.replace(/\s+/g, ' '));
    if (v.length > 2 && !NEGATE.test(norm(v)) && !bareYes(v) && !notPlace(v)) out.landmark = v.slice(0, 120);
  } else if (expecting === 'landmark' && !out.landmark && out.line1) { out.landmark = out.line1; delete out.line1; }
  return out;
}

const CITY: [RegExp, string][] = [[/^110/, 'Delhi'], [/^400/, 'Mumbai'], [/^411/, 'Pune'], [/^560/, 'Bengaluru'], [/^500/, 'Hyderabad'], [/^226/, 'Lucknow'], [/^800/, 'Patna'], [/^600/, 'Chennai'], [/^641/, 'Coimbatore'], [/^302/, 'Jaipur']];
/** A corrected pincode can move the parcel to another city; the first three digits name the sorting district. */
export const cityFor = (pincode: string, fallback: string) => CITY.find(([r]) => r.test(pincode))?.[1] ?? fallback;

// ---------------------------------------------------------------- the reading of one message
export interface Reading {
  lang: Lang; optOut: boolean; abuse: boolean; discount: boolean; notOrdered: boolean; cancel: boolean; keep: boolean;
  prepaid: boolean; noOnline: boolean; noCash: boolean; human: boolean; wrongPerson: boolean; already: boolean;
  question: 'amount' | 'item' | 'who' | 'where' | null; offTopic: boolean; thanks: boolean; affirm: boolean; negate: boolean;
  /** Clear enough to act on. `affirm` only means a yes-word is there; a booking or a return needs this. */
  agrees: boolean; doubt: boolean; wants: boolean;
  addressOk: boolean; noLandmark: boolean; date?: string; slot?: Slot; conflict: boolean; address: ParsedAddress | null;
  /** false when the rules found nothing to act on: the only case in which a model is asked. */
  understood: boolean;
}
export interface ReadContext { now: Date; lang: Lang; addressMode: boolean; expecting?: 'line1' | 'landmark' | 'pincode' }

/** STOP, in any of our languages. It is honoured whatever else is going on. */
export const saysStop = (text: string, lang: Lang) => read(text, { now: new Date(), lang, addressMode: false }).optOut;
export function read(text: string, ctx: ReadContext): Reading {
  for (const r of ONLY_IF) { const m = r.exec(text.normalize('NFC')); if (m) { const w = parseWhen(m[1], ctx.now); if (w.date || w.slot) { text = text.normalize('NFC').replace(m[0], `, ${m[1]},`); break; } } }
  const t = norm(text).replace(/\s+/g, ' ').trim();
  const words = t.match(/[\p{L}\p{M}']+/gu) ?? [];
  // A mistyped STOP sent on its own still means STOP. The other way round (ignoring it) is the mistake we must not make.
  const lone = t.replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim(), nearStop = oneSlip(lone, 'stop') && !['shop', 'step'].includes(lone);
  // "Opposite the bus stop" is where they live. Signing them off for it would lose the parcel.
  // "Bas stop" and "बस स्टॉप" also mean "enough, stop", so on their own they are a place only when we asked for one.
  const place0 = ctx.expecting === 'landmark' || !BAS_STOP.test(lone), noBus = (s: string) => (place0 ? s.replace(BUS_STOP, ' ') : s), quiet = noBus(t).replace(/\s+/g, ' ').trim(), caps = noBus(text);
  const optOut = !!quiet && !(ctx.expecting === 'landmark' && BAS_STOP.test(lone)) && (nearStop || OPT_OUT.some((r) => r.test(quiet)) || (/\bSTOP\b/.test(caps) && /[a-z]/.test(caps) && !/\bSTOP\b.{0,12}(?:the |my )?(?:order|delivery|courier|wasting)/i.test(caps)));

  const mentionsAddress = /\baddress\b|\bpata\b|\bpin ?code\b|mugavari/.test(t) || t.includes(norm('पता')) || t.includes(norm('पिन')) || t.includes(norm('முகவரி')) || t.includes(norm('பின்கோடு'));
  let address: ParsedAddress | null = null;
  // A tracking number is not a house number or a pincode.
  const place = text.replace(/\b(?:dlv[a-z0-9]{5,}|[a-z]{2,6}\d{6,}\w*)/gi, ' ');
  if (ctx.addressMode || ctx.expecting || mentionsAddress || (looksLikeAddress(place) && /\d{3}\s?\d{3}/.test(place))) {
    const p = parseAddress(place, ctx.expecting);
    if (ctx.expecting === 'landmark' && p.landmark && !p.line1 && !p.pincode && onlyTime(p.landmark, ctx.now)) delete p.landmark; // "tomorrow morning" is not a place
    // "28/12 evening" is a day, although "28/12" could be a house. It counts as a house only when we asked for one, or when no such day is near.
    if (p.line1 && !p.landmark && !p.pincode && /^\D{0,20}\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\D{0,20}$/.test(p.line1)) {
      const w = parseWhen(place, ctx.now), days = w.date ? offsetOf(w.date, ctx.now) : -1;
      if (days >= 0 && days <= 14 && (w.slot || ctx.expecting !== 'line1') && onlyTime(place.replace(/\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?/, 'tomorrow'), ctx.now)) delete p.line1;
    }
    if (p.line1 && DISCOUNT.test(norm(p.line1))) delete p.line1; // "give me 50% off" is a request, not a street
    if (p.line1 || p.landmark || p.pincode || p.badPin) address = p;
  }
  // House numbers, "2nd Cross" and "Sector 21" must not be read as dates, so dates are looked for outside the address.
  let whenText = text;
  if (address?.line1) for (const part of address.line1.split(/,\s*/).concat(address.landmark ?? '')) if (part) whenText = whenText.replace(part, ' ');
  if (address?.landmark) whenText = whenText.replace(/\S+ (?=(?:market|bazaa?r|school|cafe|club|mall|haat|mandi)(?![\p{L}]))/giu, ' '); // "Sunday market" is a place
  if (address?.pincode) whenText = whenText.replace(address.pincode, ' ');
  if (address?.badPin) whenText = whenText.replace(address.badPin, ' ');
  // "Online nahi, cash dunga kal subah": the no belongs to paying online, not to tomorrow.
  if (NO_ONLINE.test(norm(whenText))) whenText = norm(whenText).replace(new RegExp(`${NO_ONLINE.source}`, 'gu'), ', ');
  let when = parseWhen(whenText, ctx.now);
  // "Ok 24 then": a day of the month on its own. Small numbers are left alone, because they are also hours and answers to 1, 2 or 3.
  const day = !when.date && !address && !ctx.expecting && /^(?:(?:ok|okay|fine|then|so|on|the|no|haan|make it|how about) )*(1[3-9]|2\d|3[01])(?: (?:then|is fine|ok|okay|works|please|ko|tarikh|tareekh|ko aao|hai))*$/.exec(t.replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim());
  if (day) { const date = [0, 1, 2, 3].map((o) => istDate(ctx.now, o)).find((d) => Number(d.slice(8)) === Number(day[1])); if (date) when = { ...when, date }; }

  const keep = KEEP.test(t);
  const rest = keep ? t.replace(new RegExp(KEEP.source, 'gu'), ' ') : t;
  const notOrdered = NOT_ORDERED.test(rest);
  const strong = CANCEL_STRONG.test(rest);
  const moneyBack = /money back|paise wapas|paisa wapas/.test(t) || t.includes(norm('पैसे वापस'));
  const weak = CANCEL_WEAK.test(rest) && !NO_ONLINE.test(rest) && !new RegExp(`${L}(?:discount|cash|cod)${R}`, 'u').test(rest);
  // "Not tomorrow, come on Friday" contains "don't want" words but is a reschedule.
  const cancel = (strong && !moneyBack) || (weak && !when.date && !when.slot);
  const noOnline = NO_ONLINE.test(t);
  const prepaid = !noOnline && !WAS_PREPAID.test(t) && PREPAID.test(t) && !strong;
  const discount = DISCOUNT.test(t);
  const question = ASK_AMOUNT.test(t) ? 'amount' : ASK_ITEM.test(t) ? 'item' : ASK_WHO.test(t) ? 'who' : ASK_WHERE.test(t) ? 'where' : null;
  const human = HUMAN.test(t), wrongPerson = WRONG_PERSON.test(t), already = ALREADY.test(t) && !notOrdered;
  const offTopic = OFF_TOPIC.test(t);
  // "Who won today?" and "I will pay now" mention a time but do not ask for a delivery slot.
  if (!when.slot && (offTopic || (prepaid && offsetOf(when.date ?? '1970-01-01', ctx.now) === 0))) when = { ...when, date: undefined };
  if (prepaid && ASAP.test(t) && !SLOT_RX.some(([r]) => r.test(t))) when = { ...when, date: undefined, slot: undefined };
  const positive = t.replace(/no (?:problem|issue|worries|prob)|koi (?:baat|dikkat|problem) nahi/g, ' yes ');
  const thumbs = /[👍✅👌🙏]/u.test(text);
  // The word "yes" is there, but it is not a yes: "I didn't say yes", "ok wait". A yes books a delivery, so doubt means asking again.
  const unsaid = UNSAID.test(t), affirm = ctx.expecting === 'landmark' && bareYes(text) || !unsaid && !HOLD_ON.test(t) && !ASKING.test(t) && (AFFIRM.test(positive) || thumbs || BARE_HO.test(lone) || /^s+$/.test(lone));
  const doubt = unsaid || YES_BUT.test(t) || HOLD_ON.test(t) || ASKING.test(t) || DOUBT.test(t), yesless = positive.replace(EVERY_YES, ' ').match(/[\p{L}\p{M}']+/gu) ?? [];
  const agrees = affirm && !doubt && (thumbs || /^s+$/.test(lone) || OPENS.test(positive) || yesless.filter((w) => !AROUND.has(w)).length <= 1);
  const negate = !unsaid && NEGATE.test(positive) || /[👎❌]/u.test(text);
  const addressOk = !address?.line1 && mentionsAddress && affirm && !negate && !/(?:sahi|theek|correct|right) (?:kar|karo|kijiye|kar\w*)(?![a-z])|\bkya$|\?/.test(t) || SAME_ADDRESS.test(t) && !/kya\b|\?|not (?:correct|right)|(?:address|pata) nahi/.test(t);
  const noLandmark = (ctx.addressMode && text.search(NO_LANDMARK) >= 0) || ctx.expecting === 'landmark' && !address?.landmark && !address?.line1 && (NEGATE.test(t) || /^(?:none|nothing|nil|skip|na)$/.test(t));
  const wants = WANTS.test(t) && !cancel;
  const abuse = ABUSE.test(t);
  const thanks = THANKS.test(t);
  const bare = words.length <= 6 && (affirm || negate || thanks);
  const understood = optOut || abuse || discount || notOrdered || cancel || keep || prepaid || noOnline || noCash(t) || human || wrongPerson || already || !!question || offTopic
    || !!when.date || !!when.slot || !!address || addressOk || noLandmark || bare || wants;
  return {
    lang: detectLang(text, ctx.lang), optOut, abuse, discount, notOrdered, cancel, keep, prepaid, noOnline, noCash: noCash(t), human, wrongPerson, already, question, offTopic, thanks,
    affirm, negate, agrees, doubt, wants, addressOk, noLandmark, date: when.date, slot: when.slot, conflict: when.conflict, address, understood,
  };
}
const noCash = (t: string) => NO_CASH.test(t);
export { checkDate, offsetOf };
