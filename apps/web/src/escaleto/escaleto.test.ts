// Escaleto: explica os problemas do motor e avisa o que vem pela frente.
import { diasDaSemana, faltasDaSemana, paraEntrada, validarSemana, type Celula, type EntradaMotor, type PacoteRegras } from '@escalafacil/motor';
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { avisosDaSemana, eMais, explicarFaltas, explicarProblemas, explicarTurnosSemEscala, textoParaPublicar, type ItemDoEscaleto } from './escaleto.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15', limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210,
  folgasPorSemana: 2, maxDiasSeguidos: 6, descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};
const entrada = (semana: Record<string, Celula[]>, turnoFim = '15:20', hoje = '2027-01-04'): EntradaMotor => ({
  segunda: '2027-01-04', hoje, pacotes: [PACOTE],
  loja: {
    id: 'l', cidadeId: 'campinas', segmento: 'comercio', modo: 'unico',
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
    turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: turnoFim, pausaMin: 60 }],
    setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }],
  },
  feriados: [{ id: 'f', data: '2027-01-08', nome: 'Aniversário da cidade', abrangencia: 'MUNICIPAL', cidadeId: 'campinas', regra: 'OPEN_COMP' }],
  colaboradores: [{ id: 'ana', nome: 'Ana Souza', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' }, { id: 'bia', nome: 'Bia', setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' }],
  semanaAnterior: {}, semana, semanaSeguinte: {}, horasExternas: {},
});
const nomes = { ana: 'Ana Souza', bia: 'Bia' };

describe('camada 1: problemas do motor', () => {
  it('um item por pessoa e regra, com explicação, base legal e o botão de corrigir', () => {
    const e = entrada({ ana: [T, T, T, T, T, T, F] });
    const itens = explicarProblemas(validarSemana(e).problemas, nomes);
    expect(itens.map(i => i.chave)).toEqual(['ana|regime-5x2', 'ana|limite-semanal']);
    expect(itens[0]).toMatchObject({ gravidade: 'bloqueia', acao: { tipo: 'corrigir', colaboradorId: 'ana', rotulo: 'Corrigir a semana de Ana' } });
    expect(itens[0]?.titulo.startsWith('Ana Souza: ')).toBe(true);
    expect(itens[0]?.texto.length).toBeGreaterThan(20);
    expect(itens[0]?.baseLegal).toBeTruthy();
  });
  it('problema do turno aparece uma vez só e leva para revisar o turno', () => {
    const e = entrada({ ana: [T, T, T, T, T, F, F], bia: [T, T, T, T, T, F, F] }, '17:00'); // 9h de trabalho
    const itens = explicarProblemas(validarSemana(e).problemas, nomes).filter(i => i.acao?.tipo === 'revisar-turnos');
    // Limite do dia e limite da semana: um item cada, e não um por pessoa.
    expect(itens).toHaveLength(2);
    expect(itens.every(i => i.gravidade === 'bloqueia')).toBe(true); // passar do limite impede publicar
    expect(itens[1]?.titulo).toBe('2 pessoas: seriam 45h na semana. O máximo é 42h.');
  });
});

describe('janela de publicar', () => {
  it('nunca diz "dentro da regra": sem nada a apontar, diz o que conferiu e lembra férias e feriados', () => {
    expect(textoParaPublicar({ alertas: 0, semExternas: false })).toContain('Não achei nada fora das regras que o EscalaFácil confere');
    for (const o of [{ alertas: 0, semExternas: false }, { alertas: 1, semExternas: false }, { alertas: 3, semExternas: true }, { alertas: 0, semExternas: true }]) {
      expect(textoParaPublicar(o)).not.toMatch(/dentro da (lei|regra)/);
    }
  });
});

