# EscalaFácil 5x2 — regras do projeto (núcleo)

Este arquivo é o **núcleo**: vale para todas as sessões e carrega sempre. Leia-o inteiro antes de qualquer tarefa.

**No início de toda sessão nova, leia `docs/estado-atual.md`**: é o único arquivo de estado (ambientes, PRs, pendências em ordem e decisões). Ao terminar uma tarefa relevante e antes de `/clear`, rode **`/salvar-contexto`** (`.claude/commands/salvar-contexto.md`; aceita um foco, ex.: `/salvar-contexto coberturas`): ele atualiza os módulos afetados e o estado e faz o commit na branch atual.

## Contexto modular
O resto do contexto fica em módulos, que entram sozinhos quando a sessão abre um arquivo da parte deles (lê ou edita). Não precisa abrir os módulos à mão; para planejar antes de tocar em arquivo, leia o módulo da parte.

| Módulo | Carrega ao abrir | Tem |
|---|---|---|
| `.claude/rules/caixas.md` | regras do banco, tipos, functions, dados e telas do app, scripts, testes das regras | o que cada caixa guarda (o mapa completo) |
| `.claude/rules/lei-e-motor.md` | `packages/motor/`, as functions que validam a escala, sementes de regras e feriados | regras de trabalho da lei, motor puro, férias e feriados pendentes |
| `.claude/rules/regras-do-banco.md` | `firestore.rules`, `storage.rules`, `tests/regras/` | acesso, campos aceitos, CPF nas regras, testes no emulador |
| `.claude/rules/app-web.md` | `apps/web/` | visual, telas, gravações do app, escala offline, envio |
| `.claude/rules/servidor.md` | `functions/` | o que só o servidor grava, PDFs e links, admin, assinaturas |
| `.claude/rules/scripts-e-ambientes.md` | `scripts/`, `firebase.json`, `.firebaserc` | dev, prod e emulador, sementes, manutenção, publicação |

Fora dos módulos: `docs/estado-atual.md` (lido no início da sessão, como dito acima), os relatórios das etapas em `docs/` e os resumos de cada tarefa em `docs/resumos/` (ver "Ao terminar qualquer alteração").
Se criar ou mudar um módulo, atualize esta tabela no mesmo commit. Um módulo só carrega pelos caminhos do campo `paths` dele.

## O que é
SaaS para empresas montarem escalas de trabalho 5x2 dentro da lei (EC 141/2026). Cliente = empresa. Cada empresa tem lojas isoladas, cada loja com equipe, escalas, regras da cidade e assinatura próprias. Assistente do sistema: **Escaleto**.

Primeiro cliente (piloto): 5 supermercados e 2 delicatessens em 2 cidades, ~300 colaboradores. O sistema precisa aguentar com folga **10 lojas e 500 colaboradores por empresa**.

