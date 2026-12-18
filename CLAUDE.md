# EscalaFácil 5x2 — regras do projeto

Leia este arquivo inteiro antes de qualquer tarefa. Ele vale para todas as sessões.

## O que é
SaaS para empresas montarem escalas de trabalho 5x2 dentro da lei (EC 141/2026). Cliente = empresa. Cada empresa tem lojas isoladas, cada loja com equipe, escalas, regras da cidade e assinatura próprias. Assistente do sistema: **Escaleto**.

Primeiro cliente (piloto): 5 supermercados e 2 delicatessens em 2 cidades, ~300 colaboradores. O sistema precisa aguentar com folga **10 lojas e 500 colaboradores por empresa**.

## Idioma e jeito de trabalhar
- Escreva tudo em **português**: textos da tela, mensagens de erro, nomes de campos do banco, comentários e commits.
- Trabalhe **em etapas**. Ao fim de cada etapa: pare, mostre o que mudou, os testes que rodou e o que falta. Só siga com o ok do Jezuis.
- **Vá direto na caixa certa.** Para uma alteração, use o mapa abaixo para achar a caixa, a tela, a função e os testes dela. Leia e mude **só esses arquivos**. Não releia nem reescreva o sistema inteiro.
- Rode **só os testes da parte alterada** (ex.: `npm test -w packages/motor -- domingo`). A bateria completa roda só antes de publicar.
- Commits pequenos, um assunto por commit. Nunca reescreva o histórico do git.
- **GitHub** (`jezuishyper/escalafacil`, privado). A `main` **só muda por pull request que o Jezuis junta no GitHub**: trabalhe numa branch, envie a branch e abra o PR; nunca envie para a `main` e nunca junte o PR. **Nunca** faça force push. **Nunca** pule os hooks (`--no-verify`, `commit -n`, `core.hooksPath`). **Nunca** mova nem apague tags (tag nova, como `etapa-7.1`, só quando o Jezuis mandar). O GitHub gratuito não aplica regra de branch em repositório privado, então a proteção é local: `.githooks/pre-push` recusa qualquer envio para a `main`, force push, apagar branch ou tag e mover tag (instalar uma vez por cópia: `npm run hooks:instalar`), e `.claude/settings.json` bloqueia force push, `--delete`, `git tag -d/-f`, `--no-verify`, `commit -n`, troca de `core.hooksPath` e qualquer comando com `ESCALAFACIL_ENVIAR_MAIN`.
- **Nunca** publique em produção (`escalafacil-prod`) sem pedir. Em teste (`escalafacil-dev`), pode.
- **Nunca** coloque chave, token ou senha no código ou no git. Segredos ficam no Secret Manager (`defineSecret`).
- A pasta `legado/` é só leitura: é o sistema antigo, usado como referência.

## Estrutura do repositório
```
escalafacil/
  CLAUDE.md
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
  firestore.rules  storage.rules  firestore.indexes.json  firebase.json  .firebaserc
```
Projetos Firebase: `escalafacil-dev` (testes, ID `escalafacil-dev-44012`) e `escalafacil-prod` (clientes, ID `escalafacil-prod-83fed`), com Firestore `(default)` em `southamerica-east1`. O antigo `escalafacil-5x2` fica parado como demonstração.

## Stack
Firebase Auth, Firestore (cache offline com `persistentLocalCache`), Cloud Storage, Cloud Functions v2 (plano Blaze, com alerta de orçamento), Hosting. Pagamento: Asaas (mensalidade por loja, fase 2). Venda avulsa: InfinitePay. WhatsApp: provedor ainda em decisão (API oficial da Meta ou Hostinger) — usar um adaptador.

