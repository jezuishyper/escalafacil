import { montarSemana, validarSemana, type Celula, type EntradaMotor, type Linhas } from '@escalafacil/motor';
import type { Colaborador } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
// Os pacotes de verdade (os mesmos que vão para o banco).
import { REGRAS } from '../../../../scripts/sementes/regras.js';
import { paraPacote } from '@escalafacil/motor';
import { cadastroParaGravar } from './cadastro.js';
import { domingosDoCadastro, opcoesDeDomingo, opcoesDeQuantos } from './domingos-antes.js';

const HOJE = '2026-12-30'; // quarta
const SEG = '2026-12-28';
const [ESTA, PROX, DEPOIS] = ['2026-12-27', '2027-01-03', '2027-01-10'] as const; // as semanas, de domingo a sábado
const ana: Colaborador = { nome: 'Ana', funcao: 'Caixa', setor: 'cx', turnoPadrao: 't1', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: 'fixa' };
const form = (c: Colaborador, o: Partial<{ domingosSeguidosAntes: number; semanaDoHistorico: string; tipo: 'fixa' | 'folguista'; funcao: string }> = {}) => ({
  nome: c.nome, funcao: c.funcao, setor: c.setor, turnoPadrao: c.turnoPadrao, sexo: c.sexo, consentimentoWhatsApp: false, tipo: c.tipo ?? 'fixa' as const, ...domingosDoCadastro(c, HOJE), ...o,
});
const gravar = (c: Colaborador, o: Parameters<typeof form>[1] = {}) => cadastroParaGravar(c, form(c, o), { temTelefone: false });

describe('Domingos trabalhados antes do sistema: o que a tela mostra', () => {
  it('sem o dado (ou fora do formato no banco): nenhum, contando até o último domingo que passou', () => {
    expect(domingosDoCadastro(undefined, HOJE)).toEqual({ domingosSeguidosAntes: 0, semanaDoHistorico: SEG });
    expect(domingosDoCadastro({ ...ana, domingosSeguidosAntes: -5 }, HOJE).domingosSeguidosAntes).toBe(0);
    expect(domingosDoCadastro({ ...ana, domingosSeguidosAntes: 'muitos' as unknown as number }, HOJE).domingosSeguidosAntes).toBe(0);
  });
  it('oferece o domingo da semana passada e o desta; o gravado antes continua na lista', () => {
    expect(opcoesDeDomingo(HOJE, undefined, SEG)).toEqual([
      { valor: '2026-12-21', rotulo: '20/12 (semana passada)' }, { valor: SEG, rotulo: '27/12 (esta semana)' }]);
    expect(opcoesDeDomingo(HOJE, '2026-12-14', SEG).at(-1)).toEqual({ valor: '2026-12-14', rotulo: '13/12' });
    expect(opcoesDeDomingo(HOJE, '', '').at(-1)).toEqual({ valor: '', rotulo: 'O último antes da primeira escala' });
  });
  it('num domingo, "esta semana" é hoje', () => {
    expect(opcoesDeDomingo('2027-01-03', undefined, SEG).map(o => o.rotulo)).toEqual(['27/12 (semana passada)', '03/01 (esta semana)']);
    expect(domingosDoCadastro(undefined, '2027-01-03').semanaDoHistorico).toBe(SEG); // o de hoje só entra se a pessoa escolher
  });
  it('de nenhum a 4; um valor maior já gravado aparece', () => {
    expect(opcoesDeQuantos(0).map(x => x.valor)).toEqual([0, 1, 2, 3, 4]);
    expect(opcoesDeQuantos(6).at(-1)?.valor).toBe(6);
  });
});

