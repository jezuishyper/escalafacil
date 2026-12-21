## Frente 6 – Configuração real, App Check, limite de tentativas e funções do admin

> Seção escrita em arquivo próprio para não conflitar com as frentes 3 e 4, que rodaram ao mesmo tempo. Entra no `relatorio.md` quando as frentes forem juntadas na `auditoria-pre-prod`.

Pergunta: o que está publicado no dev e no prod bate com o repositório? O que falta no prod para a Etapa 7? O App Check está ligado? Dá para martelar login, convites, códigos de recuperação, links de PDF e as funções chamáveis? As funções do admin exigem a claim e as duas etapas, pedem motivo, gravam auditoria e devolvem só números?

Como nas outras frentes, nada foi corrigido nem publicado. Nos projetos reais (`escalafacil-dev-44012` e `escalafacil-prod-83fed`) rodei **só leituras** (`firebase`, `gcloud` e as APIs REST de leitura do Google, com o login do Jezuis). Nenhum segredo, chave ou token aparece aqui: dos segredos, só se existem e onde; a chave dos links do dev e a do prod foram comparadas pelo hash, sem mostrar nenhuma das duas. Achado de código tem teste no emulador; achado de configuração tem a saída da leitura (resumida abaixo de cada um).

**Resumo:** nenhum achado crítico; **2 altos** (6.1 e 6.6), 2 médios (6.5 e 6.7) e 6 baixos (6.2, 6.3, 6.4, 6.8, 6.9 e 6.10).
- **6.1 (alto)** é o mais sério: o cadastro livre de contas está ligado no Auth do dev e do prod, e o servidor aceita uma conta que já existe como dono ou gerente. Quem cria antes a conta com o e-mail de um futuro dono ou gerente entra na empresa com a senha que escolheu. A correção de configuração é desligar a criação de conta no Auth, no mesmo passo de ligar o Identity Platform no sábado.
- **6.6 (alto, prod)**: o prod **não está vazio** como diz o `estado-atual.md`. Tem a empresa Supermercado Santana (1 loja em Gravatá, 46 pessoas, um dono e um gerente), criada em 17/12/2026, **sem os pacotes de regras da lei e sem nenhum feriado**. Hoje nenhuma semana publica no prod, e a loja não tem o Natal nem o Ano-Novo.
- O resto da configuração está em ordem: regras, índices e funções do dev batem com o repositório; o prod está na versão da Etapa 6 (servidor e regras iguais aos da tag `etapa-6`), como esperado; segredos, alertas, backups e orçamentos existem nos dois.

### Testes desta frente
- `functions/testes/auditoria-config.test.ts`: 10 testes das functions (Auth, Firestore e Storage). Um deles importa o `functions/src/index.ts` de verdade e chama as 24 funções chamáveis por HTTP, como o navegador.
- `tests/regras/auditoria-config.test.ts`: 2 testes das regras (Firestore).

Os blocos **ACHADO** passam hoje porque mostram o comportamento que não devia existir: quando a correção entrar, eles têm de ser invertidos. Os achados só de configuração (6.6 a 6.10) não têm teste: a prova é a leitura do projeto.

Como rodar só estes testes:
```
cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run auditoria-config"
cd tests/regras && npx firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run auditoria-config"
```
Resultado em 18/12/2026: 10 de 10 e 2 de 2 passando. Os tipos dos dois pacotes e o lint dos dois arquivos também passam. (Rodei com as portas trocadas, por uma configuração temporária fora do repositório, porque as frentes 3 e 4 estavam com os emuladores abertos nas portas padrão.)

### O que está publicado (dev x prod x repositório)

