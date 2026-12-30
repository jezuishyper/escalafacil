// Tipos das caixas do banco (ver o mapa no CLAUDE.md). Prefixos: E = orgs/{org}, L = E/lojas/{loja}.
// Datas e horas gravadas pelo servidor são Timestamp do Firestore; aqui aparecem como `Carimbo`
// para o tipo servir tanto ao SDK do navegador quanto ao Admin SDK.

/** Timestamp do Firestore (web ou admin). */
export type Carimbo = { seconds: number; nanoseconds: number; toDate(): Date };

/** Data ISO "AAAA-MM-DD". */
export type DataIso = string;
/** Horário "HH:MM". */
export type Horario = string;

// ---------- Empresa (E) ----------
export type ModoEquipe = 'independentes' | 'compartilhada';

/** orgs/{org} — escreve: servidor. */
export type Empresa = {
  nome: string;
  cnpjRaiz: string;
  modoEquipe: ModoEquipe;
  criadaEm: Carimbo;
  /** Convites do dia (fuso de São Paulo), para o limite diário de convidarMembro (achado 6.4). */
  convitesDoDia?: { dia: DataIso; quantos: number };
};

/** orgs/{org}/consultasCpf/{uid} — escreve e lê: só o servidor. Consultas do dia (fuso de São Paulo) de quem usa conferirCpf. */
export type ConsultasDeCpf = { dia: DataIso; quantos: number };

export type Papel = 'dono' | 'supervisor' | 'gerente' | 'leitura';

/** orgs/{org}/members/{uid} — escreve: servidor. */
export type Membro = {
  /** Igual ao id do documento: permite achar as empresas da pessoa numa consulta só. */
  uid: string;
  nome: string;
  email: string;
  papel: Papel;
  /** Lojas que a pessoa vê (o dono vê todas, a lista não importa). */
  lojas: string[];
  ativo: boolean;
  /**
   * Gerente de turno: loja → turnos de que a pessoa cuida (pelo menos um). Só vale para o papel gerente. Loja fora
   * daqui (ou sem o campo) = a loja inteira, como sempre foi.
   */
  turnosPorLoja?: Record<string, string[]>;
  /**
   * Convite ainda não aceito: a pessoa não tem acesso (ativo: false) até aceitar ao entrar, com a conta
   * dela (aceitarConvite). Guarda o nome da empresa porque, antes de aceitar, ela não lê a empresa.
   */
  convitePendente?: ConvitePendente;
};

export type ConvitePendente = { nomeEmpresa: string; convidadoPor: string; em: string };

/** orgs/{org}/grupos/{grupo} — escreve: dono. */
export type Grupo = { nome: string; lojas: string[] };

/**
 * orgs/{org}/jornadas/{lojaBase}_{colab}_{semana} — horas da pessoa em outras lojas. Escreve: servidor.
 * A loja base entra na chave: o id do colaborador só é único dentro da loja (`idDaJornada` em functions/src/entrada.ts).
 */
export type Jornada = {
  colaboradorId: string;
  lojaBase: string;
  semana: DataIso;
  /** lojaId → minutos trabalhados na semana. */
  minutosPorLoja: Record<string, number>;
  /** Jornadas fora da loja base (entram no motor como horasExternas). */
  dias: { data: DataIso; lojaId: string; inicio: Horario; fim: Horario; pausaMin: number }[];
  atualizadoEm: Carimbo;
};

/**
 * O que o app recebe da função horasEmOutrasLojas: semana → pessoa → minutos e dias em OUTRAS
 * lojas. Só totais: sem loja, horário ou turno (quem vê a loja A não lê nada da B).
 */
export type HorasEmOutrasLojas = Record<DataIso, Record<string, { minutos: number; dias: { data: DataIso; minutos: number }[] }>>;

/**
 * Resposta de disponiveisParaCobrir: por loja do mesmo grupo, quem pode ser chamado para cobrir um dia. Só nome,
 * função e como a pessoa está no dia na loja dela (achado 1.1): nada de cadastro, documentos ou férias.
 */
export type LojaParaCobrir = { id: string; nome: string; pessoas: { colaboradorId: string; nome: string; funcao: string; noDia: string }[] };

export type StatusCobertura = 'pedida' | 'aprovada' | 'recusada' | 'cancelada';

