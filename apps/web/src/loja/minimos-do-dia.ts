// Mínimos de setor em dias atípicos (tela Loja): por dia da semana (Setor.minimoPorDia) e por data
// especial (ConfigLoja.datasEspeciais). Prioridade no motor: data especial > dia da semana > mínimo normal.
// Campo em branco = segue a regra normal; sem nada preenchido, os campos somem (a configuração fica como antes).
import type { DiaSigla } from '@escalafacil/motor';
import type { ConfigLoja, DataEspecial, Setor } from '@escalafacil/tipos';

export const MAX_DATAS_ESPECIAIS = 60;
export const MAX_MINIMO = 50;
/** Na ordem da tela e da planilha: a semana começa no domingo. */
export const SIGLAS: readonly DiaSigla[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
export const ROTULOS_DOS_DIAS: Record<DiaSigla, string> = { seg: 'Seg', ter: 'Ter', qua: 'Qua', qui: 'Qui', sex: 'Sex', sab: 'Sáb', dom: 'Dom' };
const NOMES_DOS_DIAS: Record<DiaSigla, string> = { seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado', dom: 'domingo' };

/** Texto do campo → número (vazio ou inválido = sem valor). O valor fora de 0 a 50 fica, para a conferência apontar. */
function numero(texto: string): number | undefined {
  const t = texto.trim();
  if (!t) return undefined;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

/** Muda o mínimo do setor num dia da semana. Em branco tira; sem nenhum dia, o campo sai do setor. */
export function mudarMinimoDoDia(setor: Setor, sigla: DiaSigla, texto: string): void {
  const n = numero(texto);
  const atual: unknown = setor.minimoPorDia;
  const outros = Object.entries(atual && typeof atual === 'object' && !Array.isArray(atual) ? atual : {}).filter(([d]) => d !== sigla);
  const dias = Object.fromEntries(n === undefined ? outros : [...outros, [sigla, n]]) as Partial<Record<DiaSigla, number>>;
  if (Object.keys(dias).length) setor.minimoPorDia = dias;
  else delete setor.minimoPorDia;
}

export const novaDataEspecial = (): DataEspecial => ({ data: '', nome: '', minimos: {} });

/** As datas especiais da configuração como lista (as regras do banco não conferem o formato; fora dele, nenhuma). */
export const datasDaConfig = (c: Pick<ConfigLoja, 'datasEspeciais'> | null | undefined): DataEspecial[] =>
  (Array.isArray(c?.datasEspeciais) ? c.datasEspeciais : []).filter(x => !!x && typeof x === 'object' && typeof x.data === 'string' && !!x.minimos && typeof x.minimos === 'object');

/** Muda o mínimo de um setor numa data especial (em branco = o setor segue a regra normal). */
export function mudarMinimoDaData(data: DataEspecial, setorId: string, texto: string): void {
  const n = numero(texto);
  const outros = Object.entries(data.minimos).filter(([id]) => id !== setorId);
  data.minimos = Object.fromEntries(n === undefined ? outros : [...outros, [setorId, n]]);
}

/** Tira um setor das datas especiais (ao tirar o setor da loja). */
export function tirarSetorDasDatas(c: ConfigLoja, setorId: string): void {
  datasDaConfig(c).forEach(x => { if (setorId in x.minimos) mudarMinimoDaData(x, setorId, ''); });
}

/** Sem datas especiais, o campo sai (a configuração fica como antes). */
export function arrumarDatasEspeciais(c: ConfigLoja): void {
  if (c.datasEspeciais && !datasDaConfig(c).length) delete c.datasEspeciais;
}

const valido = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_MINIMO;
const dataValida = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

/** O que está errado nos mínimos do dia e nas datas especiais (mensagens para a tela). */
export function conferirMinimosDoDia(c: ConfigLoja): string[] {
  const p: string[] = [];
  c.setores.forEach((x, i) => {
    for (const sigla of SIGLAS) {
      const n = x.minimoPorDia?.[sigla];
      if (n !== undefined && !valido(n)) p.push(`Setor ${x.nome || i + 1}, ${NOMES_DOS_DIAS[sigla]}: mínimo entre 0 e ${MAX_MINIMO} pessoas (ou em branco).`);
    }
  });
  const datas = datasDaConfig(c);
  if (datas.length > MAX_DATAS_ESPECIAIS) p.push(`No máximo ${MAX_DATAS_ESPECIAIS} datas especiais. Tire as que já passaram.`);
  const vistas = new Set<string>();
  datas.forEach((x, i) => {
    const qual = x.nome.trim() || (x.data ? x.data.split('-').reverse().join('/') : `${i + 1}`);
    if (!dataValida(x.data)) p.push(`Data especial ${qual}: escolha a data.`);
    else if (vistas.has(x.data)) p.push(`Data especial ${qual}: a data ${x.data.split('-').reverse().join('/')} já tem outra data especial.`);
    vistas.add(x.data);
    if (!x.nome.trim()) p.push(`Data especial ${qual}: escreva o nome (ex.: Véspera de Natal).`);
    if (x.nome.length > 60) p.push(`Data especial ${qual}: nome com até 60 letras.`);
    Object.entries(x.minimos).forEach(([setorId, n]) => {
      if (!valido(n)) p.push(`Data especial ${qual}, ${c.setores.find(s => s.id === setorId)?.nome ?? 'setor'}: mínimo entre 0 e ${MAX_MINIMO} pessoas (ou em branco).`);
    });
  });
  return p;
}

/** Resumo curto do mínimo por dia da semana (ex.: "Sáb 3 · Ter 0"); vazio quando não há. */
export const resumoDosDias = (x: Setor): string =>
  SIGLAS.filter(d => x.minimoPorDia?.[d] !== undefined).map(d => `${ROTULOS_DOS_DIAS[d]} ${x.minimoPorDia?.[d]}`).join(' · ');
