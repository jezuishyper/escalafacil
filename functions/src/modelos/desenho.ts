// Desenha o PDF a partir do modelo (modelo.ts). A4 deitado, no estilo do PDF do legado.
// Legível impresso em preto e branco: o texto sempre diz o que é (Folga, Ausente, Férias); a cor
// de fundo só ajuda. Letra mínima de 7 pt na grade da loja e de 10 pt no PDF individual.
import PDFDocument from 'pdfkit';
import type { CelulaDoPdf, EstiloDaCelula, ModeloDaEscala } from './modelo.js';

const COR = { pine: '#063729', pine2: '#0E4636', lime: '#8EEB5B', off: '#DDF8CB', line: '#C9D4CE', cabeca: '#E6ECE8', cinza: '#555F5A', warn: '#FFE6D1', warnInk: '#5E2503' };
const FUNDO: Record<EstiloDaCelula, string | null> = { turno: null, folga: COR.off, ausencia: COR.warn, ferias: '#E4EAF3', feriado: '#ECECEC', 'outra-loja': '#F1F1F1' };
const L = 841.89;
const A = 595.28;
const M = 28;
const LARGURA = L - 2 * M;
const RODAPE = A - M - 12;

type Doc = PDFKit.PDFDocument;

function novoDocumento(titulo: string, quando?: Date): Doc {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: M, bufferPages: true, info: { Title: titulo, Author: 'EscalaFácil 5x2', Creator: 'EscalaFácil 5x2', ...(quando ? { CreationDate: quando } : {}) } });
  return doc;
}

const terminar = (doc: Doc): Promise<Buffer> => new Promise((ok, falhou) => {
  const partes: Buffer[] = [];
  doc.on('data', (b: Buffer) => partes.push(b));
  doc.on('end', () => ok(Buffer.concat(partes)));
  doc.on('error', falhou);
  doc.end();
});

/** As barras do logo do legado. */
function logo(doc: Doc, x: number, y: number, h = 18): void {
  const larg = h / 4.5;
  [0.45, 0.7, 1, 0.8].forEach((f, i) => {
    doc.rect(x + i * (larg + 2), y + h * (1 - f), larg, h * f).fill(i === 2 ? COR.lime : COR.pine);
  });
}

function texto(doc: Doc, s: string, x: number, y: number, o: { w: number; tam: number; negrito?: boolean; cor?: string; alinhar?: 'left' | 'center' | 'right'; italico?: boolean }): void {
  doc.font(o.negrito ? 'Helvetica-Bold' : o.italico ? 'Helvetica-Oblique' : 'Helvetica').fontSize(o.tam).fillColor(o.cor ?? '#000000')
    .text(s, x, y, { width: o.w, align: o.alinhar ?? 'left', lineBreak: false, ellipsis: true, height: o.tam * 1.3 });
}

/** Faixa de "substituída", em toda página: não dá para confundir com a versão que vale. */
function carimbos(doc: Doc, m: ModeloDaEscala): void {
  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(paginas.start + i);
    if (m.substituida) {
      doc.save().rotate(-28, { origin: [L / 2, A / 2] }).font('Helvetica-Bold').fontSize(96).fillColor('#000000').fillOpacity(0.08)
        .text('SUBSTITUÍDA', 0, A / 2 - 50, { width: L, align: 'center', lineBreak: false }).restore();
      doc.fillOpacity(1);
    }
    doc.moveTo(M, RODAPE - 4).lineTo(L - M, RODAPE - 4).lineWidth(0.5).strokeColor(COR.line).stroke();
    texto(doc, m.rodape, M, RODAPE, { w: LARGURA / 2, tam: 7, cor: COR.cinza });
    texto(doc, `${m.titulo} · Página ${i + 1} de ${paginas.count}`, M + LARGURA / 2, RODAPE, { w: LARGURA / 2, tam: 7, cor: COR.cinza, alinhar: 'right' });
  }
}

