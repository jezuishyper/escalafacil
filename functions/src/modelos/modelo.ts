// O que vai escrito no PDF, a partir só da publicação (semana congelada). Função pura: não desenha,
// não lê banco. O desenho fica em desenho.ts. Nada de CPF nem telefone: a publicação não tem.
import { formatarHoras, horaDaPausa, minutosLiquidos, NOMES_DIAS_COMPLETOS, trechosDoTurno } from '@escalafacil/motor';
import type { Celula, Publicacao, Turno } from '@escalafacil/tipos';

export type EstiloDaCelula = 'turno' | 'folga' | 'ausencia' | 'ferias' | 'feriado' | 'outra-loja';
export type CelulaDoPdf = { principal: string; detalhe: string; estilo: EstiloDaCelula };
export type LinhaDoPdf = { id: string; nome: string; funcao: string; celulas: CelulaDoPdf[]; total: string };
export type DiaDoPdf = { nome: string; data: string; feriado: string };

export type ModeloDaEscala = {
  loja: string;
  local: string;
  periodo: string;
  regra: string;
  publicacao: string;
  /** Preenchido quando uma versão mais nova foi publicada. */
  substituida: string;
  motivo: string;
  dias: DiaDoPdf[];
  /** Semana que atravessa a virada: os dois meses e os dias de cada um (0 = segunda). Num mês só, vazio. */
  meses: { nome: string; de: number; ate: number }[];
  grupos: { setor: string; linhas: LinhaDoPdf[] }[];
  quemVem: { dia: string; nome: string; funcao: string; lojaBase: string; setor: string; horario: string }[];
  legenda: string;
  rodape: string;
  titulo: string;
};

const dataBr = (iso: string, ano = true) => {
  const [a, m, d] = iso.split('-');
  return ano ? `${d}/${m}/${a}` : `${d}/${m}`;
};
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** "Dezembro de 2026" (dias 0 a 3) e "Janeiro de 2027" (4 a 6); vazio na semana de um mês só. */
function mesesDaSemana(segunda: string): ModeloDaEscala['meses'] {
  const mes = (d: number) => somar(segunda, d).slice(0, 7);
  const virada = [1, 2, 3, 4, 5, 6].find(d => mes(d) !== mes(0));
  const nome = (d: number) => `${MESES[Number(mes(d).slice(5)) - 1] ?? ''} de ${mes(d).slice(0, 4)}`;
  return virada === undefined ? [] : [{ nome: nome(0), de: 0, ate: virada - 1 }, { nome: nome(virada), de: virada, ate: 6 }];
}
const somar = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
const horario = (t: Pick<Turno, 'inicio' | 'fim'>) => `${t.inicio}–${t.fim}`;
/** "09:36–13:00 / 15:00–20:00" com a hora da pausa; "09:36–20:00" sem ela. */
const horarioComPausa = (t: Turno) => trechosDoTurno(t).map(([a, b]) => `${a}–${b}`).join(' / ');
/** "pausa 13:00–15:00", para a célula (no lugar do nome do turno, que não cabe junto); vazio sem a hora da pausa. */
const textoDaPausa = (t: Turno | undefined) => { const p = horaDaPausa(t); return p ? `pausa ${p.saida}–${p.volta}` : ''; };

/** "até 42h por semana e 8h24 por dia (de 16/12/2026 a 15/12/2027)". */
export function textoDaRegra(r: NonNullable<Publicacao['folha']>['regra']): string {
  const vigencia = r.fim ? `de ${dataBr(r.inicio)} a ${dataBr(r.fim)}` : `a partir de ${dataBr(r.inicio)}`;
  return `Regra vigente: até ${formatarHoras(r.limiteSemanalMin)} por semana e ${formatarHoras(r.limiteDiarioMin)} por dia (${vigencia})`;
}

/** Data e hora da publicação no fuso da loja: "17/12/2026 às 10:32". */
export function quandoPublicou(p: Pick<Publicacao, 'publicadaEm'>, fuso: string): string {
  const d = p.publicadaEm?.toDate?.();
  if (!d) return '';
  const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const v = (t: string) => partes.find(x => x.type === t)?.value ?? '';
  return `${v('day')}/${v('month')}/${v('year')} às ${v('hour')}:${v('minute')}`;
}

export function exigirFolha(p: Publicacao): NonNullable<Publicacao['folha']> & { config: NonNullable<Publicacao['config']> } {
  if (!p.folha || !p.config) throw new Error('Esta publicação é de antes do PDF: reabra e publique de novo para gerar.');
  return { ...p.folha, config: p.config };
}

