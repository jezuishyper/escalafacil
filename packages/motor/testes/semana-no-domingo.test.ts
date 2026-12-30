// A semana começa no domingo e termina no sábado (Jezuis, 30/12/2026). As de antes de 27/12/2026 continuam de segunda
// a domingo. Um conferente feito à parte, que olha dia por dia pela data e não usa as contas do motor, confere os dois.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import {
  contasDoMes, diaDaSemana, diasDaSemana, faltasDaSemana, inicioDaSemana, montarSemana, paraEntrada, retratoDaConfig, semanasParaLer, semanaVizinha, somarDias,
  sugerirCorrecao, validarSemana, type Celula, type Linhas,
} from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'Gravatá', cidadeId: 'gravatá', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '08:00', fim: '18:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const pessoa = (sexo: 'M' | 'F' | '', mais: Partial<Colaborador> = {}): Colaborador =>
  ({ nome: `Pessoa ${sexo}`, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'm', sexo, consentimentoWhatsApp: false, ativo: true, historicoLojas: [], ...mais });
type Extra = { colaboradores?: Record<string, Colaborador>; config?: Partial<ConfigLoja>; hoje?: string; retratos?: string[] };
const entrada = (semana: string, semanas: Record<string, Linhas>, x: Extra = {}) => {
  const cfg = { ...config, ...x.config };
  return paraEntrada({ loja, config: cfg, colaboradores: x.colaboradores ?? { a: pessoa('F') }, pacotes: [PACOTE_FASE1], jaPublicadas: Object.keys(semanas) }, 'l1', semana, x.hoje ?? '2026-12-01',
    new Map(Object.entries(semanas)), {}, new Map((x.retratos ?? []).map(s => [s, retratoDaConfig(cfg, s, semanas[s] ?? {})])));
};
const chaves = (e: ReturnType<typeof entrada>) => validarSemana(e).problemas.map(p => p.chave).sort();

/** Sorteio com semente: o mesmo teste dá sempre o mesmo resultado. */
function sorteio(semente: number) {
  let x = semente;
  return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
}
/** Os dias trabalhados (datas) viram as linhas de cada semana do banco, antigas e novas. */
const gravar = (trabalhou: Set<string>, semanas: string[]): Record<string, Linhas> =>
  Object.fromEntries(semanas.map(s => [s, { a: Array.from({ length: 7 }, (_, d) => (trabalhou.has(somarDias(s, d)) ? T : F)) }]));

/** O conferente: só datas. Diz as chaves que a semana tem de dar, sem usar nenhuma conta do motor. */
function conferente(trabalhou: Set<string>, semana: string, maxDomingos: number): string[] {
  const dias = Array.from({ length: 7 }, (_, d) => somarDias(semana, d));
  const achadas: string[] = [];
  const n = dias.filter(d => trabalhou.has(d)).length;
  if (n > 5) achadas.push('regime');
  if (n * 440 > 42 * 60) achadas.push('weekly');
  const corrida = (d: string, passo: number) => { let k = 0, x = d; while (trabalhou.has(x)) { k++; x = somarDias(x, passo); } return k; };
  if (dias.some(d => corrida(d, 1) + corrida(d, -1) - 1 > 6)) achadas.push('consec');
  const domingo = dias.find(d => new Date(`${d}T12:00:00Z`).getUTCDay() === 0) ?? '';
  if (corrida(domingo, 7) + corrida(domingo, -7) - 1 > maxDomingos) achadas.push('sunday');
  return achadas.sort();
}
const DA_LEI = ['regime', 'weekly', 'consec', 'sunday'];

