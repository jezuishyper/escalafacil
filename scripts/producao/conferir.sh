#!/usr/bin/env bash
# Confere um projeto publicado, sem mudar nada: site no ar, projeto certo, cabeçalhos de segurança,
# função do PDF respondendo (com a chave configurada), backups agendados.
# Uso: bash scripts/producao/conferir.sh dev|prod [--confirmo-producao]
set -uo pipefail
source "$(dirname "$0")/comum.sh"
escolher_projeto "$@"
falhas=0
falhou() { printf '   FALHOU: %s\n' "$*"; falhas=$((falhas + 1)); }

passo "Site $SITE"
codigo=$(curl -s -o /tmp/ef-site.html -w '%{http_code}' "$SITE/")
[ "$codigo" = 200 ] && grep -q 'EscalaFácil' /tmp/ef-site.html && ok "abre (200)" || falhou "site respondeu $codigo"

projeto=$(curl -s "$SITE/__/firebase/init.json" | sed -n 's/.*"projectId": *"\([^"]*\)".*/\1/p')
[ "$projeto" = "$PROJETO" ] && ok "configuração aponta para $PROJETO" || falhou "configuração aponta para '$projeto'"

cabecalhos=$(curl -s -D - -o /dev/null "$SITE/")
echo "$cabecalhos" | grep -qi '^content-security-policy:' && ok "tem Content-Security-Policy" || falhou "sem Content-Security-Policy"
echo "$cabecalhos" | grep -qi '^strict-transport-security:' && ok "tem HSTS" || aviso "sem Strict-Transport-Security"

passo "Link do PDF (função baixarPdf e chave CHAVE_LINKS_PDF)"
codigo=$(curl -s -o /tmp/ef-pdf.html -w '%{http_code}' "$SITE/pdf/abc.def")
[ "$codigo" = 403 ] && grep -q 'Link inválido' /tmp/ef-pdf.html && ok "link falso é recusado (403)" || falhou "link falso respondeu $codigo"

passo "Backups do Firestore"
backups=$(firebase firestore:backups:schedules:list --project "$PROJETO" 2>&1)
echo "$backups" | grep -qi 'DAILY' && ok "backup diário agendado" || falhou "sem backup diário"
echo "$backups" | grep -qi 'WEEKLY' && ok "backup semanal agendado" || falhou "sem backup semanal"

passo "Resultado"
if [ "$falhas" = 0 ]; then ok "tudo certo em $PROJETO"; else echo "   $falhas problema(s) em $PROJETO"; exit 1; fi
