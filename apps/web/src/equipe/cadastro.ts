// O cadastro que a tela Equipe grava (adicionar, editar e desligar). Função pura.
// Monta o objeto campo por campo, com a mesma lista que firestore.rules aceita em colaboradorValido
// (keys().hasOnly). Nunca espalha o documento lido: o que vem do banco pela tela traz o id e pode
// trazer outros campos, e qualquer campo fora da lista faz o banco recusar a gravação inteira.
import type { Colaborador, Sexo, TipoColaborador } from '@escalafacil/tipos';
import { historicoParaGravar, type DomingosAntes } from './domingos-antes.js';

/** Os campos que o banco aceita no cadastro (firestore.rules, colaboradorValido). Um teste confere as duas listas. */
export const CAMPOS_DO_CADASTRO = [
  'nome', 'funcao', 'setor', 'turnoPadrao', 'sexo', 'consentimentoWhatsApp',
  'ativo', 'historicoLojas', 'diasSeguidosAntes', 'domingosSeguidosAntes', 'semanaDoHistorico', 'tipo',
] as const satisfies readonly (keyof Colaborador)[];
// Se um campo novo entrar em Colaborador sem entrar na lista (e nas regras), isto deixa de compilar.
type Faltando = Exclude<keyof Colaborador, (typeof CAMPOS_DO_CADASTRO)[number]>;
const _listaCompleta: [Faltando] extends [never] ? true : Faltando = true;
void _listaCompleta;

/** O que a pessoa preencheu no formulário (sem CPF nem celular, que vão para Documentos). */
export type CamposDoFormulario = {
  nome: string;
  funcao: string;
  setor: string;
  turnoPadrao: string;
  sexo: Sexo;
  consentimentoWhatsApp: boolean;
  /** Fixa (padrão) ou folguista (autônomo, contrato por dia: setor e turno preferidos, opcionais). */
  tipo: TipoColaborador;
} & DomingosAntes;

/**
 * Cadastro a gravar. `antes` é a pessoa como a tela leu (ou undefined, se é nova); dele só saem os
 * campos que o formulário não mostra (histórico de lojas e dias seguidos) ou que ele não mudou.
 * `ativo`: false = desligar; sem valor, fica como estava (pessoa nova entra ativa).
 * `temTelefone`: a autorização de WhatsApp só vale com celular.
 */
export function cadastroParaGravar(
  antes: Colaborador | undefined, f: CamposDoFormulario, opcoes: { ativo?: boolean; temTelefone: boolean },
): Colaborador {
  const c: Colaborador = {
    nome: f.nome.trim().replace(/\s+/g, ' '),
    funcao: f.funcao.trim(),
    setor: f.setor,
    turnoPadrao: f.turnoPadrao,
    sexo: f.sexo,
    consentimentoWhatsApp: f.consentimentoWhatsApp && opcoes.temTelefone,
    ativo: opcoes.ativo ?? antes?.ativo ?? true,
    historicoLojas: antes?.historicoLojas ?? [],
    tipo: f.tipo,
  };
  const h = historicoParaGravar(antes, f);
  if (h.diasSeguidosAntes !== undefined) c.diasSeguidosAntes = h.diasSeguidosAntes;
  if (h.domingosSeguidosAntes !== undefined) c.domingosSeguidosAntes = h.domingosSeguidosAntes;
  if (h.semanaDoHistorico !== undefined) c.semanaDoHistorico = h.semanaDoHistorico;
  return c;
}
