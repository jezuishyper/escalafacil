// Quem pode cobrir uma falta de gente (como o coverOptions do legado), em ordem:
// 1º a equipe fixa do setor (quem entra direto, depois quem troca a folga);
// 2º alguém de outra loja do grupo (modo compartilhada: o pedido é feito na tela Coberturas);
// 3º por último, os folguistas (autônomos, contrato por dia), primeiro os que preferem o setor.
// Função pura: quem decide se a semana fica certa é o motor (simular e faltasDaSemana).
import { faltasDaSemana, noDiaDaSemana, simular, type Celula, type DiaDaLoja, type EntradaMotor, type Falta } from '@escalafacil/motor';
import type { ColaboradorComId } from '../dados/equipe.js';

const FOLGA: Celula = { tipo: 'FOLGA', turnoId: '' };

export type Opcao = { colab: ColaboradorComId; cand: Celula[]; texto: string; troca: boolean };
export type QuemCobre = {
  /** Equipe fixa do setor: primeiro quem entra direto, depois quem troca a folga. */
  equipe: Opcao[];
  /** Folguistas, por último: primeiro quem prefere o setor da falta, depois quem prefere o turno. */
  folguistas: Opcao[];
  naoPodem: { colab: ColaboradorComId; motivo: string }[];
};

export const ehFolguista = (c: { tipo?: string }): boolean => c.tipo === 'folguista';

export function quemCobre(o: {
  entrada: EntradaMotor;
  pessoas: ColaboradorComId[];
  dias: DiaDaLoja[];
  /** Faltas da semana como está (para não sugerir quem abriria outra falta). */
  faltas: Falta[];
  falta: Falta;
  /** A semana da pessoa como a tela mostra (com as férias). */
  linhaDe: (id: string) => Celula[];
}): QuemCobre {
  const { entrada, pessoas, dias, faltas, falta: f, linhaDe } = o;
  const noDia = (d: number) => noDiaDaSemana(entrada.segunda, d);
  const equipe: Opcao[] = [];
  const folguistas: Opcao[] = [];
  const naoPodem: QuemCobre['naoPodem'] = [];
  const chaveDa = (x: Falta) => `${x.setorId}|${x.dia}|${x.turnoId}`;
  const antes = new Map(faltas.map(x => [chaveDa(x), x.falta]));
  const tentar = (colab: string, mudancas: Record<number, Celula>) => {
    const cand = linhaDe(colab).map((x, i) => { const m = mudancas[i]; return m ? { ...m, manual: true } : { ...x }; });
    return { cand, problemas: simular(entrada, colab, cand).problemasNovos };
  };
  const abreFalta = (colab: string, cand: Celula[]) =>
    faltasDaSemana({ ...entrada, semana: { ...entrada.semana, [colab]: cand } })
      .some(x => x.falta > (antes.get(chaveDa(x)) ?? 0));
  const turnos = (dias[f.dia]?.turnos ?? []).filter(t => !f.turnoId || t.id === f.turnoId);
  const preferidos = (p: ColaboradorComId) => [...turnos].sort((a, b) => Number(b.id === p.turnoPadrao) - Number(a.id === p.turnoPadrao));
  const ausente = (p: ColaboradorComId, x: Celula) => {
    if (x.tipo !== 'AUSENCIA') return false;
    naoPodem.push({ colab: p, motivo: x.ferias ? 'Está de férias neste dia.' : 'Está ausente neste dia.' });
    return true;
  };

  // 1º equipe fixa do setor.
  for (const p of pessoas.filter(x => !ehFolguista(x) && x.setor === f.setorId)) {
    const linha = linhaDe(p.id);
    const naquele = linha[f.dia] ?? FOLGA;
    if (naquele.tipo === 'TURNO' && (!f.turnoId || naquele.turnoId === f.turnoId)) continue;
    if (ausente(p, naquele)) continue;
    const folgas = [-1, ...linha.flatMap((x, d) => (d !== f.dia && x.tipo === 'TURNO' ? [d] : []))];
    let motivo = '';
    let achou = false;
    for (const folgar of folgas) {
      for (const t of preferidos(p)) {
        const r = tentar(p.id, { [f.dia]: { tipo: 'TURNO', turnoId: t.id }, ...(folgar >= 0 ? { [folgar]: FOLGA } : {}) });
        if (r.problemas.length) { motivo ||= r.problemas[0]?.mensagem ?? ''; continue; }
        if (abreFalta(p.id, r.cand)) { motivo ||= 'A troca abriria falta em outro dia.'; continue; }
        equipe.push({ colab: p, cand: r.cand, troca: folgar >= 0, texto: `Trabalha${f.turnoId ? ` no turno ${t.nome}` : ''} ${noDia(f.dia)}${folgar >= 0 ? ` e folga ${noDia(folgar)}` : ''}.` });
        achou = true;
        break;
      }
      if (achou) break;
    }
    if (!achou) naoPodem.push({ colab: p, motivo: motivo || 'Não há turno que caiba.' });
  }
  equipe.sort((a, b) => Number(a.troca) - Number(b.troca));

  // 3º folguistas: só o dia da falta, no setor da falta (a célula leva o setor do dia). Nunca troca folga.
  const ordemDosFolguistas = pessoas.filter(ehFolguista)
    .map((p, i) => ({ p, i, nota: (p.setor === f.setorId ? 0 : p.setor ? 2 : 1) }))
    .sort((a, b) => a.nota - b.nota || a.i - b.i).map(x => x.p);
  for (const p of ordemDosFolguistas) {
    const naquele = linhaDe(p.id)[f.dia] ?? FOLGA;
    if (naquele.tipo === 'TURNO') { naoPodem.push({ colab: p, motivo: 'Já está escalado neste dia.' }); continue; }
    if (ausente(p, naquele)) continue;
    let motivo = '';
    const ok = preferidos(p).find(t => {
      const r = tentar(p.id, { [f.dia]: { tipo: 'TURNO', turnoId: t.id, setorId: f.setorId } });
      if (r.problemas.length) { motivo ||= r.problemas[0]?.mensagem ?? ''; return false; }
      folguistas.push({ colab: p, cand: r.cand, troca: false, texto: `Folguista (extra, por dia): trabalha${f.turnoId || turnos.length > 1 ? ` no turno ${t.nome}` : ''} ${noDia(f.dia)}.` });
      return true;
    });
    if (!ok) naoPodem.push({ colab: p, motivo: motivo || 'Não há turno que caiba.' });
  }
  return { equipe, folguistas, naoPodem };
}
