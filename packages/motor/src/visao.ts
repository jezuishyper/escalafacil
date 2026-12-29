// Visão da semana para a tela: como a loja está em cada dia e onde falta gente.
// Porta de listGaps e afins do legado. Pura: só lê a entrada.
import { contaComoFeriado, criarContexto, diaFechado, feriadoNaData, linhaDe, lojaNoDia, setorNoDia, turnosNoDia, vindosDeFora, type Contexto } from './contexto.js';
import { somarDias } from './datas.js';
import { dataEspecialNoDia, minimoDoDia, modoMinimoEfetivo, turnoAtendeSetor } from './montagem.js';
import type { EntradaMotor, Feriado, Turno } from './tipos.js';

export type DiaDaLoja = {
  data: string;
  /** Loja fechada (dia sem funcionamento ou feriado com a loja fechada). */
  fechado: boolean;
  feriado: Feriado | null;
  /** Feriado com a loja aberta que conta como feriado (não trabalhar nele não é uma das 2 folgas). */
  feriadoQueConta: boolean;
  /** Turnos que valem no dia (dentro do horário da loja). */
  turnos: Turno[];
  /** Como o mínimo do setor é contado no dia, por setor. */
  modoMinimo: Record<string, 'turno' | 'dia'>;
  /** Mínimo de cada setor no dia (data especial > dia da semana > mínimo normal). */
  minimos: Record<string, number>;
  /** Nome da data especial do dia (ex.: "Véspera de Natal"); vazio quando não há. */
  dataEspecial: string;
};

export function diasDaSemana(entrada: EntradaMotor): DiaDaLoja[] {
  const ctx = criarContexto(entrada);
  return Array.from({ length: 7 }, (_, d) => diaNoContexto(ctx, entrada.segunda, d));
}

function diaNoContexto(ctx: Contexto, segunda: string, d: number): DiaDaLoja {
  const data = somarDias(segunda, d);
  const loja = lojaNoDia(ctx, segunda, d);
  const feriado = feriadoNaData(ctx, ctx.loja, data);
  const fechado = diaFechado(ctx, segunda, d);
  const configDoDia = { ...ctx.loja, ...loja };
  return {
    data, fechado, feriado,
    feriadoQueConta: !fechado && contaComoFeriado(feriado),
    turnos: turnosNoDia(loja, d),
    modoMinimo: Object.fromEntries(ctx.loja.setores.map(s => [s.id, modoMinimoEfetivo(configDoDia, s)])),
    minimos: Object.fromEntries(ctx.loja.setores.map(s => [s.id, minimoDoDia(ctx.loja, s, data, d)])),
    dataEspecial: dataEspecialNoDia(ctx.loja, data)?.nome ?? '',
  };
}

export type Falta = { setorId: string; dia: number; /** Quantas pessoas faltam. */ falta: number; /** Vazio = mínimo do dia todo. */ turnoId: string };

/**
 * Dias abertos em que algum setor ficou abaixo do mínimo do dia (data especial > dia da semana > normal): no dia todo ou, quando o mínimo é por
 * turno, em cada turno do dia liberado para o setor (`Turno.setores`). Só conta setores com alguém na semana, da loja ou vindo de outra.
 * O folguista conta no setor do dia em que foi escalado (setorNoDia).
 */
export function faltasDaSemana(entrada: EntradaMotor): Falta[] {
  const ctx = criarContexto(entrada);
  const s = entrada.segunda;
  const faltas: Falta[] = [];
  for (const setor of ctx.loja.setores) {
    const naSemana = ctx.colaboradores.filter(c => linhaDe(ctx, s, c.id));
    const equipe = naSemana.filter(c => (c.folguista ? (linhaDe(ctx, s, c.id) ?? []).some(x => x.tipo === 'TURNO' && setorNoDia(c, x) === setor.id) : c.setorId === setor.id));
    if (!equipe.length && !ctx.quemVem.some(v => v.setorId === setor.id)) continue;
    const trabalhando = (d: number, turnoId = '') => naSemana.filter(c => {
      const cel = linhaDe(ctx, s, c.id)?.[d];
      return cel?.tipo === 'TURNO' && setorNoDia(c, cel) === setor.id && (!turnoId || cel.turnoId === turnoId);
    }).length + vindosDeFora(ctx, setor.id, d, turnoId);
    for (let d = 0; d < 7; d++) {
      const dia = diaNoContexto(ctx, s, d);
      if (dia.fechado) continue;
      if (dia.modoMinimo[setor.id] === 'turno') {
        dia.turnos.filter(t => turnoAtendeSetor(t, setor.id)).forEach(t => {
          const falta = (dia.minimos[setor.id] ?? setor.minimo) - trabalhando(d, t.id);
          if (falta > 0) faltas.push({ setorId: setor.id, dia: d, falta, turnoId: t.id });
        });
        continue;
      }
      const falta = (dia.minimos[setor.id] ?? setor.minimo) - trabalhando(d);
      if (falta > 0) faltas.push({ setorId: setor.id, dia: d, falta, turnoId: '' });
    }
  }
  return faltas;
}
