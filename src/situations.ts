import { norm, rx } from './nlu.ts';

/**
 * The things customers say that are neither a slot, an address nor a yes: "is this a scam?", "leave it with the guard",
 * "your man asked for ₹50 extra", "not now". Each one either gets an honest answer, travels to the courier as a note,
 * or goes to a person. None of them may be guessed into a booking or a cancellation.
 */
export type Ask = 'trust' | 'time' | 'open_box' | 'change_item' | 'price' | 'return_later' | 'map' | 'replace' | 'options';
export type Request = 'guard' | 'neighbour' | 'reception' | 'family' | 'call_first';
export interface Situation { ask: Ask | null; serious: 'loss' | 'courier' | 'parcel' | 'paid' | 'door' | null; request: Request | null; later: boolean; anytime: boolean; noCalls: boolean; moved: boolean; upset: boolean; foreign: string | null; ill: boolean; excuse: boolean; why: 'mistake' | 'other' | null; oops: boolean }

const ASK: [Ask, RegExp][] = [
  ['map', rx(`https?:\\S*(?:maps|goo\\.gl)\\S*|(?:live |current |google )?location|google maps?|pin drop|drop(?:ping)? (?:a |the )?pin`, `लोकेशन`, `லொகேஷன்`)],
  ['trust', rx(
    `(?:is|are) (?:this|it|that|you|u)(?: \\S+){0,3} (?:genuine|real|legit|scam|fake|fraud|spam)|(?:asli|genuine|sach|real) (?:hai|h|message|msg)|scam ?\\?|fraud ?\\?|(?:scam|fraud|fake|farzi) (?:hai|lag|to nahi|hai kya|wala)(?: \\S+)?|(?:real|genuine|legit|fake) (?:company|courier|message|number)|(?:don'?t|dont|not|can'?t|cannot|how (?:do|can) i) trust|en (?:number|no) ep(?:di|padi|padi)|(?:looks?|seems?|sounds?|feels?|think)(?: \\S+){0,4} (?:scam|fraud|fake|spam)|(?:how|where|who)(?: \\S+){0,5} my (?:number|no|num|contact|phone)|(?:mera|my) (?:number|no|num)(?: \\S+)? (?:kahan|kaha|kaise|kisne)(?: \\S+)?|otp|unmaiya\\w*`,
    `असली|धोखा(?: \\S+)?|फ्रॉड|फर्जी|मेरा नंबर (?:\\S+ )?(?:कहां|कैसे|किसने)|नंबर कहां से|भरोसा|ओटीपी`, `உண்மையா|மோசடி|(?:என்|எங்கள்) (?:நம்பர்|எண்)\\S* எப்படி|ஓடிபி`)],
  ['return_later', rx(
    `(?:return\\w*|send(?: it| this)? back|exchange\\w*|wapas)(?: \\S+){0,4} (?:after|later|baad)(?: \\S+)*|(?:if|agar)(?: \\S+){0,7} (?:return|send(?: it| this)? back|wapas|exchange)(?: \\S+)*|return (?:policy|option|possible)|(?:doesn'?t|dont|don'?t|not|does not) (?:fit|like)(?: it)?|pasand (?:nahi|na) (?:aaya|aayi|aaye|ho)(?: \\S+)*|(?:after|baad)(?: \\S+){0,3} (?:return|wapas)(?: \\S+)*`,
    `(?:अगर|बाद में)(?: \\S+){0,6} (?:वापस|वापसी|रिटर्न)(?: \\S+)*|पसंद (?:नहीं|न|ना) (?:आया|आई|आए)(?: \\S+)*`, `பிடிக்கலை|பிடிக்கவில்லை என்றால்`)],
  ['open_box', rx(
    `(?:open|check|inspect|try)(?: \\S+){0,4} (?:before|first)|try (?:it|this|them) on|before (?:i |we )?pay\\w*|open(?:ing)? (?:the |my |this )?(?:box|parcel|packet|package)|open box|khol ?(?:ke|kar|kr)(?: \\S+)*|khol sak\\w*|pirichu|open panni`,
    `खोल\\s?(?:कर|के)(?: \\S+)*|खोल सक\\S*`, `பிரித்து|பிரிச்சு|திறந்து`)],
  ['change_item', rx(
    `(?:change|exchange|replace|want|need|get)(?: \\S+){0,5} (?:size|colou?r|model|variant|quantity)|(?:size|colou?r|rang)(?: \\S+){0,2} (?:change|badal\\w*|chahiye)|(?:small|medium|large|x+l|size \\w+) instead|instead of (?:the )?(?:small|medium|large|x+l)|(?:in )?(?:black|blue|red|white|green|pink|grey) (?:colou?r|one|wala) (?:chahiye|instead|please|not)`,
    `(?:साइज|रंग|कलर)(?: \\S+){0,2} (?:बदल|दूसरा|चाहिए)\\S*`, `(?:கலர|சைஸ|நிற)\\S*(?: \\S+)? (?:மாற்ற|மாத்த|வேணும்|வேண்டும்)`)],
  ['price', rx(
    `why(?: \\S+){0,4} (?:rs\\.? ?)?\\d{2,5}(?: \\S+)*|(?:showed|showing|shown|was)(?: \\S+)? (?:only |rs\\.? ?)?\\d{2,4}(?!\\d)|(?:price|amount|bill)(?: \\S+){0,3} (?:wrong|different|incorrect|galat|zyada|jyada|high|higher)|itna (?:zyada|jyada|mehenga)`,
    `(?:कीमत|दाम|बिल)(?: \\S+){0,2} (?:गलत|ज्यादा)`, `விலை(?: \\S+){0,2} (?:தப்பு|தவறு|அதிக)`)],
  ['replace', rx(
    `(?:want|need|send|give|get)(?: me)? (?:a |an |the )?(?:new|another|fresh|good) (?:one|piece)|(?:will|can|could|please)(?: \\S+){0,3} (?:replace|exchange)(?: \\S+)?|replace(?:ment| it| this)|(?:naya|nayi|doosra|dusra) (?:piece|wala|bhej\\w*|chahiye|do|dedo)|badal ?(?:ke|kar|kr) (?:do|dedo|dijiye|doge)|maat(?:hi|ti) (?:kud\\w*|tha\\w*)`,
    `(?:नया|दूसरा) (?:पीस|वाला|भेज\\S*|चाहिए|दो)|बदल ?कर (?:दो|दे\\S*)`, `(?:புதுசு|புதியது|வேற ஒண்ணு) (?:வேணும்|வேண்டும்|அனுப்ப\\S*)|மாற்றி (?:தா|கொடு)\\S*`)],
  ['options', rx(
    `(?:so |then |now )?what (?:should|can|do|shall|must) i do(?: now| then)?|what now|what do you need(?: from me)?|what are my options|(?:ab |to |toh |phir )?(?:main |mai |mujhe )?kya (?:karu|karun|karoon|karna (?:hai|hoga|padega|chahiye))|naan enna (?:panna|pann)\\w*|enna panna(?:lam|num|num|radhu)`,
    `(?:मैं |मुझे |अब |तो )?क्या (?:करूं|करना (?:है|होगा|चाहिए|पड़ेगा))`, `(?:நான் |இப்போ |இப்போது )?என்ன (?:செய்ய|பண்ண)\\S*`)],
  ['time', rx(
    `(?:what|which|exact|exactly what|kis|kya) (?:exact )?time|(?:delivery|time) (?:window|timings?|slot timings?)|kitne (?:baje|bje)|at what time|(?:time|timing) (?:kya|exact)|enna (?:time|neram)\\w*|ethana(?:i)? mani\\w*|evlo mani`,
    `कितने बजे|किस समय|किस टाइम`, `எத்தனை மணி|என்ன நேரம்`)],
];

