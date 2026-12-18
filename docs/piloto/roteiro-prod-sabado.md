# Roteiro do prod: sábado, 19/12/2026, à noite

Tudo aqui mexe no **escalafacil-prod** (`escalafacil-prod-83fed`). Nada foi feito ainda: este roteiro só foi escrito e conferido por leitura em 18/12/2026 (ver "Pré-conferência" no fim).

**Como ler:**
- **Quem:** 🔑 **Jezuis** = só você pode fazer (login, console do Firebase, senha, celular com o autenticador, aceitar termos). 🤖 **Claude, com o seu ok** = um comando que o Claude roda depois que você disser "pode" naquele passo. Nenhum passo começa sem o seu ok.
- **Volta:** ✅ desfaz fácil · ⚠️ desfaz em parte ou com trabalho · ❌ não tem volta.
- Comandos no **Git Bash**, na pasta do projeto (`C:\Users\jezui\Documents\escalafacil`), na `main` atualizada.
- Se um passo der errado, **pare** e veja "Se der errado" no fim. Não pule para o próximo.

**Tempo:** cerca de 1h30 (o deploy sozinho leva uns 20 a 30 minutos, porque roda a bateria completa antes).

## Resumo

| # | Passo | Quem | Volta |
|---|---|---|---|
| 0 | Antes: logins, `main` com os feriados e resposta do contador | 🔑 Jezuis | — |
| 1 | Backup do dia pronto | 🤖 Claude (leitura) | — (não muda nada) |
| 2 | Remover a empresa de teste `GC7ZeESW1nDIcEdTYLil` (simulação, depois `--aplicar`) | 🤖 Claude, com o seu ok | ❌ |
| 3 | Identity Platform e duas etapas (TOTP) | 🔑 Jezuis (Identity Platform) · 🤖 Claude (TOTP) | ❌ / ✅ |
| 4 | Auth: desligar o cadastro livre, tirar `localhost`, senha mínima de 10 | 🔑 Jezuis no console, ou 🤖 Claude | ✅ |
| 5 | Nome público "EscalaFácil", nome do remetente e e-mail de suporte | 🔑 Jezuis | ✅ |
| 6 | Semente de regras e feriados | 🤖 Claude, com o seu ok | ✅ |
| 7 | Tag `etapa-7.1` e `deploy.sh prod` | 🔑 Jezuis manda · 🤖 Claude roda | ⚠️ |
| 8 | TOTP do admin e códigos de recuperação | 🔑 Jezuis | ✅ |
| 9 | Proteção contra exclusão do banco | 🤖 Claude, com o seu ok | ✅ |
| 10 | Atualizar o `docs/estado-atual.md` | 🤖 Claude | ✅ |

---

## 0. Antes de começar · 🔑 Jezuis

1. **Logins** (só você digita senha). Se algum comando abaixo disser que o login venceu:
   ```
   firebase login --reauth
   gcloud auth login
   gcloud auth application-default login
   ```
   Conferir: `firebase login:list` e `gcloud auth list` mostram a sua conta como ativa.
2. **Juntar o PR dos feriados** (`feriados-pe-gravata-2027`) no GitHub, com "Create a merge commit". Depois:
   ```
   git checkout main && git pull --ff-only
   grep -c "gravatá_2027" scripts/sementes/feriados.ts
   ```
   Conferir: o `grep` dá pelo menos 1. Sem isso, o passo 6 grava só os nacionais.
3. **Festa de Reis:** se o contador já respondeu (11/01 ou 15/01), o Claude abre um PR curto que descomenta a linha certa em `scripts/sementes/feriados.ts`, e você junta antes do passo 6. Se não respondeu, siga: a loja nasce sem o Reis, e ele entra depois à mão, na tela **Loja**, antes de montar a semana de 11/01/2027 (prazo: quarta, 06/01).
4. Tenha à mão: o celular com o aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou outro) e o gerenciador de senhas, para os códigos de recuperação.

## 1. Backup do dia · 🤖 Claude (só leitura) · Volta: não muda nada

O prod faz backup sozinho todo dia, por volta das **08h50 de Brasília** (11h50 UTC), e guarda 7 dias. O de sábado já deve estar pronto à noite.

