// Leva para as semanas de domingo a sábado o que foi gravado quando a semana começava na segunda (Jezuis, 30/12/2026).
// O app e o servidor só enxergam semana que começa no domingo a partir de 27/12/2026: as gravadas de 28/12/2026 em diante
// (id de uma segunda) precisam ir para as novas, senão somem da tela.
//
// Cada semana de segunda (ex.: 04/01) vira a de domingo que tem os mesmos dias (03/01), sempre como RASCUNHO, versão 1:
//   - de segunda a sábado, os dias da própria semana;
//   - o domingo, o último dia da semana de antes (sem ela, folga).
// Os dias não mudam de data. A conta da semana muda (o domingo passa a contar com os 6 dias seguintes), então algumas
// pessoas podem sair da regra: quem confere é o sistema, e o gestor corrige e publica.
//
// O que não muda: a publicação antiga e a semana antiga publicada ficam guardadas como estavam. O rascunho antigo também
// fica, só com o status "convertida", para uma tela aberta antes da troca não gravar nele. Não apaga nada.
// Fica de fora, para conferir à mão, a semana cujo destino já existe. Marca de turno pronto não vai: marca-se de novo.
//
// Uso (simulação, o padrão: só lê e conta):
//   node manutencao/semanas-no-domingo.ts --destino prod
// Gravar de verdade (só com a autorização do Jezuis, com backup novo, logo depois de publicar esta versão):
//   node manutencao/semanas-no-domingo.ts --destino dev --aplicar
//   node manutencao/semanas-no-domingo.ts --destino prod --aplicar --confirmo-producao
// Pode rodar de novo: o que já foi convertido não muda. Nunca mostra nomes nem ids: só empresa e loja numeradas e contagens.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { diaDaSemana, ehInicioDeSemana, somarDias, type Celula } from '@escalafacil/motor';
import type { LinhaDaSemana, Semana } from '../../packages/tipos/src/index.ts';

const PROJETOS = { emulador: 'demo-escalafacil', dev: 'escalafacil-dev-44012', prod: 'escalafacil-prod-83fed' } as const;
const ENDERECO_LOCAL = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;
const QUEM = 'semanas-no-domingo';
const FOLGA: Celula = { tipo: 'FOLGA', turnoId: '' };

const sair = (mensagem: string): never => { console.error(mensagem); process.exit(1); };

const conhecidos = new Set(['--destino', '--aplicar', '--confirmo-producao']);
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i] ?? '';
  if (!conhecidos.has(a)) sair(`Opção desconhecida: "${a}". Use --destino emulador, dev ou prod e, para gravar, --aplicar (no prod, também --confirmo-producao).`);
  if (a === '--destino') i++;
}
const indice = args.indexOf('--destino');
const destino = indice < 0 ? '' : args[indice + 1] ?? '';
if (!(destino in PROJETOS)) sair(`Destino recusado: "${destino || '(nenhum)'}". Use --destino emulador, dev ou prod.`);
const aplicar = args.includes('--aplicar');
if (aplicar && destino === 'prod' && !args.includes('--confirmo-producao')) sair('Gravar no prod exige --confirmo-producao.');
const endereco = process.env.FIRESTORE_EMULATOR_HOST ?? '';
if (destino === 'emulador' && !ENDERECO_LOCAL.test(endereco)) sair(`No emulador, o script só fala com esta máquina, e FIRESTORE_EMULATOR_HOST está "${endereco}".`);
if (destino !== 'emulador' && endereco) sair(`Para o ${destino}, FIRESTORE_EMULATOR_HOST precisa estar vazio (está "${endereco}").`);

type Linhas = Record<string, LinhaDaSemana>;

/** As linhas da semana de domingo: `antes` é a semana de segunda que termina nesse domingo; `daSemana`, a que começa no dia seguinte. */
function converter(antes: Linhas, daSemana: Linhas): Linhas {
  return Object.fromEntries(Object.entries(daSemana).map(([id, l]) => {
    const domingo = antes[id];
    return [id, {
      dias: [domingo?.dias[6] ?? { ...FOLGA }, ...l.dias.slice(0, 6)],
      ausencias: [
        ...(domingo?.ausencias ?? []).filter(a => a.dia === 6).map(a => ({ ...a, dia: 0 })),
        ...l.ausencias.filter(a => a.dia < 6).map(a => ({ ...a, dia: a.dia + 1 })),
      ],
      versao: 1, atualizadoPor: QUEM,
    }];
  }));
}

const ehDeSegunda = (id: string) => /^\d{4}-\d{2}-\d{2}$/.test(id) && !ehInicioDeSemana(id) && diaDaSemana(id) === 0;
const trabalhos = (l: Linhas) => Object.values(l).filter(x => x.dias[0]?.tipo === 'TURNO').length;

