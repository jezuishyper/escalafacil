// Importar a CONFIGURAÇÃO da loja por planilha (aba "Loja"): horário de funcionamento, turnos e setores.
// Tudo puro: ler a aba, conferir, reconhecer o que já existe e montar a configuração nova com a prévia.
// A tela Loja mostra a prévia e só grava ao confirmar (passando por configParaSalvar e configParaGravar).
// - Turno é reconhecido pelo código e, se não achar, pelo nome (também entre os arquivados, que voltam).
// - Setor é reconhecido pelo nome.
// - Importar de novo nunca apaga turno nem setor com pessoas: o turno que sai vai para os arquivados
//   (as escalas antigas continuam com ele) e o setor com pessoas fica como está.
import { conferirTurno, NOMES_DIAS_COMPLETOS, type PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, DiaFuncionamento, Setor, Turno } from '@escalafacil/tipos';
import { normalizar } from '../equipe/importacao.js';
import { CODIGO_MAX, conferirCodigos, normalizarCodigo } from './codigo-turno.js';
import { horarioSugerido } from './horario-loja.js';

export const MAX_TURNOS = 4;
const MAX_SETORES = 30;

// ---------- formato da aba "Loja" ----------
/** Títulos das colunas, exatamente como o modelo escreve. A leitura aceita também os sinônimos abaixo. */
export const CABECALHOS = {
  horario: ['Dia', 'Abre', 'Fecha', 'Fechado'],
  turnos: ['Código', 'Nome', 'Entrada', 'Saída', 'Pausa (min)'],
  setores: ['Setor', 'Mínimo', 'Tipo de mínimo'],
} as const;
export const TITULOS_DAS_PARTES = { horario: 'HORÁRIO DE FUNCIONAMENTO', turnos: `TURNOS (de 1 a ${MAX_TURNOS})`, setores: 'SETORES' } as const;
export const LINHA_TODOS = 'Todos os dias';

/**
 * Onde cada parte fica no modelo (linhas da planilha, contando de 1). A aba Equipe usa as faixas de
 * turnos e setores como listas (o turno pelo código, coluna A; o setor pelo nome, coluna A).
 */
export const POSICOES = {
  horarioCab: 5, todos: 6, primeiroDia: 7,
  turnosTitulo: 15, turnosCab: 16, turnos: [17, 17 + MAX_TURNOS - 1] as const,
  setoresTitulo: 22, setoresCab: 23, setores: [24, 24 + MAX_SETORES - 1] as const,
};

const SINONIMOS = {
  dia: ['dia', 'dia da semana'],
  abre: ['abre', 'abertura', 'abre as'],
  fecha: ['fecha', 'fechamento', 'fecha as'],
  fechado: ['fechado', 'fechada', 'loja fechada'],
  codigo: ['codigo', 'cod'],
  nome: ['nome', 'nome do turno', 'turno'],
  entrada: ['entrada', 'inicio', 'comeca'],
  saida: ['saida', 'fim', 'termina'],
  pausa: ['pausa (min)', 'pausa', 'pausa em minutos', 'intervalo', 'intervalo (min)'],
  setor: ['setor', 'nome do setor'],
  minimo: ['minimo', 'minimo de pessoas', 'minimo (pessoas)'],
  tipoMinimo: ['tipo de minimo', 'tipo do minimo', 'contar', 'minimo por'],
};

