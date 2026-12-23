import { norm, rx } from './nlu.ts';
import type { Account, Claim, Reason } from './types.ts';

/**
 * The failure reason is one person's word: the courier's. The customer is the only other witness, and we are already
 * talking to them. This file notices when they contradict the reason, or admit it. It is a claim, never proof:
 * nothing here blames a courier, changes a booking or is said back to the customer beyond a thank you.
 */
const NO = `(?:nahi|nahin|nai|nhi)`;
const WHO = `(?:courier|delivery|driver|rider|guy|boy|man|person|agent|partner|he|they|you|u)`;
/** Hindi, Hinglish and Tamil say "no call came" and "no courier came" with the same verb, so calls are ruled out by name. */
const NOT_A_PERSON = `(?!(?:\\S+ ){0,3}(?:call|phone|message|msg|otp|sms|link|refund|samajh)\\b)`;

const CLAIMS: [Claim, Reason[] | null, RegExp][] = [
  ['no_visit', null, rx(
    `(?:nobody|no ?one|none|no ${WHO}(?: \\w+)?) (?:\\S+ ){0,2}(?:came|visited|showed up|turned up|arrived|knocked|rang the)|${WHO} (?:\\S+ )?(?:never|didn'?t|did not) (?:even )?(?:come|came|visit\\w*|show\\w* up|turn\\w* up|reach\\w*|arrive\\w*|knock\\w*|ring the|rang the)|never (?:even )?(?:came|visited|showed up|turned up)|no (?:delivery )?attempt|fake (?:\\w+ )?(?:attempt|update|remark|status|delivery|entry)|(?:is|are|was) lying|lied|liar|${NOT_A_PERSON}(?:koi|kisi|courier|delivery|rider|banda|aap log|tum log|wo|woh|vo)(?: \\S+){0,3} ${NO} (?:\\S+ )?(?:aaya|aya|aaye|aaya tha|aata|aate|pahuncha)|(?:aaya|aya|aaye|aata|aate) (?:hi |to |toh )?${NO}|jh(?:oo|u)th?\\w*|yaarum var(?:ala|alai|avillai|ave illa)\\w*`,
    `(?:कोई|कूरियर|कुरियर|डिलीवरी)(?: (?!कॉल|फोन|मैसेज|समझ)\\S+){0,3} नहीं (?:आया|आए|आये|पहुंचा)|(?:आया|आए|आये) (?:ही |तो )?नहीं|घंटी (?:ही )?नहीं|झूठ\\S*|झूठा`,
    `(?:யாரும்|யாருமே|கூரியர்|டெலிவரி)(?: \\S+){0,2} (?:வரவில்லை|வரவே|வரல)|பொய்`)],
  ['no_call', ['CUSTOMER_NOT_REACHABLE'], rx(
    `(?:nobody|no ?one) (?:\\S+ )?(?:called|phoned)|${WHO} (?:\\S+ )?(?:never|didn'?t|did not) (?:even )?(?:call|phone)\\w*|(?:didn'?t|did not|never|haven'?t) (?:get|got|receive|received|gotten) (?:any |a |a single |even )*(?:missed )?(?:phone )?calls?|(?:not a single|no) (?:missed |phone )*calls?|phone was (?:\\S+ )?on(?! (?:silent|mute|vibrat\\w*|charg\\w*|flight|dnd|airplane))|(?:call|phone)(?: (?:hi|to|toh|bhi|tak))? ${NO} (?:aaya|aya|aayi|kiya|mila|ki)|phone (?:to |toh )?(?:on|chalu) (?:hi )?tha|(?:call|phone) var(?:ala|avillai)\\w*`,
    `(?:कॉल|फोन)(?: (?:ही|तो|भी|तक))? नहीं (?:आया|आई|किया|मिला)|फोन (?:तो )?(?:चालू|ऑन) (?:ही )?था`,
    `(?:போன|ஃபோன|கால|அழைப்ப)\\S*(?: \\S+)? (?:வரவில்லை|வரல|வரவே)`)],
  ['was_home', ['CUSTOMER_NOT_REACHABLE'], rx(
    `(?:i|we|my \\w+|someone|everyone|family) (?:was|were) (?:(?!not|never|going|coming|leaving|heading|reaching|away|out)\\S+ ){0,2}home|ghar (?:pe|par|mein|me|m) (?:hi |to |toh )*(?:tha|thi|the)(?! ${NO})|veetla(?: \\w+)? irundh?\\w+`,
    `घर (?:पर|पे|में) (?:ही |तो )*(?:था|थी|थे)(?! नहीं)`, `வீட்டில\\S* (?:தான் )?(?:இருந்தேன்|இருந்தோம்)`)],
  ['not_refused', ['CUSTOMER_REFUSED'], rx(
    `(?:didn'?t|did not|never|haven'?t|have not) (?:\\S+ )?(?:refuse|reject|decline|cancel)\\w*|who refused|(?:never|didn'?t|did not) (?:say|said|tell|told)(?: \\S+){0,4} (?:don'?t want|do not want|didn'?t want|refuse\\w*|cancel\\w*|return\\w*|no)|(?:mana|refuse|reject|cancel)(?: \\w+)? ${NO} (?:kiya|ki|kia)|kab (?:mana|refuse|cancel)|(?:mana|refuse|cancel) kab|chahiye (?:aisa )?(?:kabhi )?${NO} (?:bola|kaha)`,
    `(?:मना|रिफ्यूज|कैंसिल|इनकार)(?: \\S+)? नहीं (?:किया|की)|कब मना|मना कब|चाहिए (?:ऐसा )?(?:कभी )?नहीं (?:कहा|बोला)`,
    `மறுக்கவில்லை|மறுக்கல|வேண்டாம்(?: என்று|னு) (?:\\S+ )?சொல்ல(?:வில்லை|ல)`)],
  ['had_cash', ['COD_NOT_READY'], rx(
    `(?:cash|money|amount) was (?:(?!not|n't)\\S+ )?(?:ready|there|with me|available)|had (?:the |full |exact |enough )*(?:cash|money|amount)|(?:cash|paise|paisa) (?:to |toh |poora |pura |poore |ready |taiyar )*(?:tha|the)(?! ${NO})`,
    `(?:पैसे|पैसा|कैश|नकद) (?:तो |पूरे |तैयार )*(?:थे|था)(?! नहीं)`, `(?:பணம|காசு)\\S* (?:தயாராக |ரெடியா |ரெடியாக )?இருந்தது`)],
  ['not_rescheduled', ['FUTURE_DELIVERY_REQUESTED'], rx(
    `(?:didn'?t|did not|never) (?:ask|asked|say|said|tell|told|request\\w*)(?: \\S+){0,5} (?:later|re-?schedul\\w*|postpone|delay|another day|tomorrow|wait)|(?:didn'?t|did not|never) (?:re-?schedul\\w*|postpone\\w*)|baad (?:mein|me|m)(?: \\S+){0,4} ${NO} (?:bola|kaha|bataya)|maine kab (?:bola|kaha)`,
    `बाद में(?: \\S+){0,4} नहीं (?:कहा|बोला|बताया)|मैंने कब (?:कहा|बोला)`, `(?:பிறகு|அப்புறம்|பின்னர்)(?: \\S+){0,4} சொல்ல(?:வில்லை|ல)`)],
  ['not_what_happened', null, rx(
    `not what happened|(?:that|this|it)(?:'?s| is| was)? not true|(?:that|this)(?:'s| is) a lie|aisa (?:kuch |to |toh )?${NO} hua`, `ऐसा (?:कुछ |तो )?नहीं हुआ`, `அப்படி (?:எதுவும் )?நடக்க(?:வில்லை|ல)`)],
];
const ADMITS = rx(
  `missed (?:the|your|ur|his|a|my) (?:call|delivery)|(?:nobody|no ?one) was (?:\\S+ )?(?:home|there|available)|(?:i|we) (?:wasn'?t|weren'?t|was not|were not) (?:\\S+ ){0,2}(?:home|there|available|around|in)|(?:i|we) (?:was|were) (?:\\S+ )?(?:travell?ing|out|away|busy|sleeping|asleep|driving|in a meeting|at (?:work|office|the office))|phone was (?:\\S+ )?(?:off|dead|silent|on silent|on mute|on charg\\w*|not reachable)|battery (?:was )?(?:died|dead|low)|couldn'?t (?:pick|answer|take)\\w*|ghar (?:pe|par|mein|me)(?: \\w+)? ${NO} (?:tha|thi|the)|phone (?:band|off|silent|switch(?:ed)? off)(?: \\w+)? tha|(?:phone|call) ${NO} (?:utha|uthaa|le paya|dekha)\\w*|veetla illa\\w*`,
  `घर (?:पर|पे|में)(?: \\S+)? नहीं (?:था|थी|थे)|फोन (?:बंद|ऑफ|साइलेंट)(?: \\S+)? था|(?:फोन|कॉल) नहीं उठा\\S*`,
  `வீட்டில\\S* (?:யாரும் )?(?:இல்லை|இல்ல(?!ா))|(?:போன|ஃபோன)\\S* (?:ஆஃப்|சைலண்ட்|எடுக்கவில்லை|எடுக்கல|அணைந்)`);

