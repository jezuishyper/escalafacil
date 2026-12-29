// CPF repetido na loja: quem confere é o servidor, porque o gerente de turno só lê os documentos das pessoas dele.
import { cpfValido, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '@escalafacil/motor';
import type { ConsultasDeCpf } from '@escalafacil/tipos';
import { erro, exigirPapel, exigirTexto, hojeNoFuso, turnosDoGerente, type Contexto } from './comum.js';

/** Consultas por pessoa que pergunta, por empresa e por dia: sobra para cadastrar uma loja grande e trava quem testa CPFs em série. */
export const CONSULTAS_DE_CPF_POR_DIA = 100;

/** Conta mais uma consulta de hoje, ou recusa quando passa do limite (o mesmo mecanismo dos convites, em membros.ts). */
async function contarConsulta(ctx: Contexto, org: string, uid: string): Promise<void> {
  // Caixa própria, que só o servidor lê e grava: no acesso da pessoa, cada consulta redesenharia a tela dela.
  const ref = ctx.db.doc(`orgs/${org}/consultasCpf/${uid}`);
  const dia = hojeNoFuso(ctx.agora);
  await ctx.db.runTransaction(async tx => {
    const c = (await tx.get(ref)).data() as ConsultasDeCpf | undefined;
    const quantos = c?.dia === dia ? c.quantos : 0;
    if (quantos >= CONSULTAS_DE_CPF_POR_DIA) throw erro('resource-exhausted', `Você já conferiu ${CONSULTAS_DE_CPF_POR_DIA} CPFs hoje. Tente de novo amanhã.`);
    tx.set(ref, { dia, quantos: quantos + 1 } satisfies ConsultasDeCpf);
  });
}

/**
 * Diz só se o CPF já está no cadastro de outra pessoa da loja (também das desligadas). Nunca devolve de quem é, nem
 * o CPF. `colaboradorId` = a pessoa que está sendo editada, que não conta. O gerente de turno só informa pessoa do
 * turno dele: com a de outro turno, a resposta mudaria de "repetido" para "livre" e contaria de quem é o CPF.
 */
export async function conferirCpf(ctx: Contexto, dados: { org?: unknown; loja?: unknown; cpf?: unknown; colaboradorId?: unknown }): Promise<{ repetido: boolean }> {
  const org = exigirTexto(dados.org, 'a empresa');
  const loja = exigirTexto(dados.loja, 'a loja');
  const membro = await exigirPapel(ctx, org, ['dono', 'gerente'], loja);
  const meus = turnosDoGerente(membro, loja);
  const cpf = normalizarCpf(exigirTexto(dados.cpf, 'o CPF', 20));
  if (!cpfValido(cpf)) throw erro('invalid-argument', MENSAGEM_CPF_INVALIDO);
  const L = ctx.db.doc(`orgs/${org}/lojas/${loja}`);
  const id = dados.colaboradorId === undefined ? '' : exigirTexto(dados.colaboradorId, 'a pessoa');
  if (id && meus && !meus.includes(String((await L.collection('colaboradores').doc(id).get()).get('turnoPadrao') ?? ''))) {
    throw erro('permission-denied', 'Você cuida só de alguns turnos desta loja, e esta pessoa é de outro.');
  }
  // Só conta a pergunta que vai ter resposta.
  await contarConsulta(ctx, org, membro.uid);
  // Basta achar dois: um pode ser a própria pessoa.
  const iguais = await L.collection('documentos').where('cpf', '==', cpf).limit(2).get();
  return { repetido: iguais.docs.some(d => d.id !== id) };
}
