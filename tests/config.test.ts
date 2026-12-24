import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseUrl } from '../src/config.ts';

test('a database address is found however it was copied', () => {
  const url = 'postgresql://user:s3cr-t@ep-x-pooler.neon.tech/db?sslmode=require&channel_binding=require';
  for (const raw of [url, `psql '${url}'`, `"${url}"`, `DATABASE_URL=${url}`, `  ${url}\n`]) assert.equal(databaseUrl(raw), url, raw);
  assert.equal(databaseUrl(''), ''); assert.equal(databaseUrl(undefined), '');
});
test('an unusable address stops the start with a plain reason that never shows the value', () => {
  for (const [raw, why] of [['ep-x-s3cret.neon.tech', /postgresql:\/\//], ['postgresql://user:****@ep-s3cret.neon.tech/db', /hidden password/], ['postgresql://user:s3cret', /cut short/]] as const)
    assert.throws(() => databaseUrl(raw), (e: Error) => why.test(e.message) && !e.message.includes('s3cret'), raw);
});