export interface Statement { claims: Claim[]; admits: boolean }
/** What one message says about the failed visit. Claims that do not bear on the recorded reason are dropped. */
export function statement(text: string, reason: Reason): Statement {
  const t = norm(text).replace(/[^\p{L}\p{M}\p{N}'\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return { claims: CLAIMS.filter(([, reasons, r]) => (!reasons || reasons.includes(reason)) && r.test(t)).map(([c]) => c), admits: ADMITS.test(t) };
}
/** Adds a statement to the customer's account. Someone who says both ("I was home but my phone was off") counts for neither side. */
export function recordAccount(old: Account | undefined, s: Statement): Account | undefined {
  if (!s.claims.length && !s.admits) return old;
  const claims = [...new Set([...(old?.claims ?? []), ...s.claims])], admits = s.admits || !!old?.admits;
  return { claims, admits, verdict: claims.length ? (admits ? 'unclear' : 'disputes') : 'agrees' };
}

/** They have already told us nobody called or came, so asking again would only show we were not listening. */
export const saysNobodyCame = (a: Account | undefined) => !!a?.claims.some((c) => c === 'no_visit' || c === 'no_call');
/** Reads the reply to the one question we ask after the rescue. Anything longer or unclear is left to the normal conversation. */
export function visitAnswer(text: string, firstReply: boolean): 'yes' | 'no' | 'unsure' | null {
  const t = norm(text).replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ').trim();
  const digit = /^([123])$/.exec(t)?.[1];
  if (digit) return ({ 1: 'yes', 2: 'no', 3: 'unsure' } as const)[digit as '1'];
  if (!firstReply || t.split(/\s+/).length > 3) return null;
  if (NOT_SURE.test(t)) return 'unsure';
  if (NO_ANSWER.test(t)) return 'no';
  return YES_ANSWER.test(t) ? 'yes' : null;
}
const NOT_SURE = rx(`not sure|don'?t know|dont know|no idea|maybe|pata ${NO}|${NO} pata`, `पता नहीं|नहीं पता`, `தெரியவில்லை|தெரியல|தெரியாது`);
const NO_ANSWER = rx(`no|nope|nobody|no ?one|${NO}|illa|illai`, `नहीं|नही`, `இல்லை|இல்ல`);
const YES_ANSWER = rx(`yes|yeah|yep|haan|haa|han|came|called|aaye the|aaya tha|aama|aamam`, `हां|हा|जी`, `ஆம்|ஆமா|வந்தார்|வந்தாங்க`);

/** Lower end of the 95% Wilson interval: 1 dispute out of 1 reply ranks below 12 out of 20. */
export function atLeast(k: number, n: number, z = 1.96): number {
  if (!n) return 0;
  const p = k / n, z2 = z * z;
  return Math.max(0, (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n));
}
