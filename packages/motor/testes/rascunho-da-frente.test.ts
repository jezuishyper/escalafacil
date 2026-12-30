// Áudio do cliente (30/12/2026): "as semanas posteriores que foi abrindo" travavam a semana em que ele mexia, e ele tinha
// de ir até a da frente adiantar uma folga. Rascunho que vem depois não conta para trás: ele é que segue as de antes.
import type { Colaborador, ConfigLoja, Loja } from '@escalafacil/tipos';
import { describe, expect, it } from 'vitest';
import { paraEntrada, retratoDaConfig, simular, sugerirCorrecao, validarSemana, type Celula, type Linhas } from '../src/index.js';
import { PACOTE_FASE1 } from './caracterizacao/pacotes.js';

const T: Celula = { tipo: 'TURNO', turnoId: 'm' };
const N: Celula = { tipo: 'TURNO', turnoId: 'n' };
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const [S1, S2, S3] = ['2027-01-04', '2027-01-11', '2027-01-18'] as const;
const loja: Loja = { nome: 'Centro', cidade: 'C', cidadeId: 'c', uf: 'PE', segmento: 'comercio', cnpj: '', fuso: 'America/Recife', assinatura: { status: 'ativa', plano: 'mensal' } };
const config: ConfigLoja = {
  dias: [0, 1, 2, 3, 4, 5, 6].map(dia => ({ dia, aberto: true, inicio: '06:00', fim: '23:00' })),
  turnos: [{ id: 'm', nome: 'Manhã', codigo: 'M', inicio: '06:00', fim: '14:20', pausaMin: 60 }, { id: 'n', nome: 'Noite', codigo: 'N', inicio: '14:40', fim: '23:00', pausaMin: 60 }],
  modo: 'turnos', setores: [{ id: 'geral', nome: 'Geral', minimo: 0, modoMinimo: 'dia' }],
  feriados: [], turnosArquivados: [], pacoteRegras: '2026-12', anteciparFase40h: false, historico: [],
};
const pessoa = (sexo: 'M' | 'F'): Colaborador => ({ nome: 'Ana', funcao: '', setor: 'geral', turnoPadrao: 'm', sexo, consentimentoWhatsApp: false, ativo: true, historicoLojas: [] });
/** `reabertas`: já publicadas um dia, com ou sem o retrato ("usar a configuração de hoje" tira). */
const ler = (semana: string, semanas: Record<string, Linhas>, publicadas: string[] = [], sexo: 'M' | 'F' = 'M', reabertas: string[] = []) => paraEntrada(
  { loja, config, colaboradores: { ana: pessoa(sexo) }, pacotes: [PACOTE_FASE1], primeiraPublicada: S1, jaPublicadas: [...publicadas, ...reabertas] }, 'l1', semana, S1, new Map(Object.entries(semanas)), {},
  new Map(publicadas.map(s => [s, retratoDaConfig(config, s, semanas[s] ?? {})])),
);
const bloqueios = (e: ReturnType<typeof ler>) => validarSemana(e).problemas.filter(p => p.gravidade === 'bloqueia').map(p => p.chave);

describe('rascunho de semana que vem depois não trava a semana em que se mexe', () => {
  const SEG_A_SEX = [T, T, T, T, T, F, F];
  const QUA_A_DOM = [F, F, T, T, T, T, T];
  const tres = { [S1]: { ana: SEG_A_SEX }, [S2]: { ana: SEG_A_SEX }, [S3]: { ana: SEG_A_SEX } };

  it('o caso do áudio: pôr no fim de semana quem folga sábado e domingo, com a semana seguinte já aberta em rascunho', () => {
    expect(simular(ler(S2, tres, [S1]), 'ana', QUA_A_DOM).problemasNovos).toEqual([]);
  });

  it('a semana seguinte já publicada não muda mais: aí a mudança continua recusada', () => {
    expect(simular(ler(S2, tres, [S1, S3]), 'ana', QUA_A_DOM).problemasNovos.map(p => p.mensagem)).toEqual(['Seriam 10 dias seguidos de trabalho. O máximo é 6.']);
  });

  it('a seguinte reaberta também manda: a equipe tem a versão publicada na mão, mesmo que ninguém publique de novo', () => {
    expect(simular(ler(S2, tres, [S1], 'M', [S3]), 'ana', QUA_A_DOM).problemasNovos.map(p => p.chave)).toEqual(['consec']);
    // A já publicada não ganha problema por causa dela: a reaberta é que será conferida ao publicar de novo.
    const par = { ...tres, [S2]: { ana: QUA_A_DOM } };
    expect(bloqueios(ler(S2, par, [S1, S2], 'M', [S3]))).toEqual([]);
    expect(bloqueios(ler(S3, par, [S1, S2], 'M', [S3]))).toContain('consec');
  });

  it('o rascunho da frente é que aponta o problema, e a correção dele resolve sem mexer na de antes', () => {
    const e = ler(S3, { ...tres, [S2]: { ana: QUA_A_DOM } }, [S1]);
    expect(bloqueios(e)).toContain('consec');
    const r = sugerirCorrecao(e, 'ana');
    expect(r.corrigiu).toBe(true);
    expect(bloqueios(ler(S3, { ...tres, [S2]: { ana: QUA_A_DOM }, [S3]: { ana: r.semana } }, [S1]))).toEqual([]);
  });

  // Prova de que não há brecha: para todos os pares de semanas (128 x 128, com troca de turno entre elas), o que a
  // semana de antes deixaria de recusar por causa do rascunho da frente é recusado ao publicar a da frente.
  it.each([['M', T, T], ['F', T, T], ['M', N, T], ['F', N, T]] as const)('todos os pares de semanas, sexo %s: o que passa numa é recusado na outra', (sexo, a, b) => {
    const semana = (mascara: number, x: Celula) => Array.from({ length: 7 }, (_, d) => (mascara >> d & 1 ? x : F));
    // Só as semanas que, sozinhas, dá para publicar: as outras já são recusadas por elas mesmas.
    const validas = (x: Celula) => Array.from({ length: 128 }, (_, i) => semana(i, x)).filter(l => !bloqueios(ler(S1, { [S1]: { ana: l } }, [], sexo)).length);
    let recusados = 0;
    const brechas: string[] = [];
    for (const antes of validas(a)) {
      for (const depois of validas(b)) {
        const par = { [S1]: { ana: antes }, [S2]: { ana: depois } };
        const juntas = bloqueios(ler(S1, par, [S2], sexo)).length > 0; // a conta com as duas, como era
        const aoPublicarAFrente = bloqueios(ler(S2, par, [S1], sexo)).length > 0;
        if (juntas) recusados++;
        if (juntas && !aoPublicarAFrente) brechas.push(JSON.stringify([antes.map(c => c.turnoId), depois.map(c => c.turnoId)]));
      }
    }
    expect(recusados).toBeGreaterThan(0);
    expect(brechas).toEqual([]);
  });
});
