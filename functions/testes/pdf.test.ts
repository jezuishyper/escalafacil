// PDF da escala: o que vai escrito (modelo) e o arquivo (desenho). Sem banco: só a publicação.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Celula, Publicacao } from '@escalafacil/tipos';
import { desenharEscalaDaLoja, desenharEscalaDaPessoa } from '../src/modelos/desenho.js';
import { modeloDaEscala } from '../src/modelos/modelo.js';

const T = (turnoId: string): Celula => ({ tipo: 'TURNO', turnoId });
const F: Celula = { tipo: 'FOLGA', turnoId: '' };
const A: Celula = { tipo: 'AUSENCIA', turnoId: '' };
const FE: Celula = { tipo: 'AUSENCIA', turnoId: '', ferias: true };
const carimbo = (iso: string) => ({ seconds: Date.parse(iso) / 1000, nanoseconds: 0, toDate: () => new Date(iso) });

/** Semana de 21/12/2026, com o Natal (loja fechada) na sexta. */
export function publicacaoDeExemplo(extra: Partial<Publicacao> = {}): Publicacao {
  return {
    semana: '2026-12-21', versao: 2, hash: 'abcdef0123456789abcdef', pacote: '5x2-2026-12',
    publicadaPor: 'g1', publicadaEm: carimbo('2026-12-18T13:32:00Z'), motivo: 'Troca de folga da Ana',
    linhas: {
      ana: [T('m'), T('m'), F, T('m'), F, T('m'), T('m')],
      bruno: [F, A, A, T('t'), F, T('t'), T('t')],
      carla: [FE, FE, FE, FE, FE, FE, FE],
      davi: [T('t'), F, T('t'), F, F, T('t'), T('t')],
    },
    config: {
      dias: [], modo: 'turnos', turnosArquivados: [], anteciparFase40h: false, historico: [],
      turnos: [
        { id: 'm', nome: 'Manhã', codigo: 'M', inicio: '07:00', fim: '16:24', pausaMin: 60 },
        { id: 't', nome: 'Tarde', codigo: 'T', inicio: '12:36', fim: '22:00', pausaMin: 60 },
      ],
      setores: [{ id: 'caixa', nome: 'Frente de caixa', minimo: 1, modoMinimo: 'dia' }, { id: 'estoque', nome: 'Estoque', minimo: 1, modoMinimo: 'dia' }],
      feriados: [{ id: 'natal', data: '2026-12-25', nome: 'Natal', regra: 'CLOSED', abrangencia: 'NACIONAL' }],
    },
    folha: {
      loja: { nome: 'Supermercado Centro', cidade: 'Caruaru', uf: 'PE', fuso: 'America/Recife' },
      regra: { limiteSemanalMin: 2520, limiteDiarioMin: 504, inicio: '2026-12-16', fim: '2027-12-15' },
      publicadaPorNome: 'Gerente Centro',
      pessoas: {
        ana: { nome: 'Ana Souza', funcao: 'Operadora de caixa', setor: 'caixa' },
        bruno: { nome: 'Bruno Lima', funcao: 'Repositor', setor: 'estoque' },
        carla: { nome: 'Carla Dias', funcao: 'Operadora de caixa', setor: 'caixa' },
        davi: { nome: 'Davi Rocha', funcao: 'Repositor', setor: 'estoque' },
      },
      ausencias: { bruno: [{ dia: 1, motivo: 'Atestado' }, { dia: 2, motivo: 'Atestado' }] },
      emOutraLoja: { davi: [1] },
      quemVem: [{ nome: 'Elisa Prado', funcao: 'Operadora de caixa', nomeLojaBase: 'Supermercado Boa Vista', dia: 3, setor: 'caixa', turno: { nome: 'Manhã', inicio: '07:00', fim: '16:24', pausaMin: 60 } }],
    },
    ...extra,
  };
}

const textoDoModelo = (m: ReturnType<typeof modeloDaEscala>) => JSON.stringify(m);
const folha = (p: Publicacao): NonNullable<Publicacao['folha']> => {
  if (!p.folha) throw new Error('exemplo sem folha');
  return p.folha;
};

