// A conferência do acompanhamento refaz a conta da lei sobre a semana publicada, sem os pontos
// cegos do servidor: quem foi desligado, id sem cadastro e marca de férias vinda da tela.
import { paraPacote, type Celula, type DadosDaLoja } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, Loja, Publicacao } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { REGRAS } from '../sementes/regras.ts';
import { conferirLei } from './lei.ts';

const SEG = '2027-01-11';
const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const FERIAS_DA_TELA: Celula = { tipo: 'AUSENCIA', turnoId: '', ferias: true };
const loja: Loja = { nome: 'Centro', cidade: 'Caruaru', cidadeId: 'caruaru', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '08:00', fim: '18:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 0, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: REGRAS[0]?.conjunto ?? '', anteciparFase40h: false, historico: [],
};
const colab = (nome: string, ativo = true): Colaborador => ({
  nome, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'm', sexo: 'M', consentimentoWhatsApp: false, ativo, historicoLojas: [], diasSeguidosAntes: 0,
});
const dados = (colaboradores: Record<string, Colaborador>, ferias: DadosDaLoja['ferias'] = []): DadosDaLoja =>
  ({ loja, config, colaboradores, pacotes: REGRAS.filter(r => r.conjunto === config.pacoteRegras).map(paraPacote), ferias });
const publicacao = (linhas: Record<string, Celula[]>): Publicacao =>
  ({ semana: SEG, versao: 1, linhas, hash: 'h', pacote: 'p', publicadaPor: 'u', publicadaEm: { seconds: 0, nanoseconds: 0 } as unknown as Publicacao['publicadaEm'] });
// A semana anterior termina em folga, para os dias seguidos começarem do zero.
const vizinhas = (linhas: Record<string, Celula[]>) => new Map([['2027-01-04', Object.fromEntries(Object.keys(linhas).map(id => [id, [T, T, T, T, T, F, F]]))]]);

describe('conferência da lei no acompanhamento', () => {
  it('5x2 certa: nenhum bloqueio', () => {
    const linhas = { ana: [T, T, T, T, T, F, F] };
    const r = conferirLei(dados({ ana: colab('Ana') }), 'l1', publicacao(linhas), vizinhas(linhas), {});
    expect(r.bloqueios).toBe(0);
    expect(r.semCadastro).toEqual([]);
  });

  it('6 dias de quem foi desligado também é conferido (o servidor só conferia quem está ativo)', () => {
    const linhas = { ana: [T, T, T, T, T, T, F] };
    const r = conferirLei(dados({ ana: colab('Ana', false) }), 'l1', publicacao(linhas), vizinhas(linhas), {});
    expect(r.bloqueios).toBeGreaterThan(0);
    expect(r.problemas[0]?.pessoa).toBe('Ana');
  });

  it('id sem cadastro com 6 dias: conferido e listado', () => {
    const linhas = { x9: [T, T, T, T, T, T, F] };
    const r = conferirLei(dados({}), 'l1', publicacao(linhas), vizinhas(linhas), {});
    expect(r.semCadastro).toEqual(['x9']);
    expect(r.bloqueios).toBeGreaterThan(0);
  });

  it('marca de férias vinda da tela, sem férias na caixa, não esconde o 6º dia', () => {
    const linhas = { ana: [T, T, T, T, T, FERIAS_DA_TELA, T] };
    const r = conferirLei(dados({ ana: colab('Ana') }), 'l1', publicacao(linhas), vizinhas(linhas), {});
    expect(r.bloqueios).toBeGreaterThan(0);
  });

  it('a mesma semana com as férias de verdade na caixa Férias passa', () => {
    const linhas = { ana: [T, T, T, T, T, FERIAS_DA_TELA, F] };
    const ferias = [{ colaboradorId: 'ana', inicio: '2027-01-16', fim: '2027-01-16' }];
    const comCaixa = conferirLei(dados({ ana: colab('Ana') }, ferias), 'l1', publicacao(linhas), vizinhas(linhas), {});
    expect(comCaixa.bloqueios).toBe(0);
  });
});
