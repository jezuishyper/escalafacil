// Código curto do turno (até 3 letras ou números, único na loja): aparece nos quadradinhos da escala
// e serve para achar o turno na planilha. É separado do nome, então dois turnos podem começar com a mesma letra.
import type { Turno } from '@escalafacil/tipos';

export const CODIGO_MAX = 3;

/** Só letras e números, sem acento, em maiúsculas, até 3. */
export const normalizarCodigo = (v: string): string =>
  v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODIGO_MAX);

const palavras = (nome: string): string[] =>
  nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);

/**
 * Sugestão de código a partir do nome, fora dos códigos já usados na loja:
 * o nome inteiro se couber (ex.: "T1"), a 1ª letra, as iniciais (ex.: "Tarde longa" → "TL") e, por fim, letra + número.
 */
export function sugerirCodigo(nome: string, usados: string[]): string {
  const p = palavras(nome);
  const primeira = p[0]?.[0];
  if (!primeira) return '';
  const ocupados = new Set(usados.map(normalizarCodigo));
  const inteiro = p.join('');
  const candidatos = [
    ...(inteiro.length <= CODIGO_MAX ? [inteiro] : []),
    primeira,
    p.length > 1 ? p.slice(0, CODIGO_MAX).map(x => x[0]).join('') : '',
    ...Array.from({ length: 98 }, (_, i) => `${primeira}${i + 2}`),
  ];
  return candidatos.find(c => c && !ocupados.has(c)) ?? '';
}

/**
 * Código depois de mudar o nome: enquanto a pessoa não mexeu no código (vazio ou igual à sugestão do nome
 * antigo), ele acompanha o nome; depois de editado à mão, fica como está.
 */
export function codigoAoMudarNome(t: Pick<Turno, 'nome' | 'codigo'>, novoNome: string, outros: string[]): string {
  const automatico = !t.codigo || normalizarCodigo(t.codigo) === sugerirCodigo(t.nome, outros);
  return automatico ? sugerirCodigo(novoNome, outros) : t.codigo;
}

/** Problemas dos códigos antes de salvar: vazio, fora do formato ou repetido na loja. */
export function conferirCodigos(turnos: Pick<Turno, 'nome' | 'codigo'>[]): string[] {
  const p: string[] = [];
  const rotulo = (t: Pick<Turno, 'nome'>, i: number) => (t.nome.trim() ? `Turno ${t.nome.trim()}` : `Turno ${i + 1}`);
  turnos.forEach((t, i) => {
    const c = t.codigo.trim();
    if (!c) p.push(`${rotulo(t, i)}: preencha o código (até 3 letras ou números).`);
    else if (normalizarCodigo(c) !== c.toUpperCase()) p.push(`${rotulo(t, i)}: o código "${c}" deve ter até 3 letras ou números, sem espaço nem acento.`);
  });
  const vistos = new Map<string, string>();
  turnos.forEach((t, i) => {
    const c = normalizarCodigo(t.codigo);
    if (!c) return;
    const antes = vistos.get(c);
    const nome = t.nome.trim() || `${i + 1}`;
    if (antes) p.push(`Os turnos ${antes} e ${nome} têm o mesmo código "${c}": mude o código de um deles.`);
    else vistos.set(c, nome);
  });
  return p;
}
