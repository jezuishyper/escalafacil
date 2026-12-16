# EscalaFácil 5x2: Auditoria 02 (pr-review-toolkit)

# Rodada 2: código publicado com as correções da rodada 1

**Data:** 16/12/2026 · **Escopo:** `public/index.html` (4.768 linhas, idêntico ao publicado), `firestore.rules` e, de apoio, `firebase.json`.
**Método:** desta vez com os agentes do próprio plugin `pr-review-toolkit` (`silent-failure-hunter`, `code-reviewer` e `code-simplifier`), rodando em paralelo e **só lendo**: nenhum código de produção mudou. O foco foi o código novo das correções da rodada 1 e o que ficou de fora.
**Conferência:** R2-SF1, R2-SF3, R2-CR2 e os itens D1 e D6/3.4-1 (avisos que passam de uma conta para outra) foram conferidos de novo diretamente no código. R2-SF1 a R2-SF4, R2-CR1 a R2-CR3 e R2-CR5 foram reproduzidos pelos agentes em node (scripts `r2*.mjs` no scratchpad da sessão).

> **Situação em 16/12/2026 (noite):** todos os achados da rodada 2 (R2-SF1 a R2-SF8, R2-CR1 a R2-CR6), mais D1, D5 (pausa), D8 (texto do aviso), 3.4-1 e I1 (ids e horários com caracteres perigosos não abrem), foram corrigidos, testados e publicados (detalhes no `HANDOFF.md`). Ficam em aberto: a modularização (3.3), as limpezas D3, D4, D6 e D7 e a divisão do documento (I8).

## Resumo da rodada 2

| # | Achado | Gravidade | Risco |
|---|---|---|---|
| 1 | **R2-SF1**: entrar de novo na mesma aba não recupera a cópia guardada e a sobrescreve | CRÍTICO | Perde as mudanças que o aviso prometeu guardar |
| 2 | **R2-CR3**: cópia local antiga ressuscita o que outro aparelho excluiu depois | ALTO | Pessoa ou escala excluída volta sozinha e é gravada |
| 3 | **R2-SF2**: falha ao gravar a cópia só aparece no console; o selo diz "guardadas neste aparelho" | ALTO | Garantia falsa; perda ao fechar a aba |
| 4 | **R2-SF3**: cópia que não se aplica é apagada; "Ficar com a deste aparelho" diz "recuperadas" sem aplicar | ALTO | Perda silenciosa |
| 5 | **R2-CR1 + R2-CR2 + R2-CR4**: o passado de quem mudou de loja ainda depende da loja atual em vários lugares | MÉDIO | PDF e faltas de semanas passadas errados; alerta impossível de corrigir |
| 6 | **R2-CR5**: prévias promovidas nos dois aparelhos viram conflito falso | MÉDIO | A escolha pode apagar uma edição manual |
| 7 | **R2-SF4 a R2-SF8, R2-CR6**: texto e prazo da cópia, rascunhos fora da proteção, limite medido antes da união, pergunta que some, avisos que se apagam | MÉDIO | Decisões erradas e avisos não vistos |

**Notas (code-reviewer):** Segurança **82** (era 80) · Confiabilidade **72** (era 66) · Estrutura **48** (era 50) · UX/Acessibilidade **73** (era 72).

**Leitura geral:** a gravação na nuvem ficou correta (SF2, SF6, fila, regras com `rev`, religamento do aviso). Os problemas novos estão quase todos na **cópia local** criada na rodada 1 e no **histórico de lojas** (CR6), que foi aplicado em poucos pontos do código.

---

## 1. Erros silenciosos (pr-review-toolkit:silent-failure-hunter)

**Conferido e correto:**
- **SF2:** a checagem de sessão e conta dentro da transação para a repetição sem gravar em outra conta, e `session-ended` não mostra "Não salvou".
- **SF6:** a fila tem `.catch` e `replaySkipped` está em `try`, então um erro não trava as gravações seguintes.
- **Regras com `rev` sequencial:** nenhum caminho legítimo do app é recusado. Não há gravação fora da transação; a criação grava 1 e a atualização grava o `rev` lido + 1. Um documento sem `rev` vira 1. São 15 campos no topo, abaixo do limite de 30.
- **Religamento do aviso de outros aparelhos:** só religa com a mesma conta, a espera tem limite de 5 min e o timer é limpo ao sair.
- **Chave da cópia por conta** (`escalafacil:pendente:{uid}:`): uma conta não recupera a cópia de outra.
- **Prazos:** o timeout de 5 s e o vigia de 15 s não deixam estado inconsistente.

### R2-SF1. CRÍTICO: entrar de novo na mesma aba não recupera a cópia e a sobrescreve na primeira mudança *(confirmado por teste)*
**Local:** `index.html:1792` (`recoverJournals` pula a chave da própria aba), `:2107` (`journalWritten = ''` em `detachWorkspaceListener`), `:4748-4751`, `:2198`.

**Cenário:**
1. A aba A tem mudanças não salvas.
2. A conta sai na aba B. A aba A grava a cópia e avisa que as mudanças "voltam quando você entrar de novo".
3. O gestor entra de novo **na aba A**. O `TAB_ID` é o mesmo, então a recuperação pula essa chave.
4. Na primeira mudança, `syncJournal` sobrescreve a cópia.

**Variante:** se a outra aba já entrar de novo, `onWorkspaceSnapshot` limpa `ui.authError` e o aviso nem aparece.

**Correção:** gerar um `TAB_ID` novo a cada sessão (em `detachWorkspaceListener`, depois de gravar a cópia), ou recuperar também a chave da própria aba ao entrar. Nunca sobrescrever uma cópia que ainda não foi recuperada.

### R2-SF2. ALTO: a cópia local falha sem aviso enquanto a tela diz que ela está guardada *(confirmado com cota simulada)*
**Local:** `:1777-1779` (o erro só vai para `console.warn`), `:2348`, `:4751`.

**Cenário:**
1. O `localStorage` estoura (conta grande, cerca de 2 × o documento por aba, várias abas ou cópias em "Decidir depois") ou está bloqueado (cookies bloqueados, modo privado). O Safari ainda pode apagar a cópia depois de 7 dias.
2. O selo mostra "Mudanças guardadas neste aparelho" mesmo assim.
3. Se a aba fechar, tudo se perde.

**Correção:** `syncJournal` devolve se conseguiu gravar (`journalOk`). Com falha, selo e aviso dizem "Não foi possível guardar neste aparelho: não feche a página", com um toast por sessão. Gravar só `mine`, ou passar para o IndexedDB.

### R2-SF3. ALTO: cópia que não se aplica é apagada; com "Ficar com a deste aparelho" ainda aparece "Mudanças recuperadas." *(confirmado por teste)*
**Local:** `:1806`, `:1813-1814`, `:1830-1833`.

**Cenário:**
1. A união ou a validação lança erro com a cópia (caso limite, cópia gravada por outra versão do app, `base` vazio).
2. `applyJournal` devolve `'invalid'`.
3. No caminho automático, a cópia é apagada sem aviso.
4. No botão "Ficar com a deste aparelho", o retorno não é conferido: a cópia é apagada e aparece "Mudanças recuperadas.", sem nada aplicado.

**Correção:** só apagar com `'applied'` ou `'same'`. Com `'invalid'`, manter a cópia e avisar.

### R2-SF4. MÉDIO: cópia antiga sem prazo, e o texto do conflito induz a escolher errado *(confirmado por teste)*
**Local:** `:1801-1811`, `:1814-1816`.

