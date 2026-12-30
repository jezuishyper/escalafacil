// Acima do limite semanal ou diário, com intervalo curto ou sem as 11h, a semana não pode ser publicada, mesmo quando o excesso vem
// do horário cadastrado no turno (antes virava só alerta, e o servidor publicava 44h).
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { paraEntrada, retratoDaConfig, simular, validarSemana, type Celula, type HorasExternas } from '../src/index.js';
import { PACOTE_FASE1, PACOTE_FASE2 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'Gravatá', cidadeId: 'gravata', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const ana: Colaborador = { nome: 'Ana', funcao: '', setor: 'geral', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
const pacotes = [{ ...PACOTE_FASE1, inicio: '2026-12-16' }, PACOTE_FASE2];

function entrada(semana: string, fim: string, dias: Celula[], externas: HorasExternas = {}) {
  const config: ConfigLoja = {
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '21:00' })),
    turnos: [{ id: 'm', nome: 'Abertura', codigo: 'A', inicio: '07:00', fim, pausaMin: 60 }],
    modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
    feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
  };
  return paraEntrada({ loja, config, colaboradores: { ana }, pacotes }, 'l1', semana, semana, new Map([[semana, { ana: dias }]]), externas);
}
const cinco = [T, T, T, T, T, F, F];
const bloqueios = (e: ReturnType<typeof entrada>) => validarSemana(e).problemas.filter(p => p.gravidade === 'bloqueia').map(p => p.regra);

describe('limites da lei bloqueiam, venha o excesso de onde vier', () => {
  it('turno de 8h48 em 5 dias (44h): bloqueia o dia e a semana', () => {
    const e = entrada('2027-01-04', '16:48', cinco);
    expect(bloqueios(e)).toEqual(['turno-limite-diario', 'limite-semanal']);
    expect(validarSemana(e).resumo).toMatchObject({ bloqueios: 2, alertas: 0 });
    expect(validarSemana(e).problemas.every(p => p.doTurno)).toBe(true); // o conserto é no turno, não na pessoa
  });
  it('turno de 8h48 em 4 dias (35h12, dentro da semana): bloqueia pelo limite diário', () => {
    expect(bloqueios(entrada('2027-01-04', '16:48', [T, T, T, T, F, F, F]))).toContain('turno-limite-diario');
  });
  it('turno de 8h24 em 5 dias (42h) passa até a semana de 06/12/2027', () => {
    expect(validarSemana(entrada('2027-01-04', '16:24', cinco)).problemas).toEqual([]);
    expect(validarSemana(entrada('2027-12-06', '16:24', cinco)).problemas).toEqual([]);
  });
  it('a partir da semana de 16/12/2027 valem 40h e 8h: o mesmo turno de 8h24 bloqueia, e o de 8h passa', () => {
    for (const semana of ['2027-12-13', '2027-12-20', '2028-01-03']) {
      expect(bloqueios(entrada(semana, '16:24', cinco))).toEqual(['turno-limite-diario', 'limite-semanal']);
      expect(validarSemana(entrada(semana, '16:00', cinco)).problemas).toEqual([]);
    }
  });
  it('duas lojas no mesmo dia: a soma das horas respeita o limite diário', () => {
    const fora = { ana: [{ data: '2027-01-04', lojaId: 'l2', inicio: '18:00', fim: '20:00', pausaMin: 0 }] };
    const e = entrada('2027-01-04', '15:00', [T, T, T, T, T, F, F], fora); // 7h aqui + 2h na outra = 9h
    const p = validarSemana(e).problemas.find(x => x.regra === 'limite-diario');
    expect(p).toMatchObject({ gravidade: 'bloqueia', dia: 0, mensagem: 'Seriam 9h na segunda, somando as lojas. O limite é 8h24 por dia.' });
  });
  it('mudar um dia na tela continua possível com turno acima do limite (o conserto é no turno)', () => {
    const e = entrada('2027-01-04', '16:48', cinco);
    expect(simular(e, 'ana', [F, T, T, T, T, T, F]).problemasNovos).toEqual([]);
  });
});

