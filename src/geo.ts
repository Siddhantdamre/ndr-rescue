import { readFileSync } from 'node:fs';
import type { Address } from './types.ts';

const data = JSON.parse(readFileSync(new URL('../config/pincodes.json', import.meta.url), 'utf8')) as { cities: Record<string, [number, number]>; pins: Record<string, [number, number]> };
const cities = new Map(Object.entries(data.cities).map(([name, at]) => [name.toLowerCase(), { name, at }]));

/** Where to draw an address on the desk's map: its pincode if that is mapped, else its city. Never the house itself. */
export function locate(a: Pick<Address, 'city' | 'pincode'>): { key: string; label: string; city: string; exact: boolean; lat: number; lon: number } | null {
  const pin = Object.hasOwn(data.pins, a.pincode) ? data.pins[a.pincode] : null;
  if (pin) return { key: a.pincode, label: a.pincode, city: a.city, exact: true, lat: pin[0], lon: pin[1] };
  const c = cities.get(a.city.trim().toLowerCase());
  return c ? { key: c.name, label: c.name, city: c.name, exact: false, lat: c.at[0], lon: c.at[1] } : null;
}