**Cenário:**
1. Uma cópia de 10/01 fica no aparelho.
2. Depois, no **mesmo** aparelho, o gestor muda a mesma pessoa e salva.
3. No acesso seguinte, a pergunta diz que a parte mudou "em outro aparelho", o que é falso.
4. Escolher "deste aparelho" volta a ficha inteira para 10/01.
5. "Decidir depois" mantém a cópia para sempre.
6. Sem conflito, uma cópia de semanas atrás é aplicada sozinha, só com um toast genérico.

A data mostrada está em UTC (`saved.at.slice(0, 10)`).

**Correção:** mostrar a data local e recomendar a versão da nuvem quando a cópia for antiga. Mostrar o que muda. Pôr prazo (por exemplo, 7 dias).

### R2-SF5. MÉDIO: rascunhos de Ajustes e ficha aberta ficam fora da cópia, do aviso de saída e do `beforeunload` *(confirmado por leitura; SF3 incompleta)*
**Local:** `:1702` (`hasUnsavedChanges` ignora `ui.drafts`), `:2338`, `:4748`.

**Cenário:** um rascunho não confirmado em Ajustes, ou uma ficha aberta, some sem pergunta ao fechar a aba ou quando a conta sai em outra aba. Só o botão "Sair" desta aba protege o rascunho.

**Correção:** incluir `dirtyBlocks().length || ui.person` no `beforeunload` e no aviso de saída em outra aba, ou ao menos avisar que o rascunho foi descartado.

### R2-SF6. MÉDIO: a checagem de limites olha só a versão local, não a unida *(confirmado por leitura)*
**Local:** `:1891`, `:1910-1916`, `:1749`.

**Cenário:**
1. Há 400 pessoas na nuvem. O aparelho A cadastra 60 e o B cadastra 50.
2. A união dá 510, e as regras recusam com `permission-denied`.
3. A mensagem culpa "outro aparelho aberto há muito tempo".
4. Não há nova tentativa, e `saveFailed` bloqueia o que chega dos outros aparelhos.

**Correção:** chamar `checkBeforeSave` sobre os dados já unidos, dentro da transação.

### R2-SF7. MÉDIO: a pergunta sobre a cópia recuperada some quando chega mudança de outro aparelho *(confirmado por leitura)*
**Local:** `:2237-2241` (`acceptRemote` fecha qualquer janela aberta).

**Cenário:** antes da escolha, outro aparelho grava. A janela fecha e só volta depois de recarregar a página.

**Correção:** não fechar essa janela, porque o clique já une contra o estado atual. Ou guardar a pergunta pendente e reabri-la pelo selo.

### R2-SF8. MÉDIO: cópia de gravação que já foi salva continua no aparelho e vira conflito falso *(plausível)*
**Local:** `:1925` (`return` antes do `syncJournal()` em `:1955`).

**Cenário:** a conta sai em outra aba durante uma gravação que termina com sucesso. A cópia fica no aparelho. No próximo acesso, ela aparece como "não chegou à nuvem".

**Correção:** depois de um commit com sucesso, apagar a cópia daquela sessão mesmo que a sessão já tenha mudado.

---

## 2. Bugs, corridas e estados inconsistentes (pr-review-toolkit:code-reviewer)

**Conferido e correto:**
- **SF2 e CR1:** o uid é fixado e o `rev` é sequencial.
- **Formato:** todo documento que o app produz passa em `isWorkspace`.
- **Isolamento entre contas:** continua correto.
- **CR2:** um turno que só mudou de horário não vira conflito.
- **CR4:** `rebase` une por `dayIdx`.
- **Textos novos:** o conflito de turno e a janela da cópia local passam por `openConfirmModal`, que escapa tudo.

### R2-CR1. MÉDIO · confiança 90: semanas passadas ainda são agrupadas, contadas e impressas pela loja ATUAL *(CR6 incompleta; reproduzido)*
**Local:**
- `teamOf` `:2942-2945`, usado em `listGaps`, `renderStoreBoard` e `renderTeam`;
- `renderPrintSheets` `:3622-3623`;
- `getStoreById(emp.storeId)` com a semana vista em `dayMoves :3065`, `weekTiles :3111`, `weekMessage :3132`, `renderWeekPanel :3143`, `renderEditPanel :3262`, `renderPanel :3368` e `renderTeam :3755`.

Só `renderCell` e as células do PDF usam `storeOfWeek`.

**Cenário:**
1. P0 passa da loja A para a B.
2. O PDF da semana antiga sai na folha da loja B, com as células da A.
3. `listGaps` aponta uma falta falsa na A.
4. Se a loja A for excluída, o passado dela some da grade.

**Correção:** um `teamOf` por semana, que filtre por `storeOfWeek(e, wk).id === store.id` e inclua as lojas arquivadas usadas naquela semana. Trocar os `getStoreById(emp.storeId)` com semana por `storeOfWeek`.

### R2-CR2. MÉDIO · confiança 90: excluir ou mudar a loja ignora quem saiu dela, e o passado dessa pessoa cai na loja atual *(confirmado no código; reproduzido)*
**Local:** `removeStoreAt :1607-1613` e `keepPast :875-879` só olham quem está na loja agora. `storeOfEmp :889-890` volta para a loja atual se a do histórico não existe.

**Cenário:**
1. Todos que trabalharam na loja A passam para a B.
2. A loja A é excluída.
3. `archivedStores` fica vazio, e o passado dessas pessoas passa para a B.

**Variante:** mudar o horário da A nessa situação não guarda `store.past`.

**Correção:** contar como "trabalhada" também a loja que aparece em algum `storeHistory`, em `removeStoreAt` e em `keepPast`. Ou arquivar sempre a loja excluída que teve alguma semana registrada.

### R2-CR3. ALTO · confiança 80: cópia local antiga ressuscita o que outro aparelho excluiu ou desfez depois *(reproduzido)*
**Local:** `syncJournal :1766-1777`, `recoverJournals :1788-1817`, `applyJournal :1820-1830`, `flushOnLeave :2329-2332`.

**Cenário:**
1. O gestor cadastra "Zé" no celular e troca para o WhatsApp.
2. A gravação chega à nuvem, mas a aba morre antes da resposta, e a cópia fica no aparelho.
3. No notebook, o gestor tira Zé da equipe.
4. Ao reabrir o celular, a união vê a base igual à nuvem e devolve a cópia. Zé volta sem conflito e é gravado.

**Variante:** uma segunda aba recupera e apaga a cópia de uma aba que ainda está aberta.

**Correção:** guardar na cópia o `rev` da base e um `writeId`, que a transação registra no documento (os últimos 10). Descartar a cópia se o `writeId` já estiver na nuvem. Perguntar sempre se o `rev` da nuvem avançou mais de 1. Não recuperar a cópia de uma aba ainda viva.

### R2-CR4. MÉDIO · confiança 80: na semana atual, depois de mudar a pessoa de loja, os dias passados são conferidos com a loja nova
**Local:** `keepStoreHistory :899` (`until` = hoje), `storeOfWeek :892` (vale a loja do domingo), `validateCandidateWeek :1102`, `renderCell :3410`.

**Cenário:**
1. Na quarta, Ana passa da loja A, que abre na segunda, para a B, que fecha na segunda.
2. A segunda trabalhada aparece como "Escalado · Fechada" e Ana fica com "Fora da regra".
3. "Refazer a semana" não resolve, porque o dia passado está travado.

