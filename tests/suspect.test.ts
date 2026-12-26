import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suspect, SUSPECT } from '../public/suspect.js';

const TRICKS = ['Your parcel could not be delivered. Pay Rs 25 for redelivery: http://indiapost-help.top/x', 'Delivery failed. Share the OTP with our agent to reschedule', 'Install this app to track your parcel: track.apk', 'Courier: please send ₹10 on GPay 9876543210 to release your parcel', 'Address update fee ₹5 pay now bit.ly/ab12', 'Dobara delivery ke liye 20 rupaye charge dijiye', 'आपका पार्सल रुका है। ओटीपी बताइए', 'दोबारा डिलीवरी के लिए ₹20 शुल्क दें', 'மீண்டும் டெலிவரி செய்ய ₹20 கட்டணம் செலுத்தவும்', 'உங்கள் ஓடிபி சொல்லுங்கள்', 'Pay to delivery.boy@ybl to get your parcel', 'Download AnyDesk so that we can help with your refund'];
const FINE = ['Your order is out for delivery today between 4 pm and 8 pm.', 'Hi! We tried to deliver your parcel today. When should we come again?', 'Aapka parcel kal subah aayega.', 'आपका पार्सल कल सुबह आएगा।', 'உங்கள் பார்சல் நாளை காலை வரும்.', 'Never share your OTP with anyone.', 'Please keep ₹599 ready in cash for the courier.'];
test('the usual delivery tricks are named, and ordinary delivery messages are not', () => {
  for (const t of TRICKS) assert.equal(suspect(t).verdict, 'trick', t); for (const t of FINE) assert.equal(suspect(t).verdict, 'none', t);
  assert.deepEqual(suspect('Track: https://ours.example/c/abc', 'ours.example'), { verdict: 'none', signs: [], ours: true }); for (const t of ['https://ours.example.evil.top/c/abc', 'https://evil.top/ours.example', 'https://ours-example.top']) assert.equal(suspect(t, 'ours.example').ours, false, t); assert.equal(suspect('See https://evil.top/x', 'ours.example').verdict, 'careful');
});
test('every sign is explained in all four languages, nothing is called safe, and a huge text is quick', () => {
  const keys = Object.keys(SUSPECT.en).sort(); for (const l of ['en', 'hinglish', 'hi', 'ta']) assert.deepEqual(Object.keys(SUSPECT[l]).sort(), keys, l); assert.doesNotMatch(SUSPECT.en.none, /safe/i);
  for (const x of ['pay ', 'a.', 'fee 9876543210 ', '@ybl ', 'redeliver ']) { const t = performance.now(); suspect(x.repeat(3000 / x.length)); assert.ok(performance.now() - t < 300, x); }
});
