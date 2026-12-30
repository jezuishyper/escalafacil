---
paths:
  - "scripts/**"
  - "firebase.json"
  - ".firebaserc"
  - ".github/**"
---
# Módulo: scripts e ambientes (`scripts/`, Firebase, CI)

Carrega ao abrir os scripts, a configuração do Firebase ou o workflow do CI.

## Ambientes
- `escalafacil-dev` (ID `escalafacil-dev-44012`): testes; publicar só quando o Jezuis pedir. `escalafacil-prod` (ID `escalafacil-prod-83fed`): clientes; **nunca** sem pedido explícito. Emulador: projeto `demo-escalafacil`.
- Os scripts que gravam escolhem o destino com `--destino` (emulador, dev e, em alguns, prod). Onde o prod existe, ele exige `--confirmo-producao`, e só com o pedido explícito do Jezuis. No dev e no prod, ler é livre; gravar dados, só com o ok dele.
- Alertas de erro (e-mail) e backups ligados no dev; orçamentos de custo já existiam (dev R$ 50, prod R$ 200).

## Sementes e manutenção
- Semente do piloto (7 lojas, 300 pessoas, 15 logins): `npm run semente:piloto -w scripts` no emulador (senha `emulador123`) e `npm run semente:piloto:dev -w scripts` no escalafacil-dev, que regrava só a empresa `piloto` e sorteia uma senha por conta, mostrada só na tela.
- **Não rode a semente do piloto de novo no dev**: ela apaga a empresa `piloto` inteira (escalas, histórico, envios) e troca a senha dos 15 logins. Para consertar dado, escreva um script de manutenção em `scripts/manutencao/`: simulação por padrão, grava só com `--aplicar`, recusa outro projeto, nunca mostra CPF, com teste no emulador (modelo: `remover-cpf-invalido.ts`).
- `scripts/manutencao/migrar-jornadas.ts` (`npm run jornadas:migrar:dev -w scripts`): leva as jornadas da chave antiga `{colab}_{semana}` para `{lojaBase}_{colab}_{semana}` (achado 1.2). Rodado no dev em 18/12/2026 (20 jornadas; a simulação depois deu 0). O prod não tem jornada.
- `scripts/manutencao/semanas-no-domingo.ts` (`npm run semanas:domingo -w scripts -- --destino dev|prod`): leva as semanas gravadas de segunda a domingo (de 28/12/2026 em diante) para as de domingo, em rascunho, com cada dia na mesma data; não apaga nada; pode rodar de novo. **Tem de rodar com `--aplicar` logo depois de publicar a versão da semana no domingo**, senão as semanas já gravadas somem da tela. Só com a autorização do Jezuis e backup novo.
- `scripts/manutencao/remover-empresa.ts` (`npm run empresa:remover -w scripts -- --destino prod --org <id>`): apaga UMA empresa (orgs/{id} com as subcaixas, assinaturas/{id}, linksPdf dela, Storage em orgs/{id}/ e as contas do Auth que eram membros só dela; nunca o admin nem conta de outra empresa). Simulação por padrão, com contagens por caixa e os e-mails; sem `--org`, lista as empresas. Apaga só com `--aplicar`; no prod, também `--confirmo-producao` e `--confirmo-id <id>`. Os testes dos scripts sobem Auth, Firestore e Storage e rodam um arquivo por vez (`scripts/vitest.config.ts`).
- Emulador: `npm run semente:admin -w scripts` cria `admin@piloto.test` e 6 empresas de exemplo. No emulador as duas etapas são dispensadas (ele não faz TOTP).
- Admin da plataforma: `npm run admin:dev -w scripts -- --email ...` dá o `admin: true`; sem os códigos de recuperação, `npm run admin:recuperar -w scripts`.

## Publicação e acompanhamento
- Produção: `scripts/producao/` (preparar, deploy, conferir). Testados no dev; o prod exige `--confirmo-producao` (e o deploy, a main com tag). `sementes/carregar.ts` e `admin.ts` também.
- Publicar no dev: `bash scripts/producao/deploy.sh dev` (confere o git; compara as funções do projeto com as do código, `conferir-funcoes.ts`, e para ANTES de publicar se o projeto tiver função que o código não tem, com o `functions:delete` pronto; roda a bateria completa; publica funções e site primeiro e regras e índices por último; confere o site). O lint da bateria ignora `.claude/**` (worktrees do Claude Code dentro do repositório).
- Acompanhamento semanal (só leitura): `npm run acompanhamento -w scripts -- --destino dev|prod --org X`.

## Testes e CI
- `npm test -w scripts` sobe os emuladores de Auth, Firestore e Storage (não aceita nome de arquivo) e roda um arquivo por vez (`--no-file-parallelism`): os testes de manutenção limpam o emulador.
- CI (`.github/workflows/testes.yml`): tipos, lint e a bateria completa em todo PR para a `main`, com os emuladores no `demo-escalafacil`, sem chave nem acesso ao dev ou ao prod. Leva cerca de 3 a 4 minutos.

## Teste de forma (antes de levar regras novas ao prod)
Dentro de `scripts/`: `node producao/formas.ts --destino prod --saida <arquivo fora do repositório>` (só lê configuração, colaboradores e semanas com as linhas; troca os valores na memória, com `forma.ts`; não lê Documentos; para sem gravar se sobrar um valor real). Depois, dentro de `tests/regras/`: `FORMAS=<arquivo> firebase emulators:exec --only firestore,storage --project demo-escalafacil "npx vitest run forma-dos-documentos"`. Faz pelo app, com as regras do código, as gravações da Loja, da Equipe e da Escala. Sem `FORMAS`, o mesmo teste roda na bateria com um exemplo inventado. No fim, apague os arquivos gerados e registre o caminho no resumo.
