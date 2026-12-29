// Janelas de férias, usadas na Escala e na Equipe: ver, marcar por período e cancelar.
import { estado } from '../app/nucleo.js';
import { detalhesDoErro, mensagemDeErro } from '../dados/erros.js';
import type { FeriasComId } from '../dados/ferias.js';
import { cancelarFerias, marcarFerias, type ResultadoDasFerias } from '../dados/funcoes.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { diaMes, esc, nomeDaSemana } from '../ui/html.js';

type Pessoa = { id: string; nome: string };
const ano = (iso: string) => iso.slice(0, 4);
/** "04/01 a 23/01/2027" (com os dois anos quando mudam). */
export const periodo = (f: { inicio: string; fim: string }): string =>
  `${diaMes(f.inicio)}${ano(f.inicio) === ano(f.fim) ? '' : `/${ano(f.inicio)}`} a ${diaMes(f.fim)}/${ano(f.fim)}`;

/** Conta o que aconteceu com as semanas publicadas e com as coberturas. */
function contar(feito: string, r: ResultadoDasFerias): void {
  const semanas = (lista: string[]) => lista.map(s => nomeDaSemana(s, estado.hoje));
  const pontos = [
    ...(r.reabertas.length ? [`Publique de novo: ${semanas(r.reabertas).join('; ')}. ${r.reabertas.length === 1 ? 'Ela voltou' : 'Elas voltaram'} para rascunho.`] : []),
    ...(r.passadas.length ? [`Sem mudança, porque já ${r.passadas.length === 1 ? 'passou' : 'passaram'}: ${semanas(r.passadas).join('; ')}.`] : []),
    ...(r.coberturas.length ? [`Atenção: já havia cobertura aprovada em outra loja em ${r.coberturas.map(diaMes).join(', ')}. Combine com a outra loja; se a pessoa não for mais, o dono ou o supervisor cancela em Coberturas.`] : []),
  ];
  if (pontos.length) confirmar({ titulo: feito, lista: pontos, acoes: [], cancelar: 'Entendi' });
  else avisar(`${feito}. A escala de todas as semanas do período já mostra a mudança.`);
}

/** Chama o servidor; se houver semana publicada no período, pergunta antes de reabrir. */
async function rodar(feito: string, chamada: (reabrir: boolean) => Promise<ResultadoDasFerias>): Promise<void> {
  try { contar(feito, await chamada(false)); } catch (e) {
    const semanas = detalhesDoErro<{ semanasPublicadas?: string[] }>(e)?.semanasPublicadas;
    if (!semanas?.length) { avisar(mensagemDeErro(e)); return; }
    confirmar({
      titulo: semanas.length === 1 ? 'Reabrir a semana publicada?' : `Reabrir ${semanas.length} semanas publicadas?`,
      texto: `${mensagemDeErro(e)} A versão publicada fica guardada no histórico, e depois é preciso publicar de novo.`,
      lista: semanas.map(s => nomeDaSemana(s, estado.hoje)),
      acoes: [{
        rotulo: 'Reabrir e continuar', espera: 'Reabrindo...',
        executar: async () => { try { contar(feito, await chamada(true)); } catch (x) { avisar(mensagemDeErro(x)); } },
      }],
    });
  }
}

export function abrirMarcarFerias(org: string, loja: string, pessoa: Pessoa, ferias: FeriasComId[], sugestao = estado.hoje): void {
  const marcadas = ferias.filter(f => f.colaboradorId === pessoa.id && f.fim >= estado.hoje);
  confirmar({
    titulo: `Marcar férias de ${pessoa.nome}`,
    texto: 'Vale para todas as semanas do período, montadas ou não. O primeiro e o último dia entram.',
    miolo: `${marcadas.length ? `<p class="muted">Já marcadas: ${marcadas.map(f => esc(periodo(f))).join('; ')}. Para cancelar, abra a pessoa na Escala.</p>` : ''}<div class="two">
      <label class="field">Primeiro dia<input id="ferInicio" name="inicio" class="in" type="date" required value="${esc(sugestao)}"/></label>
      <label class="field">Último dia<input id="ferFim" name="fim" class="in" type="date" required/></label></div>`,
    acoes: [{
      rotulo: 'Marcar férias', espera: 'Marcando...',
      executar: (_, dados) => rodar(`Férias de ${pessoa.nome} marcadas`, reabrir =>
        marcarFerias(org, loja, { colaboradorId: pessoa.id, inicio: String(dados.get('inicio')), fim: String(dados.get('fim')), reabrir })),
    }],
  });
}

export function abrirCancelarFerias(org: string, loja: string, pessoa: Pessoa, f: FeriasComId): void {
  confirmar({
    titulo: `Cancelar as férias de ${pessoa.nome}?`,
    texto: `${periodo(f)}. A escala volta a ser a que estava antes nesses dias.`,
    acoes: [{ rotulo: 'Cancelar as férias', espera: 'Cancelando...', executar: () => rodar(`Férias de ${pessoa.nome} canceladas`, reabrir => cancelarFerias(org, loja, f.id, reabrir)) }],
    cancelar: 'Voltar',
  });
}

/** Lista de férias da pessoa com os botões (as ações "ferias-marcar" e "ferias-cancelar" ficam na tela). */
export function blocoDeFerias(pessoa: Pessoa, ferias: FeriasComId[], pode: boolean): string {
  const dela = ferias.filter(f => f.colaboradorId === pessoa.id && f.fim >= estado.hoje);
  if (!dela.length && !pode) return '';
  return `
    <div class="stack" style="gap:8px">
      <h3>Férias</h3>
      ${dela.map(f => `<div class="between"><span>${esc(periodo(f))}</span>${pode ? `<button type="button" class="btn bare" data-acao="ferias-cancelar" data-id="${esc(f.id)}" aria-label="Cancelar as férias de ${esc(periodo(f))}">Cancelar</button>` : ''}</div>`).join('') || '<span class="muted">Nenhuma marcada.</span>'}
      ${pode ? `<button type="button" class="btn" style="align-self:flex-start" data-acao="ferias-marcar" data-colab="${esc(pessoa.id)}">Marcar férias</button>` : ''}
    </div>`;
}