**Correção:** classificar cada dia pela loja da data (`storeOfEmp(emp, addDaysIso(wk, d))`), ou começar o histórico na segunda seguinte.

### R2-CR5. MÉDIO · confiança 85: prévias promovidas nos dois aparelhos viram conflito falso *(reproduzido)*
**Local:** `keepPreview :1492-1497`, `ensureWeek :1456-1464`, `mergeWorkspaces :2053-2061`.

**Cenário:**
1. O aparelho A edita P1 numa semana que era prévia.
2. O B mexe em outra semana mais à frente, o que promove a mesma semana como foi gerada.
3. Aparece o conflito "Escala de P1", e escolher B apaga a edição de A.

**Correção:** marcar como `auto` as semanas de prévia que ninguém editou. Na união, o lado `auto` perde para o editado, sem virar conflito.

### R2-CR6. MÉDIO · confiança 80: avisos importantes da sincronia se apagam uns aos outros
**Local:** `showToast :2360-2366` (um único toast, substituído a cada aviso), `acceptRemote :2223-2241`, `commitWorkspace :1945`.

**Cenário:** "Os turnos mudaram em outro aparelho…" é trocado no mesmo instante por "Os dados mudaram…", e depois por "…ficou fora da regra".

**Correção:** juntar os avisos num só, ou mostrar o descarte de rascunho no próprio bloco de Ajustes.

**Abaixo de 75 (não pontuados):**
- **I1 (risco real, baixo):** horários e ids entram crus em `title` e `onclick`. Só quem já grava no próprio documento ou no `localStorage` consegue usar isso; não há XSS entre contas. Validar `^\d{2}:\d{2}$` e o formato dos ids em `workspaceOk` e na cópia local.
- **LGPD:** a cópia local guarda a equipe em texto puro, sem prazo. Isso pesa em computador compartilhado de loja.
- **Índices do Firestore:** `schedulesByWeek` é indexado campo a campo, e o limite de entradas de índice pode chegar antes de 1 MB. Vale testar uma conta grande no emulador.
- **Pessoa excluída num aparelho e com a escala editada no outro:** a edição some sem virar conflito.

### Notas

| Área | Rodada 1 | Rodada 2 | Justificativa |
|---|---|---|---|
| **Segurança** | 80 | **82** | SF2 e CR1 fechados de verdade, e o escape dos textos novos está correto. Continuam abertos I1, a cópia local sem prazo com dados pessoais e o CSP que aceita qualquer projeto do Firestore. |
| **Confiabilidade** | 66 | **72** | A fila não trava mais e há limites, "Sem resposta da nuvem", religamento do aviso e cópia local. Mas a cópia pode ressuscitar exclusões (R2-CR3) e perder dados (R2-SF1), as prévias geram conflito falso e o passado ainda depende da loja atual. |
| **Estrutura** | 50 | **48** | O arquivo cresceu para 4.768 linhas, com mais estado global. A "loja da época" foi aplicada caso a caso. Os testes existem só fora do projeto. |
| **UX/Acessibilidade** | 72 | **73** | Mensagens melhores e saídas para os becos sem saída. Mas um único toast apaga avisos críticos, e o painel lateral continua sem `role="dialog"`, sem foco preso e sem `inert`. |

---

## 3. Complexidade, duplicação e plano de modularização (pr-review-toolkit:code-simplifier)

**Já resolvido desde a rodada 1:**
- **3.2-1:** resolvido, faltando só o aviso de `renderSettings:3851`.
- **3.2-3:** resolvido para os turnos do dia; o modo de contagem continua aberto.
- **3.2-5:** a impressão foi corrigida; celular e Equipe ainda divergem.
- **`try/finally`:** resolvido.
- **Laços de `renderEditPanel` com `fitToDates`:** resolvido.

### 3.1 Funções mais arriscadas hoje

| Função | Local | Linhas | Risco |
|---|---|---|---|
| `validateCandidateWeek` | `:1094` | ~144 | Sete regras numa função. As chaves `key`/`size`/`intrinsic` são contrato com o planejador e com `alertKeys`. |
| `mergeWorkspaces` | `:2000` | ~90 (cresceu) | `{ ...theirs, ...mine }`: um campo novo de topo que não seja tratado aqui fica com "o meu" sem fusão. |
| `planWeek` | `:1261` | ~84 | Usa a loja atual e o modo de contagem atual. |
| `commitWorkspace` | `:1884` | ~74 | Quatro fases numa função, com três saídas por exceção. |
| Máquina de gravação | `:1854`, `:2159`, `:2204`, `:2278`, `:2099` | ~157 | **18 `let` de módulo.** `detachWorkspaceListener` **já esqueceu dois**: `sizeWarned` e `retryAsked` passam de uma conta para outra *(confirmado)*. |
| `recoverJournals` + `applyJournal` | `:1788`, `:1820` | ~46 | Três modos com retornos de tipos diferentes; num conflito, a mesma união roda até três vezes. |
| `fixPerson` + `fixPersonSteps` | `:1390`, `:1403` | ~47 | Recursão mútua com restauração manual. |
| `renderSettings`, `renderEditPanel`, `renderPrintSheets`, `coverOptions`, `savePerson`, `repairLoadedState`, `weekQuota`/`getWeekHistory` | vários | 40–92 | Lógica misturada com HTML e ordem de passos obrigatória que não está documentada. `repairLoadedState` agora percorre todas as semanas futuras de cada pessoa a cada abertura. |

**Efeito colateral escondido (continua):** `getEmpWeekCells` → `ensureWeek` → `planWeek`.

### 3.2 Duplicações que ainda existem ou que as correções criaram

- **D1. Classificação da célula do dia: oito versões, que já divergem.** No **celular** (`:3516`), quem está escalado em dia fechado **some da lista** *(confirmado)*; na grade, aparece "Escalado" com alerta. Na **Equipe** (`:3775`), aparece como "fechado". Na **mensagem** copiada, sai sem "loja fechada". O descanso de feriado tem duas versões, `isHolidayRest` e `isHolidayOff`.
- **D2. "Loja da pessoa na data" contra "loja atual":** é a mesma origem de R2-CR1, R2-CR2 e R2-CR4.
- **D3. "Trabalhou antes de hoje":** três versões com critérios diferentes (`keepPast`, `keepStoreHistory`, `versionShifts`).
- **D4. Modo de contagem e mínimo do setor:** o planejador usa a loja atual e as faltas usam a loja do dia. O `minStaff` às vezes passa por `|| 1` e às vezes é lido cru. Há três jeitos de contar quem trabalha.
- **D5. Pausa e "limite + 60":** quatro critérios de pausa (uma loja de 6h10 recebe 60 min de pausa num lugar e 15 min em outro). "Limite + 60" aparece em cinco lugares. A virada da meia-noite está repetida apesar de existir `timeSpan`.
- **D6. Lista de coleções do documento em quatro lugares:** `normalizeSaved`, `workspaceOk`, `mergeWorkspaces` e `repairLoadedState`. As regras de feriado aparecem em quatro lugares, e `LIMITS` espelha `firestore.rules` sem comentário cruzado.
- **D7. Data de hoje:** `toIsoDate(new Date())` aparece 18 vezes, e `futureWeeks` não usa `thisWeek()`.
- **D8. Aplicar horário ou turnos à loja em três fluxos com políticas diferentes:** `replicateStoreToAll` não pergunta antes de fechar dias com gente escalada nem versiona os turnos. `confirmHours` e `confirmHolidays` decidem o que fazer pelo **texto** do aviso (`msg.startsWith('Escalas refeitas')`).

