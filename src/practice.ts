import { randomInt } from 'node:crypto';
import { config } from './config.ts';
import { istDate, weekday } from './dates.ts';
import type { Store } from './store.ts';
import { TmsClient, TmsError, type RawNdr, type TmsState } from './tms.ts';

/**
 * A practice copy of the client's system. On 26 December 2026 their sandbox refused every save for hours, so nobody who tried the demo
 * could see a delivery finish. While that lasts, a new demo delivery lives here instead: same rules, same calls, same keys.
 * It holds only made-up deliveries, the pages say that it is practice, and the test hooks never use it.
 */
export const PRACTICE = 'practice';
interface Copy { ndr: RawNdr; state: TmsState; keys: string[] }
const HOMES = [['14, Lakshmi Niwas, Sector 17C', 'Gurugram', '122001'], ['22, Hill Road', 'Mumbai', '400050'], ['7, 5th Block, Koramangala', 'Bengaluru', '560095'], ['31, Gandhi Nagar Main Road', 'Chennai', '600020']];
const GOODS: [string, string, number][] = [['Wakefit', 'Pillow, set of 2', 849], ['Mamaearth', 'Hair oil and shampoo', 599], ['Plum', 'Face wash kit', 475], ['Wakefit', 'Cotton bedsheet', 1149]];
const REMARKS: Record<string, string> = { CUSTOMER_NOT_REACHABLE: 'Knocked, no answer', ADDRESS_ISSUE: 'Could not find the house', COD_NOT_READY: 'Cash not ready', CUSTOMER_REFUSED: 'Refused at the door', FUTURE_DELIVERY_REQUESTED: 'Asked for another day' };
const NAMES = ['Asha Rao', 'Imran Khan', 'Meena Iyer', 'Rohit Das', 'Neha Jain', 'Arjun Nair', 'Pooja Singh', 'Vikram Patil'], FAR = ['560001', '799001', '999999'];
const pick = <T>(list: T[]) => list[randomInt(list.length)], refuse = (status: number, code: string, message: string): never => { throw new TmsError(status, code, message, false); };

export class PracticeTms extends TmsClient {
  private store: Store; private now: () => Date;
  constructor(store: Store, now: () => Date = () => new Date()) { super(PRACTICE); this.store = store; this.now = now; }
  private read(awb: string): Copy { const x = this.store.get('meta', `${PRACTICE}:${awb}`); return x ? JSON.parse(x.value) as Copy : refuse(404, 'NOT_FOUND', 'No such shipment'); }
  private keep(x: Copy) { const id = `${PRACTICE}:${x.ndr.awb}`; this.store.save('meta', id, { id, value: JSON.stringify(x) }); }
  private tell(x: Copy, event: string, detail: string) { x.state.timeline!.push({ at: this.now().toISOString(), event, detail }); }

  override async sandboxNdr(b: { reason_code: string; language: string; customer_name?: string }): Promise<RawNdr> {
    const awb = 'PRAC' + randomInt(16 ** 8).toString(16).toUpperCase().padStart(8, '0'), [line1, city, pincode] = pick(HOMES), [brand, item, amount] = pick(GOODS), at = this.now().toISOString(), address = { line1, city, pincode };
    const ndr: RawNdr = { ndr_id: 'N' + awb, awb, brand, reason_code: b.reason_code, courier_remark: REMARKS[b.reason_code] ?? 'Not delivered', attempt_no: 1, attempted_at: at, payment_mode: 'COD', cod_amount: amount, customer: { name: b.customer_name ?? pick(NAMES), phone: '0' + String(randomInt(1e9)).padStart(9, '0'), preferred_language: b.language }, address, items: [{ name: item, qty: 1 }], status: 'open' };
    const x: Copy = { ndr, keys: [], state: { awb, status: 'NDR', next_attempt: null, payment_mode: 'COD', payment_link: null, opted_out: false, address, timeline: [] } };
    this.tell(x, 'NDR', `Attempt 1: ${ndr.courier_remark}`); this.keep(x); return ndr;
  }
  override async ndrByAwb(awb: string): Promise<RawNdr | null> { try { return this.read(awb).ndr; } catch { return null; } }
  override async shipment(awb: string): Promise<TmsState> { return this.read(awb).state; }
  override async pincode(pin: string) { const valid = /^[1-9]\d{5}$/.test(pin); return { valid, serviceable: valid && !FAR.includes(pin) }; }
  override async write(awb: string, action: string, body: unknown, idem: string): Promise<TmsState> {
    const x = this.read(awb), s = x.state, b = body as Record<string, string>; if (x.keys.includes(idem)) return s;
    if (s.opted_out) refuse(409, 'OPTED_OUT', 'Customer opted out');
    if (action === 'reattempt') {
      if (b.date < istDate(this.now()) || b.date > istDate(this.now(), 3) || weekday(b.date) === 0) refuse(422, 'BAD_DATE', 'That day cannot be booked');
      s.next_attempt = { date: b.date, slot: b.slot }; s.status = 'REATTEMPT_SCHEDULED'; this.tell(x, 'REATTEMPT_SCHEDULED', `${b.date} ${b.slot}`);
    } else if (action === 'address') { const { valid, serviceable } = await this.pincode(b.pincode); if (!valid || !serviceable) refuse(422, 'NOT_SERVICEABLE', 'We do not deliver there'); s.address = { line1: b.line1, landmark: b.landmark, city: b.city, pincode: b.pincode }; this.tell(x, 'ADDRESS_UPDATED', `${b.line1}, ${b.pincode}`); }
    else if (action === 'payment-mode') { s.payment_mode = 'PREPAID_PENDING'; s.payment_link = `${config.publicUrl}/practice-payment`; this.tell(x, 'PAYMENT_MODE_CHANGED', 'Online payment'); }
    else if (action === 'rto') { s.status = 'RTO_CONFIRMED'; s.next_attempt = null; this.tell(x, 'RTO_CONFIRMED', b.reason ?? ''); }
    else if (action === 'opt-out') { s.opted_out = true; this.tell(x, 'OPTED_OUT', 'No further messages'); }
    else refuse(404, 'NOT_FOUND', 'Unknown action');
    if (action === 'reattempt' || action === 'rto') x.ndr.status = 'closed';
    x.keys.push(idem); this.keep(x); return s;
  }
}
