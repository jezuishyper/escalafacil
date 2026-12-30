// Escala por turno: quem aparece, quais faltas, e a prova de que montar ou refazer um turno não mexe nos
// outros nem estraga o rodízio dos domingos. O motor é o de sempre: aqui se testa o recorte da tela.
import { describe, expect, it } from 'vitest';
import { faltasDaSemana, montarSemana, somarDias, validarSemana, type Celula, type EntradaMotor, type Linhas, type PacoteRegras } from '@escalafacil/motor';
import { faltasNoTurno, pedidoDoTurno, pessoasNoTurno, quemVemNoTurno, soAsLinhas, turnosSemEscala } from './por-turno.js';

const SEG = '2027-01-11';
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const TURNOS = [['t1', '06:00', '14:20'], ['t2', '09:00', '17:20'], ['t3', '13:40', '22:00']].map(([id = '', inicio = '', fim = '']) => ({ id, nome: id.toUpperCase(), codigo: id.toUpperCase(), inicio, fim, pausaMin: 60 }));
const IDS = TURNOS.map(t => t.id);
const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const linha = (turnoId: string, trocas: Record<number, Celula> = {}): Celula[] => [0, 1, 2, 3, 4, 5, 6].map(d => trocas[d] ?? (d < 5 ? T(turnoId) : F));

/** Lojas inventadas, sempre as mesmas (sorteio com semente fixa): 3 setores, 3 turnos, de 2 a 4 pessoas em cada. */
function lojas(modoMinimo: 'dia' | 'turno', quantas: number): EntradaMotor[] {
  let semente = 7;
  const sorte = (n: number) => (semente = (semente * 1103515245 + 12345) % 2147483648) % n;
  return Array.from({ length: quantas }, (_, v) => {
    const setores = ['a', 'b', 'c'].map((id, i) => ({ id, nome: id, minimo: modoMinimo === 'turno' ? 1 + (v + i) % 2 : 2 + (v + i) % 4, modoMinimo }));
    const colaboradores = setores.flatMap(s => IDS.flatMap(t => Array.from({ length: 2 + sorte(3) }, (_x, k) => (
      { id: `${s.id}${t}${k}`, nome: 'x', setorId: s.id, turnoPadraoId: t, sexo: sorte(2) ? 'F' as const : 'M' as const }))));
    return {
      segunda: SEG, hoje: '2027-01-04', pacotes: [PACOTE],
      loja: { id: 'l', cidadeId: 'c', segmento: 'comercio', modo: 'turnos', turnos: TURNOS, setores, dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '22:00' })) },
      feriados: [], colaboradores, semanaAnterior: {}, semana: {}, semanaSeguinte: {}, horasExternas: {},
    } satisfies EntradaMotor;
  });
}
/** O que a tela faz ao tocar em "Montar este turno": pede ao motor e grava só as linhas do turno. */
function montarTurno(e: EntradaMotor, turnoId: string): Linhas {
  const { opcoes, gravar } = pedidoDoTurno(e, turnoId);
  return { ...e.semana, ...soAsLinhas(montarSemana(e, opcoes), gravar) };
}
/** O que tem de existir no cenário; sem ele, o teste está errado. */
function tem<X>(x: X | undefined): X { if (x === undefined) throw new Error('cenário incompleto'); return x; }
const inteira = (e: EntradaMotor) => montarSemana(e, { manterManual: true });
const turnoATurno = (ordem: string[]) => (e: EntradaMotor) => ordem.reduce<Linhas>((semana, t) => montarTurno({ ...e, semana }, t), {});
/** O jeito que não serve: cada turno calculado sem contar com quem ainda vai ser montado. */
const cadaUmPorSi = (e: EntradaMotor) => IDS.reduce<Linhas>((semana, t) => {
  const ids = e.colaboradores.filter(c => c.turnoPadraoId === t).map(c => c.id);
  return montarSemana({ ...e, semana }, { manterManual: true, colaboradores: ids });
}, {});