### 3.3 Plano de modularização (atualizado; ES modules nativos, sem build)

**Etapa 0, ainda no `index.html`:**
1. `setState(x)` nas cinco reatribuições de `state` (inclui `applyJournal`).
2. Funções nomeadas no lugar de `window.app.x` usado internamente.
3. Renomear a `openWeek` do planejador para `prepareWeek`.
4. `const f = () =>` de topo vira `function` (evita TDZ em imports circulares).
5. Um dono só para cada `let` reatribuído de fora.
6. Declarar `leaving`, `modeChosen` e `heroPlayed` no `ui` inicial.

**Arquivos (cerca de 19 de JS):**
- `css/app.css`
- `js/firebase.js`, `js/util.js`, `js/datas.js` (com `today()`), `js/estado.js`
- **`js/documento.js`:** formato do documento, puro e testável em node: `VIEW_FIELDS`, `withoutView`, `COLLECTIONS`, `normalizeSaved`, `workspaceOk`, `LIMITS`, `mergeWorkspaces`, `rebase`
- `js/lei.js`, `js/loja.js`
- **`js/historico.js`:** o que valia em cada data, B4 e CR6
- `js/planejador.js`, `js/cobertura.js`
- **`js/sync.js`:** gravação e sessão, **com a cópia local dentro** na primeira passada
- `js/copia-local.js`, opcional e depois. **Não mudar a chave nem o formato da cópia.**
- `js/telas/{comum,inicio,escala,impressao,equipe,ajustes}.js`, `js/acoes.js`, `js/main.js`

**Ordem:**
0. Preparação dentro do `index.html`.
1. Remover o rewrite `** → /index.html` e pôr `onerror` no `<script>`.
2. CSS.
3. O `<script>` inteiro, sem mudanças.
4. `util` + `datas`.
5. `firebase`.
6. `documento`, com testes em `tests/*.mjs`.
7. `estado`.
8. `lei` + `loja` + `historico`.
9. `planejador` + `cobertura`.
10. `sync`.
11. Telas, uma por deploy.
12. `copia-local`, opcional.

Em cada etapa, testar também: duas abas editando offline, "Tentar de novo", conflito entre aparelhos e semana passada de quem mudou de loja.

**Cuidados:**
- O CSP atual já cobre os arquivos novos. Manter `'unsafe-inline'`, porque há 96 handlers inline.
- `no-cache` já vale para todos os arquivos.
- **Remover o rewrite** num deploy próprio, porque hoje um import com caminho errado recebe HTML e trava em "Carregando...".
- **Nomes de arquivo minúsculos e sem acento:** o Windows não diferencia maiúsculas, o Firebase Hosting diferencia.
- Usar só imports estáticos. Não mudar o formato do documento nem o da cópia durante a mudança. `<meta name="build">` + `BUILD` para recarregar uma vez quando as versões diferirem.

**Não fazer:** bundler, TypeScript, framework, `import()` dinâmico, service worker, nomes com hash, `max-age` longo, um "barril" que reexporta tudo, dividir `validateCandidateWeek` em sete arquivos, biblioteca de schema, renomear `window.app` ou remover `'unsafe-inline'` na mesma etapa, mais de cerca de 20 arquivos.

### 3.4 Simplificações de maior retorno e baixo risco

1. **Estado da gravação num objeto só** (`let sync = newSyncState()`). Corrige `sizeWarned` e `retryAsked`, que passam de uma conta para outra, e impede o próximo esquecimento.
2. **`dayStatus(store, wk, d, cell)` único**, adotado primeiro no celular e na Equipe, onde já diverge. Depois, apagar `isHolidayOff`.
3. **`storeOfWeek` em toda tela que mostra uma pessoa numa semana**, mais um helper `workedBefore` e `keepPast` considerando quem saiu da loja. Isso resolve R2-CR1 e R2-CR2.
4. **Uma fonte só para regras de turno e de contagem:** `PERIOD_EXTRA`, `pauseFor` em `suggestShifts`, `makeShift` em `addStoreShift`, `timeSpan`, `today()`, `minStaffOf`, `staffModeOn` e `futureWeeks` usando `thisWeek()`.
5. **Contratos explícitos:**
   - `COLLECTIONS` e `HOLIDAY_RULES` únicos;
   - chaves de topo não tratadas em `mergeWorkspaces` passando por `pick`;
   - `done(msg, { replanned })` no lugar de comparar o texto do aviso;
   - `applyJournal` dividido em união e aplicação;
   - apagar o código morto (`generateAllSchedulesForWeek`, `includeManual`, o laço de um elemento em `searchWeek`).

---

## Ordem sugerida de correção (rodada 2)

1. **Cópia local:** R2-SF1, R2-SF3, R2-CR3, R2-SF2 e R2-SF8. É a maior fonte de risco nova. Primeiro, gerar o `TAB_ID` por sessão, apagar a cópia só quando ela for aplicada e usar `writeId`/`rev` para não ressuscitar exclusões.
2. **3.4-1:** estado da gravação num objeto (corrige `sizeWarned` e `retryAsked`).
3. **R2-SF6:** limites medidos depois da união.
4. **R2-CR1, R2-CR2, R2-CR4 (com 3.4-3):** a loja da época em toda tela e a loja da data por dia.
5. **R2-CR5:** prévias marcadas como `auto`.
6. **D1 / 3.4-2:** `dayStatus` único, começando pelo celular.
7. **R2-SF4, R2-SF5, R2-SF7, R2-CR6:** texto e prazo da cópia, rascunhos protegidos, avisos que não se apagam.
8. Modularização (3.3), só depois.

---

# Rodada 1 (achados corrigidos e publicados)


**Data:** 16/12/2026 · **Escopo:** `public/index.html` (4.440 linhas, versão publicada com a I10), `firestore.rules` e, de apoio, `firebase.json`.
**Método:** três agentes revisores rodaram em paralelo, cada um seguindo a definição oficial do plugin `pr-review-toolkit`: `silent-failure-hunter`, `code-reviewer` e `code-simplifier`. Os agentes do plugin não estavam ativos nesta sessão, então cada revisor recebeu as instruções do arquivo do agente correspondente. A revisão foi **só de leitura**: nenhum código de produção mudou.
**Conferência:** os achados de maior gravidade (SF1, SF2, SF3, CR1, CR2 e as duplicações de limite e de horário da loja) foram conferidos de novo diretamente no código. CR2, CR3, CR4 e CR5 foram reproduzidos em node, com `mergeWorkspaces`/`rebase` copiados do arquivo. SF6 também foi reproduzido em node.
**Fora daqui:** itens já corrigidos (B1–B4, I2–I7, I9, I10) só voltam a aparecer quando a correção ficou incompleta. Achados de formatação foram descartados.

---

> **Situação em 16/12/2026:** todos os achados de 1 (SF1–SF10) e 2 (CR1–CR8), e os itens 3.2-1, 3.2-3, 3.2-5 e 3.4-1, foram corrigidos e publicados (detalhes no `HANDOFF.md`). Ficam em aberto a modularização (3.3), as limpezas 3.4-2 a 3.4-5, a unificação da classificação da célula fora da impressão (3.2-4/3.2-5) e a divisão do documento (I8), que é a saída de verdade para contas que passarem de 1 MB.

## Resumo: o que corrigir primeiro

