// Monta a semana fora da tela principal (Web Worker): a tela continua respondendo enquanto o motor calcula.
// Se o navegador não abrir o worker (muito antigo, ou sem internet na primeira vez), monta aqui mesmo.
import { montarSemana, type EntradaMotor, type Linhas, type OpcoesMontagem } from '@escalafacil/motor';

export type Pedido = { id: number; entrada: EntradaMotor; opcoes: OpcoesMontagem };
export type Resposta = { id: number; linhas: Linhas } | { id: number; erro: string };
type Trabalhador = Pick<Worker, 'postMessage' | 'addEventListener' | 'terminate'>;
type Espera = { pedido: Pedido; pronto: (l: Linhas) => void; falhar: (e: unknown) => void };

export function criarMontador(abrir: () => Trabalhador): (entrada: EntradaMotor, opcoes?: OpcoesMontagem) => Promise<Linhas> {
  let worker: Trabalhador | undefined;
  let semWorker = false;
  let proximo = 1;
  const esperando = new Map<number, Espera>();

  const aqui = ({ pedido, pronto, falhar }: Espera) => {
    // A pausa deixa a tela mostrar "Montando a escala..." antes de ocupar o navegador.
    setTimeout(() => { try { pronto(montarSemana(pedido.entrada, pedido.opcoes)); } catch (e) { falhar(e); } }, 50);
  };
  const desistir = () => {
    semWorker = true;
    worker?.terminate();
    worker = undefined;
    const pendentes = [...esperando.values()];
    esperando.clear();
    pendentes.forEach(aqui);
  };
  const ligar = (): Trabalhador => {
    const w = abrir();
    w.addEventListener('message', ev => {
      const r = (ev as MessageEvent<Resposta>).data;
      const e = esperando.get(r.id);
      if (!e) return;
      esperando.delete(r.id);
      if ('linhas' in r) e.pronto(r.linhas); else e.falhar(new Error(r.erro));
    });
    w.addEventListener('error', desistir);
    w.addEventListener('messageerror', desistir);
    return w;
  };

  return (entrada, opcoes = {}) => new Promise((pronto, falhar) => {
    const espera: Espera = { pedido: { id: proximo++, entrada, opcoes }, pronto, falhar };
    if (semWorker) { aqui(espera); return; }
    esperando.set(espera.pedido.id, espera);
    try {
      worker ??= ligar();
      worker.postMessage(espera.pedido);
    } catch { desistir(); }
  });
}

export const montarForaDaTela = criarMontador(() => new Worker(new URL('./montador.ts', import.meta.url), { type: 'module' }));