describe('quem aparece no turno', () => {
  const pessoas = [
    { id: 'ana', turnoPadrao: 't1' }, { id: 'bia', turnoPadrao: 't2' }, { id: 'caio', turnoPadrao: 't2' }, { id: 'duda', turnoPadrao: 'velho' }, { id: 'eva', turnoPadrao: 'velho' },
    { id: 'zeca', turnoPadrao: 't1', tipo: 'folguista' }, { id: 'rui', turnoPadrao: '', tipo: 'folguista' }, { id: 'lia', turnoPadrao: '', tipo: 'folguista' },
  ];
  const semana: Linhas = {
    ana: linha('t1', { 2: T('t2') }), bia: linha('t2', { 3: T('t1') }), caio: linha('t2'), duda: linha('velho'), eva: linha('velho', { 0: T('t1') }), rui: [F, F, T('t1'), F, F, F, F],
  };
  const ver = (t: string) => { const r = pessoasNoTurno(pessoas, t, id => semana[id] ?? []); return { quem: r.pessoas.map(p => p.id), deOutro: [...r.deOutro] }; };
  it('as pessoas do turno e, com a marca, quem é de outro turno mas trabalha nele um dia', () => {
    expect(ver('t2')).toEqual({ quem: ['ana', 'bia', 'caio'], deOutro: ['ana'] });
    expect(ver('t1').quem).toContain('bia');
    expect(ver('t1').deOutro).toContain('bia');
  });
  it('folguista: no turno em que foi escalado e no preferido, sem a marca; sem nenhum dos dois, só em "Todos"', () => {
    expect(ver('t1').quem).toEqual(expect.arrayContaining(['zeca', 'rui']));
    expect(ver('t1').deOutro).not.toContain('rui');
    expect(IDS.flatMap(t => ver(t).quem)).not.toContain('lia');
  });
  it('turno que a loja não tem: só em "Todos"; se trabalha um dia num turno da loja, aparece nesse dia com a marca', () => {
    expect(IDS.flatMap(t => ver(t).quem)).not.toContain('duda');
    expect(ver('t1')).toEqual({ quem: ['ana', 'bia', 'eva', 'zeca', 'rui'], deOutro: ['bia', 'eva'] });
  });
});

describe('quem vem de outra loja', () => {
  const dia = (turnoId: string) => ({ turnoId });
  const nina = { nome: 'Nina', dias: [null, null, null, dia('t1'), dia('t3'), null, null] };
  const otto = { nome: 'Otto', dias: [null, null, null, null, null, dia('t2'), null] };
  it('só quem vem no turno, com os dias dos outros turnos à mostra (a soma das horas é da semana)', () => {
    expect(quemVemNoTurno([nina, otto], 't1')).toEqual([nina]);
    expect(quemVemNoTurno([nina, otto], 't3')).toEqual([nina]);
    expect(quemVemNoTurno([nina, otto], 't2')).toEqual([otto]);
  });
});

describe('faltas no turno', () => {
  const falta = (setorId: string, turnoId: string) => ({ setorId, dia: 0, falta: 1, turnoId });
  const [t1, t2] = [{ ...tem(TURNOS[0]), setores: ['a'] }, tem(TURNOS[1])];
  const faltas = [falta('a', 't1'), falta('a', 't2'), falta('b', ''), falta('a', '')];
  it('as do turno e as do mínimo por dia, que somam todos os turnos', () => {
    expect(faltasNoTurno(faltas, t2, new Set())).toEqual([falta('a', 't2'), falta('b', ''), falta('a', '')]);
  });
  it('mínimo por dia de setor que não trabalha no turno fica de fora, a não ser que tenha gente dele ali', () => {
    expect(faltasNoTurno(faltas, t1, new Set(['a']))).toEqual([falta('a', 't1'), falta('a', '')]);
    expect(faltasNoTurno(faltas, t1, new Set(['b']))).toContainEqual(falta('b', ''));
  });
});

it('turno sem escala: só quando ninguém da equipe fixa dele tem linha', () => {
  const pessoas = [{ id: 'a', turnoPadrao: 't1' }, { id: 'b', turnoPadrao: 't1' }, { id: 'c', turnoPadrao: 't2' }, { id: 'z', turnoPadrao: 't3', tipo: 'folguista' }];
  expect(turnosSemEscala(pessoas, TURNOS, id => id === 'a').map(x => [x.turno.id, x.pessoas])).toEqual([['t2', 1]]);
});

