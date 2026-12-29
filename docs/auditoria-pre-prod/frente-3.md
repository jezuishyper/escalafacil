## Frente 3 – Papéis e assinaturas

Pergunta: cada papel (`dono`, `supervisor`, `gerente`, `leitura` e o admin da plataforma) só faz o que a tabela de papéis do `CLAUDE.md` permite? Quem convida quem, e o que acontece com o convite? A empresa pode ficar sem dono? A loja suspensa fica mesmo só em leitura, em todos os caminhos, sem afetar as outras? E a assinatura só muda pelo servidor, espelhada certo nas lojas?

Feita em 18/12/2026, na branch `claude/auditoria-frente-3-3c7550` (a partir da `auditoria-pre-prod` em `378f99b`). Só leitura: nada foi corrigido nem publicado. Escala de gravidade: a do topo do relatório.

**Resumo:** nenhum achado crítico nem alto; 1 médio (3.1) e 3 baixos (3.2 a 3.4). **Papéis, último dono e assinaturas estão fechados**: nenhum papel grava pelo navegador ou pelas funções o que a tabela não permite, ninguém sobe o próprio papel nem mexe na lista de lojas, a empresa não fica sem dono ativo por nenhum caminho, e status e plano só mudam pelo servidor, espelhados em todas as lojas. **A loja suspensa fica só em leitura** em todos os caminhos de gravação das regras e das funções (escala, equipe, documentos, configuração, férias, coberturas, publicar, reabrir, horários, PDF). O achado que pesa é o **3.1**, no convite: o link de criar a senha volta para quem convida, e `criarEmpresa` entrega uma empresa nova a uma conta que já existe, sem link e sem aceite. Juntos, deixam o dono de uma empresa virar dono de outra. A condição para isso acontecer é especial, por isso médio; mas o efeito é de crítico, e o Jezuis decide a gravidade (ver o "Por que é médio").

O achado 1.5 da frente 1 (o convite revela se o e-mail já tem conta e põe a conta de outra empresa como membro sem aceite) continua valendo e não é repetido aqui. O 3.1 é outro caminho, do lado da conta nova, e a correção dos dois passa pelo mesmo lugar.

### Testes desta frente
- `functions/testes/auditoria-papeis.test.ts`: 17 testes das funções (Auth, Firestore e Storage).
- `tests/regras/auditoria-papeis.test.ts`: 14 testes das regras (Firestore).

Como nas outras frentes, os blocos **ACHADO** passam hoje porque mostram o que não devia acontecer, e devem ser invertidos quando a correção entrar. Os blocos **OK** conferem, caminho por caminho, o que já funciona e que nenhum teste antigo cobria: a matriz de papéis inteira nas regras e nas funções, a loja suspensa em cada caminho de gravação e o espelho do status em cada ação do admin.

Como rodar só estes testes:
```
cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run auditoria-papeis"
cd tests/regras && npx firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run auditoria-papeis"
```
Resultado em 18/12/2026: 17 de 17 e 14 de 14 passando. Os tipos dos dois pacotes e o lint dos dois arquivos também passam. (Rodei com um `firebase.json` local de portas trocadas, passando `--config`, para não brigar com as frentes que rodavam ao mesmo tempo; com o `firebase.json` do repositório o comando é o de cima.)

### Achados

