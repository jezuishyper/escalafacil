// A contagem de domingos, dias seguidos e descanso começa na primeira semana publicada da loja (Jezuis, 29/12/2026).
// Rascunho de antes dela não conta para as outras semanas, nem para trás nem para a frente.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { contaParaAsVizinhas, montarSemana, paraEntrada, retratoDaConfig, sugerirCorrecao, validarSemana, type Celula, type Linhas } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const [S1, S2, S3] = ['2027-01-04', '2027-01-11', '2027-01-18'] as const;
const loja: Loja = { nome: 'Centro', cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio', cnpj: '', fuso: 'America/Sao_Paulo', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '08:00', fim: '18:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const ana: Colaborador = { nome: 'Ana', funcao: 'Caixa', setor: 'geral', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
/** Trabalha de quarta a domingo; e começa na segunda e trabalha no domingo. */
const QUA_A_DOM = [F, F, T, T, T, T, T];
const SEG_E_DOM = [T, T, T, T, F, F, T];
const SEG_A_SEX = [T, T, T, T, T, F, F];

const entrada = (semana: string, semanas: Record<string, Linhas>, primeiraPublicada?: string | null, pessoas: Record<string, Colaborador> = { ana }) =>
  paraEntrada({ loja, config, colaboradores: pessoas, pacotes: [PACOTE_FASE1], ...(primeiraPublicada !== undefined ? { primeiraPublicada } : {}) },
    'l1', semana, S1, new Map(Object.entries(semanas)), {});
const regras = (semana: string, semanas: Record<string, Linhas>, primeira?: string | null) =>
  validarSemana(entrada(semana, semanas, primeira)).problemas.map(p => p.chave).sort();

describe('a contagem começa na primeira semana publicada', () => {
  const duas = { [S1]: { ana: QUA_A_DOM }, [S2]: { ana: SEG_E_DOM } };

  it('sem nenhuma publicada, o rascunho ao lado não conta: nem domingo, nem dias seguidos, nem descanso', () => {
    expect(regras(S1, duas, null)).toEqual([]);
    expect(regras(S2, duas, null)).toEqual([]);
  });

  it('publicada a primeira, a semana seguinte passa a seguir os domingos e os dias dela', () => {
    const chaves = regras(S2, duas, S1);
    expect(chaves).toContain('sunday');
    // Igual ao motor sem o campo, que conta tudo o que foi lido.
    expect(chaves).toEqual(regras(S2, duas));
    expect(chaves.length).toBeGreaterThan(1);
  });

  it('rascunho mais velho que a primeira publicada fica de fora; o que vem depois dela conta', () => {
    const tres = { [S1]: { ana: QUA_A_DOM }, [S2]: { ana: SEG_E_DOM }, [S3]: { ana: [F, F, T, T, T, T, T] } };
    expect(regras(S2, { [S1]: { ana: QUA_A_DOM }, [S2]: { ana: SEG_E_DOM } }, S2)).toEqual([]);
    expect(regras(S3, tres, S2)).toContain('sunday');
    // Entre a primeira publicada e a da tela, o rascunho também conta (como antes).
    expect(regras(S3, tres, S1)).toContain('sunday');
  });

  it('semana mais velha que a primeira publicada: a publicada, que vem depois, continua valendo para ela', () => {
    const e = paraEntrada({ loja, config, colaboradores: { ana }, pacotes: [PACOTE_FASE1], primeiraPublicada: S2 }, 'l1', S1, S1,
      new Map(Object.entries(duas)), {}, new Map([[S2, retratoDaConfig(config, S2, duas[S2])]]));
    expect(validarSemana(e).problemas.map(p => p.chave)).toContain('sunday');
  });

  it('a entrada traz a semana da tela inteira e as vizinhas que não contam vazias', () => {
    const e = entrada(S2, { ...duas, [S3]: { ana: SEG_A_SEX } }, null);
    expect(e.semana).toEqual({ ana: SEG_E_DOM });
    expect([e.semanaAnterior, e.semanaSeguinte, ...e.maisSemanasAnteriores ?? [], ...e.maisSemanasSeguintes ?? []].every(l => !Object.keys(l).length)).toBe(true);
  });

  it('a correção não mexe na semana seguinte que não conta', () => {
    const e = entrada(S1, { [S1]: { ana: [T, T, T, T, T, T, T] }, [S2]: { ana: SEG_E_DOM } }, null);
    const r = sugerirCorrecao(e, 'ana');
    expect(r.corrigiu).toBe(true);
    expect(r).not.toHaveProperty('semanaSeguinte');
  });

  it('montar: sem publicada, a pessoa pode ficar com o domingo; publicada a anterior, ela folga', () => {
    const semanas = { [S1]: { ana: QUA_A_DOM }, [S2]: {} };
    const domingo = (primeira: string | null) => montarSemana(entrada(S2, semanas, primeira)).ana?.[6]?.tipo;
    expect(domingo(null)).toBe('TURNO');
    expect(domingo(S1)).toBe('FOLGA');
  });

  it('domingos informados à mão no cadastro continuam valendo na primeira semana', () => {
    const e = entrada(S1, { [S1]: { ana: QUA_A_DOM } }, null, { ana: { ...ana, domingosSeguidosAntes: 1, semanaDoHistorico: S1 } });
    expect(validarSemana(e).problemas.map(p => p.chave)).toContain('sunday');
  });

  it('semana publicada não ganha problema por causa do rascunho seguinte; a seguinte publicada conta', () => {
    const linhas = new Map<string, Linhas>(Object.entries(duas));
    const ler = (semana: string, ...publicadas: string[]) => validarSemana(paraEntrada(
      { loja, config, colaboradores: { ana }, pacotes: [PACOTE_FASE1], primeiraPublicada: S1 }, 'l1', semana, S1, linhas, {},
      new Map(publicadas.map(s => [s, retratoDaConfig(config, s, linhas.get(s) ?? {})])),
    )).problemas.map(p => p.chave);
    expect(ler(S1, S1)).toEqual([]);
    expect(ler(S2, S1)).toContain('sunday');
    expect(ler(S1, S1, S2)).toContain('sunday');
  });

  it('contaParaAsVizinhas: sem saber, conta tudo', () => {
    expect([undefined, null, S1, S2, S3].map(p => contaParaAsVizinhas(S2, p))).toEqual([true, false, true, true, false]);
  });
});
