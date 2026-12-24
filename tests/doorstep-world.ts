import type { TestContext } from 'node:test';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

/** A whole agent with a mock TMS that loses answers now and then, for tests that talk to it like a customer. */
export async function world(test: TestContext) {
  const now = new Date('2026-12-21T05:00:00Z'), tms = new MockTms({ loseResponse: 0.1, error500: 0.1 }), log = console.log; console.log = () => {}; await tms.start(); tms.now = () => now;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 1, maxAttempts: 14 }, now: () => now, llm: null }); await svc.store.init();
  test.after(async () => { console.log = log; await tms.stop(); });
  return {
    async start(lang: Lang) {
      const awb = tms.add('CUSTOMER_NOT_REACHABLE', lang), c = (await svc.startEval(awb, 'k'))!; Object.assign(svc.agent.shipmentOf(c).address, { city: 'Mumbai', pincode: '400013' });
      return { say: async (t: string) => (await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n'), writes: () => tms.writes.filter((w) => w.awb === awb).map((w) => w.body), status: () => c.status as string, reason: () => c.handoffReason ?? '' };
    },
  };
}
