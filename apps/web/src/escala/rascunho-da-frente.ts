// O rascunho da semana seguinte não trava a que está na tela (o motor não o conta para trás). Para ninguém ser pego de
// surpresa, a tela diz quem vai precisar de ajuste lá na frente por causa da semana de agora. Pura: nada é gravado.
import { validarSemana, type EntradaMotor } from '@escalafacil/motor';

const bloqueios = (e: EntradaMotor) => validarSemana(e).problemas.filter(p => p.gravidade === 'bloqueia');

/** `seguinte`: a entrada da semana seguinte, já com a semana da tela como a anterior. Devolve os ids de quem passa da regra por causa dela. */
export function quemPrecisaDeAjuste(seguinte: EntradaMotor): string[] {
  if (!Object.keys(seguinte.semana).length) return [];
  const agora = bloqueios(seguinte);
  if (!agora.length) return [];
  // O que o rascunho já teria sozinho não é por causa desta semana.
  const sozinha = new Set(bloqueios({ ...seguinte, semanaAnterior: {}, maisSemanasAnteriores: [] }).map(p => `${p.colaboradorId}|${p.chave}`));
  return [...new Set(agora.filter(p => !sozinha.has(`${p.colaboradorId}|${p.chave}`)).map(p => p.colaboradorId))];
}
