// Regras da 5x2 (portadas da seção 4 do legado, sem mudar a lógica nem os textos).
// Cada função recebe o contexto da execução; nada aqui lê relógio, banco ou tela.
import {
  abreNo, contaComoFeriado, diaFechado, externasNoDia, feriadoNaData, intervalosExternos, linhaDe,
  minutosExternos, pacoteDaSemana, pacoteDeHoje, temExterna, trabalhou, turnoDaSemana, type Contexto, type LojaNaData,
} from './contexto.js';
import { diaMesBr, somarDias, posicaoDoDomingo } from './datas.js';
import type { PacoteRegras } from './pacote.js';
import { formatarHoras, intervalo, minutosLiquidos, noDiaDaSemana, nomeCurtoDoDia, nomeDoDia, paraHorario } from './tempo.js';
import type { Celula, Colaborador, Segmento, Turno } from './tipos.js';

/** Um problema encontrado: `chave` identifica a regra (e o dia), `tamanho` mede a gravidade. */
export type Ocorrencia = { chave: string; tamanho: number; texto: string; doTurno: boolean };

export type Validacao = {
  valido: boolean;
  /** Dentro da 5x2, sem contar o que vem do horário do turno (guia a montagem; não autoriza publicar). */
  valido5x2: boolean;
  ocorrencias: Ocorrencia[];
  avisos: string[];
  diasTrabalhados: number;
  folgas: number;
  maxSeguidos: number;
  minutos: number;
};

export type Historico = {
  seguidos: number;
  domingos: number;
  /** Último dia trabalhado antes da semana (posição em relação ao primeiro dia dela, negativa). */
  ultimo: { dia: number; turnoId: string; externo: boolean } | null;
};

/** Loja como está agora (os turnos de cada dia são procurados aqui, como no legado). */
export const lojaAtual = (ctx: Contexto): LojaNaData =>
  ({ dias: ctx.loja.dias, turnos: ctx.loja.turnos, modo: ctx.loja.modo, cidadeId: ctx.loja.cidadeId });

/** Domingos seguidos que a pessoa pode trabalhar. Sexo não informado: a regra mais protetora. */
export function maxDomingosSeguidos(c: Colaborador, segmento: Segmento, p: PacoteRegras): number {
  if (c.sexo !== 'M') return c.sexo === 'F' ? p.domingosSeguidos.mulher : p.domingosSeguidos.naoInformado;
  return segmento === 'comercio' ? p.domingosSeguidos.homemComercio : p.domingosSeguidos.homemServicos;
}

/**
 * O que a pessoa já trabalhou antes desta semana, lido das semanas anteriores.
 * Os campos informados à mão valem para a semana em que foram informados
 * (ou para a primeira semana com escala, se nunca foram editados): contam até a véspera de `semanaDoHistorico`, que é a
 * segunda depois do último domingo informado. Na semana que começa no domingo, essa véspera é o primeiro dia dela.
 */
