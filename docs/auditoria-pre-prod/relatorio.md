# Auditoria antes do prod

Branch `auditoria-pre-prod`, a partir da `main` em `8b1ac2d` (PR #9 juntado). São 5 frentes, todas nesta branch e neste relatório. A auditoria só lê o código: nada foi corrigido nem publicado. Os testes que provam cada achado ficam no repositório.

Regra das frentes: **um problema só conta como achado se um teste no emulador o reproduz**. O que não tem teste vai para "Suspeitas não confirmadas".

Gravidade: **crítico** (vaza ou deixa gravar dado de outra empresa sem esforço), **alto** (vaza dado pessoal de outra loja, ou quebra a regra da lei, por um caminho comum), **médio** (o mesmo, mas só com condição especial ou com o usuário agindo de má-fé), **baixo** (pouco dado, dado sem valor ou caixa vazia hoje).

---

## Frente 1 – Isolamento

Pergunta: um usuário da empresa A ou da loja A lê ou grava alguma coisa da empresa B ou da loja B?

**Resumo:** nenhum achado crítico; 1 alto (1.2), 2 médios (1.1 e 1.5) e 2 baixos (1.3 e 1.4), depois da revisão do Jezuis em 18/12/2026. **Entre empresas, o isolamento dos dados está fechado**: as regras e as functions conferem a empresa pelo membro gravado no banco, e nenhum caminho testado lê ou grava dado de A em B. Os achados são **dentro da mesma empresa, entre lojas** (1.1, 1.2 e 1.3), **no link do PDF** (1.4) e **no convite** (1.5, que deixa a empresa A saber quem tem conta na plataforma).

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

#### 1.1 · Médio · `pedirCobertura` diz, pelas respostas, quem existe e quem está de férias em outra loja do grupo
- **Decisão do Jezuis (18/12/2026, na revisão da frente 1):** o gerente **pode** chamar gente de outra loja do mesmo grupo para cobertura, mesmo sem ter essa loja na lista dele. Chamar a pessoa e receber o nome e a função dela na cobertura está certo. O problema que fica é o que as respostas contam e a tela, que hoje não oferece o que o servidor aceita.
- **Onde:** `functions/src/coberturas.ts:42` (confere só a loja de destino; a loja base pode ser qualquer uma do grupo, `:46-48`), `:54` (mensagem própria para id que não existe), `:55-56` (mensagem própria para quem está de férias), `:48` (mensagem própria para loja fora do grupo). Na tela, `apps/web/src/telas/coberturas.ts:45-46` oferece só pessoas das lojas que quem pede já enxerga.
- **O que acontece:** no modo compartilhada, o gerente que só tem a loja2 pede cobertura de uma pessoa da loja1 (do mesmo grupo) informando o id dela. Cada resposta conta uma coisa diferente: "Pessoa não encontrada na loja dela" diz que **o id não existe**, "de férias" diz que **a pessoa está de férias** e o pedido aceito grava **nome e função**. Com ids em sequência, como os da semente do piloto (`p001`…), dá para varrer a equipe da outra loja e saber quem está de férias, sem passar por nenhuma tela.
- **Por que é médio:** só existe no modo compartilhada e entre lojas do mesmo grupo. Os ids criados pelo app e pela importação são aleatórios (20 caracteres), e cada pedido aceito deixa uma cobertura e um registro na Auditoria. Mas a resposta de férias sai sem deixar rastro nenhum.
- **Teste:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.1". O primeiro teste (chamar pelo id e receber nome e função) passa a ser o comportamento aceito pela decisão e continua passando depois da correção. O segundo (as respostas dizem se o id existe e se está de férias) é o que deve ser invertido.
- **Correção sugerida (com a decisão):**
  - **Tela:** mostrar os disponíveis das outras lojas do grupo para o dia escolhido, só com **nome, função e disponibilidade no dia**. É o papel da caixa Disponibilidade, lida pelo servidor ou com a regra da 1.3 corrigida. Nada de abrir a equipe, o cadastro ou as férias da outra loja.
  - **Servidor:** `pedirCobertura` aceita só lojas base do mesmo grupo da loja de destino (já confere, `:46-48`) e responde **a mesma mensagem genérica** para id que não existe, pessoa de loja fora do grupo e pessoa de férias (por exemplo, "Esta pessoa não está disponível neste dia."), sem mudar o código do erro entre os três casos.
  - Rever o teste antigo `functions/testes/funcoes.test.ts:412-419`, que espera "mesmo grupo" na mensagem.

#### 1.2 · Alto · A jornada `{colaborador}_{semana}` mistura duas pessoas de lojas diferentes que têm o mesmo id
- **Onde:** `functions/src/coberturas.ts:140` (chave da jornada sem a loja), `:166-172` (a aprovação lê a jornada que existir e grava por cima, trocando `lojaBase`), `functions/src/entrada.ts:52` (o motor da loja só lê jornadas com `lojaBase` dela), `functions/src/coberturas.ts:209` e `functions/src/ferias.ts:87` (a mesma chave). Do lado do banco, `firestore.rules:142-146` aceita qualquer id no colaborador novo.
- **O que acontece:** o id do colaborador só é único dentro da loja, mas a jornada é guardada na empresa sem a loja na chave. Se a loja1 e a loja2 têm cada uma um colaborador `ana` (pessoas diferentes), a segunda cobertura aprovada lê a jornada da primeira e grava as duas juntas, agora como da loja2. A loja1 **deixa de ver** o dia que a Ana dela trabalhou na loja2, e o servidor **publica uma semana de 6 dias** que ele mesmo tinha recusado minutos antes. O gerente da loja2 passa a ver, em `horasEmOutrasLojas`, horas que são da pessoa da loja1.
- **Por que é alto** (subiu de médio na revisão do Jezuis, 18/12/2026): quebra a conferência da lei, que é o centro do produto. O servidor publica uma semana fora da 5x2 sem avisar ninguém, e a escala publicada é a que vale para a empresa diante da fiscalização. Não precisa de nada raro: basta o modo compartilhada, que é o que dá sentido às coberturas, e um id repetido. As regras deixam o app escolher o id (um gerente de má-fé repete de propósito um id que viu numa cobertura), e as sementes e os testes já repetem ids entre lojas (`ana` em todas as lojas de `functions/testes/funcoes.test.ts`). Também mistura horas de duas pessoas de lojas diferentes. O uso normal do app e da importação cria ids aleatórios, mas isso só diminui a chance, não fecha a porta.
- **Testes:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.2", que reproduz a mistura e a publicação de 6 dias; `tests/regras/auditoria-isolamento.test.ts`, bloco "ACHADO 1.2 (parte do banco)", que mostra o gerente criando o colaborador com o id que escolheu.
- **Correção sugerida:** pôr a loja base na chave da jornada (`{lojaBase}_{colaborador}_{semana}`) em `aprovarCobertura`, `cancelarCobertura` e `marcarFerias`. Na aprovação, recusar se a jornada lida tiver outra `lojaBase`. Migrar as jornadas que já existirem (hoje, só as de teste no dev). Não basta obrigar id aleatório nas regras, porque o dono e os scripts gravam pelo servidor.

#### 1.3 · Baixo · A caixa Disponibilidade é lida por qualquer gerente da empresa, de qualquer loja
- **Onde:** `firestore.rules:113-115` (olha só o papel, não a loja).
- **O que acontece:** a caixa guarda nome, função e horas livres por loja e semana (`packages/tipos/src/index.ts:87`). O gerente só da loja1, e até o da loja3 suspensa, lê e lista a disponibilidade da loja2, mesmo com a empresa em equipes independentes.
- **Por que é baixo:** hoje nenhuma função grava nessa caixa, então ela está vazia no dev e vai estar vazia no prod. Vira **médio** no dia em que o servidor começar a gravar.
- **Teste:** `tests/regras/auditoria-isolamento.test.ts`, bloco "ACHADO 1.3" (o documento entra no teste como o servidor gravaria).
- **Correção sugerida:** só a loja do documento e as lojas do mesmo grupo, no modo compartilhada: por exemplo `resource.data.loja` com `acessaLoja`, ou ler pelo servidor, como `horasEmOutrasLojas`. Outra saída é tirar a regra até a caixa ter quem grave. Com a decisão da 1.1, é esta caixa que a tela de coberturas vai usar: o gerente da loja de destino lê a disponibilidade das lojas do mesmo grupo (só nome, função e disponibilidade no dia), e de nenhuma outra.

#### 1.4 · Baixo · O link do PDF continua abrindo depois que o acesso da pessoa é cortado, e o conteúdo do link não é cifrado
- **Onde:** `functions/src/links.ts:88-96` (`responderLink` só confere a assinatura e a validade), `:12` (24 h no WhatsApp), `:71` (o token leva empresa, loja, semana, pessoa e o nome do arquivo em base64, sem cifrar).
- **O que acontece:** o gerente desligado (`ativo: false`) já não pede link novo, mas o link de 24 h que pediu antes **ainda entrega o PDF da loja inteira**, 20 horas depois. Quem recebe um link lê nele os ids da empresa, da loja e da pessoa e o nome dela.
- **Por que é baixo:** é como um link de 24 h funciona: ele vale sem login, porque vai para o funcionário pelo WhatsApp. O estrago fica limitado à semana daquele PDF e às 24 horas. A assinatura não se adivinha nem se reaproveita para outra loja (os testes antigos de `functions/testes/links.test.ts` cobrem isso).
- **Testes:** `functions/testes/auditoria-isolamento.test.ts`, bloco "ACHADO 1.4" (2 testes).
- **Correção sugerida:** pôr no token o uid de quem pediu e, em `responderLink`, conferir se essa pessoa ainda é membro ativo com acesso à loja (uma leitura a mais) e se a loja não foi suspensa nem cancelada. Para o token não mostrar nada, usar um id opaco gravado no banco (a caixa Envios já existe) em vez do conteúdo em base64. Pensar também em 24 h ser mais que o necessário para o funcionário abrir.

#### 1.5 · Médio · Convidar pelo e-mail revela se a pessoa já tem conta, e põe a conta de outra empresa na empresa A sem aceite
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
