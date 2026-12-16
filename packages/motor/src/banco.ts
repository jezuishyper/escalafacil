// Ponte entre as caixas do banco (@escalafacil/tipos) e a entrada do motor.
// Usada pelo servidor (publicar, coberturas, resumo) e pelo app (Escaleto), para os dois
// verem exatamente os mesmos problemas. Pura: recebe os dados já lidos.
import type { Colaborador as ColaboradorDoBanco, ConfigLoja as ConfigDoBanco, DocRegras, Loja } from '@escalafacil/tipos';
import { somarDias } from './datas.js';
import type { PacoteRegras } from './pacote.js';
import type { EntradaMotor, HorasExternas, Linhas } from './tipos.js';

/** Semanas lidas para trás (domingos e dias seguidos) e para frente (sequência que continua). */
export const SEMANAS_ANTES = 8;
export const SEMANAS_DEPOIS = 3;

export type DadosDaLoja = {
  loja: Loja;
  config: ConfigDoBanco;
  colaboradores: Record<string, ColaboradorDoBanco>;
  pacotes: PacoteRegras[];
};

/** As segundas-feiras que o motor precisa ler em volta da semana, da mais antiga à mais nova. */
export function semanasParaLer(semana: string): string[] {
  return Array.from({ length: SEMANAS_ANTES + 1 + SEMANAS_DEPOIS }, (_, i) => somarDias(semana, 7 * (i - SEMANAS_ANTES)));
}

/** Documento da caixa Regras → pacote do motor. */
export function paraPacote(r: DocRegras): PacoteRegras {
  const { conjunto: _conjunto, validadoPor: _validadoPor, ...pacote } = r;
  return pacote;
}

/** Converte os dados do banco na entrada do motor. */
export function paraEntrada(dados: DadosDaLoja, lojaId: string, semana: string, hoje: string, semanas: Map<string, Linhas>, externas: HorasExternas): EntradaMotor {
  const { loja, config, colaboradores, pacotes } = dados;
  const em = (n: number) => semanas.get(somarDias(semana, 7 * n)) ?? {};
  return {
    segunda: semana,
    hoje,
    pacotes,
    loja: {
      id: lojaId,
      cidadeId: loja.cidadeId,
      segmento: loja.segmento,
      dias: config.dias,
      turnos: config.turnos,
      modo: config.modo,
      setores: config.setores,
      turnosArquivados: config.turnosArquivados ?? [],
      versoes: (config.historico ?? []).map(v => ({ ate: v.ate, dias: v.dias, turnos: v.turnos, modo: v.modo })),
      anteciparFase40h: !!config.anteciparFase40h,
    },
    // Os feriados da configuração já são os da loja, com a regra escolhida para cada um.
    feriados: (config.feriados ?? []).map(f => ({ id: f.id, data: f.data, nome: f.nome, abrangencia: f.abrangencia, regra: f.regra })),
    colaboradores: Object.entries(colaboradores).filter(([, c]) => c.ativo).map(([id, c]) => ({
      id, nome: c.nome, setorId: c.setor, turnoPadraoId: c.turnoPadrao, sexo: c.sexo,
      ...(c.diasSeguidosAntes !== undefined ? { diasSeguidosAntes: c.diasSeguidosAntes } : {}),
      ...(c.domingosSeguidosAntes !== undefined ? { domingosSeguidosAntes: c.domingosSeguidosAntes } : {}),
      ...(c.semanaDoHistorico ? { semanaDoHistorico: c.semanaDoHistorico } : {}),
    })),
    semanaAnterior: em(-1),
    semana: em(0),
    semanaSeguinte: em(1),
    maisSemanasAnteriores: Array.from({ length: SEMANAS_ANTES - 1 }, (_, i) => em(-2 - i)),
    maisSemanasSeguintes: Array.from({ length: SEMANAS_DEPOIS - 1 }, (_, i) => em(2 + i)),
    horasExternas: externas,
  };
}