| O quê | Repositório (`auditoria-pre-prod`, igual à `main` em `8b1ac2d` fora dos testes e documentos) | escalafacil-dev | escalafacil-prod |
|---|---|---|---|
| Versão publicada | — | `etapa-7-34-gb58695f` (site, funções e regras em 18/12/2026, 04:47 UTC) | site com a mensagem `visual-1` (`59f5731`), funções e regras em 17/12/2026, 16:23 UTC. O `visual-1` é a `etapa-6` mais 9 commits só de telas e prints: servidor, regras e índices iguais aos da tag `etapa-6` |
| Regras do Firestore | `firestore.rules` | **igual** ao repositório | igual à tag `etapa-6`. Diferenças para o repositório: admin grava `regras`, `feriados` e `convencoes` **sem** as duas etapas; CPF só confere os 11 números (sem os dígitos) |
| Regras do Storage | `storage.rules` | igual | igual (o arquivo não mudou desde a Etapa 6) |
| Índices compostos | 5 (coberturas ×3, jornadas, auditoria) e a isenção de `members.uid` | os mesmos 5, prontos | os mesmos 5, prontos |
| Funções | 30, todas v2, `southamerica-east1`, nodejs24, até 10 instâncias | as 30, ativas | **23**: faltam `adminVisaoGeral`, `adminEmpresas`, `adminFicha`, `adminAcao`, `adminSaude`, `adminCodigos` e `recuperarDuasEtapas`. `criarEmpresa` lá é a da Etapa 6: só a claim `admin`, sem as duas etapas |
| Segredos (`defineSecret`) | só `CHAVE_LINKS_PDF` (nenhum outro `defineSecret` nem `.env` no código) | existe (versão 1), usado por `linkDoPdf` e `baixarPdf` | existe (versão 1), usado pelas mesmas duas. **A chave do prod é diferente da do dev** (comparadas pelo hash) |
| Auth: tipo | — | Identity Platform | Firebase Authentication (sem Identity Platform) |
| Auth: duas etapas | obrigatória para o admin | TOTP ligado (`adjacentIntervals: 5`) | **desligada** |
| Auth: domínios autorizados | — | `localhost`, `…dev-44012.firebaseapp.com`, `…dev-44012.web.app` | `localhost`, `…prod-83fed.firebaseapp.com`, `…prod-83fed.web.app` |
| Auth: criação de conta pelo navegador | o app nunca cria conta (só `signInWithEmailAndPassword`); quem cria é o servidor | **ligada** | **ligada** |
| Auth: proteção de e-mail (enumeração) | — | ligada | ligada |
| App Check | nada no código (nem no app, nem `enforceAppCheck` nas funções) | API do App Check desligada | API desligada; **nenhum app web registrado** no projeto |
| Dados | — | empresa `piloto` (ver `estado-atual.md`) | **1 empresa** (Supermercado Santana), 1 loja, 46 pessoas ativas, 2 membros (dono e gerente), 3 contas no Auth (as duas e a do admin). Sem documentos (CPF ou celular), sem semanas, sem publicações. **0 pacotes de regras, 0 feriados, 0 convenções** |
| Alertas de erro | — | 1 alerta ("erro nas funções do servidor"), ligado, 1 canal de e-mail | o mesmo alerta, ligado, 1 canal de e-mail |
| Backups do Firestore | — | diário (7 dias) e semanal de domingo (98 dias); último de 17/12/2026 pronto | os mesmos dois; último de 17/12/2026 pronto |
| Orçamento | — | R$ 50 (50%, 90% e 100%; aparece duas vezes na conta de faturamento) | R$ 200 (50%, 90% e 100%; também em dobro) |
| Storage | — | sem acesso público; IAM só do projeto | igual |
| Cabeçalhos do site e `/pdf/` | `firebase.json` | CSP, HSTS, X-Frame-Options e os demais servidos; `/pdf/<token inválido>` dá 403 | igual |

**O que falta no prod para a Etapa 7:** o Identity Platform e o TOTP; as 7 funções do painel do admin e da recuperação; as regras novas (admin com duas etapas, CPF com dígitos); os pacotes de regras e os feriados (6.6); e, depois de entrar com as duas etapas, os códigos de recuperação. A empresa que já existe foi criada antes da Etapa 7 e não tem `assinaturas/{org}`: o painel lê o status pelas lojas (coberto por `functions/testes/admin.test.ts`, "empresa de antes da Etapa 7").

### Achados

