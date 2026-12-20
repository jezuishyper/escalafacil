// Configuração da loja: horário, turnos, setores e mínimos, feriados e regras. Grava: dono e supervisor.
// Os alertas dos turnos vêm do motor (conferirTurno / ajustarTurno): a tela não repete regra.
import { ajustarTurno, conferirTurno, escolherPacote, formatarHoras, NOMES_DIAS_COMPLETOS, segundaDaSemana, somarDias, type PacoteRegras } from '@escalafacil/motor';
import type { ConfigLoja, FeriadoDaLoja, RegraFeriado, Setor, Turno } from '@escalafacil/tipos';
import { estado, redesenhar, type Tela } from '../app/nucleo.js';
import { mensagemDeErro } from '../dados/erros.js';
import { observarEquipe, type ColaboradorComId } from '../dados/equipe.js';
import { lerPacotes, lojaGravavel, observarConfig, observarLoja, salvarConfig, type LojaComId } from '../dados/lojas.js';
import { codigoAoMudarNome, conferirCodigos, normalizarCodigo } from '../loja/codigo-turno.js';
import { aplicarAosDiasAbertos, horarioSugerido } from '../loja/horario-loja.js';
import { lerAbaLoja, lerXlsxLoja, MAX_TURNOS, planejarConfig, type PlanoDaConfig } from '../loja/importar-config.js';
import { configParaSalvar } from '../loja/salvar-config.js';
import { lerCsv } from '../equipe/importacao.js';
import { avisar, confirmar } from '../ui/avisos.js';
import { ICONE, carregando, diaMes, esc, falhou, se } from '../ui/html.js';

const REGRAS: { v: RegraFeriado; rotulo: string; dica: string }[] = [
  { v: 'CLOSED', rotulo: 'Loja fechada', dica: 'Ninguém trabalha; não conta como folga da semana.' },
  { v: 'OPEN_COMP', rotulo: 'Abre, com adicional ou folga', dica: 'Quem trabalha recebe adicional de 100% ou folga de compensação.' },
  { v: 'OPEN_NORMAL', rotulo: 'Dia normal', dica: 'A cidade ou a convenção não tratam como feriado para a loja.' },
];
const novoId = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;