```
gcloud firestore backups list --project escalafacil-prod-83fed
```
**Conferir:** uma linha com `STATE READY` e `SNAPSHOT_TIME` de `2026-12-19`. Anote o nome dela (o código longo): é o ponto de volta se o passo 2 der errado.
**Se não houver o de 19/12:** pare. Não siga para o passo 2 sem um backup do dia.

## 2. Remover a empresa de teste · 🤖 Claude, com o seu ok · Volta: ❌

Empresa `GC7ZeESW1nDIcEdTYLil`, "Supermercado Santana", loja "Santana Centro" (Gravatá). **Não confundir** com a loja real do piloto, "Supermercado Santana Loja 1", que será criada no domingo.

**2a. Simulação (só lê):**
```
cd scripts && node manutencao/remover-empresa.ts --destino prod --org GC7ZeESW1nDIcEdTYLil
```
**Conferir** que bate com a leitura de 18/12: 55 documentos (1 empresa, 4 de auditoria, 1 loja, 46 colaboradores, 1 configuração, 2 membros), 0 em `assinaturas`, 0 links de PDF, 0 arquivos no Storage e **2 contas do Auth** (dono e gerente). Se o número for outro, pare e olhe antes.

**2b. Apagar (só com o seu "pode apagar"):**
```
node manutencao/remover-empresa.ts --destino prod --org GC7ZeESW1nDIcEdTYLil --aplicar --confirmo-producao --confirmo-id GC7ZeESW1nDIcEdTYLil
```
**Conferir:**
- rodar de novo **sem** `--org` (`node manutencao/remover-empresa.ts --destino prod`): a lista de empresas sai vazia;
- no console, Authentication → Usuários: sobra **só a conta do admin** (a sua).

**Atenção:** as 2 contas do Auth (dono e gerente da empresa de teste) são apagadas junto. Se esses e-mails forem os mesmos do dono e do gerente reais do piloto, eles recebem convite novo no domingo e criam a senha de novo; a senha antiga deixa de existir.
**Sem volta:** o backup do passo 1 restaura os documentos num banco à parte (ver "Se der errado"), mas as contas do Auth não voltam.

## 3. Identity Platform e duas etapas (TOTP)

**3a. Identity Platform · 🔑 Jezuis · Volta: ❌**
Console do Firebase → projeto **escalafacil-prod** → **Authentication** → **Configurações** → botão para fazer o upgrade para o **Firebase Authentication com Identity Platform** → confirmar.
Continua grátis até 50 mil usuários ativos por mês (o mesmo do dev).
**Conferir** (🤖 Claude, só leitura): o tipo do Auth passa de `FIREBASE_AUTH` para `IDENTITY_PLATFORM`:
```
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: escalafacil-prod-83fed" \
  "https://identitytoolkit.googleapis.com/admin/v2/projects/escalafacil-prod-83fed/config" | grep -o '"subtype": *"[A-Z_]*"'
```

**3b. TOTP ligado, igual ao dev · 🤖 Claude, com o seu ok · Volta: ✅**
O console não tem botão para o TOTP; é pela API (o dev está assim: `adjacentIntervals: 5`).
```
curl -s -X PATCH "https://identitytoolkit.googleapis.com/admin/v2/projects/escalafacil-prod-83fed/config?updateMask=mfa" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: escalafacil-prod-83fed" \
  -H "Content-Type: application/json" \
  -d '{"mfa":{"state":"ENABLED","providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":5}}]}}'
```
**Conferir:** a resposta traz `"mfa"` com `"state": "ENABLED"` e o `totpProviderConfig` com `adjacentIntervals: 5`. Volta: o mesmo comando com `DISABLED` (mas o painel do admin para de abrir).

## 4. Auth: cadastro livre, `localhost` e senha mínima · Volta: ✅

Pode ser no console (🔑 Jezuis) ou pela API (🤖 Claude, com o seu ok). Os três só aparecem depois do 3a.

