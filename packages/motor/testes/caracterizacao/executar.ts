/* eslint-disable @typescript-eslint/no-explicit-any -- estado no formato do legado */
// Roda um cenário no legado e devolve tudo o que o motor responde, num formato estável
// para comparar com o motor novo (que terá um adaptador para este mesmo formato).
import { carregarLegado } from './legado.js';
import { T, type Celula, type Cenario } from './cenarios.js';

const CODIGO_POR_TURNO = new Map(Object.values(T).map(t => [t.id, t.code]));

/** Semana em texto: código do turno, "-" folga, "A" ausência, "*" = mudança manual. */
export function textoDaSemana(celulas: Celula[] | null | undefined): string | null {
  if (!celulas) return null;
  return celulas.map(c => {
    const ch = c.type === 'OFF' ? '-' : c.type === 'ABSENT' ? 'A' : (CODIGO_POR_TURNO.get(c.shiftId) ?? '?');
    return c.manual ? `${ch}*` : ch;
  }).join('');
}

// Gerador com semente (mulberry32): as mesmas semanas a cada execução.
function sorteador(texto: string) {
  let s = [...texto].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sortearSemana(sortear: () => number, proprio: string, turnos: string[]): Celula[] {
  return Array.from({ length: 7 }, () => {
    const x = sortear();
    if (x < 0.4) return { type: 'OFF', shiftId: '' };
    if (x < 0.8) return { type: 'SHIFT', shiftId: proprio };
    if (x < 0.9) return { type: 'SHIFT', shiftId: turnos[Math.floor(sortear() * turnos.length)] ?? proprio };
    return { type: 'ABSENT', shiftId: '' };
  });
}

/** Semanas que cada pessoa tem validadas: a da escala, as escritas à mão e as sorteadas. */
export function semanasParaValidar(c: Cenario): Record<string, Celula[][]> {
  const sortear = sorteador(c.nome);
  const st = c.estado;
  const ids = st.stores[0].shifts.map((sh: any) => sh.id);
  return Object.fromEntries(st.employees.map((e: any) => {
    const semanas: Celula[][] = [];
    const atual = st.schedulesByWeek[c.semana]?.[e.id];
    if (atual) semanas.push(atual);
    semanas.push(...(c.semanasAMao?.[e.id] ?? []));
    for (let i = 0; i < (c.sorteios ?? 0); i++) semanas.push(sortearSemana(sortear, e.defaultShiftId, ids));
    return [e.id, semanas];
  }));
}

const resumoValidacao = (r: any) => ({
  valid: r.valid, structuralValid: r.structuralValid, issues: r.issues, warnings: r.warnings,
  workedDays: r.workedDays, offDays: r.offDays, maxConsec: r.maxConsec, totalMinutes: r.totalMinutes,
});

const copia = <X>(x: X): X => JSON.parse(JSON.stringify(x));

export function executarNoLegado(c: Cenario) {
  const L = carregarLegado();
  L.definirHoje(c.hoje);
  const novo = () => { L.definirEstado(copia(c.estado)); return L.estado(); };
  const sem = c.semana;
  const datas = Array.from({ length: 7 }, (_, d) => {
    const [a, m, dia] = sem.split('-').map(Number) as [number, number, number];
    return new Date(Date.UTC(a, m - 1, dia + d)).toISOString().slice(0, 10);
  });

  // 1. Lei da semana, turnos e feriados
  let st = novo();
  const loja = st.stores[0];
  const lei = { fase: L.phaseForWeek(sem), limites: L.getPhaseLimits(L.phaseForWeek(sem)) };
  const turnos = loja.shifts.map((sh: any) => {
    const ajustado = copia(sh);
    const mudou = L.fitShift(ajustado);
    return {
      id: sh.id, liquido: L.calcShiftNetMinutes(sh),
      alertasNaSemana: L.shiftLegalIssues(sh, sem), alertasHoje: L.shiftLegalIssues(sh),
      fitShift: { mudou, end: ajustado.end, breakMinutes: ajustado.breakMinutes },
    };
  });
  const diasDaSemana = datas.map((iso, d) => ({
    d, iso, feriado: L.getHolidayForStoreDate(loja, iso)?.id ?? null, fechado: L.isDayClosed(loja, sem, d),
  }));

  // 2. Histórico de cada pessoa
  const historico = Object.fromEntries(st.employees.map((e: any) => [e.id, {
    ...L.getWeekHistory(e, sem), sundayStreak: L.sundayStreak(e, sem), maxConsecSundays: L.maxConsecSundays(e, loja),
  }]));

  // 3. Validação de semanas (da escala, à mão e sorteadas) e cota 5x2
  const paraValidar = semanasParaValidar(c);
  const validacoes: Record<string, unknown[]> = {};
  for (const e of st.employees) {
    validacoes[e.id] = (paraValidar[e.id] ?? []).map(cel => ({
      semana: textoDaSemana(cel),
      resultado: resumoValidacao(L.validateCandidateWeek(e, cel, sem)),
      cota: L.weekQuota(e, cel, sem),
    }));
  }

  // 4. Montagem automática do zero e mantendo o que já existe (mudanças manuais e ausências)
  const montar = (manter: boolean) => {
    st = novo();
    L.planWeek(sem, st.employees, manter);
    return Object.fromEntries(st.employees.map((e: any) => {
      const cel = st.schedulesByWeek[sem][e.id];
      const v = L.validateCandidateWeek(e, cel, sem);
      return [e.id, { semana: textoDaSemana(cel), valid: v.valid, structuralValid: v.structuralValid, issues: v.issues.map((x: any) => x.key) }];
    }));
  };
  const montagem = montar(false);
  const montagemMantendo = st.schedulesByWeek[sem] && Object.keys(c.estado.schedulesByWeek[sem] ?? {}).length ? montar(true) : null;

  // 5. Mudanças de um dia em cima da montagem: o que cada troca cria de problema novo (newViolations)
  st = novo();
  L.planWeek(sem, st.employees);
  const montada = copia(st.schedulesByWeek);
  const trocas = Object.fromEntries(st.employees.map((e: any) => {
    const cur = st.schedulesByWeek[sem][e.id];
    return [e.id, cur.map((cel: Celula, d: number) => {
      const cand = copia(cur);
      cand[d] = cel.type === 'SHIFT' ? { type: 'OFF', shiftId: '' } : { type: 'SHIFT', shiftId: e.defaultShiftId };
      return { d, para: textoDaSemana(cand), novas: L.newViolations(e, cur, cand, sem) };
    })];
  }));

  // 6. Busca de combinação (searchWeek) para cada pessoa, sem manter nada
  const busca = Object.fromEntries(st.employees.map((e: any) => [e.id, textoDaSemana(L.searchWeek(e, sem, () => false))]));

  // 7. Correção de uma pessoa (fixPerson): semana sem folga e semana com dias de menos
  const correcao = st.employees.slice(0, 3).flatMap((e: any) => ['cheia', 'vazia', 'manual'].map(tipo => {
    L.definirEstado(copia({ ...c.estado, schedulesByWeek: montada }));
    st = L.estado();
    const emp = st.employees.find((x: any) => x.id === e.id);
    const week = st.schedulesByWeek[sem];
    week[e.id] = Array.from({ length: 7 }, (_, d) => {
      if (tipo === 'cheia') return { type: 'SHIFT', shiftId: e.defaultShiftId };
      if (tipo === 'vazia') return d === 2 ? { type: 'SHIFT', shiftId: e.defaultShiftId } : { type: 'OFF', shiftId: '' };
      return d < 6 ? { type: 'SHIFT', shiftId: e.defaultShiftId, ...(d === 5 ? { manual: true } : {}) } : { type: 'OFF', shiftId: '' };
    });
    const antes = textoDaSemana(week[e.id]);
    let ok: unknown;
    try { ok = L.fixPerson(emp, sem); } catch (err) { ok = `erro: ${(err as Error).message}`; }
    const seguinte = st.schedulesByWeek[nextMonday(sem)]?.[e.id];
    return { id: e.id, tipo, antes, ok, depois: textoDaSemana(st.schedulesByWeek[sem][e.id]), seguinte: textoDaSemana(seguinte) };
  }));

  // 8. Correção a partir da escala que já existe: cada pessoa fora da regra, num estado novo
  const correcaoNoEstado = c.estado.employees.flatMap((e: any) => {
    st = novo();
    const emp = st.employees.find((x: any) => x.id === e.id);
    const cel = st.schedulesByWeek[sem]?.[e.id];
    if (!cel || L.validateCandidateWeek(emp, cel, sem).structuralValid) return [];
    const antes = textoDaSemana(cel);
    const seguinteAntes = textoDaSemana(st.schedulesByWeek[nextMonday(sem)]?.[e.id]);
    let ok: unknown;
    try { ok = L.fixPerson(emp, sem); } catch (err) { ok = `erro: ${(err as Error).message}`; }
    return [{ id: e.id, antes, seguinteAntes, ok, depois: textoDaSemana(st.schedulesByWeek[sem][e.id]), seguinte: textoDaSemana(st.schedulesByWeek[nextMonday(sem)]?.[e.id]) }];
  });

  return { cenario: c.nome, hoje: c.hoje, semana: sem, lei, turnos, dias: diasDaSemana, historico, validacoes, montagem, montagemMantendo, trocas, busca, correcao, correcaoNoEstado };
}

function nextMonday(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + 7)).toISOString().slice(0, 10);
}