| # | Achado | Gravidade | Risco |
|---|---|---|---|
| 1 | **SF2**: gravação repetida pode levar os dados da conta A para a conta B | ALTO | Vazamento de dados pessoais entre contas |
| 2 | **CR1**: as regras não exigem `rev` sequencial | ALTO | Aba antiga (antes da B2) apaga trabalho do outro aparelho |
| 3 | **SF1 + SF3**: não há cópia local e outra aba pode sair da conta | ALTO | Perda silenciosa de trabalho no celular ou ao sair em outra aba |
| 4 | **SF4 + SF5 + SF8/CR7**: conflito, recusa permanente ou limite das regras | ALTO | O usuário fica sem saída ou é empurrado a "Sair sem salvar" |
| 5 | **CR2**: turno excluído num aparelho e usado no outro | ALTO | Grade e PDF com turno que não existe, falta falsa |
| 6 | **CR6**: trocar a pessoa de loja ou excluir a loja reescreve o passado | MÉDIO | Registro legal do que foi trabalhado fica errado |
| 7 | **3.4-1**: mutações temporárias do estado sem `try/finally` | MÉDIO | Uma exceção no meio grava escala corrompida |
| 8 | **3.2-1**: alerta de limite e "Ajustar para a lei" usam semanas diferentes | MÉDIO | O botão não resolve o alerta a partir de 12/2027 |

**Notas (code-reviewer):** Segurança **80** · Confiabilidade **66** · Estrutura **50** · UX/Acessibilidade **72**.

---

## 1. Erros silenciosos (silent-failure-hunter)

**Conferido e sem falha nova:**
- **B1 continua corrigido.** Com `runTransaction`, uma recusa não desfaz `state`.
- **Transação repetida não duplica nada.** A união dá o mesmo resultado e cai em `sameData`, sem gravar de novo.
- **Timeout de 5 s em `saveCloudImmediate`, quando a transação termina depois:** não causa dano, só deixa um texto desatualizado. A exceção é SF2.
- **Prévias da I10:** `dataJson`/`withoutView` tiram as prévias, `futureWeeks` as ignora e todo caminho que muda células passa por `keepPreview`. Não achei perda.

### SF1. ALTO: mudanças só na memória; aba fechada ou suspensa no celular perde tudo sem aviso *(confirmado)*
**Local:** `index.html:2049-2058` (`visibilitychange`/`beforeunload`), `:1666`. Não há `localStorage`, IndexedDB nem `pagehide` no arquivo.

**Cenários:**
1. **Rede lenta.** O gestor toca em "Copiar mensagem" e muda para o WhatsApp. O `visibilitychange` inicia a transação, que precisa de duas viagens ao servidor, mas o sistema congela a aba e depois a descarta. A última mudança some.
2. **Sem rede por horas.** O selo mostra "Não salvou" e o gestor continua trabalhando. O sistema mata a aba e tudo desde o último "Salvo" some. No celular, `beforeunload` não dispara.
3. **Desktop.** Com o diálogo do `beforeunload` aberto, o commit só sai se o usuário escolher "Ficar". Falta `ev.returnValue = ''` para navegadores mais antigos.

**O que o usuário vê:** no máximo um toast de 4 s. Ao reabrir, os dados voltaram ao último "Salvo" sem explicação.

**Correção:** diário local por uid (`{ base: lastPersistedJson, mine: dataJson() }`) gravado em `scheduleCloudSave`/`handleSaveError` e apagado quando a gravação é confirmada. No carregamento, unir com `mergeWorkspaces` ou perguntar. Tratar `pagehide`.

### SF2. ALTO: transação repetida pode gravar os dados da conta A no documento da conta B *(mecanismo confirmado; gatilho plausível)*
**Local:** `index.html:1709-1715`. O callback de `runTransaction` lê `currentUser.uid` a **cada tentativa**, mas `mineJson`/`baseJson` foram lidos antes, ainda da conta A.

**Cenário:**
1. Com rede instável, a transação da conta A falha com `unavailable` e o SDK repete o callback, com espera crescente.
2. Nessa janela, o gestor sai e entra na conta B, nesta aba ou em outra (o `onAuthStateChanged` vale para todas).
3. Na repetição seguinte, `ref` aponta para B. O token já é de B, então as regras aceitam.
4. Se B for conta nova, o documento inteiro de A vai para B. Se B já existir, a união injeta as pessoas de A.
5. A checagem `session !== saveSession` (`:1732`) só roda **depois** do commit.

**Correção:** capturar `const uid = currentUser.uid` antes da transação. Dentro do callback, lançar erro se `session !== saveSession || currentUser?.uid !== uid`. Marcar a sessão como cancelada em `detachWorkspaceListener`.

### SF3. ALTO: sair da conta em outra aba (ou `failToOpen` em outra aba) apaga o trabalho não salvo desta *(confirmado; I5 incompleta)*
**Local:** `index.html:4423-4431`, `:2034-2038`. Ao receber `user = null`, a aba chama `detachWorkspaceListener` (que cancela o debounce sem gravar) e `resetSession`, sem perguntar. O guarda da I5 só cobre o botão "Sair" desta aba. `failToOpen` faz `signOut`, que afeta todas as abas.

**Correção:** antes do `resetSession`, se houver mudança não salva ou rascunho, gravar o diário local (SF1) e avisar no login: "Você saiu em outra aba; há mudanças desta aba guardadas neste aparelho."

### SF4. ALTO: conflito pendente no "Sair" vira loop com mensagem falsa de internet *(confirmado)*
**Local:** `index.html:3766-3779`, `:1734-1736`, `:1761-1779`.

**Cenário:**
1. Há um conflito. O gestor clica em "Sair" e `askConflict` abre a janela de conflito, retornando `false`.
2. `logout` troca essa janela pela de "Não foi possível gravar agora…".
3. "Tentar salvar e sair" repete o mesmo ciclo para sempre.
4. A única saída é "Sair sem salvar", que perde também as mudanças sem conflito.

**Correção:** em `logout`, se `saveConflict`, abrir a escolha do conflito. `askConflict` deve devolver um resultado diferente de "sem rede".

### SF5. ALTO: recusa permanente (documento > 1 MiB) não tem saída e "Tentar de novo" falha em silêncio *(confirmado)*
**Local:** `index.html:1660-1669` (toast só no primeiro erro), `:2065`, `:1903-1905`.

**Cenário:**
1. Com uma equipe grande, o documento passa de 1 MiB (I8 continua aberto).
2. Cada render dispara uma transação recusada.
3. O toast aparece uma vez só, e "Tentar de novo" só faz o selo piscar.
4. As mudanças de outros aparelhos nunca chegam, porque `saveFailed` bloqueia o snapshot.

**Correção:** medir `dataJson().length` antes de gravar (aviso a partir de cerca de 700 KB, bloqueio perto de 1 MiB). Guardar o último `err.code` e mostrá-lo em cada tentativa. Arquivar semanas antigas, ou fazer a divisão por documento da I8.

### SF6. MÉDIO: exceção no `finally` de `writeWorkspace` trava todas as gravações da sessão *(mecanismo confirmado em node)*
**Local:** `index.html:1695-1698`.

**Cenário:**
1. `replaySkipped` chama `onWorkspaceSnapshot`, que chama `acceptRemote` e `render`, sem `try`.
2. Se o render lançar, `session.tail` fica rejeitada e nenhum `commitWorkspace` roda mais.
3. Em `logout`, `ui.leaving` fica `true` para sempre e "Salvando antes de sair..." não some.