const KIN = `(?:father|mother|dad|mom|mum|grand\\w+|husband|wife|son|daughter|brother|sister|uncle|aunt\\w*|papa|mummy|mumm?y|dada|dadi|nana|nani|bhai|pati|patni|appa|amma|thatha|paatti)`;
const LOSS = rx(`passed away|pass away|${KIN}(?: \\S+){0,2} (?:died|expired|no more|dead)|funeral|death in (?:the |my |our )?family|dehant|nidhan|guzar ga\\w*|(?:iranthu|erandhu|irandhu)\\w*`, `देहांत|निधन|गुजर ग\\S*|मृत्यु|मौत`, `இறந்து|காலமான|மரணம்`);
const COURIER = rx(
  `rude\\w*|misbehav\\w*|(?:was |very )?abusive|abused|shout\\w*|yell(?:ed|ing|s)?|threat\\w*|harass\\w*|was drunk|bribe|(?:ask\\w*|demand\\w*|took|taking|charg\\w*|want\\w*)(?: \\S+){0,6} (?:extra|more (?:money|than)|tip)|(?:extra|zyada|jyada)(?: \\S+){0,2} (?:maang\\w*|mang\\w*|liy\\w*|le liy\\w*)|bad ?tam\\w*|ga+li(?: \\S+)? (?:di|de|diya|dee)`,
  `बदतमीज\\S*|गाली|(?:ज्यादा|अधिक|अतिरिक्त|एक्स्ट्रा)(?: \\S+){0,2} (?:मांग|लिए|लिये|ले लि)\\S*|धमक\\S*`, `(?:அதிக|கூடுதல|எக்ஸ்ட்ரா)\\S*(?: \\S+){0,2} (?:கேட்ட|வாங்கின)|மரியாதை இல்ல|திட்டின`);