#### 3.1 · Alto · O link do convite volta para quem convida, e `criarEmpresa` entrega a empresa nova a uma conta que já existe
- **Corrigido no PR #14** (18/12/2026, branch `claude/correcao-3-1-convite`; gravidade subiu para **alto** por decisão do Jezuis). O link de criar a senha **nunca volta** para quem convida nem para o admin: `contaPorEmail` (`functions/src/comum.ts`) cria a conta nova e manda o e-mail pelo `correio` do Firebase para a caixa da pessoa; conta que já existe não recebe nada. `convidarMembro` e `criarEmpresa` gravam o membro como **convite pendente** (`ativo: false` e `convitePendente` com o nome da empresa), sem acesso nenhum, e respondem igual nos dois casos (`{ uid, enviadoPara }`). A pessoa aceita ou recusa ao entrar, com a conta dela (`aceitarConvite` e `recusarConvite`, que conferem o e-mail da conta); o dono não ativa por ela e, ao desligar um convite pendente, o cancela. `reenviarConvite` do admin passa a ser sempre por e-mail. No app, a tela de convites aparece ao entrar, a lista de pessoas mostra "Convite pendente" e as caixas de copiar link saíram (Pessoas, cadastro e ficha do admin). Testes invertidos: `functions/testes/auditoria-papeis.test.ts`, "CORRIGIDO 3.1" (2 testes); `tests/regras/auditoria-papeis.test.ts`, "CORRIGIDO 3.1 (parte do banco)" (2 testes); casos novos de aceitar, recusar e cancelar em `functions/testes/funcoes.test.ts`.
- **Onde:** `functions/src/comum.ts:69-77` (`contaPorEmail`: conta nova sai com o link de definir a senha; conta que já existe volta sem link e sem aviso), `functions/src/membros.ts:33` e `:43` (o link vai na resposta do `convidarMembro`, para o dono que convidou), `functions/src/empresa.ts:24` e `:30-31` (`criarEmpresa` usa a mesma função e grava o dono na conta que já existir). Na tela, `apps/web/src/telas/empresa-pessoas.ts:72-73` mostra o link para o dono copiar.
- **O que acontece:**
  1. O dono da empresa A convida um e-mail que ainda não tem conta. O link de definir a senha vem para ele, e não para a pessoa do e-mail.
  2. Ele mesmo usa o link: escolhe a senha e entra na conta do e-mail de outra pessoa. No emulador, a conta passa a valer como **e-mail confirmado** (`emailVerified: true`). O link só vale uma vez: se a pessoa de verdade o recebesse depois, ele já não funcionaria.
  3. Depois, o admin cadastra a empresa B com esse e-mail como dono. A conta já existe, então o cadastro sai **sem link**, e o dono da B é a conta cuja senha o dono da A escolheu.
  4. Com ela, o dono da A faz tudo na B: lê a equipe, os CPFs e os celulares, publica, e se põe como **segundo dono da B com a própria conta**. Esse acesso fica mesmo depois que a pessoa de verdade usar o "Esqueci a senha".

  O mesmo vale para o link do admin no cadastro da empresa: quem tem o link escolhe a senha do dono, e o link passa pelo WhatsApp ou pelo e-mail de quem o repassa.
- **Por que é médio:** o efeito é de crítico (o dono de uma empresa entra em outra e vê dado pessoal de funcionários dela), mas depende de uma condição que o atacante não controla sozinho. O e-mail do dono da B precisa ter sido convidado antes na A, como conta nova, e o dono da A precisa usar o link ele mesmo, de má-fé. Não é impossível: os clientes são concorrentes na mesma cidade, e o dono de uma loja pode saber o e-mail do dono da outra antes de ela entrar no EscalaFácil. **No piloto não acontece**, porque o prod vai ter uma empresa só. Pesa de verdade quando houver uma segunda empresa, e mais ainda quando o cadastro abrir sozinho (Etapa 8, pelo Asaas). Dentro da mesma empresa, o mesmo link deixa o dono entrar como o gerente que ele convidou: o que for feito fica na Auditoria com o nome do gerente.
- **Testes:** `functions/testes/auditoria-papeis.test.ts`, bloco "ACHADO 3.1" (2 testes: o caminho inteiro do convite até virar dono da B, e o link do cadastro da empresa).
- **Correção sugerida (a mesma direção da 1.5):**
  - O link de definir a senha não volta na resposta: vai **direto para o e-mail da pessoa**, pelo `correio` que o `reenviarConvite` já usa (`functions/src/admin.ts:241`). Quem convida vê só "convite enviado para fulano@...".
  - O membro nasce como **convite pendente** e só vale depois de a pessoa aceitar ao entrar, com a conta dela.
  - Em `criarEmpresa`, a conta que já existe também recebe um convite pendente, e não vira dono na hora.
  - Se o envio por e-mail ainda não der para o piloto, o mínimo é: só o admin vê o link do cadastro, e o convite de membro sai sem link (a pessoa usa "Esqueci a senha" no próprio e-mail, que já existe em `apps/web/src/telas/entrar.ts:71`).

