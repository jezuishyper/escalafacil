Última atualização: ea55a15

# Estado atual do EscalaFácil

Arquivo único de estado: leia no início de toda sessão nova (o `CLAUDE.md` manda). Atualize com `/salvar-contexto` ao fim de uma tarefa relevante e antes de `/clear`. O que cada parte do sistema faz está nos módulos de `.claude/rules/`; aqui fica só o que muda: ambientes, PRs, pendências e decisões.

## Ambientes (18/12/2026)
- **`main`** em `8b1ac2d` (PR #9 juntado). Branch aberta: `auditoria-pre-prod` (auditoria antes do prod, 6 frentes; sem PR até as 6 entrarem). Feitas: frente 1 (isolamento) e frente 2 (gravações x regras), em `docs/auditoria-pre-prod/relatorio.md`.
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
| [#9](https://github.com/jezuishyper/escalafacil/pull/9) | `gravacao-explicita` | Importação pela planilha e configuração da loja gravam campo por campo (`TodosOsCampos<T>`); ainda não publicado no dev. |

## Pendências, em ordem
1. **Auditoria antes do prod** (`auditoria-pre-prod`): frentes 3 a 6 nesta mesma branch; o PR só depois da última. Só leitura: corrigir nada até o Jezuis decidir.
   - Frente 1 (isolamento), achados sem correção (gravidades revistas pelo Jezuis em 18/12/2026): 1.2 **alto**, jornada `{colaborador}_{semana}` mistura pessoas de lojas diferentes com o mesmo id e deixa publicar semana fora da 5x2; 1.1 médio, `pedirCobertura` revela pelas respostas se o id existe e se a pessoa está de férias; 1.5 **médio**, convite revela se o e-mail tem conta e põe a pessoa na empresa sem aceite; 1.3 baixo, Disponibilidade lida por gerente de qualquer loja; 1.4 baixo, link de PDF abre depois do acesso cortado. Suspeita a confirmar: cache offline fica no aparelho depois de sair.
   - Frente 2 (gravações x regras, 18/12/2026), achados sem correção (2.1 e 2.2 confirmados altos pelo Jezuis; o 2.2 é o primeiro a corrigir, depois 2.1 e 1.2): 2.1 **alto**, a marca `ferias: true` gravada na linha (as regras não fecham os campos do dia) tira o dia da conta das folgas, e o servidor publica 6 dias com "Férias" no PDF; 2.2 **alto**, desligar, publicar e pôr de volta na equipe publica a semana fora da 5x2 (o motor só confere quem está ativo, mas todas as linhas vão para a publicação); 2.3 baixo, cadastro e configuração sem tipo nem tamanho, e o `pacoteRegras` que o servidor usa vem da configuração; 2.4 baixo, desligar não fecha a cobertura aprovada; 2.5 baixo, aprovar não confere de novo o grupo; 2.6 baixo, CPF sem pessoa e semana fora do calendário. O app não escolhe o id do colaborador, mas o banco aceita qualquer um: o 1.2 pode ser causado de propósito pelo console.
   - **Decisão pendente do Jezuis:** prazo de guarda do CPF e do celular de quem foi desligado (LGPD; suspeita 3 da frente 2).
2. **Publicar o PR #9 no dev**, quando o Jezuis pedir (o dev está em `b58695f`).
3. **Duas etapas no prod:** ligar Identity Platform e TOTP no escalafacil-prod antes de publicar a Etapa 7 lá (não tem volta).
4. **Códigos de recuperação** do admin no prod, depois de entrar com as duas etapas (página Segurança).
5. **Preços reais** em `functions/src/precos.json` (hoje, valores de exemplo).
6. **Tag `etapa-7.1`**, só depois do item 3 e quando o Jezuis mandar.
7. **Restringir a chave do Google do legado** no Google Cloud Console para `https://escalafacil-5x2.web.app/*` e `https://escalafacil-5x2.firebaseapp.com/*`.
8. Produto:
   - **férias pelo art. 134 da CLT** (aguardando o advogado);
   - **feriados de PE, Caruaru e Gravatá**;
   - **avisos de cobertura**: desde a Etapa 5 há o botão de enviar pelo WhatsApp do próprio aparelho, mas o envio automático (API oficial ou e-mail) ainda não existe, porque o provedor de WhatsApp está em decisão.

   Detalhes de férias e feriados em `.claude/rules/lei-e-motor.md`.
9. Etapa 8 (pagamento pelo Asaas): lugar reservado em `functions/src/asaas.ts`.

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
| 18/12/2026 | Auditoria antes do prod: só entra como achado o que tem teste no emulador que reproduz; o teste "ACHADO" passa hoje e é invertido quando a correção entrar; o resto vai para "suspeitas não confirmadas" | Achado provado, e o mesmo teste vira a prova da correção | Pedido do Jezuis, `b7f11ce`, `docs/auditoria-pre-prod/relatorio.md` |
| 18/12/2026 | Cobertura: o gerente pode chamar gente de outra loja do mesmo grupo, mesmo sem ter essa loja na lista. A tela mostra os disponíveis das outras lojas do grupo (só nome, função e disponibilidade no dia); o servidor aceita só lojas do mesmo grupo e dá a mesma mensagem genérica para id inexistente, fora do grupo ou de férias | Cobrir entre lojas do grupo sem abrir a equipe da outra loja nem dizer quem existe ou está de férias | Decisão do Jezuis na revisão da frente 1 (achado 1.1, `docs/auditoria-pre-prod/relatorio.md`) |
| 18/12/2026 | Achado 1.2 sobe para alto e 1.5 para médio | 1.2 deixa o servidor publicar semana fora da lei; 1.5 mostra a uma empresa quem usa a plataforma (concorrentes na mesma cidade) e a põe como membro sem aceite | Decisão do Jezuis na revisão da frente 1 |
| 18/12/2026 | Achados 2.1 e 2.2 ficam altos; o 2.2 é o primeiro da lista de correções | Os dois deixam o servidor publicar semana fora da 5x2, e o 2.2 só com os botões do app | Decisão do Jezuis na revisão da frente 2 |
| 18/12/2026 | Princípio de correção de 1.2, 2.1 e 2.2: ao publicar, o servidor valida pelo motor exatamente as linhas que serão publicadas (inclusive desligados e ids sem cadastro), não confia em marcação vinda do app (férias só da caixa Férias, nunca do campo `ferias` da linha) e guarda as horas de cobertura com a loja na chave | Um só jeito de fechar os três caminhos para publicar fora da lei | Decisão do Jezuis, `docs/auditoria-pre-prod/relatorio.md`, frente 2 |