const db = getFirestore(initializeApp({ projectId: PROJETOS[destino as keyof typeof PROJETOS] }));
console.warn(`Projeto: ${PROJETOS[destino as keyof typeof PROJETOS]}${destino === 'emulador' ? ` (emulador em ${endereco})` : ''}. ${aplicar ? 'Modo: APLICAR (grava).' : 'Modo: simulação (não grava nada).'}`);

/** Lê (dentro da transação, ao gravar), confere de novo e converte uma semana. Devolve o que fez, para contar. */
async function umaSemana(loja: DocumentReference, id: string, tx?: Transaction): Promise<{ feito: 'converte' | 'destino-existe' | 'ja'; texto: string }> {
  const ref = loja.collection('semanas').doc(id);
  const nova = loja.collection('semanas').doc(somarDias(id, -1));
  const linhasDe = async (r: DocumentReference): Promise<Linhas> => {
    const snap = await (tx ? tx.get(r.collection('linhas')) : r.collection('linhas').get());
    return Object.fromEntries(snap.docs.map(d => [d.id, d.data() as LinhaDaSemana]));
  };
  const [antiga, existe] = await Promise.all([tx ? tx.get(ref) : ref.get(), tx ? tx.get(nova) : nova.get()]);
  const s = antiga.data() as Omit<Semana, 'status'> & { status: string } | undefined;
  if (!s || s.status === 'convertida') return { feito: 'ja', texto: '' };
  // A publicada fica intacta, então rodar de novo a encontra igual: quem diz que já foi é o destino, criado por este script.
  if (existe.exists) return existe.get('criadaPor') === QUEM ? { feito: 'ja', texto: '' } : { feito: 'destino-existe', texto: `${id} → ${nova.id}: a semana ${nova.id} já existe` };
  const [antes, daSemana] = await Promise.all([linhasDe(loja.collection('semanas').doc(somarDias(id, -7))), linhasDe(ref)]);
  const linhas = converter(antes, daSemana);
  if (tx) {
    tx.create(nova, { status: 'rascunho', versao: 1, pacoteUsado: '', publicadaPor: '', criadaEm: s.criadaEm ?? new Date(), criadaPor: QUEM });
    Object.entries(linhas).forEach(([colab, l]) => tx.create(nova.collection('linhas').doc(colab), l));
    if (s.status === 'rascunho') tx.update(ref, { status: 'convertida' });
  }
  return { feito: 'converte', texto: `${id} (${s.status}, versão ${s.versao}) → ${nova.id} (rascunho): ${Object.keys(linhas).length} pessoas, ${trabalhos(linhas)} trabalham no domingo ${nova.id.slice(8)}/${nova.id.slice(5, 7)}` };
}

let converte = 0, conferir = 0, falhas = 0, e = 0;
for (const org of (await db.collection('orgs').select().get()).docs) {
  e++;
  let n = 0;
  for (const loja of (await org.ref.collection('lojas').select().get()).docs) {
    n++;
    const ids = (await loja.ref.collection('semanas').select().get()).docs.map(d => d.id).filter(ehDeSegunda).sort();
    if (!ids.length) continue;
    console.warn(`empresa ${e}, loja ${n}:`);
    for (const id of ids) {
      try {
        const r = aplicar ? await db.runTransaction(tx => umaSemana(loja.ref, id, tx)) : await umaSemana(loja.ref, id);
        if (r.feito === 'converte') converte++;
        if (r.feito === 'destino-existe') conferir++;
        console.warn(`  ${r.feito === 'ja' ? `${id}: já convertida` : r.feito === 'converte' ? r.texto : `CONFERIR À MÃO ${r.texto}`}`);
      } catch (erro) {
        falhas++;
        console.error(`  não convertida (${erro instanceof Error ? erro.message : String(erro)}): ${id}`);
      }
      // O domingo no fim de uma semana sem outra depois não tem para onde ir: a semana nova dele ainda não foi montada.
      if (!ids.includes(somarDias(id, 7))) console.warn(`    o domingo ${somarDias(id, 6)} fica só na semana antiga: a semana nova dele ainda não foi montada`);
    }
  }
}
console.warn(`${aplicar ? 'CONVERTIDAS' : 'A CONVERTER'}: ${converte} semana(s). Para conferir à mão: ${conferir}.`);
if (falhas) sair(`${falhas} semana(s) não foram convertidas. Rode a simulação de novo para conferir.`);
console.warn(aplicar ? 'Pronto. As semanas novas estão em rascunho: falta corrigir quem saiu da regra e publicar.' : 'Simulação: nada foi gravado.');