## Papéis
| Papel | Vê | Pode |
|---|---|---|
| `dono` | Todas as lojas | Tudo da empresa: lojas, pessoas, modo de equipe, planos, relatórios |
| `supervisor` | Lojas da lista dele | Montar, publicar, aprovar coberturas, relatórios dessas lojas |
| `gerente` | Lojas da lista dele (normalmente 1) | Equipe, montar, publicar, pedir cobertura |
| `leitura` | Lojas da lista dele | Ver escalas e baixar PDFs |
| admin da plataforma | Nada dentro das empresas. No painel `/admin`, só números agregados (quantidades, status, valores), nunca nomes, CPFs ou escalas de funcionários | Regras, feriados, convenções, cadastrar empresas e as ações da ficha (suspender, reativar, cancelar, isentar, desconto, estender teste, trocar plano, reenviar convite), sempre com motivo e auditoria. Custom claim `admin: true`, dado com `npm run admin:dev -w scripts -- --email ...`. Só entra com a verificação em duas etapas (aplicativo autenticador) |

Papéis e listas de lojas **só o servidor grava**.

## Modos de equipe (configuração da empresa, campo `modoEquipe`)
- `independentes` (padrão do piloto): o colaborador só trabalha na loja dele.
- `compartilhada`: o colaborador tem loja base e pode cobrir lojas do mesmo grupo. O servidor soma as horas em `jornadas`.
O motor é o mesmo nos dois: recebe `horasExternas` (vazio no modo independente).

## Mapa das caixas → onde mexer
Prefixos: E = `orgs/{org}`, L = `orgs/{org}/lojas/{loja}`.

