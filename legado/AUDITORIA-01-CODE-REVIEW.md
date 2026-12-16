# Auditoria 01: revisão de código do EscalaFácil 5x2

**Data:** 16/12/2026
**Escopo:** `public/index.html` (3.986 linhas), `firestore.rules`, `firebase.json`, `.firebaserc`
**Versão:** a que está no ar (arquivo local idêntico ao site, SHA-1 `8ee923d6…`)
**Durante a auditoria nenhum arquivo do projeto foi alterado.**

> **Atualização de 16/12/2026:** B1, B3, I4, I5, I7 e I9 corrigidos, testados nos emuladores e publicados. B2 corrigido, testado e publicado. I6 resolvido junto com B2. I2 e I3 corrigidos, testados e publicados. B4 corrigido, testado e publicado. As linhas citadas abaixo são da versão auditada (`backup/index-2026-12-16-antes-correcoes-01.html`).

## Decisão: 🔄 corrigir antes da próxima publicação

| Gravidade | Quantidade |
|---|---|
| 🔴 `[blocking]` | 5 |
| 🟡 `[important]` | 18 |
| 🟢 `[nit]` | 8 |

Os dois problemas mais urgentes não são de invasão, são de **perda de dados**: o sistema pode descartar o que o gestor fez e mostrar "Salvo" (B1), e um aparelho desatualizado pode apagar o trabalho de outro (B2).

O isolamento entre contas no servidor funciona: uma conta não lê nem grava o documento de outra.

### Como cada achado foi verificado

- **[Reproduzido]**: executado numa cópia do app, com os emuladores do Firebase ou com o motor de regras isolado e data simulada.
- **[Leitura]**: concluído pelo código, sem execução.

Em produção só foram feitas consultas de leitura. Nenhuma conta real foi criada ou alterada.

---

## 🔴 Bloqueadores

### B1. Gravação recusada descarta o trabalho e mostra "Salvo" [Reproduzido]

**Onde:** `index.html:1563-1570` (`catch`/`finally` de `writeWorkspace`) e `:1601-1633` (`onSnapshot`)

**O que acontece:** quando o Firestore recusa a gravação, o SDK desfaz a mudança local e avisa o `onSnapshot` com a versão antiga do servidor. O app troca `state` por essa versão e muda o selo para "Salvo".

**Como reproduzir:**
1. Com 3 pessoas na equipe, adicione a quarta.
2. Faça a gravação ser recusada. Testei de duas formas: documento acima de 1 MiB (`invalid-argument`) e regra negando (`permission-denied`).
3. Em cerca de 1 segundo a quarta pessoa some e o selo mostra "Salvo". O erro só aparece no console.

**Correção recomendada:**
```js
let saveFailed = false;
// no catch, antes do finally:
saveFailed = true;
// na primeira linha do onSnapshot:
if (saveFailed || snap.metadata.hasPendingWrites || saveDebounceTimer || saveSession.inFlight) return;
```
- Voltar `saveFailed` para `false` só depois de uma gravação aceita, ou no `detachWorkspaceListener`.
- Tentar de novo sozinho e dar um botão "Tentar de novo".
- Mostrar o motivo certo: hoje qualquer erro diz "Confira a internet" (`:1662`).

> **Faça esta antes de endurecer as regras (I2).** Regras mais rígidas geram mais recusas, e hoje toda recusa apaga trabalho em silêncio.

### B2. Aparelho desatualizado apaga o que foi feito em outro [Reproduzido]

**Onde:** `index.html:1538-1540` (`persistIfChanged`), `:1554` (`setDoc` do documento inteiro), `:1601` (ignora mudança remota enquanto há gravação local), `:3202`

**O que acontece:** cada gravação substitui o documento inteiro, sem conferir se ele mudou. A aba e a semana abertas também ficam no documento, então **trocar de aba já é uma gravação**.

**Como reproduzir:**
1. Abra a mesma conta nos aparelhos A e B, com 3 pessoas.
2. Deixe B sem rede (notebook dormindo, celular sem sinal).
3. Em A, adicione uma pessoa. O servidor passa a ter 4.
4. Em B, só toque na aba "Equipe" e volte a ter rede.
5. O servidor volta a ter 3 pessoas. B mostra "Salvo".

