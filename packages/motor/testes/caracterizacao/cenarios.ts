/* eslint-disable @typescript-eslint/no-explicit-any -- estado no formato do legado */
// Cenários de caracterização, no formato de estado do legado (`state`).
// Cada cenário cobre um ponto da lista da Etapa 1. As semanas a validar vêm escritas à mão
// (casos de borda) e de um gerador com semente (variedade), sempre as mesmas a cada execução.

export type Celula = { type: 'SHIFT' | 'OFF' | 'ABSENT'; shiftId: string; manual?: boolean };
export type Cenario = {
  nome: string;
  descricao: string;
  hoje: string;
  semana: string;
  estado: any;
  /** Semanas escritas à mão, por colaborador, para validar além das sorteadas. */
  semanasAMao?: Record<string, Celula[][]>;
  /** Quantas semanas sortear por colaborador para validar. */
  sorteios?: number;
};

// ---------- peças ----------
type Turno = { id: string; name: string; code: string; start: string; end: string; breakMinutes: number; color: string };
const turno = (id: string, name: string, code: string, start: string, end: string, breakMinutes: number): Turno =>
  ({ id, name, code, start, end, breakMinutes, color: '#063729' });

export const T = {
  manha: turno('sh_m', 'Manhã', 'M', '07:00', '15:20', 60), // 7h20
  tarde: turno('sh_t', 'Tarde', 'T', '13:40', '22:00', 60), // 7h20
  dia: turno('sh_d', 'Dia todo', 'D', '08:00', '17:24', 60), // 8h24
  diaFase2: turno('sh_d2', 'Dia todo', 'D', '08:00', '17:00', 60), // 8h
  noite: turno('sh_n', 'Noite', 'N', '22:00', '06:00', 60), // 7h, cruza a meia-noite
  fim: turno('sh_f', 'Fechamento', 'F', '14:00', '22:00', 60), // 7h
  longo: turno('sh_l', 'Longo', 'L', '07:00', '17:00', 30), // 9h30 de trabalho, pausa curta
  curto: turno('sh_c', 'Curto', 'C', '08:00', '13:00', 0), // 5h sem pausa
  pausaLonga: turno('sh_p', 'Pausa longa', 'P', '07:00', '17:30', 150), // pausa acima de 2h
};

const dias = (abreDomingo: boolean, inicio = '07:00', fim = '22:00', domIni = '08:00', domFim = '14:00', fechados: number[] = []) =>
  [0, 1, 2, 3, 4, 5, 6].map(d => ({
    dayIdx: d,
    open: d === 6 ? abreDomingo : !fechados.includes(d),
    start: d === 6 ? domIni : inicio,
    end: d === 6 ? domFim : fim,
  }));

type OpLoja = { segment?: string; abreDomingo?: boolean; turnos?: Turno[]; workMode?: string; fechados?: number[]; domFim?: string; cityId?: string };
const loja = (o: OpLoja = {}) => ({
  id: 'store_1',
  name: 'Loja 1',
  cityId: o.cityId ?? 'cit_1',
  segment: o.segment ?? 'comercio',
  manager: '',
  opensSunday: o.abreDomingo ?? true,
  operatingDays: dias(o.abreDomingo ?? true, '07:00', '22:00', '08:00', o.domFim ?? '14:00', o.fechados ?? []),
  shifts: o.turnos ?? [T.manha, T.tarde],
  workMode: o.workMode ?? ((o.turnos ?? [T.manha, T.tarde]).length > 1 ? 'shifts' : 'single'),
});

type OpPessoa = { sexo?: '' | 'M' | 'F'; turno?: string; setor?: string; dias?: number; domingos?: number; histWeekIso?: string };
const pessoa = (id: string, o: OpPessoa = {}) => ({
  id, name: id.toUpperCase(), storeId: 'store_1', sectorId: o.setor ?? 'sec_1', role: '',
  gender: o.sexo ?? '', defaultShiftId: o.turno ?? 'sh_m',
  prevConsecDays: o.dias ?? 0, prevConsecSundays: o.domingos ?? 0,
  ...(o.histWeekIso ? { histWeekIso: o.histWeekIso } : {}),
});

const equipePadrao = (turnoA = 'sh_m', turnoB = 'sh_t') => [
  pessoa('ana', { sexo: 'F', turno: turnoA }),
  pessoa('bruno', { sexo: 'M', turno: turnoA }),
  pessoa('caio', { sexo: '', turno: turnoB }),
  pessoa('duda', { sexo: 'F', turno: turnoB }),
  pessoa('edu', { sexo: 'M', turno: turnoB }),
];

