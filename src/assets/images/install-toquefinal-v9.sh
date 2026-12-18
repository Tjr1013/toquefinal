#!/usr/bin/env bash
set -euo pipefail

echo "Verificando estrutura do pacote ToqueFinal v9.1..."
mkdir -p src/lib src/styles .github/workflows

REQUIRED_FILES=(
  "firestore.rules"
  "src/styles/toquefinal-theme.css"
  "src/lib/rbac.ts"
  "src/lib/auditEngine.ts"
  "src/lib/backupRetention.ts"
  "src/lib/executiveFinanceMetrics.ts"
  "src/lib/inactivityLock.ts"
  "src/lib/envValidator.ts"
  ".github/workflows/ci.yml"
)

for f in "${REQUIRED_FILES[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "ERRO: arquivo obrigatório ausente: $f"
    exit 1
  fi
done

echo "Todos os arquivos obrigatórios verificados com sucesso."
echo "Próximo passo: npm install && npx tsc --noEmit && npm test --if-present && npm run build"