/** "07:00", "7:00", "7h", "7h30", "0700", "07:00:00" → "07:00". Inválido → null. */
export function lerHora(texto: string): string | null {
  const v = texto.trim().toLowerCase();
  const m = /^(\d{1,2})(?:[:h](\d{2})?(?::\d{2})?)?$/.exec(v) ?? /^(\d{2})(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const SIM = ['sim', 's', 'x', 'fechado', 'fechada', 'verdadeiro', 'true', '1'];
const NAO = ['nao', 'n', '', 'aberto', 'aberta', 'falso', 'false', '0'];

/** "Segunda", "seg", "Segunda-feira", "terca" → 0 a 6 (segunda = 0). */
function lerDia(texto: string): number {
  const v = normalizar(texto).replace(/-feira$/, '').slice(0, 3);
  return ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].indexOf(v);
}
const ehLinhaTodos = (texto: string) => ['todos os dias', 'todos', 'mesmo horario todos os dias', 'mesmo horario'].includes(normalizar(texto));

// ---------- leitura ----------
export type LinhaTurno = { linha: number; codigo: string; nome: string; inicio: string; fim: string; pausaMin: number };
export type LinhaSetor = { linha: number; nome: string; minimo: number; modoMinimo: Setor['modoMinimo'] };
/** O que a aba traz. Parte ausente (undefined) = fica como está na loja. */
export type ConfigLida = { dias?: DiaFuncionamento[]; turnos?: LinhaTurno[]; setores?: LinhaSetor[] };

type Parte = 'horario' | 'turnos' | 'setores';
const colunasDe = (cab: string[]) => {
  const achar = (nomes: string[]) => cab.findIndex(c => nomes.includes(c));
  return {
    dia: achar(SINONIMOS.dia), abre: achar(SINONIMOS.abre), fecha: achar(SINONIMOS.fecha), fechado: achar(SINONIMOS.fechado),
    codigo: achar(SINONIMOS.codigo), nome: achar(SINONIMOS.nome), entrada: achar(SINONIMOS.entrada), saida: achar(SINONIMOS.saida), pausa: achar(SINONIMOS.pausa),
    setor: achar(SINONIMOS.setor), minimo: achar(SINONIMOS.minimo), tipoMinimo: achar(SINONIMOS.tipoMinimo),
  };
};
function parteDoCabecalho(cels: string[]): Parte | null {
  const c = colunasDe(cels.map(normalizar));
  if (c.dia === 0 && c.abre >= 0 && c.fecha >= 0) return 'horario';
  if (c.codigo >= 0 && c.entrada >= 0 && c.saida >= 0) return 'turnos';
  if (c.setor === 0 && c.minimo >= 0) return 'setores';
  return null;
}
const ehTitulo = (cels: string[]) => {
  const v = normalizar(cels[0] ?? '');
  return cels.slice(1).every(x => !x.trim()) && (v.startsWith('horario de funcionamento') || v === 'turnos' || v.startsWith('turnos (') || v === 'setores');
};

/**
 * Lê a aba "Loja": cada parte começa na linha dos títulos dela (Dia/Abre/Fecha, Código/Entrada/Saída,
 * Setor/Mínimo) e vai até a próxima parte. Linhas em branco são puladas. Os erros dizem a linha.
 */
export function lerAbaLoja(tabela: string[][]): { lida: ConfigLida; erros: string[] } {
  const erros: string[] = [];
  const cabecalhos: { parte: Parte; i: number }[] = [];
  tabela.forEach((cels, i) => { const p = parteDoCabecalho(cels); if (p) cabecalhos.push({ parte: p, i }); });
  const lida: ConfigLida = {};
  if (!cabecalhos.length) {
    return { lida, erros: ['A aba "Loja" precisa de pelo menos uma das partes: horário (títulos Dia, Abre, Fecha, Fechado), turnos (Código, Nome, Entrada, Saída, Pausa (min)) ou setores (Setor, Mínimo, Tipo de mínimo). Baixe o modelo na tela Equipe para ver o formato.'] };
  }
  cabecalhos.forEach(({ parte, i }, k) => {
    const fim = cabecalhos[k + 1]?.i ?? tabela.length;
    const col = colunasDe((tabela[i] ?? []).map(normalizar));
    const linhas = tabela.slice(i + 1, fim).map((cels, j) => ({ cels, linha: i + j + 2 })).filter(({ cels }) => cels.some(c => c.trim()) && !ehTitulo(cels));
    const v = (cels: string[], c: number) => (c >= 0 ? (cels[c] ?? '').trim() : '');
    if (lida[parte === 'horario' ? 'dias' : parte]) { erros.push(`Linha ${i + 1}: a parte de ${parte === 'horario' ? 'horário' : parte} aparece duas vezes. Deixe só uma.`); return; }

    if (parte === 'horario') {
      let todos: { inicio: string; fim: string } | null = null;
      const porDia = new Map<number, { linha: number; fechado: boolean; inicio: string; fim: string }>();
      const comErro = new Set<number>();
      for (const { cels, linha } of linhas) {
        const rotulo = v(cels, col.dia);
        const abre = v(cels, col.abre), fecha = v(cels, col.fecha), fechadoTexto = normalizar(v(cels, col.fechado));
        const hAbre = abre ? lerHora(abre) : '', hFecha = fecha ? lerHora(fecha) : '';
        const diaDaLinha = ehLinhaTodos(rotulo) ? -1 : lerDia(rotulo);
        if (hAbre === null || hFecha === null) {
          erros.push(`Linha ${linha}: "${hAbre === null ? abre : fecha}" não é uma hora. Use o formato ${hAbre === null ? '07:00' : '20:00'}.`);
          if (diaDaLinha >= 0) comErro.add(diaDaLinha);
          continue;
        }
        if (ehLinhaTodos(rotulo)) {
          if (!hAbre && !hFecha) continue;
          if (!hAbre || !hFecha) { erros.push(`Linha ${linha} (${LINHA_TODOS}): preencha Abre e Fecha, ou deixe os dois em branco.`); continue; }
          todos = { inicio: hAbre, fim: hFecha };
          continue;
        }
        const dia = lerDia(rotulo);
        if (dia < 0) { erros.push(`Linha ${linha}: "${rotulo}" não é um dia da semana. Use Segunda, Terça, ... Domingo, ou "${LINHA_TODOS}".`); continue; }
        if (porDia.has(dia)) { erros.push(`Linha ${linha}: ${NOMES_DIAS_COMPLETOS[dia]} aparece duas vezes.`); continue; }
        const fechado = SIM.includes(fechadoTexto) ? true : NAO.includes(fechadoTexto) ? false : null;
        if (fechado === null) { erros.push(`Linha ${linha}: na coluna Fechado, escreva Sim ou Não (ou deixe em branco para aberto).`); continue; }
        porDia.set(dia, { linha, fechado, inicio: hAbre, fim: hFecha });
      }
      const dias: DiaFuncionamento[] = [];
      for (let d = 0; d < 7; d++) {
        const x = porDia.get(d);
        if (x?.fechado) { dias.push({ dia: d, aberto: false, inicio: x.inicio || todos?.inicio || '', fim: x.fim || todos?.fim || '' }); continue; }
        if (!x && !todos) continue; // sem a linha e sem "Todos os dias": confere abaixo
        const inicio = x?.inicio || todos?.inicio || '';
        const fimDia = x?.fim || todos?.fim || '';
        const onde = x ? `Linha ${x.linha} (${NOMES_DIAS_COMPLETOS[d]})` : NOMES_DIAS_COMPLETOS[d];
        if (!inicio || !fimDia) { erros.push(`${onde}: preencha Abre e Fecha, ou a linha "${LINHA_TODOS}", ou marque Fechado.`); comErro.add(d); continue; }
        if (fimDia <= inicio) { erros.push(`${onde}: o fechamento (${fimDia}) precisa ser depois da abertura (${inicio}).`); comErro.add(d); continue; }
        dias.push({ dia: d, aberto: true, inicio, fim: fimDia });
      }
      const faltam = [0, 1, 2, 3, 4, 5, 6].filter(d => !porDia.has(d) && !comErro.has(d) && !todos);
      if (faltam.length && faltam.length + comErro.size < 7) erros.push(`Horário: faltam ${faltam.map(d => NOMES_DIAS_COMPLETOS[d]).join(', ')}. Preencha a linha de cada dia ou a linha "${LINHA_TODOS}".`);
      if (porDia.size || todos) {
        if (dias.length === 7 && !dias.some(d => d.aberto)) erros.push('Horário: a loja precisa abrir pelo menos um dia.');
        lida.dias = dias;
      }
      return;
    }

    if (parte === 'turnos') {
      const turnos: LinhaTurno[] = [];
      for (const { cels, linha } of linhas) {
        const codigo = v(cels, col.codigo), nome = v(cels, col.nome).replace(/\s+/g, ' ');
        const entrada = v(cels, col.entrada), saida = v(cels, col.saida), pausaTexto = v(cels, col.pausa);
        const p: string[] = [];
        if (!codigo) p.push(`preencha o código (até ${CODIGO_MAX} letras ou números)`);
        else if (normalizarCodigo(codigo) !== codigo.toUpperCase()) p.push(`o código "${codigo}" deve ter até ${CODIGO_MAX} letras ou números, sem espaço nem acento`);
        if (!nome) p.push('preencha o nome do turno');
        else if (nome.length > 30) p.push('nome com mais de 30 letras');
        const inicio = lerHora(entrada), fim = lerHora(saida);
        if (!entrada) p.push('preencha a entrada'); else if (!inicio) p.push(`a entrada "${entrada}" não é uma hora (use 07:00)`);
        if (!saida) p.push('preencha a saída'); else if (!fim) p.push(`a saída "${saida}" não é uma hora (use 17:24)`);
        if (inicio && fim && inicio === fim) p.push('entrada e saída iguais');
        const pausa = pausaTexto === '' ? 0 : Number(pausaTexto.replace(',', '.'));
        if (!Number.isInteger(pausa) || pausa < 0 || pausa > 180) p.push(`pausa "${pausaTexto}" inválida: escreva os minutos, de 0 a 180 (ex.: 120)`);
        if (p.length) { erros.push(`Linha ${linha} (turno ${nome || codigo || 'sem nome'}): ${p.join('; ')}.`); continue; }
        turnos.push({ linha, codigo: codigo.toUpperCase(), nome, inicio: inicio ?? '', fim: fim ?? '', pausaMin: pausa });
      }
      if (!turnos.length && !erros.some(e => e.includes('(turno '))) erros.push('Turnos: a parte de turnos está vazia. Preencha de 1 a 4 turnos, ou apague os títulos dessa parte para deixar os turnos como estão.');
      if (turnos.length > MAX_TURNOS) erros.push(`Turnos: a planilha aceita de 1 a ${MAX_TURNOS} turnos (veio ${turnos.length}). Para mais turnos, use a tela Loja.`);
      lida.turnos = turnos;
      return;
    }

    const setores: LinhaSetor[] = [];
    for (const { cels, linha } of linhas) {
      const nome = v(cels, col.setor).replace(/\s+/g, ' '), minimoTexto = v(cels, col.minimo), tipo = normalizar(v(cels, col.tipoMinimo));
      const p: string[] = [];
      if (!nome) p.push('preencha o nome do setor');
      else if (nome.length > 40) p.push('nome com mais de 40 letras');
      const minimo = minimoTexto === '' ? NaN : Number(minimoTexto.replace(',', '.'));
      if (!Number.isInteger(minimo) || minimo < 0 || minimo > 50) p.push(`mínimo "${minimoTexto}" inválido: escreva quantas pessoas, de 0 a 50`);
      const modoMinimo = ['', 'dia', 'por dia'].includes(tipo) ? 'dia' : ['turno', 'por turno'].includes(tipo) ? 'turno' : null;
      if (!modoMinimo) p.push('no tipo de mínimo, escreva "por dia" ou "por turno"');
      if (p.length) { erros.push(`Linha ${linha} (setor ${nome || 'sem nome'}): ${p.join('; ')}.`); continue; }
      setores.push({ linha, nome, minimo, modoMinimo: modoMinimo ?? 'dia' });
    }
    if (!setores.length && !erros.some(e => e.includes('(setor '))) erros.push('Setores: a parte de setores está vazia. Preencha pelo menos um setor, ou apague os títulos dessa parte para deixar os setores como estão.');
    lida.setores = setores;
  });
  return { lida, erros };
}

/**
 * Tabela da aba "Loja" de um arquivo do Excel: a aba que se chama "Loja"; senão, a primeira com uma
 * parte reconhecida (horário, turnos ou setores); senão, a primeira aba. A biblioteca só carrega aqui.
 */
export async function lerXlsxLoja(dados: ArrayBuffer): Promise<string[][]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(dados, { type: 'array' });
  const tabelas = wb.SheetNames.map(nome => {
    const aba = wb.Sheets[nome];
    return { nome, t: aba ? XLSX.utils.sheet_to_json<unknown[]>(aba, { header: 1, raw: false, defval: '' }).map(l => l.map(c => String(c ?? ''))) : [] };
  });
  const temParte = (t: string[][]) => t.some(l => parteDoCabecalho(l) !== null);
  const escolhida = tabelas.find(x => normalizar(x.nome) === 'loja' && temParte(x.t)) ?? tabelas.find(x => temParte(x.t)) ?? tabelas[0];
  return escolhida?.t ?? [];
}