export function historico(ctx: Contexto, c: Colaborador, segunda: string): Historico {
  const manualDias = Number(c.diasSeguidosAntes) || 0;
  const manualDomingos = Number(c.domingosSeguidosAntes) || 0;
  let seguidos = 0, domingos = 0, minSeguidos = 0, minDomingos = 0;
  let diasAbertos = true, domingosAbertos = true;
  let ultimo: Historico['ultimo'] = null;
  let atual = segunda;
  const dom = posicaoDoDomingo(segunda);
  const desde = c.semanaDoHistorico ?? '';
  // O último domingo informado é o que abre esta semana: ele está na escala, e antes dele vai um a menos.
  if (desde && desde === somarDias(segunda, 1)) {
    minSeguidos = Math.max(0, manualDias - 1);
    minDomingos = Math.max(0, manualDomingos - 1);
  }

  for (let volta = 1; volta <= 60; volta++) {
    const anteriorIso = somarDias(atual, -7);
    const anterior = linhaDe(ctx, anteriorIso, c.id);
    const ehReferencia = c.semanaDoHistorico
      ? c.semanaDoHistorico === atual
      : !anterior && ![...ctx.semanas.keys()].some(w => w < atual && ctx.semanas.get(w)?.[c.id]);
    if (ehReferencia) {
      if (diasAbertos) minSeguidos = seguidos + manualDias;
      if (domingosAbertos) minDomingos = domingos + manualDomingos;
    }
    const externa = [0, 1, 2, 3, 4, 5, 6].some(d => externasNoDia(ctx, c.id, somarDias(anteriorIso, d)).length);
    const naSemana = (d: number) => !!desde && desde === somarDias(anteriorIso, d + 1) && d < 6;
    if (!anterior && !externa) {
      // Sem escala na semana em que o informado termina: os dias depois dele não se conhecem, mas os domingos valem.
      if (domingosAbertos && naSemana(dom)) minDomingos = domingos + manualDomingos;
      break;
    }
    const linha = anterior ?? [];
    for (let d = 6; d >= 0; d--) {
      if (naSemana(d)) {
        if (diasAbertos) minSeguidos = seguidos + manualDias;
        if (domingosAbertos) minDomingos = domingos + manualDomingos;
      }
      if (trabalhou(ctx, c.id, anteriorIso, d, linha[d])) {
        if (diasAbertos) seguidos++;
        if (!ultimo) {
          const turnoAqui = linha[d]?.tipo === 'TURNO';
          ultimo = { dia: d - 7 * volta, turnoId: turnoAqui ? (linha[d]?.turnoId ?? '') : '', externo: !turnoAqui };
        }
      } else {
        diasAbertos = false;
      }
      // A regra é da pessoa: domingo trabalhado em outra loja também conta.
      if (d === dom) { if (trabalhou(ctx, c.id, anteriorIso, d, linha[d])) { if (domingosAbertos) domingos++; } else domingosAbertos = false; }
    }
    atual = anteriorIso;
    if (!diasAbertos && !domingosAbertos) break;
  }
  return { seguidos: Math.max(seguidos, minSeguidos), domingos: Math.max(domingos, minDomingos), ultimo };
}

/** Domingos seguidos se a pessoa trabalhar no domingo desta semana. */
export function domingosSeguidos(ctx: Contexto, c: Colaborador, segunda: string): number {
  let seq = historico(ctx, c, segunda).domingos + 1;
  const dom = posicaoDoDomingo(segunda);
  const domingoTrabalhado = (w: string) => linhaDe(ctx, w, c.id)?.[dom]?.tipo === 'TURNO' || temExterna(ctx, c.id, w, dom);
  for (let w = somarDias(segunda, 7); domingoTrabalhado(w); w = somarDias(w, 7)) seq++;
  return seq;
}

/** Dias seguidos trabalhados no começo da semana (para a sequência que vem da semana anterior). */
function seguidosNoComeco(ctx: Contexto, c: Colaborador, segunda: string): number {
  const linha = linhaDe(ctx, segunda, c.id) ?? [];
  let n = 0;
  for (let d = 0; d < 7 && trabalhou(ctx, c.id, segunda, d, linha[d]); d++) n++;
  return n;
}

/**
 * Dias de trabalho da semana 5x2: { min, max }.
 * EC 141/2026 e Portaria MTE 2.041/2026, art. 4º: 2 repousos em cada semana. O feriado é um
 * direito à parte, então não conta como uma das 2 folgas (fora o domingo, que já é repouso).
 */