const PARCEL = rx(
  `(?:box|parcel|packet|package|product|item|seal)(?: \\S+){0,4} (?:empty|damaged|broken|torn|tampered|missing|fake|duplicate)|(?:got|received|gave)(?: \\S+){0,3} (?:wrong|damaged|broken|empty|different) (?:item|product|parcel|one|box)|(?:wrong|different|damaged|broken) (?:item|product|parcel|thing|colou?r|size)(?: \\S+){0,2} (?:came|received|delivered|arrived|aaya|mila)|(?:delivered|brought|sent|dropped)(?: \\S+){0,2} (?:wrong|damaged|broken|empty|different) (?:item|product|parcel|one|box)|(?:khali|toota|tuta|phata)(?: \\S+)? (?:dabba|box|parcel|saman|samaan)|galat (?:saman|samaan|product|item)`,
  `(?:डिब्बा|पार्सल|सामान)(?: \\S+){0,2} (?:खाली|टूटा|फटा|खराब)|गलत सामान`, `(?:பாக்ஸ்|பார்சல்|பொருள்)(?: \\S+){0,2} (?:காலி|உடைந்|கிழிந்)|தப்பான பொருள்`);
const PAID = rx(
  `paid already|already(?: \\S+){0,3} (?:pay\\w*|paid|kattit?\\w*)|(?:money|amount|paise|paisa)(?: \\S+){0,3} (?:deducted|debited|kat ga\\w*|cut)|pehle (?:hi|se)(?: \\S+){0,2} (?:pay|paid|payment|paise)(?: \\S+)*|(?:paise|paisa) de (?:diy\\w*|chuk\\w*)|panam (?:already |munnadiye )?katt?it?\\w*`,
  `(?:पैसे|पैसा|पेमेंट|भुगतान)(?: \\S+){0,2} (?:दे चुक|दे दिए|दे दिये|कर चुक|कर दिया)\\S*`, `(?:பணம்|காசு)(?: \\S+){0,2} (?:கட்டி|கொடுத்து|செலுத்தி)\\S*`);