describe('faltas', () => {
  it('explica a falta e oferece ver quem cobre', () => {
    const [i] = explicarFaltas([{ setorId: 'cx', dia: 5, falta: 2, turnoId: '' }], { cx: 'Caixa' }, {});
    expect(i?.titulo).toBe('Faltam 2 pessoas em Caixa no sábado');
    expect(i?.acao).toMatchObject({ tipo: 'cobrir', setorId: 'cx', dia: 5 });
  });
  it('com um turno só à mostra, o mínimo por dia diz que soma todos os turnos; o do turno, não', () => {
    const itens = explicarFaltas([{ setorId: 'cx', dia: 5, falta: 1, turnoId: '' }, { setorId: 'cx', dia: 5, falta: 1, turnoId: 'm' }], { cx: 'Caixa' }, { m: 'Manhã' }, [], true);
    expect(itens.map(i => i.titulo)).toEqual(['Falta 1 pessoa em Caixa no sábado, somando todos os turnos', 'Falta 1 pessoa em Caixa no turno Manhã no sábado']);
  });
  it('turno ainda não montado: ponto de atenção com o botão de montar esse turno', () => {
    const [i] = explicarTurnosSemEscala([{ turno: { id: 't', nome: 'Tarde' }, pessoas: 5 }]);
    expect(i).toMatchObject({ gravidade: 'alerta', titulo: 'O turno Tarde ainda não foi montado (5 pessoas)', acao: { tipo: 'montar-turno', turnoId: 't', rotulo: 'Montar o turno Tarde' } });
  });
});

describe('camada 3: avisos', () => {
  const avisos = (semana: Record<string, Celula[]>, status: 'rascunho' | 'publicada' | null, hoje = '2027-01-04') => {
    const e = entrada(semana, '15:20', hoje);
    return avisosDaSemana({
      entrada: e, resumo: validarSemana(e).resumo, dias: diasDaSemana(e), nomes, temEscala: Object.keys(semana).length > 0,
      semana: status ? { status, versao: 1, pacoteUsado: '', publicadaPor: '' } : null,
    });
  };
  it('semana em curso não publicada, feriado chegando', () => {
    const chaves = avisos({ ana: [T, T, T, T, T, F, F] }, 'rascunho').map(i => i.chave);
    expect(chaves).toContain('nao-publicada');
    expect(chaves).toContain('feriado|2027-01-08');
  });
  it('semana publicada não pede publicação; feriado que já passou não aparece', () => {
    const chaves = avisos({ ana: [T, T, T, T, T, F, F] }, 'publicada', '2027-01-09').map(i => i.chave);
    expect(chaves).not.toContain('nao-publicada');
    expect(chaves).not.toContain('feriado|2027-01-08');
  });
  it('semana longe no futuro não cobra publicação', () => {
    const e = entrada({ ana: [T, T, T, T, T, F, F] }, '15:20', '2026-12-16');
    const itens = avisosDaSemana({ entrada: e, resumo: validarSemana(e).resumo, dias: diasDaSemana(e), nomes, temEscala: true, semana: null });
    expect(itens.map(i => i.chave)).not.toContain('nao-publicada');
  });
  it('pessoa a 1 hora ou menos do limite semanal', () => {
    // 5 × 8h20 = 41h40 de 42h: dentro da regra, mas sobra 20 min.
    const e = entrada({ ana: [T, T, T, T, T, F, F] }, '16:20');
    const itens = avisosDaSemana({ entrada: e, resumo: validarSemana(e).resumo, dias: diasDaSemana(e), nomes, temEscala: true, semana: null });
    expect(itens.find(i => i.chave === 'limite|ana')?.texto).toContain('41h40');
  });
  it('muita gente perto do limite vira um aviso só', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const e = entrada(Object.fromEntries(ids.map(id => [id, [T, T, T, T, T, F, F]])), '16:24');
    e.colaboradores = ids.map(id => ({ id, nome: id, setorId: 'cx', turnoPadraoId: 'm', sexo: 'F' as const }));
    const itens = avisosDaSemana({ entrada: e, resumo: validarSemana(e).resumo, dias: diasDaSemana(e), nomes, temEscala: true, semana: null });
    expect(itens.filter(i => i.chave.startsWith('limite')).map(i => i.titulo)).toEqual(['4 pessoas estão perto do limite da semana']);
  });
});