describe('intervalo abaixo do mínimo do art. 71 bloqueia', () => {
  const comPausa = (fim: string, pausaMin: number) => {
    const e = entrada('2027-01-04', fim, cinco);
    e.loja.turnos = e.loja.turnos.map(t => ({ ...t, pausaMin }));
    return e;
  };
  it('mais de 6h de trabalho: 59 min bloqueia, 1h passa', () => {
    expect(bloqueios(comPausa('14:59', 59))).toEqual(['turno-pausa-minima']);
    expect(validarSemana(comPausa('15:00', 60)).problemas).toEqual([]);
    expect(validarSemana(comPausa('14:59', 59)).problemas[0]).toMatchObject({ gravidade: 'bloqueia', doTurno: true });
  });
  it('de 4h a 6h: 14 min bloqueia, 15 min passa; 6h certas ainda pedem só 15 min', () => {
    expect(bloqueios(comPausa('12:14', 14))).toEqual(['turno-pausa-minima']);
    expect(validarSemana(comPausa('12:15', 15)).problemas).toEqual([]);
    expect(validarSemana(comPausa('13:15', 15)).problemas).toEqual([]);
    expect(bloqueios(comPausa('13:16', 15))).toEqual(['turno-pausa-minima']); // 6h01
  });
  it('até 4h de trabalho: não precisa de intervalo', () => {
    expect(validarSemana(comPausa('11:00', 0)).problemas).toEqual([]);
  });
  it('intervalo acima de 2h continua alerta: pode haver acordo coletivo', () => {
    expect(validarSemana(comPausa('17:00', 150)).problemas).toMatchObject([{ regra: 'turno-pausa-maxima', gravidade: 'alerta' }]);
  });
});

describe('11h entre uma jornada e outra bloqueiam', () => {
  const tarde: Celula = { tipo: 'TURNO', turnoId: 't' };
  /** Tarde termina às 20h; a manhã do dia seguinte começa às `cedo`. */
  const comDois = (cedo: string, dias: Celula[], outras: Record<string, Celula[]> = {}, externas: HorasExternas = {}, publicadas: string[] = []) => {
    const config: ConfigLoja = {
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '05:00', fim: '23:00' })),
      turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: cedo, fim: '14:00', pausaMin: 60 }, { id: 't', nome: 'Tarde', codigo: 'T', inicio: '13:00', fim: '20:00', pausaMin: 60 }],
      modo: 'turnos', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
      feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
    };
    const s = '2027-01-04';
    const semanas = new Map([[s, { ana: dias }], ...Object.entries(outras).map(([w, l]) => [w, { ana: l }] as const)]);
    return validarSemana(paraEntrada({ loja, config, colaboradores: { ana }, pacotes }, 'l1', s, s, semanas, externas,
      new Map(publicadas.map(w => [w, retratoDaConfig(config, w, semanas.get(w) ?? {})])))).problemas
      .filter(p => p.regra === 'descanso-entre-jornadas');
  };
  it('na mesma semana: 10h59 bloqueia, 11h passa', () => {
    expect(comDois('06:59', [tarde, T, T, T, T, F, F])).toMatchObject([{ gravidade: 'bloqueia', dia: 1, mensagem: 'Só 10h59 de descanso entre Seg e Ter. O mínimo é 11h.' }]);
    expect(comDois('07:00', [tarde, T, T, T, T, F, F])).toEqual([]);
  });
  it('do domingo da semana anterior para a segunda', () => {
    const antes = { '2026-12-28': [F, T, T, T, F, T, tarde] };
    expect(comDois('06:59', [T, T, T, T, F, F, F], antes)).toMatchObject([{ gravidade: 'bloqueia', dia: 0 }]);
    expect(comDois('07:00', [T, T, T, T, F, F, F], antes)).toEqual([]);
  });
  it('do domingo para a segunda da semana seguinte já publicada (o rascunho é conferido por ele mesmo, no teste acima)', () => {
    const depois = { '2027-01-11': [T, F, T, T, T, T, F] };
    const publicada = Object.keys(depois);
    expect(comDois('06:59', [F, F, T, T, T, T, tarde], depois, {}, publicada)).toMatchObject([{ gravidade: 'bloqueia' }]);
    expect(comDois('07:00', [F, F, T, T, T, T, tarde], depois, {}, publicada)).toEqual([]);
    expect(comDois('06:59', [F, F, T, T, T, T, tarde], depois)).toEqual([]);
  });
  it('entre duas lojas: sai às 20h de uma e entra às 6h59 na outra', () => {
    const fora = { ana: [{ data: '2027-01-04', lojaId: 'l2', inicio: '13:00', fim: '20:00', pausaMin: 60 }] };
    expect(comDois('06:59', [F, T, T, T, T, F, F], {}, fora)).toMatchObject([{ gravidade: 'bloqueia', dia: 1 }]);
    expect(comDois('07:00', [F, T, T, T, T, F, F], {}, fora)).toEqual([]);
  });
});
