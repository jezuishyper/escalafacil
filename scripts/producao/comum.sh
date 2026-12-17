# Funções comuns aos scripts de produção. Não rode este arquivo sozinho.
# Projeto: dev (escalafacil-dev) ou prod (escalafacil-prod). O prod exige --confirmo-producao.

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

escolher_projeto() {
  local alvo="${1:-}"; shift || true
  local confirmou=nao
  for a in "$@"; do [ "$a" = "--confirmo-producao" ] && confirmou=sim; done
  case "$alvo" in
    dev) PROJETO=escalafacil-dev-44012 ;;
    prod)
      if [ "$confirmou" != sim ]; then
        echo "Produção só com --confirmo-producao (e com o ok do Jezuis)." >&2
        exit 1
      fi
      PROJETO=escalafacil-prod-83fed ;;
    *) echo "Use: $0 dev|prod [--confirmo-producao]" >&2; exit 1 ;;
  esac
  SITE="https://${PROJETO}.web.app"
  export PROJETO SITE
}

passo() { printf '\n== %s ==\n' "$*"; }
ok() { printf '   ok: %s\n' "$*"; }
aviso() { printf '   ATENÇÃO: %s\n' "$*"; }

gcloud_logado() {
  command -v gcloud >/dev/null 2>&1 && [ -n "$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null)" ]
}
