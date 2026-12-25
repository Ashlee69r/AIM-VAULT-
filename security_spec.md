# AIM VAULT — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Master Gate**: Every document under `/vaults/{vaultId}/songs`, `/vaults/{vaultId}/auditEvents`, and `/vaults/{vaultId}/cryptoAttestations` requires the parent `/vaults/{vaultId}` to exist AND the caller to be the vault owner, an active member in `/vaults/{vaultId}/members/{request.auth.uid}`, or a verified admin (`isAdmin()`). Revoking membership immediately revokes all subcollection access.
2. **Non-Destructive Evidence Law**: `delete` is unconditionally denied on `/vaults/{vaultId}/songs/{songId}`, `/vaults/{vaultId}/auditEvents/{auditId}`, and `/vaults/{vaultId}/cryptoAttestations/{attestationId}`. Audit events and Ed25519 attestations are strictly append-only (`update` also denied).
3. **RBAC Privilege Escalation Prevention**: Users registering at `/users/{userId}` can only self-assign `role: "AUDITOR"` (unless they are a verified bootstrap/registered admin) and can NEVER modify their own `role` field on update.
4. **PII Isolation**: User email addresses are isolated in `/users/{userId}/private/contact`, readable only by the owner (`userId == request.auth.uid`) or a verified admin.
5. **Strict Server Timestamps & Path Hardening**: Every `createdAt`/`updatedAt` must equal `request.time`; every path ID must match `^[a-zA-Z0-9_\-]+$` with length <= 128; every string has explicit `.size()` bounds; every `create` uses `hasAll` + `hasOnly`, and every `update` starts with `isValid[Entity](incoming())` and uses `affectedKeys().hasOnly(...)`.
6. **Multi-Track MIDI & DAW Project Archive Integrity**: Optional `CloudSongRecord` fields (`mediaType` enum `audio_master|midi_multitrack|daw_project_archive`, bounded `midiTrackCount` `0..512`, bounded `dawEntryCount` `0..5000`, `dawType` `<= 64`, and regex-validated 64-hex `archiveManifestSha256`) are strictly checked on both create and update. Client-side PKZIP parsing enforces archive/entry byte limits and rejects path-traversal entries (`..`, absolute paths, drive letters, control characters).

## 2. The "Dirty Dozen" Adversarial Payloads (All MUST Return PERMISSION_DENIED)
1. **Self-Assigned Admin Role**: Unprivileged user creates `/users/{uid}` with `{ role: "LABEL_ADMIN" }`.
2. **Role Escalation Update**: Existing `AUDITOR` updates `/users/{uid}` changing `role` to `"LABEL_ADMIN"`.
3. **Shadow Field Injection**: Vault owner creates `/vaults/{vaultId}/songs/{songId}` with extra ghost field `isVerified: true`.
4. **Unverified Email Spoofing**: Caller with `email: "ashleeai69r@gmail.com"` and `email_verified: false` attempts admin write.
5. **Cross-User PII Snooping**: Authenticated User B attempts `get` on `/users/{userA}/private/contact`.
6. **ID Poisoning**: Attacker attempts `create` on `/vaults/{vaultId}/songs/../../../poison_1500_chars` (fails `isValidId`).
7. **Orphaned Subcollection Write**: Attacker creates `/vaults/nonexistent_vault/songs/song1` where parent vault does not exist.
8. **Audit Trail Tampering**: Even a vault owner attempts `update` or `delete` on `/vaults/{vaultId}/auditEvents/{auditId}`.
9. **Ed25519 Attestation Deletion**: Even an admin attempts `delete` on `/vaults/{vaultId}/cryptoAttestations/{id}`.
10. **Forged Client Timestamp**: User creates a song record with `createdAt` set to a past client timestamp instead of `request.time`.
11. **Owner Spoofing**: User A creates a song in their vault with `ownerId: "user_B"`.
12. **Auditor Write Attempt**: A vault member with role `"AUDITOR"` attempts to `create` or `update` a song in `/vaults/{vaultId}/songs/{songId}`.
