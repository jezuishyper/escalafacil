import { describe, expect, it, vi } from 'vitest';
import { abrirTela, baixarDepois } from './abrir-tela.js';

const adiado = <T>() => { let ok: (v: T) => void = () => undefined; let nao: (e: Error) => void = () => undefined; const p = new Promise<T>((a, b) => { ok = a; nao = b; }); return { p, ok, nao }; };

describe('telas baixadas quando precisa', () => {
  it('quem troca de tela durante a espera fica com a última, mesmo se a primeira chegar depois', async () => {
    const aberta: string[] = [];
    let quer = '';
    const abrir = (nome: string, p: Promise<string>) => { quer = nome; return abrirTela({ baixar: () => p, valeAinda: () => quer === nome, abrir: m => aberta.push(m), esperando: () => undefined, falhou: () => aberta.push('falhou') }); };
    const a = adiado<string>();
    const b = adiado<string>();
    const abrindo = [abrir('a', a.p), abrir('b', b.p)];
    b.ok('b'); a.ok('a');
    await Promise.all(abrindo);
    expect(aberta).toEqual(['b']);
  });
  it('arquivo que não veio: mostra a falha, só se a pessoa ainda quer aquela tela', async () => {
    const falhou = vi.fn();
    const o = { baixar: () => Promise.reject(new Error('404')), abrir: vi.fn(), esperando: vi.fn(), falhou };
    await abrirTela({ ...o, valeAinda: () => true });
    await abrirTela({ ...o, valeAinda: () => false });
    expect(falhou).toHaveBeenCalledTimes(1);
    expect(o.abrir).not.toHaveBeenCalled();
  });
  it('"carregando" só aparece se demorar', async () => {
    vi.useFakeTimers();
    const esperando = vi.fn();
    const d = adiado<string>();
    const o = { valeAinda: () => true, abrir: () => undefined, falhou: () => undefined, esperando };
    await abrirTela({ ...o, baixar: () => Promise.resolve('x') });
    vi.advanceTimersByTime(1000);
    expect(esperando).not.toHaveBeenCalled();
    const lenta = abrirTela({ ...o, baixar: () => d.p });
    vi.advanceTimersByTime(1000);
    expect(esperando).toHaveBeenCalledTimes(1);
    d.ok('x'); await lenta;
    vi.useRealTimers();
  });
  it('baixar depois: uma por vez, e uma falha não para as outras', async () => {
    const ordem: string[] = [];
    await baixarDepois([() => { ordem.push('a'); return Promise.reject(new Error('x')); }, () => { ordem.push('b'); return Promise.resolve(); }], () => { ordem.push('livre'); return Promise.resolve(); });
    expect(ordem).toEqual(['livre', 'a', 'livre', 'b']);
  });
});
