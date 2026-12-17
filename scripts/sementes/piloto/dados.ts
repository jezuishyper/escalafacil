// Semente do piloto, para o emulador e o escalafacil-dev: dados inventados de uma empresa do tamanho do piloto.
// Aqui ficam só os dados (função pura, sempre o mesmo resultado); quem grava é carregar.ts.
// Nomes fictícios e CPFs inválidos de propósito (dígito verificador errado): nada aqui é de gente real.
import type { Colaborador, ConfigLoja, DiaFuncionamento, FeriadoDaLoja, Grupo, Loja, Papel, Setor, Turno } from '../../../packages/tipos/src/index.ts';

export const ORG = 'piloto';
/** Só vale no emulador. No escalafacil-dev, carregar.ts sorteia uma senha por conta. */
export const SENHA_DO_EMULADOR = 'emulador123';
/** A semente usa esta data como "hoje", para dar sempre o mesmo resultado. */
export const HOJE = '2026-12-16';

/** Antes da lei da 5x2 (16/12/2026): semanas com turno de 8h48, 44h. */
export const SEMANAS_ANTES = ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'];
/** Semana em que a lei começa (quarta, 16/12) e as seguintes. */
export const SEMANA_ATUAL = '2026-12-14';
export const SEMANAS_DEPOIS = ['2026-12-21', '2026-12-28'];

type Tipo = 'supermercado' | 'delicatessen';
type DefLoja = { id: string; nome: string; cidade: string; tipo: Tipo; pessoas: number; domingo: boolean; turnoAntigo?: boolean };

export const LOJAS: DefLoja[] = [
  { id: 'caruaru-centro', nome: 'Supermercado Centro', cidade: 'Caruaru', tipo: 'supermercado', pessoas: 62, domingo: true },
  { id: 'caruaru-boa-vista', nome: 'Supermercado Boa Vista', cidade: 'Caruaru', tipo: 'supermercado', pessoas: 54, domingo: true },
  { id: 'caruaru-salgado', nome: 'Supermercado Salgado', cidade: 'Caruaru', tipo: 'supermercado', pessoas: 50, domingo: true },
  { id: 'gravata-matriz', nome: 'Supermercado Matriz', cidade: 'Gravatá', tipo: 'supermercado', pessoas: 46, domingo: true },
  // Ainda com o turno de 8h48 (44h): serve para ver o sistema cobrar o ajuste para 42h.
  { id: 'gravata-prado', nome: 'Supermercado Prado', cidade: 'Gravatá', tipo: 'supermercado', pessoas: 42, domingo: false, turnoAntigo: true },
  { id: 'caruaru-delicatessen', nome: 'Delicatessen Caruaru', cidade: 'Caruaru', tipo: 'delicatessen', pessoas: 24, domingo: true },
  { id: 'gravata-delicatessen', nome: 'Delicatessen Gravatá', cidade: 'Gravatá', tipo: 'delicatessen', pessoas: 22, domingo: true },
];

/** As duas lojas que dividem a equipe. As outras não estão em grupo: ninguém cobre nelas. */
export const GRUPO: Grupo & { id: string } = { id: 'caruaru', nome: 'Centro e Boa Vista', lojas: ['caruaru-centro', 'caruaru-boa-vista'] };

// ---------- turnos ----------
const CORTE = SEMANA_ATUAL;
const turnosDe = (tipo: Tipo): { novos: Turno[]; antigos: Turno[] } => {
  const s = tipo === 'supermercado';
  return {
    // 8h24 por dia, 42h na semana.
    novos: [
      { id: 'abertura', nome: 'Abertura', codigo: 'A', inicio: s ? '07:00' : '06:00', fim: s ? '16:24' : '15:24', pausaMin: 60 },
      { id: 'fechamento', nome: 'Fechamento', codigo: 'F', inicio: s ? '11:36' : '10:36', fim: s ? '21:00' : '20:00', pausaMin: 60 },
    ],
    // 8h48 por dia, 44h na semana: como era antes da lei.
    antigos: [
      { id: 'abertura-44h', nome: 'Abertura (44h)', codigo: 'A', inicio: s ? '07:00' : '06:00', fim: s ? '16:48' : '15:48', pausaMin: 60, base: 'abertura' },
      { id: 'fechamento-44h', nome: 'Fechamento (44h)', codigo: 'F', inicio: s ? '11:12' : '10:12', fim: s ? '21:00' : '20:00', pausaMin: 60, base: 'fechamento' },
    ],
  };
};

