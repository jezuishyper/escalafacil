// Importação da equipe por planilha (CSV ou XLSX): ler, conferir linha a linha, reconhecer quem
// já está cadastrado e montar o que gravar. Tudo puro: a tela mostra a prévia e só grava depois.
// Reconhece a pessoa pelo CPF; sem CPF, por nome + função. Se houver mais de uma pessoa possível,
// não junta sozinho: a prévia pergunta.
import { cpfValido, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, Sexo, TipoColaborador, Turno } from '@escalafacil/tipos';
import { semVazios } from '../dados/campos.js';
import { turnosDoSetor } from '../loja/setores-do-turno.js';

export type Existente = { id: string; dados: Colaborador; cpf?: string; telefone?: string };
export type LinhaLida = {
  /** Número da linha na planilha (como o Excel mostra). */
  linha: number;
  nome: string;
  funcao: string;
  /** Setor e turno: '' = coluna vazia. O que ela quer dizer depende de a pessoa já estar cadastrada (`planejar`). */
  setor: string;
  turnoPadrao: string;
  /** undefined = coluna vazia: mantém o que já estava. */
  sexo: Sexo | undefined;
  telefone: string | undefined;
  cpf: string;
  /** Coluna Tipo: Fixa ou Folguista. undefined = coluna vazia: mantém o que já estava (pessoa nova = fixa). */
  tipo: TipoColaborador | undefined;
  /** Não impede de gravar: o turno não atende o setor da pessoa (a prévia mostra). */
  aviso?: string;
};
export type ErroDeLinha = { linha: number; mensagem: string };

export const normalizar = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const soDigitos = (s: string) => s.replace(/\D/g, '');

const nomeECodigo = (t: Pick<Turno, 'nome' | 'codigo'>) => (t.codigo ? `${t.nome} (${t.codigo})` : t.nome);

/**
 * Turno escrito na planilha: primeiro pelo código exato, depois pelo nome (ou o id). Se o texto servir
 * para dois turnos (ex.: o código de um e o nome de outro), a linha é recusada: o sistema não escolhe sozinho.
 */
export function acharTurno(texto: string, turnos: Turno[]): { turno: Turno } | { problema: string } {
  const v = normalizar(texto);
  const porCodigo = turnos.filter(t => t.codigo && normalizar(t.codigo) === v);
  const porNome = turnos.filter(t => normalizar(t.nome) === v || t.id === texto.trim());
  const achados = [...new Set([...porCodigo, ...porNome])];
  const [unico] = achados;
  if (unico && achados.length === 1) return { turno: unico };
  if (achados.length > 1) return { problema: `O turno "${texto}" serve para mais de um turno desta loja: ${achados.map(nomeECodigo).join(', ')}. Escreva o código de um deles.` };
  return { problema: `O turno "${texto}" não existe nesta loja. Turnos: ${turnos.map(nomeECodigo).join(', ') || 'nenhum'}.` };
}

export const formatarCpf = (cpf: string): string => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

// ---------- leitura do arquivo ----------
/** CSV com vírgula, ponto e vírgula (Excel em português) ou tabulação; aspas e quebras de linha. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const contar = (c: string) => primeira.split(c).length - 1;
  const sep = [';', '\t', ','].reduce((a, b) => (contar(b) > contar(a) ? b : a), ',');
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i] ?? '';
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/**
 * Aba da equipe na planilha do Excel: a que se chama "Equipe"; senão, a primeira que começa com a
 * coluna "Nome"; senão, a primeira aba. (O modelo tem as instruções na primeira aba.)
 * A biblioteca só carrega quando alguém escolhe um XLSX.
 */
export async function lerXlsx(dados: ArrayBuffer): Promise<string[][]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(dados, { type: 'array' });
  const tabelas = wb.SheetNames.map(nome => {
    const aba = wb.Sheets[nome];
    const t = aba ? XLSX.utils.sheet_to_json<unknown[]>(aba, { header: 1, raw: false, defval: '' }).map(l => l.map(c => String(c ?? ''))) : [];
    return { nome, t };
  });
  const comNome = (t: string[][]) => (t.find(l => l.some(c => c.trim())) ?? []).map(normalizar).some(c => COLUNAS.nome.includes(c));
  const escolhida = tabelas.find(x => normalizar(x.nome) === 'equipe' && comNome(x.t)) ?? tabelas.find(x => comNome(x.t)) ?? tabelas[0];
  return escolhida?.t ?? [];
}