#### 3.2 · Baixo · "Gerar o PDF de novo" na loja suspensa tira do ar o PDF que já estava pronto · **Corrigido no PR #21**
- **Onde:** `functions/src/pdf.ts:37-39` e `:62` (com a loja suspensa, `gerarPdfsDaPublicacao` troca o estado do PDF por "bloqueado" e grava por cima), `:90-91` (`gerarPdfDaSemana` grava antes de recusar). Na tela, o botão "Gerar de novo" só aparece com a loja ativa (`apps/web/src/telas/escala.ts:647`).
- **O que acontece:** depois da suspensão, o PDF já publicado continua baixando, o que está certo: baixar é ler. Mas se o gerente pede para gerar de novo (pelo console, ou numa aba aberta antes da suspensão), a função recusa e, antes de recusar, apaga da publicação o caminho do PDF pronto. A partir daí, ninguém baixa mais aquele PDF, nem o dono, nem o papel leitura. O arquivo fica no Storage, mas o app não chega mais nele até a loja voltar e alguém gerar de novo.
- **Por que é baixo:** precisa de alguém agindo na loja suspensa, não vaza nada e não quebra a lei. O PDF volta quando a loja é reativada e o PDF é gerado de novo. Mas é uma gravação na loja suspensa, e tira dela justamente o que devia continuar: a consulta.
- **Teste:** `functions/testes/auditoria-papeis.test.ts`, bloco "ACHADO 3.2".
- **Correção sugerida:** em `gerarPdfDaSemana`, chamar `lojaGravavel` (ou conferir o status) **antes** de gerar, e recusar sem gravar. Em `gerarPdfsDaPublicacao`, com a loja suspensa, não trocar um estado "pronto" por "bloqueado"; só gravar "bloqueado" quando ainda não há PDF.

#### 3.3 · Baixo · Empresa suspensa ou cancelada continua gravando o que é da empresa · **Corrigido no PR #21** no servidor (`empresaGravavel`; desativar acesso continua). Os grupos pelo navegador continuam abertos
- **Onde:** `functions/src/membros.ts:32-35` e `:52` (`convidarMembro` e `alterarAcesso`), `functions/src/lojas.ts:54` (`criarLoja`), `functions/src/empresa.ts:47` (`alterarModoEquipe`): conferem o papel, mas não a assinatura da empresa. `firestore.rules:91-98` (grupos: só o dono, sem olhar a assinatura; as regras só olham a da loja, em `lojaAtiva`, `:42-43`).
- **O que acontece:** o admin suspende ou cancela a empresa, e todas as lojas ficam só para consulta (é o que a ação diz, `functions/src/admin.ts:174`). Mas o dono ainda convida gente (e cada convite **cria uma conta** no Firebase Auth com o e-mail que ele digitar), muda papéis e listas de lojas, cria lojas novas (nascem suspensas, com configuração e feriados) e troca o modo de equipe. Pelo navegador, ainda cria, muda e apaga grupos.
- **Por que é baixo:** nada disso mexe na escala nem nos dados da equipe, que ficam fechados. Mas "suspensa" e "cancelada" deviam deixar a empresa inteira só para consulta. Uma empresa cancelada por falta de pagamento segue criando contas e dando acesso a pessoas novas aos dados que ficaram guardados, e cada loja nova ocupa o banco.
- **Testes:** `functions/testes/auditoria-papeis.test.ts`, "ACHADO 3.3" (2 testes, suspensa e cancelada); `tests/regras/auditoria-papeis.test.ts`, "ACHADO 3.3 (parte do banco)".
- **Correção sugerida:** uma `empresaGravavel(ctx, org, tx)` em `comum.ts`, que lê `assinaturas/{org}` (com o mesmo `lerAssinaturaDe`, para empresa antiga), chamada em `convidarMembro`, `alterarAcesso`, `criarLoja` e `alterarModoEquipe`. Decidir se o dono ainda pode **desativar** acessos numa empresa suspensa (faz sentido deixar: é tirar acesso, não dar). Nas regras dos grupos, pedir uma loja ativa da empresa ou gravar grupos pelo servidor.

