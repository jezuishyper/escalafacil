// Ponte banco → motor: o servidor e o app montam a mesma entrada a partir das caixas.
import type { Colaborador, ConfigLoja, DocRegras, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { configComRetrato, diasDaSemana, faltasDaSemana, paraEntrada, paraPacote, retratoDaConfig, semanasParaLer, temPacote, validarSemana, type Celula } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const loja: Loja = { nome: 'Centro', cidade: 'Campinas', cidadeId: 'campinas', uf: 'SP', segmento: 'comercio', cnpj: '', fuso: 'America/Sao_Paulo', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '08:00', fim: '18:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '08:00', fim: '16:20', pausaMin: 60 }],
  modo: 'unico', setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia' }],
  feriados: [{ id: 'n', data: '2027-01-01', nome: 'Confraternização', abrangencia: 'NACIONAL', regra: 'CLOSED' }],
  turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const colab = (nome: string, ativo = true): Colaborador => ({
  nome, funcao: 'Caixa', setor: 'geral', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo, historicoLojas: [], diasSeguidosAntes: 2,
});

describe('ponte banco → motor', () => {
  it('lê 8 semanas para trás e 3 para frente', () => {
    const s = semanasParaLer('2027-01-11');
    expect(s).toHaveLength(12);
    expect(s[0]).toBe('2026-11-16');
    expect(s[8]).toBe('2027-01-11');
    expect(s[11]).toBe('2027-02-01');
  });

  it('semana inteira antes da vigência não tem pacote; a semana em que a lei começa já tem', () => {
    // Nos testes a fase 1 começa em 2000; na caixa Regras, em 16/12/2026.
    const fase1 = { ...PACOTE_FASE1, inicio: '2026-12-16' };
    expect(temPacote([fase1], '2026-12-07')).toBe(false);
    expect(temPacote([fase1], '2026-12-14')).toBe(true);
    expect(temPacote([fase1], '2027-01-04')).toBe(true);
  });

  it('cobertura: só a aprovada, para esta loja, nesta semana e com setor vira gente no mínimo', () => {
    const c = { lojaDestino: 'l1', dia: '2027-01-12', turnoId: 'm', setor: 'geral', status: 'aprovada' as const };
    const { setor: _setor, ...semSetor } = c;
    const coberturas = [c, { ...c, status: 'pedida' as const }, { ...c, status: 'cancelada' as const }, { ...c, lojaDestino: 'l2' }, { ...c, dia: '2027-01-18' }, semSetor];
    const e = paraEntrada({ loja, config, colaboradores: {}, pacotes: [PACOTE_FASE1], coberturas }, 'l1', '2027-01-11', '2027-01-11', new Map(), {});
    expect(e.quemVem).toEqual([{ dia: 1, turnoId: 'm', setorId: 'geral' }]);
  });

  it('pacote da caixa Regras perde só os campos do banco', () => {
    const doc: DocRegras = { ...PACOTE_FASE1, conjunto: '2026-12', validadoPor: 'advogado' };
    expect(paraPacote(doc)).toEqual(PACOTE_FASE1);
  });

  it('monta a entrada: só colaboradores ativos, semanas vizinhas no lugar e feriados da loja', () => {
    const semanas = new Map([['2027-01-04', { ana: [T, T, T, T, T, F, F] }], ['2026-12-28', { ana: [F, T, T, T, T, T, F] }]]);
    const e = paraEntrada({ loja, config, colaboradores: { ana: colab('Ana'), bia: colab('Bia', false) }, pacotes: [PACOTE_FASE1] },
      'l1', '2027-01-04', '2027-01-04', semanas, {});
    expect(e.colaboradores.map(c => c.id)).toEqual(['ana']);
    expect(e.colaboradores[0]).toMatchObject({ setorId: 'geral', turnoPadraoId: 'm', diasSeguidosAntes: 2 });
    expect(e.semanaAnterior.ana?.[1]).toEqual(T);
    expect(e.maisSemanasAnteriores).toHaveLength(7);
    expect(e.maisSemanasSeguintes).toHaveLength(2);
    expect(e.feriados[0]?.regra).toBe('CLOSED');
    expect(validarSemana(e).problemas).toEqual([]);
  });

  it('mínimos do dia: a entrada leva as datas especiais e o mínimo por dia da semana; sem eles, nada muda', () => {
    // Ana todos os dias abertos (a conferência das faltas não olha a 5x2).
    const semanas = new Map([['2027-01-04', { ana: [T, T, T, T, T, T, F] }]]);
    const ler = (c: ConfigLoja) => paraEntrada({ loja, config: c, colaboradores: { ana: colab('Ana') }, pacotes: [PACOTE_FASE1] }, 'l1', '2027-01-04', '2027-01-04', semanas, {});
    expect(ler(config).loja).not.toHaveProperty('datasEspeciais');
    expect(faltasDaSemana(ler(config))).toEqual([]);
    const com: ConfigLoja = {
      ...config,
      setores: [{ id: 'geral', nome: 'Geral', minimo: 1, modoMinimo: 'dia', minimoPorDia: { seg: 2 } }],
      datasEspeciais: [{ data: '2027-01-05', nome: 'Inventário', minimos: { geral: 3 } }],
    };
    expect(faltasDaSemana(ler(com))).toEqual([
      { setorId: 'geral', dia: 0, falta: 1, turnoId: '' },
      { setorId: 'geral', dia: 1, falta: 2, turnoId: '' },
    ]);
  });

  it('retrato da semana publicada: só as datas especiais da semana; loja sem o campo, retrato como antes', () => {
    const linhas = { ana: [T, T, T, T, T, F, F] };
    expect(retratoDaConfig(config, '2027-01-04', linhas)).not.toHaveProperty('datasEspeciais');
    const datas = [{ data: '2027-01-03', nome: 'Antes', minimos: {} }, { data: '2027-01-08', nome: 'Na semana', minimos: { geral: 2 } }, { data: '2027-01-11', nome: 'Depois', minimos: {} }];
    expect(retratoDaConfig({ ...config, datasEspeciais: datas }, '2027-01-04', linhas).datasEspeciais).toEqual([datas[1]]);
  });

  it('semana com retrato fica com as datas especiais guardadas nele: retrato sem o campo = nenhuma (e não as de hoje)', () => {
    const semanas = new Map([['2027-01-04', { ana: [T, T, T, T, T, T, F] }]]);
    const hoje: ConfigLoja = { ...config, datasEspeciais: [{ data: '2027-01-05', nome: 'Inventário', minimos: { geral: 3 } }] };
    const ler = (retrato?: ReturnType<typeof retratoDaConfig>) => paraEntrada({ loja, config: hoje, colaboradores: { ana: colab('Ana') }, pacotes: [PACOTE_FASE1] },
      'l1', '2027-01-04', '2027-01-04', semanas, {}, retrato ? new Map([['2027-01-04', retrato]]) : new Map());
    // Sem retrato (rascunho): vale a data de hoje.
    expect(diasDaSemana(ler())[1]).toMatchObject({ dataEspecial: 'Inventário', minimos: { geral: 3 } });
    expect(faltasDaSemana(ler())).toHaveLength(1);
    // Publicada quando a loja não tinha datas especiais (ou antes da 7.5): nenhuma, nem na tela nem nas faltas.
    const antigo = retratoDaConfig(config, '2027-01-04', semanas.get('2027-01-04') ?? {});
    expect(antigo).not.toHaveProperty('datasEspeciais');
    expect(ler(antigo).loja).not.toHaveProperty('datasEspeciais');
    expect(diasDaSemana(ler(antigo))[1]).toMatchObject({ dataEspecial: '', minimos: { geral: 1 } });
    expect(faltasDaSemana(ler(antigo))).toEqual([]);
    // Publicada com uma data guardada: vale a guardada, mesmo que a de hoje tenha mudado.
    const guardado = { ...antigo, datasEspeciais: [{ data: '2027-01-05', nome: 'Balanço', minimos: { geral: 2 } }] };
    expect(diasDaSemana(ler(guardado))[1]).toMatchObject({ dataEspecial: 'Balanço', minimos: { geral: 2 } });
    // A junção em si: sem retrato, a configuração de hoje como está.
    expect(configComRetrato(hoje, undefined)).toBe(hoje);
    expect(configComRetrato(hoje, antigo)).not.toHaveProperty('datasEspeciais');
  });
});
