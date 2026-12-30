// Montagem automática, busca de combinação e correção de uma pessoa (portadas do legado:
// planWeek, searchWeek e fixPerson). Trabalham sobre o contexto da execução.
import { abreNo, diaFechado, lojaNoDia, pacoteDaSemana, semanaVazia, setorNoDia, temExterna, turnosNoDia, vindosDeFora, type Contexto, type LojaNaData } from './contexto.js';
import { diaDaSemana, numeroDaSemana, posicaoDoDomingo, somarDias } from './datas.js';
import { comFerias, diasDeFerias } from './ferias.js';
import { domingosNoMes } from './mes.js';
import { novasOcorrencias, semanasDesdeDomingo, validar } from './regras.js';
import { SIGLAS_DOS_DIAS, type Celula, type Colaborador, type ConfigLoja, type DataEspecial, type Linhas, type Setor, type Turno } from './tipos.js';

/** Decide se um dia já escalado fica como está. */
export type ManterDia = (cel: Celula, d: number) => boolean;

const manterPadrao: ManterDia = c => !!c.manual || c.tipo === 'AUSENCIA';

/**
 * O turno do cadastro da pessoa entre os turnos da loja (os da semana, na semana com retrato). Sem ele
 * (turno arquivado, apagado ou vazio), a montagem e a correção não escalam a pessoa: antes elas usavam o
 * primeiro turno da lista em silêncio (Santana, 20/12/2026: todos no T1). Quem avisa é `semTurnoDoCadastro`.
 */
export const turnoDoCadastro = (loja: ConfigLoja, c: Colaborador): Turno | undefined => loja.turnos.find(t => t.id === c.turnoPadraoId);

/** O mínimo do setor conta por turno só se a loja trabalha por turnos e tem mais de um. */
export function modoMinimoEfetivo(loja: ConfigLoja, setor: Setor | undefined): 'turno' | 'dia' {
  return setor?.modoMinimo === 'turno' && loja.modo === 'turnos' && loja.turnos.length > 1 ? 'turno' : 'dia';
}

/**
 * Os setores liberados no turno (`Turno.setores`). undefined = todos: sem o campo, lista vazia ou fora do
 * formato (as regras do banco não conferem item por item), o turno serve para todos os setores, como antes.
 */
export function setoresDoTurno(t: Pick<Turno, 'setores'>): string[] | undefined {
  const lista: unknown = t.setores;
  const ids = Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string' && !!x) : [];
  return ids.length ? ids : undefined;
}
/** O setor trabalha neste turno? */
export const turnoAtendeSetor = (t: Pick<Turno, 'setores'>, setorId: string): boolean => setoresDoTurno(t)?.includes(setorId) ?? true;
/** Turnos do dia em que o mínimo "por turno" do setor é cobrado: os que cabem no horário e servem para o setor. */
export const turnosDoSetorNoDia = (loja: LojaNaData, data: string, setorId: string): Turno[] => turnosNoDia(loja, data).filter(t => turnoAtendeSetor(t, setorId));

