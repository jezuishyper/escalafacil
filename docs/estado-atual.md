# Estado atual do EscalaFácil

Atualizado em 18/12/2026. **`main` em `488c076`** ("Merge pull request #3"), igual no computador e no GitHub (`jezuishyper/escalafacil`, privado). Este documento entra por um PR próprio; depois que ele for juntado, a `main` fica um commit à frente.

## PRs juntados

| PR | Branch | O que fez |
|---|---|---|
| [#1](https://github.com/jezuishyper/escalafacil/pull/1) | `ajustes-pos-etapa-7` | Planilha modelo e modelo CSV com exemplos marcados "EXEMPLO" e sem CPF válido; a importação recusa essas linhas (sem ligar para maiúsculas, acento e espaços no começo). Testes com CPF válido calculado na hora. Proteção local da `main` (hook `.githooks/pre-push`, bloqueios em `.claude/settings.json`, regra no `CLAUDE.md`). |
| [#2](https://github.com/jezuishyper/escalafacil/pull/2) | `ci-testes` | Workflow do GitHub Actions (`.github/workflows/testes.yml`): tipos, lint e a bateria completa (motor, functions e regras com os emuladores, app e scripts) em todo PR para a `main`. Leva cerca de 3 minutos. |
| [#3](https://github.com/jezuishyper/escalafacil/pull/3) | `correcao-cpf-servidor` | Validador único de CPF no motor; importação e tela Equipe usam ele; regras do banco conferem formato, sequências repetidas e dígitos verificadores; semente do piloto sem CPF. Relatório em `docs/correcao-cpf/relatorio.md`. CI: 412 testes passaram em 2m 47s. |

Antes deles: Etapa 7 fechada na `main` com a tag `etapa-7` (`b631c7d`), publicada só no escalafacil-dev.

## Regras de trabalho em vigor
- **Branch + PR sempre.** Trabalhar numa branch, enviar a branch e abrir o PR. **Quem junta é o Jezuis, no GitHub.** O Claude nunca junta PR.
- **Nunca enviar para a `main`.** O hook recusa qualquer envio para ela.
- **Nunca force push**, nunca pular os hooks (`--no-verify`, `commit -n`, troca de `core.hooksPath`).
- **Nunca mover nem apagar tags.** Tag nova só quando o Jezuis mandar.
- **Nenhum deploy sem o Jezuis pedir**, nem no dev. Produção só com pedido explícito.
- Atualizar uma branch com a `main`: por merge, nunca rebase.
- Em cada cópia nova do repositório, instalar o hook uma vez: `npm run hooks:instalar`.

## Pendências
1. **Script `remover-cpf-invalido` no escalafacil-dev.** Hoje há 300 CPFs inválidos na empresa `piloto` (dígito errado, da semente antiga); no prod, nenhum. O script deve apagar só o campo `cpf` inválido de cada documento e manter o resto. **Não rodar a semente do piloto de novo**: ela apagaria escalas, histórico (61 registros), envios e os logins do piloto.
2. **Publicar as regras novas no dev depois do script.** Antes disso, essas 300 pessoas não salvariam na tela Equipe e a importação que atualiza o celular delas seria recusada.
3. **Login em duas etapas no prod:** ligar o Firebase Authentication com Identity Platform e a verificação por aplicativo (TOTP) no escalafacil-prod antes de publicar a Etapa 7 lá. Não tem volta.
4. **Códigos de recuperação:** depois de entrar no painel do prod com as duas etapas, gerar e guardar os 10 códigos (página Segurança).
5. **Preços reais** em `functions/src/precos.json` (hoje são valores de exemplo).
6. **Tag `etapa-7.1`**, só depois do item 3 e quando o Jezuis mandar. A tag `etapa-7` fica onde está.
7. **Restringir a chave do Google do legado** no Google Cloud Console (APIs e serviços > Credenciais) para `https://escalafacil-5x2.web.app/*` e `https://escalafacil-5x2.firebaseapp.com/*` (e `http://localhost/*`, se ainda usar). O site do legado segue no ar, sem domínio próprio.

Continuam também as pendências antigas do `CLAUDE.md`: férias (art. 134 da CLT, aguardando o advogado), feriados de PE, Caruaru e Gravatá, e o envio automático dos avisos de cobertura.

## Decisões desta sessão
- **CPF é opcional.** Vazio passa e não é gravado; preenchido, tem de ser válido. No banco fica só com os 11 números, sem pontos. Exemplos e sementes não têm CPF válido: nos testes, todo CPF válido é calculado na hora.
- **Validador único no motor** (`packages/motor/src/cpf.ts`). App e importação importam de lá. As regras do banco repetem a mesma conta, porque não importam código, e um teste confere que as duas dão a mesma resposta. O caminho de gravação não mudou: o app grava direto e as regras conferem.
- **CI no GitHub Actions** em todo PR para a `main`, com os emuladores no projeto de mentira `demo-escalafacil`, sem chave nem acesso ao dev ou ao prod.
- **Proteção local da `main`**, porque o GitHub gratuito não aplica regras de branch em repositório privado: hook `pre-push` (recusa envio para a `main`, force push, apagar branch ou tag e mover tag) e bloqueios para o Claude em `.claude/settings.json`. A proteção vale onde o hook foi instalado.
- **Semente do piloto sem CPF**, para nenhum número inventado coincidir com o CPF de alguém.
