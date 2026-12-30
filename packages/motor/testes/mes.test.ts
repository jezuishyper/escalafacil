// A conta do mês recomeça no dia 1º (Jezuis, 30/12/2026), e os limites da lei continuam atravessando a virada.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { contasDoMes, faltasDaSemana, montarSemana, paraEntrada, segundaDaSemana, somarDias, validarSemana, type Celula, type HorasExternas, type Linhas } from '../src/index.js';
import { PACOTE_FASE1, PACOTE_FASE2 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '08:00', fim: '18:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:00', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [{ id: 'f', data: '2027-02-09', nome: 'Carnaval', abrangencia: 'MUNICIPAL', regra: 'OPEN_COMP' }],
  turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const pessoa = (sexo: 'M' | 'F' = 'M'): Colaborador => ({ nome: 'P', funcao: '', setor: 'geral', turnoPadrao: 'm', sexo, consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
const pacotes = [{ ...PACOTE_FASE1, inicio: '2026-12-16' }, PACOTE_FASE2];
type Opcoes = { primeira?: string | null; pessoas?: Record<string, Colaborador>; config?: ConfigLoja; externas?: HorasExternas; ferias?: { colaboradorId: string; inicio: string; fim: string }[] };
const ler = (semana: string, semanas: Map<string, Linhas>, o: Opcoes = {}) => paraEntrada(
  { loja, config: o.config ?? config, colaboradores: o.pessoas ?? { ana: pessoa() }, pacotes, ferias: o.ferias ?? [], ...(o.primeira !== undefined ? { primeiraPublicada: o.primeira } : {}) },
  'l1', semana, semana, semanas, o.externas ?? {},
);
const SEG_A_SEX = [T, T, T, T, T, F, F];
const QUA_A_DOM = [F, F, T, T, T, T, T];

describe('conta do mês', () => {
  // 25/01 a 31/01/2027 fecha janeiro; 01/02/2027 é uma segunda.
  const semanas = new Map<string, Linhas>([
    ['2027-01-18', { ana: SEG_A_SEX }], ['2027-01-25', { ana: QUA_A_DOM }], ['2027-02-01', { ana: SEG_A_SEX }], ['2027-02-08', { ana: [T, F, T, T, T, F, F] }],
  ]);

  it('no dia 1º começa do zero, e vai somando semana a semana', () => {
    expect(contasDoMes(ler('2027-01-25', semanas), 'ana')).toEqual([{
      mes: '2027-01', de: '2027-01-18', ate: '2027-01-31', diasTrabalhados: 10, folgas: 4, descansosDeFeriado: 0, ausencias: 0, domingosTrabalhados: 1, domingosDeFolga: 1,
    }]);
    expect(contasDoMes(ler('2027-02-01', semanas), 'ana')).toEqual([{
      mes: '2027-02', de: '2027-02-01', ate: '2027-02-07', diasTrabalhados: 5, folgas: 2, descansosDeFeriado: 0, ausencias: 0, domingosTrabalhados: 0, domingosDeFolga: 1,
    }]);
    // A terça de Carnaval (09/02) é descanso do feriado, à parte das folgas.
    expect(contasDoMes(ler('2027-02-08', semanas), 'ana')).toMatchObject([{ de: '2027-02-01', ate: '2027-02-14', diasTrabalhados: 9, folgas: 4, descansosDeFeriado: 1 }]);
  });

  it('semana que atravessa a virada: cada dia no seu mês, um que fecha e outro que começa', () => {
    // 28/12/2026 a 03/01/2027.
    const virada = new Map([['2026-12-21', { ana: QUA_A_DOM }], ['2026-12-28', { ana: [T, T, T, T, F, F, T] }]]);
    expect(contasDoMes(ler('2026-12-28', virada), 'ana')).toMatchObject([
      { mes: '2026-12', de: '2026-12-21', ate: '2026-12-31', diasTrabalhados: 9, folgas: 2, domingosTrabalhados: 1 },
      { mes: '2027-01', de: '2027-01-01', ate: '2027-01-03', diasTrabalhados: 1, folgas: 2, domingosTrabalhados: 1, domingosDeFolga: 0 },
    ]);
  });

  it('férias não são folga nem trabalho; jornada em outra loja é trabalho', () => {
    const e = ler('2027-02-01', semanas, {
      ferias: [{ colaboradorId: 'ana', inicio: '2027-02-01', fim: '2027-02-03' }],
      externas: { ana: [{ data: '2027-02-07', lojaId: 'l2', inicio: '08:00', fim: '16:00', pausaMin: 60 }] },
    });
    expect(contasDoMes(e, 'ana')).toMatchObject([{ ausencias: 3, diasTrabalhados: 3, folgas: 1, domingosTrabalhados: 1, domingosDeFolga: 0 }]);
  });

  it('antes da primeira semana publicada não há o que contar: só a semana da tela', () => {
    expect(contasDoMes(ler('2027-01-25', semanas, { primeira: null }), 'ana')).toMatchObject([{ de: '2027-01-25', ate: '2027-01-31' }]);
    expect(contasDoMes(ler('2027-01-25', semanas), 'ninguem')).toEqual([]);
  });

  it('em todas as semanas de 2027 e 2028, cada dia do mês entra uma vez só, do dia 1º ao domingo da semana', () => {
    const todas = new Map<string, Linhas>();
    for (let s = '2026-11-02'; s < '2029-02-01'; s = somarDias(s, 7)) todas.set(s, { ana: SEG_A_SEX });
    for (let s = '2027-01-04'; s < '2029-01-01'; s = somarDias(s, 7)) {
      const contas = contasDoMes(ler(s, todas), 'ana');
      const domingo = somarDias(s, 6);
      expect(contas.map(c => c.mes)).toEqual([...new Set([s.slice(0, 7), domingo.slice(0, 7)])]);
      for (const c of contas) {
        expect(c.de).toBe(`${c.mes}-01`);
        expect(c.diasTrabalhados + c.folgas + c.descansosDeFeriado).toBe(Number(c.ate.slice(8)));
      }
      expect(contas.at(-1)?.ate).toBe(domingo);
    }
  });
});

describe('a virada do mês não abre brecha nos limites da lei', () => {
  /** O primeiro domingo de cada mês, de janeiro de 2027 a dezembro de 2028. */
  const primeirosDomingos = Array.from({ length: 24 }, (_, i) => {
    const dia1 = `${2027 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`;
    return somarDias(segundaDaSemana(dia1), 6);
  });
  const chaves = (domingo: string, atras: Celula[][], esta: Celula[], sexo: 'M' | 'F') => {
    const s = somarDias(domingo, -6);
    const semanas = new Map<string, Linhas>([[s, { ana: esta }], ...atras.map((l, i): [string, Linhas] => [somarDias(s, -7 * (i + 1)), { ana: l }])]);
    return validarSemana(ler(s, semanas, { pessoas: { ana: pessoa(sexo) } })).problemas.map(p => p.chave);
  };

  it('mulher que trabalhou o último domingo do mês não trabalha o primeiro do mês seguinte; homem no comércio, só até 2 seguidos', () => {
    for (const d of primeirosDomingos) {
      expect(chaves(d, [QUA_A_DOM], [T, T, T, F, F, T, T], 'F')).toContain('sunday');
      expect(chaves(d, [QUA_A_DOM, QUA_A_DOM], [T, T, T, F, F, T, T], 'M')).toContain('sunday');
      expect(chaves(d, [QUA_A_DOM, SEG_A_SEX], [F, F, T, T, T, T, T], 'M')).not.toContain('sunday');
    }
  });

  it('dias seguidos também atravessam a virada', () => {
    for (const d of primeirosDomingos) expect(chaves(d, [QUA_A_DOM], [T, T, F, F, T, T, T], 'M')).toContain('consec');
  });
});

describe('rodízio de domingos na montagem', () => {
  it('no mês, primeiro quem trabalhou menos domingos, mesmo que o outro esteja há mais tempo sem', () => {
    // Fevereiro de 2027: Ana trabalhou os domingos 07 e 14; Bia, só o 21. No dia 28, é a vez da Bia (antes era da Ana).
    const semanas = new Map<string, Linhas>([
      ['2027-02-01', { ana: QUA_A_DOM, bia: SEG_A_SEX }], ['2027-02-08', { ana: [F, F, T, T, T, T, T], bia: SEG_A_SEX }], ['2027-02-15', { ana: SEG_A_SEX, bia: QUA_A_DOM }],
    ]);
    const domingo = (l: Linhas) => Object.entries(l).filter(([, dias]) => dias[6]?.tipo === 'TURNO').map(([id]) => id);
    const pessoas = { ana: pessoa(), bia: pessoa() };
    expect(domingo(montarSemana(ler('2027-02-22', semanas, { pessoas })))).toEqual(['bia']);
  });

  it('no primeiro domingo do mês todos começam do zero, e folga quem acabou de trabalhar o último', () => {
    const semanas = new Map<string, Linhas>([['2027-01-25', { ana: QUA_A_DOM, bia: SEG_A_SEX }]]);
    const l = montarSemana(ler('2027-02-01', semanas, { pessoas: { ana: pessoa(), bia: pessoa() } }));
    expect([l.ana?.[6]?.tipo, l.bia?.[6]?.tipo]).toEqual(['FOLGA', 'TURNO']);
  });

  it('14 meses montados em sequência: nada fora da lei, o mínimo coberto e os domingos divididos por igual em cada mês', () => {
    const pessoas = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, pessoa(i % 3 ? 'F' : 'M')]));
    const c: ConfigLoja = { ...config, feriados: [], setores: [{ id: 'geral', nome: 'Geral', minimo: 3, modoMinimo: 'dia' }] };
    const semanas = new Map<string, Linhas>();
    const domingos: Record<string, Record<string, number>> = {};
    for (let s = '2027-01-04'; s < '2028-02-28'; s = somarDias(s, 7)) {
      semanas.set(s, montarSemana(ler(s, semanas, { pessoas, config: c })));
      const e = ler(s, semanas, { pessoas, config: c });
      expect({ s, problemas: validarSemana(e).problemas, faltas: faltasDaSemana(e) }).toEqual({ s, problemas: [], faltas: [] });
      const mes = somarDias(s, 6).slice(0, 7);
      for (const [id, l] of Object.entries(semanas.get(s) ?? {})) (domingos[mes] ??= {})[id] = (domingos[mes]?.[id] ?? 0) + (l[6]?.tipo === 'TURNO' ? 1 : 0);
    }
    for (const porPessoa of Object.values(domingos)) {
      const n = Object.values(porPessoa);
      expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(1);
    }
  });
});
