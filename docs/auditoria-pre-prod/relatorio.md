# Auditoria antes do prod

Branch `auditoria-pre-prod`, a partir da `main` em `8b1ac2d` (PR #9 juntado). São 6 frentes, todas nesta branch e neste relatório. A auditoria só lê o código: nada foi corrigido nem publicado. Os testes que provam cada achado ficam no repositório.

Regra das frentes: **um problema só conta como achado se um teste no emulador o reproduz**. O que não tem teste vai para "Suspeitas não confirmadas".

Gravidade: **crítico** (vaza ou deixa gravar dado de outra empresa sem esforço), **alto** (vaza dado pessoal de outra loja, ou quebra a regra da lei, por um caminho comum), **médio** (o mesmo, mas só com condição especial ou com o usuário agindo de má-fé), **baixo** (pouco dado, dado sem valor ou caixa vazia hoje).

---

## Frente 1 – Isolamento

Pergunta: um usuário da empresa A ou da loja A lê ou grava alguma coisa da empresa B ou da loja B?

**Resumo:** nenhum achado crítico; 1 alto (1.2, corrigido no PR #12), 2 médios (1.1 e 1.5) e 2 baixos (1.3 e 1.4), depois da revisão do Jezuis em 18/12/2026. **Entre empresas, o isolamento dos dados está fechado**: as regras e as functions conferem a empresa pelo membro gravado no banco, e nenhum caminho testado lê ou grava dado de A em B. Os achados são **dentro da mesma empresa, entre lojas** (1.1, 1.2 e 1.3), **no link do PDF** (1.4) e **no convite** (1.5, que deixa a empresa A saber quem tem conta na plataforma).

### Testes desta frente
- `tests/regras/auditoria-isolamento.test.ts`: 9 testes das regras (Firestore).
- `functions/testes/auditoria-isolamento.test.ts`: 9 testes das functions (Auth, Firestore e Storage).

Os blocos **ACHADO** passam hoje porque mostram o acesso que não devia existir: quando a correção entrar, eles têm de ser invertidos. Os blocos **OK** conferem isolamentos que já funcionam e que nenhum teste antigo cobria.

Como rodar só estes testes:
```
cd tests/regras && npx firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run auditoria-isolamento"
cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run auditoria-isolamento"
```
Resultado em 18/12/2026: 9 de 9 e 9 de 9 passando. Os tipos dos dois pacotes e o lint dos dois arquivos também passam.

### Achados

#### 1.1 · Médio · `pedirCobertura` diz, pelas respostas, quem existe e quem está de férias em outra loja do grupo · **Corrigido no PR #17**
- **Decisão do Jezuis (18/12/2026, na revisão da frente 1):** o gerente **pode** chamar gente de outra loja do mesmo grupo para cobertura, mesmo sem ter essa loja na lista dele. Chamar a pessoa e receber o nome e a função dela na cobertura está certo. O problema que fica é o que as respostas contam e a tela, que hoje não oferece o que o servidor aceita.
- **Onde:** `functions/src/coberturas.ts:42` (confere só a loja de destino; a loja base pode ser qualquer uma do grupo, `:46-48`), `:54` (mensagem própria para id que não existe), `:55-56` (mensagem própria para quem está de férias), `:48` (mensagem própria para loja fora do grupo). Na tela, `apps/web/src/telas/coberturas.ts:45-46` oferece só pessoas das lojas que quem pede já enxerga.
- **O que acontece:** no modo compartilhada, o gerente que só tem a loja2 pede cobertura de uma pessoa da loja1 (do mesmo grupo) informando o id dela. Cada resposta conta uma coisa diferente: "Pessoa não encontrada na loja dela" diz que **o id não existe**, "de férias" diz que **a pessoa está de férias** e o pedido aceito grava **nome e função**. Com ids em sequência, como os da semente do piloto (`p001`…), dá para varrer a equipe da outra loja e saber quem está de férias, sem passar por nenhuma tela.
- **Por que é médio:** só existe no modo compartilhada e entre lojas do mesmo grupo. Os ids criados pelo app e pela importação são aleatórios (20 caracteres), e cada pedido aceito deixa uma cobertura e um registro na Auditoria. Mas a resposta de férias sai sem deixar rastro nenhum.
- **Teste:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.1". O primeiro teste (chamar pelo id e receber nome e função) passa a ser o comportamento aceito pela decisão e continua passando depois da correção. O segundo (as respostas dizem se o id existe e se está de férias) é o que deve ser invertido.
- **Correção sugerida (com a decisão):**
  - **Tela:** mostrar os disponíveis das outras lojas do grupo para o dia escolhido, só com **nome, função e disponibilidade no dia**. É o papel da caixa Disponibilidade, lida pelo servidor ou com a regra da 1.3 corrigida. Nada de abrir a equipe, o cadastro ou as férias da outra loja.
  - **Servidor:** `pedirCobertura` aceita só lojas base do mesmo grupo da loja de destino (já confere, `:46-48`) e responde **a mesma mensagem genérica** para id que não existe, pessoa de loja fora do grupo e pessoa de férias (por exemplo, "Esta pessoa não está disponível neste dia."), sem mudar o código do erro entre os três casos.
  - Rever o teste antigo `functions/testes/funcoes.test.ts:412-419`, que espera "mesmo grupo" na mensagem.
- **Corrigido no PR #17:**
  - `pedirCobertura` responde a mesma mensagem, com o mesmo código (`failed-precondition`, "Esta pessoa não está disponível para cobrir neste dia..."), para id que não existe, pessoa desligada, de férias e loja fora do grupo. O grupo é conferido antes de ler a loja base.
  - Função nova `disponiveisParaCobrir` (loja de destino e dia): para cada outra loja do grupo, só nome, função e como a pessoa está no dia na loja dela (folga, horário do turno ou sem escala). Quem está desligado, de férias ou ausente no dia não aparece, e loja suspensa também não. Pede papel na loja de destino e fica vazia no modo independentes.
  - A tela de Coberturas usa essa lista no "Quem vem cobrir", no lugar da equipe das lojas que quem pede já via.
  - O bloco virou "CORRIGIDO 1.1", com 4 testes: o primeiro continua; o segundo foi invertido (as 4 respostas são iguais); dois são novos, para a lista e para quem pode ler a lista.
  - A disponibilidade sai da função, não da caixa Disponibilidade, que segue sem quem grave (ver 1.3).

#### 1.2 · Alto · A jornada `{colaborador}_{semana}` mistura duas pessoas de lojas diferentes que têm o mesmo id
- **Corrigido no PR #12** (18/12/2026, branch `claude/correcao-1-2-jornada-loja`). A jornada passa a ser `orgs/{org}/jornadas/{lojaBase}_{colaborador}_{semana}` (`idDaJornada` em `functions/src/entrada.ts`), em `aprovarCobertura`, `cancelarCobertura` e `marcarFerias`. A aprovação **recusa** se a jornada lida tiver outra `lojaBase` (ou outra pessoa), em vez de juntar as horas; o cancelamento só mexe na jornada da mesma pessoa. Quem lê (`lerHorasExternas` e `horasEmOutrasLojas`) já lia pelo campo `lojaBase` e continua assim, o que vale para a chave nova e para a antiga até a migração. **Migração:** `scripts/manutencao/migrar-jornadas.ts` (`npm run jornadas:migrar:dev -w scripts`; simulação por padrão, grava só com `--aplicar`, só emulador e dev), que copia cada jornada para o id novo e apaga a antiga na mesma transação, e deixa para conferir à mão a torta, a misturada e a que tem o id novo ocupado. **Não foi rodada no dev nem no prod.** Teste invertido: `functions/testes/auditoria-isolamento.test.ts`, "CORRIGIDO 1.2" (3 testes: jornadas separadas e a 6ª jornada recusada; cancelar uma Ana não mexe na outra; jornada torta recusa a aprovação); a migração, em `scripts/manutencao/migrar-jornadas.test.ts`. A parte do banco (o gerente escolhe o id pelo console) continua aceita: com a loja na chave, o id repetido não mistura mais nada.
- **Onde:** `functions/src/coberturas.ts:140` (chave da jornada sem a loja), `:166-172` (a aprovação lê a jornada que existir e grava por cima, trocando `lojaBase`), `functions/src/entrada.ts:52` (o motor da loja só lê jornadas com `lojaBase` dela), `functions/src/coberturas.ts:209` e `functions/src/ferias.ts:87` (a mesma chave). Do lado do banco, `firestore.rules:142-146` aceita qualquer id no colaborador novo.
- **O que acontece:** o id do colaborador só é único dentro da loja, mas a jornada é guardada na empresa sem a loja na chave. Se a loja1 e a loja2 têm cada uma um colaborador `ana` (pessoas diferentes), a segunda cobertura aprovada lê a jornada da primeira e grava as duas juntas, agora como da loja2. A loja1 **deixa de ver** o dia que a Ana dela trabalhou na loja2, e o servidor **publica uma semana de 6 dias** que ele mesmo tinha recusado minutos antes. O gerente da loja2 passa a ver, em `horasEmOutrasLojas`, horas que são da pessoa da loja1.
- **Por que é alto** (subiu de médio na revisão do Jezuis, 18/12/2026): quebra a conferência da lei, que é o centro do produto. O servidor publica uma semana fora da 5x2 sem avisar ninguém, e a escala publicada é a que vale para a empresa diante da fiscalização. Não precisa de nada raro: basta o modo compartilhada, que é o que dá sentido às coberturas, e um id repetido. As regras deixam o app escolher o id (um gerente de má-fé repete de propósito um id que viu numa cobertura), e as sementes e os testes já repetem ids entre lojas (`ana` em todas as lojas de `functions/testes/funcoes.test.ts`). Também mistura horas de duas pessoas de lojas diferentes. O uso normal do app e da importação cria ids aleatórios, mas isso só diminui a chance, não fecha a porta.
- **Testes:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.2", que reproduz a mistura e a publicação de 6 dias; `tests/regras/auditoria-isolamento.test.ts`, bloco "ACHADO 1.2 (parte do banco)", que mostra o gerente criando o colaborador com o id que escolheu.
- **Correção sugerida** (é o ponto 3 do princípio comum a 1.2, 2.1 e 2.2, decidido pelo Jezuis na revisão da frente 2): pôr a loja base na chave da jornada (`{lojaBase}_{colaborador}_{semana}`) em `aprovarCobertura`, `cancelarCobertura` e `marcarFerias`. Na aprovação, recusar se a jornada lida tiver outra `lojaBase`. Migrar as jornadas que já existirem (hoje, só as de teste no dev). Não basta obrigar id aleatório nas regras, porque o dono e os scripts gravam pelo servidor.

#### 1.3 · Baixo · A caixa Disponibilidade é lida por qualquer gerente da empresa, de qualquer loja · **Corrigido no PR #19** (ninguém lê pelo navegador; quem pode vir sai de `disponiveisParaCobrir`)
- **Onde:** `firestore.rules:113-115` (olha só o papel, não a loja).
- **O que acontece:** a caixa guarda nome, função e horas livres por loja e semana (`packages/tipos/src/index.ts:87`). O gerente só da loja1, e até o da loja3 suspensa, lê e lista a disponibilidade da loja2, mesmo com a empresa em equipes independentes.
- **Por que é baixo:** hoje nenhuma função grava nessa caixa, então ela está vazia no dev e vai estar vazia no prod. Vira **médio** no dia em que o servidor começar a gravar.
- **Teste:** `tests/regras/auditoria-isolamento.test.ts`, bloco "ACHADO 1.3" (o documento entra no teste como o servidor gravaria).
- **Correção sugerida:** só a loja do documento e as lojas do mesmo grupo, no modo compartilhada: por exemplo `resource.data.loja` com `acessaLoja`, ou ler pelo servidor, como `horasEmOutrasLojas`. Outra saída é tirar a regra até a caixa ter quem grave. Com a decisão da 1.1, é esta caixa que a tela de coberturas vai usar: o gerente da loja de destino lê a disponibilidade das lojas do mesmo grupo (só nome, função e disponibilidade no dia), e de nenhuma outra.

#### 1.4 · Baixo · O link do PDF continua abrindo depois que o acesso da pessoa é cortado, e o conteúdo do link não é cifrado
- **Corrigido no PR #23:** o link novo leva só um id opaco assinado. O que ele abre e quem pediu ficam em `linksPdf/{id}`, que só o servidor lê. Ao abrir, o servidor confere se quem pediu ainda é membro ativo com acesso à loja. Os links já enviados (conteúdo em base64) continuam abrindo até vencer, em no máximo 24 h. A validade de 24 h no WhatsApp ficou igual. Teste invertido: `functions/testes/auditoria-isolamento.test.ts`, "CORRIGIDO 1.4" (4 testes).
- **Onde:** `functions/src/links.ts:88-96` (`responderLink` só confere a assinatura e a validade), `:12` (24 h no WhatsApp), `:71` (o token leva empresa, loja, semana, pessoa e o nome do arquivo em base64, sem cifrar).
- **O que acontece:** o gerente desligado (`ativo: false`) já não pede link novo, mas o link de 24 h que pediu antes **ainda entrega o PDF da loja inteira**, 20 horas depois. Quem recebe um link lê nele os ids da empresa, da loja e da pessoa e o nome dela.
- **Por que é baixo:** é como um link de 24 h funciona: ele vale sem login, porque vai para o funcionário pelo WhatsApp. O estrago fica limitado à semana daquele PDF e às 24 horas. A assinatura não se adivinha nem se reaproveita para outra loja (os testes antigos de `functions/testes/links.test.ts` cobrem isso).
- **Testes:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.4" (2 testes).
- **Correção sugerida:** pôr no token o uid de quem pediu e, em `responderLink`, conferir se essa pessoa ainda é membro ativo com acesso à loja (uma leitura a mais) e se a loja não foi suspensa nem cancelada. Para o token não mostrar nada, usar um id opaco gravado no banco (a caixa Envios já existe) em vez do conteúdo em base64. Pensar também em 24 h ser mais que o necessário para o funcionário abrir.

#### 1.5 · Médio · Convidar pelo e-mail revela se a pessoa já tem conta, e põe a conta de outra empresa na empresa A sem aceite
- **Corrigido no PR #14**, junto com o 3.1 da frente 3 (`docs/auditoria-pre-prod/frente-3.md`): a resposta do convite é a mesma para conta nova e conta que já existe (`{ uid, enviadoPara }`, sem link), e todo convite nasce pendente, sem acesso, até a pessoa aceitar com a conta dela. Teste invertido: `functions/testes/auditoria-isolamento.test.ts`, "CORRIGIDO 1.5".
- **Onde:** `functions/src/membros.ts:33` e `:39`, `functions/src/comum.ts:69-76` (conta que já existe volta sem link; conta nova volta com link).
- **O que acontece:** o dono da empresa A convida o e-mail do dono de uma empresa concorrente. A resposta vem **sem link**, e um e-mail novo vem **com link**: o dono de A descobre quem já usa o EscalaFácil. E a conta da outra empresa vira **membro ativo** da A sem ter aceitado nada. Ela passa a ver a A na lista de empresas, mas a A não ganha acesso a nada da B.
- **Por que é médio** (subiu de baixo na revisão do Jezuis, 18/12/2026): não sai nenhum dado de dentro da outra empresa, mas a empresa A descobre quem usa o EscalaFácil, e os clientes são concorrentes na mesma cidade (o piloto tem 7 lojas em 2 cidades). Além disso, a A grava nome e e-mail de alguém de outra empresa e o põe como membro ativo sem aceite. Pela LGPD, isso é tratar dado de uma pessoa sem base, e abre caminho para golpe: o convite aparece para ela como uma empresa legítima na lista dela. Não precisa de condição especial: qualquer dono faz, quantas vezes quiser.
- **Teste:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.5".
- **Correção sugerida:** responder igual nos dois casos (mandar o link ou o aviso por e-mail pelo `correio`, sem devolver na resposta) e criar o membro como convite pendente, que só vale depois de a pessoa aceitar ao entrar.

### Suspeitas não confirmadas (sem teste que reproduza)
1. **Cache do navegador depois de sair.** O app usa o cache offline do Firestore (`apps/web/src/dados/firebase.ts:31`), e sair (`apps/web/src/dados/sessao.ts:75`) só faz `signOut`: o cache da conta anterior fica no aparelho. Num tablet que a loja divide entre gerentes, ou num aparelho em que entram contas de duas empresas, os documentos lidos pela conta anterior continuam no IndexedDB. Não reproduzi porque o emulador e os testes rodam em Node, sem IndexedDB. Para conferir: um teste de navegador (Playwright) que entra com o gerente da loja A, sai, entra com o da loja B e lê do cache um caminho da loja A. Se confirmar, a correção é `terminate` + `clearIndexedDbPersistence` ao sair.
2. **Barra dentro de `org` ou `loja` nas functions.** `exigirTexto` (`functions/src/comum.ts:81`) aceita `/`, e os caminhos são montados com o texto que vem do app (`orgs/${org}/…`). Não achei caminho explorável: a conferência do membro usa o mesmo começo de caminho e ninguém grava `members` fora do lugar. Conferir os ids com uma expressão como `^[A-Za-z0-9_-]{1,60}$` fecha a porta sem custo.
3. **A mesma `CHAVE_LINKS_PDF` no dev e no prod.** Se for a mesma chave, um link assinado no dev é aceito pela função do prod. Os ids de empresa e loja são diferentes, então o link não acharia o PDF, mas as chaves devem ser diferentes. Não conferi o Secret Manager, porque a auditoria só lê o código.
4. **Mensagens do motor nos resumos.** `L/resumos` guarda `alertas` e `bloqueios` com o texto do motor. Não vi nenhuma mensagem com nome ou loja de outra loja (`packages/motor/src/problemas.ts` não usa `lojaId`), mas não li todas as regras do motor uma a uma.

### Conferido e ok
- **Regras do banco entre empresas:** o dono da A não lê nem grava nada da B (os testes antigos de `tests/regras/regras.test.ts`, bloco 9, e os novos: grupos, coberturas, auditoria, jornadas, disponibilidade e members da B). Ninguém lista a coleção `orgs`. Consulta por todas as empresas (collection group) só existe para `members`, e só com o próprio uid: testado para as outras 11 caixas.
- **Regras do banco entre lojas:** o gerente da loja1 não lê loja, configuração, equipe, documentos, semanas, linhas, publicações, resumos, envios nem férias da loja2. Coberturas: só as duas lojas envolvidas leem, e só com filtro. Jornadas: só o dono. Auditoria: o supervisor só com `lojaId` das lojas dele, e o gerente nada.
- **Storage:** ninguém lê nem grava direto, nem o dono (testes antigos, blocos 1, 6, 7 e 8). O PDF só sai por link assinado com HMAC-SHA256. Trocar a loja ou a pessoa dentro do link derruba a assinatura, e o link vencido não abre (`functions/testes/links.test.ts`). O nome do arquivo no Storage vem do token assinado, não do pedido.
- **Functions chamáveis:** todas leem o membro em `orgs/{org}/members/{uid}` com o uid do token e conferem papel e loja antes de ler ou gravar: `criarLoja`, `convidarMembro`, `alterarAcesso` e `alterarModoEquipe` (só o dono da própria empresa), `publicarSemana`, `reabrirSemana`, `atualizarHorarios`, `marcarFerias`, `cancelarFerias`, `gerarPdf`, `linkDoPdf`, `registrarEnvio` e `horasEmOutrasLojas` (loja na lista), `aprovarCobertura` e `cancelarCobertura` (as duas lojas, ou a de destino no pedido), `pedirCobertura` (a loja de destino e a loja base no mesmo grupo, como o Jezuis decidiu; as respostas, ver 1.1). Passar `org` e `loja` de outra empresa dá `permission-denied` (bloco OK das functions). `alterarAcesso` e `convidarMembro` recusam loja que não é da empresa. Uma cobertura com gente da B, mesmo com a loja da B posta num grupo da A, dá `not-found`. As funções do admin pedem a claim `admin` e as duas etapas (`exigirAdmin`); `criarEmpresa` é só do admin.
- **Gatilhos** (`gerarPdfs`, `gerarResumo`, `gerarResumoDaLinha`, `gerarResumoDaCobertura`, `gerarResumoDasFerias`): usam a empresa e a loja do caminho do documento ou da cobertura gravada pelo servidor, e nunca dado do app.
- **Escaleto:** roda só no navegador (`apps/web/src/escaleto/escaleto.ts`), sem rede, só com a entrada do motor da loja aberta e com os totais de `horasEmOutrasLojas` (minutos por dia, sem loja, horário nem nome).
- **Resumos e painel do dono:** cada resumo é calculado com os dados de uma loja (`functions/src/resumos.ts`) e lido pelas regras só por quem acessa a loja. O painel abre os resumos das lojas da lista de quem entrou (`apps/web/src/telas/painel-dono.ts:24`).
- **Telas e busca:** a busca da Equipe filtra a lista que a tela já leu da própria loja. A busca do painel do admin filtra o que `adminEmpresas` devolveu, e essa função exige admin com duas etapas. As telas leem pelos caminhos de `apps/web/src/dados/caminhos.ts`, sempre com a empresa e a loja escolhidas, e as regras recusam o que não é da pessoa.
- **Gerente da loja A, na mesma empresa, vê da loja B:** os grupos (nome e ids das lojas), o documento da empresa (nome, CNPJ raiz e modo de equipe) e as coberturas em que a loja dele é a base ou o destino (nome, função e loja de quem vem). É assim por desenho, para pedir e receber cobertura. Além disso, só o que está nos achados 1.1, 1.2 e 1.3.

### Não conferido nesta frente
- O dev e o prod de verdade: as regras publicadas, o Secret Manager, as permissões (IAM), o bucket (ACL pública) e o `firebase.json` publicado. Tudo aqui é o código da `main` no emulador.
- O Hosting: o rewrite `/pdf/**` para `baixarPdf` e os cabeçalhos servidos.
- App Check e limite de chamadas: quantas tentativas por minuto alguém consegue para varrer ids (ver 1.1). Isso fica para a frente de abuso, se houver.
- `recuperarDuasEtapas` (sem login) e as ações do painel do admin a fundo: aqui só conferi que exigem admin e duas etapas. São do admin da plataforma, não de uma empresa para outra.
- O que vai dentro do PDF: o PDF da loja mostra quem vem cobrir de outra loja (nome, função e loja), por desenho. Não li o desenho dos modelos linha a linha.
- O cache offline no navegador (suspeita 1).

---

## Frente 2 – Gravações

Pergunta: todo caminho que grava ou apaga no banco ou no Storage (app, functions e scripts) bate com `firestore.rules` e `storage.rules`? O que o navegador consegue gravar que não devia, e o que fica solto quando algo é apagado ou desligado?

**Resumo:** nenhum achado crítico; 2 altos (2.1 e 2.2, confirmados pelo Jezuis em 18/12/2026 e corrigidos nos PRs #11 e #10), 4 baixos (2.3 a 2.6). **O que só o servidor grava continua fechado**: nenhum papel grava nem apaga pelo navegador status de publicação, versão, retrato, publicações, resumos, jornadas, coberturas, disponibilidade, auditoria, férias, acessos, lojas, assinaturas, admins nem PDFs. Os dois altos são do mesmo tipo: **as regras aceitam uma linha da semana que o servidor publica sem conferir de verdade**, e o resultado é uma semana fora da 5x2 publicada pelo servidor.

**Resposta à pergunta do achado 1.2 (id escolhido):** o app **não** deixa escolher o id. Pessoa nova pela tela ganha id aleatório (`apps/web/src/dados/equipe.ts:36`), e a importação usa o id de quem já existe ou um aleatório (`apps/web/src/dados/equipe.ts:54`, `apps/web/src/equipe/importacao.ts:184-199`). Grupos também nascem com id aleatório (`apps/web/src/dados/empresas.ts:45`). Mas as regras aceitam qualquer id em colaboradores, documentos e linhas (`firestore.rules:142-146`, `:177-187`, `:208-219`), e o gerente lê nas coberturas da loja dele o `colaboradorId` de quem vem de outra loja. Então **o 1.2 pode ser causado de propósito**: o gerente, com o app aberto, usa o console do navegador para criar na loja dele um cadastro com o id que leu numa cobertura. O teste está em `tests/regras/auditoria-gravacoes.test.ts`, bloco "Pergunta da frente 2". Isso reforça a gravidade alta do 1.2 e a correção que o relatório já sugere (a loja na chave da jornada), porque obrigar id aleatório nas regras não fecha o caminho do servidor.

### Decisão do Jezuis (18/12/2026, na revisão da frente 2)
- **2.1 e 2.2 ficam altos.** O **2.2 é o primeiro da lista de correções**: é o que se faz só com os botões do app.
- **Princípio de correção comum a 1.2, 2.1 e 2.2.** Na publicação:
  1. **o servidor valida pelo motor exatamente as linhas que serão publicadas**: todas, inclusive as de quem foi desligado e as de ids sem cadastro. O que vai para a publicação e para o PDF é o que o motor conferiu, nem mais nem menos (fecha o 2.2);
  2. **o servidor não confia em nenhuma marcação vinda do app**: as férias vêm da caixa Férias do servidor (ou do retrato da semana publicada), nunca do campo `ferias` da linha (fecha o 2.1);
  3. **as horas de cobertura ficam guardadas com a loja na chave** (`{lojaBase}_{colaborador}_{semana}`), para que duas pessoas de lojas diferentes com o mesmo id nunca se misturem (fecha o 1.2).
- As correções de cada achado, mais abaixo, seguem este princípio. Fechar os campos nas regras (2.1) e avisar ao desligar (2.2) são camadas a mais, não substituem a conferência no servidor.
- **Ordem das correções desta frente e do 1.2:** 2.2, depois 2.1 e 1.2. Os baixos (2.3 a 2.6) vêm depois.
- **Prazo de guarda do CPF e do celular de quem foi desligado (LGPD):** pendente de decisão do Jezuis (suspeita 3).

### Testes desta frente
- `tests/regras/auditoria-gravacoes.test.ts`: 20 testes das regras (Firestore e Storage).
- `functions/testes/auditoria-gravacoes.test.ts`: 6 testes das functions (Auth, Firestore e Storage), que mostram o que o servidor faz com o que as regras aceitaram.

Como nas outras frentes, os blocos **ACHADO** passam hoje porque mostram a gravação que não devia ser aceita, e devem ser invertidos quando a correção entrar. Os blocos **OK** conferem recusas que nenhum teste antigo cobria.

Como rodar só estes testes:
```
cd tests/regras && npx firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run auditoria-gravacoes"
cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run auditoria-gravacoes"
```
Resultado em 18/12/2026: 20 de 20 e 6 de 6 passando. Os tipos dos dois pacotes e o lint dos dois arquivos também passam.

### Achados

#### 2.1 · Alto · A marca de férias que vem na linha da semana tira o dia da conta das folgas, e o PDF publicado mostra "Férias"
- **Corrigido no PR #11** (18/12/2026, branch `claude/correcao-2-1-ferias`). **No servidor (a correção):** `comFerias` (`packages/motor/src/ferias.ts`), usada por `paraEntrada`, tira a marca `ferias` de todo dia que vem da linha e só marca os dias da caixa Férias (ou do retrato, na semana publicada). Assim o motor, a publicação, o retrato e o PDF nunca acreditam na marca gravada pelo navegador, inclusive em linhas antigas que já a tenham. **Nas regras (camada a mais):** `celulaValida` aceita só `tipo`, `turnoId` e `manual` (booleano). Testes invertidos: `functions/testes/auditoria-gravacoes.test.ts`, "CORRIGIDO 2.1" (3 testes); `tests/regras/auditoria-gravacoes.test.ts`, "CORRIGIDO 2.1 (parte do banco)" (4 testes); `packages/motor/testes/ferias.test.ts`, "a marca de férias só vem da caixa Férias" (4 testes).
- **Onde:** `firestore.rules:249-251` (`celulaValida` confere só `tipo` e `turnoId`; qualquer outro campo do dia passa). `packages/motor/src/ferias.ts:18-19` (`comFerias` só põe a marca nos dias da caixa Férias, não tira a que já veio na linha). `packages/motor/src/regras.ts:272` (dia com `ferias` sai da conta dos dias de trabalho). `functions/src/publicar.ts:55` (o retrato guarda o dia como férias). `functions/src/modelos/modelo.ts:68` e `:87` (o PDF escreve "Férias" e não soma as horas desse dia).
- **O que acontece:** o gerente grava, pelo console do navegador, a linha da Ana com 6 turnos e `ferias: true` no sábado, sem nenhuma férias marcada para ela. O servidor, que recusava a mesma semana sem a marca (1 folga só), **publica**. A semana passa a guardar o sábado como férias oficiais (`retrato.ferias`), e o PDF da loja e o da Ana mostram "Férias" no sábado e 30 h na semana. A escala combinada com a pessoa é de 6 dias; o documento publicado diz 5 dias e férias.
- **Por que é alto:** é a conferência da lei, o centro do produto, desligada por quem ela existe para limitar: o empregador. Não precisa de condição nenhuma (qualquer loja, qualquer modo de equipe), só do console do navegador com o app aberto. E o PDF publicado fica falso: registra férias que não existem. O app nunca grava essa marca (`apps/web/src/escala/gravacoes.ts:35` troca o dia de férias pelo que estava antes), então isso só acontece de propósito. Pela tabela de gravidade, má-fé seria médio; subi para alto pelo mesmo motivo da revisão do 1.2 (o servidor publica semana fora da lei). **Confirmado alto pelo Jezuis (18/12/2026).**
- **Testes:** `tests/regras/auditoria-gravacoes.test.ts`, "ACHADO 2.1 (parte do banco)" (2 testes); `functions/testes/auditoria-gravacoes.test.ts`, "ACHADO 2.1".
- **Correção sugerida** (princípio da decisão, ponto 2): nas regras, fechar os campos do dia (`c.keys().hasOnly(['tipo', 'turnoId', 'manual'])`, sem `ferias`). No servidor, não confiar na marca que vem do banco: em `paraEntrada`, tirar `ferias` de toda célula antes de aplicar as férias da caixa Férias (ou do retrato, na semana publicada). As duas coisas, porque linhas antigas podem já ter a marca.

#### 2.2 · Alto · Linha de pessoa desligada, ou de um id sem cadastro, entra na publicação sem o motor conferir
- **Corrigido no PR #10** (18/12/2026, branch `claude/correcao-2-2-publicacao-2ee391`). `publicarSemana` (`functions/src/publicar.ts`, `linhasConferidas`) passa a levar para a publicação, a folha, o hash e o retrato **só as linhas da equipe que o motor conferiu**. Linha de quem não está na equipe ativa, ou de um id sem cadastro, com algum dia que não é folga, **recusa a publicação** com o nome (ou "a linha "x" (sem cadastro)") e o caminho para corrigir ("Volte a pessoa para a equipe, limpe a linha dela e publique de novo."), com `details.foraDaEquipe`. Linha só de folgas fica de fora sem recusar. As regras do banco continuam aceitando a linha (por desenho: o servidor é o lugar certo). Teste invertido: `functions/testes/auditoria-gravacoes.test.ts`, bloco "CORRIGIDO 2.2" (5 testes). O aviso ao desligar, no app, fica como camada a mais, para depois.
- **Onde:** `packages/motor/src/banco.ts:95` (o motor confere só quem está ativo), mas `packages/motor/src/banco.ts:71-76` e `functions/src/publicar.ts:59-60` levam para a publicação **todas** as linhas da semana; `functions/src/folha.ts:23-27` põe o nome de quem tem linha (ou "Sem nome"). Do lado do banco, `firestore.rules:210-215` não confere se o colaborador existe nem se está ativo.
- **O que acontece:** a Ana está com 6 dias na semana e o servidor recusa publicar. O gerente aperta **Desligar** na Equipe, publica e aperta **Voltar para a equipe** (`apps/web/src/telas/equipe.ts:131` e `:322`). A semana de 6 dias sai publicada, com o nome dela e 36 h no PDF. Tudo pelos botões do app, sem console. E uma linha com um id que não tem cadastro também sai, com 7 dias, como "Sem nome" no PDF da loja. Sem má-fé, o mesmo caminho põe no PDF uma pessoa desligada com a semana que ela não vai mais trabalhar.
- **Por que é alto:** o servidor publica uma semana fora da 5x2, de novo sem condição especial, e agora só com os botões do app. Pela tabela seria médio (precisa de má-fé), mas o caminho é o mais curto de todos e quem o usa é o empregador. **Confirmado alto pelo Jezuis (18/12/2026), primeiro da lista de correções.**
- **Testes:** `tests/regras/auditoria-gravacoes.test.ts`, "ACHADO 2.2 (parte do banco)" (2 testes); `functions/testes/auditoria-gravacoes.test.ts`, "ACHADO 2.2".
- **Correção sugerida** (princípio da decisão, ponto 1): no servidor, ao publicar, passar pelo motor todas as linhas que vão para a publicação, inclusive as de quem foi desligado e as de ids sem cadastro (hoje `banco.ts:95` deixa de fora quem não está ativo). Linha com turno de quem não está na equipe, ou de um id sem cadastro, recusa a publicação com uma mensagem que diga o nome (ou o id), e o gerente limpa a linha antes de publicar. No app, ao desligar, perguntar o que fazer com as semanas em rascunho em que a pessoa tem turno. Nas regras não dá para conferir sem um `get()` a mais por linha; o servidor é o lugar certo.

#### 2.3 · Baixo · Cadastro e configuração aceitam campos sem tipo nem tamanho, e o pacote de regras da lei vem da configuração · **Corrigido no PR #19** (parte do banco: tipos no cadastro, `pacoteRegras` só pelo servidor; o conteúdo dos turnos ainda não)
- **Onde:** `firestore.rules:237-247` (`colaboradorValido` confere tipo só de nome, sexo, ativo, consentimento e histórico; `funcao`, `setor`, `turnoPadrao`, `diasSeguidosAntes`, `domingosSeguidosAntes` e `semanaDoHistorico` passam com qualquer tipo e tamanho; os itens de `historicoLojas` também). `firestore.rules:133-139` (na configuração, só o tamanho das listas `dias`, `turnos` e `setores` e o `modo`; o conteúdo dos turnos, `feriados`, `historico`, `convencao`, `anteciparFase40h` e `pacoteRegras` passam com qualquer valor). `functions/src/entrada.ts:26-28` (o servidor escolhe o pacote de regras da lei pelo `pacoteRegras` da configuração).
- **O que acontece:** o gerente grava uma pessoa com a função como mapa, com 100 mil letras, o setor como número e o histórico como texto. O supervisor grava a configuração com turnos e feriados em qualquer formato, apaga o histórico de horários e troca o `pacoteRegras`; com o pacote trocado, a loja deixa de publicar ("O pacote de regras ... não foi encontrado."). O app não lê nem grava `pacoteRegras` (só repassa: `apps/web/src/loja/salvar-config.ts:30`).
- **Por que é baixo:** precisa do console, e o motor trata a maior parte do lixo de forma segura (texto vira 0 em `packages/motor/src/tempo.ts:8-12` e `regras.ts:50-51`). Hoje só existe o conjunto `2026-12` na caixa Regras, então trocar o pacote só trava a própria loja. Vira **alto** no dia em que houver dois conjuntos (por exemplo, um com convenção mais folgada): o supervisor escolheria qual lei o servidor confere. O efeito de cada campo torto no PDF e no motor não foi provado (ver suspeitas).
- **Testes:** `tests/regras/auditoria-gravacoes.test.ts`, "ACHADO 2.3 (parte do banco)" (2 testes); `functions/testes/auditoria-gravacoes.test.ts`, "ACHADO 2.3".
- **Correção sugerida:** nas regras, tipo e tamanho de cada campo do cadastro (`funcao` texto até 80, `setor` e `turnoPadrao` texto até 60, os dois contadores inteiros de 0 a 60, `semanaDoHistorico` data). Na configuração, `pacoteRegras` igual ao que está gravado (`request.resource.data.pacoteRegras == resource.data.pacoteRegras`: só o servidor troca) e `anteciparFase40h` booleano. O conteúdo dos turnos (horário `^[0-2][0-9]:[0-5][0-9]$`, pausa inteira) fica melhor num conferidor do servidor ou numa regra com os primeiros itens, porque as regras não fazem laço.

#### 2.4 · Baixo · Desligar não fecha a cobertura aprovada da pessoa · **Corrigido no PR #20** (gatilho `cancelarCoberturasDeQuemSaiu`: cancela as coberturas de hoje em diante, tira da jornada e registra)
- **Onde:** `apps/web/src/dados/equipe.ts:34-45` (desligar só grava `ativo: false`), `functions/src/folha.ts:38-44` (quem vem cobrir sai das coberturas aprovadas, sem olhar se a pessoa ainda está na equipe).
- **O que acontece:** a Ana, da loja1, tem cobertura aprovada no sábado na loja2. Ela é desligada. A cobertura continua "aprovada", a jornada continua com as horas dela, e a loja2 publica com a Ana em "quem vem cobrir" no PDF. Ninguém é avisado. (O pedido ainda não aprovado de quem foi desligado é recusado na aprovação: bloco OK do mesmo teste.)
- **Por que é baixo:** não quebra regra da lei nem vaza dado; é um PDF que promete alguém que não vem, e a loja2 pode contar com ela no mínimo do setor.
- **Teste:** `functions/testes/auditoria-gravacoes.test.ts`, "ACHADO 2.4" (2 testes: o achado e o OK).
- **Correção sugerida:** desligar pelo servidor (uma função `desligarColaborador`), que cancela com motivo as coberturas pedidas e aprovadas a partir de hoje, tira os dias da jornada e avisa as duas lojas, como `cancelarCobertura` já faz. Ou, mais simples, a tela de desligar listar as coberturas futuras e pedir para cancelar antes.

#### 2.5 · Baixo · Apagar o grupo não desfaz o pedido de cobertura em aberto · **Corrigido no PR #20** (aprovar confere o grupo de novo; recusar continua livre)
- **Onde:** `firestore.rules:98` (o dono apaga o grupo sem condição), `functions/src/coberturas.ts:46-48` (o grupo é conferido no pedido) e `:116-175` (não é conferido de novo na aprovação).
- **O que acontece:** a loja2 pede a Ana da loja1. O dono apaga o grupo das duas lojas. Um pedido novo é recusado ("mesmo grupo"), mas o supervisor ainda aprova o antigo, entre duas lojas que já não dividem a equipe.
- **Por que é baixo:** quem aprova é o dono ou um supervisor das duas lojas, que pode tudo nelas; não quebra a lei (o motor confere as duas lojas). É uma regra do produto que deixa de valer.
- **Testes:** `tests/regras/auditoria-gravacoes.test.ts`, "ACHADO 2.5 (parte do banco)"; `functions/testes/auditoria-gravacoes.test.ts`, "ACHADO 2.5".
- **Correção sugerida:** em `aprovarCobertura`, conferir de novo que as duas lojas estão num mesmo grupo (a mesma consulta de `pedirCobertura`). Ao apagar ou mudar um grupo, mostrar os pedidos em aberto entre as lojas que saem.

#### 2.6 · Baixo · O banco aceita registros soltos: CPF sem pessoa, semana fora do calendário e `pacoteUsado` qualquer · **Corrigido no PR #19**
- **Onde:** `firestore.rules:179-186` (documento de um id sem cadastro), `:194` (o id da semana só precisa ter o formato `AAAA-MM-DD`: terça-feira ou `0000-99-99` passam), `:206` (`pacoteUsado` do rascunho com qualquer valor).
- **O que acontece:** o gerente grava CPF e celular de um id que não existe na equipe, cria a semana `2026-12-15` (terça) e a `0000-99-99`, grava linha nelas e põe um mapa em `pacoteUsado`.
- **Por que é baixo:** o servidor recusa publicar fora da segunda (`exigirSegunda`) e troca o `pacoteUsado` ao publicar (`functions/src/publicar.ts:64`). O que sobra é lixo no banco, e um CPF guardado sem pessoa ligada, que ninguém vê na tela e que a LGPD manda não guardar.
- **Teste:** `tests/regras/auditoria-gravacoes.test.ts`, "ACHADO 2.6" (3 testes).
- **Correção sugerida:** nas regras, `exists()` do colaborador ao criar o documento (um `get` a mais, só na criação); conferir no id da semana o mês (01 a 12) e o dia (01 a 31) e deixar a segunda para o servidor, ou criar o rascunho pelo servidor; `pacoteUsado` vazio no rascunho.

### Quem apaga o quê
| O quê | Pelo navegador | Pelo servidor ou script | Fica solto? |
|---|---|---|---|
| Colaborador | ninguém (`firestore.rules:147`); desligar = `ativo: false` | ninguém | linhas em rascunho (2.2), coberturas e jornada (2.4), CPF e celular (suspeita 3), férias futuras (o motor ignora quem está desligado) |
| Documentos (CPF e celular) | dono e gerente da loja, com a loja ativa (`:186`) | `remover-cpf-invalido` tira só o campo `cpf`, com precondição de versão | nada |
| Linha da semana | dono, supervisor e gerente, só em rascunho e com a loja ativa (`:216-218`) | ninguém | nada |
| Grupo | dono (`:98`) | ninguém | pedidos de cobertura em aberto (2.5) |
| Semana, configuração, acesso, loja, empresa | ninguém (testado: bloco OK e testes antigos 3, 4 e 7) | `atualizarHorarios` apaga só o retrato do rascunho; a semente do piloto apaga a empresa inteira (só no dev) | nada |
| Férias | ninguém (teste antigo 9c) | `cancelarFerias`, com motivo, reabrindo as semanas | nada |
| Cobertura e jornada | ninguém | `cancelarCobertura` tira o dia e apaga a jornada vazia; a cobertura fica como "cancelada" | nada |
| Publicação, resumo, envio, auditoria, assinatura, admins, PDFs | ninguém | ninguém | nada |

### Suspeitas não confirmadas (sem teste que reproduza)
1. **Efeito dos campos tortos do 2.3.** Função como mapa vira "[object Object]" na cobertura (`functions/src/coberturas.ts:65` usa `String()`); uma função de 100 mil letras vai para a folha de cada publicação e, com 300 pessoas, pode passar do limite de 1 MiB do documento e travar a publicação da loja. Não testei o PDF nem o tamanho limite.
2. **Ausências sem tamanho.** `firestore.rules:259` limita a lista de ausências a 7, mas não o texto do motivo, que vai para a folha e para o PDF (`functions/src/folha.ts:29-32`). Mesmo risco de tamanho da suspeita 1. Não testei.
3. **CPF e celular de quem foi desligado ficam para sempre** em Documentos. Não é falha das regras, é falta de uma regra de guarda (LGPD: guardar só o necessário). **Pendente de decisão do Jezuis (18/12/2026):** qual o prazo de guarda (apagar ao desligar, ou depois de um prazo).
4. **Quem vem cobrir não conta no mínimo do setor no servidor.** O app passa as coberturas ao motor (`apps/web/src/telas/escala.ts:86`), mas `functions/src/entrada.ts:30` não lê coberturas (`dados.coberturas` fica vazio em `packages/motor/src/banco.ts:107`). Se o mínimo do setor bloqueia, o servidor recusa uma semana que a tela mostra certa. Não testei; é da frente do motor.
5. **`criarLoja` com `cidadeId` com barra ou fuso inválido** dá erro interno em vez de mensagem (`functions/src/lojas.ts:22-27` e `:37`). Nada é gravado (a transação cai). Não testei.

### Conferido e ok
- **Gravações do app contra as regras**, uma por uma:
  - grupos (`apps/web/src/dados/empresas.ts:44-47`, `firestore.rules:93-98`);
  - cadastro e documento, pela tela e pela importação (`apps/web/src/dados/equipe.ts:34-63`, `firestore.rules:142-146` e `:177-187`; testes antigos de `app-edicoes.test.ts`);
  - rascunho da semana, numa transação com a hora do servidor e o próprio uid (`apps/web/src/dados/escala.ts:68-77`, `firestore.rules:192-201`; teste antigo 4);
  - linha com `versao` = vista + 1 e o próprio uid (`apps/web/src/dados/escala.ts:97-105`, `firestore.rules:210-215`);
  - configuração campo por campo (`apps/web/src/dados/lojas.ts:30-31`, `firestore.rules:130-139`).

  Cada uma grava só os campos da lista das regras. O app não apaga nada além de grupo e documento.
- **O que só o servidor grava**, com teste: status, versão, autor e retrato da semana; publicações, resumos, envios, auditoria, coberturas, jornadas, disponibilidade, férias, acessos, loja, empresa, assinaturas, admins e webhookEvents; regras, feriados e convenções sem admin com duas etapas; PDFs no Storage. Nenhum papel grava nem apaga, nem o dono, nem o admin com duas etapas onde não há regra. (Testes antigos 3, 4, 7, 9c e do bloco "formato"; novos no bloco OK.)
- **Functions:** todas conferem o que recebem. Textos com tamanho máximo, datas no formato, semana na segunda, papel numa lista, lojas que existem na empresa, tipos, canais e assuntos de envio numa lista, motivo até 500 letras. `alterarAcesso` nunca deixa a empresa sem dono ativo; `convidarMembro` recusa quem já é membro; `marcarFerias` limita os dias e exige a pessoa ativa; `pedirCobertura` exige a pessoa ativa, o turno e o setor existentes e o dia que ainda não passou; `aprovarCobertura` recusa quem foi desligado depois do pedido. Gravam só pelo Admin SDK, em transação quando leem antes de gravar, e com registro na Auditoria.
- **Storage:** só `functions/src/pdf.ts` grava, num caminho montado da empresa, da loja, da semana e da versão da publicação e do id da linha (id de documento do Firestore, que não tem `/`). `storage.rules` nega tudo a todos.
- **Scripts:** a semente grava as linhas com `versao: 1` e `atualizadoPor`, que o app edita depois (versão 2); `remover-cpf-invalido` grava só com a precondição da versão lida (`lastUpdateTime`); a recuperação do admin grava só em `admins/{uid}`. A semente que apaga a empresa (`recursiveDelete`) é a do piloto, só no dev, e já está nas regras de `.claude/rules/scripts-e-ambientes.md`.

### Não conferido nesta frente
- As regras publicadas no dev e no prod: tudo aqui é o código da branch no emulador.
- O efeito de cada campo torto do 2.3 em cada regra do motor e no desenho do PDF (suspeitas 1 e 2).
- O tamanho máximo da publicação e do resumo com 500 pessoas por loja (fica para a frente de desempenho, se houver).
- As ações do painel do admin a fundo (`functions/src/admin.ts`): só conferi que exigem admin com duas etapas e gravam com motivo e auditoria.
- A fila do aparelho (`caderno` em `apps/web/src/dados/escala.ts`), que reenvia mudanças guardadas sem internet: não conferi se reenviar uma linha antiga pode passar por cima de outra.
- O webhook do Asaas, que ainda não existe (Etapa 8).
