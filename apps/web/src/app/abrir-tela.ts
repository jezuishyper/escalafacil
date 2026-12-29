// Telas que o navegador baixa só quando precisa (o app abre mais leve). Três cuidados:
// - quem troca de tela durante a espera fica com a última que pediu;
// - se o arquivo não vier (sem internet, ou versão antiga aberta depois de uma publicação), aparece o recarregar;
// - "carregando" só depois de um instante, para a tela já baixada não piscar.

/** Espera antes de mostrar "carregando": a tela que já está na memória chega antes disso. */
const PISCAR_MS = 150;

export async function abrirTela<T>(o: {
  baixar: () => Promise<T>;
  /** Ainda é a tela que a pessoa quer? */
  valeAinda: () => boolean;
  abrir: (modulo: T) => void;
  esperando: () => void;
  falhou: () => void;
}): Promise<void> {
  const espera = setTimeout(() => { if (o.valeAinda()) o.esperando(); }, PISCAR_MS);
  try {
    const m = await o.baixar();
    clearTimeout(espera);
    if (o.valeAinda()) o.abrir(m);
  } catch {
    clearTimeout(espera);
    if (o.valeAinda()) o.falhou();
  }
}

/** Baixa as telas uma a uma, sem disputar com a que está abrindo. Assim elas também abrem se a internet cair depois. */
export async function baixarDepois(telas: (() => Promise<unknown>)[], quandoLivre: () => Promise<void>): Promise<void> {
  for (const baixar of telas) {
    await quandoLivre();
    await baixar().catch(() => undefined); // sem internet: baixa quando a pessoa abrir
  }
}