describe('montar e refazer um turno', () => {
  it('refazer o T1 muda 0 células das pessoas dos outros turnos (24 lojas, com dias à mão, ausências, folguista e gente de outro turno)', () => {
    let conferidas = 0;
    let mudouNoT1 = 0;
    for (const e of [...lojas('dia', 12), ...lojas('turno', 12)]) {
      const semana = inteira(e);
      const fixas = e.colaboradores.map(c => c.id);
      fixas.forEach((id, i) => {
        const l = tem(semana[id]);
        if (i % 5 === 0) l[1] = { ...F, manual: true };
        if (i % 7 === 0) l[3] = { tipo: 'AUSENCIA', turnoId: '' };
        // Gente do T2 e do T3 trabalhando um dia no T1.
        if (i % 6 === 4 && !id.includes('t1')) l[2] = { ...T('t1'), manual: true };
        // O T1 desarrumado: refazer tem o que mudar.
        if (id.includes('t1')) l.reverse();
      });
      semana.zeca = [F, F, { ...T('t1'), setorId: 'a' }, F, F, F, F];
      const comFolguista: EntradaMotor = { ...e, semana, colaboradores: [...e.colaboradores, { id: 'zeca', nome: 'x', setorId: '', turnoPadraoId: 't1', sexo: 'M', folguista: true }] };
      const antes = structuredClone(semana);
      const depois = montarTurno(comFolguista, 't1');
      expect(pedidoDoTurno(comFolguista, 't1').gravar.every(id => id.includes('t1'))).toBe(true);
      for (const id of Object.keys(antes)) {
        if (id.includes('t1')) { mudouNoT1 += tem(depois[id]).filter((x, d) => JSON.stringify(x) !== JSON.stringify(antes[id]?.[d])).length; continue; }
        tem(depois[id]).forEach((x, d) => { conferidas++; expect(x, `${id} dia ${d}`).toEqual(antes[id]?.[d]); });
      }
    }
    expect(conferidas).toBeGreaterThan(2000);
    expect(mudouNoT1).toBeGreaterThan(50);
  }, 20_000); // 24 lojas: uns 3 s sozinho, mais com a bateria inteira rodando

  it('montar o turno nunca deixa ninguém com 7 folgas, e refazer arruma quem estava assim', () => {
    for (const e of [...lojas('dia', 6), ...lojas('turno', 6)]) {
      const semana = montarTurno(e, 't1');
      const doT1 = Object.keys(semana);
      const trabalhados = (s: Linhas) => doT1.map(id => tem(s[id]).filter(x => x.tipo === 'TURNO').length);
      expect(new Set(trabalhados(semana))).toEqual(new Set([5]));
      const parada = tem(doT1[0]);
      const refeita = montarTurno({ ...e, semana: { ...semana, [parada]: Array.from({ length: 7 }, () => ({ ...F })) } }, 't1');
      expect(new Set(trabalhados(refeita))).toEqual(new Set([5]));
    }
  });

  it('semana vazia: montar o T1 grava só o T1, e quem ainda não tem escala entra na conta do motor', () => {
    const e = tem(lojas('dia', 1)[0]);
    const { opcoes, gravar } = pedidoDoTurno(e, 't1');
    expect(opcoes.colaboradores).toEqual(e.colaboradores.map(c => c.id));
    const semana = montarTurno(e, 't1');
    expect(Object.keys(semana).sort()).toEqual([...gravar].sort());
    // As linhas do T1 são as mesmas de montar a loja inteira.
    expect(semana).toEqual(soAsLinhas(inteira(e), gravar));
    // Com o T1 gravado, o T2 é calculado com quem falta (T3), sem as pessoas do T1.
    expect(pedidoDoTurno({ ...e, semana }, 't2').opcoes.colaboradores.some(id => id.includes('t1'))).toBe(false);
  });

  /** 8 semanas seguidas em 4 lojas: domingos trabalhados por pessoa em cada turno, e as faltas somadas. */
  function oitoSemanas(modo: 'dia' | 'turno', jeito: (e: EntradaMotor) => Linhas) {
    const domingos: Record<string, number> = {};
    const gente: Record<string, number> = {};
    let faltas = 0;
    let bloqueios = 0;
    for (const e of lojas(modo, 4)) {
      let antes: Linhas[] = [];
      e.colaboradores.forEach(c => { gente[c.turnoPadraoId] = (gente[c.turnoPadraoId] ?? 0) + 1; });
      for (let k = 0; k < 8; k++) {
        const x: EntradaMotor = { ...e, segunda: somarDias(SEG, 7 * k), semanaAnterior: antes[0] ?? {}, maisSemanasAnteriores: antes.slice(1) };
        const semana = jeito(x);
        faltas += faltasDaSemana({ ...x, semana }).reduce((n, f) => n + f.falta, 0);
        bloqueios += validarSemana({ ...x, semana }).resumo.bloqueios;
        e.colaboradores.forEach(c => { if (semana[c.id]?.[6]?.tipo === 'TURNO') domingos[c.turnoPadraoId] = (domingos[c.turnoPadraoId] ?? 0) + 1; });
        antes = [semana, ...antes];
      }
    }
    return { media: IDS.map(t => Number(((domingos[t] ?? 0) / (gente[t] ?? 1)).toFixed(1))), faltas, bloqueios };
  }
  const daLojaInteira = new Map<string, ReturnType<typeof oitoSemanas>>();
  for (const [modo, ordem] of [['dia', ['t1', 't2', 't3']], ['dia', ['t3', 't1', 't2']], ['turno', ['t1', 't2', 't3']]] as const) {
    it(`mínimo por ${modo}, montando ${ordem.join(', ')}: a média de domingos de cada turno é a mesma de montar a loja inteira`, () => {
      const daLoja = daLojaInteira.get(modo) ?? oitoSemanas(modo, inteira);
      daLojaInteira.set(modo, daLoja);
      const porTurno = oitoSemanas(modo, turnoATurno([...ordem]));
      expect(porTurno.media).toEqual(daLoja.media);
      expect(porTurno.faltas).toBeLessThanOrEqual(daLoja.faltas);
      expect([porTurno.bloqueios, daLoja.bloqueios]).toEqual([0, 0]);
    }, 60_000);
  }
  it('por que não calcular cada turno sozinho: quem é montado primeiro fica com os domingos', () => {
    const [t1 = 0, , t3 = 0] = oitoSemanas('dia', cadaUmPorSi).media;
    expect(t1 - t3).toBeGreaterThan(3);
  }, 60_000);
});