| Caixa | Caminho | Guarda | Escreve | Arquivos |
|---|---|---|---|---|
| Empresa | E | nome, cnpjRaiz, modoEquipe | servidor | `functions/src/empresa.ts` · `apps/web/src/telas/empresa.ts` |
| Pessoas e acessos | E/members/{uid} | uid, nome, email, papel, lojas[], ativo | servidor | `functions/src/membros.ts` · `telas/empresa-pessoas.ts` |
| Grupos de lojas | E/grupos/{grupo} | nome, lojas[] | dono | `telas/empresa-grupos.ts` |
| Jornadas | E/jornadas/{colab_semana} | horas e dias da pessoa em todas as lojas (só o dono lê direto; o app recebe só os totais por `horasEmOutrasLojas`) | servidor | `functions/src/coberturas.ts` |
| Coberturas | E/coberturas/{id} | pedido, aprovação, dia, turno (nome e horário), setor (em que conta no mínimo da loja de destino), nome e função de quem vem, lojaBase, nomeLojaBase, lojaDestino, nomeLojaDestino, status, motivo, cancelamento | servidor | `functions/src/coberturas.ts` · `telas/coberturas.ts` |
| Disponibilidade | E/disponibilidade/{loja_semana} | nome, função, horas livres | servidor | `functions/src/coberturas.ts` |
| Auditoria | E/auditoria/{id} | quem, o quê, quando, loja | servidor | `functions/src/auditoria.ts` · `telas/historico.ts` |
| Loja | L | nome, cidade, cidadeId, uf, segmento, cnpj, fuso, assinatura{status,plano} | servidor | `functions/src/lojas.ts` · `telas/loja.ts` |
| Configuração | L/config/atual | dias (horários), turnos, modo, setores (mínimos), feriados (regra de cada um), turnosArquivados, pacoteRegras, anteciparFase40h, convencao, historico[] | dono, supervisor | `telas/loja.ts` · `apps/web/src/loja/salvar-config.ts` |
| Colaboradores | L/colaboradores/{colab} | nome, funcao, setor, turnoPadrao, sexo, consentimentoWhatsApp, ativo, historicoLojas[], diasSeguidosAntes, domingosSeguidosAntes, semanaDoHistorico | gerente, dono | `telas/equipe.ts` · `apps/web/src/equipe/cadastro.ts` (o que a tela grava: lista explícita, a mesma das regras) |
| Documentos | L/documentos/{colab} | cpf e telefone (só números, os dois opcionais) — só dono e gerente da loja leem. CPF, se vier, válido: validador único em `packages/motor/src/cpf.ts` (tela e importação) e a mesma conta nas regras do banco | gerente, dono | `telas/equipe.ts` · `apps/web/src/equipe/importacao.ts` · `packages/motor/src/cpf.ts` · `firestore.rules` |
| Férias | L/ferias/{id} | colaboradorId, inicio, fim, criadaPor | servidor | `functions/src/ferias.ts` · `packages/motor/src/ferias.ts` · `apps/web/src/telas/ferias.ts` |
| Semanas | L/semanas/{semana} | status (rascunho/publicada), versao, pacoteUsado, publicadaPor, criadaEm e criadaPor (hora do servidor, ao criar o rascunho), retrato (turnos, dias, modo, setores, feriados e férias como estavam ao publicar; reabrir mantém, sem as férias, e `atualizarHorarios` apaga) | gerente (rascunho), servidor (publicar) | `telas/escala.ts` · `functions/src/publicar.ts` |
| Linhas da semana | L/semanas/{semana}/linhas/{colab} | dias[7], ausencias, versao, atualizadoPor | gerente, só em rascunho | `telas/escala.ts` · `packages/motor` |
| Publicações | L/publicacoes/{id} | retrato fechado (linhas e config), folha (nomes, ausências, quem vem cobrir, regra e quem publicou, como estavam ao publicar; sem CPF nem telefone), hash, pacote, pdf (status, caminhos, substituidaPor) | servidor | `functions/src/publicar.ts` · `functions/src/folha.ts` · `functions/src/pdf.ts` |
| Resumos | L/resumos/{semana} | horas, alertas, coberturas, status, lidoEm (hora do banco em que o cálculo leu a loja: gatilho de mudança anterior não recalcula, e um cálculo mais velho não troca um mais novo) | servidor | `functions/src/resumos.ts` · `telas/painel-dono.ts` |
| PDFs | Storage: E/lojas/{loja}/pdf/{semana}/v{versao}/ (loja.pdf e pessoas/{colab}.pdf) | PDF da loja e por colaborador, gerados da publicação; versão antiga marcada "substituída"; loja suspensa não gera. Ninguém lê direto do Storage: download só por link assinado (`/pdf/<token>`, HMAC com a chave `CHAVE_LINKS_PDF` do Secret Manager; vale 15 min no app e 24 h no WhatsApp) | servidor | `functions/src/pdf.ts` · `functions/src/modelos/` · `functions/src/links.ts` · `storage.rules` |
| Envios | L/envios/{id} | quem enviou (uid e nome), quando, tipo (loja, individual, cobertura), canal (compartilhar, whatsapp-web), semana, versão, publicacaoId, colaboradorId, coberturaId, assunto. Registra que o envio foi feito pelo app, não que a mensagem chegou | servidor | `functions/src/envios.ts` · `apps/web/src/envio/` |
| Regras | regras/{pacote} | parâmetros e vigência | admin | `scripts/sementes/regras.ts` · `packages/motor/src/pacote.ts` |
| Convenções | convencoes/{id} | ajustes revisados de convenção coletiva | admin | `telas/admin.ts` |
| Feriados | feriados/{cidade_ano} | feriados nacionais, estaduais, municipais | admin | `scripts/sementes/feriados.ts` |
| Assinaturas | assinaturas/{org} | status da empresa (teste, ativa, atrasada, suspensa, cancelada, isenta), plano, entrouEm, testeAte, desconto (percentual, ate, motivo), historico[] de status (de, para, quando, quem, origem admin/asaas/sistema, motivo), asaas{} (Etapa 8). O status vai para `assinatura.status` de cada loja (atrasada e isenta = ativa). Ninguém lê pelo navegador | servidor | `functions/src/assinaturas.ts` · `functions/src/precos.json` · `functions/src/admin.ts` |
| Recuperação do admin | admins/{uid} | hash dos 10 códigos de recuperação das duas etapas (e quando cada um foi usado; nunca o código), geradosEm, tentativas (falhas e desde: 5 erradas seguram por 1 h), historico[] (gerou-codigos, usou-codigo, script com motivo). Ninguém lê pelo navegador | servidor (e o script) | `functions/src/recuperacao.ts` · `scripts/admin-recuperar.ts` · `apps/web/src/telas/admin-seguranca.ts` |
| Eventos de pagamento | webhookEvents/{id} | eventos do Asaas processados | servidor | `functions/src/asaas.ts` (fase 2) |

