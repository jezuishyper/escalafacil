// A forma de um documento do banco: os mesmos campos e tipos, com valores inventados. Função pura.
// Serve para testar regras novas com o jeito real dos documentos sem levar nenhum dado de cliente (formas.ts).
// O que as regras medem continua igual: tamanho do texto, dia da semana da data, número inteiro ou não, lista e mapa.

/** Campos de lista fechada: o valor conhecido fica, porque é ele que as regras e o motor conferem. */
const FECHADOS: Record<string, RegExp> = {
  tipo: /^(TURNO|FOLGA|AUSENCIA|fixa|folguista)$/, status: /^(rascunho|publicada)$/, modo: /^(unico|turnos)$/, modoMinimo: /^(dia|turno)$/,
  regra: /^(CLOSED|OPEN_COMP|OPEN_NORMAL)$/, abrangencia: /^(NACIONAL|ESTADUAL|MUNICIPAL)$/,
  pacoteRegras: /^\d{4}-\d{2}$/, pacoteUsado: /^\d{4}-\d{2}-\d{2}h$/,
};
/** Mapas em que a chave é o id de um setor ou de uma pessoa, e não o nome de um campo. */
const CHAVE_E_ID = new Set(['minimos', 'ferias']);
/** Números de estrutura: a posição do dia, a versão da linha e a pausa (sem ela o turno deixa de caber na lei). */
const NUMEROS_QUE_FICAM = new Set(['dia', 'versao', 'pausaMin']);
/** 52 semanas: a data muda e o dia da semana continua. */
const DIAS_A_MAIS = 364;
export const CARIMBO = '__carimbo__';

export class Falsificador {
  /** valor real → valor inventado. O mesmo valor vira sempre o mesmo, para o turno da linha continuar no turno da loja. */
  private readonly trocas = new Map<string, string>();
  private pessoas = 0;

  texto(real: string): string {
    if (real === '') return '';
    let falso = this.trocas.get(real);
    if (falso === undefined) {
      const n = (this.trocas.size + 1).toString(36);
      falso = n.padStart(Math.max(real.length, n.length + 1), '_');
      this.trocas.set(real, falso);
    }
    return falso;
  }

  data(real: string): string {
    const d = new Date(`${real}T12:00:00Z`);
    // Data que não existe (ex.: 2026-02-31) continua sem existir: vira texto do mesmo tamanho.
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== real) return this.texto(real);
    d.setUTCDate(d.getUTCDate() + DIAS_A_MAIS);
    return d.toISOString().slice(0, 10);
  }

  private hora(real: string): string {
    const m = (Number(real.slice(0, 2)) * 60 + Number(real.slice(3)) + 5) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  valor(v: unknown, campo = ''): unknown {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      if (campo === 'sexo' && (v === 'M' || v === 'F')) return this.pessoas++ % 2 ? 'M' : 'F';
      if (FECHADOS[campo]?.test(v)) return v;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return this.data(v);
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return this.hora(v);
      return this.texto(v);
    }
    if (typeof v === 'number') {
      if (NUMEROS_QUE_FICAM.has(campo) || v === 0) return v;
      if (!Number.isInteger(v)) return v < 0 ? -1.5 : 1.5;
      return v < 0 ? -1 : v > 60 ? 61 : 2; // fora do limite das regras (0 a 60) continua fora
    }
    if (Array.isArray(v)) return v.map(x => this.valor(x, campo));
    if (typeof v === 'object' && v !== undefined) {
      if (typeof (v as { toDate?: unknown }).toDate === 'function') return { [CARIMBO]: true };
      if (Object.getPrototypeOf(v) !== Object.prototype) throw new Error(`Tipo do banco que este script não conhece no campo "${campo}".`);
      // Lista de mapas guarda o nome do campo só para as chaves: dentro do mapa cada campo tem o próprio nome.
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [CHAVE_E_ID.has(campo) ? this.texto(k) : k, this.valor(x, k)]));
    }
    throw new Error(`Tipo que este script não conhece no campo "${campo}".`);
  }

  /** Em que campos sobrou um texto real, ou nada. Compara com cada valor e cada chave trocada; devolve só o nome do campo. */
  sobras(saida: unknown): string[] {
    const reais = [...this.trocas.keys()];
    const longos = reais.filter(r => r.length >= 5);
    const onde = new Set<string>();
    const conferir = (texto: string, campo: string) => { if (this.trocas.has(texto) || longos.some(r => texto.includes(r))) onde.add(campo); };
    const andar = (v: unknown, campo: string): void => {
      // M ou F já foi trocado e pode ser igual ao código de um turno ("M", de Manhã): não é sobra.
      if (typeof v === 'string') { if (!FECHADOS[campo]?.test(v) && !(campo === 'sexo' && /^[MF]$/.test(v))) conferir(v, campo); return; }
      if (Array.isArray(v)) { v.forEach(x => andar(x, campo)); return; }
      if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (CHAVE_E_ID.has(campo)) conferir(k, campo); andar(x, k); });
    };
    andar(saida, '');
    return [...onde].sort();
  }
}

export type FormaDaLoja = {
  config: Record<string, unknown> | null;
  colaboradores: Record<string, Record<string, unknown>>;
  semanas: Record<string, { semana: Record<string, unknown>; linhas: Record<string, Record<string, unknown>> }>;
};