/** O modelo da escala da loja inteira (ou só de uma pessoa, com `so`). */
export function modeloDaEscala(p: Publicacao, opcoes: { substituidaPor?: number | undefined; so?: string } = {}): ModeloDaEscala {
  const f = exigirFolha(p);
  const turnos = new Map([...f.config.turnosArquivados, ...f.config.turnos].map(t => [t.id, t]));
  const feriados = new Map(f.config.feriados.map(x => [x.data, x]));
  const dias = Array.from({ length: 7 }, (_, i) => {
    const data = somar(p.semana, i);
    const feriado = feriados.get(data);
    return { nome: NOMES_DIAS_COMPLETOS[i] ?? '', data: dataBr(data, false), feriado: feriado ? feriado.nome : '', fechado: feriado?.regra === 'CLOSED' };
  });

  const nomeDoSetor = new Map(f.config.setores.map(s => [s.id, s.nome]));
  const ehExtra = (id: string) => !!f.pessoas[id]?.folguista;
  const celula = (id: string, c: Celula | undefined, dia: number): CelulaDoPdf => {
    const d = dias[dia];
    if (c?.ferias) return { principal: 'Férias', detalhe: '', estilo: 'ferias' };
    if (c?.tipo === 'TURNO') {
      const t = turnos.get(c.turnoId);
      // Folguista: o setor em que trabalha no dia (escalado para cobrir uma falta).
      const setorDoDia = ehExtra(id) ? nomeDoSetor.get(c.setorId || (f.pessoas[id]?.setor ?? '')) ?? '' : '';
      // Com a hora da pausa, a célula diz a pausa no lugar do nome do turno (o nome está na legenda).
      const detalhe = [textoDaPausa(t) || t?.nome, setorDoDia, d?.feriado ? 'feriado' : ''].filter(Boolean).join(' · ');
      return t ? { principal: horario(t), detalhe, estilo: 'turno' } : { principal: 'Turno', detalhe: '', estilo: 'turno' };
    }
    if (c?.tipo === 'AUSENCIA') {
      const motivo = f.ausencias[id]?.find(a => a.dia === dia)?.motivo ?? '';
      return { principal: 'Ausente', detalhe: motivo, estilo: 'ausencia' };
    }
    if (f.emOutraLoja[id]?.includes(dia)) return { principal: 'Outra loja', detalhe: 'cobrindo', estilo: 'outra-loja' };
    if (d?.fechado) return { principal: 'Feriado', detalhe: d.feriado, estilo: 'feriado' };
    // Folguista não folga: no dia em que não foi escalado, não trabalha (contrato por dia).
    if (ehExtra(id)) return { principal: '—', detalhe: '', estilo: 'folga' };
    return { principal: 'Folga', detalhe: '', estilo: 'folga' };
  };

  const ordemDoSetor = new Map(f.config.setores.map((s, i) => [s.id, i]));
  const EXTRA = '\u0000extra';
  const ordem = (setor: string) => (setor === EXTRA ? 1000 : ordemDoSetor.get(setor) ?? 99);
  const ids = Object.keys(p.linhas).filter(id => !opcoes.so || id === opcoes.so);
  const linhas = ids.map(id => {
    const dc = p.linhas[id] ?? [];
    const minutos = dc.filter(c => c.tipo === 'TURNO' && !c.ferias).reduce((n, c) => n + minutosLiquidos(turnos.get(c.turnoId) ?? null), 0);
    const pessoa = f.pessoas[id] ?? { nome: 'Sem nome', funcao: '', setor: '' };
    // Folguista ("Extra"): num grupo à parte, no fim, com "Extra" antes da função.
    const extra = ehExtra(id);
    const funcao = extra ? ['Extra', pessoa.funcao].filter(Boolean).join(' · ') : pessoa.funcao;
    return { id, setor: extra ? EXTRA : pessoa.setor, linha: { id, nome: pessoa.nome, funcao, celulas: Array.from({ length: 7 }, (_, i) => celula(id, dc[i], i)), total: formatarHoras(minutos) } };
  }).sort((a, b) => ordem(a.setor) - ordem(b.setor) || a.linha.nome.localeCompare(b.linha.nome, 'pt-BR'));
  const grupos: ModeloDaEscala['grupos'] = [];
  for (const l of linhas) {
    const setor = l.setor === EXTRA ? 'Folguistas (Extra)' : nomeDoSetor.get(l.setor) ?? 'Sem setor';
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.setor === setor) ultimo.linhas.push(l.linha); else grupos.push({ setor, linhas: [l.linha] });
  }

  const usados = [...new Set(ids.flatMap(id => p.linhas[id] ?? []).filter(c => c.tipo === 'TURNO').map(c => c.turnoId))]
    .map(id => turnos.get(id)).filter((t): t is Turno => !!t);
  const legenda = usados.map(t => `${t.nome}: ${horarioComPausa(t)}, pausa de ${t.pausaMin} min`).join('. ');
  const quando = quandoPublicou(p, f.loja.fuso);
  const periodo = `${dataBr(p.semana)} a ${dataBr(somar(p.semana, 6))}`;
  return {
    loja: f.loja.nome,
    local: `${f.loja.cidade}/${f.loja.uf}`,
    periodo,
    regra: textoDaRegra(f.regra),
    publicacao: `Versão ${p.versao} · publicada em ${quando}${f.publicadaPorNome ? ` por ${f.publicadaPorNome}` : ''}`,
    substituida: opcoes.substituidaPor ? `SUBSTITUÍDA pela versão ${opcoes.substituidaPor}. Não use esta escala: peça a versão ${opcoes.substituidaPor}.` : '',
    motivo: p.motivo ? `Mudança desta versão: ${p.motivo}` : '',
    dias: dias.map(({ nome, data, feriado }) => ({ nome, data, feriado })),
    meses: mesesDaSemana(p.semana),
    grupos,
    quemVem: opcoes.so ? [] : f.quemVem.map(q => ({
      dia: `${dias[q.dia]?.nome ?? ''} ${dias[q.dia]?.data ?? ''}`.trim(), nome: q.nome, funcao: q.funcao, lojaBase: q.nomeLojaBase,
      setor: nomeDoSetor.get(q.setor) ?? '', horario: q.turno.inicio ? `${horario(q.turno)} (${q.turno.nome})` : q.turno.nome,
    })),
    legenda,
    rodape: `Conferência: ${p.hash.slice(0, 12)} · EscalaFácil 5x2`,
    titulo: opcoes.so ? `Escala de ${linhas[0]?.linha.nome ?? ''}, ${periodo}` : `Escala ${f.loja.nome}, ${periodo}`,
  };
}