#### 6.1 · Alto · Cadastro aberto no Auth: quem cria antes a conta com o e-mail de um futuro dono ou gerente entra na empresa com a senha dele · **Código corrigido no PR #18** (falta a configuração)
- **Configuração (prova):** a configuração do Auth dos dois projetos (`identitytoolkit.googleapis.com/admin/v2/projects/<id>/config`) vem com `client.permissions: {}`, ou seja, sem `disabledUserSignup`: a criação de conta pelo navegador está **ligada** no dev e no prod. Qualquer pessoa cria uma conta com a chave pública que o próprio site serve em `/__/firebase/init.json`.
- **Código:** `functions/src/comum.ts:69-77` (`contaPorEmail`: conta que já existe volta sem link e é usada como está, sem olhar se o e-mail foi confirmado nem quem criou a conta), usado por `criarEmpresa` (`functions/src/empresa.ts:24`) e `convidarMembro` (`functions/src/membros.ts:33`). As regras não olham `email_verified` (`firestore.rules:47-49` só para o admin).
- **O que acontece:** alguém que sabe ou adivinha o e-mail que vai ser usado (o do dono que o admin vai cadastrar, ou o de um gerente que o dono vai convidar: `gerente.loja@empresa`) cria a conta antes, com a senha dele. Quando o admin cria a empresa (ou o dono convida), a conta já existe: não sai link, ninguém é avisado, e o membro é gravado com o uid de quem criou. Ele entra com a própria senha e vê tudo o que o papel deixa: equipe, escalas e CPFs da loja ou, como dono, da empresa inteira. Como dono, ainda convida uma conta só dele como segundo dono, e o acesso fica mesmo depois que o dono de verdade usar "esqueci a senha".
- **Por que é alto:** é o dado mais sensível do sistema (CPF e celular de todos os funcionários de uma empresa) na mão de alguém de fora, sem nenhuma conta na empresa. A condição (saber o e-mail antes) é fácil: os convites do piloto são ~15 logins com e-mails previsíveis, e o 1.5 deixa descobrir quais e-mails já têm conta. Pela tabela seria médio (condição especial), mas o estrago é o de um crítico e a correção é barata. O Jezuis decide.
- **Situação de hoje no prod:** as 3 contas que existem têm o e-mail confirmado e já entraram (leitura do Auth). Não há sinal de conta criada por fora, mas os próximos convites do piloto estão abertos a isso.
- **Testes:** `functions/testes/auditoria-config.test.ts`, "ACHADO 6.1" (2 testes: pela criação da empresa e pelo convite do gerente); `tests/regras/auditoria-config.test.ts`, "ACHADO 6.1 (parte do banco)" (a conta sem e-mail confirmado, posta como dono, lê CPF de todas as lojas; e o OK de que, antes disso, não lê nada).
- **Correção sugerida:**
  - **Configuração (sábado):** no prod, depois de ligar o Identity Platform, desligar a criação de conta (Authentication → Configurações → Ações do usuário → "Ativar criação de conta"; ou `client.permissions.disabledUserSignup: true`). O servidor cria as contas pelo Admin SDK, que não depende disso, e o app nunca cria conta. Pensar também em desligar "Ativar exclusão" (a pessoa apagar a própria conta). O mesmo no dev, antes, para testar um convite.
  - **Código:** em `contaPorEmail`, não aproveitar conta que já existe sem e-mail confirmado e sem nunca ter entrado: tratar como convite pendente (ver 1.5) ou recusar com uma mensagem para o admin. Nas regras, `request.auth.token.email_verified == true` em `membro()` fecha o resto, mas só depois de conferir que as contas criadas pelo servidor ficam com o e-mail confirmado ao definir a senha pelo link.

- **Corrigido no PR #18 (código):**
  - Desde o PR #14 (3.1 e 1.5), todo convite nasce pendente e só a conta do e-mail convidado o aceita.
  - Agora, aceitar ou recusar exige o **e-mail confirmado** (`meuConvite` em `functions/src/membros.ts`).
  - Uma conta que já existe **sem** o e-mail confirmado também recebe o link de criar a senha (`contaPorEmail` em `functions/src/comum.ts`). Quem abre o link é a dona do e-mail: ela define a senha, a conta fica confirmada e a senha de quem criou a conta antes para de valer. Teste com o link de verdade no emulador.
  - Conta já confirmada continua sem receber nada.
  - O bloco virou "CORRIGIDO 6.1", com 3 testes. Nas regras, o bloco virou "POR DESENHO 6.1 (parte do banco)": `email_verified` em `membro()` fica como camada a mais, depois de conferir as contas do dev.
- **Falta (configuração, com o Jezuis):** desligar a criação de conta no Auth do dev e do prod, como na correção sugerida acima.

