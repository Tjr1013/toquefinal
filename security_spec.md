# Security Specification: CrediNota Gestão Financeira & Promissórias

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `accounts`, `promissoryNotes`, `installments`, and `transactions` must carry `ownerId == request.auth.uid`, and `users/{userId}` must match `userId == request.auth.uid`. No user can read, list, create, update, or delete another user's financial data.
2. **No Orphaned Installments**: An `installment` document cannot be created unless its referenced `noteId` exists in `promissoryNotes` (either pre-existing or created in the same atomic `writeBatch` via `existsAfter`/`getAfter`) AND that parent note has `ownerId == request.auth.uid`.
3. **Immutable Identity & Audit Timestamps**: `ownerId`, `uid`, `noteId` (on installments), and `createdAt` can never be changed after creation. `createdAt == request.time` on create and `updatedAt == request.time` on update.
4. **Strict Field Allowlisting & Type Bounds**: Every collection enforces exact required/allowed key sets (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` per action on update) and explicit string length limits (`<= 140` / `<= 500`) and regex checks (`isValidId`, `YYYY-MM-DD`).
5. **Terminal State Protection**: A `promissoryNote` with `status == 'cancelada'` is locked from further financial edits; an `installment` with `status == 'pago'` can only be reopened via an explicit revert action or remains immutable on core amount/note identity.
6. **Verified Email Mandate**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Note Create**: Authenticated user A submits `promissoryNotes` doc with `ownerId: "user_B"`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection ("Ghost Field")**: User A creates a note including `"isAdmin": true` or `"verified": true`. -> `PERMISSION_DENIED`.
3. **Unverified Email Bypass**: User with `email_verified: false` attempts to create an account or transaction. -> `PERMISSION_DENIED`.
4. **Orphaned Installment Injection**: User A creates an `installment` referencing `noteId: "non_existent_note"` or a note belonging to User B. -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: User A writes to `/promissoryNotes/<200-char-invalid-id-with-slashes>` or invalid symbols. -> `PERMISSION_DENIED`.
6. **Timestamp Forgery**: User A creates a note with client-backdated `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`.
7. **Owner Transfer on Update**: User A updates an existing `promissoryNote` trying to change `ownerId` to `"user_B"`. -> `PERMISSION_DENIED`.
8. **Value Poisoning / Negative Amount**: User A updates `installment.amount` to `-5000` or string `"abc"` or sets `clientName` to a 10KB string. -> `PERMISSION_DENIED`.
9. **Unauthorized List Scraping**: User B runs `getDocs(collection(db, 'promissoryNotes'))` without filtering by `ownerId == userB.uid`. -> `PERMISSION_DENIED`.
10. **PII Cross-Read on Users**: User B calls `getDoc(doc(db, 'users', userA.uid))` to read User A's email and business config. -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: User A attempts to alter `totalAmount` on a `promissoryNote` whose `status == 'cancelada'`. -> `PERMISSION_DENIED`.
12. **Role Self-Escalation on User Profile**: User A writes `"role": "admin"` or `"isAdmin": true` inside `/users/{userA}`. -> `PERMISSION_DENIED`.
