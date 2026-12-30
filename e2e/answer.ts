import type { Page } from '@playwright/test';

/** Works out the answer from the words on the phones, as a person would. Null until enough clues have arrived. */
export async function readAnswer(...phones: Page[]) {
  const clues = await Promise.all(phones.map((phone) => phone.locator('.cc-clues').allInnerTexts()));
  const text = clues.flat().join(' ').replace(/\s+/g, ' ');
  const zones = new Map(
    [...text.matchAll(/\b([A-C]) (?:is at the )?(BRIDGE|TOWER|MARKET|CAVE)\b/g)].map((m) => [m[1], m[2]]),
  );
  const shapes = new Map(
    [...text.matchAll(/\b([A-C]) (?:is a )?(CIRCLE|TRIANGLE|BOX|STAR)\b/g)].map((m) => [m[1], m[2]]),
  );
  const rules = new Map(
    [...text.matchAll(/\b(CIRCLE|TRIANGLE|BOX|STAR) (?:needs )?(WALL|NET|FLARE|DRONE)\b/g)].map((m) => [m[1], m[2]]),
  );
  const fake = /\bFAKE (CIRCLE|TRIANGLE|BOX|STAR)\b|\b(CIRCLE|TRIANGLE|BOX|STAR) is fake/.exec(text);
  const real = [...shapes].filter(([, shape]) => shape !== (fake?.[1] ?? fake?.[2]));
  const [id, shape] = real[0] ?? [];
  const zone = zones.get(id);
  const counter = rules.get(shape);
  return real.length === 1 && zone && counter ? { zone, counter } : null;
}