/** Cabeçalho: loja, período, regra, versão; e a faixa de substituída. Devolve onde termina. */
function cabecalho(doc: Doc, m: ModeloDaEscala, titulo: string, subtitulo: string): number {
  logo(doc, M, M + 2);
  texto(doc, titulo, M + 26, M, { w: LARGURA * 0.62, tam: 18, negrito: true, cor: COR.pine });
  texto(doc, subtitulo, M + 26, M + 22, { w: LARGURA * 0.62, tam: 9, cor: COR.cinza });
  texto(doc, m.periodo, M + LARGURA * 0.6, M + 2, { w: LARGURA * 0.4, tam: 13, negrito: true, cor: COR.pine, alinhar: 'right' });
  texto(doc, m.publicacao, M + LARGURA * 0.4, M + 22, { w: LARGURA * 0.6, tam: 9, cor: COR.cinza, alinhar: 'right' });
  let y = M + 38;
  texto(doc, m.regra, M, y, { w: LARGURA, tam: 9, negrito: true });
  y += 13;
  if (m.motivo) { texto(doc, m.motivo, M, y, { w: LARGURA, tam: 8.5, italico: true, cor: COR.cinza }); y += 12; }
  if (m.substituida) {
    doc.rect(M, y + 2, LARGURA, 20).lineWidth(1.5).fillAndStroke(COR.warn, '#000000');
    texto(doc, m.substituida, M + 8, y + 7, { w: LARGURA - 16, tam: 10.5, negrito: true, cor: '#000000' });
    y += 26;
  }
  doc.moveTo(M, y + 3).lineTo(L - M, y + 3).lineWidth(1.5).strokeColor(COR.pine).stroke();
  return y + 10;
}

function celula(doc: Doc, c: CelulaDoPdf, x: number, y: number, w: number, h: number, tam: { principal: number; detalhe: number }): void {
  const fundo = FUNDO[c.estilo];
  if (fundo) doc.rect(x, y, w, h).fill(fundo);
  const negrito = c.estilo !== 'feriado';
  const temDetalhe = !!c.detalhe;
  const topo = y + (h - (tam.principal + (temDetalhe ? tam.detalhe + 2 : 0))) / 2;
  texto(doc, c.principal, x + 2, topo, { w: w - 4, tam: tam.principal, negrito, alinhar: 'center' });
  if (temDetalhe) texto(doc, c.detalhe, x + 2, topo + tam.principal + 2, { w: w - 4, tam: tam.detalhe, cor: '#333333', alinhar: 'center' });
}

