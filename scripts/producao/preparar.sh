#!/usr/bin/env bash
# Prepara um projeto Firebase para receber clientes. Pode rodar de novo: o que já existe fica como está.
#   1. Chave dos links do PDF (CHAVE_LINKS_PDF) no Secret Manager, sorteada e nunca mostrada.
#   2. Backups do Firestore: diário (guarda 7 dias) e semanal, no domingo (guarda 14 semanas).
#   3. Alertas (precisa do gcloud com login: gcloud auth login):
#      - erro nas funções do servidor: e-mail na hora (no máximo 1 a cada 30 min);
#      - custo: e-mail em 50%, 90% e 100% do orçamento do mês.
# Variáveis (não ficam no git): ALERTA_EMAIL, CONTA_FATURAMENTO (ex.: 0123AB-4567CD-89EF01), ORCAMENTO (padrão 100).
# Uso: ALERTA_EMAIL=... CONTA_FATURAMENTO=... bash scripts/producao/preparar.sh dev|prod [--confirmo-producao]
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

canal=$(gcloud beta monitoring channels list --project "$PROJETO" --filter="labels.email_address=\"$ALERTA_EMAIL\"" --format='value(name)' | head -1)
if [ -z "$canal" ]; then
  canal=$(gcloud beta monitoring channels create --project "$PROJETO" --display-name="EscalaFácil: e-mail de alerta" \
    --type=email --channel-labels=email_address="$ALERTA_EMAIL" --format='value(name)')
  ok "canal de e-mail criado"
else ok "canal de e-mail já existe"; fi

nome_erro="EscalaFácil: erro nas funções do servidor"
if [ -n "$(gcloud alpha monitoring policies list --project "$PROJETO" --filter="displayName=\"$nome_erro\"" --format='value(name)')" ]; then
  ok "alerta de erro já existe"
else
  politica=$(mktemp --suffix=.json)
  cat > "$politica" <<JSON
{
  "displayName": "$nome_erro",
  "documentation": { "content": "Uma função do EscalaFácil registrou erro. Veja https://console.cloud.google.com/errors?project=$PROJETO", "mimeType": "text/markdown" },
  "combiner": "OR",
  "conditions": [{
    "displayName": "Erro registrado por uma função",
    "conditionMatchedLog": { "filter": "severity>=ERROR AND (resource.type=\"cloud_run_revision\" OR resource.type=\"cloud_function\")" }
  }],
  "alertStrategy": { "notificationRateLimit": { "period": "1800s" }, "autoClose": "86400s" },
  "notificationChannels": ["$canal"]
}
JSON
  gcloud alpha monitoring policies create --project "$PROJETO" --policy-from-file="$politica" >/dev/null
  rm -f "$politica"
  ok "alerta de erro criado"
fi

if [ -z "${CONTA_FATURAMENTO:-}" ]; then
  aviso "defina CONTA_FATURAMENTO para criar o alerta de custo (veja: gcloud billing accounts list)."
else
  nome_custo="EscalaFácil $PROJETO"
  if [ -n "$(gcloud billing budgets list --billing-account="$CONTA_FATURAMENTO" --filter="displayName=\"$nome_custo\"" --format='value(name)' 2>/dev/null)" ]; then
    ok "alerta de custo já existe"
  else
    gcloud billing budgets create --billing-account="$CONTA_FATURAMENTO" --display-name="$nome_custo" \
      --budget-amount="${ORCAMENTO:-100}" --filter-projects="projects/$PROJETO" \
      --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 \
      --notifications-rule-monitoring-notification-channels="$canal" >/dev/null
    ok "alerta de custo criado (orçamento ${ORCAMENTO:-100} na moeda da conta, avisos em 50%, 90% e 100%)"
  fi
fi

passo "Pronto"
ok "$PROJETO preparado. Confira com: bash scripts/producao/conferir.sh ${1}"