// As regras do banco não conferem item por item das listas: o que vier fora do formato é tratado como
// "sem mínimo próprio" (ignorado, sem erro), e a escala fica como se o campo não existisse.
export const MINIMO_MAXIMO = 50;
/** Mínimo de pessoas válido: inteiro de 0 a 50. */
export const minimoValido = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MINIMO_MAXIMO;
const ehMapa = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** "2026-12-24" que existe no calendário. */
function dataIsoValida(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const [a, m, d] = x.split('-').map(Number);
  if (!a || !m || !d || m > 12) return false;
  const dias = [31, a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
  return d <= dias;
}

/**
 * As datas especiais em bom estado: lista de { data válida, nome (texto), mínimos inteiros de 0 a 50 }.
 * Campo que não é lista, item sem data válida e mínimo fora do formato ficam de fora.
 */
export function datasEspeciaisValidas(x: unknown): DataEspecial[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((y: unknown) => {
    if (!ehMapa(y) || !dataIsoValida(y.data)) return [];
    const minimos = ehMapa(y.minimos) ? Object.fromEntries(Object.entries(y.minimos).filter(([, n]) => minimoValido(n))) as Record<string, number> : {};
    return [{ data: y.data, nome: typeof y.nome === 'string' ? y.nome : '', minimos }];
  });
}

/** A data especial do dia, se houver (só as em bom estado). */
export const dataEspecialNoDia = (loja: Pick<ConfigLoja, 'datasEspeciais'>, data: string): DataEspecial | undefined =>
  datasEspeciaisValidas(loja.datasEspeciais).find(x => x.data === data);

/**
 * Mínimo próprio do setor no dia, quando há um: data especial > dia da semana. Sem nenhum dos dois (ou
 * com valor fora do formato), undefined: vale o mínimo normal.
 */
export function minimoProprioDoDia(loja: Pick<ConfigLoja, 'datasEspeciais'>, setor: Setor, data: string): number | undefined {
  const especial = dataEspecialNoDia(loja, data)?.minimos[setor.id];
  if (minimoValido(especial)) return especial;
  const sigla = SIGLAS_DOS_DIAS[diaDaSemana(data)];
  const porDia: unknown = setor.minimoPorDia;
  const doDia = sigla && ehMapa(porDia) ? porDia[sigla] : undefined;
  return minimoValido(doDia) ? doDia : undefined;
}

/** Mínimo do setor no dia: data especial > dia da semana > mínimo normal. */
export const minimoDoDia = (loja: Pick<ConfigLoja, 'datasEspeciais'>, setor: Setor, data: string): number =>
  minimoProprioDoDia(loja, setor, data) ?? setor.minimo;

/**
 * Mínimo que a montagem persegue no dia. O mínimo normal zero vale 1 (como sempre foi: espalha a
 * equipe pela semana); o mínimo próprio do dia (data especial ou dia da semana) vale como está, e zero
 * diz que o dia não precisa de ninguém.
 */
const minimoNaMontagem = (loja: ConfigLoja, setor: Setor | undefined, segunda: string, d: number): number =>
  (setor ? minimoProprioDoDia(loja, setor, somarDias(segunda, d)) : undefined) ?? (setor?.minimo || 1);

function semanaNoContexto(ctx: Contexto, segunda: string): Linhas {
  let semana = ctx.semanas.get(segunda);
  if (!semana) {
    semana = {};
    ctx.semanas.set(segunda, semana);
  }
  return semana;
}

const linhaObrigatoria = (semana: Linhas, id: string): Celula[] => {
  const linha = semana[id];
  if (!linha) throw new Error(`Sem escala para ${id}.`);
  return linha;
};

/**
 * Monta a semana das pessoas indicadas, por setor:
 * 1º cobre o mínimo do domingo, em rodízio; 2º completa os dias de trabalho de cada pessoa,
 * sempre no dia com menos gente no setor e no turno.
 * Folguista não é montado: fica fora da semana até o gestor escalar (e o que foi escalado fica).
 */
export function montar(ctx: Contexto, segunda: string, todas: Colaborador[], manterManual = false, manterDia: ManterDia = manterPadrao): void {
  // Folguista não é montado; quem está num turno que a loja não tem mais também não (a linha fica como está).
  const pessoas = todas.filter(c => !c.folguista && !!turnoDoCadastro(ctx.loja, c));
  const semana = semanaNoContexto(ctx, segunda);
  const nSemana = numeroDaSemana(segunda);
  const diasDeTrabalho = 7 - pacoteDaSemana(ctx, segunda).folgasPorSemana;
  const loja = ctx.loja;
  const dom = posicaoDoDomingo(segunda);

  const travados = new Set<string>();
  pessoas.forEach(c => {
    const deFerias = diasDeFerias(ctx.ferias[c.id], segunda);
    const velha = comFerias(semana[c.id] ?? (deFerias.length ? semanaVazia() : []), deFerias);
    semana[c.id] = semanaVazia().map((folga, d) => {
      const anterior = velha[d];
      // Dia que já passou fica como foi registrado, mesmo com a loja fechada hoje.
      const passado = !!anterior && somarDias(segunda, d) < ctx.hoje;
      const manter = passado || !!anterior?.ferias || (manterManual && !!anterior && manterDia(anterior, d) && !diaFechado(ctx, segunda, d));
      if (manter) travados.add(`${c.id}|${d}`);
      return manter && anterior ? { ...anterior } : folga;
    });
  });

  const grupos = new Map<string, Colaborador[]>();
  pessoas.forEach(c => {
    const lista = grupos.get(c.setorId) ?? [];
    lista.push(c);
    grupos.set(c.setorId, lista);
  });

  grupos.forEach(membros => {
    const setorId = membros[0]?.setorId ?? '';
    const setor = loja.setores.find(s => s.id === setorId);
    const minimo = (d: number) => minimoNaMontagem(loja, setor, segunda, d);
    // Quanto o mínimo do dia passa do normal (sábado 3 com o normal 1 = 2). Sem mínimo próprio, 0 em todo dia.
    const acimaDoNormal = (d: number) => minimo(d) - (setor?.minimo || 1);
    const porTurno = modoMinimoEfetivo(loja, setor) === 'turno';
    // Conta quem está no setor no dia: a equipe do setor e o folguista escalado para ele.
    const colegas = ctx.colaboradores;
    const turnoDe = (c: Colaborador) => turnoDoCadastro(loja, c)?.id ?? '';
    // `quemVem` é da semana em foco; a seguinte, refeita na correção, segue sem ele.
    const foraNoDia = (d: number, turnoId?: string) => (segunda === ctx.segunda ? vindosDeFora(ctx, setorId, d, turnoId) : 0);
    const contar = (d: number, turnoId?: string) => colegas.filter(e => {
      const x = semana[e.id]?.[d];
      return x?.tipo === 'TURNO' && setorNoDia(e, x) === setorId && (!turnoId || x.turnoId === turnoId);
    }).length + foraNoDia(d, turnoId);
    // O turno cadastrado manda: a montagem nunca põe a pessoa em outro turno. Num turno que o setor não tem
    // (Turno.setores), a pessoa é montada do mesmo jeito, mas ali não há mínimo para cobrir.
    const cabeNoDia = (d: number, proprio: string) => !porTurno || turnosDoSetorNoDia(lojaNoDia(ctx, segunda, d), somarDias(segunda, d), setorId).some(t => t.id === proprio);
    const falta = (d: number, proprio: string) => (porTurno ? cabeNoDia(d, proprio) && contar(d, proprio) < minimo(d) : contar(d) < minimo(d));
    // Dia em outra loja (modo compartilhada) também ocupa um dos dias de trabalho da pessoa.
    const ocupados = (c: Colaborador) => linhaObrigatoria(semana, c.id)
      .filter((x, d) => x.tipo !== 'FOLGA' || temExterna(ctx, c.id, segunda, d)).length;
    const tentar = (c: Colaborador, d: number): boolean => {
      const linha = linhaObrigatoria(semana, c.id);
      if (linha[d]?.tipo !== 'FOLGA' || travados.has(`${c.id}|${d}`) || ocupados(c) >= diasDeTrabalho
        || diaFechado(ctx, segunda, d) || temExterna(ctx, c.id, segunda, d)) return false;
      const candidata = linha.map(x => ({ ...x }));
      candidata[d] = { tipo: 'TURNO', turnoId: turnoDe(c) };
      if (novasOcorrencias(ctx, c, linha, candidata, segunda).length) return false;
      semana[c.id] = candidata;
      return true;
    };

    // O rodízio recomeça no dia 1º: primeiro quem trabalhou menos domingos no mês; no empate (todos, no primeiro
    // domingo do mês), quem está há mais tempo sem trabalhar no domingo. O limite de domingos seguidos segue em `tentar`.
    [...membros]
      .sort((a, b) => domingosNoMes(ctx, a, segunda) - domingosNoMes(ctx, b, segunda)
        || semanasDesdeDomingo(ctx, b, segunda) - semanasDesdeDomingo(ctx, a, segunda))
      .forEach(c => { if (falta(dom, turnoDe(c))) tentar(c, dom); });

    // Domingo só entra além do mínimo se a loja abre menos dias que os de trabalho, de segunda a sábado.
    const dias = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dom);
    if (dias.filter(d => abreNo(ctx, segunda, d)).length < diasDeTrabalho) dias.push(dom);

    membros.forEach((c, idx) => {
      const pendentes = new Set(dias);
      while (pendentes.size && ocupados(c) < diasDeTrabalho) {
        // Primeiro o dia em que falta gente no turno da pessoa; por último o dia cujo horário não comporta esse turno.
        const proprio = turnoDe(c);
        const precisa = (d: number) => (!cabeNoDia(d, proprio) ? 2 : falta(d, proprio) ? 0 : 1);
        // Entre os dias em que falta gente, primeiro o de mínimo do dia mais alto que o normal (e por último
        // o mais baixo); sem mínimo próprio do dia, a ordem é a de sempre.
        const nota = (d: number) => {
          const p = precisa(d);
          return [p, p === 0 ? -acimaDoNormal(d) : 0, contar(d, proprio), contar(d), (d + idx + nSemana) % 7];
        };
        const ordenados = [...pendentes].map(d => ({ d, s: nota(d) }))
          .sort((a, b) => a.s.reduce((acc, v, i) => acc || v - (b.s[i] ?? 0), 0));
        const melhor = ordenados[0]?.d ?? 0;
        pendentes.delete(melhor);
        tentar(c, melhor);
      }
    });

    // A escolha dia a dia pode sobrar folga quando existe combinação que fecha: testa todas,
    // no turno cadastrado e sem tocar nos dias mantidos nem nas outras semanas.
    membros.forEach(c => {
      if (validar(ctx, c, linhaObrigatoria(semana, c.id), segunda).valido5x2) return;
      const achada = buscar(ctx, c, segunda, (_x, d) => travados.has(`${c.id}|${d}`));
      if (achada) semana[c.id] = achada;
    });
  });
}

