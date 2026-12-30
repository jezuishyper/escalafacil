// Escala da semana: grade por setor, Escaleto ao lado, montagem automática e publicar.
// Visual e lógica de tela portados do legado (seção 9). O motor decide o que está certo.
import {
  comFerias, configComRetrato, contasDoMes, diasDaSemana, diasDeFerias, escolherPacote, minutosLiquidos, temPacote, faltasDaSemana, formatarHoras, NOMES_DIAS, NOMES_DIAS_COMPLETOS, paraEntrada,
  paraMinutos, segundaDaSemana, semanasParaLer, semTurnoDoCadastro, simular, somarDias, sugerirCorrecao, validarSemana,
  type Celula, type DiaDaLoja, type EntradaMotor, type Falta, type HorasExternas, type Linhas, type PacoteRegras, type Problema, type SaidaValidacao, type Turno,
} from '@escalafacil/motor';
import type { ConfigLoja, RetratoDaConfig, Setor, TurnoPronto } from '@escalafacil/tipos';
import { caminho, estado, ir, redesenhar, redesenharLogo, type Tela } from '../app/nucleo.js';
import { horarioDoTurno } from '../loja/hora-da-pausa.js';
import { CONFERENCIA_INCOMPLETA, avisosDaSemana, eMais, efeitoDaCorrecao, explicarFaltas, explicarProblemas, explicarTurnosSemEscala, textoParaPublicar, type ItemDoEscaleto, type QuemLe } from '../escaleto/escaleto.js';
import { observarEquipe, type ColaboradorComId } from '../dados/equipe.js';
import { observarFerias, type FeriasComId } from '../dados/ferias.js';
import { detalhesDoErro, mensagemDeErro } from '../dados/erros.js';
import {
  caderno, ConflitoDeVersao, desmarcarTurnoPronto, garantirRascunho, gravarLinha, lerVariasSemanas, lerLinha, marcarTurnoPronto, observarSemana, observarTurnosProntos, type EstadoSemana, type SemanasVizinhas,
} from '../dados/escala.js';
import { observarDasLojas, observarQuemVem, type CoberturaComId } from '../dados/coberturas.js';
import { avisosDeCancelamento, quemVemCobrir } from '../escala/coberturas.js';
import { ehFolguista, quemCobre, type Opcao } from '../escala/quem-cobre.js';
import { setorParaEscalar } from '../escala/setor-do-folguista.js';
import { gravacoesDaCorrecao, linhaNova, mudancaDaPessoa, type Gravacao } from '../escala/gravacoes.js';
import { corrigirTodas, type CorrecaoDaPessoa } from '../escala/corrigir-todas.js';
import { atualizarHorarios, gerarPdf, horasEmOutrasLojas, publicarSemana, reabrirSemana, type ProblemaDoServidor } from '../dados/funcoes.js';
import { baixarPdf, enviarAvisoDeCobertura, enviarEscala, type QualPdf } from '../envio/fluxo.js';
import { AVISO_DO_REGISTRO } from '../envio/mensagens.js';
import { paraHorasExternas } from '../escala/externas.js';
import { lerPacotes, lojaGravavel, observarConfig, observarLoja, type LojaComId } from '../dados/lojas.js';
import { montarForaDaTela } from '../escala/montagem.js';
import { comEstaSemana } from '../escala/primeira-semana.js';
import { faltasNoTurno, pedidoDoTurno, pessoasNoTurno, quemVemNoTurno, soAsLinhas, turnosSemEscala } from '../escala/por-turno.js';
import { efeitoDaAtualizacao, oQueMudou } from '../escala/atualizacao.js';
import { nomeCurtoDoFeriado } from '../escala/nome-do-feriado.js';
import { larguraDaGrade, larguraNaCelula, NOME_CURTO } from '../escala/nome-na-celula.js';
import { ehDoMeuTurno, possoEscalar, possoGravar, turnosDoGerente } from '../escala/gerente-de-turno.js';
import { linhasDoTurno, situacaoDosTurnos, turnosPorMarcar } from '../escala/turno-pronto.js';
import { pessoasEmTurnoFora, trocasParaOCadastro } from '../escala/turno-do-cadastro.js';
import { abrirCancelarFerias, abrirMarcarFerias, blocoDeFerias } from './ferias.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { linhasDaConta } from '../escala/conta-do-mes.js';
import { mesDoTrecho, nomeDoTrecho, trechoAnterior, trechoCurto, trechoDoDia, trechoSeguinte, trechosDaSemana } from '../escala/mes-da-semana.js';
import { quemPrecisaDeAjuste } from '../escala/rascunho-da-frente.js';
import { ESPERA, ICONE, diaMes, esc, esqueleto, falhou, noDia, nomeDaSemana, se } from '../ui/html.js';

type Painel =
  /** `setorId`: setor escolhido no painel para o folguista trabalhar no dia. */
  | { tipo: 'dia'; colab: string; dia: number; setorId?: string }
  | { tipo: 'pessoa'; colab: string }
  | { tipo: 'cobrir'; falta: Falta };

type Calculo = {
  entrada: EntradaMotor; validacao: SaidaValidacao; faltas: Falta[]; dias: DiaDaLoja[];
  /** null = semana anterior às regras da 5x2: só consulta, sem conferência. */
  pacote: PacoteRegras | null;
  itens: ItemDoEscaleto[]; pessoas: ColaboradorComId[];
  /** Quem passa da regra no rascunho da semana seguinte por causa desta. */
  naSeguinte?: string[];
};

/** O que a tela mostra: a loja inteira ou, com um turno escolhido, só o que é dele. */
type Vista = {
  /** undefined = "Todos os turnos". */
  turno: Turno | undefined;
  pessoas: ColaboradorComId[];
  /** Equipe fixa de outro turno que trabalha neste algum dia. */
  deOutro: Set<string>;
  faltas: Falta[];
  itens: ItemDoEscaleto[];
  /** Semana que atravessa o mês: quantos pontos (fora os avisos) ficaram na página do outro mês. */
  noOutroMes: number;
};

/**
 * Turno escolhido em cada loja, enquanto o app está aberto: trocar de semana ou de tela mantém. Sem escolha, começa
 * em "Todos"; para o gerente de turno, no primeiro turno dele. '' = a pessoa escolheu "Todos".
 */
const turnoEscolhido = new Map<string, string>();

const FOLGA: Celula = { tipo: 'FOLGA', turnoId: '' };
const vazia = (): Celula[] => Array.from({ length: 7 }, () => ({ ...FOLGA }));
const DATA = /^\d{4}-\d{2}-\d{2}$/;
/** As linhas sem a versão, que muda a cada gravação confirmada e não aparece na tela. */
const conteudo = (linhas: EstadoSemana['linhas']) => Object.entries(linhas).map(([id, l]) => [id, l.dias, l.ausencias]);
const lista = (xs: string[]) => xs.join(', ').replace(/, ([^,]*)$/, ' e $1');
/** Mínimo do setor que muda em algum dia aberto da semana (dia da semana ou data especial): " · sáb 3, qui 4". */
function minimoQueMuda(dias: DiaDaLoja[], setor: Setor, aMostra: (d: number) => boolean): string {
  const outros = dias.flatMap((d, i) => (aMostra(i) && !d.fechado && (d.minimos[setor.id] ?? setor.minimo) !== setor.minimo ? [`${(NOMES_DIAS[i] ?? '').toLowerCase()} ${d.minimos[setor.id]}`] : []));
  return outros.length ? ` · ${outros.join(', ')}` : '';
}
/** Mínimos do dia por setor, para a data especial (ex.: "Caixa 4, Açougue 2"). */
const minimosDoDiaTexto = (dia: DiaDaLoja, nomes: Record<string, string>) =>
  Object.entries(dia.minimos).map(([id, n]) => `${nomes[id] ?? 'setor'} ${n}`).join(', ');

