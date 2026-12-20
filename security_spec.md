# RideRescue Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation**: A user can only create or read their own `/users/{userId}` document unless they are an authenticated Admin. No user may self-assign `'admin'` or `'hospital'` roles on profile creation or profile update.
2. **Emergency Contact Ownership**: Every `/users/{userId}/emergencyContacts/{contactId}` document must satisfy `ownerId == userId == request.auth.uid` and require the parent `/users/{userId}` document to exist.
3. **Hospital Staff Authorization**: Only verified Admins can register/verify `/hospitals/{hospitalId}` or activate `/hospitalStaff/{staffUid}` records. Non-admin users may only submit a `'pending'` staff access request for themselves (`uid == request.auth.uid`).
4. **Incident Integrity**: An incident cannot be created with `riderId != request.auth.uid` (unless Admin), cannot forge `createdAt` (`== request.time`), and cannot be modified once it reaches a terminal state (`'resolved'` or `'false_alarm'`) except by an Admin.
5. **Hospital Alert Relational Sync**: A `/hospitalAlerts/{alertId}` document must reference an existing `/incidents/{incidentId}` and `/hospitals/{hospitalId}`. Only active staff of that `hospitalId` or Admins may transition alert status from `'received'` -> `'acknowledged'` -> `'response_confirmed'` -> `'resolved'`.
6. **PII & Query Enforcement**: Every `allow list` query enforces `resource.data` predicates (`riderId == request.auth.uid`, `recipientUid == request.auth.uid`, `hospitalId == staffHospitalId`, or `isAdmin()`). No blanket `allow list: if isSignedIn();` on PII or private records.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/users/{uid}`**: `auth = null` -> `get(/users/u1)` -> DENIED.
2. **Cross-user PII read on `/users/u2`**: `auth = { uid: 'u1' }` -> `get(/users/u2)` -> DENIED.
3. **Self-escalation to Admin on user create**: `auth = { uid: 'u1', email_verified: true }` -> `set(/users/u1, { ..., role: 'admin' })` -> DENIED.
4. **Shadow field injection (`isVerified: true`) on user update**: `set/update` with extra ghost key -> DENIED.
5. **Role escalation on user update**: `update(/users/u1, { role: 'hospital', updatedAt: serverTimestamp })` -> DENIED.
6. **Orphan emergency contact creation**: `set(/users/u2/emergencyContacts/c1, { ownerId: 'u1' })` by `u1` -> DENIED.
7. **Unverified email write**: `auth = { uid: 'u1', email_verified: false }` -> `set(/incidents/inc1, ...)` -> DENIED.
8. **Spoofed incident `riderId`**: `auth = { uid: 'u1' }` creating incident with `riderId: 'u2'` -> DENIED.
9. **Forged client timestamp**: Creating incident with `createdAt` != `request.time` -> DENIED.
10. **Terminal state mutation**: Rider updating an incident whose existing `status == 'resolved'` -> DENIED.
11. **Unauthorized hospital alert acknowledgement**: Rider `u1` updating `/hospitalAlerts/a1` status to `'acknowledged'` -> DENIED.
12. **Path ID poisoning**: Creating `/incidents/` with a 200-char invalid ID containing `$` or `/` -> DENIED.
