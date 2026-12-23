import { pool, save, say, seed, world } from './lib.ts';

/** E6. The TMS allows 30 requests a minute and the client uses 29. How many conversations a day is that, when the TMS is healthy and when it is not? */
const LIMIT = 29, N = 300, rows = [];
const plain = globalThis.fetch;
for (const [name, chaos] of [['healthy', {}], ['10% errors, 20% lost replies', { error500: 0.1, loseResponse: 0.2 }], ['30% errors, 30% lost replies', { error500: 0.3, loseResponse: 0.3 }]] as const) for (const [flow, reason, turns] of [
  ['re-attempt', 'CUSTOMER_NOT_REACHABLE', ['tomorrow evening', 'yes']],
  ['new address, then re-attempt', 'ADDRESS_ISSUE', ['Flat 12, Lake View Apartments, Hill Road, near City Library, 400050', 'yes', 'tomorrow evening', 'yes']],
] as const) {
  seed(31);
  const { mock, svc } = await world(chaos); let requests = 0;
  globalThis.fetch = ((...a: Parameters<typeof fetch>) => { if (String(a[0]).startsWith(mock.base)) requests++; return plain(...a); }) as typeof fetch;
  const ok = await pool(Array.from({ length: N }), 30, async () => {
    const awb = mock.add(reason), s = svc.upsert(svc.addTenant('k'), mock.ships.get(awb)!.ndr as never), c = svc.agent.start(s, 'eval');
    for (const t of turns) await svc.agent.receive(c.id, t);
    return !!mock.ships.get(awb)!.next;
  });
  const per = requests / N, row = { tms: name, flow, n: N, booked: ok.filter(Boolean).length, requestsPerConversation: per, perHour: Math.floor(LIMIT * 60 / per) };
  rows.push(row); say(JSON.stringify(row)); await mock.stop();
}
globalThis.fetch = plain;
save('budget', { limitPerMinute: LIMIT, rows });
process.exit(0);