// ---------- conferência ----------
const COLUNAS: Record<'nome' | 'funcao' | 'setor' | 'turno' | 'sexo' | 'telefone' | 'cpf' | 'tipo', string[]> = {
  nome: ['nome', 'nome completo', 'colaborador', 'funcionario', 'funcionaria'],
  funcao: ['funcao', 'cargo'],
  setor: ['setor', 'departamento', 'secao'],
  turno: ['turno', 'turno padrao'],
  sexo: ['sexo', 'genero'],
  telefone: ['telefone', 'celular', 'whatsapp', 'fone'],
  cpf: ['cpf'],
  tipo: ['tipo', 'tipo de contrato', 'contrato', 'vinculo'],
};
/** Coluna Tipo (vazio = fica como está; pessoa nova = fixa). Folguista é autônomo, contrato por dia ("extra", "diarista"). */
const TIPOS: Record<string, TipoColaborador> = {
  fixa: 'fixa', fixo: 'fixa', clt: 'fixa', efetivo: 'fixa', efetiva: 'fixa',
  folguista: 'folguista', extra: 'folguista', diarista: 'folguista', autonomo: 'folguista', autonoma: 'folguista',
};
const SEXOS: Record<string, Sexo> = { m: 'M', masculino: 'M', homem: 'M', f: 'F', feminino: 'F', mulher: 'F' };

export function interpretar(tabela: string[][], config: Pick<ConfigLoja, 'setores' | 'turnos'>): { linhas: LinhaLida[]; erros: ErroDeLinha[]; geral?: string } {
  const inicio = tabela.findIndex(l => l.some(c => c.trim()));
  const cab = (tabela[inicio] ?? []).map(normalizar);
  const col = Object.fromEntries(Object.entries(COLUNAS).map(([k, nomes]) => [k, cab.findIndex(c => nomes.includes(c))])) as Record<keyof typeof COLUNAS, number>;
  if (inicio < 0 || col.nome < 0) return { linhas: [], erros: [], geral: 'A planilha precisa de uma linha de títulos com a coluna "Nome". Baixe o modelo para ver o formato.' };
  if (col.funcao < 0) return { linhas: [], erros: [], geral: 'A planilha precisa da coluna "Função": ela ajuda a reconhecer quem já está cadastrado.' };

  const setores = config.setores;
  const achaSetor = (v: string) => setores.find(s => normalizar(s.nome) === normalizar(v) || s.id === v);
  const linhas: LinhaLida[] = [];
  const erros: ErroDeLinha[] = [];
  const porCpf = new Map<string, number>();
  const porNome = new Map<string, LinhaLida>();

  tabela.slice(inicio + 1).forEach((cels, i) => {
    const linha = inicio + i + 2;
    const v = (k: keyof typeof COLUNAS) => (col[k] >= 0 ? (cels[col[k]] ?? '').trim() : '');
    if (!cels.some(c => c.trim())) return;
    const problemas: string[] = [];
    const nome = v('nome').replace(/\s+/g, ' ');
    const funcao = v('funcao').replace(/\s+/g, ' ');
    if (ehLinhaDeExemplo(nome)) { erros.push({ linha, mensagem: 'Linha de exemplo do modelo: apague esta linha antes de importar.' }); return; }
    if (!nome) problemas.push('Falta o nome.');
    else if (nome.length > 120) problemas.push('Nome com mais de 120 letras.');
    if (!funcao) problemas.push('Falta a função (ela ajuda a reconhecer a pessoa quando não há CPF).');
    else if (funcao.length > 60) problemas.push('Função com mais de 60 letras.');

    const tipoTexto = normalizar(v('tipo'));
    const tipo = tipoTexto ? TIPOS[tipoTexto] : undefined;
    if (tipoTexto && !tipo) problemas.push(`Tipo "${v('tipo')}" não reconhecido. Use Fixa ou Folguista (ou deixe em branco para fixa).`);

    // Setor e turno em branco são decididos em `planejar`, que sabe quem já está cadastrado.
    let setor = '';
    const setorTexto = v('setor');
    if (setorTexto) {
      const s = achaSetor(setorTexto);
      if (s) setor = s.id;
      else problemas.push(`O setor "${setorTexto}" não existe nesta loja. Setores: ${setores.map(x => x.nome).join(', ') || 'nenhum'}.`);
    }

    let turnoPadrao = '';
    const turnoTexto = v('turno');
    if (turnoTexto) {
      const r = acharTurno(turnoTexto, config.turnos);
      if ('turno' in r) turnoPadrao = r.turno.id;
      else problemas.push(r.problema);
    }

    const sexoTexto = normalizar(v('sexo'));
    const sexo = sexoTexto ? SEXOS[sexoTexto] : undefined;
    if (sexoTexto && !sexo) problemas.push(`Sexo "${v('sexo')}" não reconhecido. Use M, F ou deixe em branco.`);

    const telefoneTexto = v('telefone');
    const telefone = telefoneTexto ? soDigitos(telefoneTexto) : undefined;
    if (telefone && (telefone.length < 10 || telefone.length > 13)) problemas.push('Telefone deve ter DDD e número (10 a 13 números).');

    let cpf = normalizarCpf(v('cpf'));
    // O Excel guarda CPF como número e some com o zero da frente.
    if (cpf && cpf.length >= 9 && cpf.length < 11) cpf = cpf.padStart(11, '0');
    // CPF é opcional: vazio passa; preenchido, tem de ser válido (validador único, do motor).
    if (cpf && !cpfValido(cpf)) problemas.push(MENSAGEM_CPF_INVALIDO);

    // Mesma pessoa duas vezes no arquivo.
    if (!problemas.length) {
      const chaveNome = `${normalizar(nome)}|${normalizar(funcao)}`;
      const antes = cpf ? porCpf.get(cpf) : undefined;
      const outra = porNome.get(chaveNome);
      if (antes) problemas.push(`CPF repetido: já está na linha ${antes}.`);
      else if (outra && (!cpf || !outra.cpf)) problemas.push(`Repetida: mesmo nome e função da linha ${outra.linha}.`);
    }

    if (problemas.length) { erros.push({ linha, mensagem: problemas.join(' ') }); return; }
    const lida: LinhaLida = { linha, nome, funcao, setor, turnoPadrao, sexo, telefone, cpf, tipo };
    if (cpf) porCpf.set(cpf, linha);
    porNome.set(`${normalizar(nome)}|${normalizar(funcao)}`, lida);
    linhas.push(lida);
  });
  return { linhas, erros };
}