const ILL = rx(
  `(?:i am|i'm|im|we are|we're|${KIN}(?: is)?|he is|she is)(?: \\S+){0,2} (?:in|at)(?: the)? hospital|hospital (?:me|mein|m) (?:hu|hoon|hai|hain|bharti|admit)\\w*|hospitali[sz]ed|admitted|surgery|(?:had|met with) an? accident|accident ho gay\\w*|(?:very |so |am |i'm |is |not feeling )(?:sick|ill|unwell)|not (?:keeping |feeling )?well|b[ie]+mar|fever|bukhar|tabiyat(?: \\S+)? (?:kharab|theek nahi)|udambu sari\\w*(?: \\S+)?`,
  `(?:अस्पताल|हॉस्पिटल) में|बीमार|बुखार|(?:तबीयत|तबियत)(?: \\S+)? (?:खराब|ठीक नहीं)|एक्सीडेंट`, `(?:மருத்துவமனையில|ஆஸ்பத்திரியில)\\S*|உடம்பு (?:சரியில்ல|முடியல)\\S*|விபத்து|காய்ச்சல்`);
/** Someone is outside right now and wants a code, or the customer asks whether the person outside is ours. */
const DOOR = rx(
  `(?:some ?one|some ?body|man|guy|person|boy|he|she|they|stranger)(?:'?s)?(?: \\S+){0,10} (?:asking|asks|wants?|demanding|needs?)(?: \\S+){0,5} (?:otp|code|pin)|(?:some ?one|some ?body|(?:a|some|one|this) (?:man|guy|person|boy|stranger))(?:'?s)?(?: \\S+){0,4} (?:at|outside|near) (?:my |the |our )?(?:door|gate|house|home|flat)|(?:darwaz[ae]|darvaz[ae]|gate|ghar|bahar)(?: \\S+){0,8} (?:otp|code)(?: \\S+){0,3} (?:maa?ng\\w*|puch\\w*|pooch\\w*)|(?:otp|code) (?:\\S+ )?(?:maa?ng|puch|pooch) ?rah\\w*|(?:koi|ek aadmi|ek banda)(?: \\S+){0,3} (?:darwaz[ae]|gate|ghar ke bahar)(?: \\S+){0,3}|(?:otp|code) (?:kek|kaek|ket)\\w*`,
  `(?:ओटीपी|otp|कोड) (?:\\S+ )?(?:मांग|पूछ) ?रह\\S*|(?:कोई|एक आदमी)(?: \\S+){0,3} (?:दरवाजे|गेट|घर के बाहर)(?: \\S+){0,3}`,
  `(?:ஓடிபி|otp|கோட்)\\S*(?: \\S+){0,2} (?:கேட்கி|கேக்கு|கேக்கிறா)|(?:யாரோ|ஒருவர்|ஒருத்தர்)(?: \\S+){0,3} (?:வாசல|வாசலில்|கதவு)`);
const MISTAKE = rx(
  `(?:order\\w*|bought|book\\w*)(?: \\S+){0,4} (?:by mistake|mistakenly|accident\\w*|twice)|(?:by mistake|mistakenly|accident\\w*|galti se)(?: \\S+){0,4} order\\w*|(?:order\\w*)(?: \\S+){0,3} galti se(?: \\S+){0,3}|(?:wrong|galat)(?: \\S+){0,3} order(?:ed| kiya| kar diya| ho gaya)|ordered (?:the )?wrong(?: \\S+){0,2}|duplicate order|(?:it was |was )?(?:a |my )mistake|by mistake|galti (?:se )?ho gay\\w*|(?:theriyama|theriyaama|thavarudhala)\\w*(?: \\S+){0,2}`,
  `(?:गलती से)(?: \\S+){0,4}|गलत (?:ऑर्डर|सामान ऑर्डर)(?: \\S+){0,3}`, `(?:தெரியாம|தவறுதலா)\\S*(?: \\S+){0,3}`);