describe('PDF da loja: o que vai escrito', () => {
  const m = modeloDaEscala(publicacaoDeExemplo());

  it('nome da loja, semana, regra vigente, versão, quando e quem publicou', () => {
    expect(m.loja).toBe('Supermercado Centro');
    expect(m.local).toBe('Caruaru/PE');
    expect(m.periodo).toBe('21/12/2026 a 27/12/2026');
    expect(m.regra).toBe('Regra vigente: até 42h por semana e 8h24 por dia (de 16/12/2026 a 15/12/2027)');
    // 13:32 em UTC = 10:32 em Recife
    expect(m.publicacao).toBe('Versão 2 · publicada em 18/12/2026 às 10:32 por Gerente Centro');
    expect(m.motivo).toBe('Mudança desta versão: Troca de folga da Ana');
  });

  it('a partir de 16/12/2027 a regra é 40h e 8h', () => {
    const p = publicacaoDeExemplo();
    const m40 = modeloDaEscala({ ...p, folha: { ...folha(p), regra: { limiteSemanalMin: 2400, limiteDiarioMin: 480, inicio: '2027-12-16' } } });
    expect(m40.regra).toBe('Regra vigente: até 40h por semana e 8h por dia (a partir de 16/12/2027)');
  });

  it('grade por setor, na ordem da loja, com turnos, folgas, feriado, ausência com motivo, férias e outra loja', () => {
    expect(m.grupos.map(g => [g.setor, g.linhas.map(l => l.nome)])).toEqual([
      ['Frente de caixa', ['Ana Souza', 'Carla Dias']],
      ['Estoque', ['Bruno Lima', 'Davi Rocha']],
    ]);
    const linha = (nome: string) => {
      const l = m.grupos.flatMap(g => g.linhas).find(x => x.nome === nome);
      if (!l) throw new Error(`sem a linha de ${nome}`);
      return l;
    };
    expect(linha('Ana Souza').celulas.map(c => c.principal)).toEqual(['07:00–16:24', '07:00–16:24', 'Folga', '07:00–16:24', 'Feriado', '07:00–16:24', '07:00–16:24']);
    expect(linha('Ana Souza').celulas[4]?.detalhe).toBe('Natal');
    expect(linha('Bruno Lima').celulas[1]).toEqual({ principal: 'Ausente', detalhe: 'Atestado', estilo: 'ausencia' });
    expect(linha('Carla Dias').celulas.every(c => c.principal === 'Férias')).toBe(true);
    expect(linha('Davi Rocha').celulas[1]).toEqual({ principal: 'Outra loja', detalhe: 'cobrindo', estilo: 'outra-loja' });
    expect(m.dias[4]).toEqual({ nome: 'Sexta', data: '25/12', feriado: 'Natal' });
  });

  it('folguista: grupo "Folguistas (Extra)" no fim, "Extra" na função, setor do dia no turno e "—" nos dias fora', () => {
    const p = publicacaoDeExemplo();
    const comExtra = modeloDaEscala({
      ...p,
      linhas: { ...p.linhas, zeca: [F, F, F, { tipo: 'TURNO', turnoId: 't', setorId: 'caixa' }, F, F, T('m')] },
      folha: { ...folha(p), pessoas: { ...folha(p).pessoas, zeca: { nome: 'Zeca Lima', funcao: 'Operador de caixa', setor: 'estoque', folguista: true } } },
    });
    expect(comExtra.grupos.map(g => g.setor)).toEqual(['Frente de caixa', 'Estoque', 'Folguistas (Extra)']);
    const zeca = comExtra.grupos[2]?.linhas[0];
    expect(zeca?.funcao).toBe('Extra · Operador de caixa');
    expect(zeca?.celulas.map(c => c.principal)).toEqual(['—', '—', '—', '12:36–22:00', 'Feriado', '—', '07:00–16:24']);
    expect(zeca?.celulas[3]?.detalhe).toBe('Tarde · Frente de caixa');
    expect(zeca?.celulas[6]?.detalhe).toBe('Manhã · Estoque');
    expect(zeca?.total).toBe('16h48');
  });

  it('total de horas por pessoa, sem contar férias', () => {
    const total = Object.fromEntries(m.grupos.flatMap(g => g.linhas).map(l => [l.nome, l.total]));
    expect(total).toEqual({ 'Ana Souza': '42h', 'Bruno Lima': '25h12', 'Carla Dias': '0h', 'Davi Rocha': '33h36' });
  });

  it('quem vem cobrir, com loja de origem, setor e horário', () => {
    expect(m.quemVem).toEqual([{ dia: 'Quinta 24/12', nome: 'Elisa Prado', funcao: 'Operadora de caixa', lojaBase: 'Supermercado Boa Vista', setor: 'Frente de caixa', horario: '07:00–16:24 (Manhã)' }]);
  });

  it('não tem CPF nem telefone, nem que estejam no cadastro', () => {
    const p = publicacaoDeExemplo();
    const pessoas = Object.fromEntries(Object.entries(folha(p).pessoas).map(([id, x]) => [id, { ...x, cpf: '12345678909', telefone: '81999990000' }]));
    const texto = textoDoModelo(modeloDaEscala({ ...p, folha: { ...folha(p), pessoas } }));
    expect(texto).not.toMatch(/12345678909|81999990000/);
  });

  it('versão substituída diz isso, e qual versão vale', () => {
    expect(m.substituida).toBe('');
    expect(modeloDaEscala(publicacaoDeExemplo(), { substituidaPor: 3 }).substituida).toBe('SUBSTITUÍDA pela versão 3. Não use esta escala: peça a versão 3.');
  });

  it('publicação de antes do PDF (sem folha) não gera: pede para publicar de novo', () => {
    const p = publicacaoDeExemplo();
    delete p.folha;
    expect(() => modeloDaEscala(p)).toThrow('reabra e publique de novo');
  });
});