type DefSetor = { id: string; nome: string; peso: number; funcoes: string[] };
const SETORES: Record<Tipo, DefSetor[]> = {
  supermercado: [
    { id: 'caixa', nome: 'Frente de caixa', peso: 32, funcoes: ['Operador de caixa', 'Operador de caixa', 'Operador de caixa', 'Fiscal de caixa', 'Empacotador'] },
    { id: 'reposicao', nome: 'Reposição', peso: 22, funcoes: ['Repositor', 'Repositor', 'Conferente'] },
    { id: 'acougue', nome: 'Açougue', peso: 12, funcoes: ['Açougueiro', 'Auxiliar de açougue'] },
    { id: 'padaria', nome: 'Padaria', peso: 12, funcoes: ['Padeiro', 'Atendente de padaria'] },
    { id: 'hortifruti', nome: 'Hortifrúti', peso: 11, funcoes: ['Atendente de hortifrúti'] },
    { id: 'limpeza', nome: 'Limpeza', peso: 11, funcoes: ['Auxiliar de limpeza'] },
  ],
  delicatessen: [
    { id: 'atendimento', nome: 'Atendimento', peso: 45, funcoes: ['Atendente', 'Balconista'] },
    { id: 'producao', nome: 'Produção', peso: 30, funcoes: ['Confeiteiro', 'Auxiliar de cozinha'] },
    { id: 'caixa', nome: 'Caixa', peso: 25, funcoes: ['Operador de caixa'] },
  ],
};

/** Divide as pessoas entre os setores pelo peso, sempre em número par (metade em cada turno). */
function dividir(total: number, setores: DefSetor[]): number[] {
  const n = setores.map(s => Math.max(6, 2 * Math.round(total * s.peso / 200)));
  for (let i = 0; i < setores.length && n.reduce((a, b) => a + b, 0) !== total; i++) {
    if (i === 0) n[0] = (n[0] ?? 0) + total - n.reduce((a, b) => a + b, 0);
  }
  return n;
}

// ---------- pessoas ----------
const FEMININOS = ['Adriana', 'Alice', 'Amanda', 'Beatriz', 'Bruna', 'Camila', 'Carla', 'Célia', 'Daniela', 'Débora', 'Elaine', 'Fabiana', 'Fernanda', 'Gabriela', 'Helena', 'Isabela', 'Jaqueline', 'Joana', 'Juliana', 'Larissa', 'Letícia', 'Lúcia', 'Marina', 'Natália', 'Patrícia', 'Rafaela', 'Renata', 'Simone', 'Tatiane', 'Vanessa'];
const MASCULINOS = ['Adriano', 'Alexandre', 'André', 'Bruno', 'Caio', 'Carlos', 'Cícero', 'Daniel', 'Diego', 'Eduardo', 'Emerson', 'Fábio', 'Felipe', 'Gilberto', 'Gustavo', 'Heitor', 'Igor', 'Jonas', 'Leandro', 'Lucas', 'Marcelo', 'Mateus', 'Nelson', 'Otávio', 'Paulo', 'Rafael', 'Ricardo', 'Samuel', 'Tiago', 'Vítor'];
const SOBRENOMES = ['Almeida', 'Araújo', 'Barbosa', 'Barros', 'Batista', 'Cabral', 'Campos', 'Cavalcanti', 'Correia', 'Duarte', 'Farias', 'Ferraz', 'Gomes', 'Leal', 'Lins', 'Macedo', 'Melo', 'Monteiro', 'Moura', 'Nogueira', 'Pacheco', 'Queiroz', 'Ramos', 'Siqueira', 'Tavares', 'Teixeira', 'Torres', 'Valença', 'Vasconcelos', 'Xavier', 'Ypiranga'];

const digito = (cpf: string, n: number): number => {
  let soma = 0;
  for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
  const r = (soma * 10) % 11;
  return r === 10 ? 0 : r;
};
/** 11 números com o último dígito verificador errado: nunca é o CPF de alguém. */
export function cpfInvalido(n: number): string {
  const base = String(900_000_000 + n * 7919).slice(0, 9);
  const d1 = digito(base, 9);
  const d2 = digito(`${base}${d1}`, 10);
  return `${base}${d1}${(d2 + 1) % 10}`;
}

/** cpf e telefone vão para a caixa Documentos (só dono e gerente leem). */
export type PessoaDoPiloto = { id: string; dados: Colaborador; cpf: string; telefone: string };
export type LojaDoPiloto = { id: string; def: DefLoja; loja: Loja; config: ConfigLoja; configAntes: ConfigLoja; pessoas: PessoaDoPiloto[] };