export function cota(ctx: Contexto, c: Colaborador, celulas: Celula[], segunda: string) {
  const p = pacoteDaSemana(ctx, segunda);
  // A regra é da pessoa: dia trabalhado em outra loja também é dia de trabalho na 5x2.
  const externo = (d: number) => temExterna(ctx, c.id, segunda, d);
  const ocupado = (d: number) => celulas[d]?.tipo === 'TURNO' || celulas[d]?.tipo === 'AUSENCIA' || externo(d);
  const dom = posicaoDoDomingo(segunda);
  let feriados = 0;
  let abertos: number[] = [];
  for (let d = 0; d < 7; d++) {
    // Feriado como "dia normal na escala" (OPEN_NORMAL) não mexe na cota.
    const conta = contaComoFeriado(feriadoNaData(ctx, ctx.loja, somarDias(segunda, d)));
    if (d !== dom && conta && abreNo(ctx, segunda, d) && !ocupado(d)) feriados++;
    if (!diaFechado(ctx, segunda, d) && !(d !== dom && conta && !ocupado(d))) abertos.push(d);
  }
  if (!diaFechado(ctx, segunda, dom) && !ocupado(dom)
    && domingosSeguidos(ctx, c, segunda) > maxDomingosSeguidos(c, ctx.loja.segmento, p)) abertos = abertos.filter(d => d !== dom);
  const max = 7 - p.folgasPorSemana - feriados;
  let min = Math.min(max, abertos.length);
  // Quem já vem de dias seguidos pode não caber em todos: vale o máximo sem passar do limite de dias seguidos.
  const ocupados = [0, 1, 2, 3, 4, 5, 6].filter(ocupado).length;
  if (ocupados < min) {
    const antes = historico(ctx, c, segunda).seguidos;
    const depois = seguidosNoComeco(ctx, c, somarDias(segunda, 7));
    const cabe = (mascara: number) => {
      let seq = antes;
      for (let d = 0; d < 7; d++) {
        seq = abertos.some((x, i) => x === d && (mascara >> i & 1)) || externo(d) ? seq + 1 : 0;
        if (seq > p.maxDiasSeguidos) return false;
      }
      return seq + (seq ? depois : 0) <= p.maxDiasSeguidos;
    };
    let melhor = 0;
    for (let mascara = 0; mascara < 2 ** abertos.length; mascara++) {
      const n = mascara.toString(2).split('1').length - 1;
      if (n > melhor && n <= min && cabe(mascara)) melhor = n;
    }
    min = melhor;
  }
  return { min, max, feriados };
}

/** Alertas do próprio turno (só avisa, nunca altera): limite diário e pausa da CLT, art. 71. */
export function alertasDoTurno(t: Turno | null, p: PacoteRegras): Ocorrencia[] {
  if (!t) return [];
  const [de, ate] = intervalo(t.inicio, t.fim);
  const pausa = Math.max(0, Number(t.pausaMin) || 0);
  const liquido = Math.max(0, ate - de - pausa);
  const nome = t.nome || 'sem nome';
  const { acimaDeMinCurta, pausaCurtaMin, acimaDeMinLonga, pausaLongaMin, pausaMaximaMin } = p.pausa;
  const lista: Ocorrencia[] = [];
  const add = (chave: string, tamanho: number, texto: string) => lista.push({ chave, tamanho, texto, doTurno: true });
  if (liquido > p.limiteDiarioMin) {
    add(`shift-daily:${t.id}`, liquido, `O turno ${nome} tem ${formatarHoras(liquido)} de trabalho. O limite é ${formatarHoras(p.limiteDiarioMin)} por dia.`);
  }
  if (liquido > acimaDeMinLonga && pausa < pausaLongaMin) {
    add(`shift-break-min:${t.id}`, pausaLongaMin - pausa, `O turno ${nome} tem ${formatarHoras(liquido)} de trabalho e ${pausa} min de pausa. Acima de ${formatarHoras(acimaDeMinLonga)}, a pausa mínima é de ${formatarHoras(pausaLongaMin)}.`);
  } else if (liquido > acimaDeMinCurta && liquido <= acimaDeMinLonga && pausa < pausaCurtaMin) {
    add(`shift-break-min:${t.id}`, pausaCurtaMin - pausa, `O turno ${nome} tem ${formatarHoras(liquido)} de trabalho e ${pausa} min de pausa. Acima de ${formatarHoras(acimaDeMinCurta)}, a pausa mínima é de ${formatarHoras(pausaCurtaMin)}.`);
  }
  if (pausa > pausaMaximaMin) {
    add(`shift-break-max:${t.id}`, pausa, `O turno ${nome} tem ${pausa} min de pausa. Sem acordo coletivo, o máximo é ${formatarHoras(pausaMaximaMin)}.`);
  }
  return lista;
}

