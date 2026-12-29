// Turno pronto: quem cuida do turno avisa que terminou. A marca guarda a versão da semana e a de cada linha do turno,
// e só vale enquanto forem as mesmas: mudou a linha de alguém, entrou ou saiu gente do turno, a marca cai sozinha.
// Férias não mudam a versão da linha: quando elas mudam, o servidor apaga a marca (functions/src/ferias.ts).
import type { Celula, Turno } from '@escalafacil/motor';
import type { TurnoPronto } from '@escalafacil/tipos';
import { pessoasNoTurno, type PessoaNaEscala } from './por-turno.js';

/** Pessoa do turno → versão da linha (0 = sem linha na semana). Inclui quem é de outro turno e trabalha neste algum dia. */
export function linhasDoTurno(pessoas: PessoaNaEscala[], turnoId: string, linhas: Record<string, { dias: Celula[]; versao: number }>): Record<string, number> {
  return Object.fromEntries(pessoasNoTurno(pessoas, turnoId, id => linhas[id]?.dias ?? []).pessoas.map(p => [p.id, linhas[p.id]?.versao ?? 0]));
}

/** `mudou`: foi marcado, mas a semana ou alguma linha do turno mudou depois. */
export type SituacaoDoTurno = { turno: Turno; situacao: 'pronto' | 'mudou' | 'falta'; marca: TurnoPronto | undefined };

/** A situação de cada turno que tem gerente de turno (os outros não têm quem marque, então não são cobrados). */
export function situacaoDosTurnos(o: {
  turnos: Turno[];
  turnosComGerente: string[] | undefined;
  marcas: Record<string, TurnoPronto>;
  versaoDaSemana: number;
  pessoas: PessoaNaEscala[];
  linhas: Record<string, { dias: Celula[]; versao: number }>;
}): SituacaoDoTurno[] {
  return o.turnos.filter(t => o.turnosComGerente?.includes(t.id)).map(turno => {
    const marca = o.marcas[turno.id];
    if (!marca) return { turno, situacao: 'falta', marca };
    const agora = linhasDoTurno(o.pessoas, turno.id, o.linhas);
    const ids = Object.keys(agora);
    const igual = marca.versaoDaSemana === o.versaoDaSemana && ids.length === Object.keys(marca.linhas).length && ids.every(id => marca.linhas[id] === agora[id]);
    return { turno, situacao: igual ? 'pronto' : 'mudou', marca };
  });
}

/** Pontos de atenção da janela de publicar: publicar com turno sem marcar é permitido, mas a pessoa fica sabendo. */
export const turnosPorMarcar = (s: SituacaoDoTurno[]): string[] => s.filter(x => x.situacao !== 'pronto').map(x =>
  (x.situacao === 'mudou' ? `O turno ${x.turno.nome} mudou depois de marcado como pronto` : `O turno ${x.turno.nome} ainda não foi marcado como pronto`));