`{semana}` = data da segunda-feira em ISO (`2026-12-14`). Os tipos de cada caixa ficam em `packages/tipos/src/index.ts`. Se criar ou mudar uma caixa, **atualize esta tabela e os tipos no mesmo commit**.

## Regras de trabalho (validadas por advogado trabalhista em 16/12/2026)
| Parâmetro | 16/12/2026 a 15/12/2027 | A partir de 16/12/2027 |
|---|---|---|
| Limite semanal | 42h | 40h |
| Limite diário em 5x2 | até 8h24 | 8h |
| Divisor do salário-hora | 210 | 200 |
| Folgas por semana | 2 | 2 |
| Dias seguidos (máx.) | 6, contando a semana anterior | 6 |
| Descanso entre jornadas | 11h / 35h (1 folga) / 59h (2 folgas) | igual |
| Domingo no comércio | folga em 1 a cada 3 semanas | igual |
| Domingo para mulheres | quinzenal (sexo não informado = regra mais protetora) | igual |
| Pausas (CLT art. 71) | 15 min acima de 4h; 1h a 2h acima de 6h | igual |

Esses valores vivem na caixa **Regras** (pacotes com vigência), nunca fixos no código. Cada semana publicada guarda a versão do pacote usada.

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

## Visual
Manter a identidade do legado: cores `--pine #063729`, `--pine2 #0E4636`, `--lime #8EEB5B`, `--off #DDF8CB`, `--bg #F6F8F6`, `--line #DDE5E0`, `--warn #FFE6D1`, `--warnInk #5E2503`; fontes Plus Jakarta Sans (texto) e Urbanist 800 (títulos); logo de barras do legado.

## Andamento
**Etapa 7 — painel do admin da plataforma (fechada em 17/12/2026, tag `etapa-7`; publicada só no escalafacil-dev).** Relatório em `docs/etapa-7/relatorio.md`.
- Painel em `#/admin`: visão geral, empresas (busca e filtro), ficha (lojas e faixas, dono, uso em 8 semanas, linha do tempo) com ações (sempre com motivo e auditoria) e saúde (erros das funções em 24 h e 7 dias, pelo Cloud Monitoring). Só números: o admin não vê nome, CPF nem escala de funcionário.
- Situação da empresa em `assinaturas/{org}`, espelhada nas lojas. Preços em `functions/src/precos.json` (valores de exemplo). `functions/src/asaas.ts` é o lugar da Etapa 8.
- Duas etapas obrigatórias para o admin (aplicativo autenticador, TOTP), com 10 códigos de recuperação (página Segurança e "Perdi o celular" no login; sem códigos, `npm run admin:recuperar -w scripts`). O dev já está no Firebase Authentication com Identity Platform e TOTP ligado. **Antes do prod:** fazer o mesmo lá (não tem volta) e, depois de entrar, gerar os códigos.
- Emulador: `npm run semente:admin -w scripts` cria `admin@piloto.test` e 6 empresas de exemplo. No emulador as duas etapas são dispensadas (ele não faz TOTP).

**Etapa 6 — preparar o piloto nas 7 lojas (fechada em 17/12/2026, tag `etapa-6`; publicada no escalafacil-prod em 17/12/2026, sem sementes nem empresas; admin: o Jezuis).** Documentos em `docs/piloto/`.
- Plano, checklists, guias com prints, roteiro dos vídeos, feedback e a planilha modelo (`npm run modelo:importacao -w apps/web`).
- Acompanhamento semanal (só leitura): `npm run acompanhamento -w scripts -- --destino dev|prod --org X`.
- Produção: `scripts/producao/` (preparar, deploy, conferir). Testados no dev; o prod exige `--confirmo-producao` (e o deploy, a main com tag). `sementes/carregar.ts` e `admin.ts` também.
- Alertas de erro (e-mail) e backups ligados no dev; orçamentos de custo já existiam (dev R$ 50, prod R$ 200).
- Loja nova recebe os feriados `nacional_`, `{uf}_` e `{cidadeId}_` do ano e do seguinte, quando existem.