// ---------- o que a coluna em branco quer dizer ----------
type ConfigDaImportacao = Pick<ConfigLoja, 'setores' | 'turnos'>;
/** A linha pronta para gravar; `fica` = o que veio em branco e continua como está no cadastro (a prévia mostra). */
export type Pronta = { linha: LinhaLida; fica: string[] };
export type Resposta = Pronta | { problema: string };

/**
 * Setor, turno e tipo em branco. Pessoa JÁ cadastrada (`antes`): os três ficam como estão. Pessoa NOVA
 * (ou sem setor ou turno no cadastro): precisa do setor, e o turno segue a tela da Equipe: com um turno só para o setor, é ele; com mais de um ou nenhum, a linha é recusada (nunca o
 * primeiro da lista em silêncio).
 */
function completar(l: LinhaLida, config: ConfigDaImportacao, antes?: Colaborador): Resposta {
  const folguista = (l.tipo ?? antes?.tipo) === 'folguista';
  const setor = l.setor || antes?.setor || (!folguista && config.setores.length === 1 ? config.setores[0]?.id ?? '' : '');
  if (!setor && !folguista) return { problema: 'Falta o setor. (Só o folguista pode ficar sem setor: escreva Folguista na coluna Tipo.)' };
  const doSetor = turnosDoSetor(config.turnos, setor);
  let turnoPadrao = l.turnoPadrao || antes?.turnoPadrao || '';
  if (!turnoPadrao && !folguista && config.turnos.length) {
    if (doSetor.length !== 1) return { problema: doSetor.length ? 'Informe o turno: este setor tem mais de um turno.' : 'Informe o turno: nenhum turno atende este setor.' };
    turnoPadrao = doSetor[0]?.id ?? '';
  }
  const turno = config.turnos.find(t => t.id === turnoPadrao);
  const nomeDoSetor = config.setores.find(x => x.id === setor)?.nome;
  // Aviso só do que a planilha mexe (turno escrito ou setor trocado); o resto a tela Equipe já mostra no alto.
  const avisa = turno && nomeDoSetor !== undefined && !doSetor.includes(turno) && (l.turnoPadrao || setor !== antes?.setor);
  const aviso = avisa ? `O turno ${nomeECodigo(turno)} não atende o setor ${nomeDoSetor}.${doSetor.length ? ` Turnos do setor: ${doSetor.map(nomeECodigo).join(', ')}.` : ''}` : '';
  const fica: string[] = [];
  if (antes && !l.setor && setor === antes.setor) fica.push(`setor: fica como está (${nomeDoSetor ?? (setor ? 'um setor que a loja não tem mais' : 'sem setor')})`);
  if (antes && !l.turnoPadrao && turnoPadrao === antes.turnoPadrao) fica.push(`turno: fica como está (${turno ? turno.nome : turnoPadrao ? 'um turno que a loja não tem mais' : 'sem turno'})`);
  if (antes && !l.tipo) fica.push(`tipo: fica como está (${folguista ? 'folguista' : 'fixa'})`);
  return { linha: { ...l, setor, turnoPadrao, ...(aviso ? { aviso } : {}) }, fica };
}

