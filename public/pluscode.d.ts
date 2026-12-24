export function plusCode(lat: number, lon: number): string;
export function fromPlusCode(code: string, near?: { lat: number; lon: number }): { lat: number; lon: number } | null;
export function metresApart(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number;
