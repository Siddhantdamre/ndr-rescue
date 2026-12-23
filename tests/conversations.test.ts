import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heldout } from '../eval/heldout.ts';
console.log = () => {};
test('held-out conversations reach the right TMS state', async () => { const r = await heldout(); assert.deepEqual(r.failures, []); });
