import { norm, rx } from './nlu.ts';

/** What customers write while the courier is on the way, at the door, or has just gone. Read only once a visit is booked. */
export type Arrival = 'missing' | 'personal' | 'received' | 'lost' | 'outside' | 'left' | 'gate';

const WHO = `(?:courier|delivery (?:boy|man|guy|person|agent)|delivery ?wala|rider|driver|he|she|they|bhaiya)`, WHO_HI = `(?:कूरियर|डिलीवरी(?: वाला| बॉय| वाले)?|वह|वो)`, WHO_TA = `(?:கூரியர்|டெலிவரி(?: பாய்| ஆள்)?|அவர்)`;
const SHOWN = rx(`(?:marked|shows?|showing|says|status|app)(?: \\S+){0,4} delivered|delivered (?:dikha|bata|likha)\\w*(?: \\S+)?`, `(?:डिलीवर्ड|डिलीवर)(?: हो गया)? (?:दिखा|बता|लिखा)\\S*`, `டெலிவரி ஆனதாக|டெலிவர்ட்`);
const NOT_GOT = rx(`not (?:received|got|get|reached|come|here|with me)|(?:didn'?t|did not|haven'?t|have not|never) (?:got|get|receive\\w*|come)|(?:got|received) nothing|no parcel|nahi (?:mila|aaya|pahuncha)|nahin (?:mila|aaya)|kidaikk?ala|varala`, `नहीं (?:मिला|आया|पहुँचा|पहुंचा)`, `கிடைக்கவில்லை|கிடைக்கல|வரவில்லை|வரல`);
const PERSONAL = rx(`(?:his|her|their|own|personal|private|uska|uske|apne|apna|unka|unke|avar)(?: \\S+){0,2} (?:upi|qr|gpay|google pay|phonepe|phone pe|paytm|number pe|account|scanner)`, `(?:अपने|अपना|उसके|उसका|पर्सनल|निजी)(?: \\S+){0,2} (?:यूपीआई|क्यूआर|गूगल पे|फ़ोनपे|फोनपे|पेटीएम|खाते|अकाउंट|नंबर)`, `(?:சொந்த|அவருடைய|அவரோட|பர்சனல்)(?: \\S+){0,2} (?:யுபிஐ|க்யூஆர்|ஜிபே|கணக்கு|எண்)\\S*`);
const RECEIVED = rx(`(?:i |we |have |just |already )*(?:received|got|collected)(?: \\S+){0,3} (?:parcel|package|packet|order|delivery|it|item)|(?:parcel|package|packet|order|delivery|it)(?: \\S+){0,2} (?:received|arrived|reached me)|(?:parcel|package|order|saman|samaan|delivery) (?:mil gay[ai]|mil chuk[ai]|aa gay[ai])(?: \\S+)?|parcel (?:kidaichiduchu|vandhuduchu|vanduchu)`, `(?:पार्सल|सामान|ऑर्डर|पैकेट|डिलीवरी) (?:मिल गया|मिल गई|मिल चुका|आ गया)(?: \\S+)?`, `(?:பார்சல்|ஆர்டர்|பொருள்) (?:கிடைத்துவிட்டது|கிடைத்தது|கிடைச்சிடுச்சு|வந்துவிட்டது|வந்துடுச்சு)`);
const LOST = rx(`${WHO}(?: \\S+){0,2} (?:can'?t|cannot|can not|could not|couldn'?t|unable to|not able to|not) (?:find|locate|finding|reach)(?: \\S+){0,4}|${WHO}(?: \\S+){0,2} (?:is lost|lost|asking (?:for )?(?:my |the |our )?(?:location|address|way|directions?|landmark))(?: \\S+){0,3}|${WHO}(?: ko)?(?: \\S+){0,2} (?:ghar|address|location|rasta) nahi(?:n)? mil\\w*(?: \\S+){0,2}`, `${WHO_HI}(?: को)?(?: \\S+){0,2} (?:घर|पता|रास्ता|लोकेशन) (?:नहीं|नही) मिल\\S*(?: \\S+){0,2}`, `${WHO_TA}(?: \\S+){0,2} (?:வீடு|வீட்டை|முகவரி|வழி)(?: \\S+){0,2} (?:தெரியவில்லை|தெரியல|கண்டுபிடிக்க)\\S*`);
const OUTSIDE = rx(`${WHO}(?: \\S+){0,2} (?:asking|asks|wants|telling|told|saying|calling)(?: me)?(?: \\S+){0,2} (?:come|go) (?:down\\w*|out\\w*|to the gate)(?: \\S+){0,3}|${WHO}(?: \\S+){0,2} (?:standing|waiting|bahar|neeche|gate pe|gate par|darwaze)(?: \\S+){0,6}|${WHO}(?: \\S+){0,2} (?:asking|asks|wants)(?: me)?(?: for)?(?: the)? (?:money|cash|payment)|${WHO}(?: \\S+){0,2} (?:paise|paisa|cash) (?:maang|mang)\\w*(?: \\S+){0,2}|${WHO}(?: \\S+){0,2} (?:neeche|niche|bahar) (?:bula|aane)\\w*(?: \\S+){0,3}`, `${WHO_HI}(?: \\S+){0,2} (?:बाहर|नीचे|गेट पर|दरवाज़े पर|दरवाजे पर)(?: \\S+){0,5}|${WHO_HI}(?: \\S+){0,2} (?:पैसे|कैश) माँ?ं?ग\\S*(?: \\S+){0,2}`, `${WHO_TA}(?: \\S+){0,2} (?:வெளியே|கீழே|வாசலில்)\\S*(?: \\S+){0,3}|${WHO_TA}(?: \\S+){0,2} (?:பணம்|காசு) கேட்\\S*`);
const LEFT = rx(`${WHO}(?: \\S+){0,2} (?:left|went away|ran away|gone|drove off|went back)(?: \\S+){0,5}|${WHO}(?: \\S+){0,2} (?:chala gaya|chale gaye|bhaag gaya|wapas gaya|laut gaya)(?: \\S+){0,3}`, `${WHO_HI}(?: \\S+){0,2} (?:चला गया|चले गए|भाग गया|लौट गया|वापस गया)(?: \\S+){0,3}`, `${WHO_TA}(?: \\S+){0,2} (?:போயிட்டார்|போய்விட்டார்|சென்றுவிட்டார்|போயிட்டாரு)`);
const GATE = rx(`(?:gate|door|building|society|lift|entry|lobby|tower)(?: \\S+)? (?:code|pin|password|passcode)(?: is| hai|:)? ?#?[0-9]{2,8}#?(?: hai)?`, `(?:गेट|सोसाइटी|लिफ्ट)(?: का)? (?:कोड|पिन|पासवर्ड)(?: है)? ?[0-9]{2,8}(?: है)?`, `(?:கேட்|லிஃப்ட்) (?:கோட்|பின்) ?[0-9]{2,8}`);
const NUMBER = rx(`(?:(?:my|mera|meri|new|naya|alternate|other|another|different|second) )+(?:phone |mobile |contact |whatsapp )?(?:number|no|num)(?: \\S+){0,3} (?:\\+?91 ?)?[6-9][0-9]{4} ?[0-9]{5}|(?:call|phone|contact|ring)(?: \\S+){0,2} (?:on|at|to|pe|par) (?:\\+?91 ?)?[6-9][0-9]{4} ?[0-9]{5}`, `(?:मेरा|नया|दूसरा)(?: \\S+){0,3} नंबर(?: \\S+){0,2} (?:\\+?91 ?)?[6-9][0-9]{4} ?[0-9]{5}`, `(?:என்|புதிய|வேறு)(?: \\S+){0,2} (?:எண்|நம்பர்)(?: \\S+){0,2} (?:\\+?91 ?)?[6-9][0-9]{4} ?[0-9]{5}`);

const clean = (text: string) => norm(text).replace(/[^\p{L}\p{M}\p{N}'+#?\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
export function arrival(text: string): Arrival | null {
  const t = clean(text), not = NOT_GOT.test(t);
  if (SHOWN.test(t) && not) return 'missing';
  if (PERSONAL.test(t)) return 'personal';
  if (GATE.test(t)) return 'gate';
  if (LOST.test(t)) return 'lost';
  if (LEFT.test(t)) return 'left';
  if (OUTSIDE.test(t)) return 'outside';
  // "Has the parcel arrived?" and "I got a message about the parcel" are not a delivery.
  return RECEIVED.test(t) && !not && !/\?|\b(?:when|will|message|sms|msg|call|link|if|kab|wrong|damaged|broken|empty|open)\b|कब|எப்போ/u.test(t) ? 'received' : null;
}
/** Another phone number to reach them on. We cannot change it in the TMS, so a person has to tell the hub. */
export const newNumber = (text: string) => NUMBER.test(clean(text));
