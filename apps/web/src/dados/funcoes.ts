// Chamadas às funções do servidor (o que o navegador não pode gravar sozinho).
import type { CanalDeEnvio, HorasEmOutrasLojas, LojaParaCobrir, Membro, ModoEquipe, Papel, TipoDeEnvio } from '@escalafacil/tipos';
import { httpsCallable } from 'firebase/functions';
import { fb } from './firebase.js';

const chamar = async <E, S>(nome: string, dados: E): Promise<S> => (await httpsCallable<E, S>(fb().funcoes, nome)(dados)).data;

export type DadosNovaLoja = { nome: string; cidade: string; cidadeId?: string; uf: string; segmento: 'comercio' | 'servicos'; cnpj?: string };
export type ProblemaDoServidor = { colaboradorId?: string; dia: number; regra: string; mensagem: string };

export const criarEmpresa = (d: { nome: string; cnpjRaiz?: string; loja: DadosNovaLoja; dono: { email: string; nome: string } }) =>
  chamar<typeof d, { org: string; lojaId: string; donoUid: string; enviadoPara: string }>('criarEmpresa', d);
export const criarLoja = (org: string, loja: DadosNovaLoja) => chamar<object, { lojaId: string }>('criarLoja', { org, loja });
export const convidarMembro = (org: string, d: { email: string; nome: string; papel: Papel; lojas: string[]; turnosPorLoja?: Record<string, string[]> }) =>
  chamar<object, { uid: string; enviadoPara: string }>('convidarMembro', { org, ...d });
/** A própria pessoa aceita ou recusa o convite de uma empresa, com a conta dela. */
export const aceitarConvite = (org: string) => chamar<object, Membro>('aceitarConvite', { org });
export const recusarConvite = (org: string) => chamar<object, { recusado: true }>('recusarConvite', { org });
export const alterarAcesso = (org: string, uid: string, d: Partial<Pick<Membro, 'papel' | 'lojas' | 'turnosPorLoja' | 'ativo'>>) =>
  chamar<object, Membro>('alterarAcesso', { org, uid, ...d });
export const alterarModoEquipe = (org: string, modo: ModoEquipe) => chamar<object, { modo: ModoEquipe }>('alterarModoEquipe', { org, modo });
/** Renomeia a empresa (sem `loja`) ou uma loja. Só o dono. */
export const renomear = (org: string, nome: string, loja?: string) => chamar<object, { nome: string }>('renomear', { org, nome, ...(loja ? { loja } : {}) });
export const publicarSemana = (org: string, loja: string, semana: string) =>
  chamar<object, { publicacaoId: string; hash: string; pacote: string; alertas: number }>('publicarSemana', { org, loja, semana });
export const reabrirSemana = (org: string, loja: string, semana: string, motivo: string) =>
  chamar<object, { versao: number }>('reabrirSemana', { org, loja, semana, motivo });
/** Semana reaberta: troca os horários guardados nela pelos de hoje da loja. */
export const atualizarHorarios = (org: string, loja: string, semana: string) =>
  chamar<object, { versao: number }>('atualizarHorarios', { org, loja, semana });
export type ResultadoDasFerias = { id: string; reabertas: string[]; passadas: string[]; coberturas: string[] };
export const marcarFerias = (org: string, loja: string, d: { colaboradorId: string; inicio: string; fim: string; reabrir: boolean }) =>
  chamar<object, ResultadoDasFerias>('marcarFerias', { org, loja, ...d });
export const cancelarFerias = (org: string, loja: string, id: string, reabrir: boolean) =>
  chamar<object, ResultadoDasFerias>('cancelarFerias', { org, loja, id, reabrir });
/** Modo compartilhada: só os totais de minutos e dias de cada pessoa em outras lojas. */
/** O CPF já é de outra pessoa da loja? O servidor não diz de quem. */
export const conferirCpf = (org: string, loja: string, cpf: string, colaboradorId?: string) =>
  chamar<object, { repetido: boolean }>('conferirCpf', { org, loja, cpf, ...(colaboradorId ? { colaboradorId } : {}) });
export const horasEmOutrasLojas = (org: string, loja: string, semana: string) =>
  chamar<object, { semanas: HorasEmOutrasLojas }>('horasEmOutrasLojas', { org, loja, semana });
/** Modo compartilhada: quem das outras lojas do grupo pode vir cobrir o dia, só com nome, função e como está no dia. */
export const disponiveisParaCobrir = (org: string, lojaDestino: string, dia: string) =>
  chamar<object, { lojas: LojaParaCobrir[] }>('disponiveisParaCobrir', { org, lojaDestino, dia });
export const pedirCobertura = (org: string, d: { lojaBase: string; lojaDestino: string; colaboradorId: string; turnoId: string; setor: string; dia: string }) =>
  chamar<object, { id: string }>('pedirCobertura', { org, ...d });
export const cancelarCobertura = (org: string, id: string, motivo: string) =>
  chamar<object, { status: 'cancelada'; publicadas: string[] }>('cancelarCobertura', { org, id, motivo });
export const responderCobertura = (org: string, id: string, aprovar: boolean, motivo?: string) =>
  chamar<object, { status: 'aprovada' | 'recusada' }>('aprovarCobertura', { org, id, aprovar, ...(motivo ? { motivo } : {}) });

export type LinkDoPdf = { link: string; expiraEm: number; validadeMin: number; nomeArquivo: string; versao: number; publicacaoId: string };
/** Link assinado do PDF da semana publicada: 'app' vale 15 min; 'whatsapp', 24 h. Sem colaboradorId = PDF da loja. */
export const linkDoPdf = (org: string, loja: string, semana: string, d: { colaboradorId?: string; para?: 'app' | 'whatsapp' } = {}) =>
  chamar<object, LinkDoPdf>('linkDoPdf', { org, loja, semana, ...d });
/** Gera de novo os PDFs da semana publicada (quando a geração automática falhou). */
export const gerarPdf = (org: string, loja: string, semana: string) => chamar<object, unknown>('gerarPdf', { org, loja, semana });
export type DadosDoEnvio = { tipo: TipoDeEnvio; canal: CanalDeEnvio; semana?: string; colaboradorId?: string; coberturaId?: string; assunto?: string };
/** Registra que o envio foi feito pelo app (não que a mensagem chegou). */
export const registrarEnvio = (org: string, loja: string, d: DadosDoEnvio) => chamar<object, { id: string }>('registrarEnvio', { org, loja, ...d });