type OpEstado = {
  loja?: any; setores?: any[]; equipe?: any[]; feriados?: any[]; semanas?: Record<string, Record<string, Celula[]>>; fase?: string;
};
const estado = (o: OpEstado = {}) => ({
  company: { name: 'Empresa', document: '', phase: o.fase ?? 'phase1' },
  cities: [{ id: 'cit_1', name: 'Cidade A', uf: 'SP' }, { id: 'cit_2', name: 'Cidade B', uf: 'SP' }],
  stores: [o.loja ?? loja()],
  sectors: o.setores ?? [{ id: 'sec_1', name: 'Caixa', minStaff: 1, staffMode: 'day' }],
  employees: o.equipe ?? equipePadrao(),
  holidays: o.feriados ?? [],
  schedulesByWeek: o.semanas ?? {},
  archivedShifts: [],
  archivedStores: [],
  auditLog: [],
});

// Células: "M" turno da manhã, "T" tarde, "-" folga, "A" ausência... pelo código do turno.
export const linha = (texto: string, turnos: Turno[] = Object.values(T)): Celula[] =>
  texto.split('').map(ch => {
    if (ch === '-') return { type: 'OFF', shiftId: '' };
    if (ch === 'A') return { type: 'ABSENT', shiftId: '' };
    const sh = turnos.find(t => t.code === ch);
    if (!sh) throw new Error(`Turno desconhecido: ${ch}`);
    return { type: 'SHIFT', shiftId: sh.id };
  });

const feriado = (id: string, date: string, rule: string, scope = 'NATIONAL', cityId = '') =>
  ({ id, date, name: `Feriado ${id}`, scope, cityId, rule });

// Semanas usadas (segunda-feira).
export const S = {
  fase1: '2026-12-14',
  anterior: '2026-12-07',
  seguinte: '2026-12-21', // tem o Natal na sexta
  antesFase2: '2027-12-06',
  fase2: '2027-12-13', // contém 16/12/2027: já usa 40h e 8h
  depoisFase2: '2027-12-20',
};

const mao5x2 = ['MMMMM--', '-MMMMM-', 'MM-MMM-', 'MMMMMMM', 'MMMMMM-', 'MMM----', '------M', 'MMMM--M', 'A-MMMM-', 'AAAAA--'];