#### 3.4 · Baixo · O fim do teste não muda nada sozinho · **Em parte no PR #21** (o painel do admin conta e marca o teste vencido). Suspender sozinho espera decisão do Jezuis: o piloto fica em teste de propósito
- **Onde:** `functions/src/empresa.ts:33` (empresa nova em teste por `diasDeTeste`, 30 dias em `functions/src/precos.json:3`), `firestore.rules:42-43` e `functions/src/comum.ts:129` ("teste" grava, sem olhar a data). Nenhuma função lê `testeAte` para decidir nada: só o painel do admin mostra e estende (`functions/src/admin.ts:141` e `:190`).
- **O que acontece:** a empresa nasce em teste até 15/01/2027 (cadastro em 16/12/2026). Em 20/02/2027, mais de um mês depois, ela segue em teste e as lojas seguem gravando e publicando. Ninguém é avisado, e o painel continua contando a empresa em "receita em teste".
- **Por que é baixo:** não vaza nem quebra a lei; é dinheiro, e o admin pode suspender à mão. Para o piloto não muda nada, porque o primeiro cliente vai ficar em teste de propósito. Mas, sem a Etapa 8, toda empresa nova fica de graça para sempre se ninguém lembrar.
- **Teste:** `functions/testes/auditoria-papeis.test.ts`, bloco "ACHADO 3.4".
- **Correção sugerida:** uma função agendada (`onSchedule`, uma vez por dia) que passa para "suspensa" (ou "atrasada", com alguns dias de folga) a empresa em teste com `testeAte` no passado, pelo `alterarAssinatura` com origem "sistema" e motivo "fim do teste", o que já grava histórico, espelho e auditoria. Ou, enquanto isso não vem, o painel destacar as empresas com o teste vencido.

### Suspeitas não confirmadas (sem teste que reproduza)
1. **E-mail confirmado no prod.** No emulador, usar o link de definir a senha marca a conta como e-mail confirmado (teste do 3.1). Não conferi se o Firebase de verdade faz o mesmo. Se fizer, uma conta criada por convite passa como "e-mail confirmado" sem que o dono do e-mail tenha visto nada, e qualquer regra futura que confie em `email_verified` cai junto.
2. **Loja criada no mesmo instante da suspensão.** `criarLoja` (`functions/src/lojas.ts:57-61`) e `alterarAssinatura` (`functions/src/assinaturas.ts:66-70`) leem a assinatura e as lojas cada uma na sua transação. Se as duas rodarem juntas, a loja nova pode nascer com o status de antes. O espelho só regrava as lojas quando o status muda (`:78-83`), então essa loja ficaria diferente das outras até a próxima mudança, e nenhuma ação do admin a conserta (reativar recusa empresa já ativa). Não reproduzi: depende de como o Firestore trava a consulta das lojas dentro da transação.
3. **Contas criadas em massa pelo convite.** Cada `convidarMembro` com um e-mail novo cria uma conta no Firebase Auth, sem limite de quantas por dono nem por hora (e, pelo 3.3, nem com a empresa cancelada). Não testei limite nem custo; é da frente de abuso, se houver.
4. **`reenviarConvite` com dois donos.** O admin lê "o" dono com `limit(1)` e sem ordem (`functions/src/admin.ts:27`): com dois donos, o link ou o e-mail vai para um deles, que pode não ser o que pediu ajuda. Não testei.
5. **Aba aberta antes da suspensão.** O 3.2 pode acontecer sem console se a tela Escala continuar mostrando "Gerar de novo" numa aba aberta antes da suspensão. Não conferi se a tela relê o status da loja ao vivo.

### Conferido e ok
- **Ninguém sobe o próprio papel nem mexe na lista de lojas pelo navegador:** gerente, supervisor, leitura, desligado, dono de outra empresa e o admin com duas etapas não gravam o próprio acesso, o status ou o plano da loja, a assinatura da empresa, nem uma empresa nova com eles de dono (matriz no bloco OK das regras; testes antigos 3 e 7).
- **O que cada papel grava na loja, pelas regras**, caminho por caminho (configuração, criar e editar colaborador, gravar e apagar documento, criar e mudar semana, gravar e apagar linha):
  - dono: tudo;
  - supervisor: configuração, semana e linhas (não mexe na equipe nem nos documentos);
  - gerente: equipe, documentos, semana e linhas (não mexe na configuração);
  - leitura, desligado, gerente de outra loja, dono de outra empresa e admin: nada.

  Grupo, só o dono. Bate com a tabela de papéis e com o mapa das caixas do `CLAUDE.md`.
- **O que cada papel chama nas funções:**
  - leitura: nenhuma das 14 funções que gravam (publicar, reabrir, horários, férias, coberturas, envio, PDF, lojas, pessoas, modo de equipe); só lê (`horasEmOutrasLojas`, `linkDoPdf`);
  - gerente e supervisor: nada que é só do dono (lojas, pessoas, modo de equipe), e o gerente não aprova cobertura;
  - gerente e supervisor de outra loja: nada na loja que não está na lista;
  - dono desativado: nada;
  - admin da plataforma, mesmo com as duas etapas: nada dentro da empresa, nem ler horas nem pedir link de PDF.

  Papel fora da lista (`admin`, `Dono`, vazio) é recusado no convite e na troca de acesso.
