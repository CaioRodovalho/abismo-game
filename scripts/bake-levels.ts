/**
 * Gera as fases da campanha offline e grava em src/levels/baked/<região>.json.
 *
 *   npm run levels            (todas as regiões em paralelo)
 *   node scripts/bake-levels.ts fire
 *
 * As fases ficam determinísticas (sementes fixas), já validadas pelo solver e com a meta
 * de movimentos (par) calculada. No celular não existe custo de geração para a campanha.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../src/core/generator.ts';
import { parseLevel } from '../src/core/legend.ts';
import { hashSeed } from '../src/core/rng.ts';
import { settle } from '../src/core/rules.ts';
import { encodePath, parOf, solve } from '../src/core/solver.ts';
import type { Level, RegionId } from '../src/core/types.ts';
import { HANDMADE } from '../src/levels/handmade.ts';
import { caveName, paramsFor } from '../src/levels/progression.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'src', 'levels', 'baked');
const REGIONS: RegionId[] = ['forest', 'ice', 'fire', 'crystal', 'fungi', 'mine', 'shadow', 'ruins', 'hive'];
const COUNT = 12;

function bakeRegion(region: RegionId) {
  const levels: Level[] = [];
  for (let i = 0; i < COUNT; i++) {
    const difficulty = 0.05 + (0.95 * i) / (COUNT - 1);
    let found = null;
    for (let tries = 0; tries < 6 && !found; tries++) {
      const seed = hashSeed('abismo-v6', region, i, tries);
      const params = paramsFor(region, difficulty, seed);
      found = generate(params, seed, {
        attempts: 16,
        maxNodes: 60000,
        traps: true,
        id: `${region}-g${i + 1}`,
        name: caveName(region, seed),
      });
    }
    if (!found) {
      console.error(`[${region}] falhou na fase ${i + 1}`);
      continue;
    }
    // Tenta melhorar a meta com uma busca ótima.
    const start = settle(parseLevel(found.level));
    const best = solve(start, { maxNodes: 200000, weight: 1 });
    if (best.path && best.path.length < found.len) {
      found.level.par = parOf(best.path);
      found.level.solution = encodePath(best.path);
    }
    levels.push(found.level);
    console.log(`[${region}] ${i + 1}/${COUNT} "${found.level.name}" par=${found.level.par} score=${found.score} ${found.mechanics.join(',')}`);
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${region}.json`), JSON.stringify(levels, null, 1) + '\n');
}

/** Meta e solução ótimas das fases feitas à mão. */
function bakeHandmade() {
  const out: Record<string, { par: number; solution: string }> = {};
  for (const list of Object.values(HANDMADE)) {
    for (const l of list) {
      const r = solve(settle(parseLevel(l)), { maxNodes: 400000, weight: 1 });
      if (!r.path) throw new Error(`Fase feita à mão sem solução: ${l.id}`);
      out[l.id] = { par: parOf(r.path), solution: encodePath(r.path) };
    }
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'handmade.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(`[handmade] ${Object.keys(out).length} fases verificadas`);
}

const arg = process.argv[2] as RegionId | 'handmade' | undefined;
if (arg === 'handmade') bakeHandmade();
else if (arg) bakeRegion(arg);
else {
  bakeHandmade();
  for (const r of REGIONS) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), r], { stdio: 'inherit' });
    child.on('exit', (code) => code && console.error(`${r} terminou com código ${code}`));
  }
}
