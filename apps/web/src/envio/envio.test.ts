import type { Cobertura } from '@escalafacil/tipos';
import { describe, expect, it, vi } from 'vitest';
import { enderecoDoWhatsAppWeb, enviadorDoAparelho, telefoneInternacional, type Aparelho } from './enviador.js';
import { mensagemDaCobertura, mensagemDaLoja, mensagemIndividual, periodo } from './mensagens.js';

const pdf = () => new File(['%PDF-1.4'], 'Escala.pdf', { type: 'application/pdf' });
const celular = (compartilhar = vi.fn(() => Promise.resolve())) => ({ compartilhar, podeCompartilhar: () => true, toque: true, abrir: vi.fn() });

describe('enviador do aparelho', () => {
  it('no celular, compartilha o arquivo PDF (o WhatsApp aparece na lista do aparelho)', async () => {
    const a = celular();
    const e = enviadorDoAparelho(a);
    expect(e.canal).toBe('compartilhar');
    const arquivo = pdf();
    expect(await e.enviar({ titulo: 'Escala', texto: 'Olá', arquivo })).toBe(true);
    expect(a.compartilhar).toHaveBeenCalledWith({ title: 'Escala', text: 'Olá', files: [arquivo] });
    expect(a.abrir).not.toHaveBeenCalled();
  });

  it('desistir do compartilhamento não é erro nem conta como envio', async () => {
    const e = enviadorDoAparelho(celular(vi.fn(() => Promise.reject(new DOMException('cancelou', 'AbortError')))));
    expect(await e.enviar({ titulo: 'x', texto: 'y', arquivo: pdf() })).toBe(false);
    const falha = enviadorDoAparelho(celular(vi.fn(() => Promise.reject(new Error('quebrou')))));
    await expect(falha.enviar({ titulo: 'x', texto: 'y' })).rejects.toThrow('não conseguiu compartilhar');
  });

  it('no computador (ou celular que não compartilha arquivo), abre o WhatsApp Web com a mensagem e o link', async () => {
    const aparelhos = [
      { toque: false, abrir: vi.fn(), compartilhar: vi.fn(() => Promise.resolve()), podeCompartilhar: () => true },
      { toque: true, abrir: vi.fn(), compartilhar: vi.fn(() => Promise.resolve()), podeCompartilhar: () => false },
      { toque: true, abrir: vi.fn() },
    ];
    for (const a of aparelhos) {
      const e = enviadorDoAparelho(a as Aparelho);
      expect(e.canal).toBe('whatsapp-web');
      expect(await e.enviar({ titulo: 'x', texto: 'Escala da semana', link: 'https://app/pdf/abc' })).toBe(true);
      const url = new URL(String(a.abrir.mock.calls[0]?.[0]));
      expect(url.origin + url.pathname).toBe('https://web.whatsapp.com/send');
      expect(url.searchParams.get('text')).toBe('Escala da semana\n\nhttps://app/pdf/abc');
    }
  });

  it('com o celular da pessoa, abre a conversa dela (com o 55 do Brasil)', () => {
    expect(telefoneInternacional('(81) 99000-0001')).toBe('5581990000001');
    expect(telefoneInternacional('5581990000001')).toBe('5581990000001');
    const url = new URL(enderecoDoWhatsAppWeb({ texto: 'oi', telefone: '8133334444' }));
    expect(url.searchParams.get('phone')).toBe('558133334444');
    expect(new URL(enderecoDoWhatsAppWeb({ texto: 'oi' })).searchParams.has('phone')).toBe(false);
  });
});

describe('mensagens prontas', () => {
  it('escala da loja e individual dizem a semana e a versão', () => {
    expect(periodo('2026-12-28')).toBe('28/12 a 03/01/2027');
    expect(mensagemDaLoja({ loja: 'Centro', semana: '2026-12-21', versao: 2 }).texto).toBe('Escala da semana de 21/12 a 27/12/2026: Centro (versão 2).');
    expect(mensagemIndividual({ loja: 'Centro', semana: '2026-12-21', versao: 1, nome: 'Ana Souza' }).texto).toMatch(/^Olá, Ana! Sua escala da semana de 21\/12/);
  });

  it('avisos de cobertura: pedido, aprovação e cancelamento (com o motivo)', () => {
    const base = {
      colaboradorId: 'ana', lojaBase: 'b', lojaDestino: 'a', nomeLojaBase: 'Bairro', nomeLojaDestino: 'Centro', dia: '2026-12-24',
      nome: 'Ana Souza', funcao: 'Caixa', turno: { nome: 'Manhã', inicio: '07:00', fim: '15:20' },
    } as unknown as Cobertura;
    const pedido = mensagemDaCobertura({ ...base, status: 'pedida' });
    expect(pedido.assunto).toBe('pedido');
    expect(pedido.texto).toContain('quinta, 24/12, turno Manhã (07:00 às 15:20). Aguardando aprovação.');
    expect(mensagemDaCobertura({ ...base, status: 'aprovada' }).texto).toBe('Cobertura aprovada: Ana Souza (Caixa), de Bairro, vai cobrir em Centro na quinta, 24/12, turno Manhã (07:00 às 15:20).');
    const cancelada = mensagemDaCobertura({ ...base, status: 'cancelada', motivo: 'Loja fechou' });
    expect(cancelada).toMatchObject({ assunto: 'cancelamento', titulo: 'Cobertura cancelada' });
    expect(cancelada.texto).toContain('Motivo: Loja fechou.');
  });
});
