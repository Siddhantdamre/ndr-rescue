// The 3D street's files: everything the page asks for is there, and every model stays inside its file.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const at = (name: string) => new URL(`../public/world/${name}`, import.meta.url), text = (name: string) => readFileSync(at(name), 'utf8');

test('every picture the street loads exists, and together they stay light enough for a phone', () => {
  const names = [...text('art.js').matchAll(/(?:COLOUR|DATA) = \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((n) => `art/${n[1]}.webp`));
  assert.equal(names.length, 13); const total = [...names, 'art/models.bin', 'art/models.json'].reduce((sum, n) => sum + statSync(at(n)).size, 0);
  assert.ok(total < 4.5e6, `the street would download ${total} bytes`);
});

test('every model points inside its file, and every model the street uses was made', () => {
  const index = JSON.parse(text('art/models.json')) as Record<string, [string, number, number, number, number, number][]>, bin = readFileSync(at('art/models.bin'));
  for (const [name, parts] of Object.entries(index)) for (const [mat, start, corners, tri, count, wide] of parts) {
    assert.ok(start + corners * 16 <= bin.length && tri + count * wide <= bin.length && count % 3 === 0, `${name}/${mat}`);
    let most = 0; for (let i = 0; i < count; i++) most = Math.max(most, wide === 4 ? bin.readUInt32LE(tri + i * 4) : bin.readUInt16LE(tri + i * 2)); assert.ok(most < corners, `${name}/${mat} uses corner ${most} of ${corners}`);
  }
  const used = ['truck', 'wheel', 'auto', 'smallwheel', 'car', 'suv', 'scooter', 'tank', 'tree1', 'tree2', 'tree3', 'far1', 'far2', 'shirt', 'collar', 'hips', 'thigh', 'shin', 'shoe', 'sleeve', 'forearm', 'head', 'hair', 'bun', 'skirt', 'pallu', 'cap', 'bag'];
  assert.deepEqual(used.filter((n) => !index[n]), []);
});