// ---------- quem é quem ----------
export type ItemDoPlano =
  | { tipo: 'nova'; linha: LinhaLida }
  | { tipo: 'atualizar'; linha: LinhaLida; id: string; mudancas: string[]; fica: string[] }
  | { tipo: 'igual'; linha: LinhaLida; id: string; fica: string[] }
  /** Mais de uma pessoa cadastrada pode ser esta: a tela pergunta. `respostas`: como a linha fica para cada uma (pelo id) e para "nova". */
  | { tipo: 'duvida'; linha: LinhaLida; candidatos: Existente[]; respostas: Record<string, Resposta> };

/** Campos que a linha muda na pessoa cadastrada. */
export function mudancasDe(l: LinhaLida, e: Existente): string[] {
  const m: string[] = [];
  if (l.nome !== e.dados.nome) m.push('nome');
  if (l.funcao !== e.dados.funcao) m.push('função');
  if (l.setor !== e.dados.setor) m.push('setor');
  if (l.turnoPadrao !== e.dados.turnoPadrao) m.push('turno');
  if (l.sexo !== undefined && l.sexo !== e.dados.sexo) m.push('sexo');
  if (l.telefone !== undefined && l.telefone !== (e.telefone ?? '')) m.push('telefone');
  if (l.cpf && l.cpf !== e.cpf) m.push('CPF');
  if (l.tipo !== undefined && l.tipo !== (e.dados.tipo ?? 'fixa')) m.push(l.tipo === 'folguista' ? 'passa a folguista' : 'passa a fixa');
  if (!e.dados.ativo) m.push('volta a ficar ativa');
  return m;
}

/** Reconhece cada linha. `erros`: linhas que não dá para gravar sem corrigir a planilha (ficam de fora; as outras seguem). */
export function planejar(linhas: LinhaLida[], existentes: Existente[], config: ConfigDaImportacao): { plano: ItemDoPlano[]; erros: ErroDeLinha[] } {
  const usados = new Set<string>();
  const plano: ItemDoPlano[] = [];
  const erros: ErroDeLinha[] = [];
  for (const l of linhas) {
    const livres = existentes.filter(e => !usados.has(e.id));
    let achou = l.cpf ? livres.find(e => e.cpf === l.cpf) : undefined;
    if (!achou) {
      // Sem CPF (na planilha ou no cadastro), nome + função. CPFs diferentes = pessoas diferentes.
      const candidatos = livres.filter(e => normalizar(e.dados.nome) === normalizar(l.nome)
        && normalizar(e.dados.funcao) === normalizar(l.funcao) && (!l.cpf || !e.cpf));
      if (candidatos.length > 1) {
        const respostas: Record<string, Resposta> = { nova: completar(l, config), ...Object.fromEntries(candidatos.map(e => [e.id, completar(l, config, e.dados)])) };
        const problemas = Object.values(respostas).flatMap(r => ('problema' in r ? [r.problema] : []));
        // Nenhuma resposta serviria: a linha é recusada em vez de perguntar.
        if (problemas.length === candidatos.length + 1) erros.push({ linha: l.linha, mensagem: problemas[0] ?? '' });
        else plano.push({ tipo: 'duvida', linha: l, candidatos, respostas });
        continue;
      }
      achou = candidatos[0];
    }
    if (achou) usados.add(achou.id);
    const r = completar(l, config, achou?.dados);
    if ('problema' in r) { erros.push({ linha: l.linha, mensagem: r.problema }); continue; }
    if (!achou) { plano.push({ tipo: 'nova', linha: r.linha }); continue; }
    const mudancas = mudancasDe(r.linha, achou);
    plano.push(mudancas.length ? { tipo: 'atualizar', id: achou.id, mudancas, ...r } : { tipo: 'igual', id: achou.id, ...r });
  }
  return { plano, erros };
}