/** Alertas do turno na semana informada, ou como ele é editado hoje. */
export const alertasDoTurnoNa = (ctx: Contexto, t: Turno | null, segunda?: string): Ocorrencia[] =>
  alertasDoTurno(t, segunda ? pacoteDaSemana(ctx, segunda) : pacoteDeHoje(ctx));

/** Deixa o turno no limite da lei de hoje. Devolve uma cópia; não altera o turno recebido. */
export function ajustarTurnoNoContexto(ctx: Contexto, t: Turno): { turno: Turno; mudou: boolean } {
  const p = pacoteDeHoje(ctx);
  const [de, ate] = intervalo(t.inicio, t.fim);
  const periodo = ate - de;
  let pausa = Math.min(p.pausa.pausaMaximaMin, Math.max(0, Number(t.pausaMin) || 0));
  if (periodo - pausa > p.pausa.acimaDeMinLonga) pausa = Math.max(p.pausa.pausaLongaMin, pausa);
  else if (periodo - pausa > p.pausa.acimaDeMinCurta) pausa = Math.max(p.pausa.pausaCurtaMin, pausa);
  const fim = periodo - pausa > p.limiteDiarioMin ? paraHorario(de + p.limiteDiarioMin + pausa) : t.fim;
  const mudou = pausa !== Number(t.pausaMin) || fim !== t.fim;
  return { turno: { ...t, pausaMin: pausa, fim }, mudou };
}

/**
 * Validação de uma semana de uma pessoa, considerando as semanas vizinhas já escaladas
 * e, no modo compartilhada, as jornadas em outras lojas.
 */