describe('Domingos trabalhados antes do sistema: o que grava', () => {
  it('sem preencher, o cadastro sai sem os campos', () => {
    expect(gravar(ana)).toEqual(ana);
  });
  it('preenchido: a quantidade e a semana em que o sistema passa a contar', () => {
    expect(gravar(ana, { domingosSeguidosAntes: 1 })).toEqual({ ...ana, domingosSeguidosAntes: 1, semanaDoHistorico: SEG });
  });
  it('editar outro campo não mexe no que estava gravado', () => {
    const antes: Colaborador = { ...ana, diasSeguidosAntes: 2, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-14' };
    expect(gravar(antes, { funcao: 'Fiscal' })).toEqual({ ...antes, funcao: 'Fiscal' });
  });
  it('voltar para nenhum tira os campos', () => {
    expect(gravar({ ...ana, domingosSeguidosAntes: 2, semanaDoHistorico: SEG }, { domingosSeguidosAntes: 0 })).toEqual(ana);
  });
  it('os dias seguidos valem até a mesma data: mudou a data, saem; mudou só a quantidade, ficam', () => {
    const antes: Colaborador = { ...ana, diasSeguidosAntes: 3, domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-14' };
    expect(gravar(antes, { semanaDoHistorico: SEG })).toEqual({ ...ana, domingosSeguidosAntes: 1, semanaDoHistorico: SEG });
    expect(gravar(antes, { domingosSeguidosAntes: 2 })).toEqual({ ...antes, domingosSeguidosAntes: 2 });
    expect(gravar(antes, { domingosSeguidosAntes: 0 })).toEqual({ ...ana, diasSeguidosAntes: 3, semanaDoHistorico: '2026-12-14' });
  });
  it('folguista: o rodízio não vale para ele, fica como estava', () => {
    const antes: Colaborador = { ...ana, domingosSeguidosAntes: 1, semanaDoHistorico: SEG };
    expect(gravar(antes, { tipo: 'folguista', domingosSeguidosAntes: 3 })).toEqual({ ...antes, tipo: 'folguista' });
  });
});

describe('Domingos trabalhados antes do sistema: o efeito na escala', () => {
  const entrada = (segunda: string, pessoas: Record<string, Colaborador>, o: Partial<EntradaMotor> = {}): EntradaMotor => ({
    segunda, hoje: segunda, pacotes: REGRAS.map(paraPacote),
    loja: {
      id: 'l', cidadeId: 'gravatá', segmento: 'comercio', modo: 'unico',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '23:00' })),
      turnos: [{ id: 't1', nome: 'T1', codigo: 'T1', inicio: '07:00', fim: '17:24', pausaMin: 120 }],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }],
    },
    feriados: [], semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {}, semana: {},
    colaboradores: Object.entries(pessoas).map(([id, c]) => ({
      id, nome: c.nome, setorId: c.setor, turnoPadraoId: c.turnoPadrao, sexo: c.sexo,
      ...(c.domingosSeguidosAntes !== undefined ? { domingosSeguidosAntes: c.domingosSeguidosAntes } : {}),
      ...(c.semanaDoHistorico ? { semanaDoHistorico: c.semanaDoHistorico } : {}),
    })),
    ...o,
  });
  const noDomingo = (l: Linhas) => Object.keys(l).filter(id => l[id]?.[0]?.tipo === 'TURNO');
  const T: Celula = { tipo: 'TURNO', turnoId: 't1' }, F: Celula = { tipo: 'FOLGA', turnoId: '' };

  it('mulher que trabalhou o domingo passado folga neste, e quem folgou trabalha (nas duas ordens)', () => {
    const trabalhou = gravar(ana, { domingosSeguidosAntes: 1 });
    expect(noDomingo(montarSemana(entrada(PROX, { a: trabalhou, b: ana })))).toEqual(['b']);
    expect(noDomingo(montarSemana(entrada(PROX, { a: ana, b: trabalhou })))).toEqual(['a']);
  });
  it('escalada mesmo assim, a semana fica fora da regra; sem o campo, o sistema não teria como saber', () => {
    const semana = { a: [T, F, F, T, T, T, T] };
    const domingo = (c: Colaborador) => validarSemana(entrada(PROX, { a: c }, { semana })).problemas.filter(x => x.mensagem.includes('domingos seguidos')).length;
    expect(domingo(gravar(ana, { domingosSeguidosAntes: 1 }))).toBe(1);
    expect(domingo(ana)).toBe(0);
  });
  it('na semana seguinte, depois da folga no domingo, ela volta a poder trabalhar', () => {
    const c = gravar(ana, { domingosSeguidosAntes: 1 });
    expect(noDomingo(montarSemana(entrada(DEPOIS, { a: c }, { semanaAnterior: { a: [F, T, T, T, T, T, F] } })))).toEqual(['a']);
  });
  it('primeira escala já nesta semana: contando até o domingo da semana passada, a folga sai certa', () => {
    const c = gravar(ana, { domingosSeguidosAntes: 1, semanaDoHistorico: '2026-12-21' });
    expect(noDomingo(montarSemana(entrada(ESTA, { a: c, b: ana })))).toEqual(['b']);
  });
});
