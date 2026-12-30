// Escaleto: explica, não decide. Quem diz se algo está certo é o motor (regra 9 do CLAUDE.md).
// Camada 1: cada problema do motor em linguagem simples, com o botão para corrigir.
// Camada 3: avisos de calendário (semana não publicada, feriado chegando, pessoa perto do limite).
// Funções puras: recebem o que a tela já calculou.
import { escolherPacote, formatarHoras, minutosLiquidos, NOMES_DIAS_COMPLETOS, somarDias, validarSemana, type Celula, type DiaDaLoja, type EntradaMotor, type Falta, type Problema, type ResumoSemana, type Turno } from '@escalafacil/motor';
import type { Semana } from '@escalafacil/tipos';

/** O que o botão do item faz. A tela decide como executar. */
export type AcaoDoEscaleto =
  | { tipo: 'corrigir'; colaboradorId: string }
  | { tipo: 'corrigir-todas'; colaboradores: string[] }
  | { tipo: 'revisar-turnos' }
  | { tipo: 'cobrir'; setorId: string; dia: number; turnoId: string }
  | { tipo: 'montar-turno'; turnoId: string }
  | { tipo: 'publicar' };

export type ItemDoEscaleto = {
  chave: string;
  gravidade: 'bloqueia' | 'alerta' | 'aviso';
  titulo: string;
  texto: string;
  baseLegal?: string;
  /** Item de várias pessoas com o mesmo problema: o nome de cada uma. */
  pessoas?: string[];
  /** Item de um dia só (0 = segunda): na semana que atravessa o mês, aparece na página do mês dele. */
  dia?: number;
  acao?: { rotulo: string } & AcaoDoEscaleto;
};

/**
 * Quem lê: muda só o texto, para não mandar a pessoa fazer o que ela não pode. Só o dono muda a Loja; o gerente
 * de turno não publica; `leitura` só vê.
 */
export type QuemLe = 'dono' | 'loja' | 'turno' | 'leitura';

const noDia = (d: number) => `${d > 4 ? 'no' : 'na'} ${(NOMES_DIAS_COMPLETOS[d] ?? '').toLowerCase()}`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Até este número de pessoas, um aviso para cada; acima disso, um aviso só para todas. */
const MAX_AVISOS_IGUAIS = 3;

/**
 * Camada 1: problemas do motor, os que bloqueiam primeiro. Um item por pessoa e regra; quando duas pessoas ou mais
 * têm o mesmo problema (mesma regra e mesma mensagem), um item só, com o nome de cada uma.
 */
export function explicarProblemas(problemas: Problema[], nomes: Record<string, string>, quem: QuemLe = 'dono'): ItemDoEscaleto[] {
  const itens = umPorPessoa(problemas, nomes, quem);
  const iguais = new Map<string, ItemDaPessoa[]>();
  itens.forEach(i => iguais.set(i.mesmo, [...(iguais.get(i.mesmo) ?? []), i]));
  return itens.flatMap(({ mesmo, id, nome, mensagem, item }): ItemDoEscaleto[] => {
    const grupo = iguais.get(mesmo) ?? [];
    if (!id || grupo.length < 2) return [item];
    if (grupo[0]?.id !== id) return []; // já entrou com a primeira pessoa
    return [{
      ...item, chave: `iguais|${mesmo}`, titulo: comQuantas(grupo.length, nome, mensagem), pessoas: grupo.map(g => g.nome),
      acao: { tipo: 'corrigir-todas', colaboradores: grupo.map(g => g.id), rotulo: 'Corrigir todas' },
    }];
  });
}

/** `id` vazio: problema do turno, que já aparece uma vez só. */
type ItemDaPessoa = { mesmo: string; id: string; nome: string; mensagem: string; item: ItemDoEscaleto };

