/**
 * Banco de cavernas da Expedição: 6 faixas de dificuldade × N cavernas por região.
 * Gravado em src/levels/baked/pool-<região>.json. Carregamento instantâneo no celular.
 *
 *   node scripts/bake-pool.ts          (todas as regiões em paralelo)
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../src/core/generator.ts';
import { hashSeed } from '../src/core/rng.ts';
import type { RegionId } from '../src/core/types.ts';
import { paramsFor } from '../src/levels/progression.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'src', 'levels', 'baked');
export const TIERS = [0.08, 0.25, 0.42, 0.6, 0.78, 0.95];
const PER_TIER = 12;

function bake(region: RegionId) {
  const pool: { rows: string[]; par: number; solution: string; w: number; h: number }[][] = [];
  TIERS.forEach((difficulty, t) => {
    const tier: (typeof pool)[number] = [];
    for (let k = 0; tier.length < PER_TIER && k < PER_TIER * 4; k++) {
      const seed = hashSeed('pool', region, t, k);
      const c = generate(paramsFor(region, difficulty, seed), seed, { attempts: 10, maxNodes: 45000 });
      if (c) tier.push({ rows: c.level.rows, par: c.level.par!, solution: c.level.solution!, w: c.level.w, h: c.level.h });
    }
    pool.push(tier);
    console.log(`[${region}] faixa ${t + 1}/${TIERS.length}: ${tier.length} cavernas`);
  });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `pool-${region}.json`), JSON.stringify(pool) + '\n');
}

const arg = process.argv[2] as RegionId | undefined;
if (arg) bake(arg);
else for (const r of ['forest', 'ice', 'fire', 'crystal', 'fungi', 'mine', 'shadow', 'ruins', 'hive']) spawn(process.execPath, [fileURLToPath(import.meta.url), r], { stdio: 'inherit' });