| O quê | No console (Authentication → Configurações) | Pela API (`PATCH .../config?updateMask=...`) |
|---|---|---|
| **Desligar o cadastro livre** (achado 6.1) | **Ações do usuário** → desmarcar "Ativar criação (inscrição)". Sugestão: desmarcar também "Ativar exclusão" | `updateMask=client.permissions` com `{"client":{"permissions":{"disabledUserSignup":true,"disabledUserDeletion":true}}}` |
| **Tirar `localhost`** (achado 6.8) | **Domínios autorizados** → `localhost` → excluir. Ficam `escalafacil-prod-83fed.firebaseapp.com` e `escalafacil-prod-83fed.web.app` | `updateMask=authorizedDomains` com `{"authorizedDomains":["escalafacil-prod-83fed.firebaseapp.com","escalafacil-prod-83fed.web.app"]}` |
| **Senha mínima de 10** (achado 6.10) | **Política de senha** → exigir na criação e na troca de senha, mínimo **10** caracteres, sem obrigar quem já tem conta a trocar ao entrar | `updateMask=passwordPolicyConfig` com `{"passwordPolicyConfig":{"passwordPolicyEnforcementState":"ENFORCE","forceUpgradeOnSignin":false,"passwordPolicyVersions":[{"customStrengthOptions":{"minPasswordLength":10}}]}}` |

**Conferir** (🤖 Claude, só leitura, o mesmo `curl` do 3a sem o `grep`): `client.permissions.disabledUserSignup: true`, `authorizedDomains` com 2 domínios, `passwordPolicyConfig` com `minPasswordLength: 10`.

**Senha mínima testada no dev (18/12/2026):** com a mesma política, o link do convite recusou uma senha de 9 caracteres ("Requisitos de senha em falta: A senha precisa ter pelo menos 10 caracteres") e aceitou uma de 10 ("Senha alterada"); a conta ficou com o e-mail confirmado. Prints em `docs/teste-dev-18-12/prints/senha-*.png`. Mesmo assim, no domingo, confira o primeiro convite (o do dono). Diga aos gerentes: "senha com pelo menos 10 letras ou números".

## 5. Nome público, remetente e e-mail de suporte · 🔑 Jezuis · Volta: ✅

**Feito em 18/12/2026.** No prod a seção "Configurações públicas" só apareceu depois de criar a marca no Google Cloud (o app da Web sozinho não bastou):
- Firebase → Configurações do projeto → Geral: app da Web **"EscalaFácil web"** registrado, sem Hosting (o site não mudou);
- Google Cloud → **Google Auth Platform → Branding**: nome do app **EscalaFácil**, público externo, em modo de teste, sem escopos, sem publicar nem pedir verificação; e-mail de suporte do usuário: o Gmail do Jezuis (o Google só aceita o da conta logada ou um Grupo do Google); contato do desenvolvedor: **suporteescalafacil5x2@gmail.com**;
- Firebase → Configurações do projeto → Geral → Configurações públicas: "Nome exibido ao público" ficou **EscalaFácil**.

1. **Nome público:** o "Nome exibido ao público" é o que entra no assunto do e-mail (`%APP_NAME%`); no dev aparecia `project-…` antes da troca.
2. **E-mail de suporte:** o do suporte para quem usa o app é **suporteescalafacil5x2@gmail.com** (guias e mensagens). O campo do Google fica com o Gmail do Jezuis.
3. **Nome do remetente:** Authentication → **Modelos** → "Redefinição de senha" → editar → "Nome do remetente": **EscalaFácil**. No dev a edição está **travada** pelo Firebase ("As atualizações de modelos de e-mail não estão disponíveis para este projeto"); no prod deve acontecer o mesmo. Se travar, siga: o convite chega com o remetente padrão e cai no spam (pendência 2 do estado; os guias já avisam).

**Conferir:** o assunto do primeiro convite de domingo diz "EscalaFácil" e não `project-…`.

## 6. Semente de regras e feriados · 🤖 Claude, com o seu ok · Volta: ✅

Só depois do passo 0.2 (a `main` com `pe_2027` e `gravatá_2027`).
```
cd scripts && node sementes/carregar.ts --destino prod --confirmo-producao
```
**Conferir:**
- a saída diz `2 pacotes de regras, 4 listas de feriados`;
- leitura do banco: `regras` com `2026-12-42h` e `2026-12-40h`; `feriados` com `nacional_2026`, `nacional_2027`, `pe_2027` e `gravatá_2027` (com acento).

**Volta:** rodar de novo regrava (é seguro repetir). **Importante:** a loja copia os feriados **só quando é criada**. As 2 lojas do piloto, criadas no domingo, já nascem com eles. O que mudar na semente depois disso entra à mão na tela **Loja**.