const WHY = rx(
  `(?:found|got|getting|bought|buy)(?: \\S+){0,4} (?:cheaper|elsewhere|another|locally|somewhere else|shop|store)|(?:got|bought|have) (?:a |the )?(?:new )?(?:one|another) already|too (?:late|expensive|costly|slow)|took (?:too|so) long|(?:already )?(?:have|got|bought) (?:one|another|it) (?:already|now)|already (?:have|got|bought) (?:one|another|it)|kahin aur se(?: \\S+){0,3}|dukaa?n se(?: \\S+){0,3}|(?:bahut |bohot )?(?:mehenga|mahanga|der)(?: \\S+){0,2}|(?:vera|vere) (?:idathula|kadaila)(?: \\S+){0,2}`,
  `कहीं और से(?: \\S+){0,3}|दुकान से(?: \\S+){0,3}|(?:बहुत )?(?:महंगा|देर)(?: \\S+){0,2}`, `(?:வேற|வேறு) (?:இடத்தில|கடையில)\\S*(?: \\S+){0,2}|(?:லேட்|தாமதம்)\\S*(?: \\S+)?`);
/** "I cancelled by mistake" is the opposite of a cancellation. */
const OOPS = rx(
  `(?:cancell?ed|returned|clicked|pressed|tapped|sent (?:that|it|yes)|(?:cancel|return) (?:kar diya|kiya|ho gaya|dab gaya))(?: \\S+){0,4} (?:by mistake|mistakenly|accident\\w*|galti se)|(?:by mistake|mistakenly|accident\\w*|galti se)(?: \\S+){0,2} (?:cancell?ed|returned|clicked|pressed|tapped|(?:cancel|return) (?:kar diya|kiya|ho gaya|dab gaya))`,
  `गलती से (?:कैंसिल|रद्द|रिटर्न)(?: \\S+)*`, `(?:தெரியாம|தவறுதலா)\\S* (?:கேன்சல்|ரத்து)\\S*`);

const HAND = `(?:leave|give|hand|drop|keep|submit|deliver|de do|dedo|dena|de dena|de de|dijiye|rakh\\w*|chod\\w*|chhod\\w*|kud\\w*|kodu\\w*)`, HAND_HI = `(?:दे|दीजिए|छोड़|रख)`, HAND_TA = `(?:குடு|கொடு|வை)`;
const given = (latin: string, hindi: string, tamil: string) => rx(`${HAND}(?: \\S+){0,5} (?:${latin})|(?:${latin})(?: \\S+){0,3} ${HAND}`, `(?:${hindi})(?: \\S+){0,2} ${HAND_HI}\\S*`, `(?:${tamil})\\S*(?: \\S+){0,2} ${HAND_TA}`);
const REQUEST: [Request, RegExp][] = [
  ['guard', given(`security(?: guard)?|guard|watch ?man|chowkidar|gate ?keeper`, `गार्ड|चौकीदार|वॉचमैन|सिक्योरिटी`, `வாட்ச்மேன|செக்யூரிட்டி|காவலாளி`)],
  ['neighbour', given(`neighbou?rs?|padosi|next door|bagal wale`, `पड़ोसी|बगल वाले`, `பக்கத்து வீட்`)],
  ['reception', given(`reception\\w*|front desk`, `रिसेप्शन`, `ரிசப்ஷன`)],
  ['family', rx(
    `(?:my )?(?:${KIN}|maid|room ?mate|flat ?mate|someone|family)(?: \\S+){0,2} (?:will|can|would) (?:\\S+ )?(?:receive|collect|take|pick|be (?:there|home|at home))(?: \\S+)?|${KIN} (?:le leg\\w*|le lenge|ghar (?:pe|par) (?:hai|hain|rahe\\w*))`,
    `(?:मम्मी|पापा|पत्नी|पति|भाई|बहन|मां|घरवाले)(?: \\S+){0,2} (?:ले लें|ले लेंगे|ले लेगी|ले लेगा)\\S*`, `(?:அம்மா|அப்பா|மனைவி|கணவர்)(?: \\S+){0,2} வாங்கி`)],
  ['call_first', rx(
    `(?:call|ring|phone) (?:me |us )?(?:\\S+ ){0,3}before|call (?:me |us )?(?:before|when|once|first|on reaching)(?: \\S+)*|before(?: \\S+){0,3} (?:call|phone|ring)(?: me)?|(?:call|phone) kar ?ke (?:aa|la)\\w*|(?:aane|nikalne) se pehle (?:\\S+ )?(?:call|phone)(?: \\S+)*|(?:pehle|phele) (?:call|phone) kar\\w*|call pannitu`,
    `(?:आने|निकलने) से पहले(?: \\S+)? (?:कॉल|फोन)(?: \\S+)*|(?:कॉल|फोन) करके (?:आ|ला)\\S*|पहले (?:कॉल|फोन) कर\\S*`, `(?:கால்|போன்) பண்ணிட்டு|(?:வரும் ?முன்|முன்னாடி|முன்னால்|முன்பு)(?: \\S+)? (?:கால்|போன்)`)],
];

