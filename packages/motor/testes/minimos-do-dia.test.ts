// Mínimos de setor diferentes em dias atípicos: por dia da semana (Setor.minimoPorDia) e por data
// especial (ConfigLoja.datasEspeciais). Prioridade: data especial > dia da semana > mínimo normal.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { datasEspeciaisValidas, diasDaSemana, faltasDaSemana, minimoDoDia, montarSemana, validarSemana, type Celula, type ConfigLoja, type DataEspecial, type EntradaMotor, type Setor } from '../src/index.js';
import { CENARIOS } from './caracterizacao/cenarios.js';
import { executarNoMotor } from './caracterizacao/motor-novo.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const SEG = '2027-01-04'; // segunda; sábado = 09/01, terça = 05/01
const T = (turnoId = 'm'): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };

/** Loja de segunda a sábado (domingo fechado), um turno, só o Caixa com `n` pessoas. */
function entrada(setor: Partial<Setor> = {}, datas?: ConfigLoja['datasEspeciais'], n = 4, o: Partial<EntradaMotor> = {}): EntradaMotor {
  return {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE_FASE1],
    loja: {
      id: 'l', cidadeId: 'x', segmento: 'comercio', modo: 'unico',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '08:00', fim: '20:00' })),
      turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 }],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia', ...setor }],
      ...(datas ? { datasEspeciais: datas } : {}),
    },
    feriados: [],
    colaboradores: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nome: `P${i}`, setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' as const })),
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {}, semana: {},
    ...o,
  };
}

const montada = (e: EntradaMotor): EntradaMotor => ({ ...e, semana: montarSemana(e) });
const porDia = (e: EntradaMotor): number[] => [0, 1, 2, 3, 4, 5, 6].map(d => Object.values(e.semana).filter(l => l[d]?.tipo === 'TURNO').length);