/** orgs/{org}/coberturas/{id} — escreve: servidor. */
export type Cobertura = {
  colaboradorId: string;
  lojaBase: string;
  lojaDestino: string;
  dia: DataIso;
  turnoId: string;
  /** Setor da loja de destino em que a pessoa vai trabalhar: aprovada, conta no mínimo dele. Pedidos antigos não têm. */
  setor?: string;
  /** Quem vem e em que horário: a loja de destino não lê a equipe nem os dados da outra loja. */
  nome?: string;
  funcao?: string;
  nomeLojaBase?: string;
  nomeLojaDestino?: string;
  turno?: { nome: string; inicio: Horario; fim: Horario; pausaMin: number };
  status: StatusCobertura;
  pedidaPor: string;
  pedidaEm: Carimbo;
  aprovadaPor?: string;
  aprovadaEm?: Carimbo;
  canceladaPor?: string;
  canceladaEm?: Carimbo;
  /** Da recusa ou do cancelamento. */
  motivo?: string;
};

/** orgs/{org}/disponibilidade/{loja_semana} — quem tem horas livres para cobrir. Escreve: servidor. */
export type Disponibilidade = {
  lojaId: string;
  semana: DataIso;
  pessoas: { colaboradorId: string; nome: string; funcao: string; minutosLivres: number }[];
};

/** orgs/{org}/auditoria/{id} — escreve: servidor. */
export type RegistroAuditoria = {
  quem: string;
  oQue: string;
  quando: Carimbo;
  lojaId?: string;
  detalhes?: Record<string, unknown>;
};

// ---------- Loja (L) ----------
export type StatusAssinatura = 'teste' | 'ativa' | 'suspensa' | 'cancelada';

/** orgs/{org}/lojas/{loja} — escreve: servidor. */
export type Loja = {
  nome: string;
  cidade: string;
  /** Id da cidade usada nos feriados municipais. */
  cidadeId: string;
  uf: string;
  segmento: 'comercio' | 'servicos';
  cnpj: string;
  fuso: string;
  assinatura: { status: StatusAssinatura; plano: string };
  /**
   * Turnos que têm gerente de turno com acesso ativo. O servidor mantém junto com o acesso, porque só o dono lê o
   * acesso dos outros. Sem o campo = nenhum: a loja não tem "turno pronto".
   */
  turnosComGerente?: string[];
};

export type DiaFuncionamento = { dia: number; aberto: boolean; inicio: Horario; fim: Horario };
/**
 * `pausaInicio`: hora da saída para a pausa, opcional (a volta é a saída + `pausaMin`). Só para mostrar
 * (PDF, legendas, Equipe); o motor conta as horas só pela `pausaMin`.
 * `setores`: ids dos setores que trabalham no turno, opcional (sem o campo = todos; o app nunca grava a lista vazia).
 * O mínimo "por turno" do setor só é cobrado nos turnos liberados para ele; o mínimo por dia não muda.
 */
export type Turno = { id: string; nome: string; codigo: string; inicio: Horario; fim: Horario; pausaMin: number; pausaInicio?: Horario; setores?: string[]; cor?: string; base?: string };
/** Dia da semana pela sigla, de segunda (`seg`) a domingo (`dom`). */
export type DiaSigla = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';
/**
 * `minimoPorDia`: mínimo diferente em alguns dias da semana (ex.: { sab: 3, ter: 0 }); dia sem valor
 * usa o `minimo`. Sem o campo, todos os dias usam o `minimo` (como antes).
 */
export type Setor = { id: string; nome: string; minimo: number; modoMinimo: 'dia' | 'turno'; minimoPorDia?: Partial<Record<DiaSigla, number>> };
/**
 * Data especial (ex.: véspera de Natal): o mínimo de cada setor naquele dia. Setor sem valor segue a
 * regra normal (dia da semana, depois o mínimo). Não muda feriado nem horário de funcionamento.
 */
export type DataEspecial = { data: DataIso; nome: string; minimos: Record<string, number> };
export type RegraFeriado = 'CLOSED' | 'OPEN_COMP' | 'OPEN_NORMAL';
export type FeriadoDaLoja = { id: string; data: DataIso; nome: string; regra: RegraFeriado; abrangencia: 'NACIONAL' | 'ESTADUAL' | 'MUNICIPAL' };

