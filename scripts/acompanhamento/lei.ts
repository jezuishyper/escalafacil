// Conferência da lei, independente do servidor: refaz a conta do motor sobre a semana PUBLICADA.
// Não confia no resumo nem nas marcas que vieram da tela:
// - confere TODAS as linhas da publicação, inclusive de quem foi desligado ou não tem cadastro;
// - tira a marca `ferias` das linhas e põe de volta só os dias que estão na caixa Férias.
// Pura: recebe os dados já lidos (o acompanhamento.ts lê o banco).
import { diasDeFerias, comFerias, paraEntrada, validarSemana, type DadosDaLoja, type HorasExternas, type Linhas } from '@escalafacil/motor';
import type { Celula, Colaborador, Publicacao, RetratoDaConfig } from '@escalafacil/tipos';

export type ProblemaDaLei = { pessoa: string; regra: string; dia: number | null; mensagem: string };
export type ConferenciaDaLei = { versao: number; bloqueios: number; problemas: ProblemaDaLei[]; semCadastro: string[] };

/** A célula sem a marca de férias que veio da tela. */
const semMarca = (c: Celula): Celula => {
  const { ferias: _ferias, ...resto } = c;
  return resto;
};
const limpar = (l: Linhas): Linhas => Object.fromEntries(Object.entries(l).map(([id, dias]) => [id, dias.map(semMarca)]));

/** Retrato sem as férias guardadas (elas vieram das marcas da tela): as férias vêm da caixa Férias. */
const semFerias = (r: RetratoDaConfig): RetratoDaConfig => {
  const { ferias: _ferias, ...resto } = r;
  return resto;
};

/**
 * @param semanas linhas da loja em cada semana lida (a da publicação é trocada pelas linhas publicadas).
 * @param retratos configuração guardada nas semanas vizinhas publicadas ou reabertas.
 */
export function conferirLei(
  dados: DadosDaLoja, lojaId: string, publicacao: Publicacao, semanas: Map<string, Linhas>, externas: HorasExternas,
  retratos: Map<string, RetratoDaConfig> = new Map(),
): ConferenciaDaLei {
  const semana = publicacao.semana;
  const publicadas = limpar(publicacao.linhas);
  const todas = new Map([...semanas].map(([s, l]) => [s, s === semana ? publicadas : limpar(l)]));
  const retratosLimpos = new Map([...retratos].map(([s, r]) => [s, semFerias(r)]));
  if (publicacao.config) retratosLimpos.set(semana, semFerias(publicacao.config));

  // Toda pessoa com linha publicada entra na conta, ativa ou não. Sem cadastro: o turno e o setor
  // da loja e o sexo em branco (o motor usa a regra mais protetora).
  const config = publicacao.config ? { ...dados.config, ...publicacao.config } : dados.config;
  const setor = config.setores[0]?.id ?? '';
  const turno = config.turnos[0]?.id ?? '';
  const semCadastro: string[] = [];
  const colaboradores: Record<string, Colaborador> = {};
  for (const id of Object.keys(publicadas)) {
    const c = dados.colaboradores[id];
    if (!c) semCadastro.push(id);
    colaboradores[id] = c
      ? { ...c, ativo: true }
      : { nome: id, funcao: '', setor, turnoPadrao: turno, sexo: '', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] };
  }

  const entrada = paraEntrada({ ...dados, colaboradores }, lojaId, semana, semana, todas, externas, retratosLimpos);
  // Garantia extra, sem depender de como a ponte trata férias: a semana publicada recebe só as férias da caixa.
  const periodos: Record<string, { inicio: string; fim: string }[]> = {};
  (dados.ferias ?? []).forEach(f => (periodos[f.colaboradorId] ??= []).push({ inicio: f.inicio, fim: f.fim }));
  entrada.semana = Object.fromEntries(Object.entries(publicadas).map(([id, dias]) => [id, comFerias(dias, diasDeFerias(periodos[id], semana))]));

  const saida = validarSemana(entrada);
  const nome = (id: string) => colaboradores[id]?.nome ?? id;
  const problemas = saida.problemas
    .filter(p => p.gravidade === 'bloqueia')
    .map(p => ({ pessoa: nome(p.colaboradorId), regra: p.regra, dia: p.dia, mensagem: p.mensagem }));
  return { versao: publicacao.versao, bloqueios: problemas.length, problemas, semCadastro };
}
