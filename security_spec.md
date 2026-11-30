# Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Core Data Invariants
1. **Strict Private Vault Isolation (PII Boundary)**: `/users/{userId}/privateProfile`, `/users/{userId}/privateSettings`, `/users/{userId}/reports`, `/users/{userId}/charts`, and `/users/{userId}/errors` are readable and writable ONLY by `request.auth.uid == userId` with `request.auth.token.email_verified == true`. No other authenticated user (even in the same CCU ward) can read, list, or mutate any document inside another nurse's private vault.
2. **Master Gate Ward Membership**: Access to `/wards/{wardId}/beds`, `/wards/{wardId}/messages`, and `/wards/{wardId}/alerts` strictly requires an active membership document at `/wards/{wardId}/members/$(request.auth.uid)`. Removal of that membership document synchronously revokes all subcollection access.
3. **No Self-Assigned Ward Ownership**: A nurse joining an existing ward may only create `/wards/{wardId}/members/$(request.auth.uid)` with `role == 'nurse'` when the parent ward exists and `isOpen == true`. Role `'owner'` is only allowed atomically (`getAfter`) when the same user creates `/wards/{wardId}` with `ownerId == request.auth.uid`.
4. **No Ward Enumeration**: `allow list` on `/wards` is strictly `false` to prevent scraping room codes.
5. **Temporal Integrity & Immutability**: All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt`, `ownerId`, `uid`, `authorUid`, and `wardId` are immutable on updates.
6. **Strict Schema & Size Bounds**: Every string field enforces `.size()`, every array in settings enforces `.size() <= MAX` plus first-element type checks, document IDs match `^[a-zA-Z0-9_\-]+$`, and `hasAll` + `hasOnly` block shadow fields.
7. **Terminal State Locking**: Once a `HospitalErrorReport` transitions to `status == 'closed'`, subsequent updates are blocked to preserve legal audit integrity.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Nurse PII Read**: User B calls `get('/users/userA/reports/rep_1')` -> DENIED (`uid != userId`).
2. **Unverified Email Write**: User A with `email_verified: false` attempts `create('/users/userA/reports/rep_2', validReport)` -> DENIED.
3. **Shadow Field Injection**: User A creates a `NursingReport` with extra field `isAdmin: true` -> DENIED (`keys().hasOnly(...)`).
4. **Identity Spoofing in Ward Chat**: Ward member B posts to `/wards/CCU-101/messages/m1` with `authorUid: 'userA'` -> DENIED (`authorUid == request.auth.uid`).
5. **Privilege Escalation (Self-Owner)**: Non-owner User B joins `/wards/CCU-101/members/userB` with `role: 'owner'` -> DENIED.
6. **Non-Member Bed Snooping**: Authenticated non-member User C lists `/wards/CCU-101/beds` -> DENIED (Master Gate fails).
7. **Closed Ward Join Attempt**: User C attempts to join `/wards/CCU-LOCKED/members/userC` when `isOpen == false` -> DENIED.
8. **ID Poisoning**: User A attempts `create('/users/userA/reports/' + 'a'.repeat(200), validReport)` -> DENIED (`isValidId`).
9. **Client Timestamp Forgery**: User A creates a `WardMessage` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> DENIED.
10. **Immutable Field Tampering**: User A updates a `WardBed` changing `wardId` or `createdAt` -> DENIED (`affectedKeys().hasOnly(...)`).
11. **Terminal State Violation**: User A attempts to edit a `HospitalErrorReport` whose existing `status == 'closed'` -> DENIED.
12. **Array/Value Poisoning**: User A writes `hisCodes` with 500 elements or a 50KB string in `patientName` -> DENIED (`.size()` guards).
