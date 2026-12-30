// Peças de HTML: escape, logo e ícones do legado, datas em português.
import { somarDias } from '@escalafacil/motor';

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
  troca: traco('<path d="M3 7h11l-3-3M17 13H6l3 3"/>'),
  relogio: traco('<circle cx="10" cy="10" r="7.5"/><path d="M10 6v4.2l2.8 1.8"/>'),
  predio: traco('<path d="M3.5 17.5V4.5A1.5 1.5 0 0 1 5 3h6.5A1.5 1.5 0 0 1 13 4.5v13M13 8.5h2.5A1.5 1.5 0 0 1 17 10v7.5M2 17.5h16M6.5 6.5h3M6.5 10h3M6.5 13.5h3"/>'),
  mais: traco('<circle cx="4" cy="10" r="1.2"/><circle cx="10" cy="10" r="1.2"/><circle cx="16" cy="10" r="1.2"/>'),
  abrir: '<svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1.5 1.5 4.5 4.5 4.5-4.5"/></svg>',
  busca: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="6"/><path d="m14 14 4 4"/></svg>',
  enviar: traco('<path d="M10 3v9M6.5 6.5 10 3l3.5 3.5M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11"/>', 20),
  seguir: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1.5 1.5 5 5.5-5 5.5"/></svg>',
};

/** Iniciais para a bolinha da conta: "Dono do Piloto" vira "DP". */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(p => p.length > 2 || /^[A-ZÀ-Ú]/.test(p));
  const letras = (partes.length > 1 ? [partes[0], partes[partes.length - 1]] : partes).map(p => p?.[0] ?? '');
  return letras.join('').toUpperCase() || '?';
}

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
/** "28/12 a 3/1": o título da semana no celular. O ano entra só quando a semana inteira é de outro ano. */
export function semanaCurta(segunda: string, hoje: string): string {
  const a = partes(segunda);
  const b = partes(somarDias(segunda, 6));
  const outroAno = a.a !== partes(hoje).a && b.a !== partes(hoje).a;
  return `${a.d}/${a.m + 1} a ${b.d}/${b.m + 1}${outroAno ? `/${b.a}` : ''}`;
}
/** Os dias da configuração (0 = segunda ... 6 = domingo) na ordem em que a tela mostra: a semana começa no domingo. */
export const ORDEM_DOS_DIAS: readonly number[] = [6, 0, 1, 2, 3, 4, 5];
/** "16/12" */
export const diaMes = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Data e hora de um carimbo do Firestore, em português. */
export function quando(c: unknown): string {
  const t = c as { toDate?: () => Date } | null;
  const d = t?.toDate?.();
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'agora';
}

/** Círculo de espera, para quando o sistema está trabalhando. */
export const ESPERA = '<svg class="espera" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="8.5" stroke="currentColor" stroke-opacity=".25" stroke-width="2.4"/><path d="M11 2.5a8.5 8.5 0 0 1 8.5 8.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

/** Carregando com o desenho da grade: linhas cinzas no lugar das pessoas e dos dias. */
export const esqueleto = (texto = 'Carregando...', linhas = 6): string =>
  `<div class="card esqueleto" role="status" aria-live="polite"><p class="muted">${esc(texto)}</p>${
    Array.from({ length: linhas }, () => `<div aria-hidden="true">${'<i></i>'.repeat(8)}</div>`).join('')}</div>`;

/** Estados de tela padrão: carregando, vazio e erro (regra 8 do CLAUDE.md). */
export const carregando = (texto = 'Carregando...'): string =>
  `<div class="card pad" role="status" aria-live="polite"><p class="muted">${esc(texto)}</p></div>`;
export const vazio = (titulo: string, texto: string, botao = ''): string =>
  `<div class="card pad stack blank"><h2>${esc(titulo)}</h2><p class="text">${esc(texto)}</p>${botao}</div>`;
export const falhou = (texto: string, acao = 'recarregar'): string =>
  `<div class="alert between" role="alert"><span>${esc(texto)}</span><button type="button" class="btn clear" data-acao="${acao}">Tentar de novo</button></div>`;