// ---------- planejar ----------
export type MudancaDeTurno =
  | { tipo: 'novo'; turno: Turno }
  | { tipo: 'igual'; turno: Turno }
  | { tipo: 'alterado'; turno: Turno; mudancas: string[] }
  | { tipo: 'volta'; turno: Turno; mudancas: string[] }
  /** Não está na planilha: vai para os arquivados. `pessoas` = quantas têm este turno de costume. */
  | { tipo: 'arquivado'; turno: Turno; pessoas: number };
export type MudancaDeSetor =
  | { tipo: 'novo'; setor: Setor }
  | { tipo: 'igual'; setor: Setor }
  | { tipo: 'alterado'; setor: Setor; mudancas: string[] }
  /** Não está na planilha e não tem ninguém: sai. */
  | { tipo: 'tirado'; setor: Setor }
  /** Não está na planilha, mas tem pessoas: fica como está (nunca se apaga setor com gente). */
  | { tipo: 'mantido'; setor: Setor; pessoas: number };
export type PlanoDaConfig = {
  /** A configuração como fica (antes do histórico e dos arquivados, que o configParaSalvar põe). */
  nova: ConfigLoja;
  /** Só os dias que mudam. */
  dias: { dia: number; antes: string; depois: string }[];
  turnos: MudancaDeTurno[] | null;
  setores: MudancaDeSetor[] | null;
  modo: { antes: ConfigLoja['modo']; depois: ConfigLoja['modo'] } | null;
  nada: boolean;
};
export type PessoaDaLoja = { ativo: boolean; setor: string; turnoPadrao: string };

