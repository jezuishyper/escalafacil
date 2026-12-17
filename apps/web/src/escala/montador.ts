// Roda dentro do Web Worker: só o motor, sem tela e sem banco.
import { montarSemana } from '@escalafacil/motor';
import type { Pedido, Resposta } from './montagem.js';

self.addEventListener('message', (ev: MessageEvent<Pedido>) => {
  const { id, entrada, opcoes } = ev.data;
  let r: Resposta;
  try { r = { id, linhas: montarSemana(entrada, opcoes) }; } catch (e) { r = { id, erro: e instanceof Error ? e.message : String(e) }; }
  self.postMessage(r);
});
