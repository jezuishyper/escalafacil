// Montar a gravação campo por campo: nunca espalhar o documento lido (`...doc`). O que vem do banco
// pela tela traz o id e pode trazer campos antigos, e as regras recusam a gravação inteira se houver
// um campo fora da lista delas (keys().hasOnly).

/**
 * Todos os campos do tipo, os opcionais também (com undefined quando não há valor). Quem monta a
 * gravação com este tipo escreve cada campo, um por um: se o tipo ganhar um campo, a montagem deixa
 * de compilar até o campo entrar nela (e nas regras do banco).
 */
export type TodosOsCampos<T> = { [K in keyof T]-?: T[K] | undefined };

/** Tira os campos sem valor (o Firestore recusa undefined). */
export function semVazios<T>(campos: TodosOsCampos<T>): T {
  return Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined)) as T;
}