## Idioma e jeito de trabalhar
- Escreva tudo em **português**: textos da tela, mensagens de erro, nomes de campos do banco, comentários e commits.
- Trabalhe **em etapas**. Ao fim de cada etapa: pare, entregue o relatório de "Ao terminar qualquer alteração" e só siga com o ok do Jezuis.
- **Vá direto na caixa certa.** Para uma alteração, use o mapa abaixo para achar a caixa, a tela, a função e os testes dela. Leia e mude **só esses arquivos**. Não releia nem reescreva o sistema inteiro. Os detalhes da parte (o que cada caixa guarda, regras da lei, do banco, do app, do servidor e dos scripts) chegam sozinhos pelos módulos de `.claude/rules/` quando você abre um arquivo dela.
- Enquanto trabalha, rode **só os testes da parte alterada** (ex.: `npm test -w packages/motor -- domingo`). A bateria completa roda ao terminar (seção abaixo).
- Commits pequenos, um assunto por commit. Nunca reescreva o histórico do git.
- **GitHub** (`jezuishyper/escalafacil`, privado). A `main` **só muda por pull request que o Jezuis junta no GitHub**: trabalhe numa branch, envie a branch e abra o PR; nunca envie para a `main` e nunca junte o PR. **Nunca** faça force push. **Nunca** pule os hooks (`--no-verify`, `commit -n`, `core.hooksPath`). **Nunca** mova nem apague tags (tag nova, como `etapa-7.1`, só quando o Jezuis mandar). O GitHub gratuito não aplica regra de branch em repositório privado, então a proteção é local: `.githooks/pre-push` recusa qualquer envio para a `main`, force push, apagar branch ou tag e mover tag (instalar uma vez por cópia: `npm run hooks:instalar`), e `.claude/settings.json` bloqueia force push, `--delete`, `git tag -d/-f`, `--no-verify`, `commit -n`, troca de `core.hooksPath` e qualquer comando com `ESCALAFACIL_ENVIAR_MAIN`.
- **Nunca** publique sem o Jezuis pedir, nem no teste (`escalafacil-dev`). Em produção (`escalafacil-prod`), só com pedido explícito.
- **Backup manual novo antes de todo deploy no prod** (exportação do Firestore), mesmo que o anterior pareça igual: comparar os documentos de uma empresa não cobre o banco inteiro (Jezuis, 20/12/2026).
- **Horários sempre em Brasília** (UTC entre parênteses, se quiser), nos resumos, no estado e nas mensagens. O `date` do Git Bash nesta máquina mostra UTC: a hora de Brasília vem de `TZ='<-03>3' date` ou do `Get-Date` do PowerShell (Jezuis, 20/12/2026).
- **Sem PR só de documentação para registrar um merge:** quando o Jezuis junta um PR só de documentação, atualize a `main` local e confirme; não abra PR para dizer que foi juntado. No `docs/estado-atual.md` o que importa é o código publicado: a tag e o commit (ex.: `etapa-7.5` = `4a779d8`) e o que está no dev e no prod. O hash da `main` depois de um merge só de documentação vai junto com o próximo PR de trabalho (Jezuis, 20/12/2026).
- **Nunca** coloque chave, token ou senha no código ou no git. Segredos ficam no Secret Manager (`defineSecret`).
- A pasta `legado/` é só leitura: é o sistema antigo, usado como referência.

## Ao terminar qualquer alteração
1. Rode a bateria completa, a mesma do CI (`.github/workflows/testes.yml`): `npm run build -w packages/motor`, `npm run typecheck`, `npm run lint` e `npm test` (sobe os emuladores sozinho). Informe os totais de cada parte.
2. Correção de bug: prove que o teste novo falha com o erro de volta (desfaça a correção, rode, veja falhar) e depois restaure.
3. Confira `git diff --stat`: só o que era do escopo.
4. Rode `/salvar-contexto`.
5. Commit na branch, envie a branch, abra o PR e confira o CI.
6. Relatório: o que mudou (`arquivo:linha`), totais dos testes, o que ficou **não testado**, decisões tomadas sem perguntar, efeitos colaterais e pendências.
7. Juntar PR, criar tag e publicar continuam só com o pedido do Jezuis (regras acima).

**Resumo em TXT, sempre** (pedido do Jezuis, 20/12/2026): logo depois de fazer **qualquer** coisa (código, publicação, teste, conferência, até só leitura), escreva `docs/resumos/AAAA-MM-DD-assunto.txt`, em português e texto puro, com TUDO bem especificado: o pedido; o que foi feito, passo a passo (comandos, ambiente, branch, hashes, tags); os resultados com números (testes, funções, conferências); os arquivos mudados; os prints e onde estão; o que **não** foi testado; as decisões tomadas sem perguntar; as pendências e o próximo passo. Nunca senha, token, chave, CPF ou telefone. O TXT entra no commit da branch junto com o contexto e é entregue ao Jezuis no fim da resposta.

Mudou tela: depois da publicação autorizada no dev, teste no app e guarde prints. Mexeu em dados: simule primeiro e só aplique com a autorização do Jezuis.

