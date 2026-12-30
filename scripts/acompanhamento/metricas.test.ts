import { describe, expect, it } from 'vitest';
import { duracao, linhaDaLoja, relatorio, totais } from './metricas.ts';

const SEG = '2027-01-03';
const quando = (iso: string) => new Date(iso);

describe('acompanhamento semanal', () => {
  it('publicada no prazo: tempo do rascunho até a primeira publicação', () => {
    const l = linhaDaLoja(SEG, {
      id: 'a', nome: 'Centro', envios: 3,
      semana: { status: 'publicada', versao: 2, criadaEm: quando('2026-12-30T13:00:00-03:00') },
      primeiraPublicacao: quando('2026-12-30T14:05:00-03:00'),
      resumo: { bloqueios: 0, alertas: 2, coberturas: 1 },
    });
    expect(l).toEqual({ loja: 'Centro', situacao: 'publicada (versão 2)', noPrazo: true, minutosParaMontar: 65, reaberturas: 1, bloqueios: 0, alertas: 2, coberturas: 1, envios: 3, leiConferida: undefined, problemasDaLei: [] });
  });

  it('publicada depois de a semana começar não está no prazo; rascunho e semana vazia', () => {
    expect(linhaDaLoja(SEG, { id: 'b', nome: 'B', envios: 0, semana: { status: 'publicada', versao: 1 }, primeiraPublicacao: quando('2027-01-04T08:00:00-03:00') }).noPrazo).toBe(false);
    const r = linhaDaLoja(SEG, { id: 'c', nome: 'C', envios: 0, semana: { status: 'rascunho', versao: 1 }, resumo: { bloqueios: 4, alertas: 0, coberturas: 0 } });
    expect(r).toMatchObject({ situacao: 'rascunho', noPrazo: undefined, minutosParaMontar: undefined, bloqueios: 4 });
    expect(linhaDaLoja(SEG, { id: 'd', nome: 'D', envios: 0 }).situacao).toBe('não montada');
    expect(linhaDaLoja(SEG, { id: 'e', nome: 'E', envios: 0, semana: { status: 'rascunho', versao: 3 } }).situacao).toBe('reaberta (versão 3)');
  });

  it('totais e texto para colar numa mensagem', () => {
    const linhas = [
      linhaDaLoja(SEG, { id: 'a', nome: 'Centro', envios: 2, semana: { status: 'publicada', versao: 1, criadaEm: quando('2027-01-01T10:00:00-03:00') }, primeiraPublicacao: quando('2027-01-01T11:00:00-03:00') }),
      linhaDaLoja(SEG, { id: 'b', nome: 'Prado', envios: 0, semana: { status: 'rascunho', versao: 1 }, resumo: { bloqueios: 81, alertas: 0, coberturas: 0 } }),
    ];
    expect(totais(linhas)).toEqual({ lojas: 2, publicadas: 1, noPrazo: 1, comBloqueio: 1, foraDaLei: 0, reaberturas: 0, envios: 2, mediaMinutos: 60 });
    const texto = relatorio(SEG, linhas);
    expect(texto).toContain('Semana de 03/01/2027');
    expect(texto).toContain('1 de 2 lojas publicaram · 1 no prazo · 1 com bloqueio por lei');
    expect(texto).toContain('- Prado: rascunho; no prazo: —; montar: sem dado');
  });

  it('conferência independente da lei: aviso no topo e os problemas embaixo da loja', () => {
    const l = linhaDaLoja(SEG, {
      id: 'a', nome: 'Centro', envios: 0, semana: { status: 'publicada', versao: 1 }, resumo: { bloqueios: 0, alertas: 0, coberturas: 0 },
      lei: { versao: 1, bloqueios: 1, semCadastro: 1, problemas: ['Ana, dia 6: 6 dias seguidos'] },
    });
    expect(l.leiConferida).toBe(1);
    const texto = relatorio(SEG, [l, linhaDaLoja(SEG, { id: 'b', nome: 'Prado', envios: 0, lei: { versao: 2, bloqueios: 0, semCadastro: 0, problemas: [] } })]);
    expect(texto).toContain('ATENÇÃO: 1 loja publicou escala fora da lei');
    expect(texto).toContain('lei (conferência): 1 bloqueio(s) NA ESCALA PUBLICADA');
    expect(texto).toContain('    ! Ana, dia 6: 6 dias seguidos');
    expect(texto).toContain('    ! 1 linha(s) publicada(s) de pessoa sem cadastro');
    expect(texto).toContain('- Prado: não montada; no prazo: —; montar: sem dado; reaberturas: 0; bloqueios: 0; alertas: 0; coberturas: 0; envios: 0; lei (conferência): ok');
  });

  it('duração legível', () => {
    expect(duracao(65)).toBe('1h05');
    expect(duracao(1440 + 180)).toBe('1 dia e 3h');
    expect(duracao(undefined)).toBe('sem dado');
  });
});