// ---------- o que gravar ----------
/** Resposta da dúvida: o id da pessoa cadastrada, ou "nova". */
export type Escolhas = Record<number, string>;
/** cpf e telefone vão para a caixa Documentos; só os que mudam. */
export type GravacaoDePessoa = { id?: string; dados: Colaborador; cpf?: string; telefone?: string };

/**
 * Cadastro de quem já existe, atualizado pela planilha. Montado campo por campo, como o
 * cadastroParaGravar (equipe/cadastro.ts): nunca espalha o que veio do banco, porque um campo fora da
 * lista das regras (colaboradorValido) faria o banco recusar a gravação. Da planilha vêm nome, função,
 * setor, turno, tipo e sexo (coluna vazia = fica o de antes, ver `completar`); a pessoa volta a ficar ativa; autorização de
 * WhatsApp, histórico de lojas e de dias e domingos seguidos ficam como estavam.
 */
function cadastroAtualizado(antes: Colaborador, l: LinhaLida): Colaborador {
  return semVazios<Colaborador>({
    nome: l.nome,
    funcao: l.funcao,
    setor: l.setor,
    turnoPadrao: l.turnoPadrao,
    sexo: l.sexo ?? antes.sexo,
    consentimentoWhatsApp: antes.consentimentoWhatsApp,
    ativo: true,
    historicoLojas: antes.historicoLojas ?? [],
    diasSeguidosAntes: antes.diasSeguidosAntes,
    domingosSeguidosAntes: antes.domingosSeguidosAntes,
    semanaDoHistorico: antes.semanaDoHistorico,
    tipo: l.tipo ?? antes.tipo,
  });
}

export function gravacoesDaImportacao(plano: ItemDoPlano[], existentes: Existente[], escolhas: Escolhas): { gravacoes: GravacaoDePessoa[]; semResposta: number[] } {
  const porId = new Map(existentes.map(e => [e.id, e]));
  const gravacoes: GravacaoDePessoa[] = [];
  const semResposta: number[] = [];
  const nova = (l: LinhaLida): GravacaoDePessoa => ({
    dados: {
      nome: l.nome, funcao: l.funcao, setor: l.setor, turnoPadrao: l.turnoPadrao, sexo: l.sexo ?? '',
      // Autorização de WhatsApp não vem de planilha: a pessoa autoriza e o registro é feito na tela.
      consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo: l.tipo ?? 'fixa',
    },
    ...(l.cpf ? { cpf: l.cpf } : {}),
    ...(l.telefone ? { telefone: l.telefone } : {}),
  });
  const atualizar = (l: LinhaLida, e: Existente): GravacaoDePessoa => ({
    id: e.id,
    dados: cadastroAtualizado(e.dados, l),
    ...(l.cpf && l.cpf !== e.cpf ? { cpf: l.cpf } : {}),
    ...(l.telefone && l.telefone !== e.telefone ? { telefone: l.telefone } : {}),
  });
  for (const item of plano) {
    if (item.tipo === 'igual') continue;
    if (item.tipo === 'nova') { gravacoes.push(nova(item.linha)); continue; }
    if (item.tipo === 'atualizar') { const e = porId.get(item.id); if (e) gravacoes.push(atualizar(item.linha, e)); continue; }
    const escolha = escolhas[item.linha.linha];
    const e = escolha ? porId.get(escolha) : undefined;
    const r = escolha ? item.respostas[escolha] : undefined;
    if (!r || 'problema' in r) semResposta.push(item.linha.linha);
    else if (escolha === 'nova') gravacoes.push(nova(r.linha));
    else if (e) gravacoes.push(atualizar(r.linha, e));
    else semResposta.push(item.linha.linha);
  }
  return { gravacoes, semResposta };
}

/** Linha de exemplo do modelo (nome começando com "EXEMPLO"): nunca é importada. */
export const ehLinhaDeExemplo = (nome: string): boolean => normalizar(nome).startsWith('exemplo');

/** Modelo para baixar: os títulos que a importação entende e uma linha de exemplo, que a importação recusa. */
export function modeloCsv(config: Pick<ConfigLoja, 'setores' | 'turnos'>): string {
  const setor = config.setores[0]?.nome ?? 'Caixa';
  const turno = config.turnos[0]?.codigo || config.turnos[0]?.nome || '';
  return `\uFEFFNome;Função;Setor;Turno;Sexo;Telefone;CPF\r\nEXEMPLO (apague esta linha) Maria da Silva;Operadora de caixa;${setor};${turno};F;(81) 90000-0001;000.000.000-00\r\n`;
}
