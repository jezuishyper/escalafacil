// Envio pelo WhatsApp atrás de uma interface: as telas só conhecem Enviador.enviar().
// Hoje o envio é feito pelo próprio aparelho de quem usa o app:
// - no celular, o compartilhamento do aparelho com o arquivo PDF (o WhatsApp aparece na lista);
// - no computador, o WhatsApp Web com a mensagem pronta e o link assinado.
// Para trocar pela API oficial do WhatsApp, basta outro Enviador (que chame o servidor): as telas não mudam.
import type { CanalDeEnvio } from '@escalafacil/tipos';

/** O que mandar. `arquivo` vai no compartilhamento do celular; `link`, na mensagem do WhatsApp Web. */
export type Conteudo = {
  titulo: string;
  texto: string;
  arquivo?: File;
  link?: string;
  /** Celular da pessoa (só números), quando ela autorizou: abre a conversa dela. */
  telefone?: string;
};

export interface Enviador {
  /** Por onde este enviador manda. Diz se ele precisa do arquivo ('compartilhar') ou do link ('whatsapp-web'). */
  readonly canal: CanalDeEnvio;
  /**
   * Abre o envio. true = abriu; false = a pessoa desistiu.
   * Precisa ser chamado direto do toque: o navegador só abre janela ou compartilhamento assim.
   */
  enviar(c: Conteudo): Promise<boolean>;
}

/** O que o enviador usa do navegador (nos testes, um de mentira). */
export type Aparelho = {
  compartilhar?: ((dados: ShareData) => Promise<void>) | undefined;
  podeCompartilhar?: ((dados: ShareData) => boolean) | undefined;
  /** Tela de toque (celular ou tablet). */
  toque: boolean;
  abrir: (url: string) => void;
};

export function aparelhoAtual(): Aparelho {
  const n = navigator;
  return {
    compartilhar: typeof n.share === 'function' ? d => n.share(d) : undefined,
    podeCompartilhar: typeof n.canShare === 'function' ? d => n.canShare(d) : undefined,
    toque: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    abrir: url => { window.open(url, '_blank', 'noopener'); },
  };
}

/** Celular com DDD, só números → com o 55 do Brasil na frente. */
export function telefoneInternacional(t: string): string {
  const n = t.replace(/\D/g, '');
  return n.length === 10 || n.length === 11 ? `55${n}` : n;
}

/** Endereço do WhatsApp Web com a mensagem pronta (e a conversa da pessoa, se houver o celular). */
export function enderecoDoWhatsAppWeb(c: Pick<Conteudo, 'texto' | 'link' | 'telefone'>): string {
  const texto = c.link ? `${c.texto}\n\n${c.link}` : c.texto;
  const q = new URLSearchParams();
  if (c.telefone) q.set('phone', telefoneInternacional(c.telefone));
  q.set('text', texto);
  return `https://web.whatsapp.com/send?${q.toString()}`;
}

/** O aparelho compartilha arquivo PDF? (celular com a função de compartilhar do sistema) */
function compartilhaArquivo(a: Aparelho): boolean {
  if (!a.toque || !a.compartilhar || !a.podeCompartilhar) return false;
  try { return a.podeCompartilhar({ files: [new File(['%PDF-'], 'teste.pdf', { type: 'application/pdf' })] }); } catch { return false; }
}

const desistiu = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** O envio de hoje: pelo próprio aparelho. */
export function enviadorDoAparelho(a: Aparelho = aparelhoAtual()): Enviador {
  const compartilhar = a.compartilhar;
  if (compartilhaArquivo(a) && compartilhar) {
    return {
      canal: 'compartilhar',
      async enviar(c) {
        const dados: ShareData = { title: c.titulo, text: c.texto, ...(c.arquivo ? { files: [c.arquivo] } : {}) };
        try {
          await compartilhar(dados);
          return true;
        } catch (e) {
          if (desistiu(e)) return false;
          throw new Error('O aparelho não conseguiu compartilhar. Tente de novo.', { cause: e });
        }
      },
    };
  }
  return {
    canal: 'whatsapp-web',
    enviar(c) {
      a.abrir(enderecoDoWhatsAppWeb(c));
      return Promise.resolve(true);
    },
  };
}