**Variante:** se `acceptRemote` ou `render` lançar depois de um commit bem-sucedido, o app mostra "Não salvou" para algo que foi salvo.

**Correção:** `try/catch` em volta de `replaySkipped` no `finally` (ou `tail.catch(() => {}).then(...)`). `try/finally` em `logout` para zerar `ui.leaving`.

### SF7. MÉDIO: erro do `onSnapshot` depois do carregamento mata o listener para sempre *(confirmado)*
**Local:** `index.html:2018-2021`.

**Cenário:**
1. O Firestore encerra o listener com `permission-denied` (token revogado) ou `resource-exhausted` (cota).
2. O SDK não reconecta e o app não reanexa o listener.
3. Na próxima gravação, o selo volta a "Salvo", mas o aparelho deixou de receber as mudanças dos outros. Quem só consulta imprime uma escala desatualizada.

**Correção:** reanexar com espera crescente enquanto houver usuário. Mostrar "Sem atualização de outros aparelhos" até o próximo snapshot.

### SF8. MÉDIO: limites das regras aparecem como "sem permissão" ou "sem internet" *(confirmado; mesmo achado que CR7)*
**Local:** `firestore.rules:15-18` (50 lojas, 50 setores, 500 pessoas, 300 feriados), `index.html:1665`, `:3885`, `:4123`, `:4191`, `:3868`, `:4382`. O app não aplica nenhum desses limites.

**Cenário:**
1. O gestor cola 600 nomes no primeiro acesso, ou cadastra a 51ª loja.
2. Toda gravação recebe `permission-denied`, com a mensagem "Esta conta não teve permissão para gravar".
3. `saveFailed` faz o aparelho ignorar o que chega dos outros.

**Correção:** aplicar os mesmos limites no app, com mensagem específica ("Passou do limite de 500 pessoas").

### SF9. MÉDIO: transação pendurada deixa "Salvando..." sem prazo *(plausível)*
**Local:** `index.html:1687-1699`. Só `saveCloudImmediate` tem timeout. Com o Wi-Fi conectado mas sem internet, o selo fica em "Salvando..." indefinidamente.

**Correção:** um vigia de cerca de 15 s que muda o selo para "Sem resposta do servidor — mudanças só neste aparelho" e grava o diário (SF1).

### SF10. MÉDIO: documento remoto inválido depois do carregamento é ignorado com log só no console *(confirmado)*
**Local:** `index.html:1925-1927`, `:1953-1956`.

**Cenário:**
1. Uma aba com versão antiga do app grava um documento que `openSavedState` recusa.
2. Este aparelho ignora o snapshot sem avisar.
3. Na próxima gravação, `mergeWorkspaces` recebe esse documento malformado e pode lançar `TypeError`.
4. O erro vira "Vamos tentar de novo", com nova tentativa a cada 15 s para sempre.

**Correção:** ligar `saveFailed` com a mensagem "Os dados na nuvem vieram num formato que este app não reconhece; recarregue a página". Validar o documento remoto antes de unir.

---

## 2. Bugs, corridas e estados inconsistentes (code-reviewer)

**Conferido e correto:**
- Todos os nomes (pessoa, loja, setor, turno, feriado, cidade, empresa) passam por `escapeHtml` antes de `innerHTML`, inclusive na B3. `openConfirmModal` escapa tudo e `showToast` usa `textContent`.
- Os `onclick` inline recebem só ids e índices.
- As regras isolam cada conta: `get`/`create`/`update` só do dono, sem listagem nem exclusão.
- Todo documento que o app gera hoje passa em `isWorkspace`, exceto acima dos limites (CR7).
- `removeStore` busca a loja pelo id (I9 correto).
- `renderPanel` aguenta pessoa excluída em outro aparelho.

### CR1. ALTO · confiança 80: as regras não exigem `rev`; aba anterior à B2 ainda apaga o trabalho do outro aparelho *(confirmado)*
**Local:** `firestore.rules:20` (`d.get('rev', 0) is int`), `index.html:1921` (`if (rev < saveSession.rev) return;`).

**Cenário:**
1. O notebook continua com uma aba aberta desde antes da B2.
2. O celular adiciona Z e o servidor fica com `rev` 8.
3. O notebook grava o documento inteiro com `setDoc` e `rev` 5. As regras aceitam.
4. O celular descarta o snapshot com `rev` 5 como "resposta atrasada" e continua mostrando Z.
5. Na próxima gravação, a fusão trata Z como "excluído do outro lado" e confirma a perda.

**Correção:** em `update`, exigir `request.resource.data.rev == resource.data.get('rev', 0) + 1`; em `create`, `rev == 1`. A aba antiga passa a receber `permission-denied`. Opcional: um campo `appVersion` que obrigue a recarregar.

### CR2. ALTO · confiança 85: turno excluído num aparelho continua em uso no outro, sem conflito *(reproduzido)*
**Local:** `index.html:1819-1828` (a checagem "excluído e em uso" cobre só `stores` e `sectors`), `:1597-1602` (`repairLoadedState` corrige só `defaultShiftId`).

**Cenário:**
1. O aparelho A remove "Tarde".
2. Ao mesmo tempo, B cadastra Bia em "Tarde".
3. A fusão não aponta conflito e as células de Bia ficam em um turno arquivado.
4. A grade e o PDF mostram o horário antigo, a contagem por turno ignora Bia e aponta falta.

**Variante:** escolher "Ficar com a deste aparelho" ao excluir loja leva a pessoa para `stores[0]`, não para a loja anunciada.

**Correção:** tratar turnos como lojas e setores na fusão. Em `repairLoadedState`, remapear com `shiftMapper` as células futuras cujo turno não exista em `storeOnDay(...)`.

### CR3. MÉDIO · confiança 85: "Ficar com a deste aparelho" traz de volta a pessoa excluída, mas sem escalas *(reproduzido)*
**Local:** `index.html:1788-1793`, `:1839-1842`.

**Cenário:**
1. A exclui Ana, o que apaga as escalas dela.
2. B, ainda desatualizado, edita o nome dela e escolhe manter a versão deste aparelho.
3. O cadastro volta, mas `pick(b, m, t)` fica com o lado vazio do servidor.
4. Todo o histórico de Ana some, e as semanas passadas aparecem como "sem escala registrada".

**Correção:** quando o cadastro escolhido vier do lado que ainda tinha a pessoa, trazer também as escalas desse lado.

### CR4. MÉDIO · confiança 85: rascunho de Horário passa por cima do horário que o outro aparelho mudou *(reproduzido)*
**Local:** `index.html:1987-2000` (`rebase`). `operatingDays` não tem `id`, então o rascunho é devolvido inteiro.

**Cenário:**
1. A edita o horário de segunda no rascunho, sem confirmar.
2. B abre a loja aos domingos e confirma.
3. A confirma e fecha o domingo de novo, sem aviso.

Além disso, um rascunho cuja loja deixou de existir é descartado em silêncio (`:1963`).

**Correção:** fundir por `dayIdx` em `rebase` e avisar quando um rascunho for descartado.

### CR5. MÉDIO · confiança 80: a fusão por pessoa e semana não confere a lei entre semanas vizinhas *(reproduzido)*
**Local:** `index.html:1835-1843`. `neighborAlerts` só roda no aparelho que fez a mudança.

**Cenário:** A põe Carla no domingo da semana 1 e B põe Carla no domingo da semana 2. A fusão aceita as duas mudanças e a escala salva fica fora da lei: domingos seguidos, mais de 6 dias seguidos ou interjornada.

