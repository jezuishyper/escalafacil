// O que a tela Loja grava ao salvar a configuração. Função pura (a data de hoje entra como parâmetro).
import type { ConfigLoja } from '@escalafacil/tipos';

const copiar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * Configuração a gravar, a partir da que está salva (`antes`) e da que a pessoa editou (`rascunho`).
 * - Horário, turnos ou modo mudaram: a versão anterior entra no histórico, valendo até ontem
 *   (as semanas que já passaram não mudam). Guarda as 20 últimas.
 * - Turno tirado vai para os arquivados: as escalas antigas continuam com o nome e o horário dele.
 */
export function configParaSalvar(antes: ConfigLoja, rascunho: ConfigLoja, hoje: string): ConfigLoja {
  const nova = copiar(rascunho);
  if (JSON.stringify([antes.dias, antes.turnos, antes.modo]) !== JSON.stringify([nova.dias, nova.turnos, nova.modo])) {
    nova.historico = [...antes.historico.filter(v => v.ate < hoje), { ate: hoje, dias: antes.dias, turnos: antes.turnos, modo: antes.modo }].slice(-20);
  }
  const tirados = antes.turnos.filter(t => !nova.turnos.some(x => x.id === t.id));
  nova.turnosArquivados = [...nova.turnosArquivados.filter(t => !nova.turnos.some(x => x.id === t.id) && !tirados.some(x => x.id === t.id)), ...tirados].slice(-30);
  return nova;
}