#### 6.2 · Baixo · App Check desligado: nenhuma função chamável o exige, e o Firestore e o Storage também não
- **Configuração (prova):** a API do App Check (`firebaseappcheck.googleapis.com`) está **desligada** no dev e no prod ("has not been used in project … or it is disabled"): não há App Check em nenhum serviço, nem em modo de observação. O prod não tem nenhum app web registrado (`/__/firebase/init.json` do prod vem sem `appId`), e o App Check precisa de um. As chaves de API dos dois projetos não têm restrição de site (`browserKeyRestrictions: {}`).
- **Código:** nenhum `initializeAppCheck` no app (`apps/web/src/dados/firebase.ts`) e nenhum `enforceAppCheck` nas funções (`functions/src/index.ts:60-61`, `:87`, `:94`).
- **O que acontece:** o teste sobe as 24 funções chamáveis do `index.ts` num servidor HTTP e chama cada uma sem o token do App Check e sem login: todas rodam a própria lógica (respondem "Entre na sua conta", "Preencha a empresa", "Código de recuperação inválido" etc.). Uma função de controle com `enforceAppCheck: true` recusa o mesmo pedido com `UNAUTHENTICATED` antes de rodar. Um token falso também passa: sem a exigência, o token inválido só vira um aviso no log.
- **O que fica exposto:** tudo o que hoje se faz com a chave pública pode ser feito por um script, de qualquer lugar e no ritmo que quiser: criar contas (6.1), tentar senhas no login (6.10), varrer ids no `pedirCobertura` (1.1), tentar códigos de recuperação e travar a do admin (6.3), chamar `gerarPdf` sem parar (6.4) e ler ou gravar no Firestore com uma conta válida, fora do app. As regras do banco e a conferência de papel e loja continuam valendo: o App Check não abre nem fecha dado nenhum.
- **Por que é baixo:** sozinho, não vaza nada; é uma camada a mais contra robôs. Mas é o que faria 6.1, 6.3, 6.4 e 1.1 deixarem de ser fáceis de automatizar.
- **Teste:** `functions/testes/auditoria-config.test.ts`, "ACHADO 6.2" (3 testes).
- **Correção sugerida:** **não ligar no sábado.** Ligar o App Check com exigência sem testar derruba o app inteiro no primeiro dia. Depois do início do piloto: registrar o app web no prod, ligar o provedor reCAPTCHA Enterprise, pôr `initializeAppCheck` no `conectar()` (fora do emulador, ou com o token de depuração), publicar no dev, observar as métricas do App Check (pedidos verificados x não verificados) por alguns dias e só então exigir no Firestore, no Storage e com `enforceAppCheck: true` nas funções (`setGlobalOptions`). Restringir as chaves de API aos domínios do site (como o item 7 das pendências já pede para o legado).

#### 6.3 · Baixo · O bloqueio de 1 hora da recuperação diz qual e-mail é do admin, e qualquer pessoa trava a recuperação dele · **Corrigido no PR #24** (mesma resposta; 5 por origem e 30 por conta em 1 hora)
- **Onde:** `functions/src/recuperacao.ts:74-77` (e-mail que não é admin recebe sempre "inválido"), `:84-86` e `:98` (o e-mail do admin, depois de 5 erradas, recebe "Muitas tentativas"), `:90` (a contagem é por conta, não por quem tenta).
- **O que acontece:** sem login, 6 tentativas erradas para um e-mail qualquer dão sempre "Código de recuperação inválido."; para o e-mail do admin, a 6ª dá "Muitas tentativas… Espere 1 hora". A resposta, que foi feita igual de propósito para não revelar quem é admin, muda justamente nesse ponto. E quem descobre o e-mail trava a recuperação do admin por 1 hora, de novo a cada hora, até com o código certo.
- **O limite em si funciona:** 5 tentativas por hora por conta, contra códigos de cerca de 50 bits: não dá para adivinhar um código.
- **Por que é baixo:** o e-mail do admin é pouco dado, e travar a recuperação não tira o acesso de quem já entrou; sobra o script `npm run admin:recuperar`. Mas o e-mail do admin é o alvo mais valioso da plataforma (regras da lei, criar, suspender e cancelar empresas).
- **Testes:** `functions/testes/auditoria-config.test.ts`, "ACHADO 6.3" (2 testes).
- **Correção sugerida:** depois de 5 erradas, responder a mesma mensagem genérica de "inválido" também para o admin (e só registrar o bloqueio no `historico`), e contar as tentativas também por quem tenta (o IP vem em `rawRequest`), além da conta. Com o App Check (6.2), o script fica mais difícil.