/**
 * Quando a montagem dia a dia não fecha as folgas, testa todas as combinações da semana,
 * sempre no turno cadastrado da pessoa (nunca em outro). Devolve null se nenhuma fecha.
 */
export function buscar(ctx: Contexto, c: Colaborador, segunda: string, manterDia: ManterDia): Celula[] | null {
  const loja = ctx.loja;
  const semana = semanaNoContexto(ctx, segunda);
  const velha = linhaObrigatoria(semana, c.id);
  const fechado = (d: number) => diaFechado(ctx, segunda, d);
  // Dia de férias ou que já passou e foi registrado nunca muda; os outros mantidos seguem `manterDia`.
  const fixo = (d: number) => {
    const x = velha[d];
    return (!!x && (x.ferias || somarDias(segunda, d) < ctx.hoje)) || (!fechado(d) && !!x && manterDia(x, d));
  };
  const base = semanaVazia().map((folga, d) => (fixo(d) ? { ...(velha[d] ?? folga) } : folga));
  // Dia em que a pessoa já está em outra loja não entra na busca.
  const livres = [0, 1, 2, 3, 4, 5, 6].filter(d => !fechado(d) && !fixo(d) && !temExterna(ctx, c.id, segunda, d));
  const setor = loja.setores.find(s => s.id === c.setorId);
  const porTurno = modoMinimoEfetivo(loja, setor) === 'turno';
  const colegas = ctx.colaboradores.filter(e => e.id !== c.id);
  // Quantos colegas já estão no dia (por dia) ou no mesmo turno do dia (por turno), folguista escalado no setor incluído.
  const outros = livres.map(d => loja.turnos.map(t => colegas.filter(e => {
    const x = semana[e.id]?.[d];
    return x?.tipo === 'TURNO' && setorNoDia(e, x) === c.setorId && (!porTurno || x.turnoId === t.id);
  }).length + (segunda === ctx.segunda ? vindosDeFora(ctx, c.setorId, d, porTurno ? t.id : '') : 0)));
  const proprio = turnoDoCadastro(loja, c);
  if (!proprio) return null;
  const indice = loja.turnos.indexOf(proprio);
  let melhor: { candidata: Celula[]; nota: number } | null = null;
  for (let mascara = 0; mascara < 2 ** livres.length; mascara++) {
    const candidata = base.map(x => ({ ...x }));
    let nota = 0;
    livres.forEach((d, i) => {
      if (!(mascara >> i & 1)) return;
      candidata[d] = { tipo: 'TURNO', turnoId: proprio.id };
      const n = outros[i]?.[indice] ?? 0;
      const conta = !porTurno || turnosDoSetorNoDia(lojaNoDia(ctx, segunda, d), somarDias(segunda, d), c.setorId).some(x => x.id === proprio.id);
      nota += (conta && n < minimoNaMontagem(loja, setor, segunda, d) ? 10 : 0) - n;
    });
    // Vale a regra da 5x2; alerta do próprio turno (ex.: turno de 9h) não impede a montagem.
    if ((!melhor || nota > melhor.nota) && validar(ctx, c, candidata, segunda).valido5x2) melhor = { candidata, nota };
  }
  return melhor?.candidata ?? null;
}