## 7. Tag `etapa-7.1` e deploy · 🔑 Jezuis manda · 🤖 Claude roda · Volta: ⚠️

Só depois dos passos 3 e 4 (o painel do admin exige as duas etapas). A tag é nova; a `etapa-7` não se move.
```
git checkout main && git pull --ff-only && git status --short
git tag -a etapa-7.1 -m "Etapa 7.1: auditoria antes do prod, feriados de PE e Gravatá"
git push origin etapa-7.1
bash scripts/producao/deploy.sh prod --confirmo-producao
```
O `deploy.sh` recusa se não estiver na `main`, num commit com tag e sem mudanças; roda a bateria completa; publica regras e índices do banco, regras do Storage, funções e site; e no fim roda o `conferir.sh`.

**Conferir:**
- o `conferir.sh` termina sem nenhuma linha "FALHOU" (a última é um "ok" com o nome do projeto);
- `gcloud functions list --project escalafacil-prod-83fed` mostra **33** funções `ACTIVE` (hoje são 23; entram `adminAcao`, `adminCodigos`, `adminEmpresas`, `adminFicha`, `adminSaude`, `adminVisaoGeral`, `recuperarDuasEtapas`, `aceitarConvite`, `recusarConvite` e `disponiveisParaCobrir`);
- Console → Hosting: a versão no ar tem a mensagem `EscalaFácil etapa-7.1`;
- Console → Firestore → Índices: todos "Ativado" (leva uns minutos).

**Se der erro no deploy:** "fetch failed" em "Loading and analyzing source code" ou erro 409 numa função: espere 5 minutos e rode o `deploy.sh` de novo (as que subiram só são atualizadas).
**Volta:** o site volta em 1 clique (Hosting → histórico → Reverter para a `visual-1`). Funções e regras voltam publicando a tag que está no ar hoje: `git checkout visual-1` e `firebase deploy --project escalafacil-prod-83fed --only firestore,storage,functions` (as 10 funções novas continuam lá até serem apagadas à mão, e o painel do admin para). A tag `etapa-7.1` não se apaga.

## 8. TOTP do admin e códigos de recuperação · 🔑 Jezuis · Volta: ✅

1. No navegador, abra `https://escalafacil-prod-83fed.web.app/#/admin` e entre com a conta de admin (você digita a senha).
2. O app mostra a tela de **ativar as duas etapas**: leia o QR code com o aplicativo autenticador do celular e digite o código de 6 números.
3. **Saia e entre de novo**: agora ele pede senha e o código.
4. Abra **Segurança** → **Gerar códigos de recuperação** → guarde os 10 no gerenciador de senhas, **fora** do celular do autenticador.

**Conferir:** o painel abre e mostra **0 empresas** (a de teste saiu no passo 2); 🤖 Claude confere por leitura que existe o documento `admins/{seu uid}` (só os códigos embaralhados, nunca os códigos).
**Volta:** perdeu o celular e os códigos? `npm run admin:recuperar -w scripts` tira as duas etapas da sua conta para cadastrar de novo.

## 9. Proteção contra exclusão do banco · 🤖 Claude, com o seu ok · Volta: ✅

```
gcloud firestore databases update --database="(default)" --delete-protection --project escalafacil-prod-83fed
```
**Conferir:**
```
gcloud firestore databases describe --database="(default)" --project escalafacil-prod-83fed --format="value(deleteProtectionState)"
```
dá `DELETE_PROTECTION_ENABLED`. **Volta:** `--no-delete-protection`.
Opcional (custo pequeno, tem volta): recuperação de qualquer momento dos últimos 7 dias, `--enable-pitr` no mesmo comando.

## 10. Atualizar o estado · 🤖 Claude · Volta: ✅

Rodar `/salvar-contexto` numa branch nova: o prod em `etapa-7.1`; Identity Platform, TOTP e Auth fechados; empresa de teste removida; sementes com PE e Gravatá; proteção contra exclusão; o que travou (remetente, e-mail de suporte, Festa de Reis). PR para você juntar.

---

## Se der errado