#### 6.4 · Baixo · Funções que criam contas ou custam caro não têm limite de chamadas · **Corrigido em parte no PR #24** (30 convites por empresa por dia; `gerarPdf` não refaz o pronto e registra na Auditoria). O limite geral por uid em todas as funções ficou de fora
- **Onde:** `functions/src/membros.ts:27-44` (`convidarMembro`), `functions/src/pdf.ts:82-94` (`gerarPdfDaSemana`), e nenhuma função chamável conta chamadas (`functions/src/index.ts`).
- **O que acontece:** o dono cria 20 contas no Auth em seguida, cada uma com link de senha (cada convite de e-mail novo cria uma conta, e conta não se apaga pelo app). O `gerarPdf` refaz **todos** os PDFs da semana (o da loja e um por pessoa: 300 no piloto) a cada chamada, sem conferir se já estão prontos e sem registro na Auditoria. Qualquer dono, supervisor ou gerente chama quantas vezes quiser.
- **Por que é baixo:** precisa de uma conta da empresa, e o estrago é custo e lentidão, não dado. Mas o teto de 10 instâncias por função faz um `gerarPdf` em laço (512 MiB, até 2 minutos cada) ocupar a geração de PDF de todos os clientes, e o orçamento do prod (R$ 200) só avisa, não para.
- **Testes:** `functions/testes/auditoria-config.test.ts`, "ACHADO 6.4" (2 testes).
- **Correção sugerida:** no `gerarPdf`, não refazer se o PDF da publicação estiver `pronto` (ou só depois de alguns minutos do `geradoEm`), e registrar na Auditoria. No `convidarMembro`, um limite por empresa e por dia (um contador na própria empresa, na mesma transação). Um limite geral por uid (contador por minuto num documento do servidor) cobre o resto, inclusive o `pedirCobertura` do 1.1.

#### 6.5 · Médio · "Reenviar convite" dá ao admin o link de senha de um dono que nunca entrou, numa empresa que já tem dados · **Corrigido no PR #14**
- **Onde:** `functions/src/admin.ts:27` (a ficha pega o primeiro dono ativo, `limit(1)`, pela ordem do uid), `:230-243` (dono que nunca entrou: o link de definir senha volta para o admin).
- **O que acontece:** o dono de verdade já usa o app e põe a sócia como segunda dona; ela ainda não entrou. O admin pede "reenviar convite" (com motivo): a ficha escolhe a sócia, e o link de senha dela vem para o admin. Com o link, o admin define a senha da sócia, entra como dona e vê a equipe e os CPFs da empresa. A Auditoria da empresa registra "gerou um novo convite para o dono", com o e-mail, mas o dono só vê se olhar o Histórico.
- **Por que é médio:** quebra a regra do painel ("o admin nunca vê nomes, CPFs ou escalas"), mas precisa do admin agindo de má-fé (ou da conta dele tomada, o que exige senha e TOTP) e de uma empresa com um segundo dono que ainda não entrou. O comentário do código (`:226-229`) só pensou no dono que já entrou.
- **Teste:** `functions/testes/auditoria-config.test.ts`, "ACHADO 6.5".
- **Correção sugerida:** reenviar só se a empresa ainda não tem nenhum membro que já entrou (ou nenhuma pessoa na equipe), e escolher o dono pela data de criação, não pelo uid; nos outros casos, mandar o e-mail do Firebase para a caixa do dono (como já faz com quem entrou), nunca o link para o admin. Avisar o dono na tela inicial quando o admin fizer uma ação na empresa.

- **Corrigido no PR #14** (junto com o 3.1):
  - "reenviar convite" só manda o e-mail do Firebase para a caixa do dono e nunca devolve o link ao admin;
  - a ficha escolhe o dono ativo e, sem ele, o pendente.
  - O bloco virou "CORRIGIDO 6.5" no PR #18.

#### 6.6 · Alto · O prod tem o cliente piloto cadastrado, mas sem as regras da lei e sem feriados: nenhuma semana publica e a loja não tem o Natal
- **Configuração (prova):** leitura do Firestore do prod: `orgs` 1 (Supermercado Santana, criada em 17/12/2026 às 06:16 UTC, modo independentes), 1 loja em Gravatá com assinatura `teste`, 46 colaboradores ativos, 2 membros (dono e gerente), 0 documentos, 0 semanas. **`regras`: 0 documentos; `feriados`: 0; `convencoes`: 0.** A configuração da loja aponta para o pacote `2026-12` e tem **0 feriados** (4 turnos e 10 setores). Nenhum colaborador tem telefone ou CPF no cadastro (o "mover telefone para documentos" do módulo do servidor não é preciso).
- **O que acontece:** `functions/src/entrada.ts:26-28` procura o pacote `2026-12` em `regras` e, sem ele, recusa: "O pacote de regras "2026-12" não foi encontrado." Ou seja, hoje **nenhuma semana publica no prod**, nem gera PDF. E a loja foi criada antes de existir qualquer feriado no banco, então não recebeu nenhum (`functions/src/lojas.ts:39-46` só copia os feriados na criação): a semana de 21/12 tem o Natal e a de 28/12 tem o Ano-Novo, e o motor as montaria como dias comuns.
- **Por que é alto:** bloqueia o piloto no primeiro dia (falha fechada, sem publicar nada errado) e, se alguém semear as regras e esquecer os feriados, o servidor confere e publica as semanas do Natal e do Ano-Novo sem os feriados, o que é a conferência da lei errada. O `docs/piloto/checklist-producao.md` manda semear (passo 2) antes de cadastrar a empresa; a ordem foi invertida. O `estado-atual.md` diz que o prod está "sem empresas nem sementes".
- **Correção sugerida (sábado, ver o checklist):** semear com `node sementes/carregar.ts --destino prod --confirmo-producao` (com os feriados de PE, Caruaru e Gravatá já em `scripts/sementes/feriados.ts`, se o Jezuis tiver as listas), e pôr os feriados na loja de Gravatá pela tela Loja (as lojas que já existem não recebem sozinhas). Não publicar semana de teste no prod, que já tem dado de cliente: conferir pelo `npm run acompanhamento -w scripts -- --destino prod --org <org>` e pela tela. Atualizar o `estado-atual.md`.