const LATER = rx(
  `later|(?:after|in) \\d+ (?:days?|weeks?|months?)|\\d+ (?:din|days?|hafte|mahine) (?:baad|ke baad|later|kazhichu)|not (?:now|today|this week)|some other (?:day|time)|none of (?:these|them|those)|not any (?:day|of these)(?: \\S+){0,2}|(?:out of|not in) (?:station|town|city)|(?:this )?(?:whole|entire) week|(?:not a good|bad) time|(?:ek|1|do|2) (?:hafte|week|weeks|mahine)(?: \\S+)?|gaon (?:ja|me|mein|m)(?: \\S+)?|(?:travell?ing|away)(?: \\S+)*|abhi (?:nahi|nahin|nhi|mat)(?: \\S+)*|baad (?:me|mein|m)(?: \\S+)?|pata nahi kab|ippo (?:vendaa?m|venaa?m)|appuram(?:a)?|apram|piragu`,
  `\\d+ (?:दिन|हफ्ते|महीने) (?:के )?बाद|अभी (?:नहीं|मत|नही)(?: \\S+)*|बाद में(?: \\S+)?|फिर कभी|शहर से बाहर|गांव|हफ्ते`, `இப்போ(?:து)? (?:வேண்டாம்|வேணாம்)|அப்புறம்|பிறகு|ஊரில் இல்ல`);
const EXCUSE = rx(
  `i (?:was|had) (?:\\S+ )?(?:at (?:work|office|college|school|the \\S+)|in (?:a |the )?(?:meeting|office|shower|bath|class|train|metro|bus)|out(?:side)?|busy|asleep|sleeping|driving|travell?ing|(?:gone|gone out|stepped out)|not (?:there|home|at home|available))|(?:main |mai )?(?:office|kaam|meeting|bahar|class) (?:me |mein |par |pe )?(?:tha|thi)|so (?:raha|rahi) (?:tha|thi)|busy (?:tha|thi)|naan (?:velaila|office ?la|veliya) irundh\\w*`,
  `(?:ऑफिस|काम|मीटिंग|बाहर)(?: (?:में|पर))? (?:था|थी)|सो (?:रहा|रही) (?:था|थी)`, `(?:வேலையில|வெளியில|தூங்கி)\\S*(?: \\S+)? இருந்தேன்`);
