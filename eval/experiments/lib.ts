import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Service } from '../../src/service.ts';
import { Store } from '../../src/store.ts';
import type { TmsOptions } from '../../src/tms.ts';
import { MockTms, type Chaos } from '../../tests/mock-tms.ts';

/** Monday 21 December 2026, 10:30 in India: tomorrow and the day after are both working days. */
export const NOW = new Date('2026-12-21T05:00:00Z');
export function seed(n: number) { let a = n >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const say = console.log.bind(console);
console.log = () => {}; // the agent's own event log

export async function world(chaos: Chaos, tms: TmsOptions = {}, store = new Store({})) {
  const mock = await new MockTms(chaos).start(); mock.now = () => NOW;
  const svc = new Service({ store, tms: { base: mock.base, limit: 1e9, backoffMs: 1, maxAttempts: 10, ...tms }, now: () => NOW, llm: null });
  await svc.store.init();
  return { mock, svc };
}
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (!n) return [0, 1];
  const p = k / n, z2 = z * z, d = 1 + z2 / n, m = (p + z2 / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / d;
  return [Math.max(0, m - h), Math.min(1, m + h)];
}
export const pct = (k: number, n: number) => { const [l, h] = wilson(k, n); return `${((100 * k) / n).toFixed(1)}% [${(100 * l).toFixed(1)}, ${(100 * h).toFixed(1)}]`; };
export async function pool<T, R>(items: T[], width: number, job: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = []; let next = 0;
  await Promise.all(Array.from({ length: width }, async () => { while (next < items.length) { const i = next++; out[i] = await job(items[i], i); } }));
  return out;
}
export interface Row { reason_code: string; language: string; customer_turns: string[]; gold: { action: string; day_offset?: number; slot?: string; line1?: string; landmark?: string; pincode?: string } }
/** The pilot conversations came with the client brief and are not in the public repo; see README. */
export const pilot = () => readFileSync(new URL('../data/sample_conversations.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Row);
export function save(name: string, data: unknown) { const dir = new URL('../../docs/results/', import.meta.url); mkdirSync(dir, { recursive: true }); writeFileSync(new URL(name + '.json', dir), JSON.stringify(data, null, 1) + '\n'); }