/** Loja, configuração e equipe de cada uma das 7 lojas. `feriados` são os nacionais da semente de feriados. */
export function gerarLojas(feriados: FeriadoDaLoja[]): LojaDoPiloto[] {
  let contador = 0;
  return LOJAS.map((def, iLoja) => {
    const { novos, antigos } = turnosDe(def.tipo);
    const [abre, fecha] = def.tipo === 'supermercado' ? ['07:00', '21:00'] : ['06:00', '20:00'];
    const dias: DiaFuncionamento[] = [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6 || def.domingo, inicio: abre, fim: fecha }));
    const defs = SETORES[def.tipo];
    const tamanhos = dividir(def.pessoas, defs);
    const setores: Setor[] = defs.map((s, i) => ({
      id: s.id, nome: s.nome, modoMinimo: 'turno',
      // Cerca de 1/3 de cada turno: cobre as folgas e o rodízio de domingo.
      minimo: Math.max(1, Math.floor((tamanhos[i] ?? 0) / 2 / 3)),
    }));
    const comum = { dias, modo: 'turnos' as const, setores, feriados, pacoteRegras: '2026-12', anteciparFase40h: false };
    const configAntes: ConfigLoja = { ...comum, turnos: antigos, turnosArquivados: [], historico: [] };
    const config: ConfigLoja = def.turnoAntigo ? configAntes
      : { ...comum, turnos: novos, turnosArquivados: antigos, historico: [{ ate: CORTE, dias, turnos: antigos, modo: 'turnos' }] };

    const pessoas = defs.flatMap((s, iSetor) => Array.from({ length: tamanhos[iSetor] ?? 0 }, (_, k): PessoaDoPiloto => {
      const n = contador++;
      const mulher = (n * 7 + iSetor) % 10 < 5;
      const nomes = mulher ? FEMININOS : MASCULINOS;
      const nome = `${nomes[n % 30]} ${SOBRENOMES[(n * 11 + Math.floor(n / 30)) % 31]} ${SOBRENOMES[(n * 17 + 5 + Math.floor(n / 31)) % 31]}`;
      const turno = config.turnos[k % 2];
      const comTelefone = n % 4 !== 0;
      return {
        id: `p${String(n + 1).padStart(3, '0')}`,
        cpf: cpfInvalido(n + 1),
        // Número que não existe (0000): nenhuma mensagem chega a ninguém.
        telefone: comTelefone ? `8190000${String(n + 1).padStart(4, '0')}` : '',
        dados: {
          nome, funcao: s.funcoes[k % s.funcoes.length] ?? '', setor: s.id, turnoPadrao: turno?.id ?? '',
          // 1 em cada 25 sem o sexo informado: vale a regra mais protetora do domingo.
          sexo: n % 25 === 24 ? '' : mulher ? 'F' : 'M',
          consentimentoWhatsApp: comTelefone && n % 3 !== 0,
          ativo: true, historicoLojas: [],
        },
      };
    }));
    const loja: Loja = {
      nome: def.nome, cidade: def.cidade, cidadeId: def.cidade.toLowerCase(), uf: 'PE', segmento: 'comercio',
      cnpj: `0000000000${String(iLoja + 1).padStart(2, '0')}00`, fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' },
    };
    return { id: def.id, def, loja, config, configAntes, pessoas };
  });
}

// ---------- logins ----------
export type LoginDoPiloto = { uid: string; email: string; nome: string; papel: Papel; lojas: string[] };
/** 1 dono e 2 logins por loja (gerente e supervisor). */
export const LOGINS: LoginDoPiloto[] = [
  { uid: 'dono', email: 'dono@piloto.test', nome: 'Dono do Piloto', papel: 'dono', lojas: [] },
  ...LOJAS.flatMap((l): LoginDoPiloto[] => [
    { uid: `gerente-${l.id}`, email: `gerente.${l.id}@piloto.test`, nome: `Gerente ${l.nome}`, papel: 'gerente', lojas: [l.id] },
    {
      uid: `supervisor-${l.id}`, email: `supervisor.${l.id}@piloto.test`, nome: `Supervisor ${l.nome}`, papel: 'supervisor',
      // Para aprovar cobertura, o supervisor precisa ver as duas lojas do grupo.
      lojas: GRUPO.lojas.includes(l.id) ? GRUPO.lojas : [l.id],
    },
  ]),
];

// ---------- ausências ----------
/** Em cada loja, uma pessoa (pelo índice) de férias por 28 dias, atravessando várias semanas. */
export const FERIAS = { indice: 5, inicio: SEMANA_ATUAL, fim: '2027-01-10' };
export type Marcacao = { semana: string; indice: number; motivo: 'Atestado' | 'Folga'; dias: number[] };
/** Em cada loja: quem (posição na equipe), quando e por quê. "Folga" é folga marcada à mão, não ausência. */
export const MARCACOES: Marcacao[] = [
  { semana: '2026-12-07', indice: 3, motivo: 'Atestado', dias: [1, 2] },
  { semana: SEMANA_ATUAL, indice: 8, motivo: 'Atestado', dias: [2, 3, 4] },
  { semana: SEMANA_ATUAL, indice: 10, motivo: 'Folga', dias: [5] },
  { semana: '2026-12-21', indice: 13, motivo: 'Atestado', dias: [0] },
  { semana: '2026-12-21', indice: 11, motivo: 'Folga', dias: [2] },
];