const ANYTIME = rx(`any ?time|any day(?: \\S+){0,2}|asap|as soon as possible|jitni jaldi(?: \\S+){0,2}|any slot|whenever(?= ?$| you| is)|whole day|all day|full day|kabhi bhi|kisi bhi (?:time|waqt)|eppo venaalum|eppavum`, `कभी भी|किसी भी समय|पूरे दिन`, `எப்போது வேண்டுமானாலும்|எப்ப வேணாலும்`);
const FINAL = rx(`cancel\\w*|return|refund|never|kabhi nahi|bilkul nahi`, `रद्द|कैंसिल|वापस|कभी नहीं`, `ரத்து|கேன்சல்|திருப்பி`);
const NO_CALLS = rx(
  `(?:don'?t|do not|dont|stop|please no)(?: \\S+)? (?:call\\w*|phon\\w*|ring\\w*)(?! (?:it|this|that|before))(?: me)?|no (?:phone )?calls? (?:please|pls|plz|just)|(?:call|phone|fon) (?:mat|na) (?:kar\\w*|kr\\w*)|(?:call|phone) pann?a (?:vendaa?m|venaa?m)|(?:call|phone) pannaa?dh?\\w*|(?:i am|i'm|im) (?:deaf|mute|hard of hearing)|(?:can'?t|cannot|can not) (?:hear|speak|talk on)(?: \\S+){0,3}|(?:sun|bol) nahi (?:sakt|paat)\\w*`,
  `(?:कॉल|फोन) (?:मत|न|ना) कर\\S*|(?:सुन|बोल) नहीं (?:सकत|पात)\\S*`, `காது கேட்காது|(?:கால்|போன்|ஃபோன்) (?:பண்ணாத|பண்ண வேண்டாம்|செய்யாத|செய்ய வேண்டாம்)`);
/** "Deliver it to my office" is another address. Booking the slot alone would send the courier to the old one. */
const ELSEWHERE = rx(
  `(?:deliver|send|bring|drop|ship|come)(?: (?:it|this|parcel|order|the|my|tomorrow|today|please|directly))* (?:to|at) (?:my |the |our )?(?:(?:office|work ?place|work|shop)(?! (?:time|timings?|hours?))|(?:parents|mom|mother|dad|father|brother|sister|friend|uncle|aunt|cousin)(?:'?s)? (?:house|home|place|address|office|flat))|(?:office|daftar|dukaan|dukan|shop) (?:pe|par|mein|me|ke address pe)(?: (?!hu|hoon|hun|hai|tha|thi|rahu)[^\\s,]+){0,3} (?:bhej|deliver|de do|de dena|la(?:o|na|ana)|laana|aa jao|aana|aao)\\w*`,
  `(?:ऑफिस|ऑफ़िस|दफ्तर|दफ़्तर|दुकान) (?:पर|में|के पते पर)(?: (?!हूँ|हूं|था|थी|है)[^\\s,]+){0,3} (?:भेज|डिलीवर|दे दो|दे देना|ला|आ जा|आइ)\\S*`,
  `(?:ஆபீஸ|ஆபிஸ|அலுவலக)\\S*(?: \\S+){0,3} (?:அனுப்ப|கொண்டு|டெலிவரி|வாங்க|வாருங்கள்)\\S*`);
const NOT_THERE = rx(`(?:not|don'?t|dont|never)(?: \\S+){0,4} (?:office|work|shop)|(?:office|shop|dukaan) (?:pe|par|mein|me) (?:mat|nahi|nahin)`, `(?:ऑफिस|दफ्तर|दुकान) (?:पर|में) (?:मत|नहीं)`, `(?:ஆபீஸ|அலுவலக)\\S* வேண்டாம்`);
const MOVED = rx(
  `(?:shifted|moved) (?:to|house|home|from|out|into|recently|last)|(?:have|has|'ve|am|are|we|i) (?:recently |now |just )?(?:shifted|moved)|(?:new|different|another|other|changed?) (?:my |the |delivery )*(?:house|address|home|flat|place)|address (?:has |is |was )?chang\\w*|shift (?:ho|kar) \\w+|nay[ae] (?:ghar|makan|address|pat[ae])|doosr[ae] (?:address|pat[ae]|ghar)|(?:address|pata) (?:change|badal)\\w*(?: \\S+)?|puthu veedu|veedu maari\\w*`,
  `शिफ्ट हो \\S+|नए घर|नया (?:पता|घर)|दूसरे (?:पते|घर)|पता बदल\\S*`, `புது வீடு|புது வீட்டு|வீடு மாறி|(?:புதிய|புது|வேற|வேறு) முகவரி`);
