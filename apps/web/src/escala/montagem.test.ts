import { montarSemana, type EntradaMotor } from '@escalafacil/motor';
import { describe, expect, it, vi } from 'vitest';
import { criarMontador, type Pedido, type Resposta } from './montagem.js';

vi.mock('@escalafacil/motor', () => ({ montarSemana: vi.fn(() => ({ ana: [] })) }));
const entrada = { segunda: '2026-12-28' } as unknown as EntradaMotor;

/** Worker de mentira: guarda os pedidos e responde quando o teste manda. */
function falso() {
  const ouvintes: Record<string, (ev: unknown) => void> = {};
  const pedidos: Pedido[] = [];
  return {
    pedidos, terminate: vi.fn(), postMessage: (p: Pedido) => { pedidos.push(p); },
    addEventListener: (tipo: string, f: (ev: unknown) => void) => { ouvintes[tipo] = f; },
    responder: (r: Resposta) => ouvintes.message?.({ data: r }), quebrar: () => ouvintes.error?.({}),
  };
}
const com = (w: ReturnType<typeof falso>) => criarMontador(() => w as unknown as Worker);

describe('montar fora da tela principal', () => {
  it('pede ao worker e entrega a cada pedido a resposta dele, mesmo fora de ordem', async () => {
    const w = falso();
    const montar = com(w);
    const [a, b] = [montar(entrada, { manterManual: true }), montar(entrada)];
    expect(w.pedidos[0]).toMatchObject({ entrada, opcoes: { manterManual: true } });
    w.responder({ id: w.pedidos[1]?.id ?? 0, linhas: { b: [] } });
    w.responder({ id: w.pedidos[0]?.id ?? 0, linhas: { a: [] } });
    expect([await a, await b]).toEqual([{ a: [] }, { b: [] }]);
    expect(montarSemana).not.toHaveBeenCalled();
  });
  it('erro do motor chega a quem pediu', async () => {
    const w = falso();
    const r = com(w)(entrada);
    w.responder({ id: w.pedidos[0]?.id ?? 0, erro: 'sem pacote' });
    await expect(r).rejects.toThrow('sem pacote');
  });
  it('se o worker quebra ou nem abre, monta na própria tela', async () => {
    const w = falso();
    const r = com(w)(entrada);
    w.quebrar();
    expect(await r).toEqual({ ana: [] });
    expect(await criarMontador(() => { throw new Error('sem Worker'); })(entrada)).toEqual({ ana: [] });
  });
});
