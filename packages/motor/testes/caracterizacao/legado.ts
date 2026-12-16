/* eslint-disable @typescript-eslint/no-explicit-any -- o legado é JavaScript sem tipos */
// Harness: carrega as seções 2 a 4 do legado (utilitários, lei e motor de regras) num contexto
// isolado do Node, com o relógio fixado, para gravar o comportamento atual como referência.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ARQUIVO = fileURLToPath(new URL('../../../../legado/public/index.html', import.meta.url));

/** Recorta o texto entre o cabeçalho de uma seção e o da seguinte. */
function recortarSecoes(html: string): string {
  const linhas = html.split(/\r?\n/);
  const cabecalho = (texto: string) => {
    const i = linhas.findIndex(l => l.includes(texto));
    if (i < 1) throw new Error(`Seção não encontrada no legado: ${texto}`);
    return i - 1; // a linha "/* ====" antes do título
  };
  const inicio = cabecalho('2. CONSTANTES, UTILITÁRIOS DE DATA');
  const fim = cabecalho('5. PERSISTÊNCIA FIREBASE');
  return linhas.slice(inicio, fim).join('\n');
}

/** Copia do legado uma definição de uma linha só ou uma função inteira (até a chave que fecha). */
function copiarDefinicao(html: string, inicio: RegExp): string {
  const m = inicio.exec(html);
  if (!m) throw new Error(`Definição não encontrada no legado: ${inicio}`);
  const desde = html.slice(m.index);
  if (!desde.startsWith('function')) return desde.slice(0, desde.indexOf('\n'));
  let nivel = 0;
  for (let i = desde.indexOf('{'); i < desde.length; i++) {
    if (desde[i] === '{') nivel++;
    if (desde[i] === '}' && --nivel === 0) return desde.slice(0, i + 1);
  }
  throw new Error(`Função sem fim no legado: ${inicio}`);
}

const RELOGIO_FIXO = `
  const __DataReal = globalThis.Date;
  let __agora = 0;
  class __DataFixa extends __DataReal {
    constructor(...a) { if (a.length === 0) super(__agora); else super(...a); }
    static now() { return __agora; }
  }
  globalThis.Date = __DataFixa;
  globalThis.__definirHoje = iso => {
    const [a, m, d] = iso.split('-').map(Number);
    __agora = new __DataReal(a, m - 1, d, 12, 0, 0).getTime();
  };
`;

const EXPORTAR = `
  globalThis.__legado = {
    definirEstado: s => { state = s; },
    estado: () => state,
    weekQuota, validateCandidateWeek, newViolations, planWeek, searchWeek, fixPerson,
    fitShift, shiftLegalIssues, getWeekHistory, sundayStreak, getHolidayForStoreDate,
    calcShiftNetMinutes, getPhaseLimits, phaseForWeek, isDayClosed, maxConsecSundays,
  };
`;

export type Legado = {
  definirHoje(iso: string): void;
  definirEstado(estado: any): void;
  estado(): any;
  [funcao: string]: any;
};

/** Novo contexto a cada chamada: nada vaza de um cenário para outro. */
export function carregarLegado(): Legado {
  const html = readFileSync(ARQUIVO, 'utf8');
  const auxiliares = [
    /function timeSpan\(/,
    /const thisWeek = /,
    /const clone = /,
    /function stableJson\(/,
    /const dataJson = /,
  ].map(r => copiarDefinicao(html, r));
  const codigo = ['"use strict";', recortarSecoes(html), ...auxiliares, EXPORTAR].join('\n');
  const contexto = vm.createContext({ console });
  vm.runInContext(RELOGIO_FIXO, contexto);
  (contexto as any).__definirHoje('2026-12-14');
  vm.runInContext(codigo, contexto, { filename: 'legado/public/index.html (seções 2 a 4)' });
  const api = (contexto as any).__legado;
  return { ...api, definirHoje: (iso: string) => (contexto as any).__definirHoje(iso) };
}
