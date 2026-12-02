# SONAL Personal Life Memory — Firestore Security Specification

## 1. Data Invariants
1. **Strict Single-User Isolation**: Every document under `/users/{userId}` and all 16 subcollections belongs strictly to `userId`. No user can read, list, create, update, or delete another user's documents.
2. **Master Gate**: No subcollection document can be created or updated unless the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
3. **Verified Identity**: All read/write operations require an authenticated Firebase user with `request.auth.token.email_verified == true`.
4. **PII Isolation**: User email and sensitive consent metadata live exclusively in `/users/{userId}/private/{docId}` (`docId == 'identity'`), readable/writable only by `isOwner(userId)`.
5. **Append-Only Historical & Audit Integrity**: `audit_logs`, `task_history`, `routine_history`, `study_sessions`, `ai_conversations`, and `feedback` are append-only (`allow update: if false;`) so history cannot be silently tampered with (users retain explicit `delete` rights for personal data deletion/export control).
6. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on updates.
7. **Terminal Outcome Locking**: Once a `PredictionRecord` reaches an evaluated outcome (`accurate`, `partially_accurate`, or `inaccurate`), its outcome cannot be silently altered.
8. **Zero Shadow Fields & Bounded Strings/Arrays**: Every collection enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, and `.size()` caps on every string and array.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Read (`GET /users/victimUid/private/identity`)**: Authenticated attacker tries to read another user's PII. Must return `PERMISSION_DENIED`.
2. **Owner Spoofing (`CREATE /users/attackerUid/memories/mem-1` with `ownerId: "victimUid"`)**: Mismatched `ownerId` vs `request.auth.uid`. Must return `PERMISSION_DENIED`.
3. **Unverified Email Write (`email_verified: false`)**: Attacker with unverified email tries to create a profile or memory. Must return `PERMISSION_DENIED`.
4. **Shadow Field Injection (`CREATE /users/uid/memories/mem-1` with extra `isAdmin: true`)**: Ghost field not in `hasOnly` allowlist. Must return `PERMISSION_DENIED`.
5. **Path ID Poisoning (`CREATE /users/uid/tasks/<200-char-invalid-id>`)**: Invalid characters or length > 128 in document ID. Must return `PERMISSION_DENIED`.
6. **Audit Log Tampering (`UPDATE /users/uid/audit_logs/aud-1` changing `previousValue`)**: Attempt to rewrite historical audit record. Must return `PERMISSION_DENIED`.
7. **Timestamp Forgery (`CREATE /users/uid/tasks/task-1` with client backdated `createdAt`)**: `createdAt != request.time`. Must return `PERMISSION_DENIED`.
8. **Immutable Field Mutation (`UPDATE /users/uid/memories/mem-1` changing `ownerId` or `createdAt`)**: Attempt to mutate immortal fields. Must return `PERMISSION_DENIED`.
9. **Terminal Prediction State Tampering (`UPDATE /users/uid/predictions/pred-1` when existing `outcome == 'inaccurate'`)**: Attempt to flip an evaluated prediction outcome to `'accurate'`. Must return `PERMISSION_DENIED`.
10. **Array Exhaustion (`CREATE /users/uid/goals/goal-1` with 50 milestones)**: Exceeds bounded array size (`<= 20`). Must return `PERMISSION_DENIED`.
11. **Value Poisoning on Update (`UPDATE /users/uid/memories/mem-1` with `content` of 5,000 chars or boolean)**: Whitelisted key with invalid type/size rejected by `isValidPersonalMemory()`. Must return `PERMISSION_DENIED`.
12. **Cross-User Collection List Scraping (`LIST /users/victimUid/tasks`)**: Attempt to scrape another user's subcollection. Must return `PERMISSION_DENIED`.