describe('o motor contra o conferente que só olha as datas', () => {
  const semanas = Array.from({ length: 14 }, (_, i) => semanaVizinha('2026-12-07', i - 5));
  it.each([['mulher', 'F', 1], ['homem', 'M', PACOTE_FASE1.domingosSeguidos.homemComercio]] as const)('%s: 2 mil semanas sorteadas, antes, na passagem e depois de 27/12', (_n, sexo, max) => {
    const r = sorteio(sexo === 'F' ? 7 : 11);
    const vistas = new Set<string>();
    for (let volta = 0; volta < 250; volta++) {
      const chance = 0.55 + r() * 0.35;
      const trabalhou = new Set(Array.from({ length: 14 * 7 }, (_, i) => somarDias(semanas[0] ?? '', i)).filter(() => r() < chance));
      const banco = gravar(trabalhou, semanas);
      // As 3 primeiras e as 3 últimas só dão contexto: a sequência não passa da borda do que foi lido.
      for (const s of semanas.slice(3, 11)) {
        const achadas = chaves(entrada(s, banco, { colaboradores: { a: pessoa(sexo) } })).filter(k => DA_LEI.includes(k));
        const perto = new Set([...trabalhou].filter(d => d <= somarDias(semanaVizinha(s, 3), 6)));
        expect(achadas, `${s}: ${[...trabalhou].filter(d => d >= somarDias(s, -14) && d <= somarDias(s, 14)).join(' ')}`).toEqual(conferente(perto, s, max));
        achadas.forEach(k => vistas.add(k));
      }
    }
    expect([...vistas].sort()).toEqual([...DA_LEI].sort());
  }, 60_000);
});

describe('a primeira semana no domingo (27/12/2026 a 02/01/2027)', () => {
  it('lê as semanas do banco certas: até 21/12 de segunda, de 27/12 em diante de domingo', () => {
    expect(semanasParaLer('2026-12-27').slice(6)).toEqual(['2026-12-14', '2026-12-21', '2026-12-27', '2027-01-03', '2027-01-10', '2027-01-17']);
  });
  it('a vizinha de trás é montada dia a dia: 20/12 vem da semana antiga de 14/12, e 21 a 26/12 da de 21/12', () => {
    const marca = (n: string): Celula => ({ tipo: 'TURNO', turnoId: n });
    const e = entrada('2026-12-27', {
      '2026-12-14': { a: ['14', '15', '16', '17', '18', '19', '20'].map(marca) },
      '2026-12-21': { a: ['21', '22', '23', '24', '25', '26', '27'].map(marca) },
      '2026-12-27': { a: [F, F, F, F, F, F, F] },
    });
    expect(e.semanaAnterior.a?.map(c => c.turnoId)).toEqual(['20', '21', '22', '23', '24', '25', '26']);
    expect(e.semana.a?.[0]).toEqual(F);
  });
  it('dia que nenhuma semana cobre não vira folga nem trabalho na conta do mês', () => {
    const e = entrada('2026-12-27', { '2026-12-21': { a: [T, T, T, T, T, F, F] }, '2026-12-27': { a: [F, T, T, T, T, T, F] } });
    expect(contasDoMes(e, 'a').map(c => [c.mes, c.de, c.ate, c.diasTrabalhados, c.folgas, c.domingosDeFolga])).toEqual([
      ['2026-12', '2026-12-21', '2026-12-31', 9, 2, 1], ['2027-01', '2027-01-01', '2027-01-02', 1, 1, 0],
    ]);
  });
  it('a correção de uma semana antiga nunca mexe na vizinha nova, nem quando ela não foi publicada', () => {
    const e = entrada('2026-12-21', { '2026-12-21': { a: [T, T, T, T, T, T, T] }, '2026-12-27': { a: [T, T, T, T, T, F, F] } });
    expect(sugerirCorrecao(e, 'a').semanaSeguinte).toBeUndefined();
  });
});