const textoDia = (d: DiaFuncionamento | undefined) => (!d ? '—' : d.aberto ? `${d.inicio} às ${d.fim}` : 'Fechada');

function mudancasDoTurno(antes: Turno, depois: Turno): string[] {
  const m: string[] = [];
  if (antes.codigo !== depois.codigo) m.push(`código ${antes.codigo || '—'} → ${depois.codigo}`);
  if (antes.nome !== depois.nome) m.push(`nome ${antes.nome} → ${depois.nome}`);
  if (antes.inicio !== depois.inicio || antes.fim !== depois.fim) m.push(`horário ${antes.inicio}–${antes.fim} → ${depois.inicio}–${depois.fim}`);
  if (antes.pausaMin !== depois.pausaMin) m.push(`pausa ${antes.pausaMin} → ${depois.pausaMin} min`);
  return m;
}
function mudancasDoSetor(antes: Setor, depois: Setor): string[] {
  const m: string[] = [];
  if (antes.nome !== depois.nome) m.push(`nome ${antes.nome} → ${depois.nome}`);
  if (antes.minimo !== depois.minimo) m.push(`mínimo ${antes.minimo} → ${depois.minimo}`);
  if (antes.modoMinimo !== depois.modoMinimo) m.push(`conta ${antes.modoMinimo === 'turno' ? 'por turno' : 'por dia'} → ${depois.modoMinimo === 'turno' ? 'por turno' : 'por dia'}`);
  return m;
}

