// Férias por período: entram em todas as semanas que tocam, sem apagar o que estava escalado.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import {
  diasDeFerias, faltasDaSemana, montarSemana, paraEntrada, retratoDaConfig, sugerirCorrecao, validarSemana, type Celula, type Linhas,
} from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const X: Celula = { tipo: 'AUSENCIA', turnoId: '', ferias: true };
const loja: Loja = { nome: 'Centro', cidade: 'Caruaru', cidadeId: 'caruaru', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const pessoa = (nome: string): Colaborador => ({ nome, funcao: '', setor: 'geral', turnoPadrao: 'm', sexo: 'M', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const S1 = '2027-01-04';
const S2 = '2027-01-11';
const cheia: Linhas = { ana: [T, T, T, T, T, F, F], bia: [T, T, T, T, T, F, F] };
const entrada = (semana: string, inicio: string, fim: string, semanas = new Map([[S1, cheia], [S2, cheia]]), retratos = new Map<string, ReturnType<typeof retratoDaConfig>>()) =>
  paraEntrada({ loja, config, colaboradores: { ana: pessoa('Ana'), bia: pessoa('Bia') }, pacotes: [PACOTE_FASE1], ferias: [{ colaboradorId: 'ana', inicio, fim }] }, 'l1', semana, semana, semanas, {}, retratos);
const daAna = (e: ReturnType<typeof entrada>) => validarSemana(e).problemas.filter(p => p.colaboradorId === 'ana');

describe('férias por período', () => {
  it('dias da semana dentro do período, com o primeiro e o último dia', () => {
    const p = [{ inicio: '2027-01-07', fim: '2027-01-12' }];
    expect(diasDeFerias(p, S1)).toEqual([3, 4, 5, 6]);
    expect(diasDeFerias(p, S2)).toEqual([0, 1]);
    expect(diasDeFerias(p, '2027-01-18')).toEqual([]);
  });
  it('aparece em todas as semanas que o período toca, só para a pessoa, sem mexer na linha gravada', () => {
    const copia = structuredClone(cheia);
    const e = entrada(S1, '2027-01-07', '2027-01-12');
    expect(e.semana.ana).toEqual([T, T, T, X, X, X, X]);
    expect(entrada(S2, '2027-01-07', '2027-01-12').semana.ana).toEqual([X, X, T, T, T, F, F]);
    expect(e.semana.bia).toEqual(cheia.bia);
    expect(cheia).toEqual(copia);
  });
  it('semana inteira de férias: nenhuma hora e nenhum problema', () => {
    const e = entrada(S1, '2026-12-28', '2027-01-20');
    expect(daAna(e)).toEqual([]);
    expect(validarSemana(e).resumo.porColaborador.ana?.minutosTrabalhados).toBe(0);
  });
  it('trabalhar um dia e sair de férias no seguinte não é "sem folga"', () => {
    expect(daAna(entrada(S1, '2027-01-05', '2027-01-20'))).toEqual([]);
  });
  it('6 dias de trabalho na mesma semana das férias continua fora da 5x2', () => {
    const ws = new Map([[S1, { ana: [T, T, T, T, T, T, F] }]]);
    expect(daAna(entrada(S1, '2027-01-10', '2027-01-20', ws)).map(p => p.regra)).toContain('regime-5x2');
  });
  it('quem está de férias não cobre o mínimo do setor', () => {
    const ws = new Map([[S1, { ana: cheia.ana ?? [] }]]);
    expect(faltasDaSemana(entrada(S1, '2027-01-05', '2027-01-06', ws)).filter(f => f.dia < 5).map(f => f.dia)).toEqual([1, 2]);
  });
});

describe('montagem e correção respeitam as férias', () => {
  it('semana ainda não montada já nasce com as férias, e os outros dias fecham a 5x2', () => {
    const e = entrada(S1, '2027-01-04', '2027-01-06', new Map());
    const { ana } = montarSemana(e);
    expect(ana?.slice(0, 3)).toEqual([X, X, X]);
    expect(ana?.filter(c => c.tipo === 'TURNO')).toHaveLength(2);
    expect(daAna({ ...e, semana: { ana: ana ?? [] } })).toEqual([]);
  });
  it('refazer do zero, sem manter nada à mão, mantém as férias', () => {
    const { ana } = montarSemana(entrada(S1, '2027-01-07', '2027-01-12'), { manterManual: false });
    expect(ana?.slice(3)).toEqual([X, X, X, X]);
  });
  it('a correção não tira a pessoa das férias', () => {
    const ws = new Map([[S1, { ana: [T, T, T, T, T, T, T] }]]);
    const r = sugerirCorrecao(entrada(S1, '2027-01-04', '2027-01-04', ws), 'ana');
    expect(r.corrigiu).toBe(true);
    expect(r.semana[0]).toEqual(X);
  });
});

describe('semana publicada', () => {
  it('guarda as férias de quando foi publicada: marcar ou cancelar depois não muda', () => {
    const publicada = entrada(S1, '2027-01-07', '2027-01-12');
    const retrato = new Map([[S1, retratoDaConfig(config, S1, publicada.semana)]]);
    expect(retrato.get(S1)?.ferias).toEqual({ ana: [3, 4, 5, 6] });
    expect(entrada(S1, '2028-01-01', '2028-01-02', undefined, retrato).semana).toEqual(publicada.semana);
  });
});

describe('a marca de férias só vem da caixa Férias (achado 2.1 da auditoria)', () => {
  const M: Celula = { ...T, ferias: true }; // turno com a marca, gravado pelo navegador
  const comMarca = (ana: Celula[]) => new Map([[S1, { ...cheia, ana }], [S2, cheia]]);

  it('a marca que vem na linha sai: o dia volta a ser o que está escalado', () => {
    const e = entrada(S1, '2028-01-01', '2028-01-02', comMarca([T, T, T, T, T, M, F]));
    expect(e.semana.ana).toEqual([T, T, T, T, T, T, F]);
    expect(e.semana.ana?.some(c => 'ferias' in c)).toBe(false);
  });
  it('6 turnos com o sábado marcado continuam fora da 5x2', () => {
    const e = entrada(S1, '2028-01-01', '2028-01-02', comMarca([T, T, T, T, T, M, F]));
    expect(daAna(e).some(p => p.gravidade === 'bloqueia')).toBe(true);
    expect(retratoDaConfig(config, S1, e.semana).ferias).toEqual({});
  });
  it('a ausência marcada como férias sem férias na caixa vira ausência comum, e as férias de verdade continuam', () => {
    const e = entrada(S1, '2027-01-09', '2027-01-10', comMarca([X, T, T, T, T, F, F]));
    expect(e.semana.ana).toEqual([{ tipo: 'AUSENCIA', turnoId: '' }, T, T, T, T, X, X]);
  });
  it('na semana publicada valem só as férias guardadas no retrato', () => {
    const retrato = new Map([[S1, { ...retratoDaConfig(config, S1, cheia), ferias: { ana: [6] } }]]);
    const e = entrada(S1, '2028-01-01', '2028-01-02', comMarca([T, T, T, T, T, M, F]), retrato);
    expect(e.semana.ana).toEqual([T, T, T, T, T, T, X]);
  });
});