- **Convites:** só o dono convida e só para lojas da própria empresa (teste antigo); quem já é membro não é convidado de novo; o link vale uma vez só e expira em 1 hora (teste antigo); conta que já existe nunca recebe link por aqui, então quem convida não troca a senha de quem já usa a plataforma. Convite vencido: a pessoa usa "Esqueci a senha" no login, com o e-mail dela. O que fica errado no convite está no 3.1 e na 1.5.
- **Último dono:** a empresa não fica sem dono ativo por caminho nenhum. Ninguém altera o próprio acesso (nem com outro dono na empresa), então o dono não sai sozinho; o rebaixamento ou desligamento de um dono confere, na mesma transação, que sobra outro; dois donos rebaixando um ao outro ao mesmo tempo, só um consegue (testes antigos de `funcoes.test.ts`); supervisor, gerente e leitura não mexem no acesso de dono nenhum; o admin não tem ação que mexa em dono; `criarEmpresa` sempre cria o dono junto. Não existe função de "sair da empresa".
- **Loja suspensa, pelas regras:** nem o dono nem o gerente gravam em caminho nenhum da loja (os 9 da matriz). Só "teste" e "ativa" gravam: "cancelada", e também "atrasada", "isenta" ou qualquer outro texto, se um dia aparecessem na loja, ficam só em leitura. Ler continua: loja, configuração, equipe, documentos, semanas, linhas, férias, publicações e envios. As lojas ativas da mesma empresa seguem gravando.
- **Loja suspensa, pelas funções:** publicar, reabrir, atualizar horários, marcar e cancelar férias, gerar PDF e as três de cobertura recusam (`lojaGravavel`), e a loja ativa ao lado segue normal. O que é ler continua, por desenho: baixar o PDF já publicado (link de 15 min ou 24 h) e registrar que ele foi enviado (`registrarEnvio` grava o envio e a auditoria na loja suspensa, mas é o registro de quem mandou uma escala já publicada, não uma mudança nela). O gatilho do PDF não gera PDF de loja suspensa. As coberturas recusam se qualquer uma das duas lojas estiver suspensa, mas isso não prende a outra loja, porque a suspensão é sempre da empresa inteira (o admin suspende a empresa, e o espelho vai para todas as lojas).
- **Assinaturas:** `assinaturas/{org}` e `assinatura.status` e `assinatura.plano` das lojas só pelo servidor, nem o dono nem o admin pelo navegador (testes antigos 7 e 10, e a matriz nova). Toda mudança passa por `alterarAssinatura`, numa transação que grava a assinatura, o histórico, o espelho em cada loja e a auditoria. Espelho conferido ação por ação (isentar, suspender, reativar, cancelar, reativar): atrasada e isenta viram "ativa" na loja e gravam; suspensa e cancelada não. O pagamento atrasado (evento do Asaas) também deixa as lojas funcionando (teste antigo de `admin.test.ts`). As ações do admin pedem as duas etapas e motivo de 5 letras ou mais, recusam ir para o mesmo status e não apagam nada (testes antigos). Loja criada em empresa suspensa já nasce suspensa (teste antigo).
- **Admin da plataforma:** não tem regra nenhuma dentro de `orgs/` e não é membro de empresa nenhuma; as funções da empresa o recusam como qualquer não membro. Ele vê só o que o painel devolve (números, status e o nome e o e-mail do dono), conferido nos testes antigos de `admin.test.ts`.

### Não conferido nesta frente
- O Firebase Auth do dev e do prod: se o "e-mail confirmado" do emulador acontece lá (suspeita 1) e o modelo do e-mail de redefinir a senha.
- O painel do admin na tela (`apps/web/src/telas/admin-painel.ts`): só as funções que ele chama.
- `recuperarDuasEtapas` e os códigos de recuperação do admin: são do admin, não de papéis da empresa, e já têm testes próprios (`functions/testes/recuperacao.test.ts`).
- O webhook do Asaas, que ainda não existe (Etapa 8): só a tradução dos eventos, que já tem teste.
- A tela Pessoas da empresa por dentro: se ela esconde ou mostra certo os botões por papel. Quem decide é o servidor, e isso está testado.
