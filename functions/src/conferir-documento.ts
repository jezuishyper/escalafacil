// CPF repetido na loja: quem confere é o servidor, porque o gerente de turno só lê os documentos das pessoas dele.
import { cpfValido, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '@escalafacil/motor';
import { erro, exigirPapel, exigirTexto, turnosDoGerente, type Contexto } from './comum.js';

/**
 * Diz só se o CPF já está no cadastro de outra pessoa da loja (também das desligadas). Nunca devolve de quem é, nem
 * o CPF. `colaboradorId` = a pessoa que está sendo editada, que não conta. O gerente de turno só informa pessoa do
 * turno dele: com a de outro turno, a resposta mudaria de "repetido" para "livre" e contaria de quem é o CPF.
 */
export async function conferirCpf(ctx: Contexto, dados: { org?: unknown; loja?: unknown; cpf?: unknown; colaboradorId?: unknown }): Promise<{ repetido: boolean }> {
  const org = exigirTexto(dados.org, 'a empresa');
  const loja = exigirTexto(dados.loja, 'a loja');
  const meus = turnosDoGerente(await exigirPapel(ctx, org, ['dono', 'gerente'], loja), loja);
  const cpf = normalizarCpf(exigirTexto(dados.cpf, 'o CPF', 20));
  if (!cpfValido(cpf)) throw erro('invalid-argument', MENSAGEM_CPF_INVALIDO);
  const L = ctx.db.doc(`orgs/${org}/lojas/${loja}`);
  const id = dados.colaboradorId === undefined ? '' : exigirTexto(dados.colaboradorId, 'a pessoa');
  if (id && meus && !meus.includes(String((await L.collection('colaboradores').doc(id).get()).get('turnoPadrao') ?? ''))) {
    throw erro('permission-denied', 'Você cuida só de alguns turnos desta loja, e esta pessoa é de outro.');
  }
  // Basta achar dois: um pode ser a própria pessoa.
  const iguais = await L.collection('documentos').where('cpf', '==', cpf).limit(2).get();
  return { repetido: iguais.docs.some(d => d.id !== id) };
}
