# TOQUEFINAL — Upgrade Completo v9.1 (Odonto Parity — Auditado & Corrigido)

- **Super-Admin Imutável:** `tarcisiodmt@gmail.com` (credenciais/PIN apenas via hashes em variáveis de ambiente).
- **Identidade Visual:** Vermelho, Preto e Dourado suave (modo claro/escuro, `tabular-nums`, acessibilidade mobile/tablet).
- **RBAC Estrito:** Funcionários acessam operação do dia a dia (vendas, baixa de estoque, clientes); Donos acessam custos, DRE, auditoria, backups e kill switch. Proteção de `users/{userId}` impede auto-promoção de cargo.
- **Auditoria Imutável:** Log *append-only* encadeado com SHA-256 e regra `actorId == request.auth.uid` no Firestore.
- **Backups 3-2-1:** Retenção multi-anual (até 5 anos) com validação de timestamps inválidos/futuros e alerta >24h.
- **Financeiro Executivo:** Break-even, GMROI, Aging List (1–15, 16–30, 31–60, +60 dias) e Margem por Marca Livre.
- **CI/CD:** GitHub Actions rodando `tsc --noEmit`, testes e `vite build`.
