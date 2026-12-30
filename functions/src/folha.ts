// Folha da publicação: o que o PDF precisa além das linhas e da configuração, lido dentro da
// transação de publicar. Assim o PDF sai da semana como foi publicada, nunca do que mudou depois.
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { EntradaMotor, PacoteRegras } from '@escalafacil/motor';
import type { Cobertura, FolhaDaPublicacao, LinhaDaSemana, Loja, Membro } from '@escalafacil/tipos';
import type { DadosDaLoja } from './entrada.js';

const posicaoNaSemana = (semana: string, data: string): number =>
  Math.round((Date.parse(`${data}T12:00:00Z`) - Date.parse(`${semana}T12:00:00Z`)) / 86_400_000);
const naSemana = (d: number) => d >= 0 && d <= 6;

/** Monta a folha. Só leituras: pode rodar na transação antes de gravar a publicação. */
export async function lerFolha(
  db: Firestore, tx: Transaction, org: string, lojaId: string, semana: string, uid: string,
  loja: Loja, dados: DadosDaLoja, entrada: EntradaMotor, pacote: PacoteRegras,
): Promise<FolhaDaPublicacao> {
  const ultimo = new Date(Date.parse(`${semana}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const [linhasSnap, membroSnap, cobSnap] = await Promise.all([
    tx.get(db.collection(`orgs/${org}/lojas/${lojaId}/semanas/${semana}/linhas`)),
    tx.get(db.doc(`orgs/${org}/members/${uid}`)),
    tx.get(db.collection(`orgs/${org}/coberturas`).where('lojaDestino', '==', lojaId).where('dia', '>=', semana).where('dia', '<=', ultimo)),
  ]);
  const ids = Object.keys(entrada.semana);
  const pessoas = Object.fromEntries(ids.map(id => {
    const c = dados.colaboradores[id];
    return [id, { nome: c?.nome ?? 'Sem nome', funcao: c?.funcao ?? '', setor: c?.setor ?? '', ...(c?.tipo === 'folguista' ? { folguista: true } : {}) }];
  }));
  const ausencias: FolhaDaPublicacao['ausencias'] = {};
  linhasSnap.docs.forEach(d => {
    const a = (d.data() as LinhaDaSemana).ausencias ?? [];
    if (a.length && ids.includes(d.id)) ausencias[d.id] = a.map(x => ({ dia: x.dia, motivo: x.motivo }));
  });
  const emOutraLoja: FolhaDaPublicacao['emOutraLoja'] = {};
  Object.entries(entrada.horasExternas).forEach(([id, dias]) => {
    const nesta = [...new Set(dias.map(j => posicaoNaSemana(semana, j.data)).filter(naSemana))].sort();
    if (nesta.length && ids.includes(id)) emOutraLoja[id] = nesta;
  });
  const quemVem = cobSnap.docs.map(d => d.data() as Cobertura)
    .filter(c => c.status === 'aprovada' && c.turno)
    .map(c => ({
      nome: c.nome ?? 'Pessoa de outra loja', funcao: c.funcao ?? '', nomeLojaBase: c.nomeLojaBase ?? 'Outra loja',
      dia: posicaoNaSemana(semana, c.dia), setor: c.setor ?? '', turno: c.turno ?? { nome: '', inicio: '', fim: '', pausaMin: 0 },
    }))
    .sort((a, b) => a.dia - b.dia || a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    loja: { nome: loja.nome, cidade: loja.cidade, uf: loja.uf, fuso: loja.fuso || 'America/Sao_Paulo' },
    regra: { limiteSemanalMin: pacote.limiteSemanalMin, limiteDiarioMin: pacote.limiteDiarioMin, inicio: pacote.inicio, ...(pacote.fim ? { fim: pacote.fim } : {}) },
    publicadaPorNome: (membroSnap.data() as Membro | undefined)?.nome ?? '',
    pessoas, ausencias, emOutraLoja, quemVem,
  };
}
