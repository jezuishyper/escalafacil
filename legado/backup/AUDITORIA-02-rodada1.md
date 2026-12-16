# EscalaFácil 5x2: Auditoria 02 (pr-review-toolkit)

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
