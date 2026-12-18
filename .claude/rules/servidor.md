---
paths:
  - "functions/**"
---
# Módulo: servidor (`functions/`)

Carrega ao abrir qualquer arquivo das Cloud Functions v2 (TypeScript, `southamerica-east1`, importa `@escalafacil/motor`).

## Como as funções são feitas
- A lógica fica nos módulos de `functions/src/`; `index.ts` só liga ao Firebase. Cada função chamável recebe um `Contexto` (banco, auth, uid de quem chamou, relógio) e os dados, confere papel e loja de quem chama e grava na Auditoria.
- Plano, status de assinatura, papéis, publicações, resumos, jornadas, coberturas e auditoria: **só o servidor grava**.
- Semana publicada é imutável. Mudar depois = nova versão com motivo, feita pelo servidor.
- Uma loja com assinatura suspensa fica só em leitura; as outras seguem normais.
- O servidor recusa publicar acima do limite semanal ou diário, com intervalo abaixo do mínimo da lei ou sem as 11h entre jornadas.
- Coberturas: pedir, aprovar, recusar e cancelar com motivo. Quem vem cobrir conta no mínimo do setor da loja de destino.
- Loja nova recebe os feriados `nacional_`, `{uf}_` e `{cidadeId}_` do ano e do seguinte, quando existem.
- Segredos só no Secret Manager (`defineSecret`), nunca no código.

## PDFs e links
- PDF da loja e individual gerados no servidor só da publicação (que guarda a "folha"); versão antiga marcada "substituída"; loja suspensa não gera. Download só por link assinado (15 min no app, 24 h no WhatsApp).
- Links assinados com HMAC e a chave `CHAVE_LINKS_PDF` do Secret Manager (`functions/src/links.ts`); a função `baixarPdf` entrega em `/pdf/<token>`.
- Antes do prod: criar o segredo `CHAVE_LINKS_PDF` lá e mover `telefone` de colaboradores para documentos, se houver.

## Admin da plataforma e assinaturas
- Painel em `#/admin`: visão geral, empresas (busca e filtro), ficha (lojas e faixas, dono, uso em 8 semanas, linha do tempo) com ações (sempre com motivo e auditoria) e saúde (erros das funções em 24 h e 7 dias, pelo Cloud Monitoring). Só números: o admin não vê nome, CPF nem escala de funcionário.
- Situação da empresa em `assinaturas/{org}`, espelhada nas lojas. Preços em `functions/src/precos.json` (valores de exemplo). `functions/src/asaas.ts` é o lugar da Etapa 8.
- Duas etapas obrigatórias para o admin (aplicativo autenticador, TOTP), com 10 códigos de recuperação (página Segurança e "Perdi o celular" no login; sem códigos, `npm run admin:recuperar -w scripts`). O dev já está no Firebase Authentication com Identity Platform e TOTP ligado. **Antes do prod:** fazer o mesmo lá (não tem volta) e, depois de entrar, gerar os códigos.

## Testes
- `npm test -w functions` sobe os emuladores de Auth, Firestore e Storage e roda tudo (não aceita nome de arquivo: o `emulators:exec` recusa argumento a mais). Ambiente em `functions/testes/ambiente.ts` (relógio fixo em 16/12/2026). Para um arquivo só: `cd functions && npx firebase emulators:exec --only auth,firestore,storage --project demo-escalafacil "npx vitest run <nome>"`.
- `functions/testes/auditoria-isolamento.test.ts` (frente 1: coberturas, jornadas, links e convite) e `functions/testes/auditoria-gravacoes.test.ts` (frente 2: marca de férias na linha, linha de quem foi desligado, pacote de regras, cobertura de quem foi desligado, grupo apagado): achados da auditoria antes do prod. Os blocos "ACHADO" passam hoje; ao corrigir, inverta-os. Relatório em `docs/auditoria-pre-prod/relatorio.md`.
- `functions/testes/feriados-gravata.test.ts`: loja criada em Gravatá como a tela cria (`cidadeId` `gravatá`, com acento) recebe o Natal de 2026 e o Ano-Novo de 2027; `pe_{ano}` e `gravatá_{ano}` entram e `gravata_{ano}` (sem acento) não; feriado gravado depois de a loja existir não chega a ela.
- Ao publicar, o motor confere só quem está ativo, mas a publicação leva todas as linhas da semana, e a marca `ferias` que vem na linha é aceita como férias (achados 2.1 e 2.2, sem correção ainda).
