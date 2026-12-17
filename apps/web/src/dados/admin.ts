// Chamadas do painel do admin da plataforma. O admin não lê o banco direto (as regras não deixam):
// tudo vem das funções, só com números agregados, status e dados da empresa e do dono.
import type { AcaoDoAdmin, CodigosDeRecuperacao, EmpresaNaLista, FichaDaEmpresa, SaudeDasFuncoes, VisaoGeralDaPlataforma } from '@escalafacil/tipos';
import { httpsCallable } from 'firebase/functions';
import { fb } from './firebase.js';

const chamar = async <S>(nome: string, dados: object = {}): Promise<S> => (await httpsCallable<object, S>(fb().funcoes, nome)(dados)).data;

export const lerVisaoGeral = () => chamar<VisaoGeralDaPlataforma>('adminVisaoGeral');
export const lerEmpresas = () => chamar<{ empresas: EmpresaNaLista[]; planos: Record<string, string> }>('adminEmpresas');
export const lerFicha = (org: string) => chamar<FichaDaEmpresa>('adminFicha', { org });
export const lerSaude = () => chamar<SaudeDasFuncoes>('adminSaude');
export const lerCodigos = () => chamar<CodigosDeRecuperacao>('adminCodigos');
/** Troca todos os códigos por 10 novos; os códigos só vêm nesta resposta. */
export const gerarCodigos = () => chamar<CodigosDeRecuperacao>('adminCodigos', { gerar: true });

export type ResultadoDaAcao = { ficha: FichaDaEmpresa; link?: string; enviadoPara?: string };
export const executarAcao = (org: string, acao: AcaoDoAdmin, motivo: string, extra: { percentual?: number; ate?: string; plano?: string } = {}) =>
  chamar<ResultadoDaAcao>('adminAcao', { org, acao, motivo, ...extra });
