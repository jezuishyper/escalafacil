// De onde o sistema começa a contar domingos, dias seguidos e folgas: a primeira semana publicada da loja.
// Rascunho de antes dela não conta para as outras semanas (Jezuis, 29/12/2026). Funções puras; quem aplica é o motor.
import type { Linhas } from '@escalafacil/motor';
import type { Semana } from '@escalafacil/tipos';

/** Publicada agora ou já publicada um dia: reabrir sobe a versão, e a semana continua contando. */
export const foiPublicada = (s: Pick<Semana, 'status' | 'versao'> | null | undefined): boolean =>
  !!s && (s.status === 'publicada' || s.versao > 1);

const maisAntiga = (xs: string[]): string | undefined => [...xs].sort()[0];

/**
 * A primeira semana publicada, para as semanas lidas em volta da que está na tela. Só busca a publicação mais
 * antiga (documento grande) quando ela muda a conta: nenhuma publicada por perto, ou rascunho antes da mais antiga
 * por perto. `buscar` devolve undefined quando não dá para saber (sem internet).
 */
export async function primeiraPublicadaDaLoja(
  linhas: Map<string, Linhas>, publicadas: string[], buscar: () => Promise<string | null | undefined>,
): Promise<string | null | undefined> {
  const perto = maisAntiga(publicadas);
  if (perto && ![...linhas].some(([s, l]) => s < perto && Object.keys(l).length)) return perto;
  const achada = await buscar();
  if (achada === undefined) return undefined;
  return maisAntiga([achada, perto].filter((x): x is string => !!x)) ?? null;
}

/** Com a semana da tela na conta: publicada com a tela aberta, ela já pode ser a primeira. */
export function comEstaSemana(primeira: string | null | undefined, segunda: string, semana: Pick<Semana, 'status' | 'versao'> | null): string | null | undefined {
  if (primeira === undefined || !foiPublicada(semana)) return primeira;
  return primeira !== null && primeira < segunda ? primeira : segunda;
}
