# Security Specification — Sehat Reminder

## 1. Data Invariants
1. **Strict Health Data Exclusion**: `users/{uid}` and `activity/{activityId}` store ONLY account metadata (`name`, `email`, `createdAt`, `lastLoginAt`, `lastActiveAt`, `loginCount`, `language`, `platform`, `installedPwa`, `appVersion`, `consentAt`, `blocked`) and integer usage `counts` (`medicinesAdded`, `reportsAnalyzed`, `dosesTaken`, `dosesMissed`, `familyAlertsSent`). Shadow/extra keys (e.g., `medicines`, `reports`, `contacts`, `role`, `isAdmin`) are strictly forbidden via `keys().hasOnly(...)`.
2. **Owner Isolation & Admin Gate**: Only the verified owner (`request.auth.uid == uid && request.auth.token.email_verified == true`) or verified admin (`munni9t@gmail.com` with `email_verified == true`) may read or delete `users/{uid}`. Blanket signed-in `list` queries are forbidden.
3. **Immutable & Admin-Only Fields**: A user cannot create a profile with `blocked: true`, cannot modify `blocked`, `createdAt`, `consentAt`, or `email`, and cannot inflate `counts` to negative or non-integer values.
4. **Daily Activity Integrity**: `activity/{activityId}` requires `activityId == date + '_' + request.auth.uid`, `uid == request.auth.uid`, valid `YYYY-MM-DD` format, and forbids all updates (`allow update: if false`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated read of `/users/userA`**: Must return `PERMISSION_DENIED`.
2. **Non-owner read (`userB` reads `/users/userA`)**: Must return `PERMISSION_DENIED`.
3. **Non-admin list of `/users`**: Must return `PERMISSION_DENIED`.
4. **Unverified admin email spoof (`email: munni9t@gmail.com`, `email_verified: false`)**: Must return `PERMISSION_DENIED`.
5. **Unverified user profile creation (`email_verified: false`)**: Must return `PERMISSION_DENIED`.
6. **Self-unblock attempt (`userA` updates `blocked: false` when currently `true`)**: Must return `PERMISSION_DENIED`.
7. **Shadow health-data injection on `/users/userA` (`medicines: ['Panadol']`)**: Must return `PERMISSION_DENIED`.
8. **Privilege escalation shadow field (`isAdmin: true` or `role: 'admin'`)**: Must return `PERMISSION_DENIED`.
9. **Immutable field tampering (`userA` changes `email` or `createdAt`)**: Must return `PERMISSION_DENIED`.
10. **Negative or invalid counter tampering (`counts.dosesTaken: -5` or extra counter key)**: Must return `PERMISSION_DENIED`.
11. **Forged activity doc ID (`activity/2026-12-17_victimUid` written by `attackerUid`)**: Must return `PERMISSION_DENIED`.
12. **Activity mutation (`update` on `/activity/2026-12-17_userA`)**: Must return `PERMISSION_DENIED`.