export function validar(ctx: Contexto, c: Colaborador, celulas: Celula[], segunda: string): Validacao {
  if (c.folguista) return validarFolguista(ctx, c, celulas, segunda);
  const ocorrencias: Ocorrencia[] = [];
  const add = (chave: string, tamanho: number, texto: string, doTurno = false) => ocorrencias.push({ chave, tamanho, texto, doTurno });
  const usados = new Map<string, Turno>();
  let limitados = 0;
  const avisos: string[] = [];
  const hist = historico(ctx, c, segunda);
  const seguinteIso = somarDias(segunda, 7);
  const proxima = linhaDe(ctx, seguinteIso, c.id) ?? [];
  const p = pacoteDaSemana(ctx, segunda);
  const loja = lojaAtual(ctx);
  const datas = [0, 1, 2, 3, 4, 5, 6].map(d => somarDias(segunda, d));

  let diasTrabalhados = 0, folgas = 0, minutos = 0, seguidos = hist.seguidos, maxSeguidos = 0;

  for (let d = 0; d < 7; d++) {
    const cel: Celula = celulas[d] ?? { tipo: 'FOLGA', turnoId: '' };
    const data = datas[d] ?? '';
    const feriado = feriadoNaData(ctx, loja, data);
    const externos = minutosExternos(ctx, c.id, data);

    if (cel.tipo === 'TURNO') {
      diasTrabalhados++;
      seguidos++;
      if (seguidos > maxSeguidos) maxSeguidos = seguidos;
      if (!abreNo(ctx, segunda, d)) add(`closed:${d}`, 1, `A loja não abre ${noDiaDaSemana(segunda, d)}.`);
      if (feriado?.regra === 'CLOSED') {
        add(`holiday:${d}`, 1, `A loja fecha no feriado de ${diaMesBr(data)} (${feriado.nome}).`);
      } else if (feriado?.regra === 'OPEN_COMP') {
        avisos.push(`${nomeDoDia(segunda, d)}: Feriado "${feriado.nome}" (adicional/compensação 100%).`);
      }
      const turno = turnoDaSemana(ctx, loja, segunda, cel.turnoId);
      const liquido = minutosLiquidos(turno);
      minutos += liquido;
      limitados += Math.min(liquido, p.limiteDiarioMin);
      if (turno) usados.set(turno.id, turno);
      if (externos && liquido + externos > p.limiteDiarioMin) {
        add(`daily:${d}`, liquido + externos, `Seriam ${formatarHoras(liquido + externos)} ${noDiaDaSemana(segunda, d)}, somando as lojas. O limite é ${formatarHoras(p.limiteDiarioMin)} por dia.`);
      }
    } else {
      if (cel.tipo === 'FOLGA') folgas++;
      // Jornada em outra loja (modo compartilhada) também conta como dia trabalhado na sequência.
      if (externasNoDia(ctx, c.id, data).length) {
        seguidos++;
        if (seguidos > maxSeguidos) maxSeguidos = seguidos;
      } else {
        seguidos = 0;
      }
    }
    if (externos) {
      minutos += externos;
      limitados += Math.min(externos, p.limiteDiarioMin);
    }
    // Domingo trabalhado aqui ou em outra loja: o rodízio de domingos é da pessoa.
    if (d === posicaoDoDomingo(segunda) && (cel.tipo === 'TURNO' || externasNoDia(ctx, c.id, data).length)) {
      const seq = domingosSeguidos(ctx, c, segunda);
      const max = maxDomingosSeguidos(c, ctx.loja.segmento, p);
      if (seq > max) {
        // "Domingos alternados" só quando o pacote dá 1 domingo seguido às mulheres (achado 4.4).
        add('sunday', seq, `Seriam ${seq} domingos seguidos. ${c.sexo === 'F' ? (max === 1 ? 'A lei dá às mulheres folga em domingos alternados.' : `O máximo é ${max}.`)
          : c.sexo === 'M' ? `O máximo é ${max}.` : 'Informe o sexo em Equipe, porque a regra muda.'}`);
      }
    }
  }

  // Continua a sequência na semana seguinte, se ela já estiver escalada.
  for (let d = 0; d < 7 && seguidos > 0 && trabalhou(ctx, c.id, seguinteIso, d, proxima[d]); d++) {
    seguidos++;
    if (diasTrabalhados > 0 && seguidos > maxSeguidos) maxSeguidos = seguidos;
  }

  // Regime 5x2
  const q = cota(ctx, c, celulas, segunda);
  // Dia em outra loja (modo compartilhada) também tira uma das folgas.
  const diasExternos = [0, 1, 2, 3, 4, 5, 6].filter(d => celulas[d]?.tipo !== 'TURNO' && celulas[d]?.tipo !== 'AUSENCIA' && temExterna(ctx, c.id, segunda, d)).length;
  const escalados = celulas.filter(x => x?.tipo === 'TURNO' || x?.tipo === 'AUSENCIA').length + diasExternos;
  // Férias são descanso: completam a semana, mas não tiram as folgas de quem trabalha antes ou depois delas.
  const deTrabalho = escalados - celulas.filter(x => x?.ferias).length;
  const resto = 7 - escalados - q.feriados;
  const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'} de trabalho`;
  const texto5x2 = `${q.feriados ? 'Na semana com feriado' : 'Na escala 5x2'} são ${dias(q.min)}${q.feriados ? ', o feriado' : ''} e ${7 - q.min - q.feriados} folgas.`;
  if ((diasTrabalhados > 0 || diasExternos > 0) && deTrabalho > q.max) {
    add('regime', deTrabalho - q.max, `${resto > 0 ? 'Ficaria só 1 folga' : 'Ficaria sem folga'} na semana. ${texto5x2}`);
  }
  if (escalados < q.min) add('idle', q.min - escalados, `Seriam ${resto} folgas na semana. ${texto5x2}`);

  // Limite diário e pausa de cada turno usado (alerta do turno, sem repetir por dia)
  usados.forEach(t => alertasDoTurno(t, p).forEach(x => add(x.chave, x.tamanho, x.texto, true)));

  // Limite semanal. Se o excesso vem só de turno acima do limite diário, o conserto é no turno
  // (doTurno): continua impedindo publicar, mas não trava a montagem nem a mudança de um dia.
  if (minutos > p.limiteSemanalMin) {
    add('weekly', minutos, `Seriam ${formatarHoras(minutos)} na semana. O máximo é ${formatarHoras(p.limiteSemanalMin)}.`, limitados <= p.limiteSemanalMin);
  }

  // Dias seguidos (somando a semana anterior e a seguinte)
  if (maxSeguidos > p.maxDiasSeguidos) {
    add('consec', maxSeguidos, `Seriam ${maxSeguidos} dias seguidos de trabalho. O máximo é ${p.maxDiasSeguidos}.`);
  }

  // Descanso entre jornadas (11h / 35h / 59h), com o último turno da semana anterior e o primeiro da seguinte.
  type Faixa = { dia: number; inicio: number; fim: number };
  const faixaDoTurno = (turnoId: string, d: number): Faixa | null => {
    const t = turnoDaSemana(ctx, loja, somarDias(segunda, 7 * Math.floor(d / 7)), turnoId);
    if (!t) return null;
    const [a, b] = intervalo(t.inicio, t.fim);
    return { dia: d, inicio: d * 1440 + a, fim: d * 1440 + b };
  };
  const faixas: (Faixa | null)[] = [];
  if (hist.ultimo && !hist.ultimo.externo) faixas.push(faixaDoTurno(hist.ultimo.turnoId, hist.ultimo.dia));
  for (let d = 0; d < 7; d++) {
    const cel = celulas[d];
    if (cel?.tipo === 'TURNO') faixas.push(faixaDoTurno(cel.turnoId, d));
  }
  const primeiraSeguinte = proxima.findIndex(x => x?.tipo === 'TURNO');
  if (diasTrabalhados > 0 && primeiraSeguinte >= 0) faixas.push(faixaDoTurno(proxima[primeiraSeguinte]?.turnoId ?? '', 7 + primeiraSeguinte));
  let lista = faixas.filter((x): x is Faixa => !!x);
  const externas = intervalosExternos(ctx, c.id, segunda, -7, 13);
  if (externas.length) lista = [...lista, ...externas].sort((a, b) => a.inicio - b.inicio);

  const regrasDescanso: Record<number, { min: number; rotulo: string }> = {
    1: { min: p.descansoMin.semFolga, rotulo: '' },
    2: { min: p.descansoMin.umaFolga, rotulo: ', com 1 folga no meio' },
    3: { min: p.descansoMin.duasFolgas, rotulo: ', com 2 folgas no meio' },
  };
  const nomeDia = (d: number) => nomeCurtoDoDia(segunda, d);
  lista.forEach((atual, i) => {
    const anterior = lista[i - 1];
    const regra = anterior && regrasDescanso[atual.dia - anterior.dia];
    if (!anterior || !regra) return;
    const descanso = atual.inicio - anterior.fim;
    if (descanso < regra.min) {
      add(`rest:${atual.dia}`, regra.min - descanso, `Só ${formatarHoras(Math.max(0, descanso))} de descanso entre ${nomeDia(anterior.dia)} e ${nomeDia(atual.dia)}${regra.rotulo}. O mínimo é ${formatarHoras(regra.min)}.`);
    }
  });

  return {
    valido: ocorrencias.length === 0,
    valido5x2: ocorrencias.every(x => x.doTurno),
    ocorrencias,
    avisos,
    diasTrabalhados,
    folgas,
    maxSeguidos,
    minutos,
  };
}

