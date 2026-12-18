Última atualização: 0b22ea5

# Estado atual do EscalaFácil

Arquivo único de estado: leia no início de toda sessão nova (o `CLAUDE.md` manda). Atualize com `/salvar-contexto` ao fim de uma tarefa relevante e antes de `/clear`. O que cada parte do sistema faz está nos módulos de `.claude/rules/`; aqui fica só o que muda: ambientes, PRs, pendências e decisões.

## Ambientes (18/12/2026)
- **`main`** em `b58695f` (PRs #7 e #8 juntados). Branch aberta: `gravacao-explicita` (PR aberto em 18/12/2026, esperando o Jezuis): importação pela planilha e configuração da loja gravam campo por campo.
- **escalafacil-dev:** publicado em 18/12/2026 a partir da `main` em `b58695f` (`etapa-7-34-gb58695f`, PRs #1 a #8). Testado no app com o gerente de Caruaru Centro: criar, editar, desligar e salvar uma das 300 antigas funcionam. Quem estava com o app aberto antes da publicação precisa recarregar a página (a aba antiga seguia com o código velho e dava "Você não tem permissão para isso."). Prints: `docs/correcao-editar-equipe/prints-dev/`.
- **escalafacil-prod:** Etapa 6 (tag `etapa-6`, `e81144e`), publicada em 17/12/2026, sem empresas nem sementes; admin: o Jezuis. Tem o mesmo erro de Editar e Desligar, sem efeito enquanto não houver empresa.
- **Legado** (`escalafacil-5x2.web.app` e `.firebaseapp.com`): no ar, só leitura, sem domínio próprio.

## PRs juntados
| PR | Branch | O que fez |
|---|---|---|
| [#1](https://github.com/jezuishyper/escalafacil/pull/1) | `ajustes-pos-etapa-7` | Exemplos "EXEMPLO" sem CPF válido na planilha e no CSV; CPFs dos testes calculados; proteção local da `main` (hook e bloqueios). |
| [#2](https://github.com/jezuishyper/escalafacil/pull/2) | `ci-testes` | CI no GitHub Actions: tipos, lint e bateria completa em todo PR (cerca de 3 a 4 min). |
| [#3](https://github.com/jezuishyper/escalafacil/pull/3) | `correcao-cpf-servidor` | Validador único de CPF no motor; regras do banco conferem os dígitos; semente sem CPF. Relatório: `docs/correcao-cpf/relatorio.md`. |
| [#4](https://github.com/jezuishyper/escalafacil/pull/4), [#6](https://github.com/jezuishyper/escalafacil/pull/6) | `docs-estado-atual`, `estado-dev-cpf` | Este arquivo; prints do teste no dev em `docs/correcao-cpf/prints-dev/`. |
| [#5](https://github.com/jezuishyper/escalafacil/pull/5) | `script-remover-cpf` | `scripts/manutencao/remover-cpf-invalido.ts` (simulação por padrão, `--aplicar` para gravar, só o dev). |
| [#7](https://github.com/jezuishyper/escalafacil/pull/7) | `correcao-editar-equipe` | Editar e Desligar gravam com a lista explícita de campos (`apps/web/src/equipe/cadastro.ts`); testes das edições do app contra as regras (`tests/regras/app-edicoes.test.ts`). |
| [#8](https://github.com/jezuishyper/escalafacil/pull/8) | `contexto-modular` | Contexto modular: núcleo no `CLAUDE.md`, módulos em `.claude/rules/`, este arquivo e o `/salvar-contexto`. |

## Pendências, em ordem
1. **Juntar o PR da `gravacao-explicita`** (o Jezuis) e, quando ele pedir, publicar no dev.
2. **Duas etapas no prod:** ligar Identity Platform e TOTP no escalafacil-prod antes de publicar a Etapa 7 lá (não tem volta).
3. **Códigos de recuperação** do admin no prod, depois de entrar com as duas etapas (página Segurança).
4. **Preços reais** em `functions/src/precos.json` (hoje, valores de exemplo).
5. **Tag `etapa-7.1`**, só depois do item 2 e quando o Jezuis mandar.
6. **Restringir a chave do Google do legado** no Google Cloud Console para `https://escalafacil-5x2.web.app/*` e `https://escalafacil-5x2.firebaseapp.com/*`.
7. Produto:
   - **férias pelo art. 134 da CLT** (aguardando o advogado);
   - **feriados de PE, Caruaru e Gravatá**;
   - **avisos de cobertura**: desde a Etapa 5 há o botão de enviar pelo WhatsApp do próprio aparelho, mas o envio automático (API oficial ou e-mail) ainda não existe, porque o provedor de WhatsApp está em decisão.

   Detalhes de férias e feriados em `.claude/rules/lei-e-motor.md`.
8. Etapa 8 (pagamento pelo Asaas): lugar reservado em `functions/src/asaas.ts`.

## Etapas fechadas
- **Etapa 7, painel do admin da plataforma** (17/12/2026, tag `etapa-7`, `b631c7d`; só no dev). Relatório: `docs/etapa-7/relatorio.md`. Detalhes em `.claude/rules/servidor.md`.
- **Etapa 6, preparar o piloto** (17/12/2026, tag `etapa-6`; no prod). Documentos em `docs/piloto/`: plano, checklists, guias com prints, roteiro dos vídeos, feedback e a planilha modelo (`npm run modelo:importacao -w apps/web`). Scripts em `.claude/rules/scripts-e-ambientes.md`.
- **Etapa 5, PDF e envio por WhatsApp** (17/12/2026, tag `etapa-5`; só no dev). Relatório: `docs/etapa-5/relatorio.md`. O celular saiu do cadastro e foi para Documentos (só dono e gerente).
- **Etapa 4, app completo para o piloto** (17/12/2026, tag `etapa-4`). Medições em `docs/etapa-4/desempenho.md`. Férias por período, valendo em todas as semanas que ele toca. Telas em `.claude/rules/app-web.md`.

## Dados no escalafacil-dev (empresa `piloto`)
- 7 lojas, 300 colaboradores, 15 logins (`@piloto.test`). Não rodar a semente de novo (ver `.claude/rules/scripts-e-ambientes.md`).
- 18/12/2026, CPFs: o `remover-cpf-invalido` apagou os 300 CPFs com dígito errado da semente antiga. Dos 300 documentos, 225 ficaram com o telefone e 75 vazios; as telas leem os vazios sem quebrar (teste em `app-edicoes.test.ts`).
- 18/12/2026, teste do PR #7: uma pessoa de teste foi criada, editada e desligada pelo app em Caruaru Centro e depois apagada pelo servidor (só esse cadastro; não tinha documento, escala nem férias). Adriana Almeida Cabral (`p001`) foi salva pelo app sem mudança e segue com os mesmos campos.
- Logins já usados: `dono@piloto.test` (17/12/2026) e `gerente.caruaru-centro@piloto.test` (17/12 e 18/12/2026, com a senha trocada pelo Jezuis em 18/12). Nenhum tem duas etapas.

## Decisões
| Data | Decisão | Motivo | Fonte |
|---|---|---|---|
| 18/12/2026 | Proteção local da `main` (hook `pre-push` e bloqueios em `.claude/settings.json`) | O GitHub gratuito não aplica regra de branch em repositório privado | PR #1 |
| 18/12/2026 | CI no Actions com os emuladores no `demo-escalafacil` | Testar todo PR sem chave nem acesso ao dev ou ao prod | PR #2 |
| 18/12/2026 | CPF opcional; no banco só os 11 números; validador único no motor, repetido nas regras do banco | Um lugar para a conta, e o banco confere de novo | PR #3, `docs/correcao-cpf/relatorio.md` |
| 18/12/2026 | Semente do piloto sem CPF; nenhum CPF válido escrito no código | Nenhum número inventado pode coincidir com o CPF de alguém | PR #3 |
| 18/12/2026 | CPFs inválidos do dev saem por script, não pela semente | A semente apagaria a empresa inteira e as senhas dos logins | PR #5 |
| 18/12/2026 | O app grava com a lista explícita de campos, nunca o documento lido espalhado | O documento lido traz o `id`, e `keys().hasOnly` recusa a gravação | PR #7 |
| 18/12/2026 | Toda gravação do app monta o objeto com `TodosOsCampos<T>` (cada campo do tipo escrito, opcionais também) e a lista das regras; um campo a mais no banco sai em vez de travar a gravação | Campo novo no tipo deixa de compilar até entrar na montagem; documento antigo com campo sobrando não trava a tela | `d18c434`, `0570e45` |
| 18/12/2026 | Contexto modular: núcleo no `CLAUDE.md`, módulos com `paths` em `.claude/rules/`, estado só aqui | Gastar menos contexto por sessão | PR #8 |