## Estrutura do repositório
```
escalafacil/
  CLAUDE.md               este núcleo (carrega sempre)
  legado/                 sistema antigo (index.html, regras, auditorias) — não editar
  packages/motor/         motor de regras: TypeScript puro, sem Firebase, sem DOM (vitest)
  packages/tipos/         tipos de todas as caixas, compartilhados por app e Functions (só `import type`)
  functions/              Cloud Functions v2 (TypeScript), importa @escalafacil/motor
  apps/web/               app (Vite + TypeScript, sem framework, telas portadas do legado)
  tests/regras/           testes das regras de acesso no emulador (@firebase/rules-unit-testing) e das edições do app
                          contra as regras (app-edicoes.test.ts: a função da tela com o documento lido do banco)
  scripts/                sementes, importação de planilha, utilitários
  .githooks/              pre-push que protege a main e as tags (npm run hooks:instalar)
  .claude/settings.json   comandos de git bloqueados para o Claude (force push, apagar, mover tag)
  .claude/rules/          módulos de contexto: cada um carrega só quando um arquivo da parte dele é aberto
  .claude/commands/       /salvar-contexto (atualiza módulos e estado ao fim da tarefa)
  firestore.rules  storage.rules  firestore.indexes.json  firebase.json  .firebaserc
```
Projetos Firebase: `escalafacil-dev` (testes, ID `escalafacil-dev-44012`) e `escalafacil-prod` (clientes, ID `escalafacil-prod-83fed`), com Firestore `(default)` em `southamerica-east1`. O antigo `escalafacil-5x2` fica parado como demonstração.

## Stack
Firebase Auth, Firestore (cache offline com `persistentLocalCache`), Cloud Storage, Cloud Functions v2 (plano Blaze, com alerta de orçamento), Hosting. Pagamento: Asaas (mensalidade por loja, fase 2). Venda avulsa: InfinitePay. WhatsApp: provedor ainda em decisão (API oficial da Meta ou Hostinger) — usar um adaptador.

## Papéis
| Papel | Vê | Pode |
|---|---|---|
| `dono` | Todas as lojas | Tudo da empresa: lojas, pessoas, modo de equipe, planos, relatórios |
| `supervisor` | Lojas da lista dele, menos CPF e celular | Equipe (sem CPF, celular e autorização de WhatsApp), montar, publicar, aprovar coberturas, relatórios dessas lojas. Não muda a configuração |
| `gerente` | Lojas da lista dele (normalmente 1) | Equipe, montar, publicar, pedir cobertura |
| `gerente` de turno (`turnosPorLoja` no acesso) | A loja inteira | Só as pessoas e os turnos dele: equipe, montar, férias, pedir cobertura e marcar "turno pronto". Não publica, não reabre, não atualiza a configuração da semana, não importa planilha |
| `leitura` | Lojas da lista dele | Ver escalas e baixar PDFs |
| admin da plataforma | Nada dentro das empresas. No painel `/admin`, só números agregados (quantidades, status, valores), nunca nomes, CPFs ou escalas de funcionários | Regras, feriados, convenções, cadastrar empresas e as ações da ficha (suspender, reativar, cancelar, isentar, desconto, estender teste, trocar plano, reenviar convite), sempre com motivo e auditoria. Custom claim `admin: true`, dado com `npm run admin:dev -w scripts -- --email ...`. Só entra com a verificação em duas etapas (aplicativo autenticador) |

Papéis, listas de lojas e turnos do gerente **só o servidor grava**.

## Modos de equipe (configuração da empresa, campo `modoEquipe`)
- `independentes` (padrão do piloto): o colaborador só trabalha na loja dele.
- `compartilhada`: o colaborador tem loja base e pode cobrir lojas do mesmo grupo. O servidor soma as horas em `jornadas`.
O motor é o mesmo nos dois: recebe `horasExternas` (vazio no modo independente).

## Mapa das caixas → onde mexer
Prefixos: E = `orgs/{org}`, L = `orgs/{org}/lojas/{loja}`. O que cada caixa guarda está em `.claude/rules/caixas.md`.

