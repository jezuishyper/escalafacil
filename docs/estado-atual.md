Última atualização: e9922c4

# Estado atual do EscalaFácil

Arquivo único de estado: leia no início de toda sessão nova (o `CLAUDE.md` manda). Atualize com `/salvar-contexto` ao fim de uma tarefa relevante e antes de `/clear`. O que cada parte do sistema faz está nos módulos de `.claude/rules/`; aqui fica só o que muda: ambientes, PRs, pendências e decisões.

## Ambientes (18/12/2026)
- **`main`** em `8b1ac2d` (PR #9 juntado). Correções dos altos em PRs com base `auditoria-pre-prod`: [#10](https://github.com/jezuishyper/escalafacil/pull/10) (2.2, `claude/correcao-2-2-publicacao-2ee391`), [#11](https://github.com/jezuishyper/escalafacil/pull/11) (2.1, `claude/correcao-2-1-ferias`, a partir da do 2.2) e [#12](https://github.com/jezuishyper/escalafacil/pull/12) (1.2, `claude/correcao-1-2-jornada-loja`, a partir da do 2.1) e [#14](https://github.com/jezuishyper/escalafacil/pull/14) (3.1 e 1.5, `claude/correcao-3-1-convite`, a partir da do 1.2). Depois dos altos: [#15](https://github.com/jezuishyper/escalafacil/pull/15) (opção do dia e "Escalar" com janela de antes e depois, `claude/confirmacao-quem-cobre`, a partir da do 3.1) e [#16](https://github.com/jezuishyper/escalafacil/pull/16) (achado 4.3: textos sem "dentro da lei", o sistema ajuda a conferir; `claude/textos-4-3-ajuda-conferir`, a partir da do #15) e [#17](https://github.com/jezuishyper/escalafacil/pull/17) (achado 1.1, `claude/correcao-1-1-cobertura`, a partir da do #16) e [#18](https://github.com/jezuishyper/escalafacil/pull/18) (achado 6.1, convite só com o e-mail confirmado; traz a frente 6; `claude/correcao-6-1-conta-confirmada`, a partir da do #17) e [#19](https://github.com/jezuishyper/escalafacil/pull/19) (baixos 1.3, 2.3 e 2.6 nas regras, `claude/baixos-regras-1-3-2-3-2-6`, a partir da do #18) e [#20](https://github.com/jezuishyper/escalafacil/pull/20) (baixos 2.4 e 2.5, `claude/baixos-coberturas-2-4-2-5`, a partir da do #19). Juntar nesta ordem; o CI só roda sozinho em PR para a `main` (nestes, rodar à mão pelo `workflow_dispatch`, se quiser). Branch aberta: `auditoria-pre-prod` (auditoria antes do prod, 6 frentes; sem PR até as 6 entrarem). Feitas: frente 1 (isolamento) e frente 2 (gravações x regras), em `docs/auditoria-pre-prod/relatorio.md`.
- **escalafacil-dev:** publicado em 18/12/2026 a partir da `main` em `b58695f` (`etapa-7-34-gb58695f`, PRs #1 a #8). Testado no app com o gerente de Caruaru Centro: criar, editar, desligar e salvar uma das 300 antigas funcionam. Quem estava com o app aberto antes da publicação precisa recarregar a página (a aba antiga seguia com o código velho e dava "Você não tem permissão para isso."). Prints: `docs/correcao-editar-equipe/prints-dev/`.
- **escalafacil-prod:** Etapa 6 (tag `etapa-6`, `e81144e`), publicada em 17/12/2026; já tem a empresa Supermercado Santana (1 loja em Gravatá, 46 pessoas, dono e gerente, criada em 17/12/2026), mas **sem as sementes** de regras e feriados (achado 6.6 da frente 6, ver pendência 3); admin: o Jezuis. Tem o mesmo erro de Editar e Desligar, sem efeito enquanto não houver empresa.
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

## Piloto real (decidido pelo Jezuis em 18/12/2026)
- **Começa na segunda, 21/12/2026**, na fase 1 do `docs/piloto/plano-piloto.md`: 2 lojas (um supermercado em Caruaru e uma delicatessen em Gravatá, com os gerentes mais animados), no **escalafacil-prod**, com dados reais. Fases seguintes como no plano (até 7 lojas), no mínimo 4 semanas de escalas publicadas, para fechar o ciclo do domingo.
- **Natal e Ano Novo:** a escala antiga é a oficial. A primeira semana montada no sistema é a de 28/12 (prazo: quarta, 23/12).
- **Fim de semana:**
  - **até sábado, 19/12, 18h:** frentes 3, 4 e 6 e as correções dos altos;
  - **sábado à noite:** Etapa 7 no prod, duas etapas e códigos de recuperação;
  - **domingo:** feriados de PE, Caruaru e Gravatá, empresa, 2 lojas, equipes (o Jezuis já tem as planilhas) e logins dos gerentes;
  - **segunda, 21/12:** 1 hora de treino com cada gerente (inclui janela anônima em computador compartilhado).
- **Regra de corte:** achado **crítico ou alto** sem correção no sábado às 18h adia o início para 28/12. Médio e baixo não seguram o início. Nenhuma loja da fase 2 entra antes de a auditoria (6 frentes) fechar.
- **Sucesso do piloto:** as lojas publicam pelo sistema sem planilha paralela; o gerente monta sozinho (o Jezuis só observa e registra no `docs/piloto/feedback.md`); nenhuma escala publicada fura a lei, conferida toda semana pelo script de acompanhamento refazendo a conta do motor; o tempo de montagem de cada gerente fica anotado.
- **Suporte:** um grupo de WhatsApp só do piloto, resposta no mesmo dia útil. **Correções no prod:** bug que impede publicar ou erro de lei no mesmo dia; o resto toda quinta.
- **Aparelhos:** cada gerente usa o próprio aparelho; em computador compartilhado da loja, janela anônima.
- **Comercial:** 1º mês grátis; do 2º mês em diante, a tabela de `precos.json` como base com 50% de desconto nos 3 primeiros meses pagos; cobrança manual pelo painel do Asaas até haver mais de um cliente pagando. Assinar **termo de piloto** simples agora (auxilia, a decisão é da empresa; dados só para a escala; operador e controlador); termos de uso e acordo LGPD completos, revisados pelo advogado, antes da 1ª cobrança. Promessa do produto: **auxilia e avisa**, nunca "garante".
- **Próximos clientes:** conversar com 3 a 5 redes da região a partir de janeiro; assinar só depois de o piloto cumprir os critérios de sucesso.

## Plano até o prod (do chat guia, 18/12/2026)
- **Auditoria:** frentes 3 (papéis, convites, último dono, loja suspensa, assinaturas), 4 (Escaleto: só enxerga o que o usuário pode ver, não altera escala sem confirmação, não obedece a instruções escondidas nos dados) e 6 (configuração real do dev e do prod, App Check, limite de tentativas, funções do admin) rodam em paralelo, cada uma na sua worktree (`claude/auditoria-frente-N-*`), escrevendo em `docs/auditoria-pre-prod/frente-N.md`; a junção no `relatorio.md` é feita depois. A frente 5 (aviso de versão nova com recarregar, versão velha presa pelo modo offline, cache limpo ao sair em tablet compartilhado, teste no navegador) roda durante a fase 1. Passada final no relatório consolidado, opcional, no Fable.
- **Correções, cada uma no seu PR, nesta ordem:** 2.2 → 1.2 e 2.1 (princípio único da publicação) → 1.1 (tela com os disponíveis do grupo e mensagem genérica no servidor) e 1.5 (sempre por convite pendente) → baixos. Na 1.4, o link do PDF passa a usar um código opaco no lugar dos ids, sem invalidar os links já enviados.
- **Produção:** duas etapas → códigos de recuperação → preços reais no `precos.json` → tag nova `etapa-7.1` (sem mover a `etapa-7`) → deploy no prod e conferência.
- **Fora do código (Jezuis):** conferir se as escalas que as lojas usam hoje já estão em 42h por semana e no máximo 8h24 por dia (valendo desde 16/12/2026), inclusive as geradas pelo legado; restringir a chave do legado (manter Identity Toolkit, Token Service e as APIs do banco; não trocar a chave com o legado no ar); guardar os códigos de recuperação no gerenciador de senhas; revisar o `MEMORY.md` da memória automática; conferir que não sobrou login da conta antiga nem `ANTHROPIC_API_KEY` no computador; GitHub Pro para proteger a `main` no servidor (opcional).
- **Forma de trabalhar:** Opus no esforço alto no dia a dia, Fable só na passada final; juntar PR com "Create a merge commit", na ordem combinada; o `caixas.md` não é restringido.

## Pendências, em ordem
1. **Auditoria antes do prod** (`auditoria-pre-prod`): 6 frentes; frentes 3, 4 e 6 em andamento nas worktrees (ver "Plano até o prod"); o PR só depois da última. Só leitura: corrigir nada até o Jezuis decidir.
   - Frente 1 (isolamento), achados (gravidades revistas pelo Jezuis em 18/12/2026): 1.2 **alto**, **corrigido no PR #12** (jornada `{lojaBase}_{colaborador}_{semana}`; a aprovação recusa jornada de outra loja base; falta rodar `migrar-jornadas` no dev, quando o Jezuis mandar, antes de publicar as functions novas lá); 1.1 médio, **corrigido no PR #17** (`pedirCobertura` responde igual para id que não existe, desligado, de férias e fora do grupo; a tela de Coberturas lista quem pode vir com `disponiveisParaCobrir`, só nome, função e o dia); 1.5 **médio**, **corrigido no PR #14** (junto com o 3.1: resposta igual e convite pendente, aceito pela pessoa); 1.3 baixo, **corrigido no PR #19** (Disponibilidade fechada ao navegador); 1.4 baixo, link de PDF abre depois do acesso cortado. Suspeita a confirmar: cache offline fica no aparelho depois de sair.
   - Frente 2 (gravações x regras, 18/12/2026), achados (2.1 e 2.2 confirmados altos pelo Jezuis; o 2.2 é o primeiro a corrigir, depois 2.1 e 1.2): 2.1 **alto**, **corrigido no PR #11** (o servidor tira a marca `ferias` da linha e só usa a caixa Férias ou o retrato; as regras fecham os campos do dia em `tipo`, `turnoId` e `manual`); 2.2 **alto**, **corrigido no PR #10** (a publicação leva só as linhas que o motor conferiu; linha com dias de quem foi desligado ou de id sem cadastro recusa a publicação com o nome); 2.3 baixo, **corrigido no PR #19** na parte do banco (tipo e tamanho no cadastro; `pacoteRegras` só pelo servidor); 2.4 baixo, **corrigido no PR #20** (desligar cancela as coberturas de hoje em diante, pelo gatilho `cancelarCoberturasDeQuemSaiu`); 2.5 baixo, **corrigido no PR #20** (aprovar confere de novo o grupo); 2.6 baixo, **corrigido no PR #19** (documento só de quem está na equipe, semana só numa segunda, `pacoteUsado` vazio no rascunho). O app não escolhe o id do colaborador, mas o banco aceita qualquer um: o 1.2 pode ser causado de propósito pelo console.
   - Frente 3 (papéis e assinaturas, `docs/auditoria-pre-prod/frente-3.md`): 3.1 **alto** (subiu por decisão do Jezuis), **corrigido no PR #14**: o link de criar a senha vai só para o e-mail da pessoa, e conta que já existe (ou nova) entra só por convite pendente, aceito por ela; 3.2, 3.3 e 3.4 baixos, sem correção.
   - **Decisão pendente do Jezuis:** prazo de guarda do CPF e do celular de quem foi desligado (LGPD; suspeita 3 da frente 2). Opções: (a) apagar uns 90 dias depois do desligamento, ou (b) 2 anos depois. Confirmar com o contador ou o jurídico.
2. **Publicar o PR #9 no dev**, quando o Jezuis pedir (o dev está em `b58695f`).
3. **Duas etapas no prod:** ligar Identity Platform e TOTP no escalafacil-prod antes de publicar a Etapa 7 lá (não tem volta).
   - No mesmo passo, **desligar a criação de conta** no Auth (achado 6.1, frente 6, `docs/auditoria-pre-prod/frente-6.md`): Authentication → Configurações → Ações do usuário. Fazer também no dev, antes, e testar um convite. O código do 6.1 já está no PR #18.
   - **Achado 6.6 (alto, só configuração):** o prod já tem a empresa Supermercado Santana (1 loja em Gravatá, 46 pessoas), mas está sem os pacotes de regras e sem feriados. Do jeito que está, nenhuma semana publica. Antes do piloto, com o pedido do Jezuis:
     - semear o prod (`sementes/carregar.ts --destino prod --confirmo-producao`);
     - pôr os feriados na loja de Gravatá pela tela Loja.
4. **Códigos de recuperação** do admin no prod, depois de entrar com as duas etapas (página Segurança).
5. **Preços reais** em `functions/src/precos.json`: decidido usar a tabela atual como base (os 50% do piloto entram na cobrança manual).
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
| 18/12/2026 | Piloto real no prod a partir de 21/12/2026 (fase 1, 2 lojas); achado crítico ou alto em aberto no sábado 19/12 às 18h adia para 28/12; médio e baixo não seguram o início | Começar antes do fim do ano sem publicar escala fora da lei | Questionário com o Jezuis (sessão "Assuntos com o claude") |