/** orgs/{org}/lojas/{loja}/config/atual — escreve: dono. */
export type ConfigLoja = {
  dias: DiaFuncionamento[];
  turnos: Turno[];
  modo: 'unico' | 'turnos';
  setores: Setor[];
  /** Feriados da loja e a regra de cada um (fechada, aberta contando, dia normal). */
  feriados: FeriadoDaLoja[];
  turnosArquivados: Turno[];
  pacoteRegras: string;
  anteciparFase40h: boolean;
  convencao?: string;
  /** Versões anteriores de dias, turnos e modo (até a data `ate`). */
  historico: { ate: DataIso; dias: DiaFuncionamento[]; turnos: Turno[]; modo: 'unico' | 'turnos' }[];
  /** Datas com mínimos próprios por setor (até 60). Sem o campo = nenhuma. */
  datasEspeciais?: DataEspecial[];
};

export type Sexo = 'M' | 'F' | '';
/**
 * Fixa (padrão; sem o campo, é fixa): entra na montagem e em todas as regras da 5x2.
 * Folguista: autônomo, contrato por dia. Não entra na montagem; vale só o limite de horas por dia.
 * Setor e turno do cadastro são os preferidos (opcionais: vazios = qualquer um).
 */
export type TipoColaborador = 'fixa' | 'folguista';

/** orgs/{org}/lojas/{loja}/colaboradores/{colab} — escreve: dono, supervisor (menos a autorização de WhatsApp), gerente (o de turno, só as pessoas do turno dele). */
export type Colaborador = {
  nome: string;
  funcao: string;
  setor: string;
  turnoPadrao: string;
  sexo: Sexo;
  /** Autorizou receber a escala por WhatsApp. O telefone fica em Documentos (só dono e gerente leem). */
  consentimentoWhatsApp: boolean;
  ativo: boolean;
  historicoLojas: { ate: DataIso; lojaId: string }[];
  diasSeguidosAntes?: number;
  domingosSeguidosAntes?: number;
  semanaDoHistorico?: DataIso;
  tipo?: TipoColaborador;
};

/** orgs/{org}/lojas/{loja}/ferias/{id} — férias por período, os dois dias incluídos. Escreve: servidor. */
export type Ferias = { colaboradorId: string; inicio: DataIso; fim: DataIso; criadaPor: string; criadaEm: Carimbo };

/**
 * orgs/{org}/lojas/{loja}/documentos/{colab} — CPF e celular da pessoa (só números), à parte do
 * cadastro para só o dono e o gerente da loja verem. O CPF reconhece a pessoa na importação; o
 * celular é para mandar a escala pelo WhatsApp (só com a autorização registrada no cadastro).
 * CPF opcional; se vier, válido (packages/motor/src/cpf.ts; as regras do banco conferem os dígitos).
 */
export type DocumentoColaborador = { cpf?: string; telefone?: string };

/**
 * Configuração da loja como estava ao publicar. Fica dentro da semana e da publicação: mudar
 * turno, horário, mínimo ou feriado em Loja depois não mexe no que já foi publicado.
 * turnosArquivados: só os que a semana usa. historico: só as versões que tocam a semana.
 */
export type RetratoDaConfig = Pick<ConfigLoja, 'dias' | 'turnos' | 'modo' | 'setores' | 'feriados' | 'turnosArquivados' | 'anteciparFase40h' | 'historico' | 'datasEspeciais'> & {
  /** colaboradorId → dias (0 a 6) de férias na semana, como estavam ao publicar. Só enquanto está publicada. */
  ferias?: Record<string, number[]>;
};

export type StatusSemana = 'rascunho' | 'publicada';

/** orgs/{org}/lojas/{loja}/semanas/{semana} — rascunho pelo gerente; publicar só o servidor. */
export type Semana = {
  status: StatusSemana;
  versao: number;
  pacoteUsado: string;
  publicadaPor: string;
  publicadaEm?: Carimbo;
  motivoReabertura?: string;
  /** Quando e por quem o rascunho foi criado (o navegador grava, com a hora do servidor): mede o tempo até publicar. */
  criadaEm?: Carimbo;
  criadaPor?: string;
  /**
   * Configuração de quando foi publicada (escreve: servidor). Reabrir mantém, só sem as férias, que voltam
   * a ser as de agora. Some quando o gestor escolhe atualizar para a configuração de hoje.
   */
  retrato?: RetratoDaConfig;
};

export type Celula = {
  tipo: 'TURNO' | 'FOLGA' | 'AUSENCIA'; turnoId: string; manual?: boolean;
  /** Só na publicação e no motor: a linha da semana não guarda. */ ferias?: boolean;
  /** Setor em que o folguista trabalha no dia (escalado para cobrir uma falta). Sem ele, vale o setor do cadastro. */
  setorId?: string;
};