const UPSET = rx(
  `(?:2nd|3rd|[4-9]th|second|third|fourth|fifth) (?:time|attempt)|so many times|every time|fed up|horrible|terrible|awful|(?:bad|poor|third class|ghatiya|bekaar|bekar) (?:service|seva|experience)|(?:just |boy |guy |man |courier |he |they |and )(?:left|went away|ran away)(?: \\S+)?|(?:chala gaya|bhaag gaya|chale gaye)|lazy|useless|careless|irresponsible|pathetic|unprofessional|worst(?: \\S+)?|frustrat\\w*|disappoint\\w*|why (?:did|have|has|are|is|was)(?: \\S+){0,3} not(?: \\S+)?|why (?:didn'?t|so late|late|delay\\w*)(?: \\S+)*|still (?:no|not)(?: \\S+){0,2} (?:parcel|order|delivery|received|delivered|come)|what is going on|(?:doosri|dusri|teesri|tisri|chauthi|kitni) ba+r|kyu\\w* nahi(?: \\S+)*|itn[ai] (?:late|der)`,
  `(?:दूसरी|तीसरी|चौथी|कितनी) बार|बार बार|क्यों नहीं(?: \\S+)*|इतनी देर`, `எத்தனை (?:தடவை|முறை)|(?:ரெண்டாவது|இரண்டாவது|மூணாவது|மூன்றாவது) (?:தடவை|முறை)|ஏன் (?:வரல|இன்னும்)`);

const SCRIPTS: [string, RegExp][] = [['Bengali', /[\u0980-\u09ff]/g], ['Punjabi', /[\u0a00-\u0a7f]/g], ['Gujarati', /[\u0a80-\u0aff]/g], ['Odia', /[\u0b00-\u0b7f]/g], ['Telugu', /[\u0c00-\u0c7f]/g], ['Kannada', /[\u0c80-\u0cff]/g], ['Malayalam', /[\u0d00-\u0d7f]/g], ['Urdu', /[\u0600-\u06ff]/g]];

export function situation(text: string): Situation {
  const raw = norm(text).replace(/\s+/g, ' ').trim();
  const t = raw.replace(/(?<!\p{N})[.,;!](?=\s|$)|[()"]/gu, ' ').replace(/\s+/g, ' ').trim();
  const first = <K,>(list: [K, RegExp][]) => list.find(([, r]) => r.test(t))?.[0] ?? null;
  const noCalls = NO_CALLS.test(t), oops = OOPS.test(t), request = first(REQUEST);
  return {
    ask: first(ASK), serious: DOOR.test(t) ? 'door' : LOSS.test(t) ? 'loss' : COURIER.test(t) ? 'courier' : PARCEL.test(t) ? 'parcel' : PAID.test(t) ? 'paid' : null,
    request: noCalls && request === 'call_first' ? null : request, later: LATER.test(t) && !FINAL.test(t), anytime: ANYTIME.test(t), noCalls, moved: MOVED.test(t) || ELSEWHERE.test(t) && !NOT_THERE.test(t), upset: UPSET.test(t) || /[😡🤬😠😤😞😢😭👎]/u.test(text), oops, ill: ILL.test(t), excuse: EXCUSE.test(t), why: oops ? null : MISTAKE.test(t) ? 'mistake' : WHY.test(t) ? 'other' : null,
    foreign: SCRIPTS.find(([, r]) => (text.match(r)?.length ?? 0) >= 3)?.[0] ?? null,
  };
}
export const anything = (x: Situation) => !!(x.ask || x.serious || x.request || x.later || x.noCalls || x.moved || x.upset || x.foreign || x.anytime || x.oops || x.ill || x.excuse);

/** What the courier reads. English, because that is the language of the TMS note. */
export const COURIER_NOTE: Record<Request, string> = { guard: 'leave with the security guard', neighbour: 'give to the neighbour', reception: 'leave at reception', family: 'someone else at home will receive it', call_first: 'call before coming' };
