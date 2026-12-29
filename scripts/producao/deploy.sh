#!/usr/bin/env bash
# Publica o EscalaFácil num projeto: primeiro as funções e o site, por último as regras e os índices do banco e as regras do Storage.
# Assim, se as funções falharem, as regras publicadas continuam as da versão que está no ar.
# Antes: confere que o código está salvo no git, que o projeto não tem função que o código não tem (senão para sem
# publicar nada) e roda a bateria completa (tipos, lint e todos os testes).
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

passo "2. Funções do projeto x funções do código"
# O app, as functions e os testes usam o motor compilado (packages/motor/dist): compila antes, para nada rodar com um motor velho.
npm run build -w packages/motor
npm run build -w functions
firebase functions:list --project "$PROJETO" --json | node scripts/producao/conferir-funcoes.ts "$PROJETO"

passo "3. Bateria completa"
npm run typecheck
npm run lint
npm test
ok "tudo passou"

passo "4. Publicar em $PROJETO: funções e site"
parou() { echo "Parou em: $1. $2 Rode o deploy de novo; se falhar outra vez, volte para a versão anterior." >&2; exit 1; }
firebase deploy --project "$PROJETO" --only functions,hosting --non-interactive --message "EscalaFácil $versao" \
  || parou "funções e site" "As regras do banco e do Storage NÃO mudaram; funções e site podem ter mudado em parte."
ok "funções e site publicados"

passo "5. Publicar em $PROJETO: regras e índices do banco, regras do Storage"
firebase deploy --project "$PROJETO" --only firestore,storage --non-interactive --message "EscalaFácil $versao" \
  || parou "regras" "As funções e o site já são os novos; as regras podem ser as antigas."
ok "regras publicadas"

passo "6. Conferir"
bash "$(dirname "$0")/conferir.sh" "$@"