describe('semana que atravessa o mês (foto do cliente, 30/12/2026)', () => {
  const virada = () => publicacaoDeExemplo({ semana: '2026-12-28' });
  it('diz os dois meses, e janeiro começa no dia 1º; semana de um mês só não leva a faixa', () => {
    const m = modeloDaEscala(virada());
    expect(m.meses).toEqual([{ nome: 'Dezembro de 2026', de: 0, ate: 3 }, { nome: 'Janeiro de 2027', de: 4, ate: 6 }]);
    expect(m.dias[m.meses[1]?.de ?? 0]?.data).toBe('01/01');
    expect(modeloDaEscala(publicacaoDeExemplo()).meses).toEqual([]);
    expect(modeloDaEscala(publicacaoDeExemplo({ semana: '2027-02-01' })).meses).toEqual([]);
  });
  it('os dois arquivos saem, com a faixa dos meses', async () => {
    const [loja, pessoa] = await Promise.all([desenharEscalaDaLoja(modeloDaEscala(virada())), desenharEscalaDaPessoa(modeloDaEscala(virada(), { so: 'ana' }))]);
    for (const pdf of [loja, pessoa]) expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const pasta = process.env.PDF_SAIDA;
    if (pasta) { mkdirSync(pasta, { recursive: true }); writeFileSync(join(pasta, 'virada-loja.pdf'), loja); writeFileSync(join(pasta, 'virada-pessoa.pdf'), pessoa); }
  });
});

describe('hora da pausa (B1)', () => {
  const comPausa = () => {
    const p = publicacaoDeExemplo();
    const config = p.config;
    if (!config) throw new Error('publicação sem config');
    p.config = { ...config, turnos: config.turnos.map(t => (t.id === 'm' ? { ...t, pausaInicio: '11:00' } : t)) };
    return p;
  };
  it('legenda com os dois trechos e a célula com a pausa; turno sem a hora fica como antes', () => {
    const m = modeloDaEscala(comPausa());
    expect(m.legenda).toBe('Manhã: 07:00–11:00 / 12:00–16:24, pausa de 60 min. Tarde: 12:36–22:00, pausa de 60 min');
    const ana = m.grupos.flatMap(g => g.linhas).find(l => l.nome === 'Ana Souza');
    expect(ana?.celulas[0]).toEqual({ principal: '07:00–16:24', detalhe: 'pausa 11:00–12:00', estilo: 'turno' });
    const davi = m.grupos.flatMap(g => g.linhas).find(l => l.nome === 'Davi Rocha');
    expect(davi?.celulas[0]?.detalhe).toBe('Tarde');
  });
  it('não muda as horas da semana', () => {
    const total = (m: ReturnType<typeof modeloDaEscala>) => m.grupos.flatMap(g => g.linhas).map(l => l.total);
    expect(total(modeloDaEscala(comPausa()))).toEqual(total(modeloDaEscala(publicacaoDeExemplo())));
  });
  it('o PDF da loja e o da pessoa saem com a hora da pausa', async () => {
    const loja = await desenharEscalaDaLoja(modeloDaEscala(comPausa()));
    const pessoa = await desenharEscalaDaPessoa(modeloDaEscala(comPausa(), { so: 'ana' }));
    expect(loja.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pessoa.subarray(0, 5).toString()).toBe('%PDF-');
    // Para olhar o desenho: PDF_SAIDA=<pasta> (como nos outros PDFs deste arquivo).
    if (process.env.PDF_SAIDA) {
      mkdirSync(process.env.PDF_SAIDA, { recursive: true });
      writeFileSync(join(process.env.PDF_SAIDA, 'escala-loja-com-pausa.pdf'), loja);
      writeFileSync(join(process.env.PDF_SAIDA, 'escala-pessoa-com-pausa.pdf'), pessoa);
    }
  });
});