// ---------- cenários ----------
export const CENARIOS: Cenario[] = [
  {
    nome: 'comercio-domingo-fechado',
    descricao: 'Comércio, loja fechada no domingo, 2 turnos, mínimo 1.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({ loja: loja({ abreDomingo: false }) }),
    semanasAMao: { ana: mao5x2.map(t => linha(t)), caio: ['TTTTT--', 'TTTTTT-', '-TTTTTT'].map(t => linha(t)) },
    sorteios: 8,
  },
  {
    nome: 'comercio-domingo-aberto',
    descricao: 'Comércio, loja aberta no domingo (domingo curto), mínimo 2 por dia.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({ setores: [{ id: 'sec_1', name: 'Caixa', minStaff: 2, staffMode: 'day' }] }),
    semanasAMao: { bruno: mao5x2.map(t => linha(t)), duda: ['TTTT--T', '-TTTT-T', 'TTTTTT-'].map(t => linha(t)) },
    sorteios: 8,
  },
  {
    nome: 'servicos-domingo-aberto',
    descricao: 'Serviços: homem pode 3 domingos seguidos.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      loja: loja({ segment: 'servicos' }),
      semanas: {
        '2026-11-30': { bruno: linha('MMMM--M'), ana: linha('MMMM--M'), caio: linha('TTTT--T') },
        [S.anterior]: { bruno: linha('MMMM--M'), ana: linha('-MMMM-M'), caio: linha('TTTT--T') },
      },
    }),
    semanasAMao: { bruno: ['MMMM--M', 'MMMMM--'].map(t => linha(t)), ana: ['MMMM--M'].map(t => linha(t)), caio: ['TTTT--T'].map(t => linha(t)) },
    sorteios: 6,
  },
  {
    nome: 'domingos-seguidos-comercio',
    descricao: 'Comércio: homem com 2 domingos, mulher e sexo não informado com 1 domingo na semana anterior.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      semanas: {
        '2026-11-30': { bruno: linha('MMMM--M'), edu: linha('-TTTT-T') },
        [S.anterior]: { bruno: linha('MMMM--M'), ana: linha('MMMM--M'), caio: linha('TTTT--T'), edu: linha('-TTTT-T') },
      },
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'caio', 'duda', 'edu'].map(id => [id, ['MMMM--M', 'TTTT--T', 'MMMMM--'].map(t => linha(t))])),
    sorteios: 6,
  },
  {
    nome: 'historico-manual',
    descricao: 'Dias e domingos seguidos informados à mão (prevConsecDays/prevConsecSundays), sem escala anterior.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      equipe: [
        pessoa('ana', { sexo: 'F', dias: 3, domingos: 1 }),
        pessoa('bruno', { sexo: 'M', dias: 5, domingos: 2 }),
        pessoa('caio', { sexo: '', turno: 'sh_t', dias: 1, domingos: 0 }),
        pessoa('duda', { sexo: 'F', turno: 'sh_t', dias: 6, domingos: 0 }),
        pessoa('edu', { sexo: 'M', turno: 'sh_t', dias: 2, domingos: 1, histWeekIso: S.fase1 }),
      ],
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'duda'].map(id => [id, ['MMMMM--', '-MMMMM-', 'MMMM--M', '--MMMMM'].map(t => linha(t))])),
    sorteios: 6,
  },
  {
    nome: 'dias-seguidos-semana-anterior',
    descricao: 'Sequências que vêm da semana anterior e seguem na semana seguinte já escalada.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      semanas: {
        [S.anterior]: { ana: linha('--MMMMM'), bruno: linha('-MMMMM-'), caio: linha('TTTTT--'), duda: linha('----TTT'), edu: linha('TT--TTT') },
        [S.seguinte]: { ana: linha('MMM--MM'), bruno: linha('MMMMM--'), duda: linha('TTTT--T'), edu: linha('--TTTTT') },
      },
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'caio', 'duda', 'edu'].map(id => [id, ['MMMMM--', '--MMMMM', 'M--MMMM', 'MMM--MM'].map(t => linha(t))])),
    sorteios: 6,
  },
  ...(['CLOSED', 'OPEN_COMP', 'OPEN_NORMAL'] as const).map(regra => ({
    nome: `feriado-${regra.toLowerCase()}`,
    descricao: `Feriado ${regra} na quarta, loja aberta no domingo.`,
    hoje: S.fase1, semana: S.fase1,
    estado: estado({ feriados: [feriado('qua', '2026-12-16', regra)] }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'caio'].map(id => [id, ['MMMMM--', 'MM-MMM-', 'MM-MM--', 'MM-MMMM', 'MMMMMM-', 'MM-MM-M'].map(t => linha(t))])),
    sorteios: 6,
  })),
  {
    nome: 'feriados-precedencia-e-cidade',
    descricao: 'Dois feriados na mesma data (vale o mais forte), feriado municipal de outra cidade e Natal na semana seguinte.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      feriados: [
        feriado('a', '2026-12-15', 'OPEN_NORMAL'), feriado('b', '2026-12-15', 'OPEN_COMP', 'MUNICIPAL', 'cit_1'),
        feriado('c', '2026-12-17', 'CLOSED', 'MUNICIPAL', 'cit_2'),
        feriado('d', '2026-12-18', 'CLOSED', 'MUNICIPAL', 'cit_1'), feriado('e', '2026-12-18', 'OPEN_NORMAL'),
        feriado('natal', '2026-12-25', 'CLOSED'),
      ],
    }),
    semanasAMao: Object.fromEntries(['ana', 'caio'].map(id => [id, ['MMMMM--', 'M-MM-MM', 'MMM-M--', '-M-MMMM'].map(t => linha(t))])),
    sorteios: 6,
  },
  {
    nome: 'feriado-natal-semana',
    descricao: 'Semana do Natal (sexta, CLOSED) com a semana anterior escalada.',
    hoje: S.fase1, semana: S.seguinte,
    estado: estado({
      feriados: [feriado('natal', '2026-12-25', 'CLOSED'), feriado('ano', '2027-01-01', 'CLOSED')],
      semanas: { [S.fase1]: { ana: linha('MMMMM--'), bruno: linha('--MMMMM'), caio: linha('TTTT--T'), duda: linha('-TTTTT-'), edu: linha('TT-TTT-') } },
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno'].map(id => [id, ['MMMM---', 'MMMMM--', 'MMM-M-M', '-MMM--M'].map(t => linha(t))])),
    sorteios: 6,
  },
  {
    nome: 'turno-cruza-meia-noite',
    descricao: 'Turno da noite (22h às 6h) e fechamento: descanso de 11h, 35h e 59h entre jornadas.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      loja: loja({ turnos: [T.fim, T.noite], abreDomingo: true, domFim: '22:00' }),
      equipe: [pessoa('ana', { sexo: 'F', turno: 'sh_n' }), pessoa('bruno', { sexo: 'M', turno: 'sh_f' }), pessoa('caio', { turno: 'sh_n' })],
      semanas: { [S.anterior]: { ana: linha('NNNNN--', [T.noite]), bruno: linha('--FFFFF', [T.fim]), caio: linha('NN--NNN', [T.noite]) } },
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'caio'].map(id => [id, ['NFNNN--', 'FNFNF--', 'N-FNNN-', 'NN-N-NF', 'FFFFF--', 'NNNNN--', 'F-N-NFN'].map(t => linha(t, [T.fim, T.noite]))])),
    sorteios: 8,
  },
  {
    nome: 'fase1-ultima-semana',
    descricao: 'Semana de 06/12/2027, ainda 42h e 8h24, com turno de 8h24.',
    hoje: S.antesFase2, semana: S.antesFase2,
    estado: estado({ loja: loja({ turnos: [T.dia], workMode: 'single' }), equipe: equipePadrao('sh_d', 'sh_d') }),
    semanasAMao: { ana: ['DDDDD--', 'DDDDDD-'].map(t => linha(t)) },
    sorteios: 6,
  },
  {
    nome: 'fase2-turno-8h24',
    descricao: 'Semana de 13/12/2027 (já 40h e 8h): o turno de 8h24 passa do limite diário.',
    hoje: S.fase2, semana: S.fase2,
    estado: estado({ loja: loja({ turnos: [T.dia], workMode: 'single' }), equipe: equipePadrao('sh_d', 'sh_d') }),
    semanasAMao: { ana: ['DDDDD--', 'DDDD---', 'DDDDDD-'].map(t => linha(t)) },
    sorteios: 6,
  },
  {
    nome: 'fase2-turno-8h',
    descricao: 'Semana de 20/12/2027 com turno de 8h e a semana anterior escalada.',
    hoje: S.fase2, semana: S.depoisFase2,
    estado: estado({
      loja: loja({ turnos: [T.diaFase2], workMode: 'single' }), equipe: equipePadrao('sh_d2', 'sh_d2'),
      semanas: { [S.fase2]: { ana: linha('DDDDD--', [T.diaFase2]), bruno: linha('--DDDDD', [T.diaFase2]) } },
    }),
    semanasAMao: { ana: ['DDDDD--', 'DDDDDD-'].map(t => linha(t, [T.diaFase2])), bruno: ['DDDDD--'].map(t => linha(t, [T.diaFase2])) },
    sorteios: 6,
  },
  {
    nome: 'empresa-escolheu-fase2',
    descricao: 'Empresa que escolheu o limite menor antes da hora (company.phase = phase2).',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({ fase: 'phase2', loja: loja({ turnos: [T.dia], workMode: 'single' }), equipe: equipePadrao('sh_d', 'sh_d') }),
    semanasAMao: { ana: ['DDDDD--'].map(t => linha(t)) },
    sorteios: 4,
  },
  {
    nome: 'turnos-fora-da-lei',
    descricao: 'Turnos com trabalho acima do limite, pausa curta, sem pausa e pausa acima de 2h.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      loja: loja({ turnos: [T.longo, T.curto, T.pausaLonga] }),
      equipe: [pessoa('ana', { sexo: 'F', turno: 'sh_l' }), pessoa('bruno', { sexo: 'M', turno: 'sh_c' }), pessoa('caio', { turno: 'sh_p' })],
    }),
    semanasAMao: Object.fromEntries(['ana', 'bruno', 'caio'].map(id => [id, ['LLLLL--', 'CCCCC--', 'PPPPP--', 'LLLL---'].map(t => linha(t, [T.longo, T.curto, T.pausaLonga]))])),
    sorteios: 6,
  },
  {
    nome: 'minimo-por-turno',
    descricao: 'Mínimo de 2 por turno, loja por turnos, domingo só até 14h (turno da tarde fora do domingo).',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      setores: [{ id: 'sec_1', name: 'Caixa', minStaff: 2, staffMode: 'shift' }, { id: 'sec_2', name: 'Padaria', minStaff: 1, staffMode: 'day' }],
      equipe: [
        ...equipePadrao(),
        pessoa('fabi', { sexo: 'F', turno: 'sh_m' }), pessoa('gil', { sexo: 'M', turno: 'sh_t' }),
        pessoa('hugo', { sexo: 'M', setor: 'sec_2' }), pessoa('iris', { sexo: 'F', setor: 'sec_2', turno: 'sh_t' }),
      ],
    }),
    sorteios: 4,
  },
  {
    nome: 'um-horario-so',
    descricao: 'Loja em "um horário só" (1 turno), mínimo 3, 4 pessoas.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      loja: loja({ turnos: [T.dia], workMode: 'single' }),
      setores: [{ id: 'sec_1', name: 'Caixa', minStaff: 3, staffMode: 'shift' }],
      equipe: equipePadrao('sh_d', 'sh_d').slice(0, 4),
    }),
    sorteios: 4,
  },
  {
    nome: 'loja-abre-4-dias',
    descricao: 'Loja fechada na segunda e na terça: o domingo entra na montagem.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({ loja: loja({ fechados: [0, 1] }) }),
    semanasAMao: { ana: ['--MMMMM', 'MMMMM--', '--MMM-M'].map(t => linha(t)) },
    sorteios: 6,
  },
  {
    nome: 'ausencias',
    descricao: 'Ausências (ABSENT) contam como dia ocupado na cota e não como trabalho.',
    hoje: S.fase1, semana: S.fase1,
    estado: estado({
      semanas: { [S.fase1]: { ana: linha('AAMMM--'), bruno: linha('AAAAAAA'), caio: linha('T-A-TTT') } },
    }),
    semanasAMao: { ana: ['AAMMM--', 'AAMM---', 'AA-----'].map(t => linha(t)), bruno: ['AAAAAAA', 'AAAAA--'].map(t => linha(t)) },
    sorteios: 6,
  },
  {
    nome: 'semana-em-andamento',
    descricao: 'Hoje é quinta: dias passados ficam travados na montagem e na correção.',
    hoje: '2026-12-17', semana: S.fase1,
    estado: estado({
      semanas: { [S.fase1]: { ana: linha('MMM----'), bruno: linha('-MMM---'), caio: linha('TTT----'), duda: linha('---T---'), edu: linha('TT-----') } },
    }),
    sorteios: 4,
  },
];

