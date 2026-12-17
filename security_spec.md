# Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Core Data Invariants
1. **Strict Private Vault Isolation (PII Boundary)**: Every document under `/users/{userId}/...` — including `private/profile`, `private/settings`, `private/library`, `private/aiArchive`, `private/clinicalTools`, `reports`, `charts`, `errors`, `accreditation/state`, `customPolicies`, and `specialtyStates` (all 13 specialties) — is readable and writable ONLY by `request.auth.uid == userId` with `request.auth.token.email_verified == true`. Zero cross-user access is permitted.
2. **Secret & Heavy Payload Exclusion**: User API keys (`geminiKey`, `serperKey`, `parallelKey`, `exaKey`, `ncbiKey`, `tavilyKey`), lock-screen PINs, and raw base64 image blobs are forbidden by strict `keys().hasOnly(...)` schema allowlists and client-side sanitization.
3. **13-Specialty Enumeration Constraint**: `specialtyId` in `/users/{userId}/specialtyStates/{specialtyId}` MUST match one of the 13 valid hospital specialties (`cardio`, `icu`, `er`, `medsurg`, `peds`, `or`, `obgyn`, `dialysis`, `oncology`, `neuro`, `ortho`, `psych`, `infectious`) and match the path variable `{specialtyId}`.
4. **Shared Team Boundary**: `/wards/{wardId}/...` data and `/wardCodes/{joinCode}` are restricted to verified accounts and ward membership. Team creation atomically writes the room, owner membership, and invite index; joining creates only the caller's membership record.
5. **Temporal Integrity & Immutability**: All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt`, `uid`, `reportId`, `chartId`, `errorId`, `policyId`, and `specialtyId` are immutable on updates.
6. **Strict Schema & Size Bounds**: Every string enforces `.size()`, every list enforces `.size() <= MAX` plus first-element type checks (`isBoundedList`), document IDs match `^[a-zA-Z0-9_\-]+$`, and `hasAll` + `hasOnly` block all shadow fields.
7. **Terminal State Locking**: Once a `HospitalErrorReport` transitions to `status == 'closed'`, subsequent updates and deletions are blocked to preserve audit integrity.
8. **Shared Handover Auditability**: Team tasks can only transition once from pending to completed; handover summaries and per-member acknowledgements are immutable. Acknowledgements are stored under the member UID, so one member cannot submit multiple receipts for the same handover.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Nurse AI Archive Read**: User B calls `get('/users/userA/private/aiArchive')` -> DENIED (`uid != userId`).
2. **Unverified Email Write**: User A with `email_verified: false` attempts `create('/users/userA/private/library', validLibrary)` -> DENIED.
3. **API Key / Shadow Field Injection**: User A writes `private/settings` or `private/aiArchive` with extra field `geminiKey: 'AIza...'` or `isAdmin: true` -> DENIED (`keys().hasOnly(...)`).
4. **Cross-Nurse Clinical Tools Tampering**: User B writes `/users/userA/private/clinicalTools` -> DENIED (`isOwner` fails).
5. **Invalid Specialty Injection**: User A creates `/users/userA/specialtyStates/fake_ward` -> DENIED (`specialtyId in [...]` fails).
6. **Specialty Path/Payload Mismatch**: User A creates `/users/userA/specialtyStates/icu` with `specialtyId: 'cardio'` -> DENIED (`data.specialtyId == specialtyId`).
7. **ID Poisoning**: User A attempts `create('/users/userA/reports/' + 'a'.repeat(200), validReport)` -> DENIED (`isValidId`).
8. **Client Timestamp Forgery**: User A writes `private/clinicalTools` with `updatedAt: Timestamp(2020-01-01)` instead of `request.time` -> DENIED.
9. **Immutable Field Tampering**: User A updates `/users/userA/private/library` attempting to alter `uid` or `createdAt` -> DENIED (`affectedKeys().hasOnly(...)`).
10. **Terminal State Violation**: User A attempts to edit a `HospitalErrorReport` whose existing `status == 'closed'` -> DENIED.
11. **Array Exhaustion (Denial of Wallet)**: User A writes `interpretHistory` with 200 items, `shiftTasks` with 100 items, or `hisCodes` with 500 items -> DENIED (`isBoundedList` limits).
12. **List Query Enumeration on Private Docs**: User A attempts `list('/users/userA/private')` -> DENIED (`allow list: if false`).
