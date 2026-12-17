#!/usr/bin/env bash
# Prepara um projeto Firebase para receber clientes. Pode rodar de novo: o que já existe fica como está.
#   1. Chave dos links do PDF (CHAVE_LINKS_PDF) no Secret Manager, sorteada e nunca mostrada.
#   2. Backups do Firestore: diário (guarda 7 dias) e semanal, no domingo (guarda 14 semanas).
#   3. Alertas (precisa do gcloud com login: gcloud auth login):
#      - erro nas funções do servidor: e-mail na hora (no máximo 1 a cada 30 min);
#      - custo: e-mail em 50%, 90% e 100% do orçamento do mês.
# Variáveis (não ficam no git): ALERTA_EMAIL; ORCAMENTO (padrão 100, na moeda da conta);
# CONTA_FATURAMENTO (opcional: sem ela, usa a conta ligada ao projeto).
# Uso: ALERTA_EMAIL=... ORCAMENTO=... bash scripts/producao/preparar.sh dev|prod [--confirmo-producao]
set -euo pipefail
source "$(dirname "$0")/comum.sh"
escolher_projeto "$@"
echo "Projeto: $PROJETO"

passo "1. Chave dos links do PDF"
if firebase functions:secrets:get CHAVE_LINKS_PDF --project "$PROJETO" >/dev/null 2>&1; then
  ok "já existe (não foi trocada: links já enviados continuam valendo)"
else
  arquivo=$(mktemp)
  trap 'rm -f "$arquivo"' EXIT
  node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" > "$arquivo"
  firebase functions:secrets:set CHAVE_LINKS_PDF --project "$PROJETO" --data-file "$arquivo" --non-interactive >/dev/null
  rm -f "$arquivo"
  ok "criada, com valor sorteado (não aparece na tela)"
fi

passo "2. Backups do Firestore"
agendados=$(firebase firestore:backups:schedules:list --project "$PROJETO" 2>&1 || true)
if echo "$agendados" | grep -qi DAILY; then ok "diário já agendado"; else
  firebase firestore:backups:schedules:create --project "$PROJETO" --recurrence DAILY --retention 7d >/dev/null
  ok "diário agendado (guarda 7 dias)"
fi
if echo "$agendados" | grep -qi WEEKLY; then ok "semanal já agendado"; else
  firebase firestore:backups:schedules:create --project "$PROJETO" --recurrence WEEKLY --day-of-week SUNDAY --retention 98d >/dev/null
  ok "semanal agendado (domingo, guarda 14 semanas)"
fi

passo "3. Alertas de erro e de custo"
if ! gcloud_logado; then
  aviso "gcloud sem login: rode 'gcloud auth login' e este script de novo para criar os alertas."
  exit 0
fi
if [ -z "${ALERTA_EMAIL:-}" ]; then
  aviso "defina ALERTA_EMAIL (para onde vão os alertas) e rode de novo."
  exit 0
fi
gcloud services enable monitoring.googleapis.com billingbudgets.googleapis.com --project "$PROJETO" >/dev/null

# API do Cloud Monitoring direto (os comandos "gcloud alpha/beta monitoring" pedem componentes extras).
TOKEN=$(gcloud auth print-access-token)
MON="https://monitoring.googleapis.com/v3/projects/$PROJETO"
api() { curl -sS -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json; charset=utf-8" -H "x-goog-user-project: $PROJETO" "$@"; }
# Lê JSON da entrada e devolve o campo "name" do primeiro item da lista que tiver o campo com o valor dado.
achar() { node -e "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const j=JSON.parse(t||'{}');if(j.error){console.error(j.error.message);process.exit(1)}const v=(j['$1']||[]).find(x=>$2);process.stdout.write(v?v.name:'')})"; }
nome_de() { node -e "let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const j=JSON.parse(t);if(!j.name){console.error(j.error?j.error.message:t);process.exit(1)}process.stdout.write(j.name)})"; }

canal=$(api "$MON/notificationChannels" | achar notificationChannels "x.type==='email'&&x.labels&&x.labels.email_address==='$ALERTA_EMAIL'")
if [ -z "$canal" ]; then
  canal=$(printf '{"type":"email","displayName":"EscalaFácil: e-mail de alerta","labels":{"email_address":"%s"}}' "$ALERTA_EMAIL"     | api -X POST "$MON/notificationChannels" --data-binary @- | nome_de)
  ok "canal de e-mail criado (o Google pode mandar um e-mail para confirmar)"
else ok "canal de e-mail já existe"; fi

nome_erro="EscalaFácil: erro nas funções do servidor"
politica=$(api "$MON/alertPolicies" | achar alertPolicies "x.displayName==='$nome_erro'")
if [ -n "$politica" ]; then
  ok "alerta de erro já existe"
else
  cat <<JSON | api -X POST "$MON/alertPolicies" --data-binary @- | nome_de >/dev/null
{
  "displayName": "$nome_erro",
  "documentation": { "content": "Uma função do EscalaFácil registrou erro. Veja https://console.cloud.google.com/errors?project=$PROJETO", "mimeType": "text/markdown" },
  "combiner": "OR",
  "conditions": [{
    "displayName": "Erro registrado por uma função",
    "conditionMatchedLog": { "filter": "severity>=ERROR AND (resource.type=\\"cloud_run_revision\\" OR resource.type=\\"cloud_function\\")" }
  }],
  "alertStrategy": { "notificationRateLimit": { "period": "1800s" }, "autoClose": "86400s" },
  "notificationChannels": ["$canal"]
}
JSON
  ok "alerta de erro criado"
fi

# Conta de faturamento: a do próprio projeto, se não for informada.
CONTA_FATURAMENTO="${CONTA_FATURAMENTO:-$(gcloud billing projects describe "$PROJETO" --format='value(billingAccountName)' | sed 's#billingAccounts/##')}"
if [ -z "${CONTA_FATURAMENTO:-}" ]; then
  aviso "defina CONTA_FATURAMENTO para criar o alerta de custo (veja: gcloud billing accounts list)."
else
  nome_custo="EscalaFácil $PROJETO"
  numero=$(gcloud projects describe "$PROJETO" --format='value(projectNumber)')
  # Qualquer orçamento que já olhe este projeto serve (inclusive os criados pelo console do Firebase).
  existentes=$(gcloud billing budgets list --billing-project="$PROJETO" --billing-account="$CONTA_FATURAMENTO"     --format='value(displayName,budgetFilter.projects.list())' | grep "projects/$numero" || true)
  if [ -n "$existentes" ]; then
    ok "alerta de custo já existe: $(echo "$existentes" | cut -f1 | paste -sd ',' | sed 's/,/, /g')"
  else
    gcloud billing budgets create --billing-project="$PROJETO" --billing-account="$CONTA_FATURAMENTO" --display-name="$nome_custo" \
      --budget-amount="${ORCAMENTO:-100}" --filter-projects="projects/$PROJETO" \
      --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
      --notifications-rule-monitoring-notification-channels="$canal" >/dev/null
    ok "alerta de custo criado (orçamento ${ORCAMENTO:-100} na moeda da conta, avisos em 50%, 90% e 100%)"
  fi
fi

passo "Pronto"
ok "$PROJETO preparado. Confira com: bash scripts/producao/conferir.sh ${1}"