function umPorPessoa(problemas: Problema[], nomes: Record<string, string>, quem: QuemLe): ItemDaPessoa[] {
  const vistos = new Set<string>();
  const itens: ItemDaPessoa[] = [];
  for (const p of [...problemas].sort((a, b) => (a.gravidade === b.gravidade ? 0 : a.gravidade === 'bloqueia' ? -1 : 1))) {
    // Horas demais só por causa do horário do turno: o conserto é no turno, não na pessoa.
    const semanalDoTurno = p.regra === 'limite-semanal' && p.doTurno;
    const doTurno = p.doTurno;
    // Problema do turno se repete em toda pessoa daquele turno: mostra uma vez só.
    const chave = doTurno ? `${p.regra}|${p.mensagem}` : `${p.colaboradorId}|${p.regra}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const nome = nomes[p.colaboradorId] ?? 'Uma pessoa';
    itens.push({ mesmo: `${p.gravidade}|${p.regra}|${p.mensagem}`, id: doTurno ? '' : p.colaboradorId, nome, mensagem: p.mensagem, item: {
      chave,
      gravidade: p.gravidade,
      titulo: semanalDoTurno ? comQuantas(problemas.filter(x => x.regra === p.regra && x.mensagem === p.mensagem).length, nome, p.mensagem)
        : doTurno ? p.mensagem : `${nome}: ${p.mensagem}`,
      texto: semanalDoTurno ? `O horário do turno passa do limite da lei, e assim a semana não pode ser publicada. ${quem === 'dono' ? 'Ajuste o turno em Loja e a semana de todos se acerta.' : 'Quem ajusta o horário do turno é o dono, em Loja.'}` : p.explicacao,
      baseLegal: p.baseLegal,
      acao: doTurno
        ? { tipo: 'revisar-turnos', rotulo: 'Revisar o turno' }
        : { tipo: 'corrigir', colaboradorId: p.colaboradorId, rotulo: `Corrigir a semana de ${nome.split(' ')[0] ?? nome}` },
    } });
  }
  return itens;
}

const comQuantas = (n: number, nome: string, mensagem: string) => (n > 1 ? `${n} pessoas: ${mensagem.charAt(0).toLowerCase()}${mensagem.slice(1)}` : `${nome}: ${mensagem}`);

/**
 * O "e mais" da faixa de cima da Escala, para os itens que não couberam nela. Diz o que são, para "e mais 1"
 * não parecer "mais 1 pessoa": faltas de gente ("e mais 3 faltas") e problemas nas regras ("e mais 1 problema").
 */
export function eMais(resto: ItemDoEscaleto[]): string {
  if (!resto.length) return '';
  const faltas = resto.filter(i => i.chave.startsWith('falta|')).length;
  const outros = resto.length - faltas;
  const partes = [
    faltas ? `${faltas} ${faltas === 1 ? 'falta' : 'faltas'}` : '',
    outros ? `${outros} ${outros === 1 ? 'problema' : 'problemas'}` : '',
  ].filter(Boolean);
  return `e mais ${partes.join(' e ')}`;
}

/** Quando a pessoa trabalha em outra loja, o aparelho não vê o horário de lá: não dá para dizer que não há nada (achado 4.1). */
export const CONFERENCIA_INCOMPLETA = 'Não achei problema nas regras que confiro aqui. O descanso entre lojas o servidor confere ao publicar.';

/**
 * O que a correção sugerida resolve e o que ainda sobra de bloqueio, conferido pelo motor com a semana corrigida
 * (achado 4.2). A janela de Corrigir mostra as duas listas, em vez de prometer que a semana fica certa.
 */
export function efeitoDaCorrecao(entrada: EntradaMotor, colab: string, r: { semana: Celula[]; semanaSeguinte?: Celula[] | undefined }): { resolve: string[]; sobra: string[] } {
  const daPessoa = (p: Problema) => p.colaboradorId === colab && p.gravidade === 'bloqueia';
  const antes = validarSemana(entrada).problemas.filter(daPessoa);
  const depois = validarSemana({
    ...entrada,
    semana: { ...entrada.semana, [colab]: r.semana },
    ...(r.semanaSeguinte ? { semanaSeguinte: { ...entrada.semanaSeguinte, [colab]: r.semanaSeguinte } } : {}),
  }).problemas.filter(daPessoa);
  return {
    resolve: [...new Set(antes.filter(p => !depois.some(q => q.regra === p.regra)).map(p => p.mensagem))],
    sobra: [...new Set(depois.map(p => p.mensagem))],
  };
}

/** O que a janela de publicar diz. Nunca afirma que a semana está na lei: diz o que foi conferido e o que não foi. */
export function textoParaPublicar(o: { alertas: number; semExternas: boolean; foraSemHorario?: boolean }): string {
  const trava = 'Depois de publicada, só muda reabrindo com um motivo.';
  if (o.alertas) return `Nada impede publicar, mas confira antes ${o.alertas === 1 ? 'este ponto' : 'estes pontos'} de atenção. ${trava}`;
  if (o.semExternas) return `Não deu para conferir aqui as horas em outras lojas. O servidor confere de novo ao publicar. ${trava}`;
  // O app recebe das outras lojas só os minutos, sem o horário: o descanso entre lojas fica para o servidor (achado 4.1).
  if (o.foraSemHorario) return `${CONFERENCIA_INCOMPLETA} ${trava}`;
  return `Não achei nada fora das regras que o EscalaFácil confere, e os mínimos estão cobertos. Confira férias e feriados da sua cidade. ${trava}`;
}

/**
 * Faltas de gente por setor, como itens do Escaleto (com o botão de ver quem cobre). As faltas já vêm do
 * motor com o mínimo do dia (faltasDaSemana); com `dias` (diasDaSemana), o texto diz o mínimo do dia e,
 * quando é uma data especial, o nome dela. `somando`: a tela mostra um turno só, e o mínimo "por dia" leva
 * a observação de que soma todos.
 */
export function explicarFaltas(faltas: Falta[], setores: Record<string, string>, turnos: Record<string, string>, dias: DiaDaLoja[] = [], somando = false, quem: QuemLe = 'dono'): ItemDoEscaleto[] {
  const cobrir = quem === 'leitura' ? '' : ' Veja quem pode cobrir sem sair da regra.';
  const texto = (f: Falta) => {
    const dia = dias[f.dia];
    const minimo = dia?.minimos[f.setorId];
    if (dia?.dataEspecial && minimo !== undefined) {
      return `${dia.dataEspecial}: nesse dia o mínimo de ${setores[f.setorId] ?? 'o setor'} é ${minimo} ${minimo === 1 ? 'pessoa' : 'pessoas'}${f.turnoId ? ' por turno' : ''} (data especial em Loja).${cobrir}`;
    }
    return `O setor ficou abaixo do mínimo ${quem === 'dono' ? 'que você definiu' : 'definido'} em Loja.${cobrir}`;
  };
  return faltas.map(f => ({
    chave: `falta|${f.setorId}|${f.dia}|${f.turnoId}`,
    dia: f.dia,
    gravidade: 'alerta' as const,
    titulo: `${f.falta > 1 ? `Faltam ${f.falta} pessoas` : 'Falta 1 pessoa'} em ${setores[f.setorId] ?? 'um setor'}${f.turnoId ? ` no turno ${turnos[f.turnoId] ?? ''}` : ''} ${noDia(f.dia)}${somando && !f.turnoId ? ', somando todos os turnos' : ''}`,
    texto: texto(f),
    acao: { tipo: 'cobrir', setorId: f.setorId, dia: f.dia, turnoId: f.turnoId, rotulo: 'Ver quem pode cobrir' },
  }));
}

/** Montando turno a turno, o que ainda falta montar: sem isso, a semana pareceria pronta só com os outros turnos. */
export function explicarTurnosSemEscala(sem: { turno: Pick<Turno, 'id' | 'nome'>; pessoas: number }[]): ItemDoEscaleto[] {
  return sem.map(({ turno, pessoas }) => ({
    chave: `sem-escala|${turno.id}`, gravidade: 'alerta' as const,
    titulo: `O turno ${turno.nome} ainda não foi montado (${pessoas} ${pessoas === 1 ? 'pessoa' : 'pessoas'})`,
    texto: 'Ninguém deste turno tem escala nesta semana. Se publicar assim, essas pessoas ficam de fora.',
    acao: { tipo: 'montar-turno', turnoId: turno.id, rotulo: `Montar o turno ${turno.nome}` },
  }));
}

/** Camada 3: avisos de calendário para a semana aberta na tela. */
export function avisosDaSemana(o: {
  entrada: EntradaMotor; resumo: ResumoSemana; dias: DiaDaLoja[]; semana: Semana | null; temEscala: boolean; nomes: Record<string, string>; quem?: QuemLe;
  /** A loja nunca publicou uma semana: nenhuma outra entra na conta desta. */
  nenhumaPublicada?: boolean;
  /** Rascunho da semana seguinte: quem passa da regra lá por causa desta semana. Não trava nada aqui. */
  naSeguinte?: { nome: string; pessoas: string[] };
}): ItemDoEscaleto[] {
  const { entrada, resumo, dias, semana, temEscala, nomes, quem = 'dono' } = o;
  const hoje = entrada.hoje;
  const itens: ItemDoEscaleto[] = [];
  const fim = somarDias(entrada.segunda, 6);
  // Semana em curso ou que começa em até 7 dias, com escala, ainda não publicada.
  if (temEscala && semana?.status !== 'publicada' && fim >= hoje && entrada.segunda <= somarDias(hoje, 7)) {
    itens.push({
      chave: 'nao-publicada', gravidade: 'aviso',
      titulo: entrada.segunda <= hoje ? 'Esta semana ainda não foi publicada' : 'A próxima semana ainda não foi publicada',
      texto: `A equipe só recebe a escala depois de publicada. ${quem === 'turno' ? 'Quando terminar, marque o seu turno como pronto.' : quem === 'leitura' ? 'Quem publica é o gerente, o supervisor ou o dono.' : 'Confira os avisos e publique.'}`,
      ...(quem === 'dono' || quem === 'loja' ? { acao: { tipo: 'publicar' as const, rotulo: 'Publicar a semana' } } : {}),
    });
  }
  if (temEscala && o.nenhumaPublicada) {
    itens.push({
      chave: 'primeira-semana', gravidade: 'aviso',
      titulo: 'A contagem de domingos e folgas começa na primeira semana publicada',
      texto: 'Esta loja ainda não publicou nenhuma semana, então nada de outra semana entra na conta desta. Quando a primeira for publicada, as seguintes passam a seguir os domingos e as folgas dela.',
    });
  }
  if (o.naSeguinte?.pessoas.length) {
    const { nome, pessoas } = o.naSeguinte;
    itens.push({
      chave: 'semana-seguinte', gravidade: 'aviso',
      titulo: `Na semana seguinte (${nome}), ${pessoas.length === 1 ? '1 pessoa vai precisar' : `${pessoas.length} pessoas vão precisar`} de ajuste`,
      texto: 'Ela está em rascunho e não trava esta. Por causa dos domingos e dos dias trabalhados aqui, a escala de lá passaria da regra. Termine esta primeiro e depois corrija a outra, que mostra um botão para isso.',
      pessoas: pessoas.map(id => nomes[id] ?? id),
    });
  }
  // Feriado nesta semana, de hoje em diante.
  dias.forEach((d, i) => {
    if (!d.feriado || d.data < hoje) return;
    const como = d.fechado ? 'a loja fica fechada' : d.feriadoQueConta ? 'a loja abre, e quem não trabalha descansa no feriado sem perder as 2 folgas' : 'é tratado como dia normal na escala';
    itens.push({
      chave: `feriado|${d.data}`, gravidade: 'aviso', dia: i,
      titulo: `${d.feriado.nome} ${noDia(i)} (${ddmm(d.data)})`,
      texto: `Neste feriado ${como}. ${quem === 'dono' ? 'Você muda isso em Loja, nos feriados.' : 'Quem muda isso é o dono, em Loja.'}`,
    });
  });
  // Pessoa sem problema apontado, a 1 hora ou menos do limite semanal, e fora da jornada normal dela: quem faz só a semana
  // cheia do turno de costume (5 × 8h24 = 42h) está onde devia, e o aviso repetido para a equipe toda esconderia o que importa.
  const pacote = escolherPacote(entrada.pacotes, entrada.segunda, { antecipar: !!entrada.loja.anteciparFase40h });
  // Folguista não tem limite da semana (só o do dia): não entra neste aviso.
  const folguistas = new Set(entrada.colaboradores.filter(c => c.folguista).map(c => c.id));
  const diasNormais = 7 - pacote.folgasPorSemana;
  const naJornadaNormal = (id: string, minutos: number) => {
    if ((entrada.horasExternas[id] ?? []).some(j => j.data >= entrada.segunda && j.data <= fim)) return false;
    const padrao = entrada.colaboradores.find(c => c.id === id)?.turnoPadraoId;
    const turno = entrada.loja.turnos.find(t => t.id === padrao);
    return !!turno && minutos <= diasNormais * minutosLiquidos(turno);
  };
  const perto = Object.entries(resumo.porColaborador).filter(([id, r]) => {
    if (folguistas.has(id) || naJornadaNormal(id, r.minutosTrabalhados)) return false;
    const sobra = pacote.limiteSemanalMin - r.minutosTrabalhados;
    return r.valido && sobra >= 0 && sobra <= 60;
  });
  if (perto.length > MAX_AVISOS_IGUAIS) {
    itens.push({
      chave: 'limite', gravidade: 'aviso',
      titulo: `${perto.length} pessoas estão perto do limite da semana`,
      texto: `Elas já têm quase todas as ${formatarHoras(pacote.limiteSemanalMin)} permitidas. Hora extra ou mais um dia passa do limite.`,
    });
  } else {
    for (const [id, r] of perto) {
      itens.push({
        chave: `limite|${id}`, gravidade: 'aviso',
        titulo: `${nomes[id] ?? 'Uma pessoa'} está perto do limite da semana`,
        texto: `${formatarHoras(r.minutosTrabalhados)} de ${formatarHoras(pacote.limiteSemanalMin)}. Qualquer hora a mais passa do limite.`,
      });
    }
  }
  return itens;
}