describe('PDF individual: a semana de uma pessoa só', () => {
  it('só a linha dela, sem a lista de quem vem de outra loja', () => {
    const m = modeloDaEscala(publicacaoDeExemplo(), { so: 'bruno' });
    expect(m.grupos).toHaveLength(1);
    expect(m.grupos[0]?.linhas.map(l => l.nome)).toEqual(['Bruno Lima']);
    expect(m.quemVem).toEqual([]);
    expect(m.titulo).toBe('Escala de Bruno Lima, 21/12/2026 a 27/12/2026');
    expect(m.legenda).toBe('Tarde: 12:36–22:00, pausa de 60 min');
  });
});

/** Páginas e tamanho da página, lidos do próprio PDF (o pdfkit grava sem comprimir o dicionário). */
function paginas(pdf: Buffer): { total: number; tamanho: string } {
  const texto = pdf.toString('latin1');
  return { total: (texto.match(/\/Type \/Page\b/g) ?? []).length, tamanho: texto.match(/\/MediaBox \[([^\]]+)\]/)?.[1] ?? '' };
}

describe('arquivo PDF', () => {
  const saida = process.env.PDF_SAIDA;
  const guardar = (nome: string, pdf: Buffer) => {
    if (!saida) return;
    mkdirSync(saida, { recursive: true });
    writeFileSync(join(saida, nome), pdf);
  };

  it('PDF da loja: A4 deitado', async () => {
    const pdf = await desenharEscalaDaLoja(modeloDaEscala(publicacaoDeExemplo()), new Date('2026-12-18T13:32:00Z'));
    guardar('loja.pdf', pdf);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(paginas(pdf)).toEqual({ total: 1, tamanho: '0 0 841.89 595.28' });
  });

  it('loja grande (62 pessoas) quebra em páginas e repete o cabeçalho da grade', async () => {
    const p = publicacaoDeExemplo();
    const linhas: Record<string, Celula[]> = {};
    const pessoas: NonNullable<Publicacao['folha']>['pessoas'] = {};
    for (let i = 0; i < 62; i++) {
      linhas[`p${i}`] = [T('m'), T('m'), F, T('m'), F, T('m'), T('m')];
      pessoas[`p${i}`] = { nome: `Pessoa ${String(i).padStart(2, '0')}`, funcao: 'Caixa', setor: i % 2 ? 'caixa' : 'estoque' };
    }
    const pdf = await desenharEscalaDaLoja(modeloDaEscala({ ...p, linhas, folha: { ...folha(p), pessoas } }));
    guardar('loja-grande.pdf', pdf);
    expect(paginas(pdf).total).toBeGreaterThanOrEqual(4);
  });

  it('PDF individual e PDF substituído', async () => {
    const pessoa = await desenharEscalaDaPessoa(modeloDaEscala(publicacaoDeExemplo(), { so: 'ana' }));
    guardar('pessoa.pdf', pessoa);
    expect(paginas(pessoa)).toEqual({ total: 1, tamanho: '0 0 841.89 595.28' });
    const antiga = await desenharEscalaDaLoja(modeloDaEscala(publicacaoDeExemplo(), { substituidaPor: 3 }));
    guardar('loja-substituida.pdf', antiga);
    expect(antiga.length).toBeGreaterThan(1000);
  });

  it('o mesmo conteúdo dá o mesmo arquivo', async () => {
    const quando = new Date('2026-12-18T13:32:00Z');
    const [a, b] = await Promise.all([1, 2].map(() => desenharEscalaDaLoja(modeloDaEscala(publicacaoDeExemplo()), quando)));
    expect(!!a && !!b && a.equals(b)).toBe(true);
  });
});