/** PDF da loja: grade da semana por setor, total de horas, quem vem cobrir e legenda dos turnos. */
export async function desenharEscalaDaLoja(m: ModeloDaEscala, quando?: Date): Promise<Buffer> {
  const doc = novoDocumento(m.titulo, quando);
  const NOME = 170;
  const HORAS = 44;
  const DIA = (LARGURA - NOME - HORAS) / 7;
  const LINHA = 26;
  const FIM = RODAPE - 10;

  /** Na semana que atravessa o mês, um traço forte onde o mês começa. */
  const virada = m.meses[1]?.de;
  const tracoDaVirada = (y: number, h: number): void => {
    if (virada === undefined) return;
    const x = M + NOME + virada * DIA;
    doc.moveTo(x, y).lineTo(x, y + h).lineWidth(2).strokeColor(COR.pine).stroke();
  };

  const cabecaDaTabela = (inicio: number): number => {
    let y = inicio;
    if (m.meses.length) {
      for (const mes of m.meses) {
        const [x, w] = [M + NOME + mes.de * DIA, (mes.ate - mes.de + 1) * DIA];
        doc.rect(x, y, w, 15).lineWidth(0.5).fillAndStroke(COR.off, COR.pine);
        texto(doc, mes.nome, x + 2, y + 4, { w: w - 4, tam: 8.5, negrito: true, cor: COR.pine, alinhar: 'center' });
      }
      y += 15;
    }
    doc.rect(M, y, LARGURA, 30).fill(COR.cabeca);
    texto(doc, 'Nome', M + 6, y + 10, { w: NOME - 8, tam: 8.5, negrito: true });
    m.dias.forEach((d, i) => {
      const x = M + NOME + i * DIA;
      texto(doc, d.nome, x, y + 4, { w: DIA, tam: 8.5, negrito: true, alinhar: 'center' });
      texto(doc, d.feriado ? `${d.data} · ${d.feriado}` : d.data, x, y + 16, { w: DIA, tam: 7, cor: COR.cinza, alinhar: 'center' });
    });
    texto(doc, 'Horas', M + NOME + 7 * DIA, y + 10, { w: HORAS, tam: 8.5, negrito: true, alinhar: 'center' });
    doc.rect(M, y, LARGURA, 30).lineWidth(0.5).strokeColor(COR.line).stroke();
    tracoDaVirada(y, 30);
    return y + 30;
  };
  const faixaDoSetor = (setor: string, y: number): number => {
    doc.rect(M, y, LARGURA, 16).fill(COR.pine);
    texto(doc, setor, M + 6, y + 4, { w: LARGURA - 12, tam: 9, negrito: true, cor: '#FFFFFF' });
    return y + 16;
  };
  const continuar = (): number => {
    doc.addPage();
    let y = M;
    texto(doc, `${m.loja} · ${m.periodo} · ${m.publicacao.split(' · ')[0]} (continuação)`, M, y, { w: LARGURA, tam: 10, negrito: true, cor: COR.pine });
    y += 16;
    if (m.substituida) { texto(doc, m.substituida, M, y, { w: LARGURA, tam: 9, negrito: true }); y += 14; }
    return cabecaDaTabela(y);
  };

  let y = cabecaDaTabela(cabecalho(doc, m, m.loja, `Escala de trabalho · ${m.local}`));
  for (const g of m.grupos) {
    if (y + 16 + LINHA > FIM) y = continuar();
    y = faixaDoSetor(g.setor, y);
    for (const l of g.linhas) {
      if (y + LINHA > FIM) { y = continuar(); y = faixaDoSetor(`${g.setor} (continuação)`, y); }
      texto(doc, l.nome, M + 6, y + (l.funcao ? 5 : 9), { w: NOME - 10, tam: 8.5, negrito: true });
      if (l.funcao) texto(doc, l.funcao, M + 6, y + 15, { w: NOME - 10, tam: 7, cor: COR.cinza });
      l.celulas.forEach((c, i) => celula(doc, c, M + NOME + i * DIA, y, DIA, LINHA, { principal: 8.5, detalhe: 7 }));
      texto(doc, l.total, M + NOME + 7 * DIA, y + 9, { w: HORAS, tam: 8.5, negrito: true, alinhar: 'center' });
      doc.lineWidth(0.5).strokeColor(COR.line);
      doc.rect(M, y, LARGURA, LINHA).stroke();
      for (let i = 0; i <= 7; i++) doc.moveTo(M + NOME + i * DIA, y).lineTo(M + NOME + i * DIA, y + LINHA).stroke();
      tracoDaVirada(y, LINHA);
      y += LINHA;
    }
  }

  if (m.quemVem.length) {
    const COL = [M, M + 110, M + 330, M + 480, M + 610];
    if (y + 40 + 16 > FIM) y = continuar() - 30; else y += 14;
    texto(doc, 'Quem vem de outra loja cobrir', M, y, { w: LARGURA, tam: 10, negrito: true, cor: COR.pine });
    y += 15;
    const cab = ['Dia', 'Nome e função', 'Loja de origem', 'Setor', 'Horário'];
    doc.rect(M, y, LARGURA, 15).fill(COR.cabeca);
    cab.forEach((t, i) => texto(doc, t, (COL[i] ?? M) + 4, y + 4, { w: 210, tam: 8, negrito: true }));
    y += 15;
    for (const q of m.quemVem) {
      if (y + 15 > FIM) { y = continuar() - 30; }
      [q.dia, q.funcao ? `${q.nome} (${q.funcao})` : q.nome, q.lojaBase, q.setor, q.horario]
        .forEach((t, i) => texto(doc, t, (COL[i] ?? M) + 4, y + 4, { w: ((COL[i + 1] ?? L - M) - (COL[i] ?? M)) - 8, tam: 8 }));
      doc.moveTo(M, y + 15).lineTo(L - M, y + 15).lineWidth(0.5).strokeColor(COR.line).stroke();
      y += 15;
    }
  }

  if (y + 52 > FIM) y = continuar() - 30;
  y += 8;
  if (m.legenda) doc.font('Helvetica').fontSize(7.5).fillColor(COR.cinza).text(m.legenda, M, y, { width: LARGURA });
  y = Math.max(doc.y, y) + 22;
  doc.moveTo(M, y).lineTo(M + 200, y).lineWidth(0.8).strokeColor('#000000').stroke();
  texto(doc, 'Responsável pela escala', M, y + 3, { w: 200, tam: 7.5, cor: COR.cinza });

  carimbos(doc, m);
  return terminar(doc);
}