describe('prioridade do mínimo do dia', () => {
  const setor: Setor = { id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia', minimoPorDia: { sab: 3, ter: 0 } };
  const loja = { datasEspeciais: [{ data: '2027-01-09', nome: 'Inventário', minimos: { cx: 5 } }, { data: '2027-01-07', nome: 'Outro setor', minimos: { ac: 4 } }] };

  it('data especial > dia da semana > mínimo normal', () => {
    expect(minimoDoDia(loja, setor, '2027-01-04')).toBe(2); // segunda: normal
    expect(minimoDoDia(loja, setor, '2027-01-05')).toBe(0); // terça: dia da semana (zero vale como está)
    expect(minimoDoDia(loja, setor, '2027-01-16')).toBe(3); // sábado comum: dia da semana
    expect(minimoDoDia(loja, setor, '2027-01-09')).toBe(5); // sábado com data especial: a data ganha
    expect(minimoDoDia(loja, setor, '2027-01-07')).toBe(2); // data especial sem valor para o Caixa: regra normal
  });
  it('sem nada configurado, o mínimo normal em todo dia', () => {
    const simples: Setor = { id: 'cx', nome: 'Caixa', minimo: 2, modoMinimo: 'dia' };
    expect([0, 1, 2, 3, 4, 5, 6].map(d => minimoDoDia({}, simples, `2027-01-${String(4 + d).padStart(2, '0')}`))).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(minimoDoDia({ datasEspeciais: [] }, { ...simples, minimoPorDia: {} }, '2027-01-09')).toBe(2);
  });
  it('a tela recebe o mínimo e o nome da data especial de cada dia', () => {
    const dias = diasDaSemana(entrada({ minimo: 2, minimoPorDia: { sab: 3, ter: 0 } }, [{ data: '2027-01-08', nome: 'Véspera de Natal', minimos: { cx: 4 } }]));
    expect(dias.map(d => d.minimos.cx)).toEqual([2, 0, 2, 2, 4, 3, 2]);
    expect(dias.map(d => d.dataEspecial)).toEqual(['', '', '', '', 'Véspera de Natal', '', '']);
  });
});

describe('faltas com o mínimo do dia', () => {
  // Três no Caixa de segunda a sábado; Ana folga na quinta e Bia no sábado.
  const semana = {
    p0: [T(), T(), T(), F, T(), T(), F],
    p1: [T(), T(), T(), T(), T(), F, F],
    p2: [T(), T(), T(), T(), T(), T(), F],
  };
  const com = (setor: Partial<Setor>, datas?: ConfigLoja['datasEspeciais']) => faltasDaSemana(entrada({ minimo: 2, ...setor }, datas, 3, { semana }));

  it('sábado 3: falta 1 no sábado (com o normal 2, nenhuma)', () => {
    expect(com({})).toEqual([]);
    expect(com({ minimoPorDia: { sab: 3 } })).toEqual([{ setorId: 'cx', dia: 5, falta: 1, turnoId: '' }]);
  });
  it('data especial 4 na sexta: faltam 1 na sexta; e ganha do dia da semana', () => {
    const datas = [{ data: '2027-01-08', nome: 'Véspera', minimos: { cx: 4 } }, { data: '2027-01-09', nome: 'Sábado calmo', minimos: { cx: 1 } }];
    expect(com({ minimoPorDia: { sab: 3 } }, datas)).toEqual([{ setorId: 'cx', dia: 4, falta: 1, turnoId: '' }]);
  });
  it('dia da semana com 0: nenhum mínimo no dia', () => {
    const vazio = { p0: [F, F, T(), T(), T(), T(), F], p1: [F, T(), T(), T(), T(), T(), F], p2: [F, T(), T(), T(), T(), T(), F] };
    expect(faltasDaSemana(entrada({ minimo: 2 }, undefined, 3, { semana: vazio }))).toEqual([{ setorId: 'cx', dia: 0, falta: 2, turnoId: '' }]);
    expect(faltasDaSemana(entrada({ minimo: 2, minimoPorDia: { seg: 0 } }, undefined, 3, { semana: vazio }))).toEqual([]);
  });
  it('mínimo por turno usa o valor do dia em cada turno', () => {
    const turnos = [
      { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '14:00', pausaMin: 15 },
      { id: 't', nome: 'Tarde', codigo: 'T', inicio: '14:00', fim: '20:00', pausaMin: 15 },
    ];
    const s = { p0: [T('m'), T('m'), T('m'), T('m'), T('m'), T('m'), F], p1: [T('t'), T('t'), T('t'), T('t'), T('t'), T('t'), F] };
    const base = entrada({ minimo: 1, modoMinimo: 'turno', minimoPorDia: { sab: 2 } }, undefined, 2, { semana: s });
    const e = { ...base, loja: { ...base.loja, modo: 'turnos' as const, turnos } };
    expect(faltasDaSemana(e)).toEqual([
      { setorId: 'cx', dia: 5, falta: 1, turnoId: 'm' },
      { setorId: 'cx', dia: 5, falta: 1, turnoId: 't' },
    ]);
  });
});

describe('montagem com o mínimo do dia', () => {
  it('sábado 4 com 4 pessoas: todos no sábado e nenhuma falta (sem a regra, 3 no sábado)', () => {
    expect(porDia(montada(entrada()))[5]).toBe(3);
    const e = montada(entrada({ minimoPorDia: { sab: 4 } }));
    expect(porDia(e)[5]).toBe(4);
    expect(faltasDaSemana(e)).toEqual([]);
  });
  it('data especial no sábado ganha do dia da semana na montagem', () => {
    const e = montada(entrada({ minimoPorDia: { sab: 2 } }, [{ data: '2027-01-09', nome: 'Inventário', minimos: { cx: 4 } }]));
    expect(porDia(e)[5]).toBe(4);
    expect(faltasDaSemana(e)).toEqual([]);
  });
  it('terça 0 com o normal 3: a terça fica com menos gente que os outros dias', () => {
    const e = montada(entrada({ minimo: 3, minimoPorDia: { ter: 0 } }));
    const n = porDia(e);
    expect(n[1]).toBe(Math.min(...n.slice(0, 6)));
    expect(n[1]).toBeLessThan(3);
    expect(faltasDaSemana(e)).toEqual([]);
  });
  it('5 pessoas e sábado 5: todas no sábado', () => {
    const e = montada(entrada({ minimoPorDia: { sab: 5 } }, undefined, 5));
    expect(porDia(e)[5]).toBe(5);
  });
});

describe('dado fora do formato no banco: tratado como sem mínimo próprio, sem erro', () => {
  // As regras do banco não conferem item por item: o motor ignora o que vier errado.
  const semana = { p0: [T(), T(), T(), F, T(), T(), F], p1: [T(), T(), T(), T(), T(), F, F], p2: [T(), T(), T(), T(), T(), T(), F] };
  const ruins: { caso: string; setor?: unknown; datas?: unknown }[] = [
    { caso: 'mínimo com vírgula', setor: { sab: 3.5 } },
    { caso: 'mínimo negativo', setor: { sab: -1 } },
    { caso: 'mínimo acima de 50', setor: { sab: 51 } },
    { caso: 'mínimo em texto', setor: { sab: '3' } },
    { caso: 'sigla de dia desconhecida', setor: { sabado: 3, SAB: 3, '5': 3 } },
    { caso: 'mínimo por dia que não é mapa', setor: 'sab=3' },
    { caso: 'mínimo por dia nulo', setor: null },
    { caso: 'mínimo por dia em lista', setor: [0, 0, 0, 0, 0, 5, 0] },
    { caso: 'datas que não são lista (mapa)', datas: { '2027-01-09': { cx: 4 } } },
    { caso: 'datas em texto', datas: '2027-01-09' },
    { caso: 'data inválida', datas: [{ data: '2027-02-30', nome: 'X', minimos: { cx: 4 } }, { data: '2027-1-9', nome: 'X', minimos: { cx: 4 } }] },
    { caso: 'data no formato brasileiro', datas: [{ data: '09/01/2027', nome: 'X', minimos: { cx: 4 } }] },
    { caso: 'setor que não existe mais', datas: [{ data: '2027-01-09', nome: 'X', minimos: { apagado: 4 } }] },
    { caso: 'mínimo da data fora do formato', datas: [{ data: '2027-01-09', nome: 'X', minimos: { cx: 'quatro' } }, { data: '2027-01-08', nome: 'Y', minimos: { cx: 99 } }] },
    { caso: 'item nulo e mínimos nulos', datas: [null, { data: '2027-01-09', nome: 7, minimos: null }, 'texto'] },
  ];
  const com = (o: { setor?: unknown; datas?: unknown }, n = 3, s: EntradaMotor['semana'] = semana) => {
    const e = entrada({ minimo: 2 }, undefined, n, { semana: s });
    const setores = e.loja.setores.map(x => ('setor' in o ? { ...x, minimoPorDia: o.setor } : x)) as Setor[];
    return { ...e, loja: { ...e.loja, setores, ...('datas' in o ? { datasEspeciais: o.datas as DataEspecial[] } : {}) } } as EntradaMotor;
  };
  const tudo = (e: EntradaMotor) => {
    const m = montarSemana({ ...e, semana: {} });
    return { montada: m, faltas: faltasDaSemana(e), problemas: validarSemana(e).problemas, minimos: diasDaSemana(e).map(d => d.minimos), faltasMontada: faltasDaSemana({ ...e, semana: m }) };
  };
  it.each(ruins.map(r => [r.caso, r] as const))('%s: montar, faltas e conferência iguais a sem o campo', (_caso, r) => {
    expect(() => tudo(com(r))).not.toThrow();
    expect(tudo(com(r))).toEqual(tudo(com({})));
    expect(tudo(com(r, 4))).toEqual(tudo(com({}, 4)));
  });
  it('a limpeza guarda só o que está em bom estado', () => {
    expect(datasEspeciaisValidas('x')).toEqual([]);
    expect(datasEspeciaisValidas([null, { data: '2027-02-29', nome: 'X', minimos: {} }, { data: '2028-02-29', nome: 3, minimos: { cx: 4, ac: 4.5, fr: '2' } }]))
      .toEqual([{ data: '2028-02-29', nome: '', minimos: { cx: 4 } }]);
  });
});

describe('data especial em dia fechado', () => {
  it('25/12 (Natal, loja fechada) com Caixa 4: nenhuma falta e ninguém escalado; domingo fechado com dom 3: igual', () => {
    // Semana de 21/12/2026: sexta 25/12 é feriado com a loja fechada; domingo a loja não abre.
    const base = entrada({ minimoPorDia: { dom: 3 } }, [{ data: '2026-12-25', nome: 'Natal', minimos: { cx: 4 } }], 4, {
      segunda: '2026-12-21', hoje: '2026-12-21',
      feriados: [{ id: 'n', data: '2026-12-25', nome: 'Natal', abrangencia: 'NACIONAL', regra: 'CLOSED' }],
    });
    const e = montada(base);
    expect(porDia(e)[4]).toBe(0);
    expect(porDia(e)[6]).toBe(0);
    expect(faltasDaSemana(e)).toEqual([]);
    // E a montagem fica como sem a data especial.
    const sem = montada({ ...base, loja: { ...base.loja, setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }], datasEspeciais: [] } });
    expect(e.semana).toEqual(sem.semana);
  });
});

describe('sem nada configurado, a montagem é a de antes', () => {
  // Os cenários de caracterização (motor = legado, __dourados__/) rodados com a configuração vazia
  // dos campos novos: tem de dar exatamente o mesmo.
  const referencia = (nome: string): unknown =>
    JSON.parse(readFileSync(new URL(`./caracterizacao/__dourados__/${nome}.json`, import.meta.url), 'utf8'));
  const vazia = (e: EntradaMotor): EntradaMotor => ({
    ...e,
    loja: {
      ...e.loja,
      setores: e.loja.setores.map(s => ({ ...s, minimoPorDia: {} })),
      // Datas de outros anos: não caem em nenhuma semana dos cenários.
      datasEspeciais: [{ data: '1999-12-24', nome: 'Fora', minimos: Object.fromEntries(e.loja.setores.map(s => [s.id, 9])) }],
    },
  });
  it.each(CENARIOS.map(c => [c.nome, c] as const))('%s', (nome, c) => {
    expect(JSON.parse(JSON.stringify(executarNoMotor(c, vazia)))).toEqual(referencia(nome));
  });
});
