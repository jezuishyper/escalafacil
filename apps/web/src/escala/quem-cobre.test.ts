// Sugestões para uma falta: equipe do setor primeiro, folguista por último (outra loja fica entre os
// dois na tela, no modo compartilhada). O folguista entra só no dia da falta, no setor da falta.
import { describe, expect, it } from 'vitest';
import { diasDaSemana, faltasDaSemana, type Celula, type EntradaMotor, type PacoteRegras } from '@escalafacil/motor';
import type { ColaboradorComId } from '../dados/equipe.js';
import { quemCobre } from './quem-cobre.js';

const T = (turnoId = 'm', setorId?: string): Celula => ({ tipo: 'TURNO', turnoId, ...(setorId ? { setorId } : {}) });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const SEG = '2027-01-04';
const PACOTE: PacoteRegras = {
  id: '2026-12-42h', versao: 1, inicio: '2026-12-16', fim: '2027-12-15',
  limiteSemanalMin: 2520, limiteDiarioMin: 504, divisorSalarioHora: 210, folgasPorSemana: 2, maxDiasSeguidos: 6,
  descansoMin: { semFolga: 660, umaFolga: 2100, duasFolgas: 3540 },
  domingosSeguidos: { homemComercio: 2, homemServicos: 3, mulher: 1, naoInformado: 1 },
  pausa: { acimaDeMinCurta: 240, pausaCurtaMin: 15, acimaDeMinLonga: 360, pausaLongaMin: 60, pausaMaximaMin: 120 },
};

const pessoa = (id: string, setor: string, tipo: 'fixa' | 'folguista' = 'fixa', turnoPadrao = 'm'): ColaboradorComId => ({
  id, nome: id, funcao: 'Caixa', setor, turnoPadrao, sexo: 'F', consentimentoWhatsApp: false, ativo: true, historicoLojas: [], tipo,
});

function cenario(semana: Record<string, Celula[]>) {
  const pessoas = [
    pessoa('bia', 'cx'), pessoa('caio', 'ac'),
    pessoa('zeca', 'ac', 'folguista'), pessoa('rui', '', 'folguista', ''), pessoa('lia', 'cx', 'folguista', 't'), pessoa('teo', 'cx', 'folguista'),
  ];
  const entrada: EntradaMotor = {
    segunda: SEG, hoje: SEG, pacotes: [PACOTE],
    loja: {
      id: 'l', cidadeId: 'gravatá', segmento: 'comercio', modo: 'turnos',
      dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: dia < 6, inicio: '07:00', fim: '22:00' })),
      turnos: [
        { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '15:20', pausaMin: 60 },
        { id: 't', nome: 'Tarde', codigo: 'T', inicio: '13:40', fim: '22:00', pausaMin: 60 },
      ],
      setores: [{ id: 'cx', nome: 'Caixa', minimo: 1, modoMinimo: 'dia' }, { id: 'ac', nome: 'Açougue', minimo: 1, modoMinimo: 'dia' }],
    },
    feriados: [],
    colaboradores: pessoas.map(p => ({ id: p.id, nome: p.nome, setorId: p.setor, turnoPadraoId: p.turnoPadrao, sexo: p.sexo, ...(p.tipo === 'folguista' ? { folguista: true } : {}) })),
    semanaAnterior: {}, semanaSeguinte: {}, horasExternas: {},
    semana,
  };
  const faltas = faltasDaSemana(entrada);
  const linhaDe = (id: string) => semana[id] ?? Array.from({ length: 7 }, () => F);
  return { entrada, pessoas, faltas, dias: diasDaSemana(entrada), linhaDe };
}

describe('quem cobre a falta: equipe primeiro, folguista por último', () => {
  // Sexta (dia 4) sem ninguém no caixa. Teo (folguista) já está no açougue na sexta.
  const c = cenario({ bia: [T(), T(), T(), T(), F, F, F], caio: [T(), T(), T(), T(), T(), F, F], teo: [F, F, F, F, T('m', 'ac'), F, F] });
  const falta = c.faltas.find(f => f.setorId === 'cx' && f.dia === 4);

  it('a falta existe e a equipe do setor vem primeiro', () => {
    expect(falta).toEqual({ setorId: 'cx', dia: 4, falta: 1, turnoId: '' });
    if (!falta) return;
    const r = quemCobre({ ...c, falta });
    expect(r.equipe.map(o => [o.colab.id, o.troca])).toEqual([['bia', false]]);
    expect(r.equipe[0]?.cand[4]).toEqual({ tipo: 'TURNO', turnoId: 'm', manual: true });
  });

  it('folguistas por último: quem prefere o setor, depois quem não tem setor, depois os de outro setor', () => {
    if (!falta) return;
    const r = quemCobre({ ...c, falta });
    expect(r.folguistas.map(o => o.colab.id)).toEqual(['lia', 'rui', 'zeca']);
    // Só o dia da falta, no setor da falta, no turno preferido (Lia prefere a tarde).
    expect(r.folguistas[0]?.cand).toEqual([F, F, F, F, { tipo: 'TURNO', turnoId: 't', setorId: 'cx', manual: true }, F, F]);
    expect(r.folguistas[1]?.cand[4]).toEqual({ tipo: 'TURNO', turnoId: 'm', setorId: 'cx', manual: true });
    expect(r.folguistas[0]?.texto).toBe('Folguista (extra, por dia): trabalha no turno Tarde na sexta.');
    expect(r.naoPodem).toEqual([{ colab: expect.objectContaining({ id: 'teo' }), motivo: 'Já está escalado neste dia.' }]);
  });

  it('o folguista escalado tapa a falta (conta no setor do dia)', () => {
    if (!falta) return;
    const lia = quemCobre({ ...c, falta }).folguistas[0];
    if (!lia) throw new Error('sem a Lia');
    const depois = faltasDaSemana({ ...c.entrada, semana: { ...c.entrada.semana, lia: lia.cand } });
    expect(depois.filter(f => f.setorId === 'cx' && f.dia === 4)).toEqual([]);
  });

  it('folguista não troca folga nem passa a semana dele: 5 dias já escalados não impedem o sexto', () => {
    const cheia = cenario({ bia: [T(), T(), T(), T(), { tipo: 'AUSENCIA', turnoId: '' }, F, F], caio: [T(), T(), T(), T(), T(), F, F], lia: [T('t', 'cx'), T('t', 'cx'), T('t', 'cx'), T('t', 'cx'), F, T('t', 'cx'), F] });
    const f = cheia.faltas.find(x => x.setorId === 'cx' && x.dia === 4);
    if (!f) throw new Error('sem a falta de sexta');
    const r = quemCobre({ ...cheia, falta: f });
    expect(r.equipe).toEqual([]);
    expect(r.naoPodem.map(n => [n.colab.id, n.motivo])).toEqual([['bia', 'Está ausente neste dia.']]);
    expect(r.folguistas.map(o => o.colab.id)).toEqual(['lia', 'teo', 'rui', 'zeca']);
    expect(r.folguistas[0]?.cand.filter(x => x.tipo === 'TURNO')).toHaveLength(6);
  });
});