#### 6.7 · Médio · O prod de hoje aceita o admin só com a senha
- **Configuração (prova):** no prod, `mfa.state: DISABLED` e tipo `FIREBASE_AUTH` (sem Identity Platform); as regras publicadas deixam o admin gravar `regras`, `feriados` e `convencoes` com `request.auth.token.admin == true`, sem o segundo fator (diferença para o repositório na tabela acima); `criarEmpresa` publicada é a da Etapa 6 (`exigirAdmin` sem `segundoFator`). A conta do admin no prod não tem segundo fator.
- **Por que é médio:** quem tiver a senha do admin troca as regras da lei de todos os clientes e cria empresas. Precisa da senha (má-fé ou vazamento), e é exatamente o que o plano de sábado resolve.
- **Correção:** a do plano: Identity Platform, TOTP, publicar a Etapa 7, cadastrar o TOTP do admin e gerar os códigos.
- **Atenção à ordem:** publicada a Etapa 7, o admin só usa o painel e só grava regras e feriados com as duas etapas. Se as sementes forem carregadas pelo script (Admin SDK), isso não importa; se forem pela tela, só depois do TOTP.

#### 6.8 · Baixo · `localhost` está nos domínios autorizados do Auth do prod
- **Configuração (prova):** `authorizedDomains` do prod: `localhost`, `escalafacil-prod-83fed.firebaseapp.com` e `escalafacil-prod-83fed.web.app` (o dev também tem `localhost`).
- **O que acontece:** uma página rodando em `localhost` pode usar o Auth do prod com a chave pública (entrar por redirecionamento e usar links de ação apontando para lá). Com só e-mail e senha, o efeito é pequeno, mas o prod não precisa: o desenvolvimento usa o emulador.
- **Correção sugerida:** tirar `localhost` do prod (Authentication → Configurações → Domínios autorizados). No dev pode ficar.

#### 6.9 · Baixo · O banco do prod pode ser apagado inteiro sem trava, e não tem recuperação por ponto no tempo
- **Configuração (prova):** `gcloud firestore databases describe` no prod: `DELETE_PROTECTION_DISABLED` e `POINT_IN_TIME_RECOVERY_DISABLED` (o dev igual). Os backups existem (diário com 7 dias e semanal com 98 dias, o último de 17/12/2026 pronto).
- **Por que é baixo:** precisa de alguém com acesso de dono ao projeto (hoje 1 pessoa e 3 contas de serviço com "editor"). Com o backup diário, o pior caso é perder um dia de escalas.
- **Correção sugerida:** ligar a proteção contra exclusão no prod (tem volta). Pensar na recuperação por ponto no tempo (7 dias, custo pequeno com o volume do piloto), que cobre o erro de script entre dois backups.

#### 6.10 · Baixo · Login com a política de senha padrão (6 letras) e sem reCAPTCHA
- **Configuração (prova):** a configuração do Auth dos dois projetos vem sem `passwordPolicyConfig` (vale o padrão do Firebase: no mínimo 6 caracteres, sem exigência de tipo) e sem `recaptchaConfig`. A proteção de enumeração de e-mail está ligada nos dois.
- **O que acontece:** dono e gerente, que leem CPF e celular, podem ter senha de 6 letras. O único freio contra tentar senhas é o limite interno do Google por IP, que não se configura nem se lê (ver suspeitas). Sem App Check (6.2), o login é chamado direto pela API.
- **Correção sugerida:** com o Identity Platform ligado, política de senha com mínimo de 10 caracteres (modo "exigir" para contas novas e "avisar" para as que existem) e, depois, o reCAPTCHA Enterprise no login por e-mail e senha (modo auditoria primeiro).