**Correção:** depois de fundir, rodar `validateCandidateWeek` nas pessoas cujas semanas vizinhas vieram de lados diferentes. Se surgir alerta novo, tratar como conflito.

### CR6. MÉDIO · confiança 85: trocar a pessoa de loja ou excluir a loja reescreve o passado dela *(B4 incompleta)*
**Local:** `index.html:4119-4130` (`savePerson`), `:1557-1565` (`removeStoreAt`), `:1073`/`:1014` (validação usa a loja atual), `:3340` (impressão), `:1241` (`planWeek`).

**Cenário:** Ana trabalhou no sábado na loja A, que abre aos sábados. Ela passa para a loja B, que não abre. A partir daí:
- o PDF desse sábado sai "Fechada", mas as horas continuam somadas;
- a grade mostra "Fora da regra" no histórico;
- "Refazer a semana" pode transformar um dia trabalhado em folga.

**Correção:** guardar a loja de cada período da pessoa (`emp.past = [{ until, storeId }]`) ou gravar o `storeId` na célula. Arquivar a loja inteira ao excluí-la. Nunca descartar dia passado em `planWeek` e `searchWeek`.

### CR7. MÉDIO · confiança 80: limites das regras que o app não aplica
Mesmo achado que **SF8**.

### CR8. MÉDIO · confiança 80: "Desfazer" depois de "Refazer a semana de X" não volta a semana seguinte
**Local:** `index.html:3966-3975` (`rememberWeek` sem `near`), `:1375-1385` (`fixPerson` também altera a semana seguinte).

**Correção:** `fixPerson` deve devolver as semanas tocadas e preencher `ui.undo.near`, como `commitCells` já faz.

**Abaixo de 75 de confiança (não pontuadas):**
- **I1 continua aberto:** ids e horários carregados não são validados e entram crus em `onclick`/`title` (`:3125`, `:3140`, `:3204`, `:3345`).
- O CSP não tem `frame-src` para o iframe do Firebase Auth. Gera erros no console, mas o login por e-mail não depende dele.
- `acceptRemote` fecha janelas abertas e apaga o "Desfazer" a cada gravação fundida, mesmo quando a mudança remota não tem relação.

### Notas

| Área | Nota | Justificativa |
|---|---|---|
| **Segurança** | **80** | Isolamento por uid correto, CSP, X-Frame-Options e nosniff ativos, `escapeHtml` em todos os nomes. Perde pontos por I1 aberto, `'unsafe-inline'` exigido pelos `onclick` e `rev` não garantido pelo servidor (CR1). SF2 é um risco de vazamento entre contas. |
| **Confiabilidade** | **66** | A transação com fusão de três versões e o tratamento de recusa são bem feitos. Mas a fusão não confere o significado dos dados (CR2, CR3, CR5), o passado ainda muda (CR6), não há cópia local (SF1) e há caminhos sem saída (SF4, SF5). |
| **Estrutura** | **50** | Arquivo de 4.440 linhas com estado global mutável, HTML montado em texto com handlers inline e lei, sincronia e tela misturadas. Não há testes automatizados no projeto (I11). As funções de regra são quase puras e bem comentadas. |
| **UX/Acessibilidade** | **72** | Bons `:focus-visible`, `aria-label`, `role="status"`, `prefers-reduced-motion`, alternativa ao arraste e rascunhos claros. Mas o painel lateral não é `role="dialog"` e não prende o foco, não há `inert` atrás das janelas (N2), uma única escolha vale para todos os conflitos e janelas somem quando chega mudança remota. |

---

## 3. Complexidade, duplicação e plano de modularização (code-simplifier)

### 3.1 Funções mais arriscadas de mexer

| Função | Local | Linhas | Risco |
|---|---|---|---|
| `validateCandidateWeek` | `:1065` | ~144 | Sete regras numa função. As chaves `key`/`size` são contrato com `newViolations`, `neighborAlerts` e o planejador. A flag `intrinsic` decide `structuralValid`. |
| `planWeek` | `:1232` | ~81 | Sete closures que alteram `week` no lugar. Usa a loja **atual** (`:1268`, `:1288`), não `storeOnDay`. |
| `searchWeek` | `:1316` | ~36 | Até 128 combinações, cada uma com validação completa. Laço de um elemento sobrando (`:1332`). |
| `fixPerson` | `:1354` | ~33 | Recursiva. Troca e restaura semanas no estado global **sem `try/finally`**. |
| `neighborAlerts` + `commitCells` | `:3640`, `:3663` | ~50 | Mesmo padrão: altera e restaura sem `try/finally`. |
| `weekQuota` / `getWeekHistory` | `:1013`, `:975` | ~70 | Força bruta com bitmask e laço de até 60 semanas, com flags fáceis de inverter. |
| `coverOptions` / `renderEditPanel` | `:2696`, `:2970` | ~57 / ~83 | Busca de candidatos misturada com HTML. Dois laços de troca quase iguais, e só um passa por `fitToDates`. |
| `commitWorkspace`, `onWorkspaceSnapshot`, `acceptRemote`, `mergeWorkspaces` | `:1704`, `:1901`, `:1944`, `:1786` | ~200 | Máquina de estados espalhada em vários `let`. Em `mergeWorkspaces`, `{ ...theirs, ...mine }` faz qualquer campo novo de topo ganhar "o meu" sem fusão. |
| `renderSettings` / `renderPrintSheets` | `:3503`, `:3323` | ~92 / ~78 | Quatro rascunhos e handlers montados em string. A impressão classifica a célula por conta própria (ver 3.2-5). |

**Efeito colateral escondido:** `getEmpWeekCells` (`:951`) chama `ensureWeek` → `planWeek`. Funções de leitura usadas no render podem montar escalas e alterar o estado.

### 3.2 Duplicações reais (já divergem ou podem divergir)

1. **Qual limite da lei vale.**
   - `phaseForWeek(thisWeek())` em `:692`, `:1390` (`fitShift`), `:3809`, `:3821`.
   - `phaseForWeek(state.weekStartIso)` em `:708`, `:2222`, `:3517`, `:4285`, e por padrão em `shiftLegalIssues` (`:934`).
   - **Bug latente (confirmado):** com a Escala aberta numa semana a partir de 13/12/2027, o alerta do turno cobra 8h, mas "Ajustar este turno para a lei" ajusta para 8h24. O botão não resolve o alerta.
2. **Pausa mínima e "limite + 60" em quatro lugares.**
   - Pausa: `:646`, `:653`, `:941-942`, `:1394`, com limiares diferentes.
   - `dailyLimitMin + 60`: `:645`, `:670`, `:685`, `:709`, `:4286`.
   - Virada da meia-noite repetida em `:564`, `:643`, `:668`, `:1169`, apesar de existir `timeSpan` (`:2196`).
3. **Horário da loja por dia.** `shiftsOnDay` (`:719`) lê `store.operatingDays[d]`, e `planWeek` (`:1268`, `:1288`) e `searchWeek` (`:1342`) passam a loja atual. Na semana em que o horário mudou, o planejador e as faltas podem discordar. Isso contraria a regra da B4.
4. **Quem está escalado e quanto falta:** quatro versões (`:1262-1270`, `:1327`, `:2657`/`:2665`, `:2703`). `minStaff` é normalizado com `|| 1` no planejador e lido sem normalizar em `:2675`/`:2704`.
5. **Classificação da célula do dia:** sete versões (`:3118`, `:2819`, `:2840`, `:2882`, `:3227`, `:3338`, `:3460`). **Já diverge:** na impressão, quem está escalado em dia fechado sai como "Fechada", mas as horas contam; na grade, aparece "Escalado" com alerta. Há duas versões de descanso de feriado: `isHolidayRest:730` e `isHolidayOff:2836`.
6. **Hoje e semana atual:** `toIsoDate(new Date())` aparece cerca de 12 vezes, e `futureWeeks` (`:1457`) não usa `thisWeek()`.