/** PDF individual: a semana de uma pessoa, em cartões grandes, para mandar ao funcionário. */
export async function desenharEscalaDaPessoa(m: ModeloDaEscala, quando?: Date): Promise<Buffer> {
  const linha = m.grupos[0]?.linhas[0];
  if (!linha) throw new Error('A pessoa não está nesta escala.');
  const doc = novoDocumento(m.titulo, quando);
  let y = cabecalho(doc, m, linha.nome, `${linha.funcao ? `${linha.funcao} · ` : ''}${m.loja} · ${m.local}`);
  y += 8;
  const ESPACO = 8;
  const W = (LARGURA - 6 * ESPACO) / 7;
  const H = 170;
  if (m.meses.length) {
    for (const mes of m.meses) {
      const [x, w] = [M + mes.de * (W + ESPACO), (mes.ate - mes.de + 1) * (W + ESPACO) - ESPACO];
      doc.rect(x, y, w, 20).lineWidth(0.5).fillAndStroke(COR.off, COR.pine);
      texto(doc, mes.nome, x + 2, y + 5, { w: w - 4, tam: 11, negrito: true, cor: COR.pine, alinhar: 'center' });
    }
    y += 26;
  }
  m.dias.forEach((d, i) => {
    const x = M + i * (W + ESPACO);
    const c = linha.celulas[i];
    doc.rect(x, y, W, 34).fill(COR.pine);
    texto(doc, d.nome, x, y + 5, { w: W, tam: 12, negrito: true, cor: '#FFFFFF', alinhar: 'center' });
    texto(doc, d.feriado ? `${d.data} · ${d.feriado}` : d.data, x, y + 20, { w: W, tam: 9, cor: '#FFFFFF', alinhar: 'center' });
    if (c) celula(doc, c, x, y + 34, W, H - 34, { principal: 15, detalhe: 11 });
    doc.rect(x, y, W, H).lineWidth(1).strokeColor(COR.pine).stroke();
  });
  y += H + 16;
  texto(doc, `Total na semana: ${linha.total}`, M, y, { w: LARGURA, tam: 14, negrito: true, cor: COR.pine });
  y += 22;
  if (m.legenda) doc.font('Helvetica').fontSize(10).fillColor(COR.cinza).text(m.legenda, M, y, { width: LARGURA });
  y = Math.max(doc.y, y) + 36;
  doc.lineWidth(0.8).strokeColor('#000000');
  doc.moveTo(M, y).lineTo(M + 240, y).stroke();
  doc.moveTo(M + 320, y).lineTo(M + 560, y).stroke();
  texto(doc, 'Responsável pela escala', M, y + 4, { w: 240, tam: 9, cor: COR.cinza });
  texto(doc, 'Colaborador(a): ciente', M + 320, y + 4, { w: 240, tam: 9, cor: COR.cinza });
  carimbos(doc, m);
  return terminar(doc);
}