### Suspeitas não confirmadas (sem teste nem leitura que prove)
1. **Quantas tentativas de senha o Auth aguenta.** O emulador não limita o login e o limite do Google ("TOO_MANY_ATTEMPTS_TRY_LATER") não aparece na configuração. Não testei contra o dev nem o prod, porque seria chamar o login de verdade. Para conferir: no dev, com uma conta de teste, um laço de 50 senhas erradas e ver quando começa a recusa.
2. **`baixarPdf` martelado com um link válido.** Cada acesso baixa o arquivo do Storage e devolve; um link de 24 h vale quantas vezes quiser, por quem o tiver. É custo de saída do Storage, não dado (o link já dá o PDF). Não medi.
3. **Teto de 10 instâncias por função.** `setGlobalOptions({ maxInstances: 10 })` vale para cada função. Com 7 lojas publicando a escala da semana ao mesmo tempo, `gerarPdfs` (300 PDFs por loja) pode enfileirar. Não medi; é da frente de desempenho, se houver.
4. **Modelos de e-mail e domínio dos links do Auth no prod.** Os links de senha usam o domínio padrão do Firebase. Não li os modelos de e-mail (remetente e texto em português) nem o domínio da página de ação no console do prod.
5. **Conta criada por fora já existente.** O 6.1 vale para o passado também: se alguém tiver criado uma conta com o e-mail de um futuro convidado antes de o cadastro ser desligado, ela continua lá. No prod hoje há só 3 contas, todas com e-mail confirmado e já usadas; não li as do dev uma a uma.

### Conferido e ok
- **Segredos:** o código só espera `CHAVE_LINKS_PDF` (nenhum outro `defineSecret`, `.env` ou chave no código). Ele existe no Secret Manager dos dois projetos, é usado só por `linkDoPdf` e `baixarPdf`, e **a chave do prod é diferente da do dev**: um link do dev não abre no prod (resolve a suspeita 3 da frente 1).
- **Funções do admin** (`functions/src/admin.ts`, `functions/src/recuperacao.ts`, `functions/src/empresa.ts`): as 5 do painel, `adminCodigos` e `criarEmpresa` começam por `exigirAdmin` (`functions/src/comum.ts:50-55`), que exige a claim `admin: true` **e** o segundo fator no token (`firebase.sign_in_second_factor`, `functions/src/index.ts:56`). A dispensa do segundo fator só vale no emulador com projeto `demo-*` (`functions/src/index.ts:51`). Testes antigos: `functions/testes/admin.test.ts` ("acesso: só o admin com as duas etapas", para as 5 funções do painel e `criarEmpresa`) e `functions/testes/recuperacao.test.ts` (`adminCodigos`).
- **Motivo e auditoria:** toda ação do `adminAcao` (suspender, reativar, cancelar, isentar, desconto, estender teste, trocar plano, reenviar convite) pede motivo de 5 a 500 letras e grava no histórico da assinatura e na Auditoria da empresa (`admin.ts:209-223`, `assinaturas.ts`; teste antigo "toda ação pede motivo"). `criarEmpresa` não pede motivo (é o cadastro), mas grava "criou a empresa" na Auditoria. `adminCodigos` grava no histórico de `admins/{uid}`, não na empresa, por desenho. As leituras (visão geral, lista, ficha, saúde) não gravam.
- **O admin só vê números:** as contagens usam `count()` e as leituras de uso usam `select` só com datas e números; a ficha traz nome e e-mail **do dono** (contato do cliente, por desenho) e das lojas, nunca de funcionário. Teste antigo: `admin.test.ts`, "o admin não vê dados de funcionários" (nome, função, CPF, telefone, e-mail de quem não é dono e escala). A exceção é o 6.5.
- **Limite dos códigos de recuperação:** 5 erradas seguram por 1 hora, até com o código certo, e passam depois disso (teste antigo em `recuperacao.test.ts`); os códigos são guardados só pelo hash e valem uma vez. O problema é só a resposta (6.3).
- **Links de PDF:** HMAC-SHA256 com a chave do Secret Manager; não dá para adivinhar nem martelar uma assinatura. No dev e no prod, `/pdf/<token inválido>` responde 403 pelo Hosting.
- **Hosting:** os dois sites servem os cabeçalhos do `firebase.json` (CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP). O `connect-src` já tem as funções do dev e do prod.
- **Storage:** sem acesso público (IAM só com os papéis do projeto); as regras publicadas negam tudo.
- **Índices e regras do dev:** iguais ao repositório. O prod está igual à tag `etapa-6`, como esperado.
- **Operação:** alerta de erro das funções ligado e com canal de e-mail nos dois; backups diário e semanal nos dois; orçamento de R$ 50 no dev e R$ 200 no prod, com aviso em 50%, 90% e 100%. Acesso ao projeto: 1 pessoa como dono nos dois, nenhum papel público.