| Caixa | Caminho | Escreve | Arquivos |
|---|---|---|---|
| Empresa | E | servidor | `functions/src/empresa.ts` · `apps/web/src/telas/empresa.ts` |
| Pessoas e acessos | E/members/{uid} | servidor | `functions/src/membros.ts` · `telas/empresa-pessoas.ts` |
| Grupos de lojas | E/grupos/{grupo} | dono | `telas/empresa-grupos.ts` |
| Jornadas | E/jornadas/{lojaBase_colab_semana} | servidor | `functions/src/coberturas.ts` · `functions/src/entrada.ts` (`idDaJornada`) |
| Coberturas | E/coberturas/{id} | servidor | `functions/src/coberturas.ts` · `telas/coberturas.ts` |
| Disponibilidade | E/disponibilidade/{loja_semana} | servidor | `functions/src/coberturas.ts` |
| Consultas de CPF | E/consultasCpf/{uid} | servidor | `functions/src/conferir-documento.ts` |
| Auditoria | E/auditoria/{id} | servidor | `functions/src/auditoria.ts` · `telas/historico.ts` |
| Loja | L | servidor | `functions/src/lojas.ts` · `telas/loja.ts` |
| Configuração | L/config/atual | dono | `telas/loja.ts` · `apps/web/src/loja/salvar-config.ts` · `apps/web/src/loja/minimos-do-dia.ts` |
| Colaboradores | L/colaboradores/{colab} | gerente, supervisor, dono | `telas/equipe.ts` · `apps/web/src/equipe/cadastro.ts` (o que a tela grava: lista explícita, a mesma das regras) · `apps/web/src/equipe/domingos-antes.ts` |
| Documentos | L/documentos/{colab} | gerente, dono | `telas/equipe.ts` · `functions/src/conferir-documento.ts` · `apps/web/src/equipe/importacao.ts` · `packages/motor/src/cpf.ts` · `firestore.rules` |
| Férias | L/ferias/{id} | servidor | `functions/src/ferias.ts` · `packages/motor/src/ferias.ts` · `apps/web/src/telas/ferias.ts` |
| Semanas | L/semanas/{semana} | gerente (rascunho), servidor (publicar) | `telas/escala.ts` · `functions/src/publicar.ts` |
| Linhas da semana | L/semanas/{semana}/linhas/{colab} | gerente, só em rascunho | `telas/escala.ts` · `packages/motor` |
| Turnos prontos | L/semanas/{semana}/turnosProntos/{turno} | gerente, supervisor, dono, só em rascunho | `telas/escala.ts` · `apps/web/src/escala/turno-pronto.ts` · `apps/web/src/escala/gerente-de-turno.ts` · `firestore.rules` |
| Publicações | L/publicacoes/{id} | servidor | `functions/src/publicar.ts` · `functions/src/folha.ts` · `functions/src/pdf.ts` |
| Resumos | L/resumos/{semana} | servidor | `functions/src/resumos.ts` · `telas/painel-dono.ts` |
| PDFs | Storage: E/lojas/{loja}/pdf/{semana}/v{versao}/ (loja.pdf e pessoas/{colab}.pdf) | servidor | `functions/src/pdf.ts` · `functions/src/modelos/` · `functions/src/links.ts` · `storage.rules` |
| Links dos PDFs | linksPdf/{id} | servidor | `functions/src/links.ts` · `firestore.rules` |
| Envios | L/envios/{id} | servidor | `functions/src/envios.ts` · `apps/web/src/envio/` |
| Regras | regras/{pacote} | admin | `scripts/sementes/regras.ts` · `packages/motor/src/pacote.ts` |
| Convenções | convencoes/{id} | admin | `telas/admin.ts` |
| Feriados | feriados/{cidade_ano} | admin | `scripts/sementes/feriados.ts` |
| Assinaturas | assinaturas/{org} | servidor | `functions/src/assinaturas.ts` · `functions/src/precos.json` · `functions/src/admin.ts` |
| Recuperação do admin | admins/{uid} | servidor (e o script) | `functions/src/recuperacao.ts` · `scripts/admin-recuperar.ts` · `apps/web/src/telas/admin-seguranca.ts` |
| Eventos de pagamento | webhookEvents/{id} | servidor | `functions/src/asaas.ts` (fase 2) |

`{semana}` = data do primeiro dia da semana em ISO: o domingo (`2026-12-27`), de domingo a sábado, desde 27/12/2026; até a de `2026-12-21`, a segunda-feira. Os tipos de cada caixa ficam em `packages/tipos/src/index.ts`. Se criar ou mudar uma caixa, **atualize este mapa, o `.claude/rules/caixas.md` e os tipos no mesmo commit**.

