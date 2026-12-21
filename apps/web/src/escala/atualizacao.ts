// Semana reaberta: ela guarda os horários de quando foi publicada. Aqui, o que muda se o gestor
// escolher atualizar para a configuração de hoje. Funções puras; quem grava é o servidor.
import { datasEspeciaisValidas, formatarHoras, NOMES_DIAS_COMPLETOS, somarDias, type SaidaValidacao } from '@escalafacil/motor';
import type { ConfigLoja, RegraFeriado, RetratoDaConfig, Turno } from '@escalafacil/tipos';
import { resumoDosDias } from '../loja/minimos-do-dia.js';
import { horarioDoTurno } from '../loja/hora-da-pausa.js';

export type Mudanca = { item: string; antes: string; depois: string };
type Config = Pick<ConfigLoja, 'dias' | 'turnos' | 'modo' | 'setores' | 'feriados' | 'anteciparFase40h' | 'datasEspeciais'>;

const REGRA: Record<RegraFeriado, string> = { CLOSED: 'loja fechada', OPEN_COMP: 'aberta, conta como feriado', OPEN_NORMAL: 'dia normal' };
/** "2026-12-24" -> "24/12". */
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const doTurno = (t: Turno) => `${t.nome}, ${horarioDoTurno(t)}, ${t.pausaMin} min de pausa`;

/** O que é diferente entre a configuração guardada na semana e a de hoje, só no que mexe nesta semana. */
export function oQueMudou(guardada: RetratoDaConfig, hoje: Config, segunda: string): Mudanca[] {
  const lista: Mudanca[] = [];
  const por = (item: string, antes: string, depois: string) => { if (antes !== depois) lista.push({ item, antes, depois }); };
  const cada = <X extends { id: string }>(a: X[], b: X[], f: (x: X | undefined, y: X | undefined) => void) =>
    new Set([...a, ...b].map(x => x.id)).forEach(id => f(a.find(x => x.id === id), b.find(x => x.id === id)));

  cada(guardada.turnos, hoje.turnos, (a, b) => por(`Turno ${(a ?? b)?.nome ?? ''}`, a ? doTurno(a) : 'não existia', b ? doTurno(b) : 'saiu da loja'));
  NOMES_DIAS_COMPLETOS.forEach((nome, d) => {
    const texto = (c: Config) => { const x = c.dias[d]; return !x || !x.aberto ? 'fechada' : `${x.inicio} às ${x.fim}`; };
    por(`Loja ${d > 4 ? 'no' : 'na'} ${nome.toLowerCase()}`, texto(guardada), texto(hoje));
  });
  const modo = (c: Config) => (c.modo === 'unico' ? 'por dia' : 'por turno');
  por('Contagem do mínimo', modo(guardada), modo(hoje));
  cada(guardada.setores, hoje.setores, (a, b) => {
    const texto = (x: typeof a, falta: string) => (x ? `${x.nome}: ${x.minimo} por ${x.modoMinimo}${resumoDosDias(x) ? ` (${resumoDosDias(x)})` : ''}` : falta);
    por(`Setor ${(a ?? b)?.nome ?? ''}`, texto(a, 'não existia'), texto(b, 'saiu da loja'));
  });
  const naSemana = (c: Config) => c.feriados.filter(f => f.data >= segunda && f.data <= somarDias(segunda, 6));
  cada(naSemana(guardada), naSemana(hoje), (a, b) => por(`Feriado ${(a ?? b)?.nome ?? ''}`, a ? REGRA[a.regra] : 'não existia', b ? REGRA[b.regra] : 'saiu da lista'));
  // Datas especiais da semana (retrato sem o campo = nenhuma).
  const datas = (c: Config) => datasEspeciaisValidas(c.datasEspeciais).filter(x => x.data >= segunda && x.data <= somarDias(segunda, 6));
  const nomeDoSetor = (id: string) => [...hoje.setores, ...guardada.setores].find(x => x.id === id)?.nome ?? 'setor';
  const daData = (x: ReturnType<typeof datas>[number] | undefined, falta: string) =>
    (x ? `${x.nome}: ${Object.entries(x.minimos).map(([id, n]) => `${nomeDoSetor(id)} ${n}`).join(', ') || 'nenhum setor'}` : falta);
  new Set([...datas(guardada), ...datas(hoje)].map(x => x.data)).forEach(data => {
    por(`Data especial ${diaMes(data)}`, daData(datas(guardada).find(x => x.data === data), 'não existia'), daData(datas(hoje).find(x => x.data === data), 'saiu da lista'));
  });
  por('Adiantar a fase de 40h', guardada.anteciparFase40h ? 'sim' : 'não', hoje.anteciparFase40h ? 'sim' : 'não');
  return lista;
}

export type Efeito = { /** Pessoas com as horas da semana diferentes. */ horas: { id: string; antes: string; depois: string }[]; /** Bloqueios que passariam a existir. */ novosBloqueios: string[] };

/** O que a atualização faz com as pessoas: horas que mudam e problemas que aparecem. */
export function efeitoDaAtualizacao(antes: SaidaValidacao, depois: SaidaValidacao): Efeito {
  const horas = Object.entries(depois.resumo.porColaborador).flatMap(([id, r]) => {
    const a = antes.resumo.porColaborador[id]?.minutosTrabalhados ?? 0;
    return a === r.minutosTrabalhados ? [] : [{ id, antes: formatarHoras(a), depois: formatarHoras(r.minutosTrabalhados) }];
  });
  const chave = (p: SaidaValidacao['problemas'][number]) => `${p.colaboradorId}|${p.regra}|${p.mensagem}`;
  const ja = new Set(antes.problemas.map(chave));
  const novosBloqueios = [...new Set(depois.problemas.filter(p => p.gravidade === 'bloqueia' && !ja.has(chave(p))).map(p => p.mensagem))];
  return { horas, novosBloqueios };
}
