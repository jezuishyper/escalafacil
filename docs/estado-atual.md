# Estado atual do EscalaFácil

Atualizado em 18/12/2026. **`main` em `314e9e6`** ("Merge pull request #5"), igual no computador e no GitHub (`jezuishyper/escalafacil`, privado). Este documento entra por um PR próprio; depois que ele for juntado, a `main` fica um commit à frente.

## PRs juntados

| PR | Branch | O que fez |
|---|---|---|
| [#1](https://github.com/jezuishyper/escalafacil/pull/1) | `ajustes-pos-etapa-7` | Planilha modelo e modelo CSV com exemplos marcados "EXEMPLO" e sem CPF válido; a importação recusa essas linhas (sem ligar para maiúsculas, acento e espaços no começo). Testes com CPF válido calculado na hora. Proteção local da `main` (hook `.githooks/pre-push`, bloqueios em `.claude/settings.json`, regra no `CLAUDE.md`). |
| [#2](https://github.com/jezuishyper/escalafacil/pull/2) | `ci-testes` | Workflow do GitHub Actions (`.github/workflows/testes.yml`): tipos, lint e a bateria completa (motor, functions e regras com os emuladores, app e scripts) em todo PR para a `main`. Leva cerca de 3 minutos. |
| [#3](https://github.com/jezuishyper/escalafacil/pull/3) | `correcao-cpf-servidor` | Validador único de CPF no motor; importação e tela Equipe usam ele; regras do banco conferem formato, sequências repetidas e dígitos verificadores; semente do piloto sem CPF. Relatório em `docs/correcao-cpf/relatorio.md`. CI: 412 testes passaram em 2m 47s. |
| [#4](https://github.com/jezuishyper/escalafacil/pull/4) | `docs-estado-atual` | Este documento (primeira versão). |
| [#5](https://github.com/jezuishyper/escalafacil/pull/5) | `script-remover-cpf` | `scripts/manutencao/remover-cpf-invalido.ts`: apaga só o campo `cpf` inválido dos documentos de colaboradores. Simulação por padrão, grava só com `--aplicar`, só aceita o escalafacil-dev. 12 testes no emulador; `npm test -w scripts` agora sobe o emulador do Firestore. CI passou em 2m 47s. |

Antes deles: Etapa 7 fechada na `main` com a tag `etapa-7` (`b631c7d`), publicada só no escalafacil-dev.

## Feito no escalafacil-dev em 18/12/2026 (com o ok do Jezuis)
1. **Script `remover-cpf-invalido`.** Simulação: 300 documentos, todos por dígito verificador errado, nas 7 lojas do piloto (`caruaru-boa-vista` 54, `caruaru-centro` 62, `caruaru-delicatessen` 24, `caruaru-salgado` 50, `gravata-delicatessen` 22, `gravata-matriz` 46, `gravata-prado` 42). Com `--aplicar`: 300 apagados, nenhuma falha. Simulação de novo: 0. Os 300 documentos continuam lá: 225 com o telefone, 75 vazios (a semente só tinha posto CPF neles). Nada mais mudou.
2. **Publicação no dev** a partir da `main` (`314e9e6`, `bash scripts/producao/deploy.sh dev`): bateria completa com 424 testes (motor 139, functions 121, app 69, scripts 29, regras 66), tipos e lint limpos; publicados as regras do banco (com a conta do CPF), índices, 30 funções e o site; regras do Storage sem mudança. Conferência: site abre, aponta para o escalafacil-dev, tem CSP e HSTS, link falso do PDF é recusado (403), backups diário e semanal agendados.
3. **Teste no app do dev**, com o login `gerente.caruaru-centro@piloto.test` (Supermercado Centro). A senha dessa conta foi trocada pelo Jezuis por um link de troca de senha gerado pelo servidor (só ele sabe a nova); as outras 14 contas do piloto não mudaram. Prints em `docs/correcao-cpf/prints-dev/`.
   - CPF errado (`123.456.789-00`): **recusado** na tela ("CPF inválido: confira os números."), nada gravado. (`1-cpf-errado-recusado.jpg`)
   - Pessoa nova sem CPF: **salvou** (62 → 63 pessoas ativas). (`2-sem-cpf-salva.jpg`)
   - Editar e salvar uma pessoa antiga (Alexandre Ferraz Ramos, sem CPF e com celular): **recusado** com "Você não tem permissão para isso." Não é o CPF: é o erro descrito na pendência 1, abaixo. O cadastro dele ficou como estava (o lote não grava nada quando falha). (`3-antiga-recusada.jpg`)
   - A pessoa de teste foi apagada pelo servidor no fim (a tela não apaga, só desliga, e desligar tem o mesmo erro). Equipe de volta a 62. (`4-teste-apagado.jpg`)

## Regras de trabalho em vigor
- **Branch + PR sempre.** Trabalhar numa branch, enviar a branch e abrir o PR. **Quem junta é o Jezuis, no GitHub.** O Claude nunca junta PR.
- **Nunca enviar para a `main`.** O hook recusa qualquer envio para ela.
- **Nunca force push**, nunca pular os hooks (`--no-verify`, `commit -n`, troca de `core.hooksPath`).
- **Nunca mover nem apagar tags.** Tag nova só quando o Jezuis mandar.
- **Nenhum deploy sem o Jezuis pedir**, nem no dev. Produção só com pedido explícito.
- Atualizar uma branch com a `main`: por merge, nunca rebase.
- Em cada cópia nova do repositório, instalar o hook uma vez: `npm run hooks:instalar`.
- **Não rodar a semente do piloto de novo no dev**: ela apaga escalas, histórico e envios e troca a senha dos 15 logins.

## Pendências
1. **Erro na tela Equipe: Editar e Desligar não salvam pessoas já cadastradas** (no dev e no prod, desde a Etapa 4, commit `c8a2bbc`). Em `apps/web/src/telas/equipe.ts`, `salvar()` copia o cadastro antigo com `...antes`, e `antes` vem de `observarEquipe`, que junta o `id` do documento. O `id` vai para o banco, e a regra `colaboradorValido` (`keys().hasOnly(...)`) recusa. Confirmado no emulador: o mesmo lote passa sem o `id` e falha com ele. Cadastrar pessoa nova e importar planilha não têm o erro (a importação já tira o `id`). Correção proposta: tirar o `id` antes de gravar, com um teste que pegue isso. Ainda não feita.
2. **Login em duas etapas no prod:** ligar o Firebase Authentication com Identity Platform e a verificação por aplicativo (TOTP) no escalafacil-prod antes de publicar a Etapa 7 lá. Não tem volta.
3. **Códigos de recuperação:** depois de entrar no painel do prod com as duas etapas, gerar e guardar os 10 códigos (página Segurança).
4. **Preços reais** em `functions/src/precos.json` (hoje são valores de exemplo).
5. **Tag `etapa-7.1`**, só depois do item 2 e quando o Jezuis mandar. A tag `etapa-7` fica onde está.
6. **Restringir a chave do Google do legado** no Google Cloud Console (APIs e serviços > Credenciais) para `https://escalafacil-5x2.web.app/*` e `https://escalafacil-5x2.firebaseapp.com/*` (e `http://localhost/*`, se ainda usar). O site do legado segue no ar, sem domínio próprio.

Feitas em 18/12/2026: o script `remover-cpf-invalido` no dev e a publicação das regras novas no dev (ver acima).

Continuam também as pendências antigas do `CLAUDE.md`: férias (art. 134 da CLT, aguardando o advogado), feriados de PE, Caruaru e Gravatá, e o envio automático dos avisos de cobertura.

## Logins do piloto no dev
Das 15 contas (`@piloto.test`), 2 já entraram: `dono@piloto.test` (último acesso 17/12/2026 01:25) e `gerente.caruaru-centro@piloto.test` (17/12/2026 01:25, e de novo em 18/12/2026 no teste acima). Nenhuma tem verificação em duas etapas. O Firebase não guarda quem digitou a senha; as senhas sorteadas pela semente só apareceram na tela na hora.

## Decisões
- **CPF é opcional.** Vazio passa e não é gravado; preenchido, tem de ser válido. No banco fica só com os 11 números, sem pontos. Exemplos e sementes não têm CPF válido: nos testes, todo CPF válido é calculado na hora.
- **Validador único no motor** (`packages/motor/src/cpf.ts`). App e importação importam de lá. As regras do banco repetem a mesma conta, porque não importam código, e um teste confere que as duas dão a mesma resposta. O caminho de gravação não mudou: o app grava direto e as regras conferem.
- **CPFs inválidos já gravados saem pelo script, não pela semente**: o script apaga só o campo `cpf`, e a semente apagaria a empresa inteira.
- **CI no GitHub Actions** em todo PR para a `main`, com os emuladores no projeto de mentira `demo-escalafacil`, sem chave nem acesso ao dev ou ao prod.
- **Proteção local da `main`**, porque o GitHub gratuito não aplica regras de branch em repositório privado: hook `pre-push` (recusa envio para a `main`, force push, apagar branch ou tag e mover tag) e bloqueios para o Claude em `.claude/settings.json`. A proteção vale onde o hook foi instalado.
- **Semente do piloto sem CPF**, para nenhum número inventado coincidir com o CPF de alguém.