**Correção recomendada:**
1. Tirar do documento o que é só da tela: `activeTab`, `weekStartIso`, `activeScheduleStoreId`, `activeScheduleSectorId`, `activeConfigStoreId`. Guardar em `sessionStorage`. Isso resolve também I6.
2. Incluir um número de versão e gravar com `runTransaction`: se a versão do servidor for outra, não gravar e avisar "Esta escala mudou em outro aparelho".
3. No médio prazo, separar por documento: cadastro em um, cada semana em outro (resolve também I8).

### B3. XSS armazenado pelo nome do turno [Reproduzido]

**Onde:** `index.html:2136` (`renderModeNote`), inserido na tela em `:3134`, `:3374` e `:3798`

```js
`os turnos ${gone.map(sh => sh.name).join(', ')} serão removidos` : `o turno ${gone[0].name} será removido`
```

**Como reproduzir:**
1. Em Ajustes → Turnos, renomeie o segundo turno para `<img src=x onerror=alert(1)>` e confirme.
2. Marque "Um horário só".
3. O código roda dentro da sessão logada.

**Alcance real:** hoje só o dono da conta escreve no próprio documento, então explorar isso exige convencer a pessoa a colar o texto ou ter acesso à conta. Vira grave no dia em que houver mais de um usuário por loja. Também quebra com nomes comuns que tenham `<`. É bloqueador porque é execução de código confirmada e a correção é mínima.

**Correção recomendada:**
```js
`os turnos ${escapeHtml(gone.map(sh => sh.name).join(', '))} serão removidos` : `o turno ${escapeHtml(gone[0].name)} será removido`
```

**O que foi testado e está protegido:** nomes de empresa, loja, setor, pessoa, turno, cidade e feriado com aspas, crase, apóstrofo e `<img onerror>` em Escala, painéis, cobertura, Equipe, Ajustes, janelas, histórico de bloqueios e PDF. Só o ponto acima disparou.

### B4. Mudar o horário de um turno reescreve as semanas passadas [Reproduzido]

**Onde:** `index.html:2021-2028` (`confirmShifts` mantém o mesmo `id`), `:840-847` (`getShiftById`), `:1377` (`archiveShifts` só guarda turnos removidos)

**O que acontece:** a célula da escala guarda só o `id` do turno. Ao editar o horário, toda semana antiga passa a mostrar o novo. O PDF de uma semana já trabalhada sai com horário e total que não aconteceram.

**Como reproduzir:**
1. Semana de 04/01/2027, turno Tarde das 10:36 às 20:00. O PDF mostra **42h**.
2. Em 13/01, mude a Tarde para 13:00 às 21:00 e confirme.
3. Reimprima a semana de 04/01: agora mostra 13:00–21:00 e **35h**.

**Por que importa:** a escala impressa pode ser pedida em fiscalização ou processo. E todas as lojas terão de mexer nos turnos até 16/12/2027, quando o limite cai para 8h.

O mesmo vale para "Fechada": `operatingDays` não tem data de início, então fechar um dia hoje também muda a impressão das semanas antigas [Leitura].

**Correção recomendada:** ao confirmar com `start`, `end` ou `breakMinutes` diferentes, arquivar a versão antiga, criar um `id` novo e usar `remapShifts`, que já troca só de hoje em diante. Para o horário da loja, guardar versões com data de início.

### B5. Turno noturno é contado pelo relógio, sem a hora noturna reduzida [Reproduzido]

**Onde:** `index.html:554-561` (`calcShiftNetMinutes`), usado em `:866-879` e `:1044-1046`

**O que acontece:** pelo art. 73 da CLT, entre 22h e 5h cada 52min30s valem 1 hora de trabalho. O sistema conta 60 minutos.

**Como reproduzir:** turno das 21:00 às 06:24 com 1h de pausa, 5 dias.

| | Por dia | Na semana |
|---|---|---|
| Sistema | 8h24 | 42h, "dentro da lei" |
| Com hora reduzida (pausa tirada à noite) | cerca de 9h15 | cerca de 46h |

**Só afeta lojas com turno entre 22h e 5h.** Para elas, o sistema aprova uma escala acima do limite.

