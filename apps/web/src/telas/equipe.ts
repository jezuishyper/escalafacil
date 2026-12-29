// Equipe da loja: lista por setor, cadastro e importação por planilha (CSV ou XLSX) com prévia.
// Gravam: dono, supervisor (sem ver CPF e celular) e gerente (o de turno, só as pessoas do turno dele). CPF e celular:
// só dono e gerente veem (caixa Documentos).
import { cpfValido, MENSAGEM_CPF_INVALIDO, normalizarCpf } from '@escalafacil/motor';
import type { ConfigLoja, DocumentoColaborador, Sexo, TipoColaborador } from '@escalafacil/tipos';
import { estado, ir, redesenhar, type Tela } from '../app/nucleo.js';
import { conferirCpf } from '../dados/funcoes.js';
import { importarColaboradores, observarDocumentos, observarDocumentosDe, observarEquipe, salvarColaborador, type ColaboradorComId } from '../dados/equipe.js';
import { observarFerias, type FeriasComId } from '../dados/ferias.js';
import { cadastroParaGravar } from '../equipe/cadastro.js';
import { domingosDoCadastro, opcoesDeDomingo, opcoesDeQuantos, type DomingosAntes } from '../equipe/domingos-antes.js';
import { mensagemDeErro } from '../dados/erros.js';
import { lojaGravavel, observarConfig, observarLoja, type LojaComId } from '../dados/lojas.js';
import {
  formatarCpf, gravacoesDaImportacao, interpretar, lerCsv, lerXlsx, normalizar, planejar,
  type ErroDeLinha, type Escolhas, type Existente, type ItemDoPlano, type Pronta,
} from '../equipe/importacao.js';
import { abrirMarcarFerias, periodo } from './ferias.js';
import { ehDoMeuTurno, turnosDoGerente } from '../escala/gerente-de-turno.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { baixarArquivo, nomeDeArquivo } from '../ui/baixar.js';
import { ICONE, carregando, esc, falhou, se, vazio } from '../ui/html.js';
import { horarioDoTurno } from '../loja/hora-da-pausa.js';
import { pessoasForaDosTurnosDoSetor, turnosDoSetor, turnosParaEscolher } from '../loja/setores-do-turno.js';

type Formulario = {
  id?: string;
  nome: string; funcao: string; setor: string; turnoPadrao: string; sexo: Sexo; telefone: string; cpf: string; consentimentoWhatsApp: boolean;
  tipo: TipoColaborador;
  erro: string;
} & DomingosAntes;
type Importacao = {
  etapa: 'escolher' | 'lendo' | 'previa' | 'gravando';
  arquivo: string;
  geral?: string;
  erros: ErroDeLinha[];
  plano: ItemDoPlano[];
  existentes: Existente[];
  escolhas: Escolhas;
};

const SEXOS: { v: Sexo; rotulo: string }[] = [{ v: '', rotulo: 'Não informado' }, { v: 'F', rotulo: 'Feminino' }, { v: 'M', rotulo: 'Masculino' }];

