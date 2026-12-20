/* eslint-disable @typescript-eslint/no-explicit-any -- converte o estado sem tipos do legado */
// Roda os mesmos passos de executar.ts no motor novo e devolve a saída no formato do legado,
// para comparar com os arquivos de __dourados__/ campo a campo.
import { criarContexto, diaFechado, feriadoNaData, pacoteDaSemana, type Contexto } from '../../src/contexto.js';
import { somarDias } from '../../src/datas.js';
import { buscar, corrigir, montar } from '../../src/montagem.js';
import type { PacoteRegras } from '../../src/pacote.js';
import {
  ajustarTurnoNoContexto, alertasDoTurnoNa, cota, domingosSeguidos, historico, maxDomingosSeguidos,
  novasOcorrencias, validar, type Ocorrencia, type Validacao,
} from '../../src/regras.js';
import { formatarHoras, minutosLiquidos } from '../../src/tempo.js';
import type { Celula, EntradaMotor, Linhas } from '../../src/tipos.js';
import type { Cenario, Celula as CelulaLegado } from './cenarios.js';
import { semanasParaValidar, textoDaSemana } from './executar.js';
import { PACOTE_FASE1, PACOTE_FASE2 } from './pacotes.js';

// ---------- legado → motor ----------
const TIPO: Record<string, Celula['tipo']> = { SHIFT: 'TURNO', OFF: 'FOLGA', ABSENT: 'AUSENCIA' };
const TIPO_LEGADO: Record<string, CelulaLegado['type']> = { TURNO: 'SHIFT', FOLGA: 'OFF', AUSENCIA: 'ABSENT' };

export const paraCelula = (c: any): Celula => ({ tipo: TIPO[c.type] ?? 'FOLGA', turnoId: c.shiftId ?? '', ...(c.manual ? { manual: true } : {}) });
export const paraCelulaLegado = (c: Celula): CelulaLegado => ({ type: TIPO_LEGADO[c.tipo] ?? 'OFF', shiftId: c.turnoId, ...(c.manual ? { manual: true } : {}) });
const paraLinhas = (semana: any): Linhas => Object.fromEntries(Object.entries(semana ?? {}).map(([id, cels]) => [id, (cels as any[]).map(paraCelula)]));
const texto = (cels: Celula[] | null | undefined) => textoDaSemana(cels ? cels.map(paraCelulaLegado) : cels);

const paraTurno = (t: any) => ({ id: t.id, nome: t.name, codigo: t.code, inicio: t.start, fim: t.end, pausaMin: t.breakMinutes, ...(t.base ? { base: t.base } : {}) });
const ABRANGENCIA: Record<string, 'NACIONAL' | 'ESTADUAL' | 'MUNICIPAL'> = { NATIONAL: 'NACIONAL', STATE: 'ESTADUAL', MUNICIPAL: 'MUNICIPAL' };

export function paraEntrada(estado: any, segunda: string, hoje: string): EntradaMotor {
  const loja = estado.stores[0];
  // A empresa do legado que escolheu o limite menor vira a opção da loja de adiantar a fase de 40h.
  const pacotes: PacoteRegras[] = [PACOTE_FASE1, PACOTE_FASE2];
  const semanas = Object.keys(estado.schedulesByWeek ?? {});
  const offset = (w: string) => Math.round((Date.parse(w) - Date.parse(segunda)) / 604800000);
  const antes = Math.max(0, ...semanas.map(w => -offset(w) - 1));
  const depois = Math.max(0, ...semanas.map(w => offset(w) - 1));
  const naPosicao = (n: number) => paraLinhas(estado.schedulesByWeek[somarDias(segunda, 7 * n)]);
  return {
    segunda,
    hoje,
    pacotes,
    loja: {
      id: loja.id,
      cidadeId: loja.cityId,
      segmento: loja.segment,
      dias: loja.operatingDays.map((d: any) => ({ dia: d.dayIdx, aberto: d.open, inicio: d.start, fim: d.end })),
      turnos: loja.shifts.map(paraTurno),
      modo: loja.workMode === 'single' ? 'unico' : 'turnos',
      setores: estado.sectors.map((s: any) => ({ id: s.id, nome: s.name, minimo: s.minStaff, modoMinimo: s.staffMode === 'shift' ? 'turno' : 'dia' })),
      turnosArquivados: (estado.archivedShifts ?? []).map(paraTurno),
      ...(estado.company.phase === 'phase2' ? { anteciparFase40h: true } : {}),
    },
    feriados: estado.holidays.map((h: any) => ({
      id: h.id, data: h.date, nome: h.name, abrangencia: ABRANGENCIA[h.scope] ?? 'MUNICIPAL', regra: h.rule, ...(h.cityId ? { cidadeId: h.cityId } : {}),
    })),
    colaboradores: estado.employees.map((e: any) => ({
      id: e.id, nome: e.name, setorId: e.sectorId, turnoPadraoId: e.defaultShiftId, sexo: e.gender,
      diasSeguidosAntes: e.prevConsecDays, domingosSeguidosAntes: e.prevConsecSundays,
      ...(e.histWeekIso ? { semanaDoHistorico: e.histWeekIso } : {}),
    })),
    semanaAnterior: naPosicao(-1),
    semana: naPosicao(0),
    semanaSeguinte: naPosicao(1),
    maisSemanasAnteriores: Array.from({ length: antes }, (_, i) => naPosicao(-2 - i)),
    maisSemanasSeguintes: Array.from({ length: depois }, (_, i) => naPosicao(2 + i)),
    horasExternas: {},
  };
}