/** orgs/{org}/lojas/{loja}/semanas/{semana}/linhas/{colab} — gerente, só em rascunho. */
export type LinhaDaSemana = {
  dias: Celula[]; // 7: do primeiro ao último dia da semana (domingo a sábado; antes de 27/12/2026, segunda a domingo)
  ausencias: { dia: number; motivo: string }[];
  /** Sobe 1 a cada gravação: avisa quando outro gerente mudou antes. */
  versao: number;
  atualizadoPor: string;
};

/**
 * orgs/{org}/lojas/{loja}/semanas/{semana}/turnosProntos/{turno} — quem cuida do turno avisa que terminou.
 * Escreve: gerente (o de turno, só o dele), supervisor, dono; o servidor apaga quando as férias mudam. A marca só vale
 * enquanto a versão da semana e as linhas do turno forem as mesmas (apps/web/src/escala/turno-pronto.ts).
 */
export type TurnoPronto = {
  por: string;
  /** O supervisor não lê o acesso dos outros: o nome vai junto (as regras conferem). */
  porNome: string;
  em: Carimbo;
  versaoDaSemana: number;
  /** colaboradorId → versão da linha quando o turno foi marcado (0 = estava sem linha). */
  linhas: Record<string, number>;
};

/**
 * O que o PDF mostra além das linhas e da configuração, como estava ao publicar: o PDF nunca lê
 * o rascunho, a equipe nem a configuração de agora. Sem CPF e sem telefone.
 */
export type FolhaDaPublicacao = {
  loja: { nome: string; cidade: string; uf: string; fuso: string };
  /** Regra do pacote usado: 42h e 8h24 até 15/12/2027, 40h e 8h depois. */
  regra: { limiteSemanalMin: number; limiteDiarioMin: number; inicio: DataIso; fim?: DataIso };
  publicadaPorNome: string;
  /** Quem está nas linhas: nome, função e setor da loja. */
  pessoas: Record<string, { nome: string; funcao: string; setor: string; /** Folguista: o PDF mostra "Extra". */ folguista?: boolean }>;
  /** Motivo de cada ausência (dia 0 a 6). */
  ausencias: Record<string, { dia: number; motivo: string }[]>;
  /** Dias (0 a 6) em que a pessoa cobre outra loja do grupo. */
  emOutraLoja: Record<string, number[]>;
  /** Quem vem de outra loja cobrir (aprovadas). */
  quemVem: { nome: string; funcao: string; nomeLojaBase: string; dia: number; setor: string; turno: { nome: string; inicio: Horario; fim: Horario; pausaMin: number } }[];
};

/** PDFs de uma publicação, no Storage em orgs/{org}/lojas/{loja}/pdf/{semana}/v{versao}/. Escreve: servidor. */
export type PdfDaPublicacao = {
  status: 'pronto' | 'erro' | 'bloqueado';
  /** Caminho no Storage do PDF da loja e de cada pessoa (colaboradorId → caminho). */
  loja?: string;
  pessoas?: Record<string, string>;
  geradoEm: Carimbo;
  /** Por que não gerou (erro ou loja suspensa/cancelada). */
  mensagem?: string;
  /** Versão que substituiu esta: o PDF passa a dizer "substituída". */
  substituidaPor?: number;
};

/** orgs/{org}/lojas/{loja}/publicacoes/{id} — retrato fechado da semana. Escreve: servidor. */
export type Publicacao = {
  semana: DataIso;
  versao: number;
  linhas: Record<string, Celula[]>;
  /** Turnos, horários e feriados que valiam ao publicar. Entra no hash. */
  config?: RetratoDaConfig;
  /** Nomes, ausências, coberturas e regra para o PDF. Publicações de antes da Etapa 5 não têm. */
  folha?: FolhaDaPublicacao;
  hash: string;
  pacote: string;
  pdf?: PdfDaPublicacao;
  publicadaPor: string;
  publicadaEm: Carimbo;
  motivo?: string;
};

export type TipoDeEnvio = 'loja' | 'individual' | 'cobertura';
export type CanalDeEnvio = 'compartilhar' | 'whatsapp-web';

/**
 * orgs/{org}/lojas/{loja}/envios/{id} — registro de que alguém enviou pelo app. Não prova que a
 * mensagem chegou: só que o app abriu o envio. Escreve: servidor.
 */
/**
 * linksPdf/{id}: o que um link de PDF abre, com quem pediu (achado 1.4). O link leva só o id, assinado.
 * Só o servidor lê e grava; ao abrir, ele confere a validade e se quem pediu ainda tem acesso à loja.
 */
