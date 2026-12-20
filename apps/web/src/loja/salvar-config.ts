// O que a tela Loja grava ao salvar a configuração. Função pura (a data de hoje entra como parâmetro).
import type { ConfigLoja } from '@escalafacil/tipos';
import { semVazios } from '../dados/campos.js';

const copiar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Os campos que o banco aceita na configuração (firestore.rules, config/atual). Um teste confere as duas listas. */
export const CAMPOS_DA_CONFIG = [
  'dias', 'turnos', 'modo', 'setores', 'feriados', 'turnosArquivados',
  'pacoteRegras', 'anteciparFase40h', 'convencao', 'historico', 'datasEspeciais',
] as const satisfies readonly (keyof ConfigLoja)[];
// Se um campo novo entrar em ConfigLoja sem entrar na lista (e nas regras), isto deixa de compilar.
type Faltando = Exclude<keyof ConfigLoja, (typeof CAMPOS_DA_CONFIG)[number]>;
const _listaCompleta: [Faltando] extends [never] ? true : Faltando = true;
void _listaCompleta;

/**
 * A configuração como vai para o banco: campo por campo, nunca o documento lido espalhado. Um campo
 * antigo que ainda esteja no banco (ou qualquer outro fora da lista das regras) fica de fora, em vez
 * de fazer o banco recusar a gravação inteira.
 */
export function configParaGravar(c: ConfigLoja): ConfigLoja {
  return semVazios<ConfigLoja>({
    dias: c.dias,
    turnos: c.turnos,
    modo: c.modo,
    setores: c.setores,
    feriados: c.feriados,
    turnosArquivados: c.turnosArquivados,
    pacoteRegras: c.pacoteRegras,
    anteciparFase40h: c.anteciparFase40h,
    convencao: c.convencao,
    historico: c.historico,
    // Sem datas especiais, o campo não vai (a configuração fica como antes).
    datasEspeciais: Array.isArray(c.datasEspeciais) && c.datasEspeciais.length ? c.datasEspeciais : undefined,
  });
}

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