/**
 * Configuração nova a partir da atual e da planilha. Confere antes: códigos únicos, horas por dia
 * dentro do limite da fase (o pacote de hoje), pausa da CLT, horários válidos. Com erro, não há plano.
 * `novoId` dá o id dos turnos e setores novos (a tela sorteia; os testes passam um fixo).
 */
export function planejarConfig(
  atual: ConfigLoja, lida: ConfigLida,
  opcoes: { pacote: PacoteRegras; equipe: PessoaDaLoja[]; novoId: (prefixo: string) => string },
): { plano: PlanoDaConfig | null; erros: string[] } {
  const erros: string[] = [];
  const ativos = opcoes.equipe.filter(p => p.ativo);
  const nova: ConfigLoja = JSON.parse(JSON.stringify(atual)) as ConfigLoja;

  // Horário
  const dias: PlanoDaConfig['dias'] = [];
  if (lida.dias?.length === 7) {
    nova.dias = lida.dias.map(d => ({ dia: d.dia, aberto: d.aberto, inicio: d.inicio, fim: d.fim }));
    nova.dias.forEach(d => {
      const a = atual.dias.find(x => x.dia === d.dia);
      if (textoDia(a) !== textoDia(d)) dias.push({ dia: d.dia, antes: textoDia(a), depois: textoDia(d) });
    });
  }

  // Turnos: pelo código, depois pelo nome; os arquivados também contam (voltam com o mesmo id).
  let turnos: MudancaDeTurno[] | null = null;
  if (lida.turnos) {
    turnos = [];
    const conhecidos = [...atual.turnos.map(t => ({ t, arquivado: false })), ...atual.turnosArquivados.map(t => ({ t, arquivado: true }))];
    const usados = new Map<string, number>();
    const novos: Turno[] = [];
    for (const l of lida.turnos) {
      const porCodigo = conhecidos.find(k => k.t.codigo && normalizarCodigo(k.t.codigo) === l.codigo && !usados.has(k.t.id));
      const porNome = conhecidos.find(k => normalizar(k.t.nome) === normalizar(l.nome) && !usados.has(k.t.id));
      const achado = porCodigo ?? porNome;
      const id = achado?.t.id ?? opcoes.novoId('t');
      if (achado) usados.set(achado.t.id, l.linha);
      const t: Turno = { id, nome: l.nome, codigo: l.codigo, inicio: l.inicio, fim: l.fim, pausaMin: l.pausaMin };
      // Cor e base do turno de antes continuam (o motor e a escala usam).
      if (achado?.t.cor) t.cor = achado.t.cor;
      if (achado?.t.base) t.base = achado.t.base;
      novos.push(t);
      conferirTurno(t, opcoes.pacote).forEach(a => erros.push(`Linha ${l.linha}: ${a.mensagem}`));
      if (!achado) turnos.push({ tipo: 'novo', turno: t });
      else {
        const m = mudancasDoTurno(achado.t, t);
        if (achado.arquivado) turnos.push({ tipo: 'volta', turno: t, mudancas: m });
        else turnos.push(m.length ? { tipo: 'alterado', turno: t, mudancas: m } : { tipo: 'igual', turno: t });
      }
    }
    conferirCodigos(novos).forEach(e => erros.push(`Turnos: ${e}`));
    const nomes = new Map<string, string>();
    novos.forEach(t => { const k = normalizar(t.nome); if (nomes.has(k)) erros.push(`Turnos: dois turnos com o nome "${t.nome}". Use nomes diferentes.`); nomes.set(k, t.nome); });
    for (const t of atual.turnos) {
      if (!usados.has(t.id)) turnos.push({ tipo: 'arquivado', turno: t, pessoas: ativos.filter(p => p.turnoPadrao === t.id).length });
    }
    nova.turnos = novos;
  }

  // Setores: pelo nome. Fora da planilha: sem ninguém sai; com pessoas fica.
  let setores: MudancaDeSetor[] | null = null;
  if (lida.setores) {
    setores = [];
    const usados = new Set<string>();
    const novos: Setor[] = [];
    const vistos = new Map<string, number>();
    for (const l of lida.setores) {
      const k = normalizar(l.nome);
      if (vistos.has(k)) { erros.push(`Linha ${l.linha}: o setor "${l.nome}" já está na linha ${vistos.get(k)}.`); continue; }
      vistos.set(k, l.linha);
      const achado = atual.setores.find(x => normalizar(x.nome) === k && !usados.has(x.id));
      const x: Setor = { id: achado?.id ?? opcoes.novoId('s'), nome: l.nome, minimo: l.minimo, modoMinimo: l.modoMinimo };
      if (achado) usados.add(achado.id);
      novos.push(x);
      if (!achado) setores.push({ tipo: 'novo', setor: x });
      else { const m = mudancasDoSetor(achado, x); setores.push(m.length ? { tipo: 'alterado', setor: x, mudancas: m } : { tipo: 'igual', setor: x }); }
    }
    for (const x of atual.setores) {
      if (usados.has(x.id)) continue;
      const pessoas = ativos.filter(p => p.setor === x.id).length;
      if (pessoas) { novos.push({ id: x.id, nome: x.nome, minimo: x.minimo, modoMinimo: x.modoMinimo }); setores.push({ tipo: 'mantido', setor: x, pessoas }); } else setores.push({ tipo: 'tirado', setor: x });
    }
    nova.setores = novos;
  }

  // Mínimo por turno só vale com 2 turnos ou mais (modoMinimoEfetivo no motor).
  let modo: PlanoDaConfig['modo'] = null;
  if (lida.setores || lida.turnos) {
    const depois: ConfigLoja['modo'] = nova.setores.some(x => x.modoMinimo === 'turno') && nova.turnos.length > 1 ? 'turnos' : 'unico';
    if (depois !== atual.modo) modo = { antes: atual.modo, depois };
    nova.modo = depois;
  }

  if (erros.length) return { plano: null, erros };
  const nada = !dias.length && !modo
    && (turnos ?? []).every(t => t.tipo === 'igual')
    && (setores ?? []).every(x => x.tipo === 'igual')
    && JSON.stringify(nova.turnos.map(t => t.id)) === JSON.stringify(atual.turnos.map(t => t.id))
    && JSON.stringify(nova.setores.map(x => x.id)) === JSON.stringify(atual.setores.map(x => x.id));
  return { plano: { nova, dias, turnos, setores, modo, nada }, erros: [] };
}

