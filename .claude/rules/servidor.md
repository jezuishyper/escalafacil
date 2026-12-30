---
paths:
  - "functions/**"
---
# Módulo: servidor (`functions/`)

Carrega ao abrir qualquer arquivo das Cloud Functions v2 (TypeScript, `southamerica-east1`, importa `@escalafacil/motor`).

## Como as funções são feitas
- A lógica fica nos módulos de `functions/src/`; `index.ts` só liga ao Firebase. Cada função chamável recebe um `Contexto` (banco, auth, uid de quem chamou, relógio) e os dados, confere papel e loja de quem chama e grava na Auditoria.
- Plano, status de assinatura, papéis, publicações, resumos, jornadas, coberturas e auditoria: **só o servidor grava**.
- A semana é aceita só pelo dia em que começa (`exigirSemana`, `comum.ts`: domingo desde 27/12/2026). `atualizarResumo` não faz resumo de semana antiga convertida (`'semana-antiga'`).
- Semana publicada é imutável. Mudar depois = nova versão com motivo, feita pelo servidor.
- Uma loja com assinatura suspensa fica só em leitura; as outras seguem normais.
- O servidor recusa publicar acima do limite semanal ou diário, com intervalo abaixo do mínimo da lei ou sem as 11h entre jornadas.
- Coberturas: pedir, aprovar, recusar e cancelar com motivo. Quem vem cobrir conta no mínimo do setor da loja de destino.
  - Quem pode vir sai de `disponiveisParaCobrir`: só nome, função e como a pessoa está no dia na loja dela. Nunca abre a equipe, o cadastro ou as férias da outra loja.
  - `pedirCobertura` responde a mesma mensagem e o mesmo código para id que não existe, pessoa desligada, de férias ou loja fora do grupo (achado 1.1).
  - `aprovarCobertura` confere de novo o grupo (2.5).
  - Desligar a pessoa (o app grava `ativo: false`) dispara `cancelarCoberturasDeQuemSaiu`. O gatilho cancela as coberturas dela de hoje em diante, com o motivo e `canceladaPor: 'sistema'`, e tira os dias da jornada; o turno que já começou fica (2.4).
  - O núcleo do cancelamento é `desfazerCobertura`, o mesmo de `cancelarCobertura`.
