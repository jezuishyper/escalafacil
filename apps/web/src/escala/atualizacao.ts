// Semana reaberta: ela guarda os horários de quando foi publicada. Aqui, o que muda se o gestor
// escolher atualizar para a configuração de hoje. Funções puras; quem grava é o servidor.
import { datasEspeciaisValidas, formatarHoras, NOMES_DIAS_COMPLETOS, setoresDoTurno, somarDias, type SaidaValidacao } from '@escalafacil/motor';
import { ORDEM_DOS_DIAS } from '../ui/html.js';
import type { ConfigLoja, RegraFeriado, RetratoDaConfig, Setor, Turno } from '@escalafacil/tipos';
import { resumoDosDias } from '../loja/minimos-do-dia.js';
import { horarioDoTurno } from '../loja/hora-da-pausa.js';
import { nomesDosSetores } from '../loja/setores-do-turno.js';

export type Mudanca = { item: string; antes: string; depois: string };
type Config = Pick<ConfigLoja, 'dias' | 'turnos' | 'modo' | 'setores' | 'feriados' | 'anteciparFase40h' | 'datasEspeciais'>;

const REGRA: Record<RegraFeriado, string> = { CLOSED: 'loja fechada', OPEN_COMP: 'aberta, conta como feriado', OPEN_NORMAL: 'dia normal' };
/** "2026-12-24" -> "24/12". */
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Os setores do turno entram no texto só quando um dos dois lados tem setores escolhidos. */
const doTurno = (t: Turno, setores: Setor[], comSetores: boolean) =>
  `${t.nome}, ${horarioDoTurno(t)}, ${t.pausaMin} min de pausa${comSetores ? `, ${nomesDosSetores(t, setores) ? `só para ${nomesDosSetores(t, setores)}` : 'todos os setores'}` : ''}`;

/** O que é diferente entre a configuração guardada na semana e a de hoje, só no que mexe nesta semana. */
export function oQueMudou(guardada: RetratoDaConfig, hoje: Config, segunda: string): Mudanca[] {
  const lista: Mudanca[] = [];
  const por = (item: string, antes: string, depois: string) => { if (antes !== depois) lista.push({ item, antes, depois }); };
  const cada = <X extends { id: string }>(a: X[], b: X[], f: (x: X | undefined, y: X | undefined) => void) =>
    new Set([...a, ...b].map(x => x.id)).forEach(id => f(a.find(x => x.id === id), b.find(x => x.id === id)));

  // O nome do setor é o de hoje (setor renomeado não vira mudança no turno); o que saiu da loja, o guardado.
  const setores = [...hoje.setores, ...guardada.setores.filter(x => !hoje.setores.some(y => y.id === x.id))];
  cada(guardada.turnos, hoje.turnos, (a, b) => {
    const comSetores = !!((a && setoresDoTurno(a)) ?? (b && setoresDoTurno(b)));
    por(`Turno ${(a ?? b)?.nome ?? ''}`, a ? doTurno(a, setores, comSetores) : 'não existia', b ? doTurno(b, setores, comSetores) : 'saiu da loja');
  });
  ORDEM_DOS_DIAS.forEach(d => {
    const nome = NOMES_DIAS_COMPLETOS[d] ?? '';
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