| Situação | O que fazer |
|---|---|
| Apagou o que não devia (passo 2) | Restaurar o backup do passo 1 num banco à parte: `gcloud firestore databases restore --source-backup=projects/escalafacil-prod-83fed/locations/southamerica-east1/backups/<nome> --destination-database=restaurado --project escalafacil-prod-83fed`, conferir e copiar o que precisar. As contas do Auth não voltam: convite de novo. |
| Site novo com problema | Console → Hosting → histórico de versões → **Reverter** |
| Função com problema | Ver a "Volta" do passo 7 |
| Admin não entra no painel | Conferir os passos 3a e 3b; sem saída, `npm run admin:recuperar -w scripts` |
| Convite de domingo não aceita a senha | Desligar a política de senha (passo 4) e avisar o Claude |

---

## Pré-conferência no prod (18/12/2026, só leitura)

Feita pelo Claude, sem mudar nada no prod.

| O quê | Está assim hoje | O roteiro espera | Situação |
|---|---|---|---|
| Backups | 2 diários prontos (17/12 e 18/12, ~11h45 UTC, guardam 7 dias); agendas diária e semanal (domingo, 98 dias) | Backup de 19/12 pronto antes do passo 2 | ok. O semanal ainda não rodou nenhuma vez (o primeiro é no domingo, 20/12) |
| Banco | `southamerica-east1`, proteção contra exclusão **desligada**, PITR desligado | Proteção ligada no passo 9 | esperado (6.9) |
| Auth: tipo e duas etapas | `FIREBASE_AUTH` (sem Identity Platform), `mfa: DISABLED` | Identity Platform e TOTP no passo 3 | esperado (6.7) |
| Auth: cadastro livre | **ligado** (`client.permissions` vazio) | Desligado no passo 4 | esperado (6.1) |
| Auth: domínios | `localhost`, `…prod-83fed.firebaseapp.com`, `…prod-83fed.web.app` | Sem `localhost` | esperado (6.8) |
| Auth: política de senha | nenhuma (padrão: 6 caracteres) | Mínimo de 10 | esperado (6.10) |
| Auth: modelos de e-mail | idioma padrão `en`; remetente `noreply`, sem nome; assunto padrão com `%APP_NAME%` | Nome "EscalaFácil" | ver surpresa 2 |
| Nome público e e-mail de suporte | **não deu para ler** (a API que mostra exige ligar uma API nova no projeto, e isso seria uma mudança) | "EscalaFácil" e um e-mail de suporte | conferir no console no passo 5 |
| Funções | **23**, todas `ACTIVE`, de 17/12 16:23 UTC | 33 depois do deploy | ver surpresa 1 |
| Site | no ar a versão `EscalaFácil visual-1` (17/12 16:24 UTC); antes, `etapa-6` | `etapa-7.1` | esperado |
| Dados | `orgs`: 1 (a de teste); `regras` 0; `feriados` 0; `convencoes` 0; `assinaturas` 0; `admins` 0 | Empresa de teste fora; sementes gravadas | esperado (6.6) |
| Simulação do `remover-empresa` | 55 documentos, 0 arquivos, 0 links de PDF, 2 contas (dono e gerente) | igual | igual à simulação de 18/12 |

**Surpresas:**
1. **Faltam 10 funções, não 7.** A frente 6 listou as 7 do admin; também entram `aceitarConvite`, `recusarConvite` (convite pendente, PR #14) e `disponiveisParaCobrir` (PR #17). Até o deploy, um convite feito no prod seria do jeito antigo, sem aceite: **não convidar ninguém no prod antes do passo 7.**
2. **Idioma padrão do Auth é inglês** nos dois projetos. Não atrapalha: o servidor manda o convite com `pt-BR` e o app pede `pt` no "Esqueci a senha". Só um e-mail mandado pelo console sairia em inglês.
3. **As contas do Auth da empresa de teste são apagadas junto** no passo 2 (dono e gerente). Se forem os e-mails reais do piloto, eles recebem convite novo no domingo.
4. **O backup semanal ainda não existe**; no sábado só há os diários, que vencem em 7 dias: o de 19/12 some em 26/12. Se depois do passo 2 aparecer algo que precise dele, é até essa data.
5. ~~A senha mínima de 10 nunca foi testada~~ **Testada no dev em 18/12/2026:** 9 caracteres recusados e 10 aceitos na página do convite (ver o passo 4).
