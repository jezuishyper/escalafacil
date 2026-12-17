// O que gravar quando a escala muda: uma linha por pessoa e semana, com a versão vista.
// Função pura: a tela decide quando gravar; aqui só se monta o que vai para o banco.
import type { Celula } from '@escalafacil/motor';
import type { LinhaDaSemana } from '@escalafacil/tipos';

export type Gravacao = {
  semana: string;
  colab: string;
  dias: Celula[];
  ausencias: LinhaDaSemana['ausencias'];
  /** Versão da linha que estava na tela (0 se a linha não existia). */
  versaoVista: number;
};

/**
 * Gravações da correção de uma pessoa: a semana da tela e, se o motor mexeu nela, a seguinte.
 * `atual` e `seguinte` são as linhas como estão no banco agora.
 */
export function gravacoesDaCorrecao(
  colab: string, segunda: string, semanaSeguinte: string,
  atual: LinhaDaSemana | undefined, seguinte: LinhaDaSemana | undefined,
  correcao: { semana: Celula[]; semanaSeguinte?: Celula[] },
): Gravacao[] {
  const lista: Gravacao[] = [linhaNova(segunda, colab, correcao.semana, atual)];
  if (correcao.semanaSeguinte) lista.push(linhaNova(semanaSeguinte, colab, correcao.semanaSeguinte, seguinte));
  return lista;
}

/**
 * Nova versão da linha: guarda as ausências que continuam sendo ausência nos dias novos.
 * Dia de férias não é gravado na linha (vem da caixa Férias): fica o que estava escalado antes,
 * para a escala voltar se as férias forem canceladas.
 */
export function linhaNova(semana: string, colab: string, novos: Celula[], antes: LinhaDaSemana | undefined): Gravacao {
  const dias = novos.map((c, d): Celula => (c.ferias ? antes?.dias[d] ?? { tipo: 'FOLGA', turnoId: '' } : c));
  return {
    semana, colab, dias,
    ausencias: (antes?.ausencias ?? []).filter(a => dias[a.dia]?.tipo === 'AUSENCIA'),
    versaoVista: antes?.versao ?? 0,
  };
}

/**
 * Mudança de uma pessoa, com a espera de criar a semana no meio. `vista` é lida ANTES da espera: a
 * versão vista é a da tela em que a pessoa tocou. Lida depois, a mudança que outra pessoa fez nesse
 * meio tempo passaria por vista e seria apagada sem aviso.
 */
export async function mudancaDaPessoa(
  semana: string, colab: string, novos: Celula[], vista: () => LinhaDaSemana | undefined, preparar: () => Promise<boolean>,
): Promise<Gravacao | null> {
  const g = linhaNova(semana, colab, novos, vista());
  return await preparar() ? g : null;
}