**Etapa 5 — PDF da escala e envio por WhatsApp (fechada em 17/12/2026, tag `etapa-5`; publicada só no escalafacil-dev).** Relatório em `docs/etapa-5/relatorio.md`.
- PDF da loja e individual gerados no servidor só da publicação (que guarda a "folha"); versão antiga marcada "substituída"; loja suspensa não gera. Download só por link assinado (15 min no app, 24 h no WhatsApp).
- Enviar: no celular, compartilhamento do aparelho com o arquivo; no computador, WhatsApp Web com o link. Tudo atrás de `Enviador` (`apps/web/src/envio/`). Cada envio fica na caixa Envios (feito pelo app, não "entregue").
- Celular do funcionário saiu do cadastro e foi para Documentos (só dono e gerente).
- Antes do prod: criar o segredo `CHAVE_LINKS_PDF` lá e mover `telefone` de colaboradores para documentos, se houver.

**Etapa 4 — app completo para o piloto (fechada em 17/12/2026, tag `etapa-4`).**
O que entrou:
- App web com todas as telas: Escala (grade por setor, Escaleto, montar, corrigir com antes e depois, publicar, reabrir), Equipe (cadastro, CPF à parte, importação CSV/XLSX), Loja (horários, turnos, setores e mínimos, feriados), Empresa (pessoas e acessos por convite, lojas, modo de equipe, grupos), Coberturas, Férias, Histórico e Painel do dono. Mobile first.
- Semana publicada guarda o retrato da configuração e não muda mais. Reabrir mantém os horários guardados; atualizar para os de hoje é um botão à parte, com prévia.
- O servidor recusa publicar acima do limite semanal ou diário, com intervalo abaixo do mínimo da lei ou sem as 11h entre jornadas.
- Coberturas: pedir, aprovar, recusar e cancelar com motivo. Quem vem cobrir conta no mínimo do setor da loja de destino.
- Férias por período, valendo em todas as semanas que ele toca.
- Mudanças recusadas por conflito ou sem internet ficam guardadas no aparelho e aparecem ao lado da versão do banco.
- Montar e refazer rodam o motor num Web Worker (`apps/web/src/escala/montagem.ts`), com "Montando a escala...", e a tela junta as gravações num desenho só. Medições em `docs/etapa-4/desempenho.md`.
- Semente do piloto (7 lojas, 300 pessoas, 15 logins): `npm run semente:piloto -w scripts` no emulador (senha `emulador123`) e `npm run semente:piloto:dev -w scripts` no escalafacil-dev, que regrava só a empresa `piloto` e sorteia uma senha por conta, mostrada só na tela.

Pendente:
- **Férias, art. 134 da CLT:** aguardando o advogado (dúvidas 5.8, 5.9 e 5.10 em `docs/revisao-advogado.md`). Hoje o sistema não confere o início perto de feriado ou descanso (§ 3º) nem a quantidade e o tamanho dos períodos (§ 1º), e conta os dias de férias da semana da volta como dias de trabalho.
- **Feriados de PE e das 2 cidades do piloto (Caruaru e Gravatá):** as sementes só têm os nacionais de 2026 e 2027. Faltam os estaduais e os municipais em `scripts/sementes/feriados.ts`.
- **Avisos de cobertura:** desde a Etapa 5 têm o botão de enviar pelo WhatsApp do próprio aparelho. Envio automático (API oficial ou e-mail) ainda não: o provedor de WhatsApp está em decisão.
- No aparelho lento simulado, "Refazer" na maior loja leva 3,9 s até a tela ficar pronta, mas sem congelar (maior travamento: 0,17 s).