## Regras fixas de segurança e qualidade
1. Regras do banco **negam tudo por padrão**. Acesso a loja = membro ativo com papel `dono` ou loja na lista.
2. Plano, status de assinatura, papéis, publicações, resumos, jornadas, coberturas e auditoria: **só o servidor grava**.
3. Semana publicada é imutável. Mudar depois = nova versão com motivo, feita pelo servidor.
4. O motor é **função pura**: mesmas entradas, mesma saída; recebe dados de **uma loja** por vez. Não acessa banco, tela nem relógio (a data de hoje entra como parâmetro).
5. Toda mudança no motor exige teste. Toda mudança nas regras do banco exige teste no emulador.
   O app nunca grava o documento que leu espalhado (`...doc`): monta o objeto com a lista de campos que as regras aceitam (o que vem da leitura traz o `id`, e `keys().hasOnly` recusa).
6. Uma loja com assinatura suspensa fica só em leitura; as outras seguem normais.
7. LGPD: o cliente é controlador e o EscalaFácil é operador. Guardar só o necessário. WhatsApp só para quem autorizou, com registro.
8. Mobile first. Toda tela com estados vazio, carregando, erro e sucesso. Textos simples, sem jargão.
9. O Escaleto **explica**; quem decide se algo está certo é o motor. A IA (fase 2) nunca grava sozinha.
10. Ao ler a configuração do Auth ou de qualquer serviço (dev ou prod), peça **só os campos necessários**: `fields=` na leitura (ex.: `.../config?fields=mfa,authorizedDomains,client.permissions`) e `updateMask=` na gravação. **Nunca mostre** `hashConfig`, `signerKey`, `saltSeparator`, chave de API, token, senha ou qualquer segredo, nem na saída de um comando: filtre antes de imprimir.

## Andamento
Última etapa fechada: **Etapa 7 — painel do admin da plataforma** (17/12/2026, tag `etapa-7`). Situação em 30/12/2026:
- **Prod:** **`etapa-7.13`** (`bae6b74`), desde 30/12/2026, 17:50 de Brasília.
- **Dev:** `main` em `bae6b74` (merge do #71: semana de domingo a sábado; já com o #69, conta do mês a partir do dia 1º), desde 30/12/2026, 17:01.

O que cada versão trouxe depois da etapa 7:
| Tag | O que entrou |
|---|---|
| `etapa-7.1` | auditoria antes do prod, feriados de PE e Gravatá, e-mail de suporte |
| `etapa-7.2` | código do turno e "Mesmo horário todos os dias" (#39) |
| `etapa-7.3` | correção da digitação nos formulários (#42) |
| `etapa-7.4` | importar a configuração da loja por planilha (#44) e folguista (#45) |
| `etapa-7.5` | mínimos de setor por dia da semana e por data especial (#46, #47) |
| `etapa-7.6` | textos e feriado à mostra, hora da pausa, folguista pelo painel do dia, renomear empresa e loja (#50 a #53) |
| `etapa-7.6.1` | turno do cadastro: sem o primeiro turno em silêncio e "Usar o turno do cadastro" (#56); coluna "Saída para a pausa" na planilha (#54) |
| `etapa-7.6.2` | nome do turno numa linha só na grade e distância entre o Antes e o Depois (#57) |
| `etapa-7.6.3` | campo "Domingos seguidos antes do sistema" na Equipe (#58) |
| `etapa-7.7` | setores do turno (#59, #60) e escala por turno (#61) |
| `etapa-7.8` | achados baixos da auditoria (PR 5, #55, com #19 a #24): link do PDF opaco, coberturas de quem saiu, assinatura suspensa, deploy em duas etapas |
| `etapa-7.9` | gerente de turno, turno pronto, supervisor sem a configuração (#63) |
| `etapa-7.10` | gerente de turno lê CPF e celular só do turno dele; CPF repetido conferido pelo servidor (#64) |
| `etapa-7.11` | visual novo (#66), os 14 pontos do diagnóstico (#67) e limite de 100 consultas de CPF por pessoa e por dia (#65) |
| `etapa-7.12` | contagem de domingos e folgas a partir da primeira semana publicada da loja (#68) |
| `etapa-7.13` | semana de domingo a sábado a partir de 27/12/2026 (#71) e conta do mês a partir do dia 1º (#69) |

Histórico das etapas, ambientes, PRs, pendências e decisões: `docs/estado-atual.md`.
