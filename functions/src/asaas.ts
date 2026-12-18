// Etapa 8 (Asaas): aqui entra o webhook que muda o status da empresa sozinho.
// O que já está pronto: a tradução de cada evento do Asaas para o status da empresa (pura, com teste)
// e a função que aplica a mudança pelo mesmo caminho do painel do admin (alterarAssinatura), com
// histórico, reflexo nas lojas e auditoria. Falta na Etapa 8: o onRequest que confere o token do
// webhook (segredo no Secret Manager), grava webhookEvents/{id} para não processar duas vezes e
// acha a empresa pelo id da assinatura no Asaas (assinaturas/{org}.asaas.assinaturaId).
import type { Firestore } from 'firebase-admin/firestore';
import type { Assinatura, StatusEmpresa } from '@escalafacil/tipos';
import { alterarAssinatura, NOME_DO_STATUS } from './assinaturas.js';

/** Evento do Asaas → status da empresa. Eventos que não mudam o status ficam de fora. */
const POR_EVENTO: Record<string, StatusEmpresa> = {
  PAYMENT_CONFIRMED: 'ativa',
  PAYMENT_RECEIVED: 'ativa',
  PAYMENT_OVERDUE: 'atrasada',
  SUBSCRIPTION_INACTIVATED: 'suspensa',
  SUBSCRIPTION_DELETED: 'cancelada',
};

/**
 * Status novo para o evento, ou undefined se não muda nada. O Asaas nunca mexe em empresa isenta
 * nem cancelada pelo admin, e pagamento atrasado não tira a empresa da suspensão.
 */
export function statusPeloEvento(evento: string, atual: StatusEmpresa): StatusEmpresa | undefined {
  const novo = POR_EVENTO[evento];
  if (!novo || novo === atual) return undefined;
  if (atual === 'isenta' || atual === 'cancelada') return undefined;
  if (atual === 'suspensa' && novo === 'atrasada') return undefined;
  return novo;
}

/** Aplica um evento do Asaas na empresa. Chamado pelo webhook da Etapa 8. */
export async function aplicarEventoDoAsaas(db: Firestore, org: string, evento: string, agora: Date): Promise<Assinatura> {
  return alterarAssinatura(db, org, { quem: 'asaas', origem: 'asaas', motivo: `Evento ${evento} do Asaas`, agora }, atual => {
    const status = statusPeloEvento(evento, atual.status);
    return status
      ? { status, oQue: `mudou a empresa para ${NOME_DO_STATUS[status]} (pagamento)`, detalhes: { evento } }
      : { oQue: `recebeu o evento ${evento} do pagamento, sem mudar o status`, detalhes: { evento } };
  });
}