export type LinkDoPdf = {
  org: string;
  loja: string;
  semana: DataIso;
  versao: number;
  /** Sem ele, é o PDF da loja. */
  colaboradorId?: string;
  nomeArquivo: string;
  /** uid de quem pediu o link. */
  pedidoPor: string;
  para: 'app' | 'whatsapp';
  criadoEm: Carimbo;
  expiraEm: Carimbo;
};

export type Envio = {
  quem: string;
  quemNome: string;
  quando: Carimbo;
  tipo: TipoDeEnvio;
  canal: CanalDeEnvio;
  semana?: DataIso;
  versao?: number;
  publicacaoId?: string;
  /** No individual: de quem é a semana. */
  colaboradorId?: string;
  coberturaId?: string;
  /** Na cobertura: pedido, aprovação ou cancelamento. */
  assunto?: string;
};

/** orgs/{org}/lojas/{loja}/resumos/{semana} — escreve: servidor. */
export type Resumo = {
  semana: DataIso;
  status: StatusSemana | 'vazia';
  minutosPorColaborador: Record<string, number>;
  alertas: number;
  bloqueios: number;
  coberturas: number;
  /** Hora do banco em que a leitura do cálculo começou: gatilho de mudança anterior a ela não recalcula. */
  lidoEm: Carimbo;
  atualizadoEm: Carimbo;
};

// ---------- Caixas da plataforma ----------
/** regras/{pacote} — escreve: admin. Mesmo formato de PacoteRegras do motor, mais o nome do conjunto. */
export type DocRegras = {
  conjunto: string;
  id: string;
  versao: number;
  inicio: DataIso;
  fim?: DataIso;
  limiteSemanalMin: number;
  limiteDiarioMin: number;
  divisorSalarioHora: number;
  folgasPorSemana: number;
  maxDiasSeguidos: number;
  descansoMin: { semFolga: number; umaFolga: number; duasFolgas: number };
  domingosSeguidos: { homemComercio: number; homemServicos: number; mulher: number; naoInformado: number };
  pausa: { acimaDeMinCurta: number; pausaCurtaMin: number; acimaDeMinLonga: number; pausaLongaMin: number; pausaMaximaMin: number };
  validadoPor?: string;
};

/** convencoes/{id} — escreve: admin. */
export type Convencao = { nome: string; uf: string; ajustes: Record<string, unknown>; revisadaEm: DataIso; revisadaPor: string };

/** feriados/{cidade_ano} — escreve: admin. "nacional_2026", "sp_2026", "3550308_2026". */
export type DocFeriados = {
  abrangencia: 'NACIONAL' | 'ESTADUAL' | 'MUNICIPAL';
  ano: number;
  uf?: string;
  cidadeId?: string;
  lista: { data: DataIso; nome: string; regraPadrao: RegraFeriado }[];
};

// ---------- Assinatura da empresa (plataforma) ----------
/**
 * Situação da empresa com o EscalaFácil. Nenhum status apaga dados. Nas lojas vira:
 * teste → teste; ativa, atrasada e isenta → ativa; suspensa → suspensa (só consulta); cancelada → cancelada.
 */
export type StatusEmpresa = 'teste' | 'ativa' | 'atrasada' | 'suspensa' | 'cancelada' | 'isenta';
/** Quem mudou: o admin no painel, o Asaas (Etapa 8) ou o próprio sistema (ex.: fim do teste). */
export type OrigemDoStatus = 'admin' | 'asaas' | 'sistema';

export type MudancaDeStatus = { de: StatusEmpresa | null; para: StatusEmpresa; quando: Carimbo; quem: string; origem: OrigemDoStatus; motivo: string };

/**
 * assinaturas/{org} — plano, status e condições da empresa. Escreve: servidor. Ninguém lê pelo
 * navegador: o admin vê pelas funções do painel; as lojas recebem o status em assinatura.status.
 */
export type Assinatura = {
  status: StatusEmpresa;
  /** Id do plano na tabela de preços (functions/src/precos.json). */
  plano: string;
  entrouEm: Carimbo;
  /** Último dia do teste (status "teste"). */
  testeAte?: DataIso;
  /** Desconto em % sobre a mensalidade, até o dia `ate` (inclusive). */
  desconto?: { percentual: number; ate: DataIso; motivo: string };
  historico: MudancaDeStatus[];
  atualizadaEm: Carimbo;
  /** Etapa 8: ids do cliente e da assinatura no Asaas. */
  asaas?: { clienteId?: string; assinaturaId?: string };
};

