import { describe, expect, it } from 'vitest';
import { dioramaFrame } from '../src/game/diorama.ts';

describe('atlas do piloto Bosque em maquete', () => {
  it('mantém a ordem dos 32 quadros usados pelo renderizador', () => {
    const views = ['front', 'side', 'back'];
    const poses = ['idle0', 'idle1', 'blink', 'walk0', 'walk1', 'walk2', 'walk3', 'dig0', 'dig1', 'push'];
    const keys = [...views.flatMap(view => poses.map(pose => `miner:${view}:${pose}`)), 'miner:hurt', 'miner:cheer'];
    expect(keys.map(dioramaFrame)).toEqual(Array.from({ length: 32 }, (_, i) => i));
  });

  it('cai no quadro parado da frente em uma pose não reconhecida', () => {
    expect(dioramaFrame('miner:side:unknown')).toBe(0);
    expect(dioramaFrame('miner:unknown:dig1')).toBe(0);
  });
});