- **Gerente de turno** (`turnosDoGerente` e `recusarGerenteDeTurno` em `comum.ts`): publicar, reabrir e `atualizarHorarios` recusam. Férias só de pessoa do turno dele e sem reabrir semana publicada (vai para o supervisor ou o dono); marcar ou cancelar férias apaga o "turno pronto" dos turnos da pessoa. Cobertura: pede e cancela só no turno dele.
- `turnosPorLoja` entra por `convidarMembro` e `alterarAcesso` (só o dono; turno que existe, loja do acesso, papel gerente, lista não vazia). `Loja.turnosComGerente` é refeito na mesma transação, contando só acesso ativo.
- `conferirCpf` (`functions/src/conferir-documento.ts`; dono e gerente): diz só `{ repetido }`, nunca de quem é. O gerente de turno só informa `colaboradorId` de pessoa do turno dele, senão a mudança da resposta contaria de quem é o CPF. Limite de 100 consultas por pessoa, empresa e dia (`CONSULTAS_DE_CPF_POR_DIA`, contador em `consultasCpf/{uid}`); pergunta recusada não conta. Passou do limite: o gerente de turno não troca CPF até o dia seguinte; dono e gerente da loja inteira seguem pela lista que a tela já tem.
- Jornada na chave `{lojaBase}_{colaborador}_{semana}` (`idDaJornada` em `entrada.ts`): o id do colaborador só é único dentro da loja. A aprovação recusa jornada lida com outra `lojaBase` (achado 1.2, PR #12).
- `renomear` (`functions/src/empresa.ts`, só o dono): nome da empresa (até 120) ou de uma loja (até 80, só com a assinatura em dia), com auditoria do antes e do depois; renomear a empresa atualiza o nome nos convites pendentes. Publicações, PDFs e coberturas já feitos guardam o nome de quando foram feitos.
- Loja nova recebe os feriados `nacional_`, `{uf}_` e `{cidadeId}_` do ano e do seguinte, quando existem.
- Segredos só no Secret Manager (`defineSecret`), nunca no código.

## Convites
- Convite (`convidarMembro`) e dono do cadastro (`criarEmpresa`) nascem como **convite pendente** (`ativo: false`, `convitePendente`), sem acesso, até a pessoa aceitar com a conta dela (`aceitarConvite`; `recusarConvite` apaga). A resposta é igual para conta nova e conta que já existe, e o link de criar a senha **nunca** volta para quem convida: vai pelo e-mail do Firebase (`ctx.correio`) para conta nova e para conta que existe sem o e-mail confirmado (achados 3.1 e 1.5, PR #14; 6.1, PR #18). Aceitar e recusar exigem o e-mail confirmado (`emailVerified`): conta criada por outra pessoa pelo cadastro aberto do Auth não entra. Criar a senha pelo link confirma o e-mail. O dono não ativa um convite pendente; desligar cancela.
- O e-mail é o modelo padrão de redefinição de senha do Firebase, pedido em pt-BR (`x-firebase-locale` em `correioDoFirebase`, `functions/src/google.ts`); o mesmo modelo serve ao "Esqueci a senha" do app. Os modelos estão travados pelo Firebase (não dá para mudar texto nem remetente); o plano é o servidor mandar o e-mail com domínio próprio (pendência 2 do `docs/estado-atual.md`).

## PDFs e links
- Hora da pausa no PDF (`functions/src/modelos/modelo.ts`): a legenda mostra "Manhã: 07:00–11:00 / 12:00–16:24, pausa de 60 min" e a célula do dia "pausa 11:00–12:00" no lugar do nome do turno (que não cabe junto); sem a hora, como antes.
- Na loja suspensa, `gerarPdfDaSemana` recusa antes de gerar, e o gerador não troca um PDF pronto por "bloqueado" (3.2, PR #21).
- PDF da loja e individual gerados no servidor só da publicação (que guarda a "folha"); versão antiga marcada "substituída"; loja suspensa não gera. Download só por link assinado (15 min no app, 24 h no WhatsApp).
- Links assinados com HMAC e a chave `CHAVE_LINKS_PDF` do Secret Manager (`functions/src/links.ts`); a função `baixarPdf` entrega em `/pdf/<token>`.
- Link novo é opaco (`p.<id>.<assinatura>`, 1.4, PR #23): o que ele abre e quem pediu ficam em `linksPdf/{id}`; ao abrir, o servidor confere se quem pediu ainda é membro ativo com acesso à loja (senão, 403 "Link sem acesso"). O link antigo (conteúdo em base64) continua abrindo até vencer. Loja suspensa não trava o link: ela fica só para consulta (3.2). Os registros vencidos saem pela política de TTL do Firestore em `linksPdf.expiraEm` (fora do `deploy.sh`): ativa no dev desde 21/12/2026 (`gcloud firestore fields ttls update expiraEm --collection-group=linksPdf --enable-ttl --project=escalafacil-dev-44012 --database='(default)'`); no prod, o mesmo comando com `--project=escalafacil-prod-83fed`, junto com o deploy do PR 5 (com o Jezuis).
- O segredo `CHAVE_LINKS_PDF` existe no dev e no prod (chaves diferentes).

## Admin da plataforma e assinaturas
- Recuperação das duas etapas (6.3, PR #24): bloqueado responde igual a código errado ("inválido"), 5 erradas seguram só a origem (hash do IP, `ctx.origem` de `rawRequest.ip`) e 30 erradas seguram a conta. Limites (6.4): `convidarMembro` até 30 por empresa por dia (`convitesDoDia`, contado antes de criar a conta); `gerarPdf` não refaz PDF pronto e registra na Auditoria quando refaz.
- Painel em `#/admin`: visão geral, empresas (busca e filtro), ficha (lojas e faixas, dono, uso em 8 semanas, linha do tempo) com ações (sempre com motivo e auditoria) e saúde (erros das funções em 24 h e 7 dias, pelo Cloud Monitoring). Só números: o admin não vê nome, CPF nem escala de funcionário.
- Empresa suspensa ou cancelada fica só para consulta também no que é da empresa: `empresaGravavel` (`assinaturas.ts`) em convidar, alterar acesso (desativar continua), criar loja e modo de equipe (3.3, PR #21). O fim do teste não suspende sozinho; o painel marca "Teste vencido" (3.4).
- Situação da empresa em `assinaturas/{org}`, espelhada nas lojas. Preços em `functions/src/precos.json` (valores de exemplo). `functions/src/asaas.ts` é o lugar da Etapa 8.
- Duas etapas obrigatórias para o admin (aplicativo autenticador, TOTP), com 10 códigos de recuperação (página Segurança e "Perdi o celular" no login; sem códigos, `npm run admin:recuperar -w scripts`). Dev e prod estão no Firebase Authentication com Identity Platform e TOTP ligado (prod desde 18/12/2026). No prod, o admin cadastrou o TOTP e gerou os 10 códigos em 18/12/2026 (passo 8 do `docs/piloto/roteiro-prod-sabado.md`).

## Testes
- `npm test -w functions` sobe os emuladores de Auth, Firestore e Storage e roda tudo (não aceita nome de arquivo: o `emulators:exec` recusa argumento a mais). Ambiente em `functions/testes/ambiente.ts` (relógio fixo em 16/12/2026). Para um arquivo só: `cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run <nome>"`.
- `functions/testes/auditoria-isolamento.test.ts` (frente 1: coberturas, jornadas, links e convite) e `functions/testes/auditoria-gravacoes.test.ts` (frente 2: marca de férias na linha, linha de quem foi desligado, pacote de regras, cobertura de quem foi desligado, grupo apagado): achados da auditoria antes do prod. Os blocos "ACHADO" passam hoje; ao corrigir, inverta-os. Relatório em `docs/auditoria-pre-prod/relatorio.md`.
- `functions/testes/duas-empresas.test.ts`: o admin cria duas empresas com o mesmo e-mail (um uid só, um link de senha por empresa enquanto o e-mail não está confirmado; confirmado, nenhum e-mail, e o convite só aparece ao entrar de novo). O dono aceita as duas e age em cada uma pelo id. Papel, lista de lojas e desligamento valem só na empresa deles, e a cobertura não atravessa empresas, nem com a loja da outra no grupo.
- `functions/testes/feriados-gravata.test.ts`: loja criada em Gravatá como a tela cria (`cidadeId` `gravatá`, com acento) recebe o Natal de 2026 e o Ano-Novo de 2027; `pe_{ano}` e `gravatá_{ano}` entram e `gravata_{ano}` (sem acento) não; feriado gravado depois de a loja existir não chega a ela.
- Ao publicar, a publicação leva só as linhas que o motor conferiu (a equipe ativa, `linhasConferidas` em `functions/src/publicar.ts`): linha de quem foi desligado ou de id sem cadastro com algum dia que não é folga recusa a publicação com o nome; só de folgas, fica de fora (achado 2.2, corrigido no PR #10). A marca `ferias` que vem na linha é tirada (`comFerias` no motor): as férias vêm só da caixa Férias ou do retrato da semana publicada (achado 2.1, corrigido no PR #11).
