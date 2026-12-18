# Checklist de produção (escalafacil-prod)

**Nada disto foi feito no prod.** Tudo foi testado no escalafacil-dev, e o prod só é tocado depois do seu "pode publicar".

Os scripts recusam o prod sem `--confirmo-producao`. O deploy também recusa se não estiver na `main`, num commit com tag e sem mudanças pendentes.

Comandos rodados na pasta do projeto, no Git Bash.

## 0. Antes (uma vez, você)

| | Passo | Tempo |
|---|---|---|
| ☑ | Login no Firebase e no Google Cloud com a conta dona do projeto (feito em 17/12/2026): `firebase login` e `gcloud auth login` (e `gcloud auth application-default login`, usado pelos scripts de sementes e de admin) | 5 min |
| ☐ | No console do Firebase do **escalafacil-prod**, conferir: plano **Blaze**; **Firestore** `(default)` em `southamerica-east1`; **Storage** criado; **Authentication** com e-mail e senha ligado e modelos de e-mail em português | 10 min |
| ☐ | Ter em mãos o e-mail que recebe os alertas. A conta de faturamento é a do próprio projeto, e o prod já tem orçamentos de R$ 200 ("Firebase Project escalafacil-prod-83fed" e "PROD_ESCALA"), que o script reaproveita | 1 min |

## 1. Preparar o projeto (backups, chave do PDF, alertas)

```
ALERTA_EMAIL=voce@exemplo.com bash scripts/producao/preparar.sh prod --confirmo-producao
```

O que ele faz (pode rodar de novo, sem duplicar nada):
- **Chave dos links do PDF** (`CHAVE_LINKS_PDF`) no Secret Manager, sorteada e nunca mostrada.
- **Backups agendados do Firestore:** um diário, que guarda 7 dias, e um semanal no domingo, que guarda 14 semanas.
- **Alerta de erro:** e-mail quando uma função do servidor registra erro, no máximo 1 a cada 30 minutos.
- **Alerta de custo:** e-mail em 50%, 90% e 100% do orçamento do mês. Se o projeto já tiver um orçamento (como o prod tem), ele não cria outro, para não chegarem avisos repetidos. Para criar com outro valor num projeto sem orçamento: `ORCAMENTO=...`.

Testado no dev em 17/12/2026: chave, backups, canal de e-mail e alerta de erro criados, e o orçamento que já existia foi reconhecido; rodar de novo não duplicou nada. O alerta de erro foi testado com uma linha de erro de teste no log, e o e-mail chegou.

**Para testar o alerta de erro no prod:** espere uns 10 minutos depois de criá-lo. No dev, a linha gravada 2 minutos depois da criação não gerou e-mail; a gravada 12 minutos depois gerou, em poucos minutos. O aviso se fecha sozinho em 24 h.

Opcional: recuperação de qualquer momento dos últimos 7 dias (PITR), com custo pequeno a mais:
`gcloud firestore databases update --database="(default)" --enable-pitr --project escalafacil-prod-83fed`

## 2. Regras e feriados (sementes)

```
cd scripts && node sementes/carregar.ts --destino prod --confirmo-producao
```
Grava os pacotes de regras (42h até 15/12/2027 e 40h depois) e as listas de feriados. **Antes, acrescente os feriados de PE, Caruaru e Gravatá** em `scripts/sementes/feriados.ts` (ids `pe_2027`, `caruaru_2027`, `gravatá_2027`: o id da cidade vai em minúsculas e **com acento**, como a tela manda; `gravata_2027` não chega à loja). PE e Gravatá de 2027 já estão lá desde o PR dos feriados de 18/12 (`feriados-pe-gravata-2027`). A loja criada depois disso já nasce com eles.

## 3. Publicar (regras do banco, índices, Storage, funções e site)

```
git checkout main            # já com o merge da etapa e a tag
bash scripts/producao/deploy.sh prod --confirmo-producao
```
O script:
1. confere que está na `main`, num commit com tag e sem mudanças pendentes;
2. roda a bateria completa (tipos, lint e todos os testes, inclusive as regras do banco no emulador);
3. publica: regras e **índices** do Firestore (`firestore.indexes.json`), regras do Storage, funções e site;
4. confere o site no ar (`conferir.sh`).