### Não conferido nesta frente
- Chamar qualquer coisa de verdade no dev ou no prod (login, funções, links): só li configuração e contei documentos.
- Os modelos de e-mail do Auth e o domínio da página de ação (suspeita 4).
- O tráfego de saída do Storage e o comportamento com 10 instâncias (suspeitas 2 e 3).
- Os registros de log do prod (quem chamou o quê): só conferi que o alerta existe.
- O webhook do Asaas, que ainda não existe (Etapa 8).

### Pendências de acesso
Nenhum comando de leitura foi recusado por falta de permissão. Três detalhes, para quem repetir:
- `gcloud alpha monitoring …` pede para instalar o componente `alpha` (não instalei): li alertas e canais pela API REST do Monitoring.
- `gcloud billing budgets list` recusa sem projeto de cota: li os orçamentos pela API REST com `x-goog-user-project`.
- O App Check não se lê porque a API está desligada nos dois projetos; isso já é a resposta (6.2). Ligar a API só para ler seria uma mudança.

### Checklist do prod para sábado, 19/12/2026, à noite
Na ordem. Os itens com **(sem volta)** não se desfazem.

1. **Antes de tudo:** conferir que o backup diário de 19/12 está pronto (`gcloud firestore backups list --project escalafacil-prod-83fed`). O prod já tem dado de cliente (6.6).
2. **No dev primeiro (ensaio, 15 min):** desligar a criação de conta no Auth do dev, convidar uma pessoa de teste pelo app e conferir que o link sai e a senha é definida. Se funcionar, repetir no prod no passo 4.
3. **Identity Platform no prod** (Authentication → Configurações → atualizar) **(sem volta)**, e **TOTP** ligado com os mesmos 5 intervalos do dev.
4. **Auth do prod:** desligar a criação de conta pelo navegador (6.1) e, se o Jezuis quiser, a exclusão de conta; tirar `localhost` dos domínios autorizados (6.8); política de senha com mínimo de 10 caracteres, em "avisar" para as contas que já existem (6.10).
5. **Sementes no prod:** acrescentar em `scripts/sementes/feriados.ts` os feriados de PE, Caruaru e Gravatá que o Jezuis tiver (se não tiver, os nacionais já entram), e rodar `cd scripts && node sementes/carregar.ts --destino prod --confirmo-producao` (6.6). Conferir: `regras` com os pacotes do conjunto `2026-12` e `feriados` com `nacional_2026` e `nacional_2027`.
6. **Publicar a Etapa 7 no prod:** `bash scripts/producao/deploy.sh prod --confirmo-producao`, da `main` com tag (a tag nova só quando o Jezuis mandar). Depois, conferir só lendo: `gcloud functions list --project escalafacil-prod-83fed` com **30** funções; as regras publicadas iguais ao `firestore.rules` da `main`; os 5 índices prontos; `bash scripts/producao/conferir.sh prod --confirmo-producao`.
7. **Admin:** entrar no prod, cadastrar o TOTP, sair e entrar de novo com as duas etapas; abrir o painel e conferir a ficha do Supermercado Santana (status "teste" lido pelas lojas, sem `assinaturas/{org}`).
8. **Códigos de recuperação:** página Segurança → gerar os 10 e guardar fora do computador e do celular do autenticador.
9. **Loja de Gravatá:** pela tela Loja, com o dono, pôr os feriados (Natal, Ano-Novo e os de PE e Gravatá), porque a loja foi criada sem nenhum (6.6). Conferir no acompanhamento: `npm run acompanhamento -w scripts -- --destino prod --org <org>`.
10. **Banco do prod:** ligar a proteção contra exclusão (`gcloud firestore databases update --database="(default)" --delete-protection --project escalafacil-prod-83fed`; tem volta) (6.9).
11. **Atualizar o `estado-atual.md`:** o prod tem a empresa do piloto (1 loja, 46 pessoas, 2 membros); a versão publicada; o que ficou de fora.
12. **Não fazer no sábado:** App Check com exigência (6.2) e reCAPTCHA no login. Entram depois, em modo de observação primeiro, a partir do dev.

Itens de código desta frente que não seguram o início (médio e baixo): 6.2, 6.3, 6.4, 6.5. O 6.1 tem a parte de configuração (passo 4) e a de código (`contaPorEmail`); com o passo 4 feito, a porta fecha para contas novas.
