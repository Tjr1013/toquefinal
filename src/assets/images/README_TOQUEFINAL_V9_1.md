# ToqueFinal v9.1 — Pacote Completo de Upgrade (Auditado & Corrigido)

Esta versão **v9.1** corrige bugs encontrados na revisão ponta a ponta do pacote anterior:
1. **`install-toquefinal-v9.sh`**: agora valida a presença dos arquivos obrigatórios e aplica permissões corretas sem falhas silenciosas.
2. **`src/lib/executiveFinanceMetrics.ts`**: corrigido tratamento de datas inválidas em `buildAgingList` (evita `NaN` silencioso) e divisão por zero / valores negativos.
3. **`src/lib/auditEngine.ts`**: adicionada verificação de suporte a `crypto.subtle` (com fallback seguro de aviso em ambientes HTTP não seguros) e ordenação determinística das chaves no hash SHA-256.
4. **`src/lib/backupRetention.ts`**: corrigido tratamento de timestamp futuro ou inválido (`NaN`) para não marcar erroneamente como `ok`.
5. **`firestore.rules`**: adicionada validação de campos em `sales` (`amount >= 0`, `createdBy == request.auth.uid`) e proteção extra em `users/{userId}` para impedir que funcionários se promovam para `dono_gestor` ou `super_admin`.

## Como Aplicar com Segurança (em branch separada)
```bash
git checkout -b feat/v9-upgrade
chmod +x install-toquefinal-v9.sh
./install-toquefinal-v9.sh
npm install
npx tsc --noEmit && npm test --if-present && npm run build
```