### 3.3 Plano de modularização sem build

**Princípio:** ES modules nativos (`<script type="module" src="/js/main.js">`), sem bundler. Cada etapa **só move código**. Simplificar vem em deploys separados.

| Arquivo | Conteúdo |
|---|---|
| `css/app.css` | Todo o `<style>`, incluindo o `@media print` |
| `js/firebase.js` | Imports do CDN 11.6.1 e init. Exporta `auth`, `db` e as funções do SDK |
| `js/util.js` | `escapeHtml`, `uid`, `clone`, `stableJson`, `sameData`, `listText` |
| `js/datas.js` | Horas, datas ISO, semanas, `today()`, `thisWeek()`, nomes dos dias |
| `js/estado.js` | `state` + `setState()`, `ui`, `buildBlankState`, `VIEW_FIELDS`, `withoutView` |
| `js/loja.js` | Loja, turnos, `storeAt`/`storeOnDay`/`opensOn`, `keepPast`, feriados, sugestão de turnos |
| `js/regras-clt.js` | Fases, limites, `shiftLegalIssues`, `fitShift`, `weekQuota`, `validateCandidateWeek`, `newViolations` |
| `js/planejador.js` | `planWeek`, `searchWeek`, `fixPerson`, `ensureWeek`, prévias, `remapShifts`, `repairLoadedState` |
| `js/cobertura.js` | `teamOf`, `countWorking`, `listGaps`, `coverOptions`, `dayMoves`, `withCells` |
| `js/merge.js` | `mergeWorkspaces`, `rebase` (puros, testáveis em node) |
| `js/sync.js` | Gravação, snapshot, `visibilitychange`/`beforeunload` e `onAuthStateChanged`. Dono dos `let` de gravação |
| `js/telas/*.js` | `comum`, `entrar`, `primeiro-acesso`, `escala`, `impressao`, `equipe`, `ajustes` |
| `js/acoes.js` | `commitCells`, `neighborAlerts` e montagem de `window.app` |
| `js/main.js` | Bootstrap |

**Armadilhas deste código:**
- `state` é reatribuído em `:1875`, `:1897`, `:1933` e `:1955`. Um import não aceita atribuição, então essas quatro linhas viram `setState(x)`.
- Imports circulares (`loja` ↔ `regras` ↔ `planejador`) exigem que nenhum módulo chame função importada no topo. Converter os `const x = () =>` de topo em `function` e inicializar `state` em `main.js`.
- `window.app.*` é chamado fora do próprio `app` em `:2094`, `:2320`, `:2781`, `:3060`, `:3061` e `:3677`. Esses pontos devem virar funções exportadas.
- `openWeek` existe duas vezes: no planejador (`:1423`, recebe semana) e em `app` (`:3925`, recebe pessoa). Renomear a do planejador para `prepareWeek`.
- Há 73 nomes `app.xxx(` dentro de strings, e um nome errado só falha no clique. Em desenvolvimento, varrer o HTML depois do render e avisar sobre métodos inexistentes.

**Ordem segura (cada etapa publicável e testável sozinha):**
1. CSS para `css/app.css`. Testar tela, celular a 375 px e PDF.
2. Mover o `<script>` inteiro, sem mudanças, para `js/main.js`.
3. `util.js` + `datas.js`.
4. `firebase.js`.
5. `estado.js` (com `setState`).
6. `loja.js` + `regras-clt.js`.
7. `planejador.js` + `cobertura.js`.
8. `merge.js` + `sync.js`.
9. Telas, uma por deploy: impressão → equipe → entrar → primeiro acesso → ajustes → escala → `acoes.js`.

Em cada etapa, rodar o roteiro "Testado (emuladores)" do HANDOFF e guardar o backup.

**CSP e cache:**
- O CSP atual (`script-src 'self'`, `style-src 'self'`, `www.gstatic.com`) já cobre os arquivos novos. **Manter `'unsafe-inline'`**, que os cerca de 200 handlers inline exigem.
- `Cache-Control: no-cache` usa `"source": "**"` e já vale para todos os arquivos. O deploy do Hosting é atômico.
- Riscos reais:
  1. O rewrite `** → /index.html` devolve HTML para um JS com caminho errado, e o app trava em "Carregando...". Conferir com `curl -I` que cada `/js/*.js` vem como `application/javascript`.
  2. Aba antiga aberta: usar só imports estáticos, nunca `import()` dinâmico.
  3. `<meta name="build">` no index e `BUILD` em `js/versao.js`. Se diferirem, recarregar uma vez, com trava em `sessionStorage`.

**Não fazer:** bundler, TypeScript, framework, classes ou store observável, event bus, dezenas de arquivos minúsculos (mirar em 15 a 18), service worker, nomes com hash, `max-age` longo, lazy loading, remover `'unsafe-inline'` junto com a modularização, renomear métodos de `window.app`.

### 3.4 Simplificações de maior retorno e baixo risco

1. **`try/finally` em toda mutação temporária do estado** (`fixPerson`, `neighborAlerts`, `newlyClosedShifts:2358`), de preferência com um helper `withTemporaryCells(trocas, fn)`. Hoje uma exceção no meio deixa a escala alterada e o autosave a grava.
2. **Uma fonte só para limite e pausa:** `editLimits()` (limite da semana atual, usado em Ajustes e no `fitShift`), `minPause()`, `PERIOD_EXTRA = 60` e `timeSpan`. Corrige a divergência entre o alerta e o botão "Ajustar".
3. **`shiftsOnDay(store, weekStartIso, d)` aplicando `storeOnDay` internamente**, mais um `minStaffOf(sector)` único. O planejador e as faltas passam a usar o mesmo horário.
4. **`dayStatus(store, weekStartIso, d, cell)`**, adotado primeiro na impressão, onde já diverge.
5. **Código morto:** `includeManual` de `remapShifts`, o laço de um elemento em `searchWeek`, `generateAllSchedulesForWeek` (só repassa para `planWeek`) e `futureWeeks` sem `thisWeek()`. Depois, à parte: tornar `getEmpWeekCells` uma leitura pura.

---

## Ordem sugerida de correção

1. **SF2** (uid fixo dentro da transação) e **CR1** (`rev` sequencial nas regras). São pequenas e fecham vazamento e perda de dados.
2. **SF6** e **3.4-1** (`try/finally`). Pequenas, evitam gravar estado corrompido e a fila travada.
3. **SF4**, **SF5** e **SF8/CR7** (mensagens certas e limites no app).
4. **SF1 + SF3** (diário local por uid). É a maior das correções, mas acaba com a perda silenciosa no celular.
5. **CR2**, **CR3**, **CR4** e **CR5** (fusão que entende turnos, escalas mantidas, `operatingDays` e lei entre semanas).
6. **CR6** e **3.2-3** (passado e horário da loja por data).
7. **3.2-1**, **3.2-5** e **CR8**.
8. Modularização (3.3), só depois que as correções acima estiverem publicadas.
