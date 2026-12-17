// Semana publicada fica como foi publicada: mudar turno, horário ou feriado em Loja só vale
// para rascunhos e semanas futuras.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { diasDaSemana, faltasDaSemana, paraEntrada, retratoDaConfig, sugerirCorrecao, validarSemana, type Celula, type Linhas } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'Caruaru', cidadeId: 'caruaru', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const pessoa = (nome: string, ativo = true): Colaborador => ({ nome, funcao: '', setor: 'geral', turnoPadrao: 'm', sexo: 'M', telefone: '', consentimentoWhatsApp: false, ativo, historicoLojas: [] });
const config = (inicio: string, fim: string, outros: Partial<ConfigLoja> = {}): ConfigLoja => ({
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '23:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio, fim, pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [], ...outros,
});
const velho = (id: string) => ({ id, nome: 'Antigo', codigo: 'A', inicio: '08:00', fim: '16:20', pausaMin: 60 });
const SEMANA = '2027-01-04';
const SEGUINTE = '2027-01-11';
const antes = config('07:00', '15:20');
const depois = config('14:00', '23:00', { // turno de 8h por dia à noite, mínimo maior e feriado novo
  setores: [{ id: 'geral', nome: 'Geral', minimo: 3, modoMinimo: 'dia' }],
  feriados: [{ id: 'f', data: '2027-01-06', nome: 'Novo', abrangencia: 'MUNICIPAL', regra: 'CLOSED' }],
});
const linhas: Linhas = { ana: [T, T, T, T, T, F, F] };
const monta = (c: ConfigLoja, semana: string, semanas: Map<string, Linhas>, retratos = new Map<string, ReturnType<typeof retratoDaConfig>>(), colaboradores = { ana: pessoa('Ana') }) =>
  paraEntrada({ loja, config: c, colaboradores, pacotes: [PACOTE_FASE1] }, 'l1', semana, semana, semanas, {}, retratos);

describe('semana publicada congelada', () => {
  const semanas = new Map([[SEMANA, linhas]]);
  const retratos = new Map([[SEMANA, retratoDaConfig(antes, SEMANA, linhas)]]);
  const tudo = (e: ReturnType<typeof monta>) => ({ v: validarSemana(e), d: diasDaSemana(e), f: faltasDaSemana(e) });

  it('mudar turno, mínimo e feriado depois não muda nada na semana publicada', () => {
    expect(tudo(monta(depois, SEMANA, semanas, retratos))).toEqual(tudo(monta(antes, SEMANA, semanas)));
  });
  it('o rascunho (sem retrato) usa a configuração nova', () => {
    const e = monta(depois, SEMANA, semanas);
    expect(e.loja.turnos[0]?.inicio).toBe('14:00');
    expect(validarSemana(e).resumo.bloqueios).toBeGreaterThan(0); // escalada no feriado novo
  });
  it('reaberta: mantém os turnos guardados, mas usa a equipe e as férias de agora', () => {
    const { ferias: _ferias, ...guardado } = retratoDaConfig(antes, SEMANA, linhas);
    const reaberta = new Map([[SEMANA, guardado]]);
    expect(tudo(monta(depois, SEMANA, semanas, reaberta))).toEqual(tudo(monta(antes, SEMANA, semanas)));
    expect(monta(depois, SEMANA, semanas, reaberta, { ana: pessoa('Ana', false) }).colaboradores).toEqual([]);
    const e = paraEntrada({ loja, config: depois, colaboradores: { ana: pessoa('Ana') }, pacotes: [PACOTE_FASE1], ferias: [{ colaboradorId: 'ana', inicio: SEMANA, fim: SEMANA }] }, 'l1', SEMANA, SEMANA, semanas, {}, reaberta);
    expect(e.semana.ana?.[0]).toMatchObject({ tipo: 'AUSENCIA', ferias: true });
  });
  it('turno tirado da loja continua com nome e horário na semana publicada', () => {
    const semTurno = config('14:00', '22:00', { turnos: [{ id: 'n', nome: 'Noite', codigo: 'N', inicio: '14:00', fim: '22:00', pausaMin: 60 }] });
    expect(validarSemana(monta(semTurno, SEMANA, semanas, retratos)).resumo.porColaborador.ana?.minutosTrabalhados).toBe(5 * 440);
  });
  it('turno arquivado que a semana usa entra no retrato; os outros não', () => {
    const c = config('07:00', '15:20', { turnosArquivados: [velho('velho'), velho('x')] });
    const r = retratoDaConfig(c, SEMANA, { ana: [{ tipo: 'TURNO', turnoId: 'velho' }, T, T, T, T, F, F] });
    expect(r.turnosArquivados.map(t => t.id)).toEqual(['velho']);
  });
  it('quem foi desligado depois continua na semana publicada, e sai das outras', () => {
    const equipe = { ana: pessoa('Ana', false) };
    expect(monta(antes, SEMANA, semanas, retratos, equipe).colaboradores.map(c => c.id)).toEqual(['ana']);
    expect(monta(antes, SEMANA, semanas, undefined, equipe).colaboradores).toEqual([]);
  });

  it('o descanso na virada usa o horário que valia na semana publicada', () => {
    // Domingo até 23h na semana publicada; depois o turno passou para a manhã.
    const noite = config('14:40', '23:00', { dias: depois.dias.map(d => ({ ...d, aberto: true })) });
    const manha = { ...config('07:00', '15:20'), dias: noite.dias };
    const passada: Linhas = { ana: [F, F, T, T, T, T, T] };
    const ws = new Map([[SEMANA, passada], [SEGUINTE, { ana: [T, T, T, T, T, F, F] }]]);
    const regras = (r?: Map<string, ReturnType<typeof retratoDaConfig>>) => validarSemana(monta(manha, SEGUINTE, ws, r)).problemas.map(p => p.mensagem);
    expect(regras(new Map([[SEMANA, retratoDaConfig(noite, SEMANA, passada)]]))).toContain('Só 8h de descanso entre Dom e Seg. O mínimo é 11h.');
    expect(regras()).not.toContain('Só 8h de descanso entre Dom e Seg. O mínimo é 11h.');
  });
  it('a correção nunca mexe na semana seguinte se ela está publicada', () => {
    const cheia: Linhas = { ana: [T, T, T, T, T, T, F] };
    const ws = new Map([[SEMANA, { ana: [F, F, T, T, T, T, F] }], [SEGUINTE, cheia]]);
    const r = sugerirCorrecao(monta(antes, SEMANA, ws, new Map([[SEGUINTE, retratoDaConfig(antes, SEGUINTE, cheia)]])), 'ana');
    expect(r.semanaSeguinte).toBeUndefined();
  });
});