// ---------- correção que mexe na semana seguinte ou não fecha ----------
// Estados sorteados com semente fixa (gerador LCG), escolhidos por cobrir os caminhos raros de fixPerson:
// corrigir esta semana refazendo a seguinte (0, 16) e não conseguir corrigir (29, 30, 38).
function estadosSorteados(semente: number, quantos: number) {
  let s = semente;
  const r = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const noite = turno('sh_n', 'Noite', 'N', '22:00', '06:00', 60);
  const lista = [];
  for (let n = 0; n < quantos; n++) {
    const st = estado({ loja: loja({ turnos: [T.manha, noite] }), setores: [{ id: 'sec_1', name: 'Caixa', minStaff: 2, staffMode: 'day' }] });
    st.stores[0].operatingDays.forEach((d: any) => { d.open = d.dayIdx === 6 ? r() < 0.7 : r() < 0.8; d.end = '23:59'; });
    const sorteio = (p: number) => Array.from({ length: 7 }, () => (r() < p ? (r() < 0.3 ? 'N' : 'M') : '-')).join('');
    st.employees.forEach((e: any) => { e.gender = ['', 'M', 'F'][Math.floor(r() * 3)]; e.defaultShiftId = r() < 0.5 ? 'sh_m' : 'sh_n'; });
    const semanas: Record<string, Record<string, Celula[]>> = { '2026-11-30': {}, [S.anterior]: {}, [S.fase1]: {}, [S.seguinte]: {} };
    st.employees.forEach((e: any) => {
      for (const [w, p] of [['2026-11-30', 0.8], [S.anterior, 0.85], [S.fase1, 0.7], [S.seguinte, 0.9]] as const) {
        (semanas[w] ??= {})[e.id] = linha(sorteio(p), [T.manha, noite]);
      }
    });
    st.schedulesByWeek = semanas;
    lista.push(st);
  }
  return lista;
}

const sorteados = estadosSorteados(777, 39);
CENARIOS.push(...[0, 16, 29, 30, 38].map(i => ({
  nome: `correcao-sorteada-${i}`,
  descricao: `Estado sorteado nº ${i} (semente 777): correção que refaz a semana seguinte ou que não fecha.`,
  hoje: S.fase1, semana: S.fase1,
  estado: sorteados[i],
  sorteios: 2,
})));
