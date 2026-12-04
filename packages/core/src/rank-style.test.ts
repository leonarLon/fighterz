import { describe, expect, it } from 'vitest';
import { RANK_NOUN, rankStyle, rankTipColor } from './index';

describe('rankStyle', () => {
  it('cada modalidade tem o próprio desenho', () => {
    expect(rankStyle('jiu-jitsu')).toBe('faixa_ponteira');
    expect(rankStyle('muay-thai')).toBe('kruang');
    expect(rankStyle('capoeira')).toBe('corda');
    for (const slug of ['judo', 'karate', 'taekwondo', 'krav-maga', 'kickboxing']) expect(rankStyle(slug)).toBe('faixa');
  });
  it('Muay Thai e Capoeira nunca usam faixa', () => {
    expect(RANK_NOUN[rankStyle('muay-thai')]).toBe('kruang');
    expect(RANK_NOUN[rankStyle('capoeira')]).toBe('corda');
  });
  it('modalidade desconhecida ou nula cai na faixa lisa (sem ponteira de jiu-jitsu)', () => {
    expect(rankStyle('nova-arte')).toBe('faixa');
    expect(rankStyle(null)).toBe('faixa');
  });
});

describe('rankTipColor', () => {
  it('lê a cor da ponta no nome', () => {
    expect(rankTipColor('Faixa Vermelha ponta preta')).toBe('#111111');
    expect(rankTipColor('Kruang Branco ponta vermelha')).toBe('#DC2626');
  });
  it('pontas compostas da CBMT', () => {
    expect(rankTipColor('Kruang Vermelho ponta azul-claro')).toBe('#60A5FA');
    expect(rankTipColor('Kruang Azul-claro ponta azul-escuro (Monitor)')).toBe('#1E3A8A');
    expect(rankTipColor('Kruang Azul-escuro ponta preta (Instrutor)')).toBe('#111111');
    // "ponta branca e vermelha": a primeira cor vai na ponta (o nome completo continua no texto).
    expect(rankTipColor('Kruang Preto ponta branca e vermelha (Grão-mestre)')).toBe('#FFFFFF');
    expect(rankTipColor('Kruang Azul-claro')).toBeNull();
  });
  it('sem ponta, nada', () => {
    expect(rankTipColor('Faixa Azul')).toBeNull();
    expect(rankTipColor(null)).toBeNull();
  });
});
