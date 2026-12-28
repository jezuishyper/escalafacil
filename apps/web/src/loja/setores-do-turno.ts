// Turno só para alguns setores (Turno.setores): a escolha na tela Loja, os turnos que a Equipe oferece,
// os avisos e o texto da coluna "Setores" da planilha. Sem o campo, o turno serve para todos os setores.
// O motor usa a mesma regra (turnoAtendeSetor) para cobrar o mínimo "por turno". Tudo puro.
import { setoresDoTurno, turnoAtendeSetor } from '@escalafacil/motor';
import type { ConfigLoja, Setor, Turno } from '@escalafacil/tipos';

type Config = Pick<ConfigLoja, 'setores' | 'turnos'>;
type Pessoa = { nome: string; ativo: boolean; setor: string; turnoPadrao: string };

/** Turnos liberados para o setor (sem setor, todos). */
export const turnosDoSetor = (turnos: Turno[], setorId: string): Turno[] => (setorId ? turnos.filter(t => turnoAtendeSetor(t, setorId)) : turnos);

/**
 * Os turnos que a Equipe oferece no setor. Se nenhum turno serve para ele, oferece todos (a pessoa não
 * pode ficar sem turno; a tela Loja avisa do setor sem turno).
 */
export function turnosParaEscolher(turnos: Turno[], setorId: string): Turno[] {
  const liberados = turnosDoSetor(turnos, setorId);
  return liberados.length ? liberados : turnos;
}

/** "Caixa, Açougue", na ordem dos setores da loja; vazio = todos. */
export function nomesDosSetores(t: Turno, setores: Setor[]): string {
  const ids = setoresDoTurno(t);
  return ids ? setores.filter(x => ids.includes(x.id)).map(x => x.nome).join(', ') : '';
}

/**
 * Deixa a lista do turno em ordem: só setores que existem, na ordem da loja; com todos marcados, o campo
 * sai (= todos). A lista que ficar vazia continua vazia, para a conferência pedir a escolha: nunca vira
 * "todos" sozinha.
 */
export function arrumarSetoresDosTurnos(c: Config): void {
  c.turnos.forEach(t => {
    const lista: unknown = t.setores;
    if (lista === undefined) return;
    const ids = Array.isArray(lista) ? c.setores.map(x => x.id).filter(id => lista.includes(id)) : null;
    if (!ids || (ids.length > 0 && ids.length === c.setores.length)) delete t.setores;
    else t.setores = ids;
  });
}

/** Marca ou desmarca um setor no turno (sem o campo, todos estão marcados). */
export function marcarSetorNoTurno(c: Config, turno: Turno, setorId: string, marcado: boolean): void {
  const atuais = turno.setores ?? c.setores.map(x => x.id);
  turno.setores = marcado ? [...atuais, setorId] : atuais.filter(id => id !== setorId);
  arrumarSetoresDosTurnos(c);
}

/** Turnos em que este é o único setor: tirar o setor deixaria o turno sem ninguém (e sem dizer de quem é). */
export const turnosSoDoSetor = (c: Config, setorId: string): Turno[] =>
  c.turnos.filter(t => { const ids = setoresDoTurno(t)?.filter(id => c.setores.some(x => x.id === id)); return ids?.length === 1 && ids[0] === setorId; });

/** O que impede de salvar: turno em "Escolher" sem nenhum setor marcado. */
export const conferirSetoresDosTurnos = (c: Config): string[] =>
  c.turnos.flatMap((t, i) => (Array.isArray(t.setores) && !t.setores.some(id => c.setores.some(x => x.id === id))
    ? [`Turno ${t.nome || i + 1}: marque pelo menos um setor, ou escolha "Todos".`] : []));

/** Setores que não estão em nenhum turno (só acontece quando todos os turnos têm setores escolhidos). */
export const setoresSemTurno = (c: Config): Setor[] => (c.turnos.length ? c.setores.filter(x => !turnosDoSetor(c.turnos, x.id).length) : []);

/** Aviso ao salvar: setor fora de todos os turnos. */
export function avisoDeSetoresSemTurno(c: Pick<ConfigLoja, 'setores' | 'turnos' | 'modo'>): string {
  const sem = setoresSemTurno(c);
  if (!sem.length) return '';
  const nomes = sem.map(x => x.nome || 'sem nome').join(', ');
  const porTurno = c.modo === 'turnos' && c.turnos.length > 1 && sem.some(x => x.modoMinimo === 'turno');
  return `${sem.length === 1 ? `O setor ${nomes} não está em nenhum turno.` : `Estes setores não estão em nenhum turno: ${nomes}.`}${porTurno ? ' Setor com mínimo por turno, sem nenhum turno, deixa de acusar falta.' : ''}`;
}

/** Pessoas ativas com o turno de costume fora dos turnos do setor delas. Nada é mudado sozinho: a tela avisa com os nomes. */
export const pessoasForaDosTurnosDoSetor = <P extends Pessoa>(equipe: P[], c: Config): P[] =>
  equipe.filter(p => {
    const turno = c.turnos.find(t => t.id === p.turnoPadrao);
    return p.ativo && !!turno && c.setores.some(x => x.id === p.setor) && !turnoAtendeSetor(turno, p.setor);
  });

/**
 * O que está escrito na coluna "Setores" da planilha → ids. "" ou "Todos" = todos (null). Separa por
 * vírgula, ponto e vírgula ou linha; nome de setor com vírgula também é reconhecido.
 */
export function lerSetoresDoTurno(texto: string, setores: Setor[], normalizar: (s: string) => string): { ids: string[] | null; desconhecidos: string[] } {
  if (['', 'todos', 'todos os setores'].includes(normalizar(texto))) return { ids: null, desconhecidos: [] };
  const ids: string[] = [];
  const desconhecidos: string[] = [];
  for (const pedaco of texto.split(/[;\n]/)) {
    const partes = pedaco.split(',').map(x => x.trim());
    for (let i = 0; i < partes.length;) {
      if (!partes[i]) { i++; continue; }
      let fim = partes.length;
      let achado: Setor | undefined;
      for (; fim > i; fim--) {
        const nome = normalizar(partes.slice(i, fim).join(', '));
        achado = setores.find(x => normalizar(x.nome) === nome);
        if (achado) break;
      }
      if (achado) { ids.push(achado.id); i = fim; } else { desconhecidos.push(partes[i] ?? ''); i++; }
    }
  }
  return { ids, desconhecidos };
}
