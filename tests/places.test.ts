import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPlaces, readPlaces } from '../src/places.ts';

const feature = (name: string, lat: number, lon: number, type = 'city') => ({ properties: { name, type, state: 'Bihar', country: 'India' }, geometry: { coordinates: [lon, lat] } });
test('place search keeps only usable places, and asks the outside service once per question', async () => {
  const body = { features: [feature('Patna', 25.6, 85.1), feature('Patna', 25.6, 85.1), feature('', 1, 1), { properties: { name: 'Nowhere' } }, feature('Pole', 89, 0), feature('Gandhi Maidan', 25.61, 85.14, 'street')] };
  assert.deepEqual(readPlaces(body).map((p) => [p.name, p.detail, p.zoom]), [['Patna', 'Bihar, India', 13.5], ['Gandhi Maidan', 'Bihar, India', 16.3]]);
  let asked = 0, sent = ''; const ask = (async (url: string, o: RequestInit) => { asked++; sent = url + JSON.stringify(o.headers); return new Response(JSON.stringify(body)); }) as unknown as typeof fetch;
  await Promise.all([findPlaces(' Patna  Bihar', ask), findPlaces('patna bihar', ask)]); await findPlaces('PATNA BIHAR', ask);
  assert.equal(asked, 1); assert.match(sent, /q=patna\+bihar/); assert.match(sent, /map-search/);
});
test('a broken place service is an error, never an empty answer that looks true, and is not remembered', async () => {
  await assert.rejects(findPlaces('kochi', (async () => new Response('busy', { status: 503 })) as unknown as typeof fetch)); await assert.rejects(findPlaces('kochi', (async () => new Response('{}')) as unknown as typeof fetch));
  assert.equal((await findPlaces('kochi', (async () => new Response(JSON.stringify({ features: [feature('Kochi', 9.9, 76.2)] }))) as unknown as typeof fetch)).length, 1);
});

test('when the place service is down, pressing Go asks the stand-in, typing never does, and nobody waits twice', async () => {
  const asked: string[] = [], ask = (async (url: string) => { asked.push(new URL(url).hostname); if (/photon/.test(url)) throw new Error('down'); return new Response(JSON.stringify([{ name: 'Burj Khalifa', lat: '25.19703', lon: '55.27413', addresstype: 'tourism', address: { road: 'Sheikh Road', city: 'Dubai', country: 'United Arab Emirates' } }, { name: 'Broken' }])); }) as unknown as typeof fetch;
  await assert.rejects(findPlaces('burj', ask)); assert.deepEqual(asked, ['photon.komoot.io']);
  const [p, ...rest] = await findPlaces('burj', ask, true); assert.equal(rest.length, 0); assert.deepEqual([p.name, p.detail, p.lat, p.zoom], ['Burj Khalifa', 'Sheikh Road, Dubai, United Arab Emirates', 25.19703, 15.5]);
  assert.deepEqual(asked, ['photon.komoot.io', 'nominatim.openstreetmap.org'], 'the broken one is left alone for a minute');
  await findPlaces('burj', ask); assert.equal(asked.length, 2, 'and the answer is kept');
});