describe('cada dia pela data, nunca pela posição', () => {
  const S = '2027-01-10';
  it('horário da loja: a que fecha no domingo fecha na primeira coluna', () => {
    const dias = config.dias.map(d => (d.dia === 6 ? { ...d, aberto: false } : d));
    const e = entrada(S, { [S]: { a: [T, T, T, T, T, F, F] } }, { config: { dias } });
    expect(diasDaSemana(e).map(d => d.fechado)).toEqual([true, false, false, false, false, false, false]);
    expect(validarSemana(e).problemas.map(p => p.mensagem)).toContain('A loja não abre no domingo.');
  });
  it('mínimo por dia da semana: o do sábado vale na última coluna e o de terça na terceira', () => {
    const setores = [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' as const, minimoPorDia: { sab: 3, ter: 0, dom: 2 } }];
    const e = entrada(S, { [S]: { a: [T, T, T, T, T, F, F] } }, { config: { setores } });
    expect(diasDaSemana(e).map(d => d.minimos.geral)).toEqual([2, 1, 0, 1, 1, 1, 3]);
    expect(faltasDaSemana(e).map(f => [f.dia, f.falta])).toEqual([[0, 1], [5, 1], [6, 3]]);
  });
});

describe('domingos informados na Equipe', () => {
  // "2 domingos seguidos, o último foi 10/01": semanaDoHistorico é a segunda seguinte.
  const c = { a: pessoa('M', { domingosSeguidosAntes: 2, semanaDoHistorico: '2027-01-11' }) };
  const DOM_A_QUI = [T, T, T, T, T, F, F];
  it('na semana que abre com o último domingo informado, ele não é contado duas vezes', () => {
    expect(chaves(entrada('2027-01-10', { '2027-01-10': { a: DOM_A_QUI } }, { colaboradores: c }))).not.toContain('sunday');
  });
  it('na semana seguinte, o 3º domingo seguido é recusado, com ou sem a semana de antes no sistema', () => {
    expect(chaves(entrada('2027-01-17', { '2027-01-10': { a: DOM_A_QUI }, '2027-01-17': { a: DOM_A_QUI } }, { colaboradores: c }))).toContain('sunday');
    expect(chaves(entrada('2027-01-17', { '2027-01-17': { a: DOM_A_QUI } }, { colaboradores: c }))).toContain('sunday');
  });
});

describe('montar de domingo a sábado', () => {
  it('30 semanas seguidas, atravessando a passagem: ninguém fora da lei, mínimo coberto e domingos divididos', () => {
    const equipe = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id, i) => [id, pessoa(i % 2 ? 'M' : 'F')]));
    const setores = [{ id: 'geral', nome: 'Geral', minimo: 2, modoMinimo: 'dia' as const, minimoPorDia: { sab: 4 } }];
    const banco: Record<string, Linhas> = {};
    const domingos: Record<string, number> = {};
    for (let i = 0; i < 30; i++) {
      const s = semanaVizinha('2026-12-14', i);
      const x = { colaboradores: equipe, config: { setores } };
      const montada = montarSemana(entrada(s, banco, x));
      // O 27/12 é o mesmo dia nas duas semanas: a nova recebe o que já estava na antiga.
      if (s === '2026-12-27') Object.keys(montada).forEach(id => { const antes = banco['2026-12-21']?.[id]?.[6]; const l = montada[id]; if (antes && l) l[0] = { ...antes, manual: true }; });
      banco[s] = s === '2026-12-27' ? montarSemana(entrada(s, { ...banco, [s]: montada }, x), { manterManual: true }) : montada;
      const e = entrada(s, banco, x);
      expect(validarSemana(e).problemas.filter(p => p.gravidade === 'bloqueia'), s).toEqual([]);
      expect(faltasDaSemana(e), s).toEqual([]);
      Object.entries(banco[s] ?? {}).forEach(([id, l]) => l.forEach((cel, d) => { if (diaDaSemana(somarDias(s, d)) === 6 && cel.tipo === 'TURNO') domingos[id] = (domingos[id] ?? 0) + 1; }));
    }
    const n = Object.values(domingos);
    expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(2);
  });
  it('dia que já passou fica como estava: na quarta, o domingo da primeira coluna não muda', () => {
    const S = '2027-01-10';
    const nova = montarSemana(entrada(S, { [S]: { a: [T, F, F, F, F, F, F] } }, { hoje: '2027-01-13' }));
    expect(nova.a?.slice(0, 3)).toEqual([T, F, F]);
  });
  it('a semana de uma data é sempre a que a contém', () => {
    for (let i = 0; i < 800; i++) { const d = somarDias('2026-11-02', i); const s = inicioDaSemana(d); expect(s <= d && d <= somarDias(s, 6)).toBe(true); }
  });
});
