#!/usr/bin/env bash
# Publica o EscalaFácil num projeto: regras e índices do banco, regras do Storage, funções e site.
# Antes: confere que o código está salvo no git e roda a bateria completa (tipos, lint e todos os testes).
# Depois: confere o site publicado (conferir.sh).
# Prod: só da branch main, com tag, e com --confirmo-producao (o deploy no prod só quando o Jezuis mandar).
# Uso: bash scripts/producao/deploy.sh dev|prod [--confirmo-producao]
set -euo pipefail
source "$(dirname "$0")/comum.sh"
escolher_projeto "$@"
cd "$RAIZ"

passo "1. Código"
if [ -n "$(git status --porcelain)" ]; then echo "Há mudanças sem commit. Faça o commit antes de publicar." >&2; exit 1; fi
ramo=$(git branch --show-current)
versao=$(git describe --tags --always)
if [ "$PROJETO" = escalafacil-prod-83fed ]; then
  [ "$ramo" = main ] || { echo "Produção só a partir da main (está em $ramo)." >&2; exit 1; }
  git describe --tags --exact-match >/dev/null 2>&1 || { echo "Produção só de um commit com tag (ex.: etapa-6)." >&2; exit 1; }
fi
ok "branch $ramo, versão $versao"

passo "2. Bateria completa"
# O app, as functions e os testes usam o motor compilado (packages/motor/dist): compila antes, para nada rodar com um motor velho.
npm run build -w packages/motor
npm run typecheck
npm run lint
npm test
ok "tudo passou"

passo "3. Publicar em $PROJETO"
firebase deploy --project "$PROJETO" --only firestore,storage,functions,hosting --non-interactive \
  --message "EscalaFácil $versao"
ok "publicado"

passo "4. Conferir"
bash "$(dirname "$0")/conferir.sh" "$@"
