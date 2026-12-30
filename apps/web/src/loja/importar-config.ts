// Importar a CONFIGURAÇÃO da loja por planilha (aba "Loja"): horário de funcionamento, turnos, setores
// (com o mínimo por dia da semana, opcional) e as datas especiais (mínimo de cada setor num dia).
// Tudo puro: ler a aba, conferir, reconhecer o que já existe e montar a configuração nova com a prévia.
// A tela Loja mostra a prévia e só grava ao confirmar (passando por configParaSalvar e configParaGravar).
// - Turno é reconhecido pelo código e, se não achar, pelo nome (também entre os arquivados, que voltam).
// - Setor é reconhecido pelo nome.
// - Importar de novo nunca apaga turno nem setor com pessoas: o turno que sai vai para os arquivados
//   (as escalas antigas continuam com ele) e o setor com pessoas fica como está.
import { conferirTurno, horaDaPausa, NOMES_DIAS_COMPLETOS, type DiaSigla, type PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, DataEspecial, DiaFuncionamento, Setor, Turno } from '@escalafacil/tipos';
import { normalizar } from '../equipe/importacao.js';
import { CODIGO_MAX, conferirCodigos, normalizarCodigo } from './codigo-turno.js';
import { horarioSugerido } from './horario-loja.js';
import { arrumarSetoresDosTurnos, conferirSetoresDosTurnos, lerSetoresDoTurno, nomesDosSetores } from './setores-do-turno.js';
import { ORDEM_DOS_DIAS } from '../ui/html.js';
import { datasDaConfig, MAX_DATAS_ESPECIAIS, MAX_MINIMO, resumoDosDias, ROTULOS_DOS_DIAS, SIGLAS } from './minimos-do-dia.js';

export const MAX_TURNOS = 4;
const MAX_SETORES = 30;

// ---------- formato da aba "Loja" ----------
/** Títulos das colunas, exatamente como o modelo escreve. A leitura aceita também os sinônimos abaixo. */
export const CABECALHOS = {
  horario: ['Dia', 'Abre', 'Fecha', 'Fechado'],
  /** "Saída para a pausa" e "Setores" são opcionais: sem a coluna, cada turno fica como está. */
  turnos: ['Código', 'Nome', 'Entrada', 'Saída', 'Pausa (min)', 'Saída para a pausa', 'Setores'],
  setores: ['Setor', 'Mínimo', 'Tipo de mínimo'],
  /** Colunas opcionais da parte SETORES, depois das três acima: o mínimo em cada dia da semana (em branco = o Mínimo). */
  diasDoSetor: SIGLAS.map(d => ROTULOS_DOS_DIAS[d]),
  datas: ['Data', 'Nome', 'Setor', 'Mínimo'],
} as const;
export const TITULOS_DAS_PARTES = {
  horario: 'HORÁRIO DE FUNCIONAMENTO', turnos: `TURNOS (de 1 a ${MAX_TURNOS})`, setores: 'SETORES', datas: 'DATAS ESPECIAIS',
} as const;
export const LINHA_TODOS = 'Todos os dias';

/**
 * Onde cada parte fica no modelo (linhas da planilha, contando de 1). A aba Equipe usa as faixas de
 * turnos e setores como listas (o turno pelo código, coluna A; o setor pelo nome, coluna A).
 */
export const POSICOES = {
  horarioCab: 5, todos: 6, primeiroDia: 7,
  turnosTitulo: 15, turnosCab: 16, turnos: [17, 17 + MAX_TURNOS - 1] as const,
  setoresTitulo: 22, setoresCab: 23, setores: [24, 24 + MAX_SETORES - 1] as const,
  /** Datas especiais: depois dos setores (uma linha por data e setor; a lista não tem tamanho fixo). */
  datasTitulo: 24 + MAX_SETORES + 1, datasCab: 24 + MAX_SETORES + 2,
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
  pausaSaida: ['saida para a pausa', 'saida para pausa', 'hora da pausa', 'inicio da pausa', 'saida da pausa'],
  setoresDoTurno: ['setores', 'setores do turno', 'setores deste turno'],
  setor: ['setor', 'nome do setor'],
  minimo: ['minimo', 'minimo de pessoas', 'minimo (pessoas)'],
  tipoMinimo: ['tipo de minimo', 'tipo do minimo', 'contar', 'minimo por'],
  data: ['data', 'data especial'],
};