export function telaEscala(lojaId: string, semanaDaRota: string): Tela {
  const org = estado.org;
  const segunda = segundaDaSemana(DATA.test(semanaDaRota) ? semanaDaRota : estado.hoje);
  /**
   * Os dias à mostra: a semana inteira ou, quando ela atravessa a virada do mês, só os do mês do dia pedido. É só o
   * desenho: montar, conferir e publicar são sempre da semana inteira (`segunda`).
   */
  const trecho = trechoDoDia(DATA.test(semanaDaRota) ? semanaDaRota : estado.hoje);
  const outroMes = trechosDaSemana(segunda).find(t => t.inicio !== trecho.inicio);
  const aMostra = (d: number) => d >= trecho.de && d <= trecho.ate;
  const daPagina = <T,>(dias: T[]): { dia: T; d: number }[] => dias.map((dia, d) => ({ dia, d })).filter(x => aMostra(x.d));
  const s = {
    loja: undefined as LojaComId | null | undefined,
    config: undefined as ConfigLoja | null | undefined,
    equipe: undefined as ColaboradorComId[] | undefined,
    semana: undefined as EstadoSemana | undefined,
    vizinhas: undefined as SemanasVizinhas | undefined,
    pacotes: undefined as PacoteRegras[] | undefined,
    /** Modo compartilhada: totais de cada pessoa em outras lojas (vazio no modo independentes). */
    externas: undefined as HorasExternas | undefined,
    ferias: undefined as FeriasComId[] | undefined,
    /** Marcas de "turno pronto" da semana (turno → marca). */
    prontos: {} as Record<string, TurnoPronto>,
    /** Coberturas em que alguém de outra loja vem trabalhar nesta. */
    coberturas: [] as CoberturaComId[],
    /** Coberturas de hoje em diante em que esta loja recebe ou manda alguém: para avisar dos cancelamentos. */
    daLoja: [] as CoberturaComId[],
    /** Não deu para buscar as horas em outras lojas (sem internet, por exemplo). */
    semExternas: false,
    erro: '',
    painel: null as Painel | null,
    ocupado: '',
    /** Semana vazia: a pessoa preferiu preencher à mão em vez de montar. */
    aMao: false,
    /** Celular: a faixa de aviso aberta (texto inteiro e botão) em vez de uma linha. */
    faixaAberta: false,
    diaCelular: Math.max(trecho.de, Math.min(trecho.ate, Math.round((Date.parse(estado.hoje) - Date.parse(segunda)) / 86400000))),
  };
  let cache: { chave: string; vizinhas: SemanasVizinhas; calc: Calculo } | undefined;
  let cacheDaVista: { calc: Calculo; turnoId: string; vista: Vista } | undefined;
  const chaveDoTurno = () => `${estado.usuario?.uid ?? ''}|${org}|${lojaId}`;

  // ---------- cálculo (motor) ----------
  /** De onde a contagem começa, já contando com esta semana se ela acabou de ser publicada. */
  const primeiraPublicada = () => comEstaSemana(s.vizinhas?.primeiraPublicada, segunda, s.semana?.semana ?? null);
  /** A semana como o motor a recebe, com a configuração guardada nela ou (sem retrato) com a de hoje. */
  function entradaCom(retrato: RetratoDaConfig | undefined, da = segunda) {
    const { loja, config, equipe, semana, vizinhas, pacotes, externas, ferias } = s;
    if (!loja || !config || !equipe || !semana || !vizinhas || !pacotes || !externas || !ferias) return null;
    const semanas = new Map(vizinhas.linhas).set(segunda, Object.fromEntries(Object.entries(semana.linhas).map(([id, l]) => [id, l.dias])));
    const retratos = new Map([...vizinhas.retratos, ...(retrato ? [[segunda, retrato] as const] : [])]);
    const colaboradores = Object.fromEntries(equipe.map(c => [c.id, c]));
    const primeira = primeiraPublicada();
    return paraEntrada({ loja, config, colaboradores, pacotes, ferias, coberturas: s.coberturas, jaPublicadas: vizinhas.jaPublicadas ?? [], ...(primeira !== undefined ? { primeiraPublicada: primeira } : {}) }, lojaId, da, estado.hoje, semanas, externas, retratos);
  }

  function calcular(): Calculo | null {
    const { loja, equipe, semana, vizinhas, pacotes, externas, ferias } = s;
    const config = configDaSemana();
    if (!loja || !config || !equipe || !semana?.carregada || !vizinhas || !pacotes || !externas || !ferias) return null;
    const chave = JSON.stringify([config, equipe, conteudo(semana.linhas), semana.semana, pacotes.length, estado.hoje, externas, ferias, s.coberturas.map(x => [x.status, x.dia, x.turnoId, x.setor])]);
    if (cache?.chave === chave && cache.vizinhas === vizinhas) return cache.calc;
    const entrada = entradaCom(semana.semana?.retrato);
    if (!entrada) return null;
    const dias = diasDaSemana(entrada);
    // Na semana publicada, quem saiu da equipe depois continua aparecendo.
    const pessoas = equipe.filter(c => c.ativo || (publicada() && semana.linhas[c.id]));
    if (!temPacote(pacotes, segunda)) {
      const calc: Calculo = { entrada, validacao: semConferencia(semana.linhas), faltas: [], dias, pacote: null, itens: [], pessoas };
      cache = { chave, vizinhas, calc };
      return calc;
    }
    const validacao = validarSemana(entrada);
    const faltas = faltasDaSemana(entrada);
    const pacote = escolherPacote(pacotes, segunda, { antecipar: !!config.anteciparFase40h });
    const calc: Calculo = { entrada, validacao, faltas, dias, pacote, itens: [], pessoas };
    const seguinte = somarDias(segunda, 7);
    const daSeguinte = temPacote(pacotes, seguinte) && !vizinhas.jaPublicadas?.includes(seguinte) ? entradaCom(semana.semana?.retrato, seguinte) : null;
    calc.naSeguinte = daSeguinte ? quemPrecisaDeAjuste(daSeguinte) : [];
    calc.itens = itensDoEscaleto(calc, faltas);
    cache = { chave, vizinhas, calc };
    return calc;
  }

  /** Os itens do Escaleto: da loja inteira ou, com `turno`, só os das pessoas e das faltas à mostra nele. */
  function itensDoEscaleto(c: Calculo, faltas: Falta[], turno?: Turno, pessoas = c.pessoas): ItemDoEscaleto[] {
    const equipe = s.equipe ?? [];
    const nomes = Object.fromEntries(equipe.map(c => [c.id, c.nome]));
    const ids = new Set(pessoas.map(p => p.id));
    const { problemas, resumo } = c.validacao;
    const sem = temEscala() && !publicada() && porTurno()
      ? turnosSemEscala(c.pessoas, configDaSemana()?.turnos ?? [], id => !!s.semana?.linhas[id]).filter(x => !turno || x.turno.id === turno.id) : [];
    return [
      ...explicarProblemas(turno ? problemas.filter(p => ids.has(p.colaboradorId)) : problemas, nomes, quemLe()),
      ...explicarTurnosSemEscala(sem),
      ...explicarFaltas(faltas, nomesDosSetores(), nomesDosTurnos(), c.dias, !!turno, quemLe()),
      ...avisosDaSemana({
        entrada: c.entrada, dias: c.dias, semana: s.semana?.semana ?? null, temEscala: temEscala(), nomes, quem: quemLe(),
        nenhumaPublicada: primeiraPublicada() === null,
        naSeguinte: { nome: nomeDaSemana(somarDias(segunda, 7), estado.hoje), pessoas: (c.naSeguinte ?? []).filter(id => !turno || ids.has(id)) },
        resumo: turno ? { ...resumo, porColaborador: Object.fromEntries(Object.entries(resumo.porColaborador).filter(([id]) => ids.has(id))) } : resumo,
      }),
    ];
  }

  /** A escala por turno aparece em loja com 2 turnos ou mais. */
  const porTurno = () => (configDaSemana()?.turnos.length ?? 0) > 1;
  /** O turno escolhido, se a semana tem esse turno (na publicada e na reaberta, os guardados nela). */
  const turnoDaVista = (): Turno | undefined => {
    if (!porTurno()) return undefined;
    const escolhido = turnoEscolhido.get(chaveDoTurno());
    return configDaSemana()?.turnos.find(t => (escolhido === undefined ? meus()?.includes(t.id) : t.id === escolhido));
  };
  /** O turno que "Montar" monta. Em loja de um turno só não há seletor: o gerente de turno monta o dele. */
  const turnoParaMontar = (): Turno | undefined => turnoDaVista() ?? (meus() && !porTurno() ? configDaSemana()?.turnos[0] : undefined);
  /** O gerente de turno só monta um turno dele; os outros montam qualquer um, ou a loja inteira. */
  const podeMontar = () => { const m = meus(); return editavel() && (!m || m.includes(turnoParaMontar()?.id ?? '')); };

  function verVista(c: Calculo): Vista {
    const turno = turnoDaVista();
    const turnoId = turno?.id ?? '';
    if (cacheDaVista?.calc === c && cacheDaVista.turnoId === turnoId) return cacheDaVista.vista;
    let vista: Vista = { turno, pessoas: c.pessoas, deOutro: new Set(), faltas: c.faltas, itens: c.itens, noOutroMes: 0 };
    if (turno) {
      const { pessoas, deOutro } = pessoasNoTurno(c.pessoas, turno.id, linhaDe);
      const faltas = faltasNoTurno(c.faltas, turno, new Set([...pessoas.map(p => p.setor), ...(c.entrada.quemVem ?? []).filter(x => x.turnoId === turno.id).map(x => x.setorId)]));
      vista = { turno, pessoas, deOutro, faltas, itens: c.pacote ? itensDoEscaleto(c, faltas, turno, pessoas) : [], noOutroMes: 0 };
    }
    if (outroMes) {
      const aqui = (dia: number | undefined) => dia === undefined || aMostra(dia);
      vista = { ...vista, faltas: vista.faltas.filter(f => aMostra(f.dia)), itens: vista.itens.filter(i => aqui(i.dia)), noOutroMes: vista.itens.filter(i => i.gravidade !== 'aviso' && !aqui(i.dia)).length };
    }
    cacheDaVista = { calc: c, turnoId, vista };
    return vista;
  }

  /** Semana anterior à lei: só as horas de cada pessoa, sem dizer se está certo ou errado. */
  function semConferencia(linhas: EstadoSemana['linhas']): SaidaValidacao {
    const porColaborador = Object.fromEntries(Object.entries(linhas).map(([id, l]) => {
      const turnos = l.dias.filter(x => x.tipo === 'TURNO');
      return [id, {
        minutosTrabalhados: turnos.reduce((n, x) => n + minutosLiquidos(turnoPorId(x.turnoId) ?? null), 0),
        diasTrabalhados: turnos.length, folgas: l.dias.filter(x => x.tipo === 'FOLGA').length, maxDiasSeguidos: 0, valido: true, valido5x2: true, avisos: [],
      }];
    }));
    return { problemas: [], resumo: { segunda, pacote: '', porColaborador, bloqueios: 0, alertas: 0 } };
  }
  const antesDaLei = () => !!s.pacotes && !temPacote(s.pacotes, segunda);
  /** A pessoa trabalha em outra loja neste dia (modo compartilhada). */
  const emOutraLoja = (colab: string, data: string | undefined) => (s.externas?.[colab] ?? []).some(j => j.data === data);
  /**
   * A conferência do aparelho ficou incompleta: sem as horas de fora, ou com jornada em outra loja sem o horário
   * (o app só recebe os minutos). Aí a tela não diz que está tudo bem (achado 4.1).
   */
  const conferenciaIncompleta = () => s.semExternas || Object.values(s.externas ?? {}).some(l => l.some(j => !j.inicio));

  /** A configuração que vale nesta semana: na publicada e na reaberta, a que foi guardada ao publicar. */
  const configDaSemana = (): ConfigLoja | null | undefined => {
    const retrato = s.semana?.semana?.retrato;
    return s.config ? configComRetrato(s.config, retrato) : s.config;
  };
  /** Semana reaberta em que a loja mudou depois da publicação: o que ficaria diferente com a configuração de hoje. */
  const mudouDesdeAPublicacao = () => {
    const retrato = s.semana?.semana?.retrato;
    return !publicada() && retrato && s.config ? oQueMudou(retrato, s.config, segunda) : [];
  };
  const linhasDaSemana = () => Object.fromEntries(Object.entries(s.semana?.linhas ?? {}).map(([id, l]) => [id, l.dias]));
  /** Rascunho com gente num turno diferente do cadastro (o cadastro mudou depois de montar): o que "Usar o turno do cadastro" troca. */
  const trocasDoCadastro = (c: Calculo) => trocasParaOCadastro({
    linhas: linhasDaSemana(), equipe: turnoDaVista() ? verVista(c).pessoas : s.equipe ?? [], turnos: configDaSemana()?.turnos ?? [],
    passou: d => somarDias(segunda, d) < estado.hoje, ferias: feriasNaSemana,
  }).filter(t => cabe(t.colab, t.depois));
  const nomesDosSetores = () => Object.fromEntries((configDaSemana()?.setores ?? []).map(x => [x.id, x.nome]));
  const nomesDosTurnos = () => Object.fromEntries((configDaSemana()?.turnos ?? []).map(t => [t.id, t.nome]));
  const temEscala = () => Object.keys(s.semana?.linhas ?? {}).length > 0;
  /** Gerente de turno: os turnos dele nesta loja; undefined = a loja inteira. */
  const meus = () => turnosDoGerente(estado.membro, lojaId);
  const podeMexer = () => ['dono', 'supervisor', 'gerente'].includes(estado.membro?.papel ?? '');
  /** PDF da semana publicada (da loja, ou de uma pessoa). */
  const qualPdf = (colab?: string): QualPdf => {
    const p = colab ? s.equipe?.find(x => x.id === colab) : undefined;
    return {
      org, loja: lojaId, semana: segunda, nomeLoja: s.loja?.nome ?? 'Loja',
      ...(colab ? { pessoa: { id: colab, nome: p?.nome ?? 'Pessoa', consentimentoWhatsApp: !!p?.consentimentoWhatsApp } } : {}),
      veTelefone: ['dono', 'gerente'].includes(estado.membro?.papel ?? '') && ehDoMeuTurno(p, meus()),
    };
  };
  const pessoaDe = (id: string) => s.equipe?.find(x => x.id === id);
  const podeMarcarFerias = (colab: string) => podeMexer() && lojaGravavel(s.loja) && ehDoMeuTurno(pessoaDe(colab), meus());
  /** Só o dono muda a configuração da loja (turnos, mínimos). */
  const configura = () => estado.membro?.papel === 'dono';
  /** Para o Escaleto falar com quem está lendo. */
  const quemLe = (): QuemLe => (configura() ? 'dono' : !podeMexer() ? 'leitura' : meus() ? 'turno' : 'loja');
  const publicada = () => s.semana?.semana?.status === 'publicada';
  const editavel = () => podeMexer() && lojaGravavel(s.loja) && !publicada() && !antesDaLei();
  /** Publicar, reabrir e atualizar mexem na loja inteira: o gerente de turno não faz. */
  const daLojaInteira = () => podeMexer() && !meus();
  const podeEscalar = (colab: string) => editavel() && possoEscalar(pessoaDe(colab), meus());
  /** O banco aceita esta semana para a pessoa? (Só recusa algo ao gerente de turno.) */
  const cabe = (colab: string, dias: Celula[]) => { const antes = s.semana?.linhas[colab]; return possoGravar(pessoaDe(colab), antes?.dias, linhaNova(segunda, colab, dias, antes).dias, meus()); };
  const DE_OUTRO_TURNO = 'Isso mexe num turno que não é seu. Fale com o supervisor ou o dono.';
  /** Dias de férias da pessoa nesta semana: na publicada, os guardados ao publicar. */
  const feriasNaSemana = (id: string): number[] => {
    const retrato = publicada() ? s.semana?.semana?.retrato : undefined;
    return retrato ? retrato.ferias?.[id] ?? [] : diasDeFerias((s.ferias ?? []).filter(f => f.colaboradorId === id), segunda);
  };
  const linhaDe = (id: string): Celula[] => comFerias(s.semana?.linhas[id]?.dias ?? vazia(), feriasNaSemana(id));
  const turnoPorId = (id: string): Turno | undefined => {
    const cfg = configDaSemana();
    return cfg?.turnos.find(t => t.id === id) ?? cfg?.turnosArquivados.find(t => t.id === id);
  };
  const turnoPadrao = (colab: string) => s.equipe?.find(c => c.id === colab)?.turnoPadrao ?? '';
  const nomeCurto = (c: ColaboradorComId) => {
    const primeiro = c.nome.split(' ')[0] ?? c.nome;
    return (s.equipe ?? []).some(o => o.id !== c.id && o.nome.split(' ')[0] === primeiro) ? c.nome : primeiro;
  };

  // ---------- gravação ----------
  /** Grava a linha de uma pessoa (versão vista + 1). Não espera o servidor: a tela já mostra a mudança. */
  function gravar(g: Gravacao): void {
    const nome = s.equipe?.find(c => c.id === g.colab)?.nome ?? 'esta pessoa';
    gravarLinha(org, lojaId, g).catch((e: unknown) => {
      if (e instanceof ConflitoDeVersao) avisar(`Outra pessoa mudou a semana de ${nome} antes de você. A sua mudança ficou guardada: veja embaixo da escala para refazer.`);
      else avisar(`${mensagemDeErro(e)} A sua mudança ficou guardada embaixo da escala.`);
    });
  }

  async function prepararSemana(): Promise<boolean> {
    if (s.semana?.semana) return true;
    try { await garantirRascunho(org, lojaId, segunda); return true; } catch (e) { avisar(mensagemDeErro(e)); return false; }
  }

  async function aplicar(colab: string, dias: Celula[]): Promise<void> {
    const g = await mudancaDaPessoa(segunda, colab, dias, () => s.semana?.linhas[colab], prepararSemana);
    if (!g) return;
    gravar(g);
    s.painel = null;
    redesenhar();
  }

  // ---------- opções (sempre conferidas pelo motor) ----------
  const tentar = (c: Calculo, colab: string, mudancas: Record<number, Celula>) => {
    const cand = linhaDe(colab).map((x, i) => { const m = mudancas[i]; return m ? { ...m, manual: true } : { ...x }; });
    return { cand, problemas: simular(c.entrada, colab, cand).problemasNovos };
  };

  function opcoesDoDia(c: Calculo, colab: string, d: number) {
    const atual = linhaDe(colab)[d] ?? FOLGA;
    const dia = c.dias[d];
    const botoes: { rotulo: string; nota: string; cand: Celula[] }[] = [];
    const motivos = new Set<string>();
    const turnoAtual = atual.tipo === 'TURNO' ? atual.turnoId : '';
    // Folguista: trabalha no setor escolhido no painel (ou no do dia, ou no preferido). Sem nenhum, a tela
    // pergunta antes de mostrar os turnos, para ele contar no mínimo do setor certo.
    const pessoa = c.pessoas.find(p => p.id === colab);
    const folguista = !!pessoa && ehFolguista(pessoa);
    const escolhido = s.painel?.tipo === 'dia' ? s.painel.setorId : undefined;
    const setorDoDia = folguista ? setorParaEscalar({ escolhido, doDia: atual.setorId, preferido: pessoa?.setor, setores: (s.config?.setores ?? []).map(x => x.id) }) : '';
    const pedeSetor = folguista && !setorDoDia && !dia?.fechado;
    // Com um turno escolhido, o painel oferece esse turno e o de costume da pessoa; os outros, em "Todos".
    const daVista = turnoDaVista();
    const meusTurnos = meus();
    const podeSer = (o: number) => (c.dias[o]?.turnos ?? []).filter(t => !meusTurnos || meusTurnos.includes(t.id));
    const turnosDoDia = (o: number) => podeSer(o).filter(t => !daVista || t.id === daVista.id || t.id === pessoa?.turnoPadrao);
    const outrosTurnos = !dia?.fechado && turnosDoDia(d).length < podeSer(d).length;
    const mudouSetor = folguista && !!turnoAtual && !!setorDoDia && setorDoDia !== (atual.setorId || pessoa?.setor);
    for (const t of pedeSetor ? [] : turnosDoDia(d)) {
      if (t.id === turnoAtual && !mudouSetor) continue;
      // Folguista escalado num setor: trocar o turno do dia mantém o setor do dia.
      const setor = folguista ? setorDoDia : atual.setorId;
      const r = tentar(c, colab, { [d]: { tipo: 'TURNO', turnoId: t.id, ...(setor ? { setorId: setor } : {}) } });
      const rotulo = t.id === turnoAtual ? `${t.nome} em ${nomesDosSetores()[setorDoDia] ?? 'outro setor'}` : t.nome;
      if (r.problemas.length) motivos.add(`${t.nome}: ${r.problemas[0]?.mensagem ?? ''}`);
      else botoes.push({ rotulo, nota: `${t.inicio} às ${t.fim}`, cand: r.cand });
    }
    let semFolga: Problema[] = [];
    if (atual.tipo !== 'FOLGA') {
      const r = tentar(c, colab, { [d]: FOLGA });
      semFolga = r.problemas;
      if (!r.problemas.length) {
        botoes.push({ rotulo: dia?.feriadoQueConta ? 'Descansar no feriado' : 'Folga', nota: dia?.feriadoQueConta ? 'Não conta como uma das 2 folgas' : '', cand: r.cand });
      }
    }
    if (atual.tipo !== 'AUSENCIA') {
      const r = tentar(c, colab, { [d]: { tipo: 'AUSENCIA', turnoId: '' } });
      if (!r.problemas.length) botoes.push({ rotulo: 'Falta ou afastamento', nota: '', cand: r.cand });
    }
    // Trocas: trabalhar no dia e folgar em outro, ou folgar no dia e trabalhar em outro (são sempre 2 folgas).
    const trocas: { dia: number; cand: Celula[] }[] = [];
    let tituloTroca = '';
    const linha = linhaDe(colab);
    if (atual.tipo === 'FOLGA' && !folguista && !botoes.some(b => b.cand[d]?.tipo === 'TURNO') && !dia?.fechado) {
      tituloTroca = `Trabalhar ${noDia(d)} e folgar em qual dia?`;
      const turnos = turnosDoDia(d).sort((a, b) => Number(b.id === turnoPadrao(colab)) - Number(a.id === turnoPadrao(colab)));
      linha.forEach((x, o) => {
        if (o === d || x.tipo !== 'TURNO') return;
        const ok = turnos.map(t => tentar(c, colab, { [d]: { tipo: 'TURNO', turnoId: t.id }, [o]: FOLGA })).find(r => !r.problemas.length);
        if (ok) trocas.push({ dia: o, cand: ok.cand });
      });
    }
    if (turnoAtual && semFolga.length) {
      tituloTroca = `Folgar ${noDia(d)} e trabalhar em qual dia?`;
      linha.forEach((x, o) => {
        if (o === d || x.tipo !== 'FOLGA' || c.dias[o]?.fechado) return;
        const turnos = [turnoAtual, ...turnosDoDia(o).map(t => t.id).filter(id => id !== turnoAtual)];
        const ok = turnos.map(id => tentar(c, colab, { [d]: FOLGA, [o]: { tipo: 'TURNO', turnoId: id } })).find(r => !r.problemas.length);
        if (ok) trocas.push({ dia: o, cand: ok.cand });
      });
      if (!trocas.length) motivos.add(`Não dá para folgar ${noDia(d)}. ${semFolga[0]?.mensagem ?? ''}`);
    }
    // Gerente de turno: some o que o banco recusaria (o dia do folguista que já está em outro turno).
    const deOutro = [...botoes, ...trocas].some(x => !cabe(colab, x.cand));
    if (deOutro) motivos.add('Este dia está em outro turno. Quem muda é o supervisor ou o dono.');
    return { botoes: botoes.filter(b => cabe(colab, b.cand)), motivos: [...motivos], trocas: trocas.filter(t => cabe(colab, t.cand)), tituloTroca, folguista, pedeSetor, setorDoDia, outrosTurnos };
  }

  /** Quem pode cobrir a falta: equipe do setor, depois outra loja do grupo, por último os folguistas (src/escala/quem-cobre.ts). */
  const sugestoes = (c: Calculo, f: Falta) => quemCobre({
    entrada: c.entrada, pessoas: c.pessoas.filter(p => possoEscalar(p, meus())),
    dias: meus() ? c.dias.map(x => ({ ...x, turnos: x.turnos.filter(t => meus()?.includes(t.id)) })) : c.dias,
    faltas: c.faltas, falta: f, linhaDe,
  });

  // ---------- desenho ----------
  /** O nome do turno numa linha só, com a letra do tamanho que cabe no quadro (escala/nome-na-celula.ts). */
  const nomeDoTurno = (nome: string, larg?: number) => `<span class="nome-turno" style="--larg:${larguraNaCelula(nome, larg)}"><span>${esc(nome)}</span></span>`;

  function celula(c: Calculo, p: ColaboradorComId, d: number, larg: number): string {
    const dia = c.dias[d];
    const x = linhaDe(p.id)[d] ?? FOLGA;
    const sel = s.painel?.tipo === 'dia' && s.painel.colab === p.id && s.painel.dia === d;
    const acao = podeEscalar(p.id) ? `data-acao="dia" data-colab="${esc(p.id)}" data-dia="${d}"` : 'disabled';
    if (dia?.fechado) {
      const rotulo = esc(dia.feriado?.nome ?? 'Fechada');
      if (x.tipo === 'TURNO') {
        return `<button type="button" class="cell gap" ${acao} aria-label="${esc(`${p.nome} está escalado ${noDia(d)}, com a loja fechada. Mudar`)}">Escalado<small>${rotulo}</small></button>`;
      }
      return `<span class="shut">${rotulo}</span>`; // na coluna estreita o CSS esconde e o topo diz o feriado
    }
    if (!s.semana?.linhas[p.id] && !x.ferias) {
      return `<button type="button" class="cell" ${acao} aria-label="${esc(`${p.nome}, ${NOMES_DIAS_COMPLETOS[d] ?? ''}: sem escala. Mudar`)}">—</button>`;
    }
    const t = x.tipo === 'TURNO' ? turnoPorId(x.turnoId) : undefined;
    // Folguista: dia sem escala não é folga (contrato por dia).
    if (ehFolguista(p) && x.tipo === 'FOLGA') {
      return `<button type="button" class="cell ${se(sel, 'sel')}" ${acao} aria-label="${esc(`${p.nome}, ${NOMES_DIAS_COMPLETOS[d] ?? ''}: não escalado. Mudar`)}">—</button>`;
    }
    const feriado = x.tipo === 'FOLGA' && !!dia?.feriadoQueConta;
    const fora = x.tipo === 'FOLGA' && emOutraLoja(p.id, dia?.data);
    const texto = t ? t.nome : fora ? 'Outra loja' : feriado ? 'Feriado' : x.tipo === 'FOLGA' ? 'Folga' : x.ferias ? 'Férias' : 'Ausente';
    const dica = t ? `${t.nome}, ${t.inicio} às ${t.fim}` : fora ? 'Trabalha em outra loja neste dia' : feriado ? 'Descanso do feriado, à parte das 2 folgas da semana' : '';
    const classe = fora ? 'fora' : feriado ? 'hol' : x.tipo === 'FOLGA' ? 'off' : x.tipo === 'AUSENCIA' ? 'gone' : t ? 'com-turno' : '';
    return `<button type="button" class="cell ${classe} ${se(sel, 'sel')}" ${se(dica, `title="${esc(dica)}"`)} ${acao}
      aria-label="${esc(`${t ? dica : `${texto}${dica ? `, ${dica}` : ''}`}. ${p.nome}, ${NOMES_DIAS_COMPLETOS[d] ?? ''}. Mudar`)}">${t ? nomeDoTurno(t.nome, larg) : `<span>${esc(texto)}</span>`}${t ? barra(t) : ''}</button>`;
  }

  // Régua do dia: do horário mais cedo ao mais tarde da loja e dos turnos.
  function barra(t: Turno): string {
    const cfg = configDaSemana();
    if (!cfg) return '';
    const faixa = (a: string, b: string): [number, number] => { const x = paraMinutos(a); const y = paraMinutos(b); return [x, y <= x ? y + 1440 : y]; };
    const todos = [...cfg.dias.filter(d => d.aberto).map(d => faixa(d.inicio, d.fim)), ...cfg.turnos.map(x => faixa(x.inicio, x.fim))];
    const a = Math.min(...todos.map(x => x[0]));
    const b = Math.max(...todos.map(x => x[1]));
    const [de, ate] = faixa(t.inicio, t.fim);
    const pos = (m: number) => Math.min(100, Math.max(0, (m - a) / (b - a) * 100));
    return `<span class="bar" aria-hidden="true"><i style="left:${pos(de).toFixed(1)}%;width:${(pos(ate) - pos(de)).toFixed(1)}%"></i></span>`;
  }

  /** Quem vem de outra loja; com um turno escolhido, só quem vem nele algum dia. */
  const quemVemNaVista = () => {
    const turno = turnoDaVista();
    const vem = quemVemCobrir(s.coberturas, segunda).filter(p => p.dias.some((x, d) => x && aMostra(d)));
    return turno ? quemVemNoTurno(vem, turno.id) : vem;
  };

  /** Linhas de quem vem de outra loja: só para ver (quem muda é a tela Coberturas). */
  function gradeDeQuemVem(c: Calculo): string {
    const vem = quemVemNaVista();
    const turno = turnoDaVista();
    if (!vem.length) return '';
    return `
      <tbody>
        <tr class="sector"><th scope="rowgroup"><h2>Vêm de outra loja</h2>Coberturas nesta semana</th>${daPagina(c.dias).map(({ d }) => {
          const n = vem.filter(p => p.dias[d] && !p.dias[d].pedida && (!turno || p.dias[d].turnoId === turno.id)).length;
          return `<td>${n ? `${n} ${n === 1 ? 'pessoa' : 'pessoas'}` : ''}</td>`;
        }).join('')}<td></td></tr>
        ${vem.map(p => `<tr>
          <th scope="row"><span class="name vem">${esc(p.nome)}</span><small class="muted">${esc([p.funcao, `de ${p.lojaBase}`].filter(Boolean).join(', '))}</small></th>
          ${daPagina(p.dias).map(({ dia: x, d }) => `<td>${x ? `<span class="cell fora" title="${esc(`${x.inicio} às ${x.fim}`)}">${nomeDoTurno(x.turno)}${se(nomesDosSetores()[x.setorId], `<small>${esc(nomesDosSetores()[x.setorId])}</small>`)}<small>${x.pedida ? 'Esperando resposta' : `${esc(x.inicio)} às ${esc(x.fim)}`}</small></span>`
    : `<span class="sr">Não vem ${noDia(d)}</span>`}</td>`).join('')}
          <td class="hours">${p.minutos ? formatarHoras(p.minutos) : '—'}</td>
        </tr>`).join('')}
      </tbody>`;
  }

  function grade(c: Calculo, v: Vista): string {
    const cfg = configDaSemana();
    if (!cfg) return '';
    const fixas = v.pessoas.filter(p => !ehFolguista(p));
    const extras = v.pessoas.filter(ehFolguista);
    const noTurno = (x: Celula | undefined, turno = v.turno) => x?.tipo === 'TURNO' && (!turno || x.turnoId === turno.id);
    const quemVem = (c.entrada.quemVem ?? []).filter(x => !v.turno || x.turnoId === v.turno.id);
    // Folguista escalado num setor conta na linha de contagem desse setor (setor do dia ou o preferido).
    const noSetor = (p: ColaboradorComId, x: Celula | undefined, setorId: string) => (ehFolguista(p) ? (x?.setorId || p.setor) : p.setor) === setorId;
    const setores: { setor: Setor; equipe: ColaboradorComId[]; extra?: boolean }[] = cfg.setores.map(setor => ({ setor, equipe: fixas.filter(p => p.setor === setor.id) }))
      .filter(x => x.equipe.length || quemVem.some(q => q.setorId === x.setor.id) || v.faltas.some(f => f.setorId === x.setor.id) || extras.some(p => linhaDe(p.id).some((y, d) => aMostra(d) && noTurno(y) && noSetor(p, y, x.setor.id))));
    const semSetor = fixas.filter(p => !cfg.setores.some(x => x.id === p.setor));
    if (semSetor.length) setores.push({ setor: { id: '', nome: 'Sem setor', minimo: 0, modoMinimo: 'dia' }, equipe: semSetor });
    if (extras.length) setores.push({ setor: { id: '', nome: 'Folguistas (Extra)', minimo: 0, modoMinimo: 'dia' }, equipe: extras, extra: true });
    if (v.turno && !setores.length) return `<div class="card blank"><h2>Ninguém no turno ${esc(v.turno.nome)}</h2><p class="text">Ninguém da equipe tem este turno no cadastro, e ninguém trabalha nele nesta semana.</p></div>`;
    /** Todos os que contam no mínimo do setor no dia, em qualquer turno: o mínimo "por dia" soma todos. */
    const noDiaTodo = (setorId: string, d: number) => c.pessoas.filter(p => s.semana?.linhas[p.id] && linhaDe(p.id)[d]?.tipo === 'TURNO' && noSetor(p, linhaDe(p.id)[d], setorId)).length
      + (c.entrada.quemVem ?? []).filter(q => q.setorId === setorId && q.dia === d).length;
    const usados = new Set(v.pessoas.flatMap(p => linhaDe(p.id)).map(x => x.turnoId));
    const turnosDaSemana = [...new Map(c.dias.flatMap(d => d.turnos).map(t => [t.id, t])).values()].filter(t => !v.turno || t.id === v.turno.id || usados.has(t.id));
    const legendaNoTopo = turnosDaSemana.length < 3;
    // O maior nome à mostra (também o do turno arquivado) manda no tamanho da letra de todos os turnos da grade.
    const larg = larguraDaGrade(v.pessoas.flatMap(p => linhaDe(p.id)).flatMap(x => (x.tipo === 'TURNO' ? [turnoPorId(x.turnoId)?.nome ?? ''] : [])));
    const cheia = c.pacote?.limiteSemanalMin;
    // Dia fechado sem ninguém escalado e sem falta: coluna estreita, só para marcar o dia.
    const estreito = c.dias.map((dia, d) => !!dia.fechado && !v.faltas.some(f => f.dia === d) && !v.pessoas.some(p => linhaDe(p.id)[d]?.tipo === 'TURNO'));
    return `
      <div class="card scroll">
        <table class="board ${se(estreito.some((x, d) => x && aMostra(d)), 'com-fechado')} ${se(trecho.ate - trecho.de < 3, 'poucos-dias')} ${se(larg > NOME_CURTO, 'nomes-longos')}" style="--larg:${larg.toFixed(2)}">
          <thead><tr>
            <th scope="col">${legendaNoTopo ? `<span class="key">${turnosDaSemana.map(t => `<span><strong>${esc(t.nome)}</strong> ${horarioDoTurno(t)}</span>`).join('')}</span>` : '<span class="sr">Nome</span>'}</th>
            ${daPagina(c.dias).map(({ dia: d, d: i }) => {
              const tag = d.feriado && !d.fechado ? (d.feriadoQueConta ? '<small>Feriado</small>' : '<small class="muted">Feriado (normal)</small>')
                : d.dataEspecial && !d.fechado ? `<small title="${esc(d.dataEspecial)}: mínimo próprio">${esc(d.dataEspecial)}</small>` : '';
              const fechado = estreito[i] ? ` title="${esc(`${d.feriado?.nome ?? NOMES_DIAS_COMPLETOS[i] ?? ''}: loja fechada`)}"` : '';
              return `<th scope="col" class="${se(d.data === estado.hoje, 'today')} ${se(estreito[i], 'fechado')}"${fechado}><span>${NOMES_DIAS[i] ?? ''}<b>${Number(d.data.slice(8))}</b></span>${tag}${estreito[i] ? `${d.feriado ? `<small class="fechado-nome">${esc(nomeCurtoDoFeriado(d.feriado.nome))}</small>` : ''}<small class="fechado-nome muted">fechada</small>` : ''}</th>`;
            }).join('')}
            <th scope="col">Horas${outroMes ? '<small class="da-semana">semana</small>' : ''}</th>
          </tr></thead>
          ${setores.map(({ setor, equipe, extra }) => `
            <tbody>
              <tr class="sector">
                <th scope="rowgroup"><h2>${esc(setor.nome)}</h2>${setor.id ? `${setor.minimo > 1 ? `${setor.minimo} pessoas` : '1 pessoa'} por ${c.dias[0]?.modoMinimo[setor.id] === 'turno' ? 'turno' : `dia${v.turno ? ', somando todos os turnos' : ''}`}${minimoQueMuda(c.dias, setor, aMostra)}` : extra ? 'Autônomos, por dia. Só entram quando escalados' : ''}</th>
                ${daPagina(c.dias).map(({ dia, d }) => {
                  const faltas = v.faltas.filter(f => f.setorId === setor.id && f.dia === d);
                  if (faltas.length) {
                    return `<td><div class="gaps">${faltas.map(f => {
                      const turno = f.turnoId ? esc(turnoPorId(f.turnoId)?.nome ?? '') : '';
                      return `<button type="button" class="cell gap" data-acao="cobrir" data-setor="${esc(f.setorId)}" data-dia="${d}" data-turno="${esc(f.turnoId)}"
                        aria-label="Falta ${f.falta}${turno ? ` no turno ${turno}` : ''} ${noDia(d)}, ${esc(setor.nome)}${v.turno && !turno ? ', somando todos os turnos' : ''}. Ver quem pode cobrir">Falta ${f.falta}${turno ? `<small>${nomeDoTurno(turnoPorId(f.turnoId)?.nome ?? '')}</small>` : ''}</button>`;
                    }).join('')}</div></td>`;
                  }
                  if (dia.fechado) return `<td class="${se(estreito[d], 'fechado')}"></td>`;
                  const n = extra
                    ? equipe.filter(p => noTurno(linhaDe(p.id)[d])).length
                    : [...equipe, ...extras].filter(p => s.semana?.linhas[p.id] && noTurno(linhaDe(p.id)[d]) && noSetor(p, linhaDe(p.id)[d], setor.id)).length;
                  const deFora = quemVem.filter(q => q.setorId === setor.id && q.dia === d).length;
                  const somando = v.turno && setor.id && dia.modoMinimo[setor.id] !== 'turno' ? noDiaTodo(setor.id, d) : 0;
                  return `<td>${n + deFora} ${n + deFora === 1 ? 'pessoa' : 'pessoas'}${deFora ? `<small class="fora-conta">${deFora} de outra loja</small>` : ''}${somando > n + deFora ? `<small class="fora-conta" title="Somando todos os turnos">${somando} no dia</small>` : ''}</td>`;
                }).join('')}
                <td></td>
              </tr>
              ${equipe.map(p => {
                const r = c.validacao.resumo.porColaborador[p.id];
                const fora = !!r && !r.valido;
                const min = r?.minutosTrabalhados ?? 0;
                return `<tr>
                  <th scope="row"><button type="button" class="name ${se(s.painel?.tipo === 'pessoa' && s.painel.colab === p.id, 'sel')}" title="Ver a semana" data-acao="pessoa" data-colab="${esc(p.id)}">${esc(p.nome)}</button>${ehFolguista(p) ? '<span class="tag">Extra</span>' : ''}${v.deOutro.has(p.id) ? '<span class="tag">de outro turno</span>' : ''}${fora ? '<span class="tag warn">Fora da regra</span>' : ''}</th>
                  ${daPagina(c.dias).map(({ d }) => `<td class="${se(estreito[d], 'fechado')}">${celula(c, p, d, larg)}</td>`).join('')}
                  <td class="hours ${fora ? 'illegal' : r && cheia !== undefined && min !== cheia ? 'odd' : ''}">${r ? formatarHoras(min) : '—'}</td>
                </tr>`;
              }).join('')}
            </tbody>`).join('')}
          ${gradeDeQuemVem(c)}
        </table>
      </div>
      ${legendaNoTopo ? '' : `<div class="legend">${turnosDaSemana.map(t => `<span>${barra(t)}<span><strong>${esc(t.nome)}</strong> ${horarioDoTurno(t)}</span></span>`).join('')}</div>`}`;
  }

  // Celular: um dia por vez, agrupado por turno (como no legado).
  function diaNoCelular(c: Calculo, v: Vista): string {
    const d = s.diaCelular;
    const dia = c.dias[d];
    type Grupo = { titulo: string; hora: string; ordem: string; classe: string; lista: ColaboradorComId[] };
    const grupos = new Map<string, Grupo>();
    const por = (chave: string, cab: Omit<Grupo, 'lista'>, p: ColaboradorComId) => {
      const g = grupos.get(chave) ?? { ...cab, lista: [] };
      g.lista.push(p);
      grupos.set(chave, g);
    };
    v.pessoas.forEach(p => {
      const x = linhaDe(p.id)[d] ?? FOLGA;
      // Quem é de outro turno só aparece no dia em que trabalha neste.
      if (v.deOutro.has(p.id) && !(x.tipo === 'TURNO' && x.turnoId === v.turno?.id)) return;
      if (!s.semana?.linhas[p.id] && !x.ferias) return;
      if (ehFolguista(p) && x.tipo !== 'TURNO') return; // folguista fora do dia não é folga: só aparece escalado
      const t = x.tipo === 'TURNO' ? turnoPorId(x.turnoId) : undefined;
      if (dia?.fechado && !t) return;
      if (t) por(`T|${t.id}`, { titulo: `${t.nome}${dia?.fechado ? ', com a loja fechada' : ''}`, hora: horarioDoTurno(t), ordem: t.inicio, classe: dia?.fechado ? 'gone' : '' }, p);
      else if (x.tipo === 'FOLGA' && emOutraLoja(p.id, dia?.data)) por('FORA', { titulo: 'Em outra loja', hora: '', ordem: 'x0', classe: '' }, p);
      else if (x.tipo === 'FOLGA' && dia?.feriadoQueConta) por('FER', { titulo: 'Descanso do feriado', hora: 'à parte das 2 folgas', ordem: 'x1', classe: 'hol' }, p);
      else if (x.tipo === 'FOLGA') por('FOLGA', { titulo: 'De folga', hora: '', ordem: 'y', classe: 'off' }, p);
      else if (x.ferias) por('FERIAS', { titulo: 'De férias', hora: '', ordem: 'x', classe: 'gone' }, p);
      else por('AUS', { titulo: 'Ausente', hora: '', ordem: 'x', classe: 'gone' }, p);
    });
    const faltas = explicarFaltas(v.faltas.filter(f => f.dia === d), nomesDosSetores(), nomesDosTurnos(), c.dias, !!v.turno);
    const vem = quemVemNaVista().flatMap(p => { const x = p.dias[d]; return x && (!v.turno || x.turnoId === v.turno.id) ? [{ p, x }] : []; });
    return `
      <div class="phone stack" style="gap:12px">
        <div class="days" ${outroMes ? `style="grid-template-columns:repeat(${trecho.ate - trecho.de + 1},minmax(0,1fr))"` : ''}>${daPagina(c.dias).map(({ dia: x, d: i }) => {
          const falta = v.faltas.some(f => f.dia === i);
          return `<button type="button" class="${se(falta, 'gap')}" aria-pressed="${i === d}" data-acao="dia-celular" data-dia="${i}" aria-label="${NOMES_DIAS[i] ?? ''} ${Number(x.data.slice(8))}${falta ? ', falta gente' : ''}">${NOMES_DIAS[i] ?? ''} <b>${Number(x.data.slice(8))}</b></button>`;
        }).join('')}</div>
        ${faltas.map(f => f.acao?.tipo === 'cobrir' ? `<button type="button" class="btn" style="background:var(--warn2);border-color:var(--warn2);color:var(--warnInk)" data-acao="cobrir" data-setor="${esc(f.acao.setorId)}" data-dia="${f.acao.dia}" data-turno="${esc(f.acao.turnoId)}">${esc(f.titulo)}. Resolver</button>` : '').join('')}
        ${dia?.fechado ? `<div class="card" style="padding:18px 16px;font-weight:700">${esc(dia.feriado?.nome ?? NOMES_DIAS_COMPLETOS[d] ?? '')}. Loja fechada.</div>` : ''}
        ${vem.length ? `<div class="card"><section class="turn">
          <div class="turn-head"><h2>Vêm de outra loja</h2></div>
          ${vem.map(({ p, x }) => `<div class="who">${esc(p.nome)}<span>${esc([nomesDosSetores()[x.setorId], x.turno, `${x.inicio} às ${x.fim}`].filter(Boolean).join(', '))}${x.pedida ? ', esperando resposta' : ''}<br>de ${esc(p.lojaBase)}</span></div>`).join('')}
        </section></div>` : ''}
        ${grupos.size ? `<div class="card">${[...grupos.values()].sort((a, b) => a.ordem.localeCompare(b.ordem)).map(g => `
          <section class="turn ${g.classe}">
            <div class="turn-head"><h2>${esc(g.titulo)}</h2>${g.hora ? `<span>${esc(g.hora)}</span>` : ''}</div>
            ${g.lista.map(p => `<button type="button" class="who" ${podeEscalar(p.id) ? `data-acao="dia" data-colab="${esc(p.id)}" data-dia="${d}"` : `data-acao="pessoa" data-colab="${esc(p.id)}"`}>${esc(p.nome)}<span>${ehFolguista(p) ? `Extra · ${esc(nomesDosSetores()[linhaDe(p.id)[d]?.setorId || p.setor] ?? 'folguista')}` : esc(nomesDosSetores()[p.setor] ?? '')}${v.deOutro.has(p.id) ? ' · de outro turno' : ''}</span></button>`).join('')}
          </section>`).join('')}</div>` : v.turno && !dia?.fechado && !vem.length ? `<div class="card" style="padding:18px 16px">Ninguém do turno ${esc(v.turno.nome)} com escala neste dia.</div>` : ''}
      </div>`;
  }

  const moldura = (titulo: string, sub: string, miolo: string) => `
    <div class="shade" data-acao="fechar-painel"></div>
    <aside class="card panel" aria-labelledby="painelTitulo">
      <div class="panel-head">
        <div><h2 id="painelTitulo" tabindex="-1">${esc(titulo)}</h2>${sub ? `<div class="muted">${esc(sub)}</div>` : ''}</div>
        <button type="button" class="btn icon bare" aria-label="Fechar" data-acao="fechar-painel">${ICONE.fechar}</button>
      </div>
      ${miolo}
    </aside>`;

  // Botões dos painéis: as semanas candidatas (e o nome da mudança, para a janela) ficam guardadas e o botão leva só o índice.
  let candidatas: { cand: Celula[]; mudanca: string }[] = [];
  const botaoCand = (rotulo: string, cand: Celula[], colab: string, classe = 'btn', nota = '', aria = '', mudanca = '') => {
    candidatas.push({ cand, mudanca: mudanca || aria || rotulo });
    return `<button type="button" class="${classe}" data-acao="aplicar" data-colab="${esc(colab)}" data-cand="${candidatas.length - 1}" ${aria ? `aria-label="${esc(`${rotulo}. ${aria}`)}"` : ''}>${esc(rotulo)}${nota ? `<small>${esc(nota)}</small>` : ''}</button>`;
  };

  /** "Sex, sáb e dom já são de janeiro.": nos quadros da semana inteira, quando ela atravessa o mês. */
  const viradaNosQuadros = (): string => {
    const [antes, depois] = trechosDaSemana(segunda);
    if (!antes || !depois) return '';
    const nomes = NOMES_DIAS.slice(depois.de).map(x => x.toLowerCase());
    const texto = lista(nomes);
    return `<p class="muted" style="margin:0">${esc(texto.charAt(0).toUpperCase() + texto.slice(1))} já ${nomes.length === 1 ? 'é' : 'são'} de ${mesDoTrecho(depois)}.</p>`;
  };

  function quadros(c: Calculo | null, cand: Celula[], antes?: Celula[], colab = ''): string {
    const extra = !!colab && !!c?.pessoas.some(p => p.id === colab && ehFolguista(p));
    return `<div class="mine" aria-hidden="true">${cand.map((x, d) => {
      const t = x.tipo === 'TURNO' ? turnoPorId(x.turnoId) : undefined;
      const dia = c?.dias[d];
      const [classe, rot] = t ? ['', t.codigo || t.nome.slice(0, 1)] : x.tipo === 'FOLGA' && emOutraLoja(colab, dia?.data) ? ['', 'Outra'] : dia?.fechado ? ['shut', 'Fech.']
        : x.tipo === 'FOLGA' && extra ? ['off', '—']
        : x.tipo === 'FOLGA' ? [dia?.feriadoQueConta ? 'hol' : 'off', dia?.feriadoQueConta ? 'Fer.' : 'Folga'] : ['gone', x.ferias ? 'Férias' : 'Falta'];
      const mudou = !!antes && (antes[d]?.tipo !== x.tipo || antes[d]?.turnoId !== x.turnoId);
      return `<span class="${classe} ${se(mudou, 'ghost')}">${NOMES_DIAS[d] ?? ''}<small>${esc(rot)}</small></span>`;
    }).join('')}</div>`;
  }

  function painelDoDia(c: Calculo, colab: string, d: number): string {
    const pessoa = c.pessoas.find(x => x.id === colab);
    if (!pessoa) return painelEscaleto(c);
    const atual = linhaDe(colab)[d] ?? FOLGA;
    const t = atual.tipo === 'TURNO' ? turnoPorId(atual.turnoId) : undefined;
    const dia = c.dias[d];
    const agora = !s.semana?.linhas[colab] ? 'sem escala' : t ? `${t.nome}, ${horarioDoTurno(t)}` : atual.tipo === 'FOLGA' ? (dia?.feriadoQueConta ? 'descanso do feriado' : 'folga') : atual.ferias ? 'férias' : 'ausente';
    if (atual.ferias) {
      return moldura(pessoa.nome, `${NOMES_DIAS_COMPLETOS[d] ?? ''}, ${diaMes(dia?.data ?? '')}: férias`, `
        <p class="text">Este dia não muda enquanto as férias estiverem marcadas.</p>
        ${blocoDeFerias(pessoa, s.ferias ?? [], podeMarcarFerias(pessoa.id))}
        <button type="button" class="link" style="align-self:flex-start" data-acao="pessoa" data-colab="${esc(colab)}">Ver a semana de ${esc(nomeCurto(pessoa))}</button>`);
    }
    const o = opcoesDoDia(c, colab, d);
    const trabalhar = o.tituloTroca.startsWith('Trabalhar');
    return moldura(pessoa.nome, `${NOMES_DIAS_COMPLETOS[d] ?? ''}, ${diaMes(dia?.data ?? '')}: ${agora}`, `
      ${dia?.dataEspecial && !dia.fechado ? `<div class="good">${esc(dia.dataEspecial)}: mínimo próprio do dia (${esc(minimosDoDiaTexto(dia, nomesDosSetores()))}).</div>` : ''}
      ${dia?.feriado?.regra === 'OPEN_COMP' ? `<div class="good">${esc(dia.feriado.nome)}. A loja abre, com adicional ou folga de compensação.</div>` : ''}
      ${dia?.fechado ? `<div class="alert">A loja está fechada neste dia${dia.feriado ? ` (${esc(dia.feriado.nome)})` : ''}. Marque folga para tirar o turno.</div>` : ''}
      ${o.folguista && !dia?.fechado && (s.config?.setores.length ?? 0) > 0 ? `<h3 id="setorFolguista">Em que setor ${esc(nomeCurto(pessoa))} vai trabalhar?</h3>
        <div class="row" role="group" aria-labelledby="setorFolguista">${(s.config?.setores ?? []).map(x => `<button type="button" class="btn ${se(x.id === o.setorDoDia, 'main')}" aria-pressed="${x.id === o.setorDoDia}" data-acao="setor-folguista" data-setor="${esc(x.id)}">${esc(x.nome)}</button>`).join('')}</div>
        ${o.pedeSetor ? '<p class="muted">Escolha o setor: ele conta no mínimo desse setor. Depois aparecem os turnos.</p>' : ''}` : ''}
      ${o.trocas.length ? `<h3>${esc(o.tituloTroca)}</h3><div class="swap">${NOMES_DIAS.map((nome, x) => {
        const tr = o.trocas.find(y => y.dia === x);
        return tr ? botaoCand(nome, tr.cand, colab, 'btn', '', trabalhar ? `Folgar ${noDia(x)}` : `Trabalhar ${noDia(x)}`)
          : `<span class="${se(x === d, 'now')}" aria-hidden="true">${nome}</span>`;
      }).join('')}</div>${viradaNosQuadros()}` : ''}
      ${o.botoes.length ? `<h3>${o.trocas.length ? 'Ou marcar como' : 'Mudar para'}</h3><div class="list">${o.botoes.map(b => botaoCand(b.rotulo, b.cand, colab, 'btn', b.nota, '', `${b.rotulo} ${noDia(d)}`)).join('')}</div>` : ''}
      ${o.motivos.length ? `<div class="alert">${o.motivos.map(esc).join('<br>')}</div>` : ''}
      ${o.outrosTurnos ? '<p class="muted">Para pôr em outro turno, escolha "Todos os turnos" no alto da escala.</p>' : ''}
      <button type="button" class="link" style="align-self:flex-start" data-acao="pessoa" data-colab="${esc(colab)}">Ver a semana de ${esc(nomeCurto(pessoa))}</button>`);
  }

  /** A conta do mês até o domingo desta semana (na que atravessa a virada, a do mês à mostra). Recomeça no dia 1º; os limites da lei, não. */
  function contaDoMes(c: Calculo, colab: string): string {
    const contas = c.pacote ? linhasDaConta(contasDoMes(c.entrada, colab).filter(x => !outroMes || x.mes === trecho.inicio.slice(0, 7))) : [];
    return !contas.length ? '' : `${contas.map(x => `<h3>${esc(x.titulo)}</h3>
      <dl class="facts">${x.fatos.map(([rot, val]) => `<div><dt>${esc(rot)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>`).join('')}
      <p class="muted" style="margin:0">Esta conta recomeça todo dia 1º. Os limites de domingos e de dias seguidos continuam valendo de um mês para o outro.</p>`;
  }

  function painelDaPessoa(c: Calculo, colab: string): string {
    const pessoa = (s.equipe ?? []).find(x => x.id === colab);
    if (!pessoa) return painelEscaleto(c);
    const r = c.validacao.resumo.porColaborador[colab];
    const linha = linhaDe(colab);
    const problemas = c.validacao.problemas.filter(x => x.colaboradorId === colab);
    const folgas = linha.flatMap((x, d) => (x.tipo === 'FOLGA' && !emOutraLoja(colab, c.dias[d]?.data) && !c.dias[d]?.feriadoQueConta && !c.dias[d]?.fechado ? [(NOMES_DIAS_COMPLETOS[d] ?? '').toLowerCase()] : []));
    const fato = (rot: string, val: string) => `<div><dt>${rot}</dt><dd>${esc(val)}</dd></div>`;
    const setor = nomesDosSetores()[pessoa.setor];
    return moldura(pessoa.nome, `${setor ? `${setor}, ` : ''}${nomeDaSemana(segunda, estado.hoje)}`, `
      ${problemas.length ? `<div class="alert">${problemas.map(x => esc(x.mensagem)).join('<br>')}</div>
        ${ehFolguista(pessoa) ? '<p class="muted">Escolha um turno dentro do limite do dia: toque no dia na escala.</p>' : problemas.some(x => !x.doTurno) ? (podeEscalar(colab) ? `<button type="button" class="btn main" data-acao="corrigir" data-colab="${esc(colab)}">Corrigir a semana de ${esc(nomeCurto(pessoa))}</button>` : '')
    : configura() ? '<button type="button" class="btn main" data-acao="ir-loja">Revisar o turno em Loja</button>' : '<p class="muted">O conserto é no horário do turno, em Loja. Peça ao dono.</p>'}` : ''}
      ${quadros(c, linha, undefined, colab)}${viradaNosQuadros()}
      ${ehFolguista(pessoa) ? `<p class="text"><span class="tag">Extra</span> Folguista: autônomo, contrato por dia. Só entra quando escalado e para ele vale só o limite de ${c.pacote ? formatarHoras(c.pacote.limiteDiarioMin) : ''} por dia: não há limite da semana, folgas, domingo nem dias seguidos.</p>
      <div><strong>${formatarHoras(r?.minutosTrabalhados ?? 0)}</strong> na semana, em ${r?.diasTrabalhados ?? 0} ${(r?.diasTrabalhados ?? 0) === 1 ? 'dia' : 'dias'}</div>` : `
      <div>
        ${c.pacote ? `<div class="meter" aria-hidden="true"><i style="width:${Math.min(100, (r?.minutosTrabalhados ?? 0) / c.pacote.limiteSemanalMin * 100)}%"></i></div>` : ''}
        <strong>${formatarHoras(r?.minutosTrabalhados ?? 0)}</strong>${c.pacote ? ` de ${formatarHoras(c.pacote.limiteSemanalMin)}` : ''} na semana
      </div>
      <dl class="facts">
        ${fato('Folgas', folgas.length ? `${folgas.length}, ${lista(folgas)}` : 'Nenhuma')}
        ${c.pacote ? fato('Dias seguidos', `${r?.maxDiasSeguidos ?? 0} de ${c.pacote.maxDiasSeguidos}`) : ''}
        ${fato('Domingo', linha[6]?.tipo === 'TURNO' ? 'Trabalha' : emOutraLoja(colab, c.dias[6]?.data) ? 'Trabalha em outra loja' : linha[6]?.ferias ? 'Férias' : c.dias[6]?.fechado ? 'Loja fechada' : linha[6]?.tipo === 'AUSENCIA' ? 'Ausente' : 'Folga')}
      </dl>
      ${contaDoMes(c, colab)}`}
      ${blocoDeFerias(pessoa, s.ferias ?? [], podeMarcarFerias(pessoa.id))}
      <h3>Mensagem para enviar</h3>
      <div class="msg">${esc(mensagem(c, pessoa))}</div>
      <button type="button" class="btn ${se(!publicada(), 'go')}" data-acao="copiar" data-colab="${esc(colab)}">Copiar mensagem</button>
      ${publicada() ? `<h3>PDF da semana de ${esc(nomeCurto(pessoa))}</h3>
        <div class="row">
          <button type="button" class="btn" data-acao="pdf-baixar" data-colab="${esc(colab)}">Baixar PDF</button>
          ${podeMexer() ? `<button type="button" class="btn go" data-acao="pdf-enviar" data-colab="${esc(colab)}">Enviar pelo WhatsApp</button>` : ''}
        </div>
        ${podeMexer() ? `<p class="muted" style="margin:0">${pessoa.consentimentoWhatsApp ? '' : 'Esta pessoa não autorizou receber pelo WhatsApp: o app não abre a conversa dela. '}${esc(AVISO_DO_REGISTRO)}</p>` : ''}` : ''}`);
  }

  function painelDeCobertura(c: Calculo, f: Falta): string {
    const { equipe, folguistas, naoPodem } = sugestoes(c, f);
    const titulo = explicarFaltas([f], nomesDosSetores(), nomesDosTurnos())[0]?.titulo ?? 'Falta gente';
    const vem = quemVemCobrir(s.coberturas, segunda).filter(p => p.dias[f.dia]);
    const compartilhada = estado.empresa?.modoEquipe === 'compartilhada';
    let primeira = true;
    const opcao = (o: Opcao) => {
      const melhor = primeira;
      primeira = false;
      return `
        <div class="option ${se(melhor, 'best')}">
          <div><strong>${esc(o.colab.nome)}</strong>${ehFolguista(o.colab) ? '<span class="tag">Extra</span>' : ''}<span class="text">${esc(o.texto)}</span></div>
          ${quadros(c, o.cand, linhaDe(o.colab.id), o.colab.id)}
          ${podeEscalar(o.colab.id) && cabe(o.colab.id, o.cand) ? botaoCand(`Escalar ${nomeCurto(o.colab)}`, o.cand, o.colab.id, melhor ? 'btn go' : 'btn', '', '', `Escalar ${nomeCurto(o.colab)} ${noDia(f.dia)}`) : ''}
        </div>`;
    };
    return moldura(titulo, diaMes(c.dias[f.dia]?.data ?? ''), `
      ${vem.length ? `<div class="good">Neste dia já ${vem.length === 1 ? 'vem' : 'vêm'} de outra loja: ${vem.map(p => `${esc(p.nome)} (${esc([nomesDosSetores()[p.dias[f.dia]?.setorId ?? ''], p.dias[f.dia]?.turno, p.dias[f.dia]?.pedida ? 'esperando resposta' : ''].filter(Boolean).join(', '))})`).join(', ')}. Quem já foi aprovado para este setor está na conta; pedido sem resposta ainda não.</div>` : ''}
      <h3>1. Da equipe da loja</h3>
      ${equipe.length ? equipe.slice(0, 6).map(opcao).join('')
        : `<p class="text">Ninguém ${meus() ? 'dos seus turnos' : 'da equipe'} neste setor pode cobrir sem passar da regra ou abrir outra falta.</p>`}
      ${compartilhada ? `<h3>2. De outra loja do grupo</h3>
        <p class="text">Peça em Coberturas: a outra loja aprova e as horas contam para a pessoa nas duas lojas.</p>
        <a class="btn" href="${caminho({ org, tela: 'coberturas' })}">Pedir cobertura de outra loja</a>` : ''}
      <h3>${compartilhada ? '3' : '2'}. Folguistas (extra, por dia)</h3>
      ${folguistas.length ? folguistas.slice(0, 6).map(opcao).join('')
        : `<p class="text">${c.pessoas.some(ehFolguista) ? 'Nenhum folguista pode cobrir neste dia.' : 'A loja não tem folguista. Dá para cadastrar em Equipe, com o tipo Folguista.'}</p>`}
      ${naoPodem.length ? `<div class="stack" style="gap:8px"><h3>Não podem</h3>
        ${naoPodem.map(n => `<div class="text" style="font-size:14px"><strong>${esc(n.colab.nome)}.</strong> ${esc(n.motivo)}</div>`).join('')}</div>` : ''}`);
  }

  function painel(c: Calculo): string {
    candidatas = [];
    const p = s.painel;
    if (p?.tipo === 'dia') return painelDoDia(c, p.colab, p.dia);
    if (p?.tipo === 'pessoa') return painelDaPessoa(c, p.colab);
    if (p?.tipo === 'cobrir') return painelDeCobertura(c, p.falta);
    return painelEscaleto(c);
  }

  /** O botão do Escaleto aparece só para quem pode fazer o que ele oferece. */
  function podeAcao(a: NonNullable<ItemDoEscaleto['acao']>): boolean {
    if (a.tipo === 'revisar-turnos') return configura();
    if (!editavel()) return false;
    if (a.tipo === 'corrigir') return podeEscalar(a.colaboradorId);
    if (a.tipo === 'corrigir-todas') return a.colaboradores.some(podeEscalar);
    if (a.tipo === 'publicar') return daLojaInteira();
    if (a.tipo === 'montar-turno') return meus()?.includes(a.turnoId) ?? true;
    return true;
  }

  /** Os nomes de um item de várias pessoas: à mostra até 5; mais que isso, atrás de um toque. */
  const quemSao = (nomes?: string[]) => (!nomes ? '' : nomes.length <= 5 ? `<span class="quem-sao">${esc(lista(nomes))}</span>`
    : `<details><summary>Ver as ${nomes.length} pessoas</summary><span class="quem-sao">${esc(lista(nomes))}</span></details>`);

  function painelEscaleto(c: Calculo): string {
    const v = verVista(c);
    const itens = v.itens;
    if (!c.pacote) {
      return `<aside class="card panel escaleto" aria-labelledby="escaletoTitulo">
        <div class="panel-head"><div><h2 id="escaletoTitulo">Escaleto</h2><div class="muted">Só consulta</div></div></div>
        <p class="text">Esta semana é anterior às regras da 5x2, que começaram em 16/12/2026. Eu não confiro semanas dessa época.</p></aside>`;
    }
    return `
      <aside class="card panel escaleto" aria-labelledby="escaletoTitulo">
        <div class="panel-head"><div><h2 id="escaletoTitulo">Escaleto</h2><div class="muted">${itens.length ? `O que olhar ${v.turno ? `no turno ${esc(v.turno.nome)}${outroMes ? `, em ${mesDoTrecho(trecho)}` : ''}` : outroMes ? `nos dias de ${mesDoTrecho(trecho)}` : 'nesta semana'}` : temEscala() ? (conferenciaIncompleta() ? 'Conferência incompleta' : 'Nada a apontar por aqui') : 'Nada para conferir ainda'}</div></div></div>
        ${itens.length ? itens.map(i => `
          <div class="option ${i.gravidade === 'bloqueia' ? 'ruim' : i.gravidade === 'alerta' ? 'atencao' : ''}">
            <div><strong>${esc(i.titulo)}</strong><span class="text">${esc(i.texto)}</span>
              ${quemSao(i.pessoas)}
              ${i.baseLegal ? `<details><summary>Base legal</summary><span class="muted">${esc(i.baseLegal)}</span></details>` : ''}</div>
            ${i.acao && podeAcao(i.acao) ? `<button type="button" class="btn ${se(i.gravidade === 'bloqueia', 'main')}" data-acao="escaleto" data-item="${esc(i.chave)}" ${se(s.ocupado, 'disabled')}>${esc(i.acao.rotulo)}</button>` : ''}
          </div>`).join('')
        : `<p class="text">${temEscala() ? (conferenciaIncompleta() ? `${v.turno ? `Turno ${esc(v.turno.nome)}. ` : ''}${CONFERENCIA_INCOMPLETA}` : `${v.turno ? `No turno ${esc(v.turno.nome)}${outroMes ? `, nos dias de ${mesDoTrecho(trecho)}` : ''}, não` : outroMes ? `Nos dias de ${mesDoTrecho(trecho)}, não` : 'Não'} achei nada fora das regras que eu confiro, e os mínimos estão cobertos.`) : 'Monte a semana para eu conferir.'}</p>`}
        <p class="muted" style="margin:0">Eu aviso o que achei. Quem decide é a empresa.</p>
      </aside>`;
  }

  function mensagem(c: Calculo, p: ColaboradorComId): string {
    // Folguista: a mensagem lista só os dias em que foi escalado (o resto não é folga, é dia sem contrato).
    const extra = ehFolguista(p);
    const dias = linhaDe(p.id).flatMap((x, d) => {
      const t = x.tipo === 'TURNO' ? turnoPorId(x.turnoId) : undefined;
      const dia = c.dias[d];
      if (extra && !t) return [];
      const oque = t ? horarioDoTurno(t) : x.tipo === 'FOLGA' && emOutraLoja(p.id, dia?.data) ? 'trabalho em outra loja (confirme o horário)' : x.ferias ? 'férias' : dia?.fechado ? 'folga, loja fechada' : dia?.feriadoQueConta && x.tipo === 'FOLGA' ? 'descanso do feriado' : x.tipo === 'FOLGA' ? 'folga' : 'ausente';
      return [{ d, texto: `${NOMES_DIAS[d] ?? ''} ${diaMes(dia?.data ?? '')}: ${oque}${extra && x.setorId ? ` (${nomesDosSetores()[x.setorId] ?? ''})` : ''}` }];
    });
    // A mensagem leva a semana inteira; quando ela atravessa o mês, com os dias de cada mês separados.
    const blocos = trechosDaSemana(segunda).map(t => ({ t, dias: dias.filter(x => x.d >= t.de && x.d <= t.ate).map(x => x.texto) })).filter(b => b.dias.length);
    const linhas = blocos.flatMap((b, i) => (outroMes ? [`${i ? '\n' : ''}${mesDoTrecho(b.t).toUpperCase()}`, ...b.dias] : b.dias));
    if (extra) return `Oi, ${p.nome.trim().split(' ')[0] ?? ''}! ${linhas.length ? `Seus dias de trabalho (extra) em ${nomeDaSemana(segunda, estado.hoje)}:\n${linhas.join('\n')}` : `Nenhum dia de trabalho em ${nomeDaSemana(segunda, estado.hoje)}.`}`;
    return `Oi, ${p.nome.trim().split(' ')[0] ?? ''}! Sua escala de ${nomeDaSemana(segunda, estado.hoje)}:\n${linhas.join('\n')}`;
  }

  function faixa(c: Calculo): string {
    if (s.ocupado === 'montar') return `<div class="state" role="status"><strong>${ESPERA}<span>Montando a escala...</span></strong></div>`;
    if (s.ocupado === 'corrigir') return `<div class="state" role="status"><strong>${ESPERA}<span>Procurando a melhor semana para cada pessoa...</span></strong></div>`;
    if (!c.pacote) return '<div class="state" role="status"><strong><span>Semana anterior às regras da 5x2: fica só para consulta.</span></strong></div>';
    const { turno, itens, noOutroMes } = verVista(c);
    const importantes = itens.filter(i => i.gravidade !== 'aviso');
    const primeiro = importantes[0];
    if (!primeiro && turno && temEscala()) {
      // Nunca "semana pronta" olhando um turno só: diz também o que há nos outros.
      const aqui = new Set(itens.map(i => i.chave));
      const fora = c.itens.filter(i => i.gravidade !== 'aviso' && !aqui.has(i.chave)).length - noOutroMes;
      const incompleta = conferenciaIncompleta();
      return `<div class="state ${se(incompleta, 'neutro')}" role="status"><strong>${incompleta ? '' : ICONE.ok}<span>Turno ${esc(turno.nome)}${outroMes ? `, dias de ${mesDoTrecho(trecho)}` : ''}${incompleta ? `. ${esc(CONFERENCIA_INCOMPLETA)}` : ': mínimos cobertos e nada a apontar nas regras conferidas.'}${fora ? ` Nos outros turnos há ${fora} ${fora === 1 ? 'ponto' : 'pontos'} para olhar.` : ''}</span></strong></div>`;
    }
    if (!primeiro) {
      if (temEscala() && conferenciaIncompleta()) return `<div class="state neutro" role="status"><strong><span>${esc(CONFERENCIA_INCOMPLETA)}</span></strong></div>`;
      return temEscala() ? `<div class="state" role="status"><strong>${ICONE.ok}<span>${outroMes ? `Dias de ${mesDoTrecho(trecho)}: mínimos` : 'Semana pronta. Mínimos'} cobertos e nada a apontar nas regras conferidas.</span></strong></div>`
        : `<div class="state neutro" role="status"><strong>${ICONE.escala}<span>Semana ainda não montada.</span></strong></div>`;
    }
    const mais = eMais(importantes.slice(1));
    // No celular a faixa ocupa uma linha só: o toque abre o texto inteiro e o botão.
    return `<div class="state bad ${se(s.faixaAberta, 'aberta')}" role="status"><strong>${ICONE.alerta}<span>${esc(mais ? primeiro.titulo.replace(/\.$/, '') : primeiro.titulo)}${mais ? `, ${esc(mais)}` : ''}</span></strong>
      <button type="button" class="btn icon ver-faixa" data-acao="abrir-faixa" aria-expanded="${s.faixaAberta}" aria-label="${s.faixaAberta ? 'Fechar o aviso' : 'Ver o aviso inteiro'}">${ICONE.abrir}</button>
      ${primeiro.acao && podeAcao(primeiro.acao) ? `<button type="button" class="btn main" data-acao="escaleto" data-item="${esc(primeiro.chave)}">${esc(primeiro.acao.rotulo)}</button>` : ''}</div>`;
  }

  /** Semana que atravessa o mês: diz que o resto dela está na página do outro mês, com o botão. */
  function outraPagina(c: Calculo): string {
    if (!outroMes) return '';
    const n = c.pacote && temEscala() ? verVista(c).noOutroMes : 0;
    const depois = outroMes.inicio > trecho.inicio;
    return `<div class="virada between" role="note"><span>Aqui ${trecho.de === trecho.ate ? 'está o dia' : 'estão os dias'} de <strong>${mesDoTrecho(trecho)}</strong>. A semana ${depois ? 'continua' : 'começou'} em ${mesDoTrecho(outroMes)}: horas, folgas, montar e publicar valem para ela inteira.${n ? ` <strong>Em ${mesDoTrecho(outroMes)} há ${n} ${n === 1 ? 'ponto' : 'pontos'} para olhar.</strong>` : ''}</span>
      <button type="button" class="btn" data-acao="outro-mes">Ver ${esc(nomeDoTrecho(outroMes, outroMes.inicio))}</button></div>`;
  }

  /** "Todos os turnos" e um botão para cada turno da semana, em loja com 2 turnos ou mais. */
  function seletorDeTurno(): string {
    if (!porTurno()) return '';
    const atual = turnoDaVista()?.id ?? '';
    const botao = (id: string, nome: string, dica = '') => `<button type="button" class="btn ${se(id === atual, 'main')}" aria-pressed="${id === atual}" data-acao="ver-turno" data-turno="${esc(id)}" ${dica ? `title="${esc(dica)}"` : ''} ${se(s.ocupado, 'disabled')}>${esc(nome)}</button>`;
    return `<div class="turnos" role="group" aria-label="Ver a escala por turno">${botao('', 'Todos os turnos')}${(configDaSemana()?.turnos ?? []).map(t => botao(t.id, t.nome, `${t.inicio} às ${t.fim}`)).join('')}</div>`;
  }

  /** Situação dos turnos que têm gerente de turno, no rascunho com escala. Na publicada, não há mais o que esperar. */
  const situacoes = (c: Calculo) => (s.semana?.semana?.status === 'rascunho' && temEscala() && c.pacote ? situacaoDosTurnos({
    turnos: configDaSemana()?.turnos ?? [], turnosComGerente: s.loja?.turnosComGerente, marcas: s.prontos, versaoDaSemana: s.semana.semana.versao, pessoas: c.pessoas, linhas: s.semana.linhas,
  }) : []);

  /** "T1 pronto (Ana) · T3 ainda não", com o botão para quem cuida do turno. */
  function turnosProntos(c: Calculo): string {
    const lista = situacoes(c);
    if (!lista.length) return '';
    const naVista = turnoDaVista()?.id;
    return `<div class="row prontos" role="group" aria-label="Turnos prontos">${lista.map(({ turno, situacao, marca }) => {
      const pode = editavel() && (meus()?.includes(turno.id) ?? true);
      const texto = situacao === 'pronto' ? `${turno.nome} pronto` : situacao === 'mudou' ? `${turno.nome} mudou depois de pronto` : `${turno.nome} ainda não`;
      return `<span class="tag ${situacao === 'pronto' ? 'ok' : 'warn'}" ${marca && situacao === 'pronto' ? `title="${esc(`Marcado por ${marca.porNome}`)}"` : ''}>${esc(texto)}${marca && situacao === 'pronto' ? ` · ${esc(marca.porNome.split(' ')[0] ?? '')}` : ''}</span>
        ${pode && (meus() || turno.id === naVista) ? `<button type="button" class="btn ${se(situacao !== 'pronto' && !!meus(), 'main')}" data-acao="${situacao === 'pronto' ? 'desmarcar-pronto' : 'marcar-pronto'}" data-turno="${esc(turno.id)}">${situacao === 'pronto' ? `Desmarcar ${esc(turno.nome)}` : `Marcar ${esc(turno.nome)} como pronto`}</button>` : ''}`;
    }).join('')}</div>`;
  }

  /** Marca o turno com a versão de cada linha à mostra. Com problema ou falta no turno, mostra antes: não impede. */
  function marcarPronto(turnoId: string): void {
    const c = calcular();
    const turno = configDaSemana()?.turnos.find(t => t.id === turnoId);
    if (!c || !turno || !editavel() || !(meus()?.includes(turnoId) ?? true)) return;
    const { pessoas } = pessoasNoTurno(c.pessoas, turnoId, linhaDe);
    const faltas = faltasNoTurno(c.faltas, turno, new Set(pessoas.map(p => p.setor)));
    const pontos = itensDoEscaleto(c, faltas, turno, pessoas).filter(i => i.gravidade !== 'aviso').map(tituloComNomes);
    confirmar({
      titulo: `Marcar o turno ${turno.nome} como pronto?`,
      texto: `Quem publica a semana vê que este turno está pronto. Se alguma escala dele mudar depois, a marca cai e é preciso marcar de novo.${pontos.length ? ' Antes, veja o que ainda há para olhar neste turno (não impede):' : ''}`,
      lista: pontos,
      acoes: [{
        rotulo: 'Marcar como pronto', executar: () => {
          const agora = calcular();
          const versao = s.semana?.semana?.versao;
          if (!agora || !editavel() || !versao || !s.semana) return;
          marcarTurnoPronto(org, lojaId, segunda, turnoId, { porNome: estado.membro?.nome ?? '', versaoDaSemana: versao, linhas: linhasDoTurno(agora.pessoas, turnoId, s.semana.linhas) })
            .then(() => avisar(`Turno ${turno.nome} marcado como pronto.`), (e: unknown) => avisar(mensagemDeErro(e)));
        },
      }],
    });
  }

  function cabecalho(c: Calculo | null): string {
    const sem = s.semana?.semana;
    const status = sem?.status === 'publicada' ? `<span class="tag">Publicada · versão ${sem.versao}</span>`
      : sem ? `<span class="tag neutro">Rascunho${sem.versao > 1 ? ` · versão ${sem.versao}` : ''}</span>` : '';
    const ocupado = se(s.ocupado, 'disabled');
    const turno = turnoParaMontar();
    const doTurno = c && turno ? pedidoDoTurno(c.entrada, turno.id).gravar : [];
    const rotuloDoMontar = turno ? `${doTurno.some(id => s.semana?.linhas[id]) ? 'Refazer' : 'Montar'} este turno` : temEscala() ? 'Refazer escala' : 'Montar escala';
    return `
      <div class="between">
        <div class="week">
          <button type="button" class="btn icon" aria-label="Semana anterior" data-acao="semana" data-passo="-1">${ICONE.anterior}</button>
          <h1><span class="no-pc">${esc(nomeDoTrecho(trecho, estado.hoje))}</span><span class="no-celular">${esc(trechoCurto(trecho, estado.hoje))}</span></h1>
          <button type="button" class="btn icon" aria-label="Próxima semana" data-acao="semana" data-passo="1">${ICONE.proxima}</button>
        </div>
        <div class="row tools">
          ${status}
          ${segunda !== segundaDaSemana(estado.hoje) ? '<button type="button" class="btn" data-acao="esta-semana">Esta semana</button>' : ''}
          ${c && podeMontar() && (turno ? doTurno.length : c.pessoas.length) ? `<button type="button" class="btn" data-acao="montar" ${ocupado}>${s.ocupado === 'montar' ? 'Montando...' : rotuloDoMontar}</button>` : ''}
          ${c && editavel() && daLojaInteira() && temEscala() ? `<button type="button" class="btn ${se(!c.validacao.resumo.bloqueios, 'main')}" data-acao="publicar" ${ocupado}>${s.ocupado === 'publicar' ? 'Publicando...' : 'Publicar'}</button>` : ''}
          ${publicada() && daLojaInteira() && lojaGravavel(s.loja) && !antesDaLei() ? `<button type="button" class="btn" data-acao="reabrir" ${ocupado}>Reabrir para mudar</button>` : ''}
        </div>
      </div>
      ${c?.pessoas.length ? outraPagina(c) : ''}
      ${c?.pessoas.length ? seletorDeTurno() : ''}
      ${c ? turnosProntos(c) : ''}
      ${s.loja && !lojaGravavel(s.loja) ? `<div class="alert" role="status">A assinatura desta loja está ${s.loja.assinatura.status === 'cancelada' ? 'cancelada' : 'suspensa'}: a escala fica só para consulta.</div>` : ''}
      ${publicada() && !antesDaLei() ? `<div class="good" role="status">Semana publicada. ${meus() ? 'Para mudar, peça ao supervisor ou ao dono para reabrir.' : 'Para mudar, reabra com o motivo: a versão publicada fica guardada no histórico.'}</div>` : ''}
      ${publicada() ? `<section class="card pad stack pdf" aria-labelledby="pdfTitulo" style="gap:8px">
        <div class="between"><h2 id="pdfTitulo" style="margin:0">PDF da versão ${sem?.versao ?? 1}</h2>
          <div class="row">
            <button type="button" class="btn" data-acao="pdf-baixar">Baixar PDF da loja</button>
            ${podeMexer() ? '<button type="button" class="btn go" data-acao="pdf-enviar">Enviar pelo WhatsApp</button>' : ''}
          </div></div>
        <p class="muted" style="margin:0">Para mandar a escala de uma pessoa, toque no nome dela.${podeMexer() ? ` ${esc(AVISO_DO_REGISTRO)}` : ''}</p>
        ${podeMexer() && lojaGravavel(s.loja) ? '<button type="button" class="link" style="align-self:flex-start" data-acao="pdf-gerar">O PDF não abre? Gerar de novo</button>' : ''}
      </section>` : ''}
      ${canceladas()}
      ${mudouDesdeAPublicacao().length ? `<div class="alert between" role="status"><span>Esta semana usa a configuração de quando foi publicada. A loja mudou depois.</span>
        ${c && editavel() && daLojaInteira() ? `<button type="button" class="btn clear" data-acao="atualizar-horarios" ${ocupado}>Atualizar para a configuração de hoje</button>` : ''}</div>` : ''}
      ${c && editavel() ? avisosDoCadastro(c) : ''}
      ${s.semExternas ? '<div class="alert" role="status">Não deu para buscar as horas desta equipe em outras lojas. A conferência da tela pode deixar passar algo; o servidor confere de novo ao publicar.</div>' : ''}
      ${estado.empresa?.modoEquipe === 'compartilhada' && !s.semExternas ? '<details class="nota"><summary>Equipe compartilhada: como as horas contam</summary><p class="muted">As horas e os dias em outras lojas já entram na conta. O descanso entre jornadas em lojas diferentes é conferido pelo servidor ao publicar.</p></details>' : ''}
      ${!s.semana?.pendente ? '' : navigator.onLine
    ? '<p class="muted" role="status">Salvando suas mudanças. Elas já estão guardadas neste aparelho.</p>'
    : '<div class="alert" role="status">Sem conexão com o servidor: suas mudanças estão guardadas neste aparelho e sobem quando a internet voltar.</div>'}`;
  }

  /** Lê a semana como texto para quem usa leitor de tela (os quadros são só visuais). */
  const semanaEmTexto = (dias: Celula[]) => dias.map((x, d) => {
    const t = x.tipo === 'TURNO' ? turnoPorId(x.turnoId) : undefined;
    return `${NOMES_DIAS[d] ?? ''}: ${t ? t.nome : x.tipo === 'FOLGA' ? 'folga' : x.ferias ? 'férias' : 'ausente'}`;
  }).join(', ');

  const antesEDepois = (c: Calculo | null, titulo: string, antes: Celula[], depois: Celula[]) => `
    <h3>${esc(titulo)}</h3>
    <div class="stack" style="gap:6px">
      <div class="muted">Antes</div>${quadros(c, antes)}<span class="sr">${esc(semanaEmTexto(antes))}</span>
      <div class="muted" style="margin-top:18px">Depois (as mudanças estão destacadas)</div>${quadros(c, depois, antes)}<span class="sr">${esc(semanaEmTexto(depois))}</span>
    </div>`;

  /** O Escaleto propõe a correção; só grava depois que a pessoa vê o antes e o depois e confirma. */
  async function corrigir(colab: string): Promise<void> {
    const c = calcular();
    if (!c || !podeEscalar(colab)) return;
    const r = sugerirCorrecao(c.entrada, colab);
    const nome = s.equipe?.find(x => x.id === colab)?.nome ?? 'a pessoa';
    if (!r.corrigiu) { avisar(`Não achei uma semana sem problemas para ${nome} sem mexer em dias marcados à mão. Mude um dia e tente de novo.`); return; }
    const prox = somarDias(segunda, 7);
    const atual = s.semana?.linhas[colab];
    let seguinte;
    try { seguinte = r.semanaSeguinte ? await lerLinha(org, lojaId, prox, colab) : undefined; } catch (e) { avisar(mensagemDeErro(e)); return; }
    const gravacoes = gravacoesDaCorrecao(colab, segunda, prox, atual, seguinte, r);
    // O que resolve e o que sobra saem do motor rodado com a semana corrigida (achado 4.2).
    const { resolve, sobra } = efeitoDaCorrecao(c.entrada, colab, r);
    if (!cabe(colab, r.semana) || (r.semanaSeguinte && !possoGravar(pessoaDe(colab), seguinte?.dias, gravacoes[1]?.dias ?? r.semanaSeguinte, meus()))) { avisar(DE_OUTRO_TURNO); return; }
    confirmar({
      titulo: `Corrigir a semana de ${nome}?`,
      texto: sobra.length
        ? 'Esta mudança resolve parte dos problemas, mas a semana ainda não pode ser publicada: veja o que falta abaixo. Nada é gravado antes de você confirmar.'
        : 'Esta é a mudança que o Escaleto sugere para a semana. Confira o antes e o depois: nada é gravado antes de você confirmar.',
      miolo: antesEDepois(c, nomeDaSemana(segunda, estado.hoje), linhaDe(colab), r.semana)
        + (r.semanaSeguinte ? antesEDepois(null, `Também muda a semana seguinte (${nomeDaSemana(prox, estado.hoje)})`, seguinte?.dias ?? vazia(), r.semanaSeguinte) : '')
        + (sobra.length ? `<h3>O que ainda falta</h3><ul>${sobra.map(m => `<li>${esc(m)}</li>`).join('')}</ul><p class="muted" style="margin:0">Se for o horário do turno, ${configura() ? 'ajuste em Loja' : 'peça ao dono para ajustar em Loja'}.</p>` : '')
        + (resolve.length ? '<h3>O que fica resolvido</h3>' : ''),
      lista: resolve,
      acoes: [{
        rotulo: 'Aplicar a correção', executar: async () => {
          const feito = await gravarCorrecoes(gravacoes);
          if (feito) avisar(`Semana de ${nome} corrigida${feito.seguinte ? ', e a semana seguinte também' : ''}.`);
        },
      }],
    });
  }

  /** Grava correções já confirmadas, da semana e da seguinte. `seguinte`: a semana seguinte também mudou. */
  async function gravarCorrecoes(todas: Gravacao[]): Promise<{ seguinte: boolean } | null> {
    if (!editavel() || !await prepararSemana()) return null;
    const prox = somarDias(segunda, 7);
    let gravacoes = todas;
    if (todas.some(g => g.semana === prox)) {
      try { await garantirRascunho(org, lojaId, prox); } catch (e) { avisar(`A semana seguinte não foi ajustada: ${mensagemDeErro(e)}`); gravacoes = todas.filter(g => g.semana !== prox); }
    }
    gravacoes.forEach(gravar);
    // A semana seguinte foi lida ao abrir a tela: sem isto, a conferência usaria a versão antiga dela.
    const daSeguinte = gravacoes.filter(g => g.semana === prox);
    if (daSeguinte.length && s.vizinhas) s.vizinhas = { ...s.vizinhas, linhas: new Map(s.vizinhas.linhas).set(prox, { ...s.vizinhas.linhas.get(prox), ...Object.fromEntries(daSeguinte.map(g => [g.colab, g.dias])) }) };
    s.painel = null;
    redesenhar();
    return { seguinte: daSeguinte.length > 0 };
  }

  /** O mesmo "Corrigir", para várias pessoas com o mesmo problema: uma prévia só, com a semana de cada uma. */
  async function corrigirVarias(colaboradores: string[]): Promise<void> {
    const c = calcular();
    const ids = colaboradores.filter(podeEscalar);
    if (!c || !ids.length || s.ocupado) return;
    const prox = somarDias(segunda, 7);
    const nome = (id: string) => pessoaDe(id)?.nome ?? 'Pessoa';
    const aceita = (x: CorrecaoDaPessoa) => cabe(x.colab, x.correcao.semana)
      && (!x.correcao.semanaSeguinte || possoGravar(pessoaDe(x.colab), s.vizinhas?.linhas.get(prox)?.[x.colab], x.correcao.semanaSeguinte, meus()));
    s.ocupado = 'corrigir'; redesenhar();
    let r;
    let gravacoes: Gravacao[];
    const seguintes: Record<string, Celula[]> = {};
    try {
      r = await corrigirTodas(c.entrada, ids, aceita, () => new Promise(ok => { setTimeout(ok, 0); }));
      gravacoes = (await Promise.all(r.feitas.map(async ({ colab, correcao }) => {
        const seguinte = correcao.semanaSeguinte ? await lerLinha(org, lojaId, prox, colab) : undefined;
        seguintes[colab] = seguinte?.dias ?? vazia();
        return gravacoesDaCorrecao(colab, segunda, prox, s.semana?.linhas[colab], seguinte, correcao);
      }))).flat();
    } catch (e) { avisar(mensagemDeErro(e)); return; } finally { s.ocupado = ''; redesenhar(); }
    if (calcular() !== c) { avisar('A semana mudou enquanto eu procurava, e nada foi gravado. Tente de novo.'); return; }
    const { feitas, semJeito, sobra, faltas } = r;
    if (!feitas.length) { avisar('Não achei uma semana sem problemas para essas pessoas sem mexer em dias marcados à mão. Mude um dia e tente de novo.'); return; }
    const quantas = `${feitas.length} ${feitas.length === 1 ? 'pessoa' : 'pessoas'}`;
    const mudou = (antes: Celula[], depois: Celula[]) => lista(depois.flatMap((x, d) => (x.tipo !== antes[d]?.tipo || x.turnoId !== antes[d]?.turnoId ? [NOMES_DIAS[d] ?? ''] : []))) || 'só a semana seguinte';
    const falta = explicarProblemas(sobra, Object.fromEntries((s.equipe ?? []).map(x => [x.id, x.nome])), quemLe());
    confirmar({
      titulo: `Corrigir a semana de ${quantas}?`,
      texto: 'Esta é a mudança que o Escaleto sugere para cada pessoa, já contando com as outras. Confira o antes e o depois: nada é gravado antes de você confirmar.',
      miolo: feitas.map(({ colab, correcao }) => `<details class="nota" ${se(feitas.length <= 3, 'open')}><summary>${esc(nome(colab))}: muda ${esc(mudou(linhaDe(colab), correcao.semana))} (antes e depois)</summary>
          ${antesEDepois(c, nomeDaSemana(segunda, estado.hoje), linhaDe(colab), correcao.semana)}
          ${correcao.semanaSeguinte ? antesEDepois(null, `Também muda a semana seguinte (${nomeDaSemana(prox, estado.hoje)})`, seguintes[colab] ?? vazia(), correcao.semanaSeguinte) : ''}</details>`).join('')
        + (semJeito.length ? `<div class="alert">Para ${esc(lista(semJeito.map(nome)))} não achei uma semana sem problemas sem mexer em dias marcados à mão${meus() ? ' ou em outro turno' : ''}: fica como está.</div>` : '')
        + (faltas.depois > faltas.antes ? `<div class="alert">Com esta mudança, a falta de gente nos setores passa de ${faltas.antes} para ${faltas.depois} na semana. Depois, veja quem pode cobrir.</div>` : '')
        + (falta.length ? '<h3>O que ainda falta para publicar</h3>' : ''),
      lista: falta.map(tituloComNomes),
      acoes: [{
        rotulo: `Aplicar para ${quantas}`, executar: async () => {
          const feito = await gravarCorrecoes(gravacoes);
          if (feito) avisar(`Semana de ${quantas} corrigida${feito.seguinte ? ', e a semana seguinte também' : ''}.`);
        },
      }],
    });
  }

  const tituloComNomes = (i: ItemDoEscaleto) => (i.pessoas ? `${i.titulo.replace(/\.$/, '')} (${lista(i.pessoas)})` : i.titulo);

  /** A opção do dia e o "Escalar" de quem cobre: só gravam depois que a pessoa vê o antes e o depois e confirma. */
  function confirmarAplicar(colab: string, cand: Celula[], mudanca: string): void {
    if (!podeEscalar(colab) || !cabe(colab, cand)) return;
    const nome = s.equipe?.find(x => x.id === colab)?.nome ?? 'a pessoa';
    confirmar({
      titulo: `Mudar a semana de ${nome}?`,
      texto: `${mudanca}. Nada é gravado antes de você confirmar.`,
      miolo: antesEDepois(calcular(), nomeDaSemana(segunda, estado.hoje), linhaDe(colab), cand),
      acoes: [{ rotulo: 'Aplicar a mudança', executar: () => (editavel() ? aplicar(colab, cand) : undefined) }],
    });
  }

  function publicar(): void {
    const c = calcular();
    if (!c || !editavel() || !daLojaInteira()) return;
    const bloqueios = c.validacao.problemas.filter(p => p.gravidade === 'bloqueia');
    if (bloqueios.length) {
      confirmar({
        titulo: 'Corrija antes de publicar',
        texto: `A semana tem problemas que a lei não deixa passar.${bloqueios.some(p => p.doTurno) ? ` O horário do turno está fora da lei: ${configura() ? 'ajuste o turno em Loja' : 'peça ao dono para ajustar o turno em Loja'}.` : ''}`,
        lista: explicarProblemas(bloqueios, Object.fromEntries((s.equipe ?? []).map(x => [x.id, x.nome])), quemLe()).map(tituloComNomes),
        acoes: [], cancelar: 'Entendi',
      });
      return;
    }
    // Turno com gerente e ainda sem o "pronto" é ponto de atenção: publicar continua permitido.
    const atencao = [...turnosPorMarcar(situacoes(c)), ...c.itens.filter(i => i.gravidade === 'alerta').map(tituloComNomes)];
    const rodar = async () => {
      s.ocupado = 'publicar'; redesenhar();
      try {
        await publicarSemana(org, lojaId, segunda);
        avisar(c.pacote ? `Semana publicada, com a regra de até ${formatarHoras(c.pacote.limiteSemanalMin)} por semana e ${formatarHoras(c.pacote.limiteDiarioMin)} por dia.` : 'Semana publicada.');
      } catch (e) {
        const det = detalhesDoErro<{ problemas?: ProblemaDoServidor[] }>(e);
        if (det?.problemas?.length) {
          confirmar({ titulo: 'O servidor recusou a publicação', texto: mensagemDeErro(e), lista: det.problemas.map(p => p.mensagem), acoes: [], cancelar: 'Entendi' });
        } else avisar(mensagemDeErro(e));
      }
      s.ocupado = ''; redesenhar();
    };
    confirmar({
      titulo: 'Publicar a semana?',
      texto: `${outroMes ? `Publica a semana inteira, de ${nomeDaSemana(segunda, estado.hoje)}, com os dias dos dois meses. ` : ''}${turnoDaVista() ? 'A publicação é da loja inteira, com todos os turnos. ' : ''}${textoParaPublicar({ alertas: atencao.length, semExternas: s.semExternas, foraSemHorario: conferenciaIncompleta() })}`,
      lista: atencao,
      acoes: [{ rotulo: 'Publicar', espera: 'Publicando...', executar: rodar }],
    });
  }

  /** Monta com a semana como está agora. Se algo mudar durante o cálculo, refaz: nunca grava em cima do que não viu. */
  async function montarComOsDadosDeAgora(turnoId: string): Promise<Linhas | null> {
    for (let vez = 0; vez < 4; vez++) {
      const c = calcular();
      if (!c || !editavel()) return null;
      const pedido = turnoId ? pedidoDoTurno(c.entrada, turnoId) : null;
      const nova = await montarForaDaTela(c.entrada, pedido?.opcoes ?? { manterManual: true });
      if (calcular() === c && editavel()) return pedido ? soAsLinhas(nova, pedido.gravar) : nova;
    }
    return null;
  }

  /** Monta ou refaz a loja inteira ou, com um turno escolhido, só as pessoas dele. */
  function montar(): void {
    const c = calcular();
    if (!c || !podeMontar()) return;
    const turno = turnoParaMontar();
    const rodar = async () => {
      if (!await prepararSemana()) return;
      s.ocupado = 'montar'; redesenhar();
      let nova: Linhas | null;
      try { nova = await montarComOsDadosDeAgora(turno?.id ?? ''); } catch (e) { avisar(mensagemDeErro(e)); return; } finally { s.ocupado = ''; redesenhar(); }
      if (!nova) { avisar('A semana mudou enquanto a escala era montada, e nada foi gravado. Confira e tente de novo.'); return; }
      let mudou = 0;
      let deFora = 0;
      for (const [id, dias] of Object.entries(nova)) {
        const g = linhaNova(segunda, id, dias, s.semana?.linhas[id]);
        if (JSON.stringify(g.dias) === JSON.stringify(s.semana?.linhas[id]?.dias)) continue;
        // Gerente de turno: quem tem nesta semana um dia de outro turno que a montagem trocaria fica como está.
        if (!possoGravar(pessoaDe(id), s.semana?.linhas[id]?.dias, g.dias, meus())) { deFora++; continue; }
        gravar(g);
        mudou++;
      }
      avisar(`${mudou ? `${turno ? `Turno ${turno.nome} montado` : 'Escala montada'}: ${mudou} ${mudou === 1 ? 'pessoa' : 'pessoas'}.` : `Nada mudou: ${turno ? 'o turno já estava montado' : 'a escala já estava montada'}.`}${deFora ? ` ${deFora} ${deFora === 1 ? 'pessoa ficou' : 'pessoas ficaram'} como ${deFora === 1 ? 'estava' : 'estavam'}: mudar mexeria num turno que não é seu.` : ''}`);
    };
    const jaTem = turno ? pedidoDoTurno(c.entrada, turno.id).gravar.some(id => s.semana?.linhas[id]) : temEscala();
    if (!jaTem) { void rodar(); return; }
    if (turno) {
      confirmar({
        titulo: `Refazer o turno ${turno.nome}?`,
        texto: `O sistema monta de novo só as pessoas do turno ${turno.nome}, nos dias que não foram mudados à mão. Férias, ausências e mudanças manuais ficam como estão. Quem é de outro turno não muda, nem no dia em que trabalha neste.`,
        acoes: [{ rotulo: 'Refazer este turno', executar: rodar }],
      });
      return;
    }
    confirmar({
      titulo: 'Refazer a escala da semana?',
      texto: `O sistema monta de novo os dias que não foram mudados à mão. Férias, ausências e mudanças manuais ficam como estão.${outroMes ? ` Vale para a semana inteira, ${nomeDaSemana(segunda, estado.hoje)}.` : ''}`,
      acoes: [{ rotulo: 'Refazer', executar: rodar }],
    });
  }

  function reabrir(): void {
    confirmar({
      titulo: 'Reabrir a semana para mudar?',
      texto: 'A versão publicada fica guardada no histórico. O rascunho continua com os turnos e horários de quando ela foi publicada. Depois de mudar, publique de novo.',
      campo: { rotulo: 'Motivo da mudança', dica: 'Ex.: Ana trocou a folga de quarta para quinta.', max: 500 },
      acoes: [{
        rotulo: 'Reabrir', espera: 'Reabrindo...', executar: async motivo => {
          s.ocupado = 'reabrir'; redesenhar();
          try { const r = await reabrirSemana(org, lojaId, segunda, motivo); avisar(`Semana reaberta. Agora é a versão ${r.versao}.`); } catch (e) { avisar(mensagemDeErro(e)); }
          s.ocupado = ''; redesenhar();
        },
      }],
    });
  }

  const VISTOS = 'escalafacil:cancelamentos-vistos';
  const vistos = (): string[] => { try { return JSON.parse(localStorage.getItem(VISTOS) ?? '[]') as string[]; } catch { return []; } };
  /** Aviso às duas lojas: fica até a pessoa marcar que viu (neste aparelho) ou o dia passar. */
  function canceladas(): string {
    return avisosDeCancelamento(s.daLoja, lojaId, estado.usuario?.uid ?? '', estado.hoje, vistos()).map(c => {
      const recebe = c.lojaDestino === lojaId;
      const nome = c.nome ?? 'Pessoa de outra loja';
      const onde = `${diaMes(c.dia)}${c.turno ? `, ${c.turno.nome}` : ''}`;
      const texto = !c.aprovadaPor ? `O pedido de cobertura de ${nome} em ${onde}, foi cancelado.`
        : recebe ? `Cobertura cancelada: ${nome} não vem mais em ${onde}. O dia deixou de contar no mínimo do setor.`
          : `Cobertura cancelada: ${nome} não vai mais para ${c.nomeLojaDestino ?? 'a outra loja'} em ${onde}. Confira a semana desta pessoa aqui.`;
      return `<div class="alert between" role="status"><span>${esc(texto)}${c.motivo ? `<br>Motivo: ${esc(c.motivo)}` : ''}</span>
        <span class="row">${segundaDaSemana(c.dia) !== segunda ? `<button type="button" class="btn clear" data-acao="ver-semana-da-cobertura" data-dia="${esc(c.dia)}">Ver a semana</button>` : ''}
        ${podeMexer() ? `<button type="button" class="btn clear" data-acao="cobertura-enviar" data-id="${esc(c.id)}">Enviar pelo WhatsApp</button>` : ''}
        <button type="button" class="btn clear" data-acao="cancelamento-visto" data-id="${esc(c.id)}">Entendi</button></span></div>`;
    }).join('');
  }

  /** Mostra o antes e o depois; só troca com o ok de quem pediu. */
  /** Os dois avisos do turno do cadastro: diferente do rascunho (com o botão) e turno que a semana não tem (a montagem deixa de fora). */
  function avisosDoCadastro(c: Calculo): string {
    const pessoas = (n: number) => `${n} ${n === 1 ? 'pessoa está' : 'pessoas estão'}`;
    const trocas = trocasDoCadastro(c);
    // Quem está num turno que a loja não tem não é de nenhum turno do seletor: o aviso fica em "Todos".
    const sem = turnoDaVista() ? [] : semTurnoDoCadastro(c.entrada);
    const nome = (id: string) => s.equipe?.find(x => x.id === id)?.nome ?? 'Pessoa';
    return `${trocas.length ? `<div class="alert between" role="status"><span>${pessoas(trocas.length)} num turno diferente do cadastro.</span>
        <button type="button" class="btn clear" data-acao="usar-turno-do-cadastro">Usar o turno do cadastro</button></div>` : ''}
      ${sem.length ? `<div class="alert" role="status">${pessoas(sem.length)} num turno que ${s.semana?.semana?.retrato ? 'esta semana não tem' : 'a loja não tem mais'} (${esc(lista(sem.map(nome).slice(0, 5)))}${sem.length > 5 ? ` e mais ${sem.length - 5}` : ''}): a montagem deixa de fora. Escolha o turno na Equipe${s.semana?.semana?.retrato ? ' ou atualize para a configuração de hoje' : ''}.</div>` : ''}`;
  }

  /** Troca só o turno dos dias de trabalho que ainda não passaram e não foram mudados à mão, com prévia. */
  function usarTurnoDoCadastro(): void {
    const c = calcular();
    const trocas = c ? trocasDoCadastro(c) : [];
    if (!trocas.length || !editavel()) return;
    const nome = (id: string) => s.equipe?.find(x => x.id === id)?.nome ?? 'Pessoa';
    const turno = (id: string) => turnoPorId(id)?.nome ?? 'turno que não existe mais';
    const linhasDaPrevia = trocas.map(t => `<li><strong>${esc(nome(t.colab))}</strong>: ${esc(lista(t.dias.map(d => NOMES_DIAS[d] ?? '')))}, de ${esc(lista(t.de.map(turno)))} para <strong>${esc(turno(t.para))}</strong></li>`);
    confirmar({
      titulo: 'Usar o turno do cadastro?',
      texto: 'Muda só o turno dos dias de trabalho que ainda não passaram. Folgas, ausências, férias e mudanças feitas à mão ficam como estão. Nada muda antes de você confirmar.',
      miolo: `<ul>${linhasDaPrevia.slice(0, 12).join('')}${linhasDaPrevia.length > 12 ? `<li>e mais ${linhasDaPrevia.length - 12} pessoas</li>` : ''}</ul>`,
      acoes: [{
        rotulo: 'Usar o turno do cadastro', executar: async () => {
          if (!await prepararSemana()) return;
          trocas.forEach(t => gravar(linhaNova(segunda, t.colab, t.depois, s.semana?.linhas[t.colab])));
          avisar(`Pronto: ${trocas.length} ${trocas.length === 1 ? 'pessoa no turno' : 'pessoas no turno'} do cadastro. Confira o Escaleto antes de publicar.`);
        },
      }],
      cancelar: 'Manter como está',
    });
  }

  function atualizar(): void {
    const mudou = mudouDesdeAPublicacao();
    const c = calcular();
    const nova = entradaCom(undefined);
    if (!mudou.length || !c || !nova || !editavel()) return;
    const { horas, novosBloqueios } = efeitoDaAtualizacao(c.validacao, validarSemana(nova));
    const nome = (id: string) => s.equipe?.find(x => x.id === id)?.nome ?? 'Pessoa';
    const iguais = new Map<string, string[]>();
    horas.forEach(h => { const k = `${h.antes} → ${h.depois}`; iguais.set(k, [...(iguais.get(k) ?? []), nome(h.id)]); });
    const emTurnoFora = s.config ? pessoasEmTurnoFora(linhasDaSemana(), s.config.turnos) : 0;
    confirmar({
      titulo: 'Atualizar para a configuração de hoje?',
      texto: 'As pessoas e as folgas ficam como estão. Nada muda antes de você confirmar.',
      miolo: `
        <div class="stack antes-depois">${mudou.map(m => `<div><h3>${esc(m.item)}</h3><div class="lado">
          <div><div class="muted">Antes</div>${esc(m.antes)}</div><div><div class="muted">Depois</div><strong>${esc(m.depois)}</strong></div></div></div>`).join('')}</div>
        <h3>Horas da semana</h3>
        ${iguais.size ? `<ul>${[...iguais].map(([k, quem]) => `<li>${esc(k)}: ${quem.length > 3 ? `${quem.length} pessoas` : esc(lista(quem))}</li>`).join('')}</ul>` : '<p class="text">Ninguém muda de total de horas.</p>'}
        ${emTurnoFora ? `<div class="alert">${emTurnoFora} ${emTurnoFora === 1 ? 'pessoa continua' : 'pessoas continuam'} com dias num turno que a loja não tem mais (arquivado): o atualizar não troca o turno de ninguém. Depois, use "Usar o turno do cadastro".</div>` : ''}
        ${novosBloqueios.length ? `<div class="alert"><strong>Vai ser preciso corrigir antes de publicar:</strong><ul>${novosBloqueios.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}${novosBloqueios.length > 5 ? `<li>e mais ${novosBloqueios.length - 5}</li>` : ''}</ul></div>` : ''}`,
      acoes: [{
        rotulo: 'Atualizar', espera: 'Atualizando...', executar: async () => {
          s.ocupado = 'atualizar'; redesenhar();
          try { await atualizarHorarios(org, lojaId, segunda); avisar('Pronto: esta semana agora usa a configuração de hoje. Confira e publique de novo.'); } catch (e) { avisar(mensagemDeErro(e)); }
          s.ocupado = ''; redesenhar();
        },
      }],
      cancelar: 'Manter como está',
    });
  }

  // ---------- mudanças que não entraram (conflito de versão ou perdidas sem internet) ----------
  function naoEntraram(c: Calculo): string {
    const lista = caderno.naoEntraram(estado.usuario?.uid ?? '', org, lojaId, segunda);
    if (!lista.length) return '';
    return `
      <section class="card pad stack" aria-labelledby="naoEntrouTitulo" style="border:2px solid var(--warn2)">
        <h2 id="naoEntrouTitulo">Mudanças suas que não entraram</h2>
        <p class="text">A escala acima mostra a versão que está valendo. A sua mudança ficou guardada neste aparelho: compare e, se ainda fizer sentido, refaça.</p>
        ${lista.map(g => {
          const nome = s.equipe?.find(x => x.id === g.colab)?.nome ?? 'Pessoa';
          const agora = linhaDe(g.colab);
          return `<div class="option">
            <div><strong>${esc(nome)}</strong><span class="text">${esc(g.motivo ?? '')}</span></div>
            <div class="lado">
              <div><div class="muted">A sua mudança</div>${quadros(c, g.dias, agora)}<span class="sr">${esc(semanaEmTexto(g.dias))}</span></div>
              <div><div class="muted">Como está valendo agora</div>${quadros(c, agora)}<span class="sr">${esc(semanaEmTexto(agora))}</span></div>
            </div>
            <div class="row">
              ${editavel() ? `<button type="button" class="btn main" data-acao="refazer" data-id="${esc(g.id)}">Refazer a minha</button>` : '<span class="muted">A semana não aceita mudanças agora.</span>'}
              <button type="button" class="btn bare" data-acao="descartar" data-id="${esc(g.id)}">Descartar a minha</button>
            </div>
          </div>`;
        }).join('')}
      </section>`;
  }

  function refazer(id: string): void {
    const c = calcular();
    const g = caderno.naoEntraram(estado.usuario?.uid ?? '', org, lojaId, segunda).find(x => x.id === id);
    if (!c || !g || !editavel()) return;
    const nome = s.equipe?.find(x => x.id === g.colab)?.nome ?? 'a pessoa';
    const atual = s.semana?.linhas[g.colab];
    const minha = comFerias(g.dias, feriasNaSemana(g.colab));
    if (!possoGravar(pessoaDe(g.colab), atual?.dias, g.dias, meus())) { avisar(DE_OUTRO_TURNO); return; }
    const novos = simular(c.entrada, g.colab, minha).problemasNovos.map(p => p.mensagem);
    confirmar({
      titulo: `Refazer a sua mudança na semana de ${nome}?`,
      texto: 'Ela entra por cima da versão que está valendo agora.',
      miolo: antesEDepois(c, 'Como fica', linhaDe(g.colab), minha) + (novos.length ? '<h3>Atenção: com a versão atual, isto sai da regra</h3>' : ''),
      lista: [...new Set(novos)],
      acoes: [{
        rotulo: 'Refazer', executar: async () => {
          if (!editavel() || !await prepararSemana()) return;
          // Por cima da versão atual: as ausências que a pessoa tinha marcado seguem com ela.
          gravar(linhaNova(segunda, g.colab, g.dias, atual ? { ...atual, ausencias: g.ausencias } : { dias: g.dias, ausencias: g.ausencias, versao: 0, atualizadoPor: '' }));
        },
      }],
    });
  }

  function descartar(id: string): void {
    confirmar({
      titulo: 'Descartar a sua mudança?',
      texto: 'Fica valendo a versão atual. A sua mudança sai deste aparelho.',
      acoes: [{ rotulo: 'Descartar', executar: () => caderno.retirar(id) }],
    });
  }

  const abrirPainel = (p: Painel) => { s.painel = p; redesenhar(); document.getElementById('painelTitulo')?.focus({ preventScroll: true }); };
  const falhar = (e: unknown) => { s.erro = mensagemDeErro(e); redesenhar(); };

  return {
    larga: true,
    desenhar() {
      if (s.erro) return falhou(s.erro);
      if (s.loja === null) return falhou('Loja não encontrada ou sem acesso.');
      if (s.config === null) {
        return `<div class="card pad stack blank"><h2>A loja ainda não tem horário e turnos</h2><p class="text">Configure a loja antes de montar a escala.</p>
          ${configura() ? '<button type="button" class="btn main" data-acao="ir-loja">Configurar a loja</button>' : ''}</div>`;
      }
      const c = calcular();
      if (!c) return cabecalho(null) + esqueleto('Carregando a escala...');
      if (!c.pessoas.length) {
        return `${cabecalho(c)}<div class="card blank"><span class="strip" aria-hidden="true">${[0, 0, 0, 0, 0, 1, 1].map(x => `<i class="${se(x, 'off')}"></i>`).join('')}</span>
          <h2>A escala começa pela equipe</h2><p class="text">Adicione quem trabalha na loja e a semana é montada na hora: cinco dias de trabalho, dois de folga.</p>
          ${podeMexer() ? '<button type="button" class="btn main big" data-acao="ir-equipe">Adicionar pessoas</button>' : ''}</div>`;
      }
      if (!temEscala() && somarDias(segunda, 6) < estado.hoje) {
        return `${cabecalho(c)}<div class="card blank"><h2>Sem escala registrada</h2><p class="text">Nenhuma escala foi salva para esta semana, e o sistema não inventa uma que já passou.</p>
          <button type="button" class="btn main big" data-acao="esta-semana">Ver esta semana</button></div>`;
      }
      if (!temEscala() && !s.aMao && s.ocupado !== 'montar') {
        const turno = turnoParaMontar();
        const quem = turno ? c.pessoas.filter(p => p.turnoPadrao === turno.id && !ehFolguista(p)) : c.pessoas;
        const setores = new Set(quem.map(p => p.setor)).size;
        return `${cabecalho(c)}
          ${faixa(c)}
          <div class="split">
            <div class="card blank">
              <span class="strip" aria-hidden="true">${[0, 0, 1, 0, 0, 0, 1].map(x => `<i class="${se(x, 'off')}"></i>`).join('')}</span>
              <h2>Esta semana ainda não tem escala</h2>
              <p class="text">${podeMontar() ? `O sistema monta os dias de cada pessoa seguindo as regras da loja. Depois você confere${meus() ? ' e marca o turno como pronto' : ' e publica'}.` : editavel() ? 'Escolha um turno seu no alto para montar.' : 'A escala desta semana ainda não foi montada.'}</p>
              ${podeMontar() ? `<button type="button" class="btn main big" data-acao="montar" ${se(turno && !quem.length, 'disabled')}>${turno ? 'Montar este turno' : 'Montar escala'}</button>
                <button type="button" class="link" data-acao="a-mao">Preencher à mão</button>` : ''}
              <span class="muted">${turno && !quem.length ? 'Ninguém' : `${quem.length} ${quem.length === 1 ? 'pessoa' : 'pessoas'}${turno ? '' : ` em ${setores} ${setores === 1 ? 'setor' : 'setores'}`}`}${turno ? ` no turno ${esc(turno.nome)}` : ''}</span>
            </div>
            ${painel(c)}
          </div>`;
      }
      return `${cabecalho(c)}
        ${faixa(c)}
        <div class="split">
          <div class="stack desk">${grade(c, verVista(c))}
            ${editavel() ? '<p class="legend">Toque num dia para mudar, ou no nome para ver a semana da pessoa.</p>' : ''}
            ${naoEntraram(c)}</div>
          ${diaNoCelular(c, verVista(c))}
          ${painel(c)}
        </div>`;
    },
    ligar() {
      // Montar grava uma linha por pessoa, e o banco confirma uma a uma: só redesenha se o que aparece mudou.
      const visto: Record<string, string> = {};
      const seMudou = (o: string, valor: unknown) => {
        const agora = JSON.stringify(valor);
        if (visto[o] === agora) return;
        visto[o] = agora;
        redesenharLogo();
      };
      const desligar = [
        observarLoja(org, lojaId, l => { s.loja = l; redesenhar(); }),
        observarConfig(org, lojaId, cfg => {
          s.config = cfg;
          if (cfg && !s.pacotes) lerPacotes(cfg.pacoteRegras).then(p => { s.pacotes = p; redesenhar(); }, falhar);
          redesenhar();
        }, falhar),
        // Das semanas que o motor olha em diante.
        observarFerias(org, lojaId, semanasParaLer(segunda)[0] ?? segunda, f => { s.ferias = f; redesenhar(); }, falhar),
        observarEquipe(org, lojaId, eq => { s.equipe = eq; redesenhar(); }, falhar),
        observarSemana(org, lojaId, segunda, sem => { s.semana = sem; seMudou('semana', [sem.semana, conteudo(sem.linhas), sem.pendente, sem.carregada]); }, falhar),
        observarTurnosProntos(org, lojaId, segunda, m => { s.prontos = m; redesenhar(); }),
        caderno.ouvir(() => seMudou('guardadas', caderno.naoEntraram(estado.usuario?.uid ?? '', org, lojaId, segunda))),
      ];
      if (estado.empresa?.modoEquipe === 'compartilhada') {
        desligar.push(observarQuemVem(org, lojaId, segunda, somarDias(segunda, 6), l => { s.coberturas = l; redesenhar(); }, () => avisar('Não deu para buscar quem vem de outra loja. Veja em Coberturas.')));
        const lerHoras = () => horasEmOutrasLojas(org, lojaId, segunda).then(r => { s.externas = paraHorasExternas(r.semanas); s.semExternas = false; redesenhar(); },
          () => { s.externas ??= {}; s.semExternas = true; redesenhar(); });
        void lerHoras();
        let aprovadas: string | undefined;
        desligar.push(observarDasLojas(org, [lojaId], estado.hoje, l => {
          s.daLoja = l;
          // Aprovou ou cancelou com a tela aberta: as horas da equipe em outras lojas mudaram.
          const agora = l.filter(c => c.lojaBase === lojaId && c.status === 'aprovada').map(c => c.id).sort().join();
          if (aprovadas !== undefined && agora !== aprovadas) void lerHoras();
          aprovadas = agora;
          redesenhar();
        }, () => undefined));
      } else s.externas = {};
      lerVariasSemanas(org, lojaId, semanasParaLer(segunda).filter(x => x !== segunda)).then(m => { s.vizinhas = m; redesenhar(); }, falhar);
      return () => desligar.forEach(f => f());
    },
    acoes: {
      semana: el => ir({ org, loja: lojaId, tela: 'escala', semana: (Number(el.dataset.passo) > 0 ? trechoSeguinte(trecho) : trechoAnterior(trecho)).inicio }),
      'outro-mes': () => { if (outroMes) ir({ org, loja: lojaId, tela: 'escala', semana: outroMes.inicio }); },
      'esta-semana': () => ir({ org, loja: lojaId, tela: 'escala', semana: trechoDoDia(estado.hoje).inicio }),
      'ir-equipe': () => ir({ org, loja: lojaId, tela: 'equipe' }),
      'ir-loja': () => ir({ org, loja: lojaId, tela: 'loja' }),
      'dia-celular': el => { s.diaCelular = Number(el.dataset.dia); redesenhar(); },
      'ver-turno': el => { turnoEscolhido.set(chaveDoTurno(), el.dataset.turno ?? ''); s.painel = null; redesenhar(); },
      'abrir-faixa': () => { s.faixaAberta = !s.faixaAberta; redesenhar(); },
      'a-mao': () => { s.aMao = true; redesenhar(); },
      'fechar-painel': () => { s.painel = null; redesenhar(); },
      dia: el => abrirPainel({ tipo: 'dia', colab: el.dataset.colab ?? '', dia: Number(el.dataset.dia) }),
      'setor-folguista': el => { if (s.painel?.tipo === 'dia') { s.painel = { ...s.painel, setorId: el.dataset.setor ?? '' }; redesenhar(); } },
      pessoa: el => abrirPainel({ tipo: 'pessoa', colab: el.dataset.colab ?? '' }),
      cobrir: el => {
        const f = calcular()?.faltas.find(x => x.setorId === el.dataset.setor && x.dia === Number(el.dataset.dia) && x.turnoId === (el.dataset.turno ?? ''));
        if (f) abrirPainel({ tipo: 'cobrir', falta: f });
      },
      aplicar: el => {
        const c = candidatas[Number(el.dataset.cand)];
        if (c) confirmarAplicar(el.dataset.colab ?? '', c.cand, c.mudanca);
      },
      'ferias-marcar': el => {
        const p = s.equipe?.find(x => x.id === el.dataset.colab);
        if (p && podeMarcarFerias(p.id)) abrirMarcarFerias(org, lojaId, p, s.ferias ?? [], segunda > estado.hoje ? segunda : estado.hoje);
      },
      'ferias-cancelar': el => {
        const f = s.ferias?.find(x => x.id === el.dataset.id);
        const p = s.equipe?.find(x => x.id === f?.colaboradorId);
        if (f && p && podeMarcarFerias(p.id)) abrirCancelarFerias(org, lojaId, p, f);
      },
      'marcar-pronto': el => marcarPronto(el.dataset.turno ?? ''),
      'desmarcar-pronto': el => { if (editavel()) desmarcarTurnoPronto(org, lojaId, segunda, el.dataset.turno ?? '').then(() => avisar('A marca de pronto saiu.'), (e: unknown) => avisar(mensagemDeErro(e))); },
      corrigir: el => corrigir(el.dataset.colab ?? ''),
      'pdf-baixar': el => { if (publicada()) void baixarPdf(qualPdf(el.dataset.colab)); },
      'pdf-enviar': el => { if (publicada() && podeMexer()) void enviarEscala(qualPdf(el.dataset.colab)); },
      'pdf-gerar': async () => {
        avisar('Gerando o PDF de novo...');
        try { await gerarPdf(org, lojaId, segunda); avisar('PDF pronto.'); } catch (e) { avisar(mensagemDeErro(e)); }
      },
      'cobertura-enviar': el => { const c = s.daLoja?.find(x => x.id === el.dataset.id); if (c && podeMexer()) enviarAvisoDeCobertura(org, lojaId, c); },
      copiar: async el => {
        const c = calcular();
        const p = s.equipe?.find(x => x.id === el.dataset.colab);
        if (!c || !p) return;
        await navigator.clipboard.writeText(mensagem(c, p)).then(() => avisar('Mensagem copiada.'), () => avisar('Não deu para copiar. Selecione o texto e copie.'));
      },
      escaleto: el => {
        const c = calcular();
        const a = c && [...verVista(c).itens, ...c.itens].find(i => i.chave === el.dataset.item)?.acao;
        if (!c || !a) return;
        if (a.tipo === 'corrigir') void corrigir(a.colaboradorId);
        else if (a.tipo === 'corrigir-todas') void corrigirVarias(a.colaboradores);
        else if (a.tipo === 'revisar-turnos') ir({ org, loja: lojaId, tela: 'loja' });
        else if (a.tipo === 'publicar') publicar();
        else if (a.tipo === 'montar-turno') { turnoEscolhido.set(chaveDoTurno(), a.turnoId); redesenhar(); montar(); }
        else {
          const f = c.faltas.find(x => x.setorId === a.setorId && x.dia === a.dia && x.turnoId === a.turnoId);
          if (f) abrirPainel({ tipo: 'cobrir', falta: f });
        }
      },
      'cancelamento-visto': el => {
        try { localStorage.setItem(VISTOS, JSON.stringify([...vistos(), el.dataset.id].slice(-200))); } catch { /* sem espaço no aparelho: o aviso volta na próxima vez */ }
        redesenhar();
      },
      'ver-semana-da-cobertura': el => ir({ org, loja: lojaId, tela: 'escala', semana: trechoDoDia(el.dataset.dia ?? trecho.inicio).inicio }),
      refazer: el => refazer(el.dataset.id ?? ''),
      descartar: el => descartar(el.dataset.id ?? ''),
      montar,
      publicar,
      reabrir,
      'atualizar-horarios': atualizar,
      'usar-turno-do-cadastro': usarTurnoDoCadastro,
    },
  };
}