// ---------- Painel do admin da plataforma (respostas das funções, não são caixas) ----------
// Só números agregados, status e dados da empresa e do dono: nunca nome, CPF, telefone ou escala
// de funcionário. Datas como texto ISO (o painel não lê o banco direto).

export type VisaoGeralDaPlataforma = {
  empresas: number;
  lojas: number;
  /** Colaboradores com ativo = true, somando todas as lojas. */
  pessoasAtivas: number;
  porStatus: Record<StatusEmpresa, number>;
  /** Soma das mensalidades de quem paga (ativas e atrasadas), com descontos em vigor. Em reais. */
  receitaPrevista: number;
  /** Quanto as empresas em teste pagariam, se virassem clientes hoje. */
  receitaEmTeste: number;
  /** Empresas em teste com o "teste até" no passado: o fim do teste não muda nada sozinho (achado 3.4). */
  testeVencido: number;
};

export type EmpresaNaLista = {
  org: string;
  nome: string;
  status: StatusEmpresa;
  plano: string;
  nomePlano: string;
  lojas: number;
  /** Mensalidade de agora (com desconto em vigor), em reais. */
  valor: number;
  /** ISO. */
  entrouEm: string;
  /** Último acesso do dono (ISO), se já entrou alguma vez. */
  ultimoAcessoDono?: string;
  /** Em teste, com o "teste até" no passado (achado 3.4): o painel destaca para o admin decidir. */
  testeVencido?: boolean;
};

export type FichaDaEmpresa = EmpresaNaLista & {
  cnpjRaiz: string;
  modoEquipe: ModoEquipe;
  testeAte?: DataIso;
  desconto?: { percentual: number; ate: DataIso; motivo: string; emVigor: boolean };
  dono?: { nome: string; email: string; jaEntrou: boolean };
  lojasDetalhe: { id: string; nome: string; cidade: string; uf: string; status: StatusAssinatura; faixa: string; valor: number }[];
  historico: { de: StatusEmpresa | null; para: StatusEmpresa; quando: string; origem: OrigemDoStatus; motivo: string }[];
  /** Últimas 8 semanas, da mais antiga para a mais nova (primeiro dia, em ISO). */
  uso: { semana: DataIso; publicadas: number; bloqueios: number; pdfsEnviados: number }[];
};

export type AcaoDoAdmin = 'suspender' | 'reativar' | 'cancelar' | 'isentar' | 'desconto' | 'estenderTeste' | 'trocarPlano' | 'reenviarConvite';

export type SaudeDasFuncoes = {
  /** false no emulador ou se o Monitoring não respondeu. */
  disponivel: boolean;
  mensagem?: string;
  /** Nome da função → erros registrados. */
  ultimas24h: Record<string, number>;
  ultimos7dias: Record<string, number>;
};

/** O que aconteceu com a verificação em duas etapas de um admin. */
export type EventoDaRecuperacao = 'gerou-codigos' | 'usou-codigo' | 'script';
/**
 * admins/{uid} — recuperação da verificação em duas etapas do admin da plataforma. Escreve: servidor
 * (e o script admin-recuperar.ts). Ninguém lê pelo navegador. Guarda só o hash dos códigos, nunca o código.
 */
export type RecuperacaoDoAdmin = {
  codigos: { hash: string; usadoEm?: Carimbo }[];
  geradosEm?: Carimbo;
  /** Códigos errados da conta, de qualquer origem: com 30 em menos de 1 hora, novas tentativas esperam. */
  tentativas?: { falhas: number; desde: Carimbo };
  /**
   * Códigos errados por origem (hash do IP, nunca o IP): com 5 em menos de 1 hora, só aquela origem espera.
   * Quem descobre o e-mail do admin não trava sozinho a recuperação dele (achado 6.3).
   */
  porOrigem?: Record<string, { falhas: number; desde: Carimbo }>;
  historico: { quando: Carimbo; evento: EventoDaRecuperacao; motivo?: string }[];
};
/** Resposta de adminCodigos. `codigos` só vem logo depois de gerar: eles não aparecem de novo. */
export type CodigosDeRecuperacao = { restantes: number; total: number; geradosEm?: string; codigos?: string[] };

/** webhookEvents/{id} — escreve: servidor (fase 2). */
export type EventoPagamento = { tipo: string; recebidoEm: Carimbo; processado: boolean };
