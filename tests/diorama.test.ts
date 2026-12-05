import { describe, expect, it } from 'vitest';
import { DIORAMA_DIRECTIONS, DIORAMA_DIG_HIT, DIORAMA_POSES, dioramaDigEase, dioramaFrame, dioramaHeading, turnDiorama } from '../src/game/dioramaMotion.ts';

describe('movimento visual do Bosque em maquete', () => {
  it('usa os oito ângulos do atlas, inclusive andando para a esquerda', () => {
    expect(dioramaFrame(dioramaHeading(0, 1), 'idle')).toBe(0);
    expect(dioramaFrame(dioramaHeading(1, 0), 'idle')).toBe(2 * DIORAMA_POSES);
    expect(dioramaFrame(dioramaHeading(0, -1), 'idle')).toBe(4 * DIORAMA_POSES);
    expect(dioramaFrame(dioramaHeading(-1, 0), 'idle')).toBe(6 * DIORAMA_POSES);
    expect(dioramaFrame(-Math.PI / 4, 'blink')).toBe(7 * DIORAMA_POSES + 2);
    expect(dioramaFrame(0, 'cheer')).toBe(DIORAMA_DIRECTIONS * DIORAMA_POSES + 1);
  });

  it('emenda o pé de apoio entre passos sem mudar a duração do turno', () => {
    expect(dioramaFrame(0, 'walk', 110, 110, 0)).toBe(dioramaFrame(0, 'walk', 0, 110, 1));
    expect(dioramaFrame(0, 'walk', 110, 110, 1)).toBe(dioramaFrame(0, 'walk', 0, 110, 2));
  });

  it('liga o quadro de impacto ao instante em que a terra solta', () => {
    expect(dioramaFrame(0, 'dig', DIORAMA_DIG_HIT - 1)).toBe(17);
    expect(dioramaFrame(0, 'dig', DIORAMA_DIG_HIT)).toBe(18);
    expect(dioramaDigEase(0, 110)).toBe(0);
    expect(dioramaDigEase(DIORAMA_DIG_HIT / 110, 110)).toBeCloseTo(.12);
    expect(dioramaDigEase(1, 110)).toBe(1);
  });

  it('vira pelo caminho curto; com movimento reduzido vai direto ao ângulo final', () => {
    const target = -Math.PI + .1;
    expect(turnDiorama(Math.PI - .1, target, 16, false)).toBeGreaterThan(Math.PI - .1);
    expect(turnDiorama(Math.PI - .1, target, 16, true)).toBe(target);
  });
});
