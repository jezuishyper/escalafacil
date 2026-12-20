// Deixa o Node rodar os .ts do app direto (gerar-modelo.mjs): o código importa "./x.js", e o arquivo é "./x.ts".
import { registerHooks } from 'node:module';

registerHooks({
  resolve(especificador, contexto, proximo) {
    try { return proximo(especificador, contexto); } catch (e) {
      if (especificador.startsWith('.') && especificador.endsWith('.js')) return proximo(`${especificador.slice(0, -3)}.ts`, contexto);
      throw e;
    }
  },
});