**Primeira publicação num projeto novo (aconteceu no prod em 17/12/2026):**
- Antes do deploy, crie a regra que apaga imagens antigas das funções (sem ela, o deploy termina com erro):
  `firebase functions:artifacts:setpolicy --project <projeto> --location southamerica-east1 --days 1 --force`
- Na 1ª vez, parte das funções pode falhar (permissão do Eventarc ainda se espalhando, erro 409 do depósito interno, builds sem log). Espere uns 5 minutos e rode o deploy de novo: as que subiram são só atualizadas.
- Se parar em "Loading and analyzing source code" com "fetch failed", é passageiro no computador: rode de novo.

Depois, no console, em Firestore > Índices, espere todos ficarem "Ativado". Leva alguns minutos.

Testado no dev (`deploy.sh dev`): 352 testes passaram, a publicação deu certo e a conferência também.

## 4. Admin da plataforma (você)

```
cd scripts && node admin.ts --destino prod --confirmo-producao --email voce@exemplo.com
```
Se a conta não existir, ele cria e mostra um link para você criar a senha (**vale 1 hora**). Saia e entre de novo no app para o papel de admin valer.

## 5. Conferir

```
bash scripts/producao/conferir.sh prod --confirmo-producao
```
Confere, sem mudar nada:
- o site abre;
- a configuração aponta para o projeto certo;
- os cabeçalhos de segurança estão lá;
- o link de PDF falso é recusado (isso prova que a função e a chave estão certas);
- os backups estão agendados.

## 6. Domínio (opcional, mas recomendado antes de mostrar aos gerentes)

| | Passo |
|---|---|
| ☐ | Console > Hosting > **Adicionar domínio personalizado** (ex.: `app.seudominio.com.br`) |
| ☐ | Criar no seu provedor de DNS os registros que o console mostrar (TXT de verificação e A/AAAA ou CNAME) |
| ☐ | Esperar o certificado (de minutos até 24 h) |
| ☐ | Authentication > Configurações > **Domínios autorizados**: acrescentar o domínio |
| ☐ | Testar no domínio: entrar, abrir uma semana, baixar e enviar um PDF |

Os links de PDF usam o endereço em que a pessoa está, então funcionam no domínio sem mudar código.

## 7. Empresa do piloto

| | Passo | Quem |
|---|---|---|
| ☐ | Tela **Admin** > Cadastrar empresa (nome, CNPJ raiz, primeira loja, dono): o dono recebe por e-mail o link de criar a senha e, ao entrar, aceita o convite | Você e o dono |
| ☐ | Empresa > Lojas: cadastrar as outras lojas | Você ou o dono |
| ☐ | Em cada loja, tela **Loja**: horários, turnos, setores, mínimos e feriados | Você com o supervisor |
| ☐ | Empresa > Modo de equipe (sugestão: independentes) | Dono |
| ☐ | Empresa > Pessoas e acessos: convidar supervisores e gerentes (o link de senha vai para o e-mail de cada um e vale 1 hora; cada um aceita o convite ao entrar) | O dono |
| ☐ | Equipe > Importar planilha, em cada loja | Gerente |

## Se der errado

| Situação | O que fazer |
|---|---|
| Site novo com problema | Console > Hosting > histórico de versões > **Reverter** para a anterior (1 clique) |
| Função com problema | Volte para a tag anterior (`git checkout etapa-N`) e rode `deploy.sh prod --confirmo-producao` de novo |
| Dado apagado ou estragado | Restaurar um backup num banco novo: `gcloud firestore backups list --project escalafacil-prod-83fed`, depois `gcloud firestore databases restore --source-backup=<backup> --destination-database=restaurado --project escalafacil-prod-83fed`. Confira e copie o que precisar |
| Chave do PDF vazou | Crie uma versão nova em Secret Manager > CHAVE_LINKS_PDF e publique as funções de novo. Os links antigos param de abrir |

## Tempo total

Do "pode publicar" até o sistema pronto para cadastrar a empresa: **cerca de 1 hora** (passos 0 a 5), mais o domínio, se quiser (o DNS pode levar até 24 h).