/** Título de coluna de dia da semana na parte SETORES ("Sáb", "sabado", "Sábado", "Segunda-feira") → sigla. */
function diaDoTitulo(texto: string): DiaSigla | null {
  const v = normalizar(texto).replace(/-feira$/, '').replace(/\.$/, '');
  const nomes: Record<string, DiaSigla> = { segunda: 'seg', terca: 'ter', quarta: 'qua', quinta: 'qui', sexta: 'sex', sabado: 'sab', domingo: 'dom' };
  return SIGLAS.find(d => d === v) ?? nomes[v] ?? null;
}

/** "24/12/2026", "24/12/26", "2026-12-24", "24-12-2026" → "2026-12-24". Data que não existe → null. */
export function lerData(texto: string): string | null {
  const v = texto.trim();
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(v);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  const [a, m, d] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : br ? [Number(br[3]) + (br[3]?.length === 2 ? 2000 : 0), Number(br[2]), Number(br[1])] : [0, 0, 0];
  if (!a) return null;
  const data = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const t = Date.parse(`${data}T12:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === data ? data : null;
}
const dataBr = (iso: string) => iso.split('-').reverse().join('/');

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
/**
 * `pausaInicio`: a hora da saída para a pausa. undefined = a coluna não veio (a hora do turno fica como
 * está); null = em branco (o turno fica sem a hora da pausa).
 * `setores`: o texto da coluna "Setores" ("" = todos). undefined = a coluna não veio (ficam como estão).
 */
export type LinhaTurno = { linha: number; codigo: string; nome: string; inicio: string; fim: string; pausaMin: number; pausaInicio?: string | null; setores?: string };
/**
 * `dias`: só os dias cuja coluna está na planilha; número = mínimo do dia, null = em branco (vale o
 * Mínimo). Coluna de dia ausente = esse dia fica como está no setor.
 */
export type LinhaSetor = { linha: number; nome: string; minimo: number; modoMinimo: Setor['modoMinimo']; dias: Partial<Record<DiaSigla, number | null>> };
/** Uma data especial lida: o setor pelo nome, como veio da planilha. */
export type DataLida = { linha: number; data: string; nome: string; minimos: { linha: number; setor: string; minimo: number }[] };
/** O que a aba traz. Parte ausente (undefined) = fica como está na loja. */
export type ConfigLida = { dias?: DiaFuncionamento[]; turnos?: LinhaTurno[]; setores?: LinhaSetor[]; datas?: DataLida[] };

type Parte = 'horario' | 'turnos' | 'setores' | 'datas';
const CHAVE_DA_PARTE = { horario: 'dias', turnos: 'turnos', setores: 'setores', datas: 'datas' } as const;
const NOME_DA_PARTE = { horario: 'horário', turnos: 'turnos', setores: 'setores', datas: 'datas especiais' } as const;
const colunasDe = (cab: string[]) => {
  const achar = (nomes: string[]) => cab.findIndex(c => nomes.includes(c));
  return {
    dia: achar(SINONIMOS.dia), abre: achar(SINONIMOS.abre), fecha: achar(SINONIMOS.fecha), fechado: achar(SINONIMOS.fechado),
    codigo: achar(SINONIMOS.codigo), nome: achar(SINONIMOS.nome), entrada: achar(SINONIMOS.entrada), saida: achar(SINONIMOS.saida), pausa: achar(SINONIMOS.pausa), pausaSaida: achar(SINONIMOS.pausaSaida), setoresDoTurno: achar(SINONIMOS.setoresDoTurno),
    setor: achar(SINONIMOS.setor), minimo: achar(SINONIMOS.minimo), tipoMinimo: achar(SINONIMOS.tipoMinimo),
    data: achar(SINONIMOS.data),
    diasDoSetor: cab.flatMap((c, i) => { const d = diaDoTitulo(c); return d ? [{ dia: d, i }] : []; }),
  };
};
function parteDoCabecalho(cels: string[]): Parte | null {
  const c = colunasDe(cels.map(normalizar));
  if (c.dia === 0 && c.abre >= 0 && c.fecha >= 0) return 'horario';
  if (c.codigo >= 0 && c.entrada >= 0 && c.saida >= 0) return 'turnos';
  if (c.data === 0 && c.setor >= 0 && c.minimo >= 0) return 'datas';
  if (c.setor === 0 && c.minimo >= 0) return 'setores';
  return null;
}
const ehTitulo = (cels: string[]) => {
  const v = normalizar(cels[0] ?? '');
  return cels.slice(1).every(x => !x.trim()) && (v.startsWith('horario de funcionamento') || v === 'turnos' || v.startsWith('turnos (') || v === 'setores' || v.startsWith('datas especiais'));
};

/**
 * Lê a aba "Loja": cada parte começa na linha dos títulos dela (Dia/Abre/Fecha, Código/Entrada/Saída,
 * Setor/Mínimo, Data/Nome/Setor/Mínimo) e vai até a próxima parte. Linhas em branco são puladas. Os erros dizem a linha.
 */
export function lerAbaLoja(tabela: string[][]): { lida: ConfigLida; erros: string[] } {
  const erros: string[] = [];
  const cabecalhos: { parte: Parte; i: number }[] = [];
  tabela.forEach((cels, i) => { const p = parteDoCabecalho(cels); if (p) cabecalhos.push({ parte: p, i }); });
  const lida: ConfigLida = {};
  if (!cabecalhos.length) {
    return { lida, erros: ['A aba "Loja" precisa de pelo menos uma das partes: horário (títulos Dia, Abre, Fecha, Fechado), turnos (Código, Nome, Entrada, Saída, Pausa (min)), setores (Setor, Mínimo, Tipo de mínimo) ou datas especiais (Data, Nome, Setor, Mínimo). Baixe o modelo na tela Equipe para ver o formato.'] };
  }
  cabecalhos.forEach(({ parte, i }, k) => {
    const fim = cabecalhos[k + 1]?.i ?? tabela.length;
    const col = colunasDe((tabela[i] ?? []).map(normalizar));
    const linhas = tabela.slice(i + 1, fim).map((cels, j) => ({ cels, linha: i + j + 2 })).filter(({ cels }) => cels.some(c => c.trim()) && !ehTitulo(cels));
    const v = (cels: string[], c: number) => (c >= 0 ? (cels[c] ?? '').trim() : '');
    if (lida[CHAVE_DA_PARTE[parte]]) { erros.push(`Linha ${i + 1}: a parte de ${NOME_DA_PARTE[parte]} aparece duas vezes. Deixe só uma.`); return; }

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
        // Saída para a pausa (coluna opcional): em branco = sem hora; a volta é a saída + a pausa, dentro do turno.
        let pausaInicio: string | null | undefined;
        if (col.pausaSaida >= 0) {
          const texto = v(cels, col.pausaSaida);
          pausaInicio = texto ? lerHora(texto) : null;
          if (texto && !pausaInicio) p.push(`a saída para a pausa "${texto}" não é uma hora (use 13:00)`);
          else if (pausaInicio && inicio && fim && Number.isInteger(pausa)) {
            if (!pausa) p.push('com a saída para a pausa, a Pausa (min) precisa ter minutos');
            else if (!horaDaPausa({ inicio, fim, pausaMin: pausa, pausaInicio })) p.push(`a pausa (saída ${pausaInicio}, ${pausa} min) precisa ficar dentro do turno, entre ${inicio} e ${fim}`);
          }
        }
        if (p.length) { erros.push(`Linha ${linha} (turno ${nome || codigo || 'sem nome'}): ${p.join('; ')}.`); continue; }
        turnos.push({ linha, codigo: codigo.toUpperCase(), nome, inicio: inicio ?? '', fim: fim ?? '', pausaMin: pausa, ...(pausaInicio !== undefined ? { pausaInicio } : {}), ...(col.setoresDoTurno >= 0 ? { setores: v(cels, col.setoresDoTurno) } : {}) });
      }
      if (!turnos.length && !erros.some(e => e.includes('(turno '))) erros.push('Turnos: a parte de turnos está vazia. Preencha de 1 a 4 turnos, ou apague os títulos dessa parte para deixar os turnos como estão.');
      if (turnos.length > MAX_TURNOS) erros.push(`Turnos: a planilha aceita de 1 a ${MAX_TURNOS} turnos (veio ${turnos.length}). Para mais turnos, use a tela Loja.`);
      lida.turnos = turnos;
      return;
    }

    if (parte === 'datas') {
      // Uma linha por data e setor. A mesma data em várias linhas (uma por setor); o nome basta numa delas.
      const datas: DataLida[] = [];
      for (const { cels, linha } of linhas) {
        const dataTexto = v(cels, col.data), nome = v(cels, col.nome).replace(/\s+/g, ' '), setor = v(cels, col.setor).replace(/\s+/g, ' '), minimoTexto = v(cels, col.minimo);
        const p: string[] = [];
        const data = lerData(dataTexto);
        if (!dataTexto) p.push('preencha a data (ex.: 24/12/2026)');
        else if (!data) p.push(`a data "${dataTexto}" não existe ou não está no formato 24/12/2026`);
        if (nome.length > 60) p.push('nome com mais de 60 letras');
        const minimo = minimoTexto === '' ? null : Number(minimoTexto.replace(',', '.'));
        if (minimo !== null && (!Number.isInteger(minimo) || minimo < 0 || minimo > MAX_MINIMO)) p.push(`mínimo "${minimoTexto}" inválido: escreva quantas pessoas, de 0 a ${MAX_MINIMO}, ou deixe em branco`);
        if (minimo !== null && !setor) p.push('preencha o setor desse mínimo');
        if (p.length || !data) { erros.push(`Linha ${linha} (data especial ${nome || dataTexto || 'sem data'}): ${p.join('; ')}.`); continue; }
        let x = datas.find(y => y.data === data);
        if (!x) { x = { linha, data, nome, minimos: [] }; datas.push(x); }
        if (nome && x.nome && normalizar(nome) !== normalizar(x.nome)) { erros.push(`Linha ${linha}: a data ${dataBr(data)} já tem o nome "${x.nome}" (linha ${x.linha}). Use o mesmo nome ou deixe em branco.`); continue; }
        if (nome && !x.nome) x.nome = nome;
        if (setor && minimo !== null) {
          const repetida = x.minimos.find(m => normalizar(m.setor) === normalizar(setor));
          if (repetida) { erros.push(`Linha ${linha}: o setor "${setor}" já tem mínimo na data ${dataBr(data)} (linha ${repetida.linha}).`); continue; }
          x.minimos.push({ linha, setor, minimo });
        }
      }
      datas.filter(x => !x.nome).forEach(x => erros.push(`Data especial ${dataBr(x.data)} (linha ${x.linha}): escreva o nome (ex.: Véspera de Natal).`));
      if (datas.length > MAX_DATAS_ESPECIAIS) erros.push(`Datas especiais: no máximo ${MAX_DATAS_ESPECIAIS} (veio ${datas.length}). Tire as que já passaram.`);
      lida.datas = datas;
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
      const dias: LinhaSetor['dias'] = {};
      for (const { dia, i: c } of col.diasDoSetor) {
        const t = v(cels, c);
        const n = t === '' ? null : Number(t.replace(',', '.'));
        if (n !== null && (!Number.isInteger(n) || n < 0 || n > MAX_MINIMO)) p.push(`mínimo de ${ROTULOS_DOS_DIAS[dia]} "${t}" inválido: de 0 a ${MAX_MINIMO}, ou em branco (vale o Mínimo)`);
        dias[dia] = n;
      }
      if (p.length) { erros.push(`Linha ${linha} (setor ${nome || 'sem nome'}): ${p.join('; ')}.`); continue; }
      setores.push({ linha, nome, minimo, modoMinimo: modoMinimo ?? 'dia', dias });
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
  /** `setores`: "todos → Caixa, Açougue", só quando os setores do turno mudam. */
  | { tipo: 'alterado'; turno: Turno; mudancas: string[]; setores?: string }
  | { tipo: 'volta'; turno: Turno; mudancas: string[]; setores?: string }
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
export type MudancaDeData =
  | { tipo: 'novo'; data: DataEspecial }
  | { tipo: 'igual'; data: DataEspecial }
  | { tipo: 'alterado'; data: DataEspecial; mudancas: string[] }
  /** Estava na loja e não está na planilha: sai. */
  | { tipo: 'apagada'; data: DataEspecial };
export type PlanoDaConfig = {
  /** A configuração como fica (antes do histórico e dos arquivados, que o configParaSalvar põe). */
  nova: ConfigLoja;
  /** Só os dias que mudam. */
  dias: { dia: number; antes: string; depois: string }[];
  turnos: MudancaDeTurno[] | null;
  setores: MudancaDeSetor[] | null;
  /** null = a planilha não traz a parte DATAS ESPECIAIS (ficam como estão). */
  datas: MudancaDeData[] | null;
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
  if ((antes.pausaInicio ?? '') !== (depois.pausaInicio ?? '')) m.push(`saída para a pausa ${antes.pausaInicio ?? 'sem hora'} → ${depois.pausaInicio ?? 'sem hora'}`);
  return m;
}
function mudancaDosSetoresDoTurno(antes: Turno, depois: Turno, setoresAntes: Setor[], setoresDepois: Setor[]): { setores?: string } {
  const a = nomesDosSetores(antes, setoresAntes) || 'todos', d = nomesDosSetores(depois, setoresDepois) || 'todos';
  return a !== d ? { setores: `${a} → ${d}` } : {};
}
/** A linha do turno na prévia. Os setores aparecem uma vez só: "só para ..." quando não mudam, "antes → depois" quando mudam. */
export function textoDoTurno(x: MudancaDeTurno, setores: Setor[]): string {
  const t = x.turno, mudou = 'setores' in x ? x.setores : undefined, nomes = mudou ? '' : nomesDosSetores(t, setores);
  const mudancas = 'mudancas' in x && x.mudancas.length ? `: ${x.mudancas.join('; ')}` : '';
  return `${t.nome} (${t.codigo || '—'}) ${t.inicio}–${t.fim}, pausa ${t.pausaMin} min${nomes ? `, só para ${nomes}` : ''}${mudancas}${mudou ? `. Setores: ${mudou}` : ''}`;
}
function mudancasDoSetor(antes: Setor, depois: Setor): string[] {
  const m: string[] = [];
  if (antes.nome !== depois.nome) m.push(`nome ${antes.nome} → ${depois.nome}`);
  if (antes.minimo !== depois.minimo) m.push(`mínimo ${antes.minimo} → ${depois.minimo}`);
  if (antes.modoMinimo !== depois.modoMinimo) m.push(`conta ${antes.modoMinimo === 'turno' ? 'por turno' : 'por dia'} → ${depois.modoMinimo === 'turno' ? 'por turno' : 'por dia'}`);
  if (resumoDosDias(antes) !== resumoDosDias(depois)) m.push(`por dia da semana ${resumoDosDias(antes) || '—'} → ${resumoDosDias(depois) || '—'}`);
  return m;
}
/** Mínimos da data por nome de setor (ex.: "Caixa 4, Açougue 2"). */
export const textoDosMinimos = (x: DataEspecial, setores: Setor[]): string =>
  Object.entries(x.minimos).map(([id, n]) => `${setores.find(s => s.id === id)?.nome ?? 'setor'} ${n}`).join(', ') || 'nenhum setor';
function mudancasDaData(antes: DataEspecial, depois: DataEspecial, setoresAntes: Setor[], setoresDepois: Setor[]): string[] {
  const m: string[] = [];
  if (antes.nome !== depois.nome) m.push(`nome ${antes.nome} → ${depois.nome}`);
  const a = textoDosMinimos(antes, setoresAntes), d = textoDosMinimos(depois, setoresDepois);
  if (a !== d) m.push(`mínimos ${a} → ${d}`);
  return m;
}
/** O mínimo por dia da semana do setor depois da planilha: só os dias com coluna mudam. Sem nenhum dia, sem o campo. */
function diasDoSetorDepois(antes: Setor['minimoPorDia'], lidos: LinhaSetor['dias']): Setor['minimoPorDia'] {
  const r: Partial<Record<DiaSigla, number>> = {};
  for (const d of SIGLAS) {
    const n = d in lidos ? lidos[d] : antes?.[d];
    if (n !== null && n !== undefined) r[d] = n;
  }
  return Object.keys(r).length ? r : undefined;
}

/**
 * Configuração nova a partir da atual e da planilha. Confere antes: códigos únicos, horas por dia
 * dentro do limite da fase (o pacote de hoje), pausa da CLT, horários válidos. Com erro, não há plano.
 * `novoId` dá o id dos turnos e setores novos (a tela sorteia; os testes passam um fixo).
 * `podeMudarSetores`: false = quem importa não escolhe os setores dos turnos (só o dono): a mudança é recusada.
 */
export function planejarConfig(
  atual: ConfigLoja, lida: ConfigLida,
  opcoes: { pacote: PacoteRegras; equipe: PessoaDaLoja[]; novoId: (prefixo: string) => string; podeMudarSetores?: boolean },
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

  // Setores: pelo nome. Fora da planilha: sem ninguém sai; com pessoas fica. Vêm antes dos turnos, que
  // podem dizer os setores deles pelo nome (também um setor novo da mesma planilha).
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
      const porDia = diasDoSetorDepois(achado?.minimoPorDia, l.dias);
      if (porDia) x.minimoPorDia = porDia;
      if (achado) usados.add(achado.id);
      novos.push(x);
      if (!achado) setores.push({ tipo: 'novo', setor: x });
      else { const m = mudancasDoSetor(achado, x); setores.push(m.length ? { tipo: 'alterado', setor: x, mudancas: m } : { tipo: 'igual', setor: x }); }
    }
    for (const x of atual.setores) {
      if (usados.has(x.id)) continue;
      const pessoas = ativos.filter(p => p.setor === x.id).length;
      if (pessoas) { novos.push(JSON.parse(JSON.stringify(x)) as Setor); setores.push({ tipo: 'mantido', setor: x, pessoas }); } else setores.push({ tipo: 'tirado', setor: x });
    }
    nova.setores = novos;
    // Setor que saiu também sai das datas especiais que ficam.
    const ficam = new Set(novos.map(x => x.id));
    datasDaConfig(nova).forEach(x => { x.minimos = Object.fromEntries(Object.entries(x.minimos).filter(([id]) => ficam.has(id))); });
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
      let semLer = false;
      const t: Turno = { id, nome: l.nome, codigo: l.codigo, inicio: l.inicio, fim: l.fim, pausaMin: l.pausaMin };
      // Cor e base do turno de antes continuam (o motor e a escala usam).
      if (achado?.t.cor) t.cor = achado.t.cor;
      if (achado?.t.base) t.base = achado.t.base;
      // Hora da pausa: sem a coluna, a de antes continua (a volta acompanha a pausa nova); em branco, sai.
      const pausaInicio = l.pausaInicio === undefined ? achado?.t.pausaInicio : l.pausaInicio;
      if (pausaInicio) t.pausaInicio = pausaInicio;
      // Setores do turno: sem a coluna, ficam os de antes (menos o que saiu da loja); em branco, todos.
      if (l.setores === undefined) { if (achado?.t.setores) t.setores = [...achado.t.setores]; } else {
        const lidos = lerSetoresDoTurno(l.setores, nova.setores, normalizar);
        if (lidos.desconhecidos.length) { semLer = true; erros.push(`Linha ${l.linha} (turno ${l.nome}): na coluna Setores, ${lidos.desconhecidos.map(x => `"${x}"`).join(', ')} não ${lidos.desconhecidos.length === 1 ? 'existe' : 'existem'} na loja${lida.setores ? ' (nem na parte SETORES da planilha)' : ''}. Setores: ${nova.setores.map(x => x.nome).join(', ')}.`); }
        if (lidos.ids) t.setores = lidos.ids;
      }
      const soEste = { turnos: [t], setores: nova.setores };
      arrumarSetoresDosTurnos(soEste);
      if (!semLer && conferirSetoresDosTurnos(soEste).length) erros.push(`Linha ${l.linha} (turno ${l.nome}): os setores deste turno saem da loja pela planilha. Escreva na coluna Setores quem trabalha nele (em branco = todos).`);
      if (opcoes.podeMudarSetores === false && (nomesDosSetores(achado?.t ?? t, achado ? atual.setores : []) || 'todos') !== (nomesDosSetores(t, nova.setores) || 'todos')) erros.push(`Linha ${l.linha} (turno ${l.nome}): só o dono muda os setores de um turno. Deixe a coluna Setores como estava ou peça ao dono.`);
      novos.push(t);
      conferirTurno(t, opcoes.pacote).forEach(a => erros.push(`Linha ${l.linha}: ${a.mensagem}`));
      if (!achado) turnos.push({ tipo: 'novo', turno: t });
      else {
        const m = mudancasDoTurno(achado.t, t), s = mudancaDosSetoresDoTurno(achado.t, t, atual.setores, nova.setores);
        if (achado.arquivado) turnos.push({ tipo: 'volta', turno: t, mudancas: m, ...s });
        else turnos.push(m.length || s.setores ? { tipo: 'alterado', turno: t, mudancas: m, ...s } : { tipo: 'igual', turno: t });
      }
    }
    conferirCodigos(novos).forEach(e => erros.push(`Turnos: ${e}`));
    const nomes = new Map<string, string>();
    novos.forEach(t => { const k = normalizar(t.nome); if (nomes.has(k)) erros.push(`Turnos: dois turnos com o nome "${t.nome}". Use nomes diferentes.`); nomes.set(k, t.nome); });
    for (const t of atual.turnos) {
      if (!usados.has(t.id)) turnos.push({ tipo: 'arquivado', turno: t, pessoas: ativos.filter(p => p.turnoPadrao === t.id).length });
    }
    nova.turnos = novos;
  } else if (lida.setores) {
    // Sem a parte TURNOS: o setor que saiu da loja sai também dos turnos, que ficam.
    arrumarSetoresDosTurnos(nova);
    erros.push(...conferirSetoresDosTurnos(nova));
  }

  // Datas especiais: a parte da planilha é a lista inteira (a data que não estiver nela sai). O setor
  // é achado pelo nome entre os setores como ficam.
  let datas: MudancaDeData[] | null = null;
  if (lida.datas) {
    datas = [];
    const novas: DataEspecial[] = [];
    for (const l of lida.datas) {
      const minimos: Record<string, number> = {};
      for (const m of l.minimos) {
        const setor = nova.setores.find(x => normalizar(x.nome) === normalizar(m.setor));
        if (!setor) { erros.push(`Linha ${m.linha}: o setor "${m.setor}" não existe na loja (nem na parte SETORES da planilha).`); continue; }
        minimos[setor.id] = m.minimo;
      }
      const x: DataEspecial = { data: l.data, nome: l.nome, minimos };
      novas.push(x);
      const antes = datasDaConfig(atual).find(y => y.data === l.data);
      if (!antes) datas.push({ tipo: 'novo', data: x });
      else { const m = mudancasDaData(antes, x, atual.setores, nova.setores); datas.push(m.length ? { tipo: 'alterado', data: x, mudancas: m } : { tipo: 'igual', data: x }); }
    }
    for (const y of datasDaConfig(atual)) if (!novas.some(x => x.data === y.data)) datas.push({ tipo: 'apagada', data: y });
    novas.sort((a, b) => a.data.localeCompare(b.data));
    if (novas.length) nova.datasEspeciais = novas;
    else delete nova.datasEspeciais;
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
    && (datas ?? []).every(x => x.tipo === 'igual')
    && JSON.stringify(nova.turnos.map(t => t.id)) === JSON.stringify(atual.turnos.map(t => t.id))
    && JSON.stringify(nova.setores.map(x => x.id)) === JSON.stringify(atual.setores.map(x => x.id));
  return { plano: { nova, dias, turnos, setores, datas, modo, nada }, erros: [] };
}

// ---------- modelo ----------
const SIM_NAO = (b: boolean) => (b ? 'Sim' : 'Não');

/**
 * Aba "Loja" do modelo, já com a configuração atual da loja. As linhas seguem POSICOES (as listas da
 * aba Equipe apontam para elas). Sem configuração, vem um exemplo neutro para preencher.
 */
export function abaLoja(nomeLoja: string, config: Pick<ConfigLoja, 'dias' | 'turnos' | 'setores' | 'modo' | 'datasEspeciais'> | null): string[][] {
  const linhas: string[][] = Array.from({ length: POSICOES.datasCab }, () => []);
  const por = (n: number, l: string[]) => { linhas[n - 1] = l; };
  por(1, [`Configuração da loja${nomeLoja ? ` – ${nomeLoja}` : ''}`]);
  por(2, ['Preencha e importe na tela Loja > Importar configuração. O sistema mostra tudo antes de gravar. Veja a aba "Como preencher".']);
  por(4, [TITULOS_DAS_PARTES.horario]);
  por(POSICOES.horarioCab, [...CABECALHOS.horario]);
  const dias = config?.dias ?? [];
  const todos = horarioSugerido(dias);
  por(POSICOES.todos, [LINHA_TODOS, todos.inicio || '07:00', todos.fim || '20:00', '']);
  ORDEM_DOS_DIAS.forEach((d, linha) => {
    const x = dias.find(y => y.dia === d);
    const fechado = x ? !x.aberto : d === 6;
    const igual = !x || fechado || (x.inicio === todos.inicio && x.fim === todos.fim);
    por(POSICOES.primeiroDia + linha, [NOMES_DIAS_COMPLETOS[d] ?? '', igual ? '' : (x?.inicio ?? ''), igual ? '' : (x?.fim ?? ''), SIM_NAO(fechado)]);
  });
  const quantos = config?.turnos.length ?? 0;
  por(POSICOES.turnosTitulo, [quantos > MAX_TURNOS
    ? `${TITULOS_DAS_PARTES.turnos} – a loja tem ${quantos} turnos e a planilha leva ${MAX_TURNOS}: os que ficarem de fora vão para os arquivados ao importar`
    : TITULOS_DAS_PARTES.turnos]);
  por(POSICOES.turnosCab, [...CABECALHOS.turnos]);
  (config?.turnos ?? []).slice(0, MAX_TURNOS).forEach((t, i) => por(POSICOES.turnos[0] + i, [t.codigo, t.nome, t.inicio, t.fim, String(t.pausaMin), t.pausaInicio ?? '', nomesDosSetores(t, config?.setores ?? [])]));
  por(POSICOES.setoresTitulo, [TITULOS_DAS_PARTES.setores]);
  por(POSICOES.setoresCab, [...CABECALHOS.setores, ...CABECALHOS.diasDoSetor]);
  (config?.setores ?? []).slice(0, MAX_SETORES).forEach((x, i) => por(POSICOES.setores[0] + i, [
    x.nome, String(x.minimo), config?.modo === 'turnos' && x.modoMinimo === 'turno' ? 'por turno' : 'por dia',
    ...SIGLAS.map(d => (x.minimoPorDia?.[d] === undefined ? '' : String(x.minimoPorDia[d]))),
  ]));
  por(POSICOES.datasTitulo, [`${TITULOS_DAS_PARTES.datas} (opcional: dia com mínimo diferente, uma linha por setor; setor fora da lista segue a regra normal)`]);
  por(POSICOES.datasCab, [...CABECALHOS.datas]);
  for (const x of [...datasDaConfig(config)].sort((a, b) => a.data.localeCompare(b.data))) {
    const minimos = Object.entries(x.minimos).map(([id, n]) => [config?.setores.find(s => s.id === id)?.nome ?? '', n] as const).filter(([nome]) => nome);
    if (!minimos.length) linhas.push([dataBr(x.data), x.nome, '', '']);
    minimos.forEach(([nome, n]) => linhas.push([dataBr(x.data), x.nome, nome, String(n)]));
  }
  return linhas;
}