/**
 * Refaz a semana de uma pessoa até ficar dentro da regra, mexendo no mínimo possível.
 * Se algo falhar no meio, devolve as duas semanas como estavam.
 */
export function corrigir(ctx: Contexto, c: Colaborador, segunda: string): boolean {
  const semana = semanaNoContexto(ctx, segunda);
  const depois = ctx.semanas.get(somarDias(segunda, 7));
  const velha = semana[c.id];
  const proximaVelha = depois?.[c.id];
  try {
    return passosDaCorrecao(ctx, c, segunda);
  } catch (erro) {
    if (velha) semana[c.id] = velha;
    if (depois && proximaVelha) depois[c.id] = proximaVelha;
    throw erro;
  }
}

function passosDaCorrecao(ctx: Contexto, c: Colaborador, segunda: string): boolean {
  const semana = semanaNoContexto(ctx, segunda);
  const velha = linhaObrigatoria(semana, c.id);
  // Folguista não é montado: a correção não o escala em outros dias. Só diz se a semana dele está certa.
  if (c.folguista) return validar(ctx, c, velha, segunda).valido5x2;
  const passou = (d: number) => somarDias(segunda, d) < ctx.hoje;
  const tentativas: ManterDia[] = [
    (x, d) => passou(d) || !!x.manual || x.tipo === 'AUSENCIA',
    (x, d) => passou(d) || x.tipo === 'AUSENCIA',
    x => x.tipo === 'AUSENCIA',
  ];
  // Só no turno cadastrado. Se não fechar, devolve false: nunca troca o turno da pessoa.
  for (const manter of tentativas) {
    semana[c.id] = velha;
    montar(ctx, segunda, [c], true, manter);
    if (validar(ctx, c, linhaObrigatoria(semana, c.id), segunda).valido5x2) return true;
    semana[c.id] = velha;
    const achada = buscar(ctx, c, segunda, manter);
    if (achada) {
      semana[c.id] = achada;
      return true;
    }
  }
  semana[c.id] = velha;
  // Só fecha mexendo também na semana seguinte: acerta esta primeiro e refaz a outra em cima dela.
  const seguinteIso = somarDias(segunda, 7);
  const depois = ctx.semanas.get(seguinteIso);
  const proximaVelha = depois?.[c.id];
  // Semana seguinte publicada não muda (só reabrindo com motivo).
  if (!depois || !proximaVelha || ctx.congelados[seguinteIso]) return false;
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- tira a pessoa da semana seguinte só durante a tentativa
  delete depois[c.id];
  const ok = corrigir(ctx, c, segunda);
  depois[c.id] = proximaVelha;
  if (ok && (validar(ctx, c, proximaVelha, seguinteIso).valido5x2 || corrigir(ctx, c, seguinteIso))) return true;
  semana[c.id] = velha;
  depois[c.id] = proximaVelha;
  return false;
}