describe('mínimo do dia (data especial) no Escaleto, com a entrada montada do banco', () => {
  // Como a tela monta: configuração e equipe do banco → paraEntrada (motor) → faltas e dias → Escaleto.
  const loja: Loja = { nome: 'Loja 1', cidade: 'Gravatá', cidadeId: 'gravatá', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'teste', plano: '' } };
  const config = (datasEspeciais?: unknown): ConfigLoja => ({
    dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '20:00' })),
    turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:24', pausaMin: 60 }],
    modo: 'unico', setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }],
    feriados: [{ id: 'n', data: '2026-12-25', nome: 'Natal', regra: 'CLOSED', abrangencia: 'NACIONAL' }],
    turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
    ...(datasEspeciais === undefined ? {} : { datasEspeciais: datasEspeciais as NonNullable<ConfigLoja['datasEspeciais']> }),
  });
  const pessoa = (nome: string): Colaborador => ({ nome, funcao: 'Caixa', setor: 'cx', turnoPadrao: 'm', sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
  // Três no Caixa de segunda a quinta e no sábado (sexta 25/12 a loja fecha).
  const linhas = { a: [T, T, T, T, F, T, F], b: [T, T, T, T, F, T, F], c: [T, T, T, T, F, T, F] };
  const escaleto = (datas?: unknown) => {
    const e = paraEntrada({ loja, config: config(datas), colaboradores: { a: pessoa('A'), b: pessoa('B'), c: pessoa('C') }, pacotes: [PACOTE] },
      'l1', '2026-12-21', '2026-12-21', new Map([['2026-12-21', linhas]]), {});
    return { itens: explicarFaltas(faltasDaSemana(e), { cx: 'Caixa' }, { m: 'Manhã' }, diasDaSemana(e)), dias: diasDaSemana(e) };
  };

  it('24/12 com Caixa 4: o Escaleto traz a falta da quinta e o nome da data', () => {
    const { itens, dias } = escaleto([{ data: '2026-12-24', nome: 'Véspera de Natal', minimos: { cx: 4 } }]);
    expect(dias[3]).toMatchObject({ dataEspecial: 'Véspera de Natal', minimos: { cx: 4 } });
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ chave: 'falta|cx|3|', titulo: 'Falta 1 pessoa em Caixa na quinta', acao: { tipo: 'cobrir', dia: 3 } });
    expect(itens[0]?.texto).toContain('Véspera de Natal: nesse dia o mínimo de Caixa é 4 pessoas');
  });
  it('sem a data especial, ou com ela fora do formato no banco, nenhuma falta (o mesmo de sem o campo)', () => {
    expect(escaleto().itens).toEqual([]);
    for (const ruim of [{ '2026-12-24': { cx: 4 } }, 'véspera', [{ data: '24/12/2026', nome: 'Véspera', minimos: { cx: 4 } }], [{ data: '2026-12-24', nome: 'Véspera', minimos: { cx: 4.5 } }]]) {
      expect(escaleto(ruim).itens).toEqual([]);
    }
  });
});

describe('faixa de cima: o "e mais"', () => {
  const item = (chave: string): ItemDoEscaleto => ({ chave, gravidade: 'alerta', titulo: '', texto: '' });
  const falta = (n: number) => item(`falta|cx|${n}|`);
  it('diz que são faltas, no singular e no plural, para não parecer "mais 1 pessoa"', () => {
    expect(eMais([falta(1)])).toBe('e mais 1 falta');
    expect(eMais([falta(1), falta(2), falta(3)])).toBe('e mais 3 faltas');
  });
  it('problemas nas regras e a mistura dos dois', () => {
    expect(eMais([item('ana|limite-semanal')])).toBe('e mais 1 problema');
    expect(eMais([falta(1), falta(2), item('ana|limite-semanal')])).toBe('e mais 2 faltas e 1 problema');
    expect(eMais([item('a|x'), item('b|x'), falta(4)])).toBe('e mais 1 falta e 2 problemas');
  });
  it('nada a mais: texto vazio', () => {
    expect(eMais([])).toBe('');
  });
});
