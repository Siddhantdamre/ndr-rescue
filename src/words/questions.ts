/**
 * Questions customers ask, with answers that are true for this order or say plainly that we do not know.
 * Four lines each: "id | other ways of asking (Latin pattern)", then "question = answer" in English, Hinglish, Hindi and Tamil.
 * {words in braces} come from the order. Nothing here promises a refund, a price, an exact time or a rule that belongs to the brand.
 */
export const QUESTION_LINES = String.raw`
# order | My order | Mera order | मेरा ऑर्डर | என் ஆர்டர்
awb | (?:what(?:'s| is) (?:the |my )?|my )?(?:awb|tracking|order) (?:number|no|id)(?: kya hai)?
What is my order number? = Your order number is {awb}.
Mera order number kya hai? = Aapka order number {awb} hai.
मेरा ऑर्डर नंबर क्या है? = आपका ऑर्डर नंबर {awb} है।
என் ஆர்டர் எண் என்ன? = உங்கள் ஆர்டர் எண் {awb}.
brand | which (?:brand|company|shop|seller|website)(?: \S+){0,4}
Which brand is this order from? = This order is from {brand}. Dellivery is the courier.
Ye order kis brand ka hai? = Ye order {brand} ka hai. Dellivery courier hai.
यह ऑर्डर किस ब्रांड का है? = यह ऑर्डर {brand} का है। Dellivery कूरियर है।
இந்த ஆர்டர் எந்த பிராண்ட்? = இந்த ஆர்டர் {brand}-இடமிருந்து. Dellivery கூரியர் நிறுவனம்.
paid_how | (?:is|was) (?:it|this|(?:this|the|my) (?:order|parcel)) (?:already )?(?:cod|cash on delivery|prepaid|paid)(?: \S+){0,3}|(?:cod|prepaid) hai kya
Is this order paid already? = {payment}
Kya is order ka payment ho chuka hai? = {payment}
क्या इस ऑर्डर का भुगतान हो चुका है? = {payment}
இந்த ஆர்டருக்குப் பணம் செலுத்தப்பட்டதா? = {payment}
address_held | (?:which|what) address(?: \S+){0,4}
Which address do you have? = We have {address}. If it is wrong, tell me the correct one.
Aapke paas kaunsa address hai? = Hamare paas {address} hai. Galat ho to sahi address bataiye.
आपके पास कौन सा पता है? = हमारे पास {address} है। गलत हो तो सही पता बताइए।
உங்களிடம் எந்த முகவரி உள்ளது? = எங்களிடம் {address} உள்ளது. தவறாக இருந்தால் சரியானதைச் சொல்லுங்கள்.
booked | (?:what|when) (?:is|have you) (?:booked|scheduled)|(?:is|has) (?:it|my delivery) (?:been )?(?:booked|scheduled)
What is booked right now? = {booked}
Abhi kya book hai? = {booked}
अभी क्या बुक है? = {booked}
இப்போது என்ன பதிவாகியுள்ளது? = {booked}
invoice | (?:need|want|send|get)(?: \S+){0,3} (?:invoice|gst bill|tax bill)|gst (?:invoice|bill|number)
Can I get an invoice? = {brand} issues the invoice. Please ask them with order {awb}.
Kya mujhe invoice milega? = Invoice {brand} deta hai. Order {awb} bata kar unse maangiye.
क्या मुझे इनवॉइस मिलेगा? = इनवॉइस {brand} देता है। ऑर्डर {awb} बताकर उनसे माँगिए।
எனக்கு இன்வாய்ஸ் கிடைக்குமா? = இன்வாய்ஸை {brand} வழங்கும். ஆர்டர் {awb} சொல்லி அவர்களிடம் கேளுங்கள்.
warranty | warranty|guarantee card
Is there a warranty? = {brand} decides the warranty. I cannot confirm it here.
Kya iski warranty hai? = Warranty {brand} tay karta hai. Main yahan confirm nahi kar sakta.
क्या इसकी वारंटी है? = वारंटी {brand} तय करता है। मैं यहाँ पक्का नहीं बता सकता।
இதற்கு வாரண்டி உண்டா? = வாரண்டியை {brand} முடிவு செய்யும். என்னால் இங்கே உறுதி சொல்ல முடியாது.
split | (?:how many|number of) (?:boxes|parcels|packets|packages)|(?:one|two|2) (?:box|boxes|parcels?) \?
How many parcels are coming? = I see one parcel under {awb}. If {brand} sent another, it has its own order number.
Kitne parcel aayenge? = Mujhe {awb} mein ek parcel dikhta hai. {brand} ne doosra bheja ho to uska alag number hoga.
कितने पार्सल आएँगे? = मुझे {awb} में एक पार्सल दिखता है। {brand} ने दूसरा भेजा हो तो उसका अलग नंबर होगा।
எத்தனை பார்சல் வரும்? = {awb}-இல் ஒரு பார்சல் தெரிகிறது. {brand} வேறொன்றை அனுப்பியிருந்தால் அதற்குத் தனி எண் இருக்கும்.
phone_held | (?:which|what) (?:phone |mobile )?number(?: \S+){0,3} (?:have|registered|linked|on)(?: \S+){0,3}
Which phone number is on this order? = The number on this order ends in {phone4}. That is all this chat keeps of it.
Is order par kaunsa phone number hai? = Is order ka number {phone4} par khatam hota hai. Is chat mein bas itna hi rakha jaata hai.
इस ऑर्डर पर कौन सा फ़ोन नंबर है? = इस ऑर्डर का नंबर {phone4} पर खत्म होता है। इस चैट में बस इतना ही रखा जाता है।
இந்த ஆர்டரில் எந்த எண் உள்ளது? = இந்த ஆர்டரின் எண் {phone4} என முடிகிறது. இந்தச் சாட்டில் அவ்வளவுதான் வைக்கப்படுகிறது.
# failed | The failed visit | Jo delivery nahi hui | जो डिलीवरी नहीं हुई | நடக்காத டெலிவரி
why_failed | what(?:'s| is| was) (?:wrong|the (?:problem|issue|matter))(?: \S+){0,4}|kya (?:problem|dikkat|galat) (?:hai|thi|hui)|why (?:did|was)(?: \S+){0,3} (?:fail|failed|not delivered)|(?:delivery|parcel) (?:kyu\w*|kyon) (?:fail|nahi)(?: \S+)?
Why did the delivery fail? = The courier recorded: {why}. If that is not what happened, please tell me.
Delivery kyun nahi hui? = Courier ne likha hai: {why}. Agar aisa nahi hua to bataiye.
डिलीवरी क्यों नहीं हुई? = कूरियर ने लिखा है: {why}। अगर ऐसा नहीं हुआ तो बताइए।
டெலிவரி ஏன் நடக்கவில்லை? = கூரியர் பதிவு செய்தது: {why}. அப்படி நடக்கவில்லை என்றால் சொல்லுங்கள்.
last_try | when (?:did|was)(?: \S+){0,4} (?:come|visit|last (?:attempt|try))|(?:courier|delivery boy) kab aaya(?: tha)?
When did the courier try? = The last attempt was recorded at {last}.
Courier kab aaya tha? = Pichli koshish {last} par likhi gayi hai.
कूरियर कब आया था? = पिछली कोशिश {last} पर दर्ज है।
கூரியர் எப்போது வந்தார்? = கடைசி முயற்சி {last} அன்று பதிவாகியுள்ளது.
attempts | how many (?:attempts|tries|times)(?: \S+){0,5}|kitni baar(?: \S+){0,3} (?:try|aay\w*|koshish)
How many attempts have been made? = {attempts} so far. I cannot say how many more there will be, so it is best to fix a day now.
Ab tak kitni koshish hui hai? = Ab tak {attempts}. Aur kitni hongi ye nahi bata sakta, isliye abhi din tay kar lena achha hai.
अब तक कितनी कोशिशें हुई हैं? = अब तक {attempts}। आगे कितनी होंगी यह नहीं बता सकता, इसलिए अभी दिन तय कर लेना अच्छा है।
இதுவரை எத்தனை முயற்சிகள்? = இதுவரை {attempts}. இன்னும் எத்தனை என்று சொல்ல முடியாது, எனவே இப்போதே நாளை முடிவு செய்வது நல்லது.
if_silent | what (?:happens|will happen|if)(?: \S+){0,3} (?:i don'?t|no|not) (?:reply|answer|respond)
What happens if I do not reply? = I remind you once. After that a person looks at it, and the parcel may go back to {brand}.
Agar main reply na karun to kya hoga? = Main ek baar yaad dilaunga. Uske baad hamari team dekhegi, aur parcel {brand} ko wapas ja sakta hai.
अगर मैं जवाब न दूँ तो क्या होगा? = मैं एक बार याद दिलाऊँगा। उसके बाद हमारी टीम देखेगी, और पार्सल {brand} को वापस जा सकता है।
நான் பதில் சொல்லாவிட்டால் என்ன ஆகும்? = நான் ஒருமுறை நினைவூட்டுவேன். பிறகு எங்கள் குழு பார்க்கும், பார்சல் {brand}-க்குத் திரும்பலாம்.
hold_long | (?:can|could|will|please)(?: you)? (?:hold|keep) (?:it|this|my \S+)(?: (?:for|till|until)(?: \S+){0,4})?|(?:kitne din|kab tak) (?:rakh|ruk)\w*(?: \S+){0,2}|how long (?:will|can|do) (?:you|the hub|they) (?:keep|hold)(?: \S+){0,3}
How long will you keep my parcel? = I do not have that limit here. The latest day I can book is {lastday}, so choosing a day now is the safe way.
Parcel kitne din rakhenge? = Ye limit mere paas nahi hai. Sabse door ka din {lastday} hai, isliye abhi din chunna sahi rahega.
पार्सल कितने दिन रखेंगे? = यह सीमा मेरे पास नहीं है। सबसे आगे का दिन {lastday} है, इसलिए अभी दिन चुनना सही रहेगा।
பார்சலை எவ்வளவு நாள் வைத்திருப்பீர்கள்? = அந்த வரம்பு என்னிடம் இல்லை. பதிவு செய்யக்கூடிய கடைசி நாள் {lastday}, எனவே இப்போதே நாளைத் தேர்ந்தெடுங்கள்.
redelivery_fee | (?:any|is there|extra|how much)(?: \S+){0,3} (?:charges?|fees?)(?: \S+){0,4}|(?:extra|alag se) (?:charge|paisa|paise) (?:lagega|dena)(?: \S+)?
Is there a fee to deliver again? = {fee}
Dobara delivery ka charge lagega? = {fee}
दोबारा डिलीवरी का चार्ज लगेगा? = {fee}
மீண்டும் டெலிவரி செய்யக் கட்டணம் உண்டா? = {fee}
# day | Day and time | Din aur time | दिन और समय | நாளும் நேரமும்
which_days | (?:which|what) (?:days?|dates?|slots?)(?: \S+){0,4}|(?:kaun\w* (?:sa |se )?)(?:din|slot)(?: \S+){0,3}
Which days can I choose? = You can choose {days}; morning, afternoon or evening.
Main kaunsa din chun sakta hoon? = Aap chun sakte hain: {days}; subah, dopahar ya shaam.
मैं कौन सा दिन चुन सकता हूँ? = आप चुन सकते हैं: {days}; सुबह, दोपहर या शाम।
எந்த நாட்களைத் தேர்வு செய்யலாம்? = {days}; காலை, மதியம் அல்லது மாலை தேர்வு செய்யலாம்.
today_ok | (?:can|could|will)(?: \S+){0,3} (?:come|deliver\w*|get it) today|aaj (?:mil|ho|aa) sak\w*(?: \S+){0,2}
Can it come today? = {today}
Kya aaj aa sakta hai? = {today}
क्या आज आ सकता है? = {today}
இன்றே வருமா? = {today}
sunday | (?:deliver|come|work|open|available)(?: \S+){0,3} (?:on )?sundays?|sunday (?:ko )?(?:delivery|aa\w*|open)(?: \S+){0,2}
Do you deliver on Sunday? = No, I cannot book a Sunday. You can choose {days}.
Kya Sunday ko delivery hoti hai? = Nahi, Sunday book nahi hota. Aap chun sakte hain: {days}.
क्या रविवार को डिलीवरी होती है? = नहीं, रविवार बुक नहीं होता। आप चुन सकते हैं: {days}।
ஞாயிற்றுக்கிழமை டெலிவரி உண்டா? = இல்லை, ஞாயிறு பதிவு செய்ய முடியாது. {days} தேர்வு செய்யலாம்.
latest_day | (?:what|which)(?: \S+){0,2} (?:latest|last|farthest) (?:day|date)(?: \S+){0,4}
What is the latest day I can choose? = The latest day I can book is {lastday}. For a later day, reply LATER and our team will arrange it.
Sabse door ka kaunsa din mil sakta hai? = Sabse door ka din {lastday} hai. Usse aage ke liye LATER likhiye, hamari team tay karegi.
सबसे आगे का कौन सा दिन मिल सकता है? = सबसे आगे का दिन {lastday} है। उससे आगे के लिए LATER लिखिए, हमारी टीम तय करेगी।
கடைசியாக எந்த நாளைத் தேர்வு செய்யலாம்? = பதிவு செய்யக்கூடிய கடைசி நாள் {lastday}. அதற்குப் பிறகு வேண்டுமென்றால் LATER என்று அனுப்புங்கள்.
change_later | can i (?:change|move|edit)(?: \S+){0,4} (?:later|after|again)|(?:baad (?:me|mein) )(?:change|badal)(?: \S+){0,3}
Can I change the day after booking? = Yes. Tell me the new day here. After {moves} changes, a person takes over.
Booking ke baad din badal sakta hoon? = Haan. Naya din yahin bataiye. {moves} badlaav ke baad hamari team sambhalegi.
बुकिंग के बाद दिन बदल सकता हूँ? = हाँ। नया दिन यहीं बताइए। {moves} बदलाव के बाद हमारी टीम सँभालेगी।
பதிவு செய்த பிறகு நாளை மாற்றலாமா? = ஆம். புதிய நாளை இங்கேயே சொல்லுங்கள். {moves} மாற்றங்களுக்குப் பிறகு எங்கள் குழு கவனிக்கும்.
late_courier | what if(?: \S+){0,3} (?:courier|delivery|he|they)(?: \S+){0,2} (?:late|not come|doesn'?t come|don'?t come)|(?:courier|delivery) (?:na|nahi) aaye to(?: \S+){0,2}
What if the courier does not come? = Message me here that nobody came. I note it for our desk and book another day with you.
Agar courier na aaye to? = Yahin likhiye ki koi nahi aaya. Main desk ke liye note karunga aur doosra din book karunga.
अगर कूरियर न आए तो? = यहीं लिखिए कि कोई नहीं आया। मैं डेस्क के लिए नोट करूँगा और दूसरा दिन बुक करूँगा।
கூரியர் வராவிட்டால்? = யாரும் வரவில்லை என்று இங்கே எழுதுங்கள். எங்கள் குழுவுக்குக் குறித்து, வேறு நாளைப் பதிவு செய்வேன்.
rain | (?:if|will)(?: \S+){0,4} rain\w*(?: \S+){0,3} \?|baa?rish (?:me|mein)(?: \S+){0,3}
Will it come if it rains? = The booking stays, but heavy rain can delay the courier. If nobody comes, message me and we choose a new day.
Baarish mein delivery hogi? = Booking rahegi, par tez baarish mein der ho sakti hai. Koi na aaye to yahan likhiye, naya din chunenge.
बारिश में डिलीवरी होगी? = बुकिंग रहेगी, पर तेज़ बारिश में देर हो सकती है। कोई न आए तो यहाँ लिखिए, नया दिन चुनेंगे।
மழை பெய்தால் வருமா? = பதிவு அப்படியே இருக்கும், ஆனால் கனமழையில் தாமதமாகலாம். யாரும் வராவிட்டால் இங்கே எழுதுங்கள்.
holiday | (?:deliver\w*|come|work\w*)(?: \S+){0,3} (?:holidays?|festivals?|diwali|holi|eid|pongal|christmas)|(?:holiday|chhutti) (?:ko|me|mein|par)(?: \S+){0,3}
Do you deliver on a public holiday? = I only know that Sundays are closed. I cannot promise a local holiday, so a normal working day is safer.
Kya chhutti ke din delivery hoti hai? = Mujhe bas itna pata hai ki Sunday band hai. Local chhutti ka vaada nahi kar sakta, isliye normal din behtar hai.
क्या छुट्टी के दिन डिलीवरी होती है? = मुझे बस इतना पता है कि रविवार बंद है। स्थानीय छुट्टी का वादा नहीं कर सकता, इसलिए सामान्य दिन बेहतर है।
பொது விடுமுறையில் டெலிவரி உண்டா? = ஞாயிறு இல்லை என்பது மட்டும் எனக்குத் தெரியும். உள்ளூர் விடுமுறைக்கு உறுதி தர முடியாது, வேலை நாள் நல்லது.
someone_else | can (?:someone|anyone|somebody|my \S+) (?:else )?(?:receive|collect|take)(?: \S+){0,3}|koi aur le sak\w*(?: \S+)?
Can someone else receive it? = Yes. Tell me who: family, neighbour, guard or reception. I add it to the courier's note.
Kya koi aur le sakta hai? = Haan. Bataiye kaun: ghar wale, padosi, guard ya reception. Main courier ke note mein likh dunga.
क्या कोई और ले सकता है? = हाँ। बताइए कौन: घर वाले, पड़ोसी, गार्ड या रिसेप्शन। मैं कूरियर के नोट में लिख दूँगा।
வேறு யாராவது வாங்கிக்கொள்ளலாமா? = ஆம். யார் என்று சொல்லுங்கள்: குடும்பத்தினர், பக்கத்து வீடு, காவலாளி அல்லது ரிசப்ஷன். கூரியர் குறிப்பில் சேர்க்கிறேன்.
# pay | Money | Paisa | पैसा | பணம்
upi_door | (?:pay|payment)(?: \S+){0,3} (?:upi|gpay|google pay|phonepe|paytm)(?: \S+){0,4} (?:door|courier|delivery)(?: \S+)?
Can I pay by UPI at the door? = I cannot confirm that every courier has a QR code. To be sure, reply PAY ONLINE and I switch the order before the visit.
Kya darwaze par UPI chalega? = Har courier ke paas QR hoga ye confirm nahi kar sakta. Pakka karna ho to PAY ONLINE likhiye, main pehle hi badal dunga.
क्या दरवाज़े पर UPI चलेगा? = हर कूरियर के पास QR होगा यह पक्का नहीं कह सकता। पक्का करना हो तो PAY ONLINE लिखिए, मैं पहले ही बदल दूँगा।
வாசலில் UPI-யில் செலுத்தலாமா? = எல்லா கூரியரிடமும் QR இருக்கும் என்று உறுதி சொல்ல முடியாது. PAY ONLINE என்று அனுப்பினால் முன்பே மாற்றிவிடுவேன்.
card_door | (?:pay|payment)(?: \S+){0,3} (?:credit |debit )?card(?: \S+){0,4}|(?:credit|debit) card (?:chalega|accepted)
Can I pay by card at the door? = I cannot confirm a card machine at the door. Cash works, or reply PAY ONLINE to pay before the visit.
Kya darwaze par card chalega? = Card machine ka confirm nahi kar sakta. Cash chalega, ya PAY ONLINE likhiye.
क्या दरवाज़े पर कार्ड चलेगा? = कार्ड मशीन का पक्का नहीं कह सकता। नकद चलेगा, या PAY ONLINE लिखिए।
வாசலில் கார்டில் செலுத்தலாமா? = கார்டு மெஷின் பற்றி உறுதி சொல்ல முடியாது. ரொக்கம் தரலாம், அல்லது PAY ONLINE என்று அனுப்புங்கள்.
link_safe | (?:is )?(?:the |this )?(?:payment )?link (?:safe|secure|real|genuine)(?: \S+){0,2}
How do I know a payment link is safe? = The link comes only in this chat, after you say yes to paying online. We never ask for a PIN, OTP or card number here.
Payment link safe hai kaise pata chalega? = Link sirf isi chat mein aata hai, jab aap online payment ke liye haan kahein. Yahan PIN, OTP ya card number kabhi nahi maangte.
भुगतान लिंक सुरक्षित है कैसे पता चलेगा? = लिंक सिर्फ़ इसी चैट में आता है, जब आप ऑनलाइन भुगतान के लिए हाँ कहें। यहाँ PIN, OTP या कार्ड नंबर कभी नहीं माँगते।
பணம் செலுத்தும் லிங்க் பாதுகாப்பானதா? = ஆன்லைனில் செலுத்த ஆம் என்று சொன்ன பிறகே, இந்தச் சாட்டில் மட்டும் லிங்க் வரும். PIN, OTP, கார்டு எண்ணை இங்கே கேட்க மாட்டோம்.
partial | (?:pay|give)(?: \S+){0,2} (?:half|partial\w*|in parts|installments?|emi)(?: \S+){0,3}|(?:half|aadha) (?:payment|paisa|cash)(?: \S+){0,3}
Can I pay part now and part later? = No, the courier collects the full ₹{amount} in one go. You can also pay the full amount online.
Kya aadha abhi aur aadha baad mein de sakta hoon? = Nahi, courier poora ₹{amount} ek saath leta hai. Poora amount online bhi de sakte hain.
क्या आधा अभी और आधा बाद में दे सकता हूँ? = नहीं, कूरियर पूरा ₹{amount} एक साथ लेता है। पूरी रकम ऑनलाइन भी दे सकते हैं।
பாதி இப்போது, பாதி பிறகு தரலாமா? = இல்லை, கூரியர் முழு ₹{amount}-ஐ ஒரே முறையில் பெறுவார். முழுத் தொகையை ஆன்லைனிலும் செலுத்தலாம்.
cheque | cheques?|check payment|bank transfer|neft
Do you take a cheque? = I can only confirm cash at the door or full payment online.
Kya cheque chalega? = Main sirf cash ya poora online payment confirm kar sakta hoon.
क्या चेक चलेगा? = मैं सिर्फ़ नकद या पूरा ऑनलाइन भुगतान पक्का कर सकता हूँ।
காசோலை ஏற்பீர்களா? = வாசலில் ரொக்கம் அல்லது முழு ஆன்லைன் கட்டணம் மட்டுமே என்னால் உறுதி செய்ய முடியும்.
have_change | (?:will|does|do)(?: \S+){0,3} (?:have|carry|bring) (?:any )?change(?: \S+){0,2}|chh?utt?a (?:hoga|rakhte|milega)(?: \S+){0,2}
Will the courier have change? = Not always. Tell me the note you will pay with, like “500 note”, and I ask the courier to bring the change.
Courier ke paas chhutta hoga? = Hamesha nahi. Bataiye kaunsa note denge, jaise “500 ka note”, main courier ko chhutta laane ko kahunga.
कूरियर के पास छुट्टा होगा? = हमेशा नहीं। बताइए कौन सा नोट देंगे, जैसे “500 का नोट”, मैं कूरियर से छुट्टा लाने को कहूँगा।
கூரியரிடம் சில்லறை இருக்குமா? = எப்போதும் இருக்காது. எந்த நோட்டு தருவீர்கள் என்று சொல்லுங்கள், “500 ரூபாய் நோட்டு” போல. சில்லறை கொண்டு வரச் சொல்கிறேன்.
tip | (?:should|must|do) i (?:tip|give (?:a )?tip)(?: \S+){0,3}|tip (?:dena|deni)(?: \S+){0,2}
Do I have to tip the courier? = No. {fee}
Kya courier ko tip deni hogi? = Nahi. {fee}
क्या कूरियर को टिप देनी होगी? = नहीं। {fee}
கூரியருக்கு டிப் தர வேண்டுமா? = இல்லை. {fee}
when_money_back | when (?:will|do) i get my (?:money|refund)(?: \S+){0,3}
If I return it, when does my money come back? = {brand} handles that. If you have not paid yet, there is nothing to get back.
Return karun to paisa kab milega? = Ye {brand} dekhta hai. Agar aapne abhi pay nahi kiya, to wapas lene ko kuch nahi hai.
वापस करूँ तो पैसा कब मिलेगा? = यह {brand} देखता है। अगर आपने अभी भुगतान नहीं किया, तो वापस लेने को कुछ नहीं है।
திருப்பி அனுப்பினால் பணம் எப்போது வரும்? = அதை {brand} கவனிக்கும். நீங்கள் இன்னும் செலுத்தவில்லை என்றால், திரும்பப் பெற எதுவும் இல்லை.
# safe | Safety | Suraksha | सुरक्षा | பாதுகாப்பு
door_word_what | what(?: is|'s)(?: \S+){0,2} door word(?: \S+){0,3}|door word kya(?: \S+){0,2}
What is a door word? = After you book, you get a short word. Our courier has it too and says it first, so you know the visitor is really ours.
Door word kya hota hai? = Booking ke baad aapko ek chhota word milta hai. Wahi word courier pehle bolta hai, taaki pata chale ki woh hamara hai.
डोर वर्ड क्या होता है? = बुकिंग के बाद आपको एक छोटा शब्द मिलता है। वही शब्द कूरियर पहले बोलता है, ताकि पता चले कि वह हमारा है।
கதவுச் சொல் என்றால் என்ன? = பதிவுக்குப் பிறகு ஒரு சிறு சொல் கிடைக்கும். கூரியர் அதை முதலில் சொல்வார், அவர் எங்களவர் என்று தெரியும்.
otp_rule | (?:should|can|do) i (?:share|give|tell)(?: \S+){0,3} (?:otp|code|pin)(?: \S+){0,4}|otp (?:dena|batana)(?: \S+){0,3}
Should I share an OTP? = Never in this chat or on a call. If a delivery code is needed, share it only at the door, after the door word and after you see the parcel.
Kya OTP batana chahiye? = Is chat ya call par kabhi nahi. Delivery code chahiye ho to sirf darwaze par, door word sunne aur parcel dekhne ke baad.
क्या OTP बताना चाहिए? = इस चैट या कॉल पर कभी नहीं। डिलीवरी कोड चाहिए हो तो सिर्फ़ दरवाज़े पर, डोर वर्ड सुनने और पार्सल देखने के बाद।
OTP சொல்லலாமா? = இந்தச் சாட்டிலோ அழைப்பிலோ வேண்டாம். டெலிவரி குறியீடு தேவைப்பட்டால், கதவுச் சொல்லைக் கேட்டு பார்சலைப் பார்த்த பிறகே சொல்லுங்கள்.
extra_cash | what if(?: \S+){0,4} (?:asks?|demands?)(?: \S+){0,3} (?:extra|more)(?: \S+){0,2}|(?:zyada|extra) (?:paise|paisa) maange to(?: \S+){0,2}
What if the courier asks for extra money? = Do not pay it. {fee} Tell me here and our desk will follow it up.
Courier zyada paise maange to? = Mat dijiye. {fee} Yahan bataiye, hamari team dekhegi.
कूरियर ज़्यादा पैसे माँगे तो? = मत दीजिए। {fee} यहाँ बताइए, हमारी टीम देखेगी।
கூரியர் கூடுதல் பணம் கேட்டால்? = தர வேண்டாம். {fee} இங்கே சொல்லுங்கள், எங்கள் குழு கவனிக்கும்.
open_seal | what if(?: \S+){0,3} (?:seal|box|packet|parcel) (?:is |looks )?(?:broken|open|damaged|torn)(?: \S+)?|seal (?:tooti|khuli) ho to(?: \S+){0,2}
What if the seal is broken? = Do not accept or pay. Take a photo and message me here; a person will handle it.
Seal tooti ho to kya karun? = Parcel mat lijiye aur pay mat kijiye. Photo lekar yahan likhiye, hamari team dekhegi.
सील टूटी हो तो क्या करूँ? = पार्सल मत लीजिए और भुगतान मत कीजिए। फ़ोटो लेकर यहाँ लिखिए, हमारी टीम देखेगी।
சீல் உடைந்திருந்தால்? = வாங்கவோ பணம் தரவோ வேண்டாம். படம் எடுத்து இங்கே எழுதுங்கள், எங்கள் குழு கவனிக்கும்.
who_sees | who (?:can )?(?:sees?|reads?)(?: \S+){0,3} (?:messages?|chat)(?: \S+)?
Who can read this chat? = The delivery assistant, and the delivery desk for {brand} orders if they need to help. Please do not send card numbers or passwords.
Ye chat kaun padh sakta hai? = Delivery assistant, aur zaroorat ho to {brand} orders ki delivery team. Card number ya password mat bhejiye.
यह चैट कौन पढ़ सकता है? = डिलीवरी सहायक, और ज़रूरत हो तो {brand} ऑर्डर की डिलीवरी टीम। कार्ड नंबर या पासवर्ड मत भेजिए।
இந்தச் சாட்டை யார் படிக்கலாம்? = டெலிவரி உதவியாளர், தேவைப்பட்டால் {brand} ஆர்டர்களின் டெலிவரி குழு. கார்டு எண், கடவுச்சொல் அனுப்ப வேண்டாம்.
courier_name | (?:what(?: is|'s)|tell me)(?: \S+){0,3} (?:courier|delivery (?:boy|person|agent))(?:'?s)? name|(?:courier|delivery boy) ka naam(?: \S+){0,2}
What is the courier's name? = I do not have the name here. That is why you get a door word: ask the visitor for it.
Courier ka naam kya hai? = Naam mere paas nahi hai. Isiliye door word milta hai: aane wale se wahi poochiye.
कूरियर का नाम क्या है? = नाम मेरे पास नहीं है। इसीलिए डोर वर्ड मिलता है: आने वाले से वही पूछिए।
கூரியரின் பெயர் என்ன? = பெயர் என்னிடம் இல்லை. அதனால்தான் கதவுச் சொல் தருகிறோம்: வருபவரிடம் அதைக் கேளுங்கள்.
courier_phone | (?:delivery|courier) wale? (?:ka|ke) (?:phone |mobile )?(?:number|no)(?: \S+){0,2}|(?:his|their|the) (?:phone |mobile |contact )?number (?:please|pls)|(?:give|send|share)(?: me)? (?:his|their|the (?:courier|driver|delivery \S+)'?s?) (?:phone |mobile |contact )?number|(?:courier|delivery (?:boy|person|agent)|driver)(?:'?s)?(?: ka)? (?:phone |mobile |contact )?(?:number|no)(?: \S+){0,2}
Can I have the courier's phone number? = I do not have it here. Ask for a call before the visit and I add that to the courier's note.
Courier ka phone number milega? = Mere paas nahi hai. Aane se pehle call chahiye to bataiye, main note mein likh dunga.
कूरियर का फ़ोन नंबर मिलेगा? = मेरे पास नहीं है। आने से पहले कॉल चाहिए तो बताइए, मैं नोट में लिख दूँगा।
கூரியரின் தொலைபேசி எண் கிடைக்குமா? = என்னிடம் இல்லை. வரும் முன் அழைப்பு வேண்டுமென்றால் சொல்லுங்கள், குறிப்பில் சேர்க்கிறேன்.
photo_proof | (?:proof|photo)(?: \S+){0,3} (?:visit|attempt|came)(?: \S+){0,2}
Is there proof that the courier came? = I only see the courier's recorded reason, not a photo. If nobody came, tell me and I note your side for the desk.
Kya courier ke aane ka saboot hai? = Mujhe sirf likha hua kaaran dikhta hai, photo nahi. Koi nahi aaya to bataiye, main aapki baat note karunga.
क्या कूरियर के आने का सबूत है? = मुझे सिर्फ़ लिखा हुआ कारण दिखता है, फ़ोटो नहीं। कोई नहीं आया तो बताइए, मैं आपकी बात नोट करूँगा।
கூரியர் வந்ததற்கு ஆதாரம் உண்டா? = பதிவு செய்த காரணம் மட்டுமே தெரிகிறது, படம் இல்லை. யாரும் வரவில்லை என்றால் சொல்லுங்கள், குறித்துக்கொள்கிறேன்.
# chat | This chat | Ye chat | यह चैट | இந்தச் சாட்
languages | (?:which|what) languages?(?: \S+){0,3}|(?:do|can) you (?:speak|write|know) \S+
Which languages do you understand? = English, Hindi, Hinglish and Tamil. For any other language, I bring in a person.
Aap kaun si bhasha samajhte hain? = English, Hindi, Hinglish aur Tamil. Doosri bhasha ke liye main team ko bulata hoon.
आप कौन सी भाषा समझते हैं? = अंग्रेज़ी, हिंदी, हिंग्लिश और तमिल। दूसरी भाषा के लिए मैं टीम को बुलाता हूँ।
உங்களுக்கு எந்த மொழிகள் புரியும்? = ஆங்கிலம், இந்தி, ஹிங்கிலிஷ், தமிழ். வேறு மொழிக்கு ஒருவரை அழைக்கிறேன்.
bot | (?:are|r) (?:you|u) (?:a )?(?:bot|robot|machine|human|real person|ai|computer)(?: \S+){0,3}
Are you a real person? = I am an automated assistant. Reply “talk to a person” at any time and our desk takes over.
Kya aap insaan hain? = Main automatic assistant hoon. Kabhi bhi “kisi se baat karni hai” likhiye, hamari team aa jayegi.
क्या आप इंसान हैं? = मैं ऑटोमैटिक सहायक हूँ। कभी भी “किसी से बात करनी है” लिखिए, हमारी टीम आ जाएगी।
நீங்கள் மனிதரா? = நான் தானியங்கி உதவியாளர். “ஒருவரிடம் பேச வேண்டும்” என்று எழுதினால் எங்கள் குழு வரும்.
desk_reply | when (?:will|does|can)(?: \S+){0,2} (?:reply|respond|answer|contact me|get back)(?: \S+){0,3}|(?:kab|kitni der)(?: \S+){0,3} (?:reply|jawab)(?: \S+){0,2}|how (?:long|soon)(?: \S+){0,4} (?:person|team|human|someone|desk)(?: \S+){0,3}
How soon will a person reply? = I cannot promise a time. Your chat is in the desk's queue as soon as you ask, and you will see the reply here.
Team kab reply karegi? = Time ka vaada nahi kar sakta. Aap bolte hi chat team ki list mein chali jaati hai, jawab yahin dikhega.
टीम कब जवाब देगी? = समय का वादा नहीं कर सकता। आप कहते ही चैट टीम की सूची में चली जाती है, जवाब यहीं दिखेगा।
குழு எப்போது பதில் தரும்? = நேரத்தை உறுதி சொல்ல முடியாது. கேட்டவுடன் உங்கள் சாட் குழுவின் வரிசையில் சேரும், பதில் இங்கே வரும்.
save_chat | (?:can|will)(?: \S+){0,3} (?:come back|open)(?: \S+){0,3} (?:chat|link|later)(?: \S+)?
Can I come back to this chat later? = Yes. Keep this link and open it again; everything stays here. Do not share the link, because it opens your order.
Kya ye chat baad mein khul sakti hai? = Haan. Ye link rakh lijiye, sab yahin rahega. Link kisi ko mat dijiye, isse aapka order khulta hai.
क्या यह चैट बाद में खुल सकती है? = हाँ। यह लिंक रख लीजिए, सब यहीं रहेगा। लिंक किसी को मत दीजिए, इससे आपका ऑर्डर खुलता है।
இந்தச் சாட்டைப் பிறகு திறக்கலாமா? = ஆம். இந்த லிங்கை வைத்திருங்கள், எல்லாம் இங்கேயே இருக்கும். லிங்கைப் பகிர வேண்டாம், அது உங்கள் ஆர்டரைத் திறக்கும்.
voice_ok | can i (?:talk|speak|call)(?: \S+){0,3} (?:voice|instead|you)(?: \S+)?
Can I talk instead of typing? = Yes. Tap “Voice call” at the top. Your browser will ask for the microphone.
Kya main likhne ki jagah bol sakta hoon? = Haan. Upar “Voice call” dabaiye. Browser microphone ki permission maangega.
क्या मैं लिखने की जगह बोल सकता हूँ? = हाँ। ऊपर “वॉइस कॉल” दबाइए। ब्राउज़र माइक्रोफ़ोन की अनुमति माँगेगा।
தட்டச்சு செய்வதற்குப் பதில் பேசலாமா? = ஆம். மேலே “குரல் அழைப்பு” என்பதைத் தட்டுங்கள். மைக்ரோஃபோன் அனுமதி கேட்கும்.
show_door | how (?:do|can) i (?:show|share|send|pin)(?: \S+){0,3} (?:door|location|house|map)(?: \S+){0,3}
How can I show you exactly where my door is? = Tap “Show my door on the map” under + and drop the pin on your building. The courier gets that exact spot.
Main apna darwaza map par kaise dikhaun? = + ke andar “Map par mera darwaza” dabaiye aur apni building par pin lagaiye. Courier ko wahi jagah milegi.
मैं अपना दरवाज़ा मैप पर कैसे दिखाऊँ? = + के अंदर “मैप पर मेरा दरवाज़ा” दबाइए और अपनी बिल्डिंग पर पिन लगाइए। कूरियर को वही जगह मिलेगी।
என் கதவை வரைபடத்தில் எப்படிக் காட்டுவது? = + உள்ளே “வரைபடத்தில் என் கதவு” என்பதைத் தட்டி உங்கள் கட்டிடத்தில் பின் வையுங்கள். கூரியருக்கு அதே இடம் கிடைக்கும்.
# back | Returns | Return | वापसी | திருப்பி அனுப்புதல்
return_cost | (?:charge|cost|fee|free)(?: \S+){0,4} (?:return|cancel)(?: \S+){0,3}
Does it cost anything to send it back now? = {back}
Abhi wapas bhejne ka charge hai? = {back}
अभी वापस भेजने का चार्ज है? = {back}
இப்போது திருப்பி அனுப்பக் கட்டணம் உண்டா? = {back}
undo_return | can i (?:undo|stop|change)(?: \S+){0,3} return(?: \S+){0,3}
Can I undo a return? = Once the return is confirmed, I cannot undo it alone. Tell me quickly and our desk will try; I cannot promise it.
Return cancel ho sakta hai? = Return confirm hone ke baad main khud nahi rok sakta. Jaldi bataiye, team koshish karegi; vaada nahi kar sakta.
क्या वापसी रोकी जा सकती है? = वापसी पक्की होने के बाद मैं खुद नहीं रोक सकता। जल्दी बताइए, टीम कोशिश करेगी; वादा नहीं कर सकता।
திருப்பி அனுப்புவதை நிறுத்தலாமா? = உறுதியான பிறகு என்னால் தனியாக நிறுத்த முடியாது. சீக்கிரம் சொல்லுங்கள், குழு முயற்சிக்கும்; உறுதி தர முடியாது.
reorder | can i (?:order|buy) (?:it )?again(?: \S+){0,3}|dobara order(?: \S+){0,3}
If it goes back, can I order again? = That is up to {brand}. You would place a new order with them.
Wapas gaya to phir order kar sakta hoon? = Ye {brand} par hai. Unke yahan naya order karna hoga.
वापस गया तो फिर ऑर्डर कर सकता हूँ? = यह {brand} पर है। उनके यहाँ नया ऑर्डर करना होगा।
திரும்பிப் போனால் மீண்டும் ஆர்டர் செய்யலாமா? = அது {brand} முடிவு. அவர்களிடம் புதிய ஆர்டர் செய்ய வேண்டும்.
other_city | (?:deliver|send)(?: \S+){0,4} (?:another|different|other) (?:city|town|state)(?: \S+)?|doosre (?:shahar|sheher)(?: \S+){0,3}
Can you deliver to another city? = Tell me the full address with the pincode. I check whether the courier serves it before I save anything.
Kya doosre shahar mein bhej sakte hain? = Pincode ke saath poora address bataiye. Save karne se pehle main check karunga ki wahan delivery hoti hai.
क्या दूसरे शहर में भेज सकते हैं? = पिनकोड के साथ पूरा पता बताइए। सेव करने से पहले मैं जाँचूँगा कि वहाँ डिलीवरी होती है।
வேறு ஊருக்கு அனுப்ப முடியுமா? = பின்கோடுடன் முழு முகவரியைச் சொல்லுங்கள். சேமிக்கும் முன் அங்கே டெலிவரி உண்டா என்று பார்க்கிறேன்.
pickup | (?:can|could) i (?:pick ?up|collect|come and (?:get|take))(?: \S+){0,5}|(?:khud|hub se) (?:le|lene|utha)\S*(?: \S+){0,3}
Can I collect it myself? = I cannot arrange a pickup here. Say “talk to a person” and our desk will tell you whether the hub allows it.
Kya main khud le sakta hoon? = Main yahan pickup tay nahi kar sakta. “Kisi se baat karni hai” likhiye, team batayegi ki hub se milega ya nahi.
क्या मैं खुद ले सकता हूँ? = मैं यहाँ पिकअप तय नहीं कर सकता। “किसी से बात करनी है” लिखिए, टीम बताएगी कि हब से मिलेगा या नहीं।
நானே வந்து வாங்கலாமா? = இங்கே ஏற்பாடு செய்ய முடியாது. “ஒருவரிடம் பேச வேண்டும்” என்று எழுதுங்கள், மையம் அனுமதிக்குமா என்று குழு சொல்லும்.
`;
