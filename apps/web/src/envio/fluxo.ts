// Fluxo de baixar e enviar, usado pelas telas Escala e Coberturas.
// 1) Prepara (busca o link assinado e, no celular, o próprio arquivo PDF).
// 2) Mostra a janela com a mensagem e o aviso do registro; o toque em "Compartilhar" ou
//    "Abrir o WhatsApp Web" chama o Enviador (o navegador só abre isso direto de um toque).
// 3) Se o envio foi aberto, registra no servidor.
import type { Cobertura } from '@escalafacil/tipos';
import { lerDocumento } from '../dados/equipe.js';
import { mensagemDeErro } from '../dados/erros.js';
import { linkDoPdf, registrarEnvio, type DadosDoEnvio } from '../dados/funcoes.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { esc } from '../ui/html.js';
import { enviadorDoAparelho, type Conteudo, type Enviador } from './enviador.js';
import { AVISO_DO_REGISTRO, comValidade, mensagemDaCobertura, mensagemDaLoja, mensagemIndividual } from './mensagens.js';

/** Troque aqui para a API oficial do WhatsApp: as telas não mudam. */
let enviador: Enviador | undefined;
const oEnviador = (): Enviador => (enviador ??= enviadorDoAparelho());

export type QualPdf = {
  org: string; loja: string; semana: string; nomeLoja: string;
  /** Sem pessoa = PDF da loja. */
  pessoa?: { id: string; nome: string; consentimentoWhatsApp: boolean };
  /** Dono e gerente leem o celular (caixa Documentos). */
  veTelefone: boolean;
};

async function arquivo(link: string, nome: string): Promise<File> {
  const r = await fetch(link, { credentials: 'omit' });
  if (!r.ok) throw new Error((await r.text().catch(() => '')).trim() || 'Não deu para baixar o PDF. Tente de novo.');
  return new File([await r.blob()], nome, { type: 'application/pdf' });
}

/** Baixa o PDF (link de 15 minutos, usado na hora). */
export async function baixarPdf(q: QualPdf): Promise<void> {
  try {
    avisar('Baixando o PDF...');
    const l = await linkDoPdf(q.org, q.loja, q.semana, q.pessoa ? { colaboradorId: q.pessoa.id } : {});
    const f = await arquivo(l.link, l.nomeArquivo);
    const url = URL.createObjectURL(f);
    const a = Object.assign(document.createElement('a'), { href: url, download: l.nomeArquivo });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    avisar(`PDF baixado: ${l.nomeArquivo}`);
  } catch (e) {
    avisar(mensagemDeErro(e) === 'Algo deu errado. Tente de novo.' && e instanceof Error ? e.message : mensagemDeErro(e));
  }
}

function janela(o: { titulo: string; conteudo: Conteudo; canal: Enviador['canal']; destino?: string; registro: DadosDoEnvio; org: string; loja: string }): void {
  const rotulo = o.canal === 'compartilhar' ? 'Compartilhar' : 'Abrir o WhatsApp Web';
  const como = o.canal === 'compartilhar'
    ? `O aparelho abre a lista para compartilhar${o.conteudo.arquivo ? ' o arquivo PDF' : ''}. Escolha o WhatsApp e a conversa.`
    : `Abre o WhatsApp Web${o.destino ? ` na conversa de ${o.destino}` : ''} com a mensagem pronta${o.conteudo.link ? ' e o link do PDF' : ''}. Confira e toque em enviar lá.`;
  confirmar({
    titulo: o.titulo,
    miolo: `
      <p class="text">${esc(como)}</p>
      <div class="msg">${esc(o.conteudo.texto)}${o.conteudo.link ? `<br><span class="muted">${esc(o.conteudo.link)}</span>` : ''}</div>
      <p class="muted" style="margin:0">${esc(AVISO_DO_REGISTRO)}</p>`,
    acoes: [{
      rotulo,
      executar: async () => {
        let abriu: boolean;
        try { abriu = await oEnviador().enviar(o.conteudo); } catch (e) { avisar(e instanceof Error ? e.message : 'Não deu para enviar.'); return; }
        if (!abriu) return;
        try {
          await registrarEnvio(o.org, o.loja, o.registro);
          avisar('Envio registrado: o app guardou quem enviou, quando e qual versão. Ele não sabe se a mensagem chegou.');
        } catch (e) {
          avisar(`O envio foi aberto, mas não deu para registrar: ${mensagemDeErro(e)}`);
        }
      },
    }],
  });
}

/** Enviar a escala publicada: PDF da loja ou de uma pessoa. */
export async function enviarEscala(q: QualPdf): Promise<void> {
  const e = oEnviador();
  try {
    avisar('Preparando o envio...');
    const zap = e.canal === 'whatsapp-web';
    const l = await linkDoPdf(q.org, q.loja, q.semana, { ...(q.pessoa ? { colaboradorId: q.pessoa.id } : {}), para: zap ? 'whatsapp' : 'app' });
    const sobre = { loja: q.nomeLoja, semana: q.semana, versao: l.versao };
    const m = q.pessoa ? mensagemIndividual({ ...sobre, nome: q.pessoa.nome }) : mensagemDaLoja(sobre);
    // Só abre a conversa da pessoa se ela autorizou e quem envia pode ver o celular.
    const telefone = zap && q.pessoa?.consentimentoWhatsApp && q.veTelefone ? (await lerDocumento(q.org, q.loja, q.pessoa.id)).telefone : undefined;
    const conteudo: Conteudo = zap
      ? { titulo: m.titulo, texto: comValidade(m.texto, Math.round(l.validadeMin / 60)), link: new URL(l.link, location.origin).href, ...(telefone ? { telefone } : {}) }
      : { titulo: m.titulo, texto: m.texto, arquivo: await arquivo(l.link, l.nomeArquivo) };
    janela({
      titulo: q.pessoa ? `Enviar a escala de ${q.pessoa.nome}` : 'Enviar o PDF da loja',
      conteudo, canal: e.canal, ...(telefone && q.pessoa ? { destino: q.pessoa.nome } : {}), org: q.org, loja: q.loja,
      registro: { tipo: q.pessoa ? 'individual' : 'loja', canal: e.canal, semana: q.semana, ...(q.pessoa ? { colaboradorId: q.pessoa.id } : {}) },
    });
  } catch (err) {
    avisar(mensagemDeErro(err) === 'Algo deu errado. Tente de novo.' && err instanceof Error ? err.message : mensagemDeErro(err));
  }
}

/** Aviso de cobertura (pedido, aprovação, recusa ou cancelamento) pelo WhatsApp, do mesmo jeito. */
export function enviarAvisoDeCobertura(org: string, loja: string, c: Cobertura & { id: string }): void {
  const e = oEnviador();
  const m = mensagemDaCobertura(c);
  janela({
    titulo: `Enviar aviso: ${m.titulo.toLowerCase()}`,
    conteudo: { titulo: m.titulo, texto: m.texto }, canal: e.canal, org, loja,
    registro: { tipo: 'cobertura', canal: e.canal, coberturaId: c.id, assunto: m.assunto },
  });
}
