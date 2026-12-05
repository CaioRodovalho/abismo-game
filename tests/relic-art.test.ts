import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { RELICS } from '../src/game/meta.ts';
import { relicArt } from '../src/ui/relicArt.ts';

it('cada relíquia do acervo tem uma ilustração quadrada própria', () => {
  const files = RELICS.map((relic) => {
    const file = readFileSync(new URL(`../public/${relicArt(relic)}`, import.meta.url), 'utf8');
    expect(file, relic.id).toMatch(/<svg[^>]+viewBox="0 0 128 128"/);
    return [...file.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]).join(' ');
  });
  expect(files.every(Boolean)).toBe(true);
  expect(new Set(files).size).toBe(RELICS.length);
});