**Correção recomendada:** somar o tempo entre 22:00 e 05:00, descontar a pausa e multiplicar essa parte por `60 / 52.5` na conta do limite. Enquanto não estiver pronto, mostrar um aviso em turnos que passem das 22h. **Confirmar com advogado trabalhista** três pontos: a prorrogação após as 5h (Súmula 60 do TST), onde a pausa é descontada e a regra do setor.

---

## 🟡 Importantes: segurança

### I1. Campos que não são nomes entram crus no HTML [Reproduzido]

**Onde:** `index.html:2106-2108` (`sh.start`, `sh.end`, `sh.id`, `breakMinutes`), `:2156-2157`, `:2176` (`minStaff`), `:2727-2731` e `:2791-2792` (`emp.id` dentro de `onclick`), `:2755`, `:2835`, `:2924`, `:2973`, `:3089`, `:3106`, `:3146-3148`

**Como reproduzir:** grave pela API, no próprio documento, `shifts[0].start = '1"><img src=x onerror=…>'`. Ao abrir o app, o código roda. Confirmado também com `employees[0].id` e `sectors[0].minStaff`. Pela tela não dá para chegar a isso.

**Correção recomendada:** validar ao carregar, em `repairLoadedState` (`:1478`): horários com `/^\d{2}:\d{2}$/`, datas com `/^\d{4}-\d{2}-\d{2}$/`, ids com `/^[\w-]+$/` e números com `Number()`. Passar `escapeHtml` nesses pontos. `escapeHtml` sozinho não protege texto dentro de `onclick`, porque o navegador desfaz o escape antes de rodar; para os ids, a validação é o que resolve.

### I2. Regras do Firestore aceitam qualquer coisa do dono [Reproduzido]

**Onde:** `firestore.rules:4-6`

**O que acontece:** `{document=**}` com `read, write` permite, dentro do próprio espaço, criar subcoleções sem limite, gravar formato inválido e apagar tudo. Como qualquer pessoa pode criar conta, dá para usar o projeto como depósito de dados e gerar custo.

**Como reproduzir:** logado, gravar 900 KB em `workspaces/{uid}/lixo/qualquer`. Foi aceito.