/** Importar a configuração por planilha (aba "Loja"): escolher o arquivo, ver a prévia, confirmar. */
type ImportacaoDaConfig = { etapa: 'escolher' | 'lendo' | 'previa' | 'gravando'; arquivo: string; erros: string[]; plano: PlanoDaConfig | null };
/** Texto do arquivo: CSV do Excel em português costuma vir em Windows-1252, não em UTF-8. */
function decodificar(buf: ArrayBuffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
const copiar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function telaLoja(lojaId: string): Tela {
  const org = estado.org;
  const s = {
    loja: undefined as LojaComId | null | undefined,
    salva: undefined as ConfigLoja | null | undefined,
    rascunho: null as ConfigLoja | null,
    equipe: [] as ColaboradorComId[],
    pacotes: [] as PacoteRegras[],
    mudouFora: false,
    erro: '',
    salvando: false,
    problemas: [] as string[],
    /** "Mesmo horário todos os dias": o que a pessoa digitou (null = sugerir pelos dias abertos). */
    mesmo: null as { inicio: string; fim: string } | null,
    novoFeriado: { data: '', nome: '', abrangencia: 'MUNICIPAL' as FeriadoDaLoja['abrangencia'], regra: 'CLOSED' as RegraFeriado },
    imp: null as ImportacaoDaConfig | null,
  };
  const pode = () => ['dono', 'supervisor'].includes(estado.membro?.papel ?? '') && lojaGravavel(s.loja);
  const sujo = () => !!s.rascunho && JSON.stringify(s.rascunho) !== JSON.stringify(s.salva);
  const pacoteDeHoje = () => (s.pacotes.length ? escolherPacote(s.pacotes, segundaDaSemana(estado.hoje), { antecipar: !!s.rascunho?.anteciparFase40h }) : null);

  function validar(c: ConfigLoja): string[] {
    const p: string[] = [];
    c.dias.forEach(d => { if (d.aberto && (!d.inicio || !d.fim)) p.push(`${NOMES_DIAS_COMPLETOS[d.dia] ?? ''}: preencha abertura e fechamento.`); });
    if (!c.dias.some(d => d.aberto)) p.push('A loja precisa abrir pelo menos um dia.');
    if (!c.turnos.length) p.push('Cadastre pelo menos um turno.');
    c.turnos.forEach((t, i) => {
      if (!t.nome.trim() || !t.inicio || !t.fim) p.push(`Turno ${i + 1}: preencha nome, início e fim.`);
      if (t.pausaMin < 0 || t.pausaMin > 180) p.push(`Turno ${t.nome || i + 1}: pausa entre 0 e 180 minutos.`);
    });
    p.push(...conferirCodigos(c.turnos));
    if (!c.setores.length) p.push('Cadastre pelo menos um setor.');
    c.setores.forEach((x, i) => {
      if (!x.nome.trim()) p.push(`Setor ${i + 1}: preencha o nome.`);
      if (!Number.isInteger(x.minimo) || x.minimo < 0 || x.minimo > 50) p.push(`Setor ${x.nome || i + 1}: mínimo entre 0 e 50 pessoas.`);
    });
    return p;
  }

  async function salvar(): Promise<void> {
    const c = s.rascunho;
    const antes = s.salva;
    if (!c || !antes || !pode()) return;
    s.problemas = validar(c);
    if (s.problemas.length) { redesenhar(); return; }
    // Histórico de horários e turnos arquivados: ver loja/salvar-config.ts.
    const nova = configParaSalvar(antes, c, estado.hoje);
    s.salvando = true; redesenhar();
    try {
      await salvarConfig(org, lojaId, nova);
      // O que foi salvo vira a base da tela (inclui o histórico de turnos): sem isto ela diria que falta salvar.
      s.salva = nova; s.rascunho = copiar(nova);
      s.mudouFora = false;
      avisar('Configuração salva. Vale para rascunhos e próximas semanas. As que já foram publicadas ficam com os horários delas.');
    } catch (e) { avisar(mensagemDeErro(e)); }
    s.salvando = false; redesenhar();
  }

  // ---------- importar configuração ----------
  async function lerArquivo(arquivo: File): Promise<void> {
    const atual = s.salva;
    const pacote = pacoteDeHoje();
    if (!s.imp || !atual) return;
    s.imp = { etapa: 'lendo', arquivo: arquivo.name, erros: [], plano: null };
    redesenhar();
    try {
      if (!pacote) throw new Error('As regras de trabalho ainda estão carregando. Espere um pouco e escolha o arquivo de novo.');
      if (arquivo.size > 5 * 1024 * 1024) throw new Error('O arquivo passa de 5 MB. Deixe só as abas Loja e Equipe e tente de novo.');
      const buf = await arquivo.arrayBuffer();
      const tabela = /\.(xlsx|xls|ods)$/i.test(arquivo.name) ? await lerXlsxLoja(buf) : lerCsv(decodificar(buf));
      const lida = lerAbaLoja(tabela);
      const r = lida.erros.length ? { plano: null, erros: lida.erros } : planejarConfig(atual, lida.lida, { pacote, equipe: s.equipe, novoId });
      s.imp = { etapa: r.plano ? 'previa' : 'escolher', arquivo: arquivo.name, erros: r.erros, plano: r.plano };
    } catch (e) {
      s.imp = { etapa: 'escolher', arquivo: '', erros: [e instanceof Error && !('code' in e) ? e.message : 'Não deu para ler o arquivo. Salve como XLSX ou CSV e tente de novo.'], plano: null };
    }
    redesenhar();
  }

  async function gravarImportacao(): Promise<void> {
    const imp = s.imp;
    const antes = s.salva;
    if (!imp?.plano || !antes || !pode()) return;
    // Histórico de horários e turnos arquivados: o mesmo caminho do "Salvar mudanças" (loja/salvar-config.ts).
    const nova = configParaSalvar(antes, imp.plano.nova, estado.hoje);
    s.imp = { ...imp, etapa: 'gravando' };
    redesenhar();
    try {
      await salvarConfig(org, lojaId, nova);
      s.salva = nova; s.rascunho = copiar(nova); s.mudouFora = false; s.mesmo = null; s.problemas = [];
      s.imp = null;
      avisar('Configuração importada e salva. Vale para rascunhos e próximas semanas. As que já foram publicadas ficam com os horários delas.');
    } catch (e) {
      avisar(mensagemDeErro(e));
      s.imp = { ...imp, etapa: 'previa' };
    }
    redesenhar();
  }

  function painelImportacao(imp: ImportacaoDaConfig): string {
    const cab = `<div class="between"><h2 id="impTitulo">Importar configuração</h2><button type="button" class="link" data-acao="fechar-importacao">Fechar</button></div>`;
    const erros = imp.erros.length ? `<div class="alert" role="alert"><b>Corrija na planilha e escolha o arquivo de novo${imp.arquivo ? ` (${esc(imp.arquivo)})` : ''}:</b><br>${imp.erros.map(esc).join('<br>')}</div>` : '';
    if (imp.etapa === 'escolher' || imp.etapa === 'lendo' || !imp.plano) {
      return `<section class="card pad stack" aria-labelledby="impTitulo">${cab}${erros}
        <p class="text">Use a aba <b>Loja</b> da planilha modelo (tela Equipe &gt; Importar planilha &gt; Baixar modelo): horário de funcionamento, de 1 a ${MAX_TURNOS} turnos e os setores com o mínimo de pessoas.
          Nada é gravado antes de você ver a prévia.</p>
        <p class="text">Turnos e setores que já existem são reconhecidos pelo código ou pelo nome. Importar de novo nunca apaga turno nem setor com pessoas: o turno que sair vai para os arquivados, e o setor com pessoas fica.</p>
        <div class="row">
          <label class="btn main" for="arquivoConfig">${imp.etapa === 'lendo' ? 'Lendo...' : 'Escolher arquivo (XLSX ou CSV)'}</label>
          <input id="arquivoConfig" type="file" class="sr" accept=".xlsx,.xls,.ods,.csv,text/csv" data-mudar="arquivo-config" ${se(imp.etapa === 'lendo', 'disabled')}/>
        </div>
      </section>`;
    }
    const p = imp.plano;
    const lista = (itens: string[]) => (itens.length ? `<ul class="text">${itens.map(i => `<li>${i}</li>`).join('')}</ul>` : '<p class="muted">Sem mudança.</p>');
    const pessoas = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
    const horario = p.dias.length ? lista(p.dias.map(d => `<b>${esc(NOMES_DIAS_COMPLETOS[d.dia] ?? '')}:</b> ${esc(d.antes)} → ${esc(d.depois)}`)) : '<p class="muted">Sem mudança (ou a planilha não traz o horário).</p>';
    const turnos = p.turnos ? lista(p.turnos.map(t => {
      const n = `${esc(t.turno.nome)} (${esc(t.turno.codigo || '—')}) ${esc(t.turno.inicio)}–${esc(t.turno.fim)}, pausa ${t.turno.pausaMin} min`;
      if (t.tipo === 'novo') return `<span class="tag ok">Novo</span> ${n}`;
      if (t.tipo === 'igual') return `<span class="tag neutro">Igual</span> ${n}`;
      if (t.tipo === 'arquivado') return `<span class="tag warn">Arquivado</span> ${n}${t.pessoas ? ` — ${pessoas(t.pessoas)} com este turno de costume: até você mudar na Equipe (ou importar a equipe), a montagem usa o 1º turno da loja para elas` : ''}`;
      return `<span class="tag">${t.tipo === 'volta' ? 'Volta dos arquivados' : 'Alterado'}</span> ${n}${t.mudancas.length ? `: ${esc(t.mudancas.join('; '))}` : ''}`;
    })) : '<p class="muted">A planilha não traz turnos: ficam como estão.</p>';
    const setores = p.setores ? lista(p.setores.map(x => {
      const n = `${esc(x.setor.nome)}, mínimo ${x.setor.minimo} ${x.setor.modoMinimo === 'turno' ? 'por turno' : 'por dia'}`;
      if (x.tipo === 'novo') return `<span class="tag ok">Novo</span> ${n}`;
      if (x.tipo === 'igual') return `<span class="tag neutro">Igual</span> ${n}`;
      if (x.tipo === 'tirado') return `<span class="tag warn">Sai</span> ${esc(x.setor.nome)} (ninguém está nele)`;
      if (x.tipo === 'mantido') return `<span class="tag">Fica</span> ${esc(x.setor.nome)} — não está na planilha, mas tem ${pessoas(x.pessoas)}: mude o setor delas na Equipe antes de tirar`;
      return `<span class="tag">Alterado</span> ${n}: ${esc(x.mudancas.join('; '))}`;
    })) : '<p class="muted">A planilha não traz setores: ficam como estão.</p>';
    const modo = p.modo ? `<p class="text"><b>Mínimo de pessoas:</b> ${p.modo.antes === 'turnos' ? 'por turno' : 'por dia'} → ${p.modo.depois === 'turnos' ? 'por turno (algum setor conta por turno)' : 'por dia'}.</p>` : '';
    return `<section class="card pad stack" aria-labelledby="impTitulo">${cab}
      <p class="muted">Arquivo: ${esc(imp.arquivo)}</p>
      ${p.nada ? '<div class="alert" role="status">A planilha é igual à configuração de hoje: nada para gravar.</div>' : ''}
      <h3>Horário de funcionamento</h3>${horario}
      <h3>Turnos</h3>${turnos}
      <h3>Setores e mínimos</h3>${setores}
      ${modo}
      <p class="muted">Feriados e regras de trabalho não mudam. As semanas já publicadas ficam com os horários delas.</p>
      <div class="row">
        <button type="button" class="btn main" data-acao="gravar-config" ${se(p.nada || imp.etapa === 'gravando', 'disabled')}>${imp.etapa === 'gravando' ? 'Gravando...' : 'Confirmar e gravar'}</button>
        <button type="button" class="btn bare" data-acao="importar-config">Escolher outro arquivo</button>
      </div>
    </section>`;
  }

  // ---------- desenho ----------
  const secao = (id: string, titulo: string, texto: string, miolo: string) => `
    <section class="card sec" aria-labelledby="${id}">
      <div><h2 id="${id}">${titulo}</h2>${texto}</div>
      <div class="blocks">${miolo}</div>
    </section>`;
  const ro = () => se(!pode(), 'disabled');

  function horario(c: ConfigLoja): string {
    const m = s.mesmo ?? horarioSugerido(c.dias);
    const todos = pode() ? `
      <div class="mesmo" role="group" aria-labelledby="mesmoTitulo">
        <div><b id="mesmoTitulo">Mesmo horário todos os dias</b><small>Digite uma vez e aplique aos dias abertos. Depois ajuste um dia abaixo, se precisar.</small></div>
        <div class="row" style="flex-wrap:nowrap">
          <label class="sr" for="abTodos">Abre</label><input id="abTodos" class="in" type="time" value="${esc(m.inicio)}" data-mudar="mesmo-hora" data-campo="inicio"/>
          <span aria-hidden="true">às</span>
          <label class="sr" for="feTodos">Fecha</label><input id="feTodos" class="in" type="time" value="${esc(m.fim)}" data-mudar="mesmo-hora" data-campo="fim"/>
        </div>
        <button type="button" class="btn" data-acao="aplicar-horario">Aplicar aos dias abertos</button>
      </div>` : '';
    return secao('sHorario', 'Horário de funcionamento', '<span>Dias fechados não entram na escala.</span>', todos + c.dias.map(d => `
      <div class="hour">
        <label class="check"><input type="checkbox" data-mudar="dia-aberto" data-dia="${d.dia}" ${se(d.aberto, 'checked')} ${ro()}/><span>${NOMES_DIAS_COMPLETOS[d.dia] ?? ''}</span></label>
        ${d.aberto ? `<div class="row" style="flex-wrap:nowrap">
          <label class="sr" for="ab${d.dia}">Abre</label><input id="ab${d.dia}" class="in" type="time" value="${esc(d.inicio)}" data-mudar="dia-hora" data-dia="${d.dia}" data-campo="inicio" ${ro()}/>
          <span aria-hidden="true">às</span>
          <label class="sr" for="fe${d.dia}">Fecha</label><input id="fe${d.dia}" class="in" type="time" value="${esc(d.fim)}" data-mudar="dia-hora" data-dia="${d.dia}" data-campo="fim" ${ro()}/>
        </div>` : '<span class="muted">Fechada</span>'}
      </div>`).join(''));
  }

  function turnos(c: ConfigLoja): string {
    const pacote = pacoteDeHoje();
    return secao('sTurnos', 'Turnos', `<span>Horários de trabalho. A pausa é descontada das horas. O código (até 3 letras ou números) aparece na escala e serve para a planilha.</span>
      <span>Mudanças valem para os rascunhos e as próximas semanas. Semanas já publicadas ficam com os horários delas.</span>
      ${pacote ? `<span>Limite de hoje: ${formatarHoras(pacote.limiteDiarioMin)} por dia e ${formatarHoras(pacote.limiteSemanalMin)} por semana.</span>` : ''}`, `
      <div class="seg" role="radiogroup" aria-label="Mínimo de pessoas">
        <label><input type="radio" name="modo" value="unico" data-mudar="modo" ${se(c.modo === 'unico', 'checked')} ${ro()}/>Mínimo por dia<small>Conta quem trabalha no dia</small></label>
        <label><input type="radio" name="modo" value="turnos" data-mudar="modo" ${se(c.modo === 'turnos', 'checked')} ${ro()}/>Mínimo por turno<small>Cada turno precisa de gente</small></label>
      </div>
      <div class="lines">${c.turnos.map((t, i) => {
        const alertas = pacote ? conferirTurno(t, pacote) : [];
        return `<div class="stack" style="gap:6px">
          <div class="ln shift">
            <label class="field"><span>Nome</span><input id="tn${i}" class="in" value="${esc(t.nome)}" maxlength="30" data-mudar="turno" data-i="${i}" data-campo="nome" ${ro()}/></label>
            <label class="field codigo"><span>Código</span><input id="tc${i}" class="in" value="${esc(t.codigo)}" maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck="false" data-mudar="turno" data-i="${i}" data-campo="codigo" ${ro()}/></label>
            <label class="field"><span>Início</span><input id="ti${i}" class="in" type="time" value="${esc(t.inicio)}" data-mudar="turno" data-i="${i}" data-campo="inicio" ${ro()}/></label>
            <label class="field"><span>Fim</span><input id="tf${i}" class="in" type="time" value="${esc(t.fim)}" data-mudar="turno" data-i="${i}" data-campo="fim" ${ro()}/></label>
            <label class="field"><span>Pausa (min)</span><input id="tp${i}" class="in" type="number" min="0" max="180" step="5" value="${t.pausaMin}" data-mudar="turno" data-i="${i}" data-campo="pausaMin" ${ro()}/></label>
            ${pode() ? `<button type="button" class="btn icon" aria-label="Tirar o turno ${esc(t.nome)}" data-acao="tirar-turno" data-i="${i}">✕</button>` : '<span></span>'}
          </div>
          ${alertas.length ? `<div class="alert">${alertas.map(a => esc(a.mensagem)).join('<br>')}
            ${pode() ? `<button type="button" class="btn" data-acao="ajustar-turno" data-i="${i}">Ajustar ao limite da lei</button>` : ''}</div>` : ''}
        </div>`;
      }).join('')}</div>
      ${pode() && c.turnos.length < 20 ? '<button type="button" class="btn" style="align-self:flex-start" data-acao="mais-turno">Adicionar turno</button>' : ''}`);
  }

  function setores(c: ConfigLoja): string {
    const porTurno = c.modo === 'turnos' && c.turnos.length > 1;
    return secao('sSetores', 'Setores e mínimos', '<span>Quantas pessoas cada setor precisa. A escala avisa quando falta gente.</span>', `
      <div class="lines">${c.setores.map((x, i) => {
        const gente = s.equipe.filter(p => p.ativo && p.setor === x.id).length;
        return `<div class="ln sector ${se(porTurno, 'per')}">
          <label class="field"><span>Setor</span><input id="sn${i}" class="in" value="${esc(x.nome)}" maxlength="40" data-mudar="setor" data-i="${i}" data-campo="nome" ${ro()}/></label>
          <label class="field"><span>Mínimo</span><input id="sm${i}" class="in" type="number" min="0" max="50" value="${x.minimo}" data-mudar="setor" data-i="${i}" data-campo="minimo" ${ro()}/></label>
          ${porTurno ? `<label class="field"><span>Contar</span><select id="so${i}" class="in" data-mudar="setor" data-i="${i}" data-campo="modoMinimo" ${ro()}>
            <option value="dia" ${se(x.modoMinimo === 'dia', 'selected')}>por dia</option><option value="turno" ${se(x.modoMinimo === 'turno', 'selected')}>por turno</option></select></label>` : ''}
          ${pode() ? `<button type="button" class="btn icon" aria-label="Tirar o setor ${esc(x.nome)}${gente ? ` (${gente} pessoas)` : ''}" data-acao="tirar-setor" data-i="${i}">✕</button>` : '<span></span>'}
        </div>`;
      }).join('')}</div>
      ${pode() ? '<button type="button" class="btn" style="align-self:flex-start" data-acao="mais-setor">Adicionar setor</button>' : ''}`);
  }

  function feriados(c: ConfigLoja): string {
    const ate = somarDias(estado.hoje, 400);
    const proximos = c.feriados.filter(f => f.data >= estado.hoje && f.data <= ate).sort((a, b) => a.data.localeCompare(b.data));
    const nf = s.novoFeriado;
    return secao('sFeriados', 'Feriados', `<span>O que a loja faz em cada feriado. Os nacionais já vêm cadastrados; inclua os da cidade e do estado.</span>
      <details class="nota"><summary>O que cada opção quer dizer</summary><p class="muted">${REGRAS.map(r => `<b>${r.rotulo}:</b> ${r.dica}`).join('<br>')}</p></details>`, `
      <div>${proximos.length ? proximos.map(f => `
        <div class="holrow">
          <time datetime="${f.data}">${diaMes(f.data)}<small>${f.data.slice(0, 4)}</small></time>
          <div><b>${esc(f.nome)}</b><div class="muted">${f.abrangencia === 'NACIONAL' ? 'Nacional' : f.abrangencia === 'ESTADUAL' ? 'Estadual' : 'Municipal'}</div></div>
          <label class="sr" for="fr-${esc(f.id)}">Regra de ${esc(f.nome)}</label>
          <select id="fr-${esc(f.id)}" class="in" data-mudar="feriado-regra" data-id="${esc(f.id)}" ${ro()}>
            ${REGRAS.map(r => `<option value="${r.v}" ${se(r.v === f.regra, 'selected')}>${r.rotulo}</option>`).join('')}</select>
          ${pode() && f.abrangencia !== 'NACIONAL' ? `<button type="button" class="btn icon" aria-label="Tirar ${esc(f.nome)}" data-acao="tirar-feriado" data-id="${esc(f.id)}">✕</button>` : '<span></span>'}
        </div>`).join('') : '<p class="muted">Nenhum feriado nos próximos meses.</p>'}</div>
      ${pode() ? `<form class="stack" style="gap:10px" data-acao="mais-feriado">
        <h3>Incluir feriado da cidade ou do estado</h3>
        <div class="two">
          <label class="field">Data<input id="nf-data" class="in" type="date" required min="${estado.hoje}" value="${esc(nf.data)}" data-mudar="nf" data-campo="data"/></label>
          <label class="field">Nome<input id="nf-nome" class="in" required maxlength="60" value="${esc(nf.nome)}" data-mudar="nf" data-campo="nome" placeholder="Ex.: Aniversário da cidade"/></label>
        </div>
        <div class="two">
          <label class="field">É feriado<select id="nf-abr" class="in" data-mudar="nf" data-campo="abrangencia">
            <option value="MUNICIPAL" ${se(nf.abrangencia === 'MUNICIPAL', 'selected')}>Municipal</option><option value="ESTADUAL" ${se(nf.abrangencia === 'ESTADUAL', 'selected')}>Estadual</option></select></label>
          <label class="field">A loja<select id="nf-regra" class="in" data-mudar="nf" data-campo="regra">
            ${REGRAS.map(r => `<option value="${r.v}" ${se(r.v === nf.regra, 'selected')}>${r.rotulo}</option>`).join('')}</select></label>
        </div>
        <button type="submit" class="btn" style="align-self:flex-start">Incluir feriado</button>
      </form>` : ''}`);
  }

  function regras(c: ConfigLoja): string {
    const p = pacoteDeHoje();
    return secao('sRegras', 'Regras de trabalho', '<span>Os limites vêm da lei (EC 141/2026) e mudam sozinhos na data certa.</span>', `
      ${p ? `<dl class="facts">
        <div><dt>Limite semanal</dt><dd>${formatarHoras(p.limiteSemanalMin)}</dd></div>
        <div><dt>Limite por dia</dt><dd>${formatarHoras(p.limiteDiarioMin)}</dd></div>
        <div><dt>Folgas por semana</dt><dd>${p.folgasPorSemana}</dd></div>
        <div><dt>Dias seguidos (máximo)</dt><dd>${p.maxDiasSeguidos}</dd></div>
      </dl>` : '<p class="muted">Carregando as regras...</p>'}
      <label class="check"><input type="checkbox" data-mudar="antecipar" ${se(c.anteciparFase40h, 'checked')} ${ro()}/>
        <span>Adiantar a jornada de 40h (a lei só exige a partir de 16/12/2027)</span></label>`);
  }

  const falhar = (e: unknown) => { s.erro = mensagemDeErro(e); redesenhar(); };
  const mexer = (f: (c: ConfigLoja) => void) => { if (s.rascunho && pode()) { f(s.rascunho); s.problemas = []; redesenhar(); } };

  return {
    desenhar() {
      if (s.erro) return falhou(s.erro);
      if (s.loja === null) return falhou('Loja não encontrada ou sem acesso.');
      if (s.loja === undefined || s.salva === undefined) return carregando('Carregando a loja...');
      const c = s.rascunho;
      if (!c) return falhou('A configuração desta loja não foi encontrada. Fale com o suporte: suporteescalafacil5x2@gmail.com.');
      const l = s.loja;
      return `
        <div class="between">
          <div><h1>${esc(l.nome)}</h1><p class="muted">${esc(l.cidade)}/${esc(l.uf)} · ${l.segmento === 'comercio' ? 'Comércio' : 'Serviços'}${l.cnpj ? ` · CNPJ ${esc(l.cnpj)}` : ''}</p></div>
          <span class="tag ${se(!lojaGravavel(l), 'warn')}">${{ teste: 'Em teste', ativa: 'Assinatura ativa', suspensa: 'Assinatura suspensa', cancelada: 'Assinatura cancelada' }[l.assinatura.status]}</span>
        </div>
        ${!lojaGravavel(l) ? '<div class="alert" role="status">Com a assinatura fora do ar, a configuração fica só para consulta.</div>' : ''}
        ${s.mudouFora && sujo() ? '<div class="alert" role="status">Outra pessoa salvou a configuração enquanto você editava. Se você salvar, a sua versão fica valendo.</div>' : ''}
        ${pode() && !s.imp ? '<div class="row"><button type="button" class="btn" data-acao="importar-config">Importar configuração</button></div>' : ''}
        ${s.imp ? painelImportacao(s.imp) : ''}
        ${s.problemas.length ? `<div class="alert" role="alert"><b>Antes de salvar:</b><br>${s.problemas.map(esc).join('<br>')}</div>` : ''}
        ${s.imp ? '' : `${horario(c)}${turnos(c)}${setores(c)}${feriados(c)}${regras(c)}`}
        ${pode() && !s.imp ? (sujo() || s.salvando ? `<div class="barra-salvar" role="region" aria-label="Mudanças não salvas">
          <span>Há mudanças não salvas.</span>
          <div class="row"><button type="button" class="btn bare" data-acao="desfazer" ${se(s.salvando, 'disabled')}>Desfazer</button>
          <button type="button" class="btn lima" data-acao="salvar" ${se(s.salvando, 'disabled')}>${s.salvando ? 'Salvando...' : 'Salvar mudanças'}</button></div>
        </div>` : `<p class="tudo-salvo" role="status">${ICONE.ok}<span>Tudo salvo.</span></p>`) : ''}`;
    },
    ligar() {
      const desligar = [
        observarLoja(org, lojaId, l => { s.loja = l; redesenhar(); }),
        observarConfig(org, lojaId, c => {
          if (s.rascunho && sujo() && JSON.stringify(c) !== JSON.stringify(s.salva)) s.mudouFora = true;
          else s.rascunho = c ? copiar(c) : null;
          s.salva = c;
          if (c && !s.pacotes.length) lerPacotes(c.pacoteRegras).then(p => { s.pacotes = p; redesenhar(); }, () => undefined);
          redesenhar();
        }, falhar),
        observarEquipe(org, lojaId, e => { s.equipe = e; redesenhar(); }, () => undefined),
      ];
      const sair = (ev: BeforeUnloadEvent) => { if (sujo()) ev.preventDefault(); };
      window.addEventListener('beforeunload', sair);
      return () => { desligar.forEach(f => f()); window.removeEventListener('beforeunload', sair); };
    },
    acoes: {
      'dia-aberto': el => mexer(c => { const d = c.dias[Number(el.dataset.dia)]; if (d) d.aberto = (el as HTMLInputElement).checked; }),
      'mesmo-hora': el => {
        const m = s.mesmo ?? (s.rascunho ? horarioSugerido(s.rascunho.dias) : { inicio: '', fim: '' });
        m[el.dataset.campo as 'inicio' | 'fim'] = (el as HTMLInputElement).value;
        s.mesmo = m;
      },
      'aplicar-horario': () => {
        const c = s.rascunho;
        if (!c || !pode()) return;
        const m = s.mesmo ?? horarioSugerido(c.dias);
        if (!m.inicio || !m.fim) { avisar('Preencha a abertura e o fechamento para aplicar a todos os dias.'); return; }
        const r = aplicarAosDiasAbertos(c.dias, m.inicio, m.fim);
        if (!r.quantos) { avisar('Nenhum dia está aberto: marque abaixo os dias em que a loja abre.'); return; }
        mexer(x => { x.dias = r.dias; });
        avisar(`Horário das ${m.inicio} às ${m.fim} aplicado a ${r.quantos} ${r.quantos === 1 ? 'dia aberto' : 'dias abertos'}. Ajuste um dia abaixo, se precisar, e salve.`);
      },
      'dia-hora': el => mexer(c => { const d = c.dias[Number(el.dataset.dia)]; if (d) d[el.dataset.campo as 'inicio' | 'fim'] = (el as HTMLInputElement).value; }),
      modo: el => mexer(c => { c.modo = (el as HTMLInputElement).value as ConfigLoja['modo']; }),
      turno: el => mexer(c => {
        const t = c.turnos[Number(el.dataset.i)];
        if (!t) return;
        const v = (el as HTMLInputElement).value;
        if (el.dataset.campo === 'pausaMin') t.pausaMin = Math.max(0, Math.round(Number(v) || 0));
        else if (el.dataset.campo === 'nome') {
          // O código acompanha o nome até a pessoa mexer nele (ver loja/codigo-turno.ts).
          t.codigo = codigoAoMudarNome(t, v, c.turnos.filter(x => x !== t).map(x => x.codigo));
          t.nome = v;
        } else if (el.dataset.campo === 'codigo') t.codigo = normalizarCodigo(v);
        else t[el.dataset.campo as 'inicio' | 'fim'] = v;
      }),
      'mais-turno': () => mexer(c => { c.turnos.push({ id: novoId('t'), nome: '', codigo: '', inicio: '', fim: '', pausaMin: 60 } satisfies Turno); }),
      'tirar-turno': el => {
        const c = s.rascunho;
        const t = c?.turnos[Number(el.dataset.i)];
        if (!c || !t) return;
        const usam = s.equipe.filter(p => p.ativo && p.turnoPadrao === t.id).length;
        confirmar({
          titulo: `Tirar o turno ${t.nome || 'sem nome'}?`,
          texto: `As escalas que já usaram este turno continuam iguais.${usam ? ` ${usam} ${usam === 1 ? 'pessoa tem' : 'pessoas têm'} este turno como costume: escolha outro na Equipe.` : ''}`,
          acoes: [{ rotulo: 'Tirar', executar: () => mexer(x => { x.turnos = x.turnos.filter(y => y.id !== t.id); }) }],
        });
      },
      'ajustar-turno': el => mexer(c => {
        const i = Number(el.dataset.i);
        const t = c.turnos[i];
        if (!t) return;
        const r = ajustarTurno(t, s.pacotes, estado.hoje);
        if (r.mudou) { c.turnos[i] = r.turno; avisar(`${t.nome}: agora das ${r.turno.inicio} às ${r.turno.fim}, com ${r.turno.pausaMin} min de pausa. Salve para valer.`); }
      }),
      setor: el => mexer(c => {
        const x = c.setores[Number(el.dataset.i)];
        if (!x) return;
        const v = (el as HTMLInputElement).value;
        if (el.dataset.campo === 'minimo') x.minimo = Math.max(0, Math.round(Number(v) || 0));
        else if (el.dataset.campo === 'modoMinimo') x.modoMinimo = v as Setor['modoMinimo'];
        else x.nome = v;
      }),
      'mais-setor': () => mexer(c => { c.setores.push({ id: novoId('s'), nome: '', minimo: 1, modoMinimo: 'dia' }); }),
      'tirar-setor': el => {
        const x = s.rascunho?.setores[Number(el.dataset.i)];
        if (!x) return;
        const gente = s.equipe.filter(p => p.ativo && p.setor === x.id).length;
        if (gente) { avisar(`${gente} ${gente === 1 ? 'pessoa está' : 'pessoas estão'} em ${x.nome}. Mude o setor delas na Equipe antes de tirar.`); return; }
        mexer(c => { c.setores = c.setores.filter(y => y.id !== x.id); });
      },
      'feriado-regra': el => mexer(c => { const f = c.feriados.find(x => x.id === el.dataset.id); if (f) f.regra = (el as HTMLSelectElement).value as RegraFeriado; }),
      'tirar-feriado': el => mexer(c => { c.feriados = c.feriados.filter(x => x.id !== el.dataset.id); }),
      nf: el => { (s.novoFeriado as Record<string, string>)[el.dataset.campo ?? ''] = (el as HTMLInputElement).value; },
      'mais-feriado': el => {
        if (!(el as HTMLFormElement).reportValidity()) return;
        const nf = s.novoFeriado;
        mexer(c => {
          const id = `${nf.abrangencia.toLowerCase()}_${nf.data}_${Math.random().toString(36).slice(2, 5)}`;
          c.feriados = [...c.feriados, { id, data: nf.data, nome: nf.nome.trim(), regra: nf.regra, abrangencia: nf.abrangencia }];
        });
        s.novoFeriado = { data: '', nome: '', abrangencia: nf.abrangencia, regra: 'CLOSED' };
        redesenhar();
      },
      antecipar: el => mexer(c => { c.anteciparFase40h = (el as HTMLInputElement).checked; }),
      desfazer: () => { s.rascunho = s.salva ? copiar(s.salva) : null; s.problemas = []; s.mudouFora = false; s.mesmo = null; redesenhar(); },
      salvar: () => salvar(),
      'importar-config': () => {
        if (!pode()) return;
        if (sujo()) { avisar('Salve ou desfaça as mudanças da tela antes de importar a configuração.'); return; }
        s.imp = { etapa: 'escolher', arquivo: '', erros: [], plano: null };
        redesenhar();
      },
      'arquivo-config': el => { const a = (el as HTMLInputElement).files?.[0]; if (a) void lerArquivo(a); },
      'gravar-config': () => gravarImportacao(),
      'fechar-importacao': () => { s.imp = null; redesenhar(); },
    },
  };
}