// ---------- motor → formato do legado ----------
const issue = (o: Ocorrencia) => ({ key: o.chave, size: o.tamanho, text: o.texto, intrinsic: o.doTurno });
const issueDoTurno = (o: Ocorrencia) => ({ key: o.chave, size: o.tamanho, text: o.texto });
const resumoValidacao = (v: Validacao) => ({
  valid: v.valido, structuralValid: v.valido5x2, issues: v.ocorrencias.map(issue), warnings: v.avisos,
  workedDays: v.diasTrabalhados, offDays: v.folgas, maxConsec: v.maxSeguidos, totalMinutes: v.minutos,
});

const copiarSemanas = (m: Map<string, Linhas>) => new Map([...m].map(([k, v]) => [k, structuredClone(v)]));

/** `ajustar`: muda a entrada antes de rodar (ex.: configuração vazia de mínimos do dia, que não pode mudar nada). */
export function executarNoMotor(c: Cenario, ajustar: (e: EntradaMotor) => EntradaMotor = e => e) {
  const entrada = ajustar(paraEntrada(c.estado, c.semana, c.hoje));
  const novo = (): Contexto => criarContexto(entrada);
  const sem = c.semana;
  const pessoa = (ctx: Contexto, id: string) => {
    const p = ctx.colaboradores.find(x => x.id === id);
    if (!p) throw new Error(id);
    return p;
  };

  let ctx = novo();
  const p = pacoteDaSemana(ctx, sem);
  const lei = {
    fase: p.id,
    limites: {
      code: p.id, weeklyHours: p.limiteSemanalMin / 60, weeklyMaxMin: p.limiteSemanalMin,
      dailyLimitMin: p.limiteDiarioMin, dailyLimitStr: formatarHoras(p.limiteDiarioMin),
    },
  };
  const turnos = ctx.loja.turnos.map(t => {
    const ajuste = ajustarTurnoNoContexto(ctx, t);
    return {
      id: t.id, liquido: minutosLiquidos(t),
      alertasNaSemana: alertasDoTurnoNa(ctx, t, sem).map(issueDoTurno), alertasHoje: alertasDoTurnoNa(ctx, t).map(issueDoTurno),
      fitShift: { mudou: ajuste.mudou, end: ajuste.turno.fim, breakMinutes: ajuste.turno.pausaMin },
    };
  });
  const dias = [0, 1, 2, 3, 4, 5, 6].map(d => {
    const iso = somarDias(sem, d);
    return { d, iso, feriado: feriadoNaData(ctx, ctx.loja, iso)?.id ?? null, fechado: diaFechado(ctx, sem, d) };
  });
  const hist = Object.fromEntries(ctx.colaboradores.map(e => {
    const h = historico(ctx, e, sem);
    return [e.id, {
      consec: h.seguidos, sundays: h.domingos, last: h.ultimo ? { day: h.ultimo.dia, shiftId: h.ultimo.turnoId } : null,
      sundayStreak: domingosSeguidos(ctx, e, sem), maxConsecSundays: maxDomingosSeguidos(e, ctx.loja.segmento, p),
    }];
  }));

  const paraValidar = semanasParaValidar(c);
  const validacoes = Object.fromEntries(ctx.colaboradores.map(e => [e.id, (paraValidar[e.id] ?? []).map(legado => {
    const cels = legado.map(paraCelula);
    return { semana: texto(cels), resultado: resumoValidacao(validar(ctx, e, cels, sem)), cota: renomearCota(cota(ctx, e, cels, sem)) };
  })]));

  const montarTudo = (manter: boolean) => {
    ctx = novo();
    montar(ctx, sem, ctx.colaboradores, manter);
    const semana = ctx.semanas.get(sem) ?? {};
    return Object.fromEntries(ctx.colaboradores.map(e => {
      const cel = semana[e.id] ?? [];
      const v = validar(ctx, e, cel, sem);
      return [e.id, { semana: texto(cel), valid: v.valido, structuralValid: v.valido5x2, issues: v.ocorrencias.map(o => o.chave) }];
    }));
  };
  const montagem = montarTudo(false);
  const montagemMantendo = Object.keys(c.estado.schedulesByWeek[sem] ?? {}).length ? montarTudo(true) : null;

  ctx = novo();
  montar(ctx, sem, ctx.colaboradores);
  const montada = copiarSemanas(ctx.semanas);
  const semanaMontada = ctx.semanas.get(sem) ?? {};
  const trocas = Object.fromEntries(ctx.colaboradores.map(e => {
    const cur = semanaMontada[e.id] ?? [];
    return [e.id, cur.map((cel, d) => {
      const cand = structuredClone(cur);
      cand[d] = cel.tipo === 'TURNO' ? { tipo: 'FOLGA', turnoId: '' } : { tipo: 'TURNO', turnoId: e.turnoPadraoId };
      return { d, para: texto(cand), novas: novasOcorrencias(ctx, e, cur, cand, sem).map(o => o.texto) };
    })];
  }));
  const busca = Object.fromEntries(ctx.colaboradores.map(e => [e.id, texto(buscar(ctx, e, sem, () => false))]));

  const seguinte = somarDias(sem, 7);
  const correcao = entrada.colaboradores.slice(0, 3).flatMap(e => ['cheia', 'vazia', 'manual'].map(tipo => {
    ctx = novo();
    ctx.semanas = copiarSemanas(montada);
    const semana = ctx.semanas.get(sem) ?? {};
    semana[e.id] = Array.from({ length: 7 }, (_, d): Celula => {
      if (tipo === 'cheia') return { tipo: 'TURNO', turnoId: e.turnoPadraoId };
      if (tipo === 'vazia') return d === 2 ? { tipo: 'TURNO', turnoId: e.turnoPadraoId } : { tipo: 'FOLGA', turnoId: '' };
      return d < 6 ? { tipo: 'TURNO', turnoId: e.turnoPadraoId, ...(d === 5 ? { manual: true } : {}) } : { tipo: 'FOLGA', turnoId: '' };
    });
    const antes = texto(semana[e.id]);
    let ok: unknown;
    try { ok = corrigir(ctx, pessoa(ctx, e.id), sem); } catch (err) { ok = `erro: ${(err as Error).message}`; }
    return { id: e.id, tipo, antes, ok, depois: texto(ctx.semanas.get(sem)?.[e.id]), seguinte: texto(ctx.semanas.get(seguinte)?.[e.id]) };
  }));

  const correcaoNoEstado = entrada.colaboradores.flatMap(e => {
    ctx = novo();
    const emp = pessoa(ctx, e.id);
    const cel = ctx.semanas.get(sem)?.[e.id];
    if (!cel || validar(ctx, emp, cel, sem).valido5x2) return [];
    const antes = texto(cel);
    const seguinteAntes = texto(ctx.semanas.get(seguinte)?.[e.id]);
    let ok: unknown;
    try { ok = corrigir(ctx, emp, sem); } catch (err) { ok = `erro: ${(err as Error).message}`; }
    return [{ id: e.id, antes, seguinteAntes, ok, depois: texto(ctx.semanas.get(sem)?.[e.id]), seguinte: texto(ctx.semanas.get(seguinte)?.[e.id]) }];
  });

  return {
    cenario: c.nome, hoje: c.hoje, semana: sem, lei, turnos, dias, historico: hist, validacoes,
    montagem, montagemMantendo, trocas, busca, correcao, correcaoNoEstado,
  };
}

const renomearCota = (q: { min: number; max: number; feriados: number }) => ({ min: q.min, max: q.max, holidays: q.feriados });