/**
 * Folguista (autônomo, contrato por dia): vale só o limite de horas por dia, pelo turno em que foi
 * escalado (e, no modo compartilhada, somando as outras lojas). A loja fechada no dia continua valendo.
 * Não se aplicam 5x2, limite semanal, folgas, domingo, dias seguidos nem descanso entre jornadas.
 */
function validarFolguista(ctx: Contexto, c: Colaborador, celulas: Celula[], segunda: string): Validacao {
  const ocorrencias: Ocorrencia[] = [];
  const avisos: string[] = [];
  const p = pacoteDaSemana(ctx, segunda);
  const loja = lojaAtual(ctx);
  let diasTrabalhados = 0, folgas = 0, minutos = 0;
  for (let d = 0; d < 7; d++) {
    const cel: Celula = celulas[d] ?? { tipo: 'FOLGA', turnoId: '' };
    const data = somarDias(segunda, d);
    const externos = minutosExternos(ctx, c.id, data);
    minutos += externos;
    if (cel.tipo !== 'TURNO') { if (cel.tipo === 'FOLGA') folgas++; continue; }
    diasTrabalhados++;
    const feriado = feriadoNaData(ctx, loja, data);
    if (!abreNo(ctx, segunda, d)) ocorrencias.push({ chave: `closed:${d}`, tamanho: 1, texto: `A loja não abre ${noDiaDaSemana(segunda, d)}.`, doTurno: false });
    if (feriado?.regra === 'CLOSED') ocorrencias.push({ chave: `holiday:${d}`, tamanho: 1, texto: `A loja fecha no feriado de ${diaMesBr(data)} (${feriado.nome}).`, doTurno: false });
    else if (feriado?.regra === 'OPEN_COMP') avisos.push(`${nomeDoDia(segunda, d)}: Feriado "${feriado.nome}" (adicional/compensação 100%).`);
    const liquido = minutosLiquidos(turnoDaSemana(ctx, loja, segunda, cel.turnoId));
    minutos += liquido;
    if (liquido + externos > p.limiteDiarioMin) {
      ocorrencias.push({ chave: `daily:${d}`, tamanho: liquido + externos, doTurno: false,
        texto: `Seriam ${formatarHoras(liquido + externos)} ${noDiaDaSemana(segunda, d)}${externos ? ', somando as lojas' : ''}. O limite é ${formatarHoras(p.limiteDiarioMin)} por dia.` });
    }
  }
  return { valido: !ocorrencias.length, valido5x2: !ocorrencias.length, ocorrencias, avisos, diasTrabalhados, folgas, maxSeguidos: 0, minutos };
}

/**
 * Só os problemas que a mudança cria ou piora: um problema antigo não impede o gestor de corrigir
 * a semana aos poucos. Alertas do turno configurado não travam.
 */
export function novasOcorrencias(ctx: Contexto, c: Colaborador, atual: Celula[], candidata: Celula[], segunda: string): Ocorrencia[] {
  const antes = validar(ctx, c, atual, segunda).ocorrencias;
  return validar(ctx, c, candidata, segunda).ocorrencias
    .filter(x => !x.doTurno && !antes.some(b => b.chave === x.chave && b.tamanho >= x.tamanho));
}

/** Semanas desde o último domingo trabalhado (até 8), para o rodízio de domingos. */
export function semanasDesdeDomingo(ctx: Contexto, c: Colaborador, segunda: string): number {
  const dom = posicaoDoDomingo(segunda);
  for (let n = 1; n <= 8; n++) {
    const w = somarDias(segunda, -7 * n);
    if (linhaDe(ctx, w, c.id)?.[dom]?.tipo === 'TURNO' || temExterna(ctx, c.id, w, dom)) return n;
  }
  return Number(c.domingosSeguidosAntes) > 0 ? 8 : 9;
}
