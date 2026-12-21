// Folguista escalado pelo painel do dia (fora da falta): em que setor ele trabalha, para contar no mínimo certo.
// Só o "Escalar" da falta gravava o setor do dia; pelo painel, sem setor preferido, o dia não contava em nenhum setor.

/**
 * O setor do dia do folguista: o que a pessoa escolheu no painel, senão o que o dia já tem, senão o preferido
 * do cadastro. Setor que não existe mais na loja não vale. Vazio = a tela tem de perguntar antes de escalar.
 */
export function setorParaEscalar(o: { escolhido?: string | undefined; doDia?: string | undefined; preferido?: string | undefined; setores: string[] }): string {
  return [o.escolhido, o.doDia, o.preferido].find(id => !!id && o.setores.includes(id)) ?? '';
}
