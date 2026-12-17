// Acima do limite semanal ou diário a semana não pode ser publicada, mesmo quando o excesso vem
// do horário cadastrado no turno (antes virava só alerta, e o servidor publicava 44h).
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { paraEntrada, simular, validarSemana, type Celula, type HorasExternas } from '../src/index.js';
import { PACOTE_FASE1, PACOTE_FASE2 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'Gravatá', cidadeId: 'gravata', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const ana: Colaborador = { nome: 'Ana', funcao: '', setor: 'geral', turnoPadrao: 'm', sexo: 'F', telefone: '', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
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