**Correção recomendada** (testada no emulador: aceitou o documento normal e recusou formato inválido, documento incompleto, subcoleção e outra conta):
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /workspaces/{userId} {
      function dono() { return request.auth != null && request.auth.uid == userId; }
      function valido(d) {
        return d.keys().hasAll(['company', 'stores', 'sectors', 'employees', 'holidays', 'schedulesByWeek', 'weekStartIso'])
          && d.keys().size() <= 30
          && d.company is map
          && d.stores is list && d.stores.size() >= 1 && d.stores.size() <= 50
          && d.sectors is list && d.sectors.size() >= 1 && d.sectors.size() <= 50
          && d.employees is list && d.employees.size() <= 500
          && d.holidays is list && d.holidays.size() <= 300
          && d.schedulesByWeek is map
          && d.weekStartIso is string && d.weekStartIso.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$');
      }
      allow get: if dono();
      allow create, update: if dono() && valido(request.resource.data);
    }
  }
}
```
- Se B2 tirar `weekStartIso` do documento, tire-o daqui também.
- As regras não percorrem listas, então não validam cada pessoa. O tamanho máximo fica no limite de 1 MiB do próprio Firestore.
- Regras não limitam a frequência de gravação. Para isso: App Check e alerta de orçamento no Google Cloud.
- Testar com uma conta antiga antes de publicar.

### I3. Faltam cabeçalhos de segurança [Reproduzido]

**Onde:** `firebase.json:18-28` (só existe `Cache-Control`)

**Como reproduzir:** `curl -I` no site não traz CSP, `X-Frame-Options`, `Referrer-Policy` nem `X-Content-Type-Options`. Abri a tela de login do site dentro de um `<iframe>` de outra página e ela carregou, o que permite golpes de clique.

**Correção recomendada** (o CSP foi testado numa cópia, só com os endereços dos emuladores a mais: criar conta, gravar e carregar fontes funcionaram sem nenhum bloqueio):
```json
{ "key": "Content-Security-Policy", "value": "default-src 'none'; script-src 'self' 'unsafe-inline' https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'" },
{ "key": "X-Frame-Options", "value": "DENY" },
{ "key": "X-Content-Type-Options", "value": "nosniff" },
{ "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
{ "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
```
**Limite:** com `'unsafe-inline'`, o CSP não impede o XSS de B3. Ele reduz para onde os dados poderiam ser enviados. Tirar o `'unsafe-inline'` exige trocar os 98 atributos `on…=""` por `addEventListener`. Publicar primeiro como `Content-Security-Policy-Report-Only`.

### I4. Rascunho de uma conta aparece na conta seguinte [Reproduzido]

**Onde:** `index.html:3974-3978` (sessão encerrada não limpa `ui.drafts`), `:1866-1869` (`getDraft` compara só o `storeId`, e toda conta nova usa `store_1`), `:756-758`

**Como reproduzir:**
1. Na conta A, em Ajustes, digite um nome de setor e de loja sem confirmar.
2. Encerre a sessão sem usar o botão Sair desta aba (por exemplo, saindo em outra aba).
3. Entre com a conta B na mesma aba e abra Ajustes.
4. Os campos mostram o que A digitou. Se B clicar em "Confirmar alterações", grava na conta B.

**Correção recomendada:** no ramo sem usuário de `onAuthStateChanged`, chamar `clearDrafts()`, zerar `panel`, `person` e `undo`, e fazer `state = buildBlankState()`.

### I5. Sair sem internet perde a última mudança sem avisar [Reproduzido]

**Onde:** `index.html:3342` (só espera se houver `saveDebounceTimer`), `:1574-1579`

**Como reproduzir:** sem rede, mude o nome de uma pessoa, espere 1 segundo e clique em Sair. A saída leva 2 ms, sem aviso, e o nome nunca chega ao servidor.

**Correção recomendada:** testar também `saveSession.inFlight` e `cloudSyncStatus === 'erro'`. Se a gravação não confirmar em 5 segundos, perguntar "Há mudanças não salvas. Sair mesmo assim?". Acrescentar `beforeunload` para o mesmo caso ao fechar a aba.

---

## 🟡 Importantes: arquitetura e dados

### I6. Um aparelho muda a tela do outro [Reproduzido]

**Onde:** `index.html:749-753` (estado de tela dentro do documento), `:1617`, `:1633`

**Como reproduzir:** em B, abra Equipe e comece a editar uma pessoa. Em A, clique em Escala. B pula para Escala e o formulário some.

**Correção recomendada:** item 1 de B2.

### I7. Documento com formato inesperado trava a entrada com mensagem errada [Reproduzido]

**Onde:** `index.html:1617-1620` e `:1478-1502`

**Como reproduzir:** grave `{ onboardingCompleted: true, stores: 'x' }` no documento. Ao entrar, ocorre `state.stores.forEach is not a function`, o app fica na tela de login e mostra "Sem conexão com a nuvem".

**Correção recomendada:** validar `saved` antes de atribuir a `state`, com `try/catch` e mensagem própria ("Não conseguimos abrir seus dados"). O ponto bom é que o app não grava por cima nesse caso, e isso deve ser mantido.

### I8. Tudo em um documento só, com limite de 1 MiB [Reproduzido]

**Onde:** `index.html:775` (`schedulesByWeek`), `:1554`

Estimativa do espaço ocupado só pelas escalas:

| Equipe | Por semana | Enche em |
|---|---|---|
| 50 pessoas | cerca de 10,5 KB | 99 semanas |
| 100 pessoas | cerca de 21 KB | 49 semanas |

Ao passar do limite, cai em B1: toda mudança some em silêncio. O item I10 acelera isso.

**Correção recomendada:** um documento por semana em `workspaces/{uid}/weeks/{semana}`, com regra própria. Até lá, avisar quando `JSON.stringify(state).length` passar de 700 KB.

**Velocidade não é o gargalo hoje.** Medido neste computador, com 1 ano de histórico:

| Equipe | Redesenhar a Escala | Elementos na página |
|---|---|---|
| 10 pessoas, 1 loja | 7 ms | 568 |
| 50 pessoas, 5 lojas | 34 ms | 2.795 |
| 100 pessoas, 5 lojas | 60 ms | 4.976 |

Não medi em celular, onde tende a ser mais lento.

### I9. Ação confirmada depois de uma atualização remota age no objeto antigo [Reproduzido]

**Onde:** `index.html:3693-3706` (`e !== emp`). Mesmo risco em `:3752-3764` (`removeStoreAt(idx)` usa posição, não `id`) [Leitura]

**Como reproduzir:** abra "Tirar da equipe?", receba uma mudança de outro aparelho e confirme. A pessoa **continua** na equipe, mas a escala dela é apagada e refeita. No caso da loja, pode excluir a errada.

**Correção recomendada:** guardar o `id` e buscar de novo dentro de `run()`.

### I10. Navegar pelas semanas cria e grava escalas que ninguém pediu [Reproduzido]

**Onde:** `index.html:3196` (`ensureWeek` dentro de `render`), `:885-891`, `:1340-1343`

**Como reproduzir:**
1. Clique 30 vezes em "Próxima semana". O documento passa de 1 para 31 semanas gravadas.
2. Com a equipe recém-cadastrada, clique em "Semana anterior". O sistema inventa uma semana que não foi trabalhada e a usa no histórico.
3. No teste, o domingo 17/01 era permitido para duas mulheres. Depois do clique, passou a ser recusado por "2 domingos seguidos".

**Correção recomendada:** semana passada sem escala deve aparecer vazia, com "Sem escala registrada". Semana futura deve ser mostrada como prévia e gravada só quando o gestor mexer ou confirmar.

### I11. Um arquivo só, sem testes e sem histórico de versões [Leitura]

**Onde:** `index.html:459-3985` (cerca de 3.500 linhas de JavaScript), `:781-802` (`state` e `ui` globais)

Motor da lei, banco de dados, telas e ações dividem as mesmas variáveis. Desenhar a tela também altera e grava dados (`:3196`, `:3202`), origem de B2 e I10. A pasta não tem Git: o histórico são 6 cópias em `backup/`.

**Correção recomendada, em ordem de custo:**
1. `git init` na pasta.
2. Testes automáticos do motor. Ele já roda fora do navegador, foi assim que esta auditoria o testou.
3. Extrair `lei.js` (funções puras), depois `dados.js` e `telas.js`, com módulos nativos. Não precisa de framework.
4. Deixar `render()` sem efeitos.

---

## 🟡 Importantes: regras da escala 5x2

### I12. Só há dois feriados cadastrados, e o último é 01/01/2027 [Reproduzido]

**Onde:** `index.html:771-774`

**Como reproduzir:** crie uma conta e abra a semana de 01/05/2027. O feriado não existe e o sistema diz "Semana pronta… dentro da lei".

**Correção recomendada:** gerar os feriados nacionais por ano (21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11, 25/12 e 01/01), com a Sexta-feira Santa calculada. Para contas existentes, perguntar antes de incluir. Avisar quando a semana aberta for de um ano sem feriados cadastrados.

### I13. Loja 24h ou que fecha após a meia-noite nunca fica sem alerta [Reproduzido]

**Onde:** `index.html:1830-1838` (`shiftProblem`), `:2686-2692` (o alerta de turno esconde todos os outros)

| Loja | Turno | Resultado |
|---|---|---|
| 00:00 às 00:00 | 22:00 às 06:00 | "fora do horário da loja" |
| 06:00 às 06:00 | 00:00 às 06:00 | "fora do horário da loja" |
| 18:00 às 02:00 | 00:00 às 06:00 | alerta correto, o turno passa do fechamento |

**O pior efeito:** com esse alerta falso na faixa do topo, uma pessoa escalada nos 7 dias não aparecia ali. Só a etiqueta na linha dela continua.

**Correção recomendada:** comparar também com o turno deslocado em 24h e tratar abertura igual ao fechamento como 24h. Na faixa, mostrar primeiro pessoa fora da regra, depois turno, depois falta.

### I14. Turno que passa do fechamento no domingo não gera alerta [Reproduzido]

**Onde:** `index.html:1832` (confere só o primeiro dia útil aberto), `:711-720` (`shiftsOnDay` aceita qualquer sobreposição)

**Como reproduzir:** loja até 14:00 no domingo, turno Tarde das 10:36 às 20:00. A montagem escala gente da Tarde no domingo, conta as 8h24 inteiras e não avisa. O PDF manda trabalhar até 20:00 com a loja fechada.

**Correção recomendada:** conferir o turno contra cada dia aberto e alertar por dia. Permitir turno próprio de domingo.

### I15. "Semana pronta" com setor vazio ou turno sem ninguém [Reproduzido]

**Onde:** `index.html:2260` (`if (!team.length) return`), `:2271`, `:2703-2704`

**Como reproduzir:** crie o setor "Açougue" com mínimo de 2 pessoas e não cadastre ninguém. Ponha toda a equipe do Caixa no turno da manhã, com contagem "por dia". Resultado: zero faltas e "Semana pronta. Todos os dias cobertos e dentro da lei."

**Correção recomendada:** avisar "Açougue ainda não tem equipe". Na contagem por dia, avisar quando um turno da loja ficar sem ninguém.

### I16. Refazer a escala no meio da semana altera dias que já passaram [Reproduzido]

**Onde:** `index.html:3533` (`planWeek` sem proteger o passado), `:1367-1375` (`releaseClosedDays`), `:1340-1343`. A proteção existe em `fixPerson` (`:1293`) e em `replanFutureWeeks` (`:1415`), mas não aqui.

**Como reproduzir** (hoje = quarta, 13/01/2027):
- "Refazer escala → Manter mudanças": `folga folga T T T T folga` vira `T T T T T folga folga`. Segunda e terça, já passadas, viram dias trabalhados.
- Fechar as segundas-feiras e refazer: a segunda já trabalhada é apagada.
- Pessoa cadastrada na quarta aparece como se tivesse trabalhado segunda e terça.

**Correção recomendada:** usar o mesmo teste `addDaysIso(semana, d) < hoje` nos três pontos. Para pessoa nova, guardar a data de entrada.

### I17. Turno da noite que entra no feriado ou no domingo não é percebido [Reproduzido]

**Onde:** `index.html:1020-1057` (cada turno pertence só ao dia em que começa)

**Como reproduzir:**
- Turno de 24/12 às 21:00 até 25/12 às 06:24, com Natal "Loja fechada": nenhum alerta.
- Cinco sábados seguidos das 21:00 às 06:24 de domingo: todos válidos, sem contar no rodízio de domingos.

**Correção recomendada:** separar o turno nos dias que ele ocupa e avisar quando passar da meia-noite para feriado fechado ou domingo. **Como contar esse domingo é dúvida para o advogado.** Comece com aviso, sem bloquear.

### I18. Feriado municipal segue a loja quando ela muda de cidade [Reproduzido]

**Onde:** `index.html:816-823` (`ownCityForStore` olha só as lojas), `:826-838` (`normalizeCities` não atualiza rascunhos), `:2070-2082`

**Como reproduzir:**
1. Feriado só de Caruaru. Mude a cidade da loja para Olinda. O feriado de Caruaru passa a valer em Olinda.
2. Com rascunho aberto em Feriados, mude a cidade da loja 2 para a mesma da loja 1 e confirme Loja, depois Feriados. O feriado fica ligado a uma cidade que não existe mais e deixa de valer em todas as lojas, sem aviso.

**Correção recomendada:** em `ownCityForStore`, criar cidade nova também quando houver feriado usando a atual. Em `normalizeCities`, aplicar a troca de ids em `ui.drafts.holidays`.

---

## 🟢 Menores

| # | Onde | Achado | Correção |
|---|---|---|---|
| N1 | `index.html:2986-2990` | [Reproduzido] Se o navegador não disparar `afterprint`, cada impressão deixa um listener e o título da aba fica trocado. Simulei 5 impressões e ficaram 5 listeners | Guardar uma função fixa e removê-la antes de registrar de novo |
| N2 | `index.html:1696-1713` | [Reproduzido] Com a janela aberta, Tab alcança a tela de trás, e o foco não volta ao botão de origem | Pôr `inert` em `#appRoot` e guardar o foco anterior |
| N3 | `index.html:2917-2946` | [Reproduzido] Dia fechado com pessoa escalada sai como "Fechada" no PDF, mas as horas somam: 4 turnos visíveis e total de 42h | Imprimir "Escalado, loja fechada" ou descontar as horas |
| N4 | `index.html:2105`, `:2149`, `:2175`, `:3003` | [Leitura] Campos de texto sem tamanho máximo | `maxlength="80"` e corte ao gravar |
| N5 | `index.html:1707` | [Leitura] `cancelLabel` entra sem `escapeHtml`. Hoje só recebe texto fixo | Escapar por garantia |
| N6 | `index.html:479-486` | [Reproduzido] A chave do Firebase responde sem conferir a origem. **Ela é pública por natureza e não é vazamento**, mas pode ser usada fora do site | Restringir por domínio e por API no Google Cloud e ativar App Check |
| N7 | `index.html:1775`, `:3332` | [Leitura] Senha de 6 caracteres e conta sem confirmação de e-mail | Mínimo de 8 e `sendEmailVerification` |
| N8 | `HANDOFF.md` | [Leitura] Diz que `enforceRules` roda a cada tela e cita `searchWeek(..., allowOtherShifts)`. Os dois não existem mais | Atualizar e voltar a 15 linhas |

---

## O que foi testado e está correto

- **Virada de semana:** domingo 21:00 às 06:24 seguido de segunda às 08:00 é recusado pelos dois lados ("Só 1h36 de descanso").
- **35h e 59h:** sábado à noite, domingo de folga e segunda às 08:00 é recusado (25h36). Sexta à noite, duas folgas e segunda às 08:00 também (49h36).
- **Virada do ano:** semana de 28/12/2026 a 03/01/2027 com datas certas, e o descanso entre 03/01 e 04/01 é conferido.
- **Fuso horário:** `parseIsoDate` e `toIsoDate` usam os dois o horário local. 4.400 dias seguidos em São Paulo, Rio Branco, Noronha e Tóquio, sem nenhum erro de calendário. "Hoje" segue o relógio do aparelho.
- **Montagem automática:** 18.384 semanas de pessoas sorteadas (1, 2 e 3 turnos, com feriados e domingos), nenhuma fora da regra **pela régua do próprio sistema**. Isso não cobre B5 nem I17, que são falhas da régua.
- **Feriados:** com mais de um na mesma data, vale o mais forte (`CLOSED`, depois `OPEN_COMP`, depois `OPEN_NORMAL`).
- **Mudança para 40h/8h:** começa na semana que contém 16/12/2027.
- **Listeners:** 100 redesenhos com abrir e fechar painel não acumularam nenhum.
- **Acesso:** outra conta e visitante sem login são recusados. A recuperação de senha não revela quem tem cadastro. Arquivos internos (`HANDOFF.md`, `firestore.rules`) não estão expostos no site.

## Pontos fortes

- 🎉 A trava `newViolations` só barra o que piora a situação, então dá para consertar uma semana ruim aos poucos.
- 🎉 A leitura do servidor vem antes de qualquer gravação (`workspaceLoaded`), o que evita apagar uma conta ao abrir sem rede.
- 🎉 Quase todo texto digitado passa por `escapeHtml`.
- 🎉 Feriado, folga e ausência são conceitos separados no código e na tela.

## Ordem sugerida

1. **Agora, correções pequenas:** B1, B3, I4, I5, I7, I9.
2. **Em seguida, segurança:** I3, depois I2, sempre após B1.
3. **Dados:** B2 (com I6), I10, depois I8.
4. **Lei:** B4, I12, I16, I13, I14, I15, I18. B5 e I17 com o advogado.
5. **Base:** `git init` e testes do motor antes de mexer nas regras da lei.

## Limites desta auditoria

- O texto oficial da EC 141/2026 e da Portaria MTE 2.041/2026 não foi reconferido. A lógica foi comparada com o que o próprio código declara seguir.
- A hora noturna (B5) vem da CLT, art. 73, e da Súmula 60 do TST, citadas de memória, sem consulta ao texto. Não substitui parecer jurídico.
- Não houve teste em celular real, em Safari ou Firefox, nem com leitor de tela.
- As regras recomendadas em I2 foram testadas para gravação. Falta testar a leitura e uma conta antiga de verdade.
