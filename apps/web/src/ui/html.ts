// Peças de HTML: escape, logo e ícones do legado, datas em português.
import { NOMES_DIAS_COMPLETOS, somarDias } from '@escalafacil/motor';

const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapa qualquer texto antes de pôr no HTML (nome de pessoa, de loja, mensagem do servidor...). */
export const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, c => ENTIDADES[c] ?? c);
/** Atributo HTML só quando a condição vale. */
export const se = (cond: unknown, texto: string): string => (cond ? texto : '');

// Sete barras: cinco dias de trabalho, dois de folga.
export const LOGO = '<svg width="34" height="22" viewBox="0 0 34 22" aria-hidden="true"><rect x="0" y="0" width="3.6" height="22" rx="1.8" fill="currentColor"/><rect x="5" y="0" width="3.6" height="22" rx="1.8" fill="currentColor"/><rect x="10" y="0" width="3.6" height="22" rx="1.8" fill="currentColor"/><rect x="15" y="0" width="3.6" height="22" rx="1.8" fill="currentColor"/><rect x="20" y="0" width="3.6" height="22" rx="1.8" fill="currentColor"/><rect x="25" y="12" width="3.6" height="10" rx="1.8" fill="#8EEB5B"/><rect x="30" y="12" width="3.6" height="10" rx="1.8" fill="#8EEB5B"/></svg>';

const traco = (d: string, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONE = {
  escala: traco('<rect x="2.5" y="4" width="15" height="13.5" rx="3"/><path d="M2.5 8.5h15M6.5 2v3.5M13.5 2v3.5"/>'),
  equipe: traco('<circle cx="7.5" cy="6.5" r="3"/><path d="M1.8 17c.4-3.2 2.7-5 5.7-5s5.3 1.8 5.7 5M13 3.8a3 3 0 0 1 0 5.4M15.2 12.5c1.7.8 2.7 2.3 3 4.5"/>'),
  ajustes: traco('<path d="M3 6h7M14 6h3M3 14h3M10 14h7"/><circle cx="12" cy="6" r="2"/><circle cx="8" cy="14" r="2"/>'),
  ok: traco('<circle cx="10" cy="10" r="8.5"/><path d="m6.3 10.3 2.6 2.6 4.9-5.4"/>', 24),
  alerta: traco('<circle cx="10" cy="10" r="8.5"/><path d="M10 5.8v5M10 13.9v.1"/>', 24),
  anterior: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3 5 9l6 6"/></svg>',
  proxima: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 3 6 6-6 6"/></svg>',
  fechar: '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l10 10M14 4 4 14"/></svg>',
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const partes = (iso: string) => ({ a: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });

/** "14 a 20 de dezembro" (com o ano quando não é o de hoje). */
export function nomeDaSemana(segunda: string, hoje: string): string {
  const a = partes(segunda);
  const b = partes(somarDias(segunda, 6));
  const ano = b.a === partes(hoje).a ? '' : ` de ${b.a}`;
  const inicio = a.m === b.m ? `${a.d}` : `${a.d} de ${MESES[a.m] ?? ''}`;
  return `${inicio} a ${b.d} de ${MESES[b.m] ?? ''}${ano}`;
}
/** "na segunda" / "no sábado". */
export const noDia = (d: number): string => `${d > 4 ? 'no' : 'na'} ${(NOMES_DIAS_COMPLETOS[d] ?? '').toLowerCase()}`;
/** "16/12" */
export const diaMes = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Data e hora de um carimbo do Firestore, em português. */
export function quando(c: unknown): string {
  const t = c as { toDate?: () => Date } | null;
  const d = t?.toDate?.();
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'agora';
}

/** Estados de tela padrão: carregando, vazio e erro (regra 8 do CLAUDE.md). */
export const carregando = (texto = 'Carregando...'): string =>
  `<div class="card pad" role="status" aria-live="polite"><p class="muted">${esc(texto)}</p></div>`;
export const vazio = (titulo: string, texto: string, botao = ''): string =>
  `<div class="card pad stack blank"><h2>${esc(titulo)}</h2><p class="text">${esc(texto)}</p>${botao}</div>`;
export const falhou = (texto: string, acao = 'recarregar'): string =>
  `<div class="alert between" role="alert"><span>${esc(texto)}</span><button type="button" class="btn clear" data-acao="${acao}">Tentar de novo</button></div>`;