/** Texto do arquivo: CSV do Excel em português costuma vir em Windows-1252, não em UTF-8. */
function decodificar(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

export function telaEquipe(lojaId: string): Tela {
  const org = estado.org;
  const s = {
    loja: undefined as LojaComId | null | undefined,
    config: undefined as ConfigLoja | null | undefined,
    equipe: undefined as ColaboradorComId[] | undefined,
    ferias: [] as FeriasComId[],
    /** CPF e celular (só dono e gerente leem; o gerente de turno, só das pessoas dele). */
    docs: {} as Record<string, DocumentoColaborador>,
    /** A lista da loja inteira já chegou (dono e gerente da loja inteira). */
    docsProntos: false,
    erro: '',
    busca: '',
    desligados: false,
    form: null as Formulario | null,
    imp: null as Importacao | null,
    salvando: false,
  };
  const papel = () => estado.membro?.papel ?? '';
  const veCpf = () => papel() === 'dono' || papel() === 'gerente';
  const cpfDe = (id: string) => s.docs[id]?.cpf ?? '';
  /** Gerente de turno: os turnos dele; undefined = a loja inteira. */
  const meus = () => turnosDoGerente(estado.membro, lojaId);
  const podeEditar = () => ['dono', 'supervisor', 'gerente'].includes(papel()) && lojaGravavel(s.loja);
  /** Cadastro e férias desta pessoa (o gerente de turno, só de quem é do turno dele). */
  const podeMexer = (c: ColaboradorComId | undefined) => podeEditar() && ehDoMeuTurno(c, meus());
  /** O gerente de turno ouve o documento de cada pessoa dele; os outros, a lista. */
  let docsDoTurno: ReturnType<typeof observarDocumentosDe> | undefined;
  const pedirDocs = () => docsDoTurno?.ver((s.equipe ?? []).filter(c => ehDoMeuTurno(c, meus())).map(c => c.id));
  /** Já se sabe o CPF e o celular desta pessoa (ou que ela não tem)? Sem saber, salvar apagaria os dois. */
  const docConhecido = (id: string) => !veCpf() || (meus() ? id in s.docs : s.docsProntos);
  /** A planilha traz CPF, celular e a loja inteira: só o dono e o gerente da loja inteira. */
  const podeImportar = () => podeEditar() && veCpf() && !meus();
  const proximasFerias = (id: string) => s.ferias.find(f => f.colaboradorId === id);
  const nomeSetor = (id: string) => s.config?.setores.find(x => x.id === id)?.nome ?? 'Sem setor';
  const nomeTurno = (id: string) => s.config?.turnos.find(x => x.id === id)?.nome ?? '';

  /** Os turnos que quem está na tela pode pôr no cadastro. */
  const turnosDaPessoa = () => { const m = meus(); return (s.config?.turnos ?? []).filter(t => !m || m.includes(t.id)); };
  const paraEscolher = (setor: string) => {
    const doSetor = turnosParaEscolher(s.config?.turnos ?? [], setor).filter(t => turnosDaPessoa().includes(t));
    return doSetor.length ? doSetor : turnosDaPessoa();
  };
  /** O setor tem turnos escolhidos na tela Loja (nem todos servem para ele)? */
  const temTurnoAEscolher = (setor: string) => paraEscolher(setor).length < turnosDaPessoa().length;

  // ---------- formulário ----------
  function abrirForm(c?: ColaboradorComId): void {
    const cfg = s.config;
    s.imp = null;
    s.form = c
      ? { id: c.id, nome: c.nome, funcao: c.funcao, setor: c.setor, turnoPadrao: c.turnoPadrao, sexo: c.sexo, telefone: s.docs[c.id]?.telefone ?? '', cpf: cpfDe(c.id) ? formatarCpf(cpfDe(c.id)) : '', consentimentoWhatsApp: c.consentimentoWhatsApp, tipo: c.tipo ?? 'fixa', ...domingosDoCadastro(c, estado.hoje), erro: '' }
      : { nome: '', funcao: '', setor: cfg?.setores[0]?.id ?? '', turnoPadrao: paraEscolher(cfg?.setores[0]?.id ?? '')[0]?.id ?? '', sexo: '', telefone: '', cpf: '', consentimentoWhatsApp: false, tipo: 'fixa', ...domingosDoCadastro(undefined, estado.hoje), erro: '' };
    redesenhar();
    document.getElementById('f-nome')?.focus();
  }

  async function salvar(ativo?: boolean): Promise<void> {
    const f = s.form;
    if (!f || !podeEditar()) return;
    // CPF é opcional: vazio passa; preenchido, tem de ser válido (validador único, do motor; o banco confere de novo).
    const cpf = normalizarCpf(f.cpf);
    if (cpf && !cpfValido(cpf)) { f.erro = MENSAGEM_CPF_INVALIDO; redesenhar(); return; }
    // Quem lê a loja inteira vê de quem é. Para o gerente de turno, só o servidor confere (abaixo) e nunca diz o nome.
    const outro = cpf && !meus() ? Object.entries(s.docs).find(([id, x]) => x.cpf === cpf && id !== f.id) : undefined;
    if (outro) { f.erro = `Este CPF já é de ${s.equipe?.find(c => c.id === outro[0])?.nome ?? 'outra pessoa'} nesta loja.`; redesenhar(); return; }
    const telefone = f.telefone.replace(/\D/g, '');
    if (telefone && (telefone.length < 10 || telefone.length > 13)) { f.erro = 'Telefone deve ter DDD e número.'; redesenhar(); return; }
    // Lista explícita de campos (a mesma das regras do banco): a pessoa lida traz o id, que o banco recusa.
    const antes = s.equipe?.find(c => c.id === f.id);
    if (antes && !podeMexer(antes)) return;
    // Quem não vê o celular (supervisor) não mexe na autorização de WhatsApp: fica a que estava.
    const dados = cadastroParaGravar(antes, veCpf() ? f : { ...f, consentimentoWhatsApp: antes?.consentimentoWhatsApp ?? false }, { ...(ativo !== undefined ? { ativo } : {}), temTelefone: !veCpf() || !!telefone });
    if (ativo !== false && f.tipo !== 'folguista' && !f.turnoPadrao && temTurnoAEscolher(f.setor)) { f.erro = `Escolha o turno: o de antes não atende o setor ${nomeSetor(f.setor)}.`; redesenhar(); return; }
    s.salvando = true; redesenhar();
    // CPF novo ou trocado: o servidor confere na loja inteira, sem dizer de quem é.
    if (veCpf() && cpf && cpf !== cpfDe(f.id ?? '')) {
      let recusa = '';
      try {
        if ((await conferirCpf(org, lojaId, cpf, f.id)).repetido) recusa = 'Este CPF já está cadastrado na loja.';
      } catch (e) {
        // Quem lê a lista inteira já conferiu por ela, logo acima; o gerente de turno não tem como.
        if (meus() || !s.docsProntos) recusa = `Não deu para conferir se o CPF já está na loja. ${mensagemDeErro(e)}`;
      }
      if (recusa) { f.erro = recusa; s.salvando = false; redesenhar(); return; }
    }
    try {
      await salvarColaborador(org, lojaId, f.id, dados, veCpf() ? { cpf, telefone } : null);
      avisar(ativo === false ? `${dados.nome} foi desligada da equipe. O histórico fica guardado.` : f.id ? 'Cadastro atualizado.' : `${dados.nome} entrou na equipe.`);
      s.form = null;
      pedirDocs(); // pessoa nova: antes de gravar, o banco ainda recusava ler o documento dela
    } catch (e) { f.erro = mensagemDeErro(e); }
    s.salvando = false; redesenhar();
  }

  function formulario(f: Formulario): string {
    const cfg = s.config;
    const campo = (k: 'nome' | 'funcao' | 'telefone' | 'cpf', rotulo: string, extra: string, dica = '') =>
      `<label class="field">${rotulo}<input id="f-${k}" class="in" value="${esc(f[k])}" data-mudar="campo" data-campo="${k}" ${extra}/>${dica ? `<small>${dica}</small>` : ''}</label>`;
    const antes = s.equipe?.find(c => c.id === f.id);
    // Só os turnos do setor escolhido. O turno que a pessoa já tinha fora dele continua na lista, marcado:
    // abrir e salvar o cadastro não troca o turno de ninguém.
    const doSetor = paraEscolher(f.setor);
    const turnosDaLista = (cfg?.turnos ?? []).filter(x => doSetor.includes(x) || x.id === f.turnoPadrao);
    const fora = turnosDaLista.length > doSetor.length;
    const falta = f.tipo !== 'folguista' && !f.turnoPadrao && temTurnoAEscolher(f.setor);
    const semTurno = !!f.setor && !!cfg?.turnos.length && !turnosDoSetor(cfg.turnos, f.setor).length;
    return `
      <form class="card pad stack" data-acao="salvar" aria-labelledby="formTitulo">
        <div class="between"><h2 id="formTitulo">${f.id ? `Editar ${esc(antes?.nome ?? '')}` : 'Adicionar pessoa'}</h2>
          <button type="button" class="link" data-acao="fechar">Fechar</button></div>
        ${f.erro ? `<div class="alert" role="alert">${esc(f.erro)}</div>` : ''}
        <div class="two">${campo('nome', 'Nome', 'required maxlength="120" autocomplete="off"')}${campo('funcao', 'Função', 'required maxlength="60"', 'Ex.: Operadora de caixa')}</div>
        <label class="field">Tipo<select id="f-tipo" class="in" data-mudar="campo" data-campo="tipo">
            <option value="fixa" ${se(f.tipo !== 'folguista', 'selected')}>Fixa: entra na montagem da escala (5x2)</option>
            <option value="folguista" ${se(f.tipo === 'folguista', 'selected')}>Folguista: autônomo, contrato por dia (Extra)</option></select>
          ${f.tipo === 'folguista' ? '<small>Não entra na montagem automática: fica fora da semana até ser escalado para cobrir uma falta. Para ele vale só o limite de horas por dia. Setor e turno abaixo são os preferidos (opcionais).</small>' : ''}</label>
        <div class="two">
          <label class="field">${f.tipo === 'folguista' ? 'Setor preferido' : 'Setor'}<select id="f-setor" class="in" data-mudar="campo" data-campo="setor" ${f.tipo === 'folguista' ? '' : 'required'}>
            ${f.tipo === 'folguista' ? `<option value="" ${se(!f.setor, 'selected')}>Qualquer setor</option>` : ''}
            ${(cfg?.setores ?? []).map(x => `<option value="${esc(x.id)}" ${se(x.id === f.setor, 'selected')}>${esc(x.nome)}</option>`).join('')}</select></label>
          <label class="field">${f.tipo === 'folguista' ? 'Turno preferido' : 'Turno de costume'}<select id="f-turnoPadrao" class="in" data-mudar="campo" data-campo="turnoPadrao" ${se(falta, 'required')}>
            ${falta ? '<option value="" selected>Escolha</option>' : ''}
            ${f.tipo === 'folguista' && !meus() ? `<option value="" ${se(!f.turnoPadrao, 'selected')}>Sem preferência</option>` : ''}
            ${turnosDaLista.map(x => `<option value="${esc(x.id)}" ${se(x.id === f.turnoPadrao, 'selected')}>${esc(x.nome)} (${horarioDoTurno(x)})${doSetor.includes(x) ? '' : ' – fora do setor'}</option>`).join('')}</select>
            ${fora ? `<small>O turno de hoje não atende o setor ${esc(nomeSetor(f.setor))}. Troque aqui, ou libere o setor nesse turno na tela Loja.</small>`
              : meus() ? '<small>Só os seus turnos. Para outro turno, fale com o supervisor ou o dono.</small>'
              : semTurno ? `<small>Nenhum turno está liberado para ${esc(nomeSetor(f.setor))}: por isso aparecem todos. O dono escolhe os setores de cada turno na tela Loja.</small>`
                : temTurnoAEscolher(f.setor) ? `<small>Só os turnos do setor ${esc(nomeSetor(f.setor))}.</small>` : ''}</label>
        </div>
        <div class="two">
          <label class="field">Sexo<select id="f-sexo" class="in" data-mudar="campo" data-campo="sexo">
            ${SEXOS.map(x => `<option value="${x.v}" ${se(x.v === f.sexo, 'selected')}>${x.rotulo}</option>`).join('')}</select>
            <small>Conta para o rodízio de domingos. Sem informar, vale a regra mais protetora (domingo a cada 15 dias).</small></label>
          ${veCpf() ? campo('cpf', 'CPF', 'inputmode="numeric" maxlength="14" autocomplete="off"', 'Opcional. Só o dono e o gerente da loja veem. Ajuda a reconhecer a pessoa ao importar planilha.') : ''}
        </div>
        ${f.tipo === 'folguista' ? '' : `<div class="two">
          <label class="field">Domingos seguidos antes do sistema<select id="f-domingosSeguidosAntes" class="in" data-mudar="domingos">
            ${opcoesDeQuantos(f.domingosSeguidosAntes).map(x => `<option value="${x.valor}" ${se(x.valor === f.domingosSeguidosAntes, 'selected')}>${x.rotulo}</option>`).join('')}</select>
            <small>Quantos a pessoa vinha trabalhando, para a folga de domingo já sair certa na primeira escala. Depois, o sistema conta sozinho.</small></label>
          ${f.domingosSeguidosAntes ? `<label class="field">O último foi no domingo<select id="f-semanaDoHistorico" class="in" data-mudar="domingos">
            ${opcoesDeDomingo(estado.hoje, antes?.domingosSeguidosAntes ? antes.semanaDoHistorico ?? '' : undefined, f.semanaDoHistorico).map(x => `<option value="${esc(x.valor)}" ${se(x.valor === f.semanaDoHistorico, 'selected')}>${esc(x.rotulo)}</option>`).join('')}</select>
            <small>A conta segue daqui, pela escala das semanas seguintes.</small></label>` : ''}
        </div>`}
        ${!veCpf() ? '<p class="muted">CPF, celular e a autorização de WhatsApp ficam com o dono e o gerente da loja. Salvar aqui não muda nenhum dos três.</p>' : `<div class="two">
          ${campo('telefone', 'Celular com DDD', 'inputmode="tel" maxlength="20" autocomplete="off"', 'Opcional. Só o dono e o gerente da loja veem. Serve para mandar a escala pelo WhatsApp.')}
          <label class="check" style="align-self:end"><input type="checkbox" id="f-consent" data-mudar="consentimento" ${se(f.consentimentoWhatsApp, 'checked')} ${se(!f.telefone.replace(/\D/g, ''), 'disabled')}/>
            <span>A pessoa autorizou receber a escala por WhatsApp</span></label>
        </div>`}
        <div class="row">
          <button type="submit" class="btn main" ${se(s.salvando, 'disabled')}>${s.salvando ? 'Salvando...' : f.id ? 'Salvar' : 'Adicionar'}</button>
          ${antes ? (antes.ativo
            ? '<button type="button" class="btn bare" data-acao="desligar">Desligar da equipe</button>'
            : '<button type="button" class="btn" data-acao="religar">Voltar para a equipe</button>') : ''}
        </div>
      </form>`;
  }

  // ---------- importação ----------
  function existentes(): Existente[] {
    return (s.equipe ?? []).map(({ id, ...dados }) => ({ id, dados, ...(cpfDe(id) ? { cpf: cpfDe(id) } : {}), ...(s.docs[id]?.telefone ? { telefone: s.docs[id]?.telefone } : {}) }));
  }

  async function lerArquivo(arquivo: File): Promise<void> {
    const cfg = s.config;
    if (!cfg || !s.imp) return;
    s.imp = { ...s.imp, etapa: 'lendo', arquivo: arquivo.name };
    redesenhar();
    try {
      if (arquivo.size > 5 * 1024 * 1024) throw new Error('O arquivo passa de 5 MB. Deixe só a aba da equipe e tente de novo.');
      const buf = await arquivo.arrayBuffer();
      const tabela = /\.(xlsx|xls|ods)$/i.test(arquivo.name) ? await lerXlsx(buf) : lerCsv(decodificar(buf));
      const r = interpretar(tabela, cfg);
      const ex = existentes();
      const { plano, erros } = planejar(r.linhas, ex, cfg);
      s.imp = { etapa: 'previa', arquivo: arquivo.name, erros: [...r.erros, ...erros].sort((a, b) => a.linha - b.linha), plano, existentes: ex, escolhas: {}, ...(r.geral ? { geral: r.geral } : {}) };
    } catch (e) {
      s.imp = { etapa: 'escolher', arquivo: '', erros: [], plano: [], existentes: [], escolhas: {}, geral: e instanceof Error && !('code' in e) ? e.message : 'Não deu para ler o arquivo. Salve como CSV ou XLSX e tente de novo.' };
    }
    redesenhar();
  }

  async function gravarImportacao(): Promise<void> {
    const imp = s.imp;
    if (!imp || !podeImportar()) return;
    const { gravacoes, semResposta } = gravacoesDaImportacao(imp.plano, imp.existentes, imp.escolhas);
    if (semResposta.length) { avisar(`Responda quem é a pessoa da linha ${semResposta.join(', ')} antes de gravar.`); return; }
    s.imp = { ...imp, etapa: 'gravando' };
    redesenhar();
    try {
      const n = await importarColaboradores(org, lojaId, gravacoes);
      avisar(n ? `${n} ${n === 1 ? 'pessoa gravada' : 'pessoas gravadas'}. Quem já estava igual ficou como estava.` : 'Nada mudou: todos já estavam cadastrados assim.');
      s.imp = null;
    } catch (e) {
      avisar(mensagemDeErro(e));
      s.imp = { ...imp, etapa: 'previa' };
    }
    redesenhar();
  }

  /** Planilha modelo (abas Loja, Equipe e Como preencher) com a configuração atual da loja. */
  async function baixarModelo(): Promise<void> {
    try {
      const XLSX = await import('xlsx');
      const { arquivoDoModelo, planilhaModelo } = await import('../equipe/modelo-planilha.js');
      const nome = s.loja?.nome ?? '';
      const bytes = arquivoDoModelo(XLSX, planilhaModelo(XLSX, { nomeLoja: nome, config: s.config ?? null }));
      baixarArquivo(bytes, `modelo-${nomeDeArquivo(nome || 'loja')}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch { avisar('Não deu para gerar o modelo. Tente de novo.'); }
  }

  function painelImportacao(imp: Importacao): string {
    const cab = `<div class="between"><h2 id="impTitulo">Importar planilha</h2><button type="button" class="link" data-acao="fechar">Fechar</button></div>`;
    if (imp.etapa === 'escolher' || imp.etapa === 'lendo') {
      return `<section class="card pad stack" aria-labelledby="impTitulo">${cab}
        ${imp.geral ? `<div class="alert" role="alert">${esc(imp.geral)}</div>` : ''}
        <p class="text">Uma linha por pessoa, com títulos na primeira linha: <b>Nome</b> e <b>Função</b> (obrigatórios), <b>Setor</b>, <b>Turno</b>, <b>Sexo</b>, <b>Telefone</b> e <b>CPF</b>.
          Nada é gravado antes de você ver a prévia.</p>
        <p class="text">O modelo é uma planilha só, com as abas <b>Loja</b> (horário, turnos e setores, já com os desta loja), <b>Equipe</b> (setor e turno em listas) e <b>Como preencher</b>. A aba Loja é importada na tela Loja, em "Importar configuração".</p>
        <p class="text">Quem já está cadastrado é reconhecido pelo CPF, ou por nome e função quando não há CPF. Importar a mesma planilha de novo não duplica ninguém. Setor, Turno ou Tipo em branco: quem já está cadastrado fica como está.</p>
        <div class="row">
          <label class="btn main" for="arquivo">${imp.etapa === 'lendo' ? 'Lendo...' : 'Escolher arquivo (CSV ou XLSX)'}</label>
          <input id="arquivo" type="file" class="sr" accept=".csv,.xlsx,.xls,.ods,text/csv" data-mudar="arquivo" ${se(imp.etapa === 'lendo', 'disabled')}/>
          <button type="button" class="link" data-acao="baixar-modelo">Baixar modelo (XLSX)</button>
        </div>
      </section>`;
    }
    const conta = (t: ItemDoPlano['tipo']) => imp.plano.filter(i => i.tipo === t).length;
    const duvidas = imp.plano.filter((i): i is Extract<ItemDoPlano, { tipo: 'duvida' }> => i.tipo === 'duvida');
    // Como cada linha fica: as com dúvida, pela resposta já dada.
    const prontas = imp.plano.flatMap((i): Pronta[] => {
      if (i.tipo === 'nova') return [{ linha: i.linha, fica: [] }];
      if (i.tipo !== 'duvida') return [i];
      const r = i.respostas[imp.escolhas[i.linha.linha] ?? ''];
      return r && 'linha' in r ? [r] : [];
    });
    const avisos = prontas.map(p => p.linha).filter(l => l.aviso);
    const ficam = (campo: string) => prontas.filter(p => p.fica.some(f => f.startsWith(campo))).length;
    const emBranco = ([['setor', ficam('setor:')], ['turno', ficam('turno:')], ['tipo', ficam('tipo:')]] as const).filter(([, n]) => n).map(([c, n]) => `${c} de ${n} ${n === 1 ? 'pessoa' : 'pessoas'}`);
    const faltam = duvidas.filter(d => !imp.escolhas[d.linha.linha]).length;
    const { gravacoes } = gravacoesDaImportacao(imp.plano, imp.existentes, imp.escolhas);
    const resumo = [
      [conta('nova'), 'novas'], [conta('atualizar'), 'com mudança'], [conta('igual'), 'já cadastradas, sem mudança'],
      [duvidas.length, 'com dúvida'], [imp.erros.length, 'com erro (ficam de fora)'],
    ] as const;
    const pessoa = (e: Existente) => `${esc(e.dados.nome)} · ${esc(e.dados.funcao)} · ${esc(nomeSetor(e.dados.setor))}${e.dados.ativo ? '' : ' · desligada'}${veCpf() && e.cpf ? ` · CPF ${formatarCpf(e.cpf)}` : ''}`;
    /** Por que esta resposta não serve (a planilha não diz o turno, por exemplo); vazio = serve. */
    const semResposta = (d: (typeof duvidas)[number], id: string) => { const r = d.respostas[id]; return r && 'problema' in r ? ` <small>(não dá com esta linha: ${esc(r.problema)})</small>` : ''; };
    return `<section class="card pad stack" aria-labelledby="impTitulo">${cab}
      <p class="muted">Arquivo: ${esc(imp.arquivo)}</p>
      ${imp.geral ? `<div class="alert" role="alert">${esc(imp.geral)}</div>` : ''}
      <dl class="facts">${resumo.map(([n, r]) => `<div><dt>${r}</dt><dd>${n}</dd></div>`).join('')}</dl>
      ${imp.erros.length ? `<details open><summary><b>Linhas com erro</b></summary>
        <table class="people"><thead><tr><th scope="col" style="width:80px">Linha</th><th scope="col">O que corrigir</th></tr></thead>
        <tbody>${imp.erros.map(e => `<tr><td>${e.linha}</td><td>${esc(e.mensagem)}</td></tr>`).join('')}</tbody></table>
        <p class="muted">Corrija na planilha e importe de novo: quem já entrou não duplica.</p></details>` : ''}
      ${emBranco.length ? `<p class="text"><b>Em branco na planilha, fica como está no cadastro:</b> ${emBranco.join(', ').replace(/, ([^,]*)$/, ' e $1')}.</p>` : ''}
      ${avisos.length ? `<div class="alert" role="status"><b>Confira antes de gravar (não impede):</b><ul>${avisos.map(l => `<li>Linha ${l.linha}: ${esc(l.nome)}. ${esc(l.aviso ?? '')}</li>`).join('')}</ul></div>` : ''}
      ${duvidas.map(d => `
        <fieldset class="option stack" style="gap:8px">
          <legend><b>Linha ${d.linha.linha}: ${esc(d.linha.nome)}, ${esc(d.linha.funcao)}</b></legend>
          <span class="text">Há mais de uma pessoa cadastrada com este nome e função. Quem é?</span>
          ${d.candidatos.map(c => `<label class="check"><input type="radio" name="d${d.linha.linha}" value="${esc(c.id)}" data-mudar="escolha" data-linha="${d.linha.linha}" ${se(imp.escolhas[d.linha.linha] === c.id, 'checked')} ${se(!!semResposta(d, c.id), 'disabled')}/><span>${pessoa(c)}${semResposta(d, c.id)}</span></label>`).join('')}
          <label class="check"><input type="radio" name="d${d.linha.linha}" value="nova" data-mudar="escolha" data-linha="${d.linha.linha}" ${se(imp.escolhas[d.linha.linha] === 'nova', 'checked')} ${se(!!semResposta(d, 'nova'), 'disabled')}/><span>É outra pessoa: cadastrar nova${semResposta(d, 'nova')}</span></label>
        </fieldset>`).join('')}
      ${imp.plano.some(i => i.tipo === 'nova' || i.tipo === 'atualizar') ? `<details><summary><b>Ver quem entra e quem muda</b></summary>
        <table class="people"><thead><tr><th scope="col" style="width:80px">Linha</th><th scope="col">Pessoa</th><th scope="col">O que acontece</th></tr></thead><tbody>
        ${imp.plano.filter(i => i.tipo === 'nova' || i.tipo === 'atualizar').map(i => `<tr><td>${i.linha.linha}</td><td>${esc(i.linha.nome)} · ${esc(i.linha.funcao)}</td>
          <td>${i.tipo === 'nova' ? 'Entra na equipe' : `Muda ${esc(i.mudancas.join(', '))}${i.fica.length ? `<br><small class="muted">${esc(i.fica.join('; '))}</small>` : ''}`}</td></tr>`).join('')}
        </tbody></table></details>` : ''}
      <div class="row">
        <button type="button" class="btn main" data-acao="gravar-importacao" ${se(faltam || imp.etapa === 'gravando' || !gravacoes.length, 'disabled')}>
          ${imp.etapa === 'gravando' ? 'Gravando...' : gravacoes.length ? `Gravar ${gravacoes.length} ${gravacoes.length === 1 ? 'pessoa' : 'pessoas'}` : 'Nada para gravar'}</button>
        <button type="button" class="btn bare" data-acao="outro-arquivo">Escolher outro arquivo</button>
        ${faltam ? `<span class="muted">Responda ${faltam === 1 ? 'a dúvida' : `as ${faltam} dúvidas`} para gravar.</span>` : ''}
      </div>
    </section>`;
  }

  /** Cadastros com um turno que não atende o setor da pessoa: os nomes, sem mudar nada. */
  function avisoForaDoSetor(): string {
    const fora = s.config ? pessoasForaDosTurnosDoSetor((s.equipe ?? []).filter(c => ehDoMeuTurno(c, meus())), s.config) : [];
    if (!fora.length) return '';
    return `<div class="alert" role="status"><b>${fora.length === 1 ? 'Uma pessoa está' : `${fora.length} pessoas estão`} num turno que não atende o setor dela${fora.length === 1 ? '' : 's'}:</b>
      ${esc(fora.map(p => `${p.nome} (${nomeSetor(p.setor)}, ${nomeTurno(p.turnoPadrao)})`).join(', '))}.
      Nada foi mudado: a escala continua com ${fora.length === 1 ? 'ela' : 'elas'} nesse turno. ${podeEditar() ? 'Para acertar, abra "Editar" e troque o turno, ou o dono libera o setor nesse turno na tela Loja.' : 'Quem acerta é o gerente ou o dono: troca o turno aqui na Equipe ou libera o setor na tela Loja.'}</div>`;
  }

  // ---------- lista ----------
  function lista(): string {
    const eq = s.equipe ?? [];
    const termo = normalizar(s.busca);
    const visiveis = eq.filter(c => (s.desligados || c.ativo) && (!termo || normalizar(`${c.nome} ${c.funcao}`).includes(termo)));
    const setores = [...(s.config?.setores ?? []).map(x => x.id), ''];
    // Folguistas num grupo à parte ("Extra"): o setor deles é só o preferido.
    const fixas = visiveis.filter(c => c.tipo !== 'folguista');
    const grupos = [
      ...setores.map(id => ({ id, nome: id ? nomeSetor(id) : 'Sem setor', gente: fixas.filter(c => (id ? c.setor === id : !s.config?.setores.some(x => x.id === c.setor))) })),
      { id: '__extra', nome: 'Folguistas (Extra)', gente: visiveis.filter(c => c.tipo === 'folguista') },
    ].filter(g => g.gente.length);
    const desligados = eq.filter(c => !c.ativo).length;
    return `
      <div class="row">
        <label class="field busca" style="flex:1;min-width:220px"><span class="sr">Buscar</span>${ICONE.busca}
          <input id="busca" class="in" type="search" placeholder="Buscar por nome ou função" value="${esc(s.busca)}" data-mudar="busca" data-ao-vivo autocomplete="off"/></label>
        ${desligados ? `<label class="check"><input type="checkbox" data-mudar="desligados" ${se(s.desligados, 'checked')}/><span>Mostrar desligados (${desligados})</span></label>` : ''}
      </div>
      ${grupos.length ? `<div class="card scroll"><table class="people equipe-lista">
        <thead><tr><th scope="col" class="c-nome">Nome</th><th scope="col" class="c-turno">Turno</th><th scope="col" class="c-zap">WhatsApp</th>${veCpf() ? '<th scope="col" class="c-cpf">CPF</th>' : ''}<th scope="col" class="c-acoes"><span class="sr">Ações</span></th></tr></thead>
        ${grupos.map(g => `<tbody>
          <tr class="group"><th colspan="${veCpf() ? 5 : 4}" scope="rowgroup"><h2>${esc(g.nome)}</h2>${g.gente.length} ${g.gente.length === 1 ? 'pessoa' : 'pessoas'}</th></tr>
          ${g.gente.map(c => {
            const ferias = proximasFerias(c.id);
            const zap = c.consentimentoWhatsApp ? '<span class="tag ok">Autorizou</span>' : '<span class="tag neutro">Não autorizou</span>';
            return `<tr>
            <th scope="row"><span class="nome-linha"><span class="who-name">${esc(c.nome)}</span>${c.tipo === 'folguista' ? '<span class="tag">Extra</span>' : ''}${c.ativo ? '' : '<span class="tag warn">Desligada</span>'}${ferias ? `<span class="tag ferias">Férias: ${esc(periodo(ferias))}</span>` : ''}${c.consentimentoWhatsApp ? '<span class="tag ok so-cel">WhatsApp</span>' : ''}</span>
              <span class="sub">${esc(c.funcao)}${c.tipo === 'folguista' && c.setor ? ` · prefere ${esc(nomeSetor(c.setor))}` : ''}${c.sexo ? ` · ${c.sexo === 'F' ? 'Feminino' : 'Masculino'}` : ''}<span class="so-cel">${nomeTurno(c.turnoPadrao) ? ` · ${esc(nomeTurno(c.turnoPadrao))}` : ''}</span></span></th>
            <td class="c-turno">${esc(nomeTurno(c.turnoPadrao))}</td>
            <td class="c-zap">${zap}</td>
            ${veCpf() ? `<td class="c-cpf">${!ehDoMeuTurno(c, meus()) ? '<span class="muted">Outro turno</span>' : cpfDe(c.id) ? esc(formatarCpf(cpfDe(c.id))) : '<span class="muted">—</span>'}</td>` : ''}
            <td class="c-acoes"><div class="row" style="justify-content:flex-end">${podeMexer(c) && c.ativo ? `<button type="button" class="btn bare" data-acao="ferias" data-id="${esc(c.id)}" aria-label="Marcar férias de ${esc(c.nome)}">Férias</button>` : ''}${podeMexer(c) ? `<button type="button" class="btn" data-acao="editar" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.nome)}">Editar</button>` : ''}</div></td>
          </tr>`;
          }).join('')}</tbody>`).join('')}
      </table></div>` : `<p class="text">Ninguém encontrado${termo ? ` para "${esc(s.busca)}"` : ''}.</p>`}`;
  }

  const falhar = (e: unknown) => { s.erro = mensagemDeErro(e); redesenhar(); };

  return {
    larga: true,
    desenhar() {
      if (s.erro) return falhou(s.erro);
      if (s.loja === null) return falhou('Loja não encontrada ou sem acesso.');
      if (s.config === null) {
        return vazio('A loja ainda não tem setores e turnos', 'Configure a loja antes de cadastrar a equipe: cada pessoa entra num setor.',
          papel() === 'dono' ? '<button type="button" class="btn main" data-acao="ir-loja">Configurar a loja</button>' : '');
      }
      if (!s.equipe || !s.config || s.loja === undefined) return carregando('Carregando a equipe...');
      const ativos = s.equipe.filter(c => c.ativo).length;
      return `
        <div class="between">
          <div><h1>Equipe</h1><p class="muted">${esc(s.loja.nome)} · ${ativos} ${ativos === 1 ? 'pessoa ativa' : 'pessoas ativas'}</p></div>
          ${podeEditar() ? `<div class="row">${podeImportar() ? '<button type="button" class="btn" data-acao="importar">Importar planilha</button>' : ''}<button type="button" class="btn main" data-acao="novo">Adicionar pessoa</button></div>` : ''}
        </div>
        ${!lojaGravavel(s.loja) ? '<div class="alert" role="status">A assinatura desta loja não está em dia: a equipe fica só para consulta.</div>' : ''}
        ${meus() ? `<p class="muted">Você cuida ${turnosDaPessoa().length === 1 ? 'do turno' : 'dos turnos'} ${esc(turnosDaPessoa().map(t => t.nome).join(', ')) || '(nenhum turno ativo: fale com o dono)'}: edita e marca férias só destas pessoas.</p>` : ''}
        ${avisoForaDoSetor()}
        ${s.imp ? painelImportacao(s.imp) : ''}
        ${s.form ? formulario(s.form) : ''}
        ${s.equipe.length ? lista() : vazio('Nenhuma pessoa cadastrada', 'Adicione uma a uma ou importe a planilha que você já usa.',
          podeEditar() ? `<div class="row">${podeImportar() ? '<button type="button" class="btn main" data-acao="importar">Importar planilha</button>' : ''}<button type="button" class="btn ${se(!podeImportar(), 'main')}" data-acao="novo">Adicionar pessoa</button></div>` : '')}`;
    },
    ligar() {
      if (veCpf() && meus()) docsDoTurno = observarDocumentosDe(org, lojaId, d => { s.docs = d; redesenhar(); });
      const desligar = [
        observarLoja(org, lojaId, l => { s.loja = l; redesenhar(); }),
        observarConfig(org, lojaId, c => { s.config = c; redesenhar(); }, falhar),
        observarEquipe(org, lojaId, e => { s.equipe = e; pedirDocs(); redesenhar(); }, falhar),
        observarFerias(org, lojaId, estado.hoje, f => { s.ferias = f; redesenhar(); }, falhar),
        // CPF e celular: só quem pode ver pede (para os outros o banco recusaria).
        ...(docsDoTurno ? [docsDoTurno.desligar]
          : veCpf() ? [observarDocumentos(org, lojaId, d => { s.docs = d; s.docsProntos = true; redesenhar(); }, () => { s.docs = {}; s.docsProntos = false; redesenhar(); })] : []),
      ];
      return () => desligar.forEach(f => f());
    },
    acoes: {
      'ir-loja': () => ir({ org, loja: lojaId, tela: 'loja' }),
      novo: () => { if (podeEditar() && turnosDaPessoa().length) abrirForm(); },
      editar: el => {
        const c = s.equipe?.find(x => x.id === el.dataset.id);
        if (!c || !podeMexer(c)) return;
        if (!docConhecido(c.id)) { pedirDocs(); avisar('O CPF e o celular desta pessoa ainda não chegaram. Confira a internet e tente de novo.'); return; }
        abrirForm(c);
      },
      ferias: el => { const c = s.equipe?.find(x => x.id === el.dataset.id); if (c && podeMexer(c)) abrirMarcarFerias(org, lojaId, c, s.ferias); },
      fechar: () => { s.form = null; s.imp = null; redesenhar(); },
      campo: el => {
        if (!s.form) return;
        const k = el.dataset.campo as 'nome' | 'funcao' | 'setor' | 'turnoPadrao' | 'sexo' | 'telefone' | 'cpf' | 'tipo';
        const v = (el as HTMLInputElement).value;
        if (k === 'tipo') {
          s.form.tipo = v === 'folguista' ? 'folguista' : 'fixa';
          // Fixa precisa de setor e turno: volta para o primeiro da loja se estavam em "qualquer".
          if (s.form.tipo === 'fixa') { s.form.setor ||= s.config?.setores[0]?.id ?? ''; s.form.turnoPadrao ||= paraEscolher(s.form.setor)[0]?.id ?? ''; }
          redesenhar();
          return;
        }
        const setorDeAntes = s.form.setor;
        (s.form as Record<typeof k, string>)[k] = v;
        if (k === 'setor') {
          // O turno de antes não serve para o setor novo: com um turno só, já vai ele; com mais, a pessoa
          // escolhe (nunca o primeiro da lista em silêncio). Voltar ao setor do cadastro volta ao turno dele.
          const antes = s.equipe?.find(c => c.id === s.form?.id);
          const turnos = paraEscolher(v);
          if (antes?.setor === v && temTurnoAEscolher(setorDeAntes)) s.form.turnoPadrao = antes.turnoPadrao;
          else if (temTurnoAEscolher(v) && !turnos.some(t => t.id === s.form?.turnoPadrao)) s.form.turnoPadrao = turnos.length === 1 && s.form.tipo !== 'folguista' ? turnos[0]?.id ?? '' : '';
        }
        if (k === 'setor' || k === 'turnoPadrao') redesenhar();
        if (k === 'telefone') redesenhar(); // liga ou desliga a autorização de WhatsApp
      },
      domingos: el => {
        if (!s.form) return;
        const v = (el as HTMLSelectElement).value;
        if (el.id === 'f-semanaDoHistorico') s.form.semanaDoHistorico = v;
        else s.form.domingosSeguidosAntes = Number(v) || 0;
        redesenhar(); // mostra ou esconde o domingo
      },
      consentimento: el => { if (s.form) s.form.consentimentoWhatsApp = (el as HTMLInputElement).checked; },
      salvar: el => { if ((el as HTMLFormElement).reportValidity()) void salvar(); },
      desligar: () => {
        const nome = s.equipe?.find(c => c.id === s.form?.id)?.nome ?? 'esta pessoa';
        confirmar({
          titulo: `Desligar ${nome} da equipe?`,
          texto: 'Ela sai das próximas escalas. As escalas que já passaram e o histórico ficam guardados, e dá para trazer de volta depois.',
          acoes: [{ rotulo: 'Desligar', executar: () => salvar(false) }],
        });
      },
      religar: () => salvar(true),
      busca: el => { s.busca = (el as HTMLInputElement).value; redesenhar(); },
      desligados: el => { s.desligados = (el as HTMLInputElement).checked; redesenhar(); },
      importar: () => {
        if (!podeImportar()) return;
        if (!s.docsProntos) { avisar('Os CPFs da equipe ainda não chegaram. Confira a internet e tente de novo.'); return; }
        s.form = null; s.imp = { etapa: 'escolher', arquivo: '', erros: [], plano: [], existentes: [], escolhas: {} }; redesenhar();
      },
      'outro-arquivo': () => { s.imp = { etapa: 'escolher', arquivo: '', erros: [], plano: [], existentes: [], escolhas: {} }; redesenhar(); },
      arquivo: el => { const a = (el as HTMLInputElement).files?.[0]; if (a) void lerArquivo(a); },
      escolha: el => { if (s.imp) { s.imp.escolhas[Number(el.dataset.linha)] = (el as HTMLInputElement).value; redesenhar(); } },
      'gravar-importacao': () => gravarImportacao(),
      'baixar-modelo': () => void baixarModelo(),
    },
  };
}