// ---------- modelo ----------
const SIM_NAO = (b: boolean) => (b ? 'Sim' : 'Não');

/**
 * Aba "Loja" do modelo, já com a configuração atual da loja. As linhas seguem POSICOES (as listas da
 * aba Equipe apontam para elas). Sem configuração, vem um exemplo neutro para preencher.
 */
export function abaLoja(nomeLoja: string, config: Pick<ConfigLoja, 'dias' | 'turnos' | 'setores' | 'modo'> | null): string[][] {
  const linhas: string[][] = Array.from({ length: POSICOES.setores[1] }, () => []);
  const por = (n: number, l: string[]) => { linhas[n - 1] = l; };
  por(1, [`Configuração da loja${nomeLoja ? ` – ${nomeLoja}` : ''}`]);
  por(2, ['Preencha e importe na tela Loja > Importar configuração. O sistema mostra tudo antes de gravar. Veja a aba "Como preencher".']);
  por(4, [TITULOS_DAS_PARTES.horario]);
  por(POSICOES.horarioCab, [...CABECALHOS.horario]);
  const dias = config?.dias ?? [];
  const todos = horarioSugerido(dias);
  por(POSICOES.todos, [LINHA_TODOS, todos.inicio || '07:00', todos.fim || '20:00', '']);
  NOMES_DIAS_COMPLETOS.forEach((nome, d) => {
    const x = dias.find(y => y.dia === d);
    const fechado = x ? !x.aberto : d === 6;
    const igual = !x || fechado || (x.inicio === todos.inicio && x.fim === todos.fim);
    por(POSICOES.primeiroDia + d, [nome, igual ? '' : (x?.inicio ?? ''), igual ? '' : (x?.fim ?? ''), SIM_NAO(fechado)]);
  });
  const quantos = config?.turnos.length ?? 0;
  por(POSICOES.turnosTitulo, [quantos > MAX_TURNOS
    ? `${TITULOS_DAS_PARTES.turnos} – a loja tem ${quantos} turnos e a planilha leva ${MAX_TURNOS}: os que ficarem de fora vão para os arquivados ao importar`
    : TITULOS_DAS_PARTES.turnos]);
  por(POSICOES.turnosCab, [...CABECALHOS.turnos]);
  (config?.turnos ?? []).slice(0, MAX_TURNOS).forEach((t, i) => por(POSICOES.turnos[0] + i, [t.codigo, t.nome, t.inicio, t.fim, String(t.pausaMin)]));
  por(POSICOES.setoresTitulo, [TITULOS_DAS_PARTES.setores]);
  por(POSICOES.setoresCab, [...CABECALHOS.setores]);
  (config?.setores ?? []).slice(0, MAX_SETORES).forEach((x, i) => por(POSICOES.setores[0] + i, [x.nome, String(x.minimo), config?.modo === 'turnos' && x.modoMinimo === 'turno' ? 'por turno' : 'por dia']));
  return linhas;
}
