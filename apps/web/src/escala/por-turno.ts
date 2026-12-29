// Escala por turno: o que a tela mostra com um turno escolhido e o que "Montar este turno" pede ao motor.
// Só recorta o que o motor calculou para a loja inteira: nenhuma conta da lei nem dos mínimos muda aqui.
import { turnoAtendeSetor, type Celula, type EntradaMotor, type Falta, type Linhas, type Turno } from '@escalafacil/motor';

export type PessoaNaEscala = { id: string; turnoPadrao: string; tipo?: string | undefined };

const trabalhaNo = (linha: Celula[], turnoId: string) => linha.some(x => x.tipo === 'TURNO' && x.turnoId === turnoId);

/**
 * Quem aparece no turno: as pessoas do turno (o de costume no cadastro; do folguista, o preferido) e quem é
 * de outro turno mas trabalha nele algum dia da semana, que sem isso pareceria falta. `deOutro` marca só a
 * equipe fixa: o folguista não é de turno nenhum.
 */
export function pessoasNoTurno<P extends PessoaNaEscala>(pessoas: P[], turnoId: string, linhaDe: (id: string) => Celula[]): { pessoas: P[]; deOutro: Set<string> } {
  const lista = pessoas.filter(p => p.turnoPadrao === turnoId || trabalhaNo(linhaDe(p.id), turnoId));
  return { pessoas: lista, deOutro: new Set(lista.filter(p => p.turnoPadrao !== turnoId && p.tipo !== 'folguista').map(p => p.id)) };
}

/** Quem vem de outra loja algum dia neste turno, com a semana inteira (os dias em outro turno também), como na equipe da loja. */
export const quemVemNoTurno = <P extends { dias: ({ turnoId: string } | null)[] }>(vem: P[], turnoId: string): P[] =>
  vem.filter(p => p.dias.some(x => x?.turnoId === turnoId));

/**
 * As faltas do turno: as dele e as do mínimo "por dia" (que soma todos os turnos), se o setor trabalha no
 * turno ou tem gente à mostra nele (da equipe ou de outra loja).
 */
export const faltasNoTurno = (faltas: Falta[], turno: Turno, setoresComGente: Set<string>): Falta[] =>
  faltas.filter(f => (f.turnoId ? f.turnoId === turno.id : turnoAtendeSetor(turno, f.setorId) || setoresComGente.has(f.setorId)));

/** Turnos em que ninguém da equipe fixa tem linha na semana (e quantas pessoas são). */
export function turnosSemEscala(pessoas: PessoaNaEscala[], turnos: Turno[], temLinha: (id: string) => boolean): { turno: Turno; pessoas: number }[] {
  return turnos.flatMap(turno => {
    const doTurno = pessoas.filter(p => p.turnoPadrao === turno.id && p.tipo !== 'folguista');
    return doTurno.length && !doTurno.some(p => temLinha(p.id)) ? [{ turno, pessoas: doTurno.length }] : [];
  });
}

/**
 * "Montar este turno": o motor calcula o turno junto com quem ainda não tem linha na semana, e a tela grava
 * só as linhas de `gravar` (a equipe fixa do turno). Calcular o turno sozinho daria os domingos do mínimo
 * "por dia" a quem fosse montado primeiro. Quem já tem escala conta nos mínimos e fica como está.
 */
export function pedidoDoTurno(entrada: EntradaMotor, turnoId: string): { opcoes: { manterManual: true; colaboradores: string[] }; gravar: string[] } {
  const gravar = entrada.colaboradores.filter(c => !c.folguista && c.turnoPadraoId === turnoId).map(c => c.id);
  return {
    opcoes: { manterManual: true, colaboradores: entrada.colaboradores.filter(c => gravar.includes(c.id) || !entrada.semana[c.id]).map(c => c.id) },
    gravar,
  };
}

/** Do que o motor montou, só as linhas que a tela pode gravar. */
export const soAsLinhas = (montada: Linhas, ids: string[]): Linhas =>
  Object.fromEntries(ids.flatMap(id => (montada[id] ? [[id, montada[id]]] : [])));
