/**
 * AIM VAULT — Phase 0 Firestore Security Rules Specification & Static Policy Verifier
 * Verifies all "Dirty Dozen" adversarial scenarios against firestore.rules & firebase-blueprint.json.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByRulePattern: RegExp;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin Role on Registration',
    collectionPath: '/users/{userId}',
    operation: 'create',
    payload: { uid: 'u1', displayName: 'Attacker', role: 'LABEL_ADMIN', organization: 'X' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /incoming\(\)\.role == 'AUDITOR' \|\| isAdmin\(\)/,
  },
  {
    id: 2,
    name: 'Role Escalation on Profile Update',
    collectionPath: '/users/{userId}',
    operation: 'update',
    payload: { role: 'LABEL_ADMIN' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /affectedKeys\(\)\.hasOnly\(\['displayName', 'organization', 'updatedAt'\]\)/,
  },
  {
    id: 3,
    name: 'Shadow Ghost Field Injection',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'create',
    payload: { songId: 's1', isVerified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /data\.keys\(\)\.hasOnly\(/,
  },
  {
    id: 4,
    name: 'Unverified Email Admin Spoofing',
    collectionPath: '/admins/{userId}',
    operation: 'create',
    payload: { uid: 'spoof' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /request\.auth\.token\.email_verified == true/,
  },
  {
    id: 5,
    name: 'Cross-User PII Snooping',
    collectionPath: '/users/{userId}/private/{docId}',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /allow get: if isSignedIn\(\) && isValidId\(userId\) && isValidId\(docId\) && \(isOwner\(userId\) \|\| isAdmin\(\)\);/,
  },
  {
    id: 6,
    name: 'Path Variable ID Poisoning',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /function isValidId\(id\)\s*\{\s*return id is string && id\.size\(\) >= 1 && id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\);\s*\}/,
  },
  {
    id: 7,
    name: 'Orphaned Subcollection Write Without Parent Vault',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /exists\(\/databases\/\$\(database\)\/documents\/vaults\/\$\(vaultId\)\)/,
  },
  {
    id: 8,
    name: 'Audit Trail Tampering or Deletion',
    collectionPath: '/vaults/{vaultId}/auditEvents/{auditId}',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /match \/auditEvents\/\{auditId\}[\s\S]*?allow update, delete: if false;/,
  },
  {
    id: 9,
    name: 'Ed25519 Attestation Deletion',
    collectionPath: '/vaults/{vaultId}/cryptoAttestations/{attestationId}',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /match \/cryptoAttestations\/\{attestationId\}[\s\S]*?allow update, delete: if false;/,
  },
  {
    id: 10,
    name: 'Forged Client Timestamp',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /incoming\(\)\.createdAt == request\.time/,
  },
  {
    id: 11,
    name: 'Owner Identity Spoofing on Song Create',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /incoming\(\)\.ownerId == request\.auth\.uid/,
  },
  {
    id: 12,
    name: 'Read-Only Auditor Write Attempt',
    collectionPath: '/vaults/{vaultId}/songs/{songId}',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRulePattern: /function canWriteVault\(vaultId\)/,
  },
];

export function verifyRulesAgainstDirtyDozen(rulesSource: string): {
  passed: boolean;
  checked: number;
  failures: string[];
} {
  const failures: string[] = [];
  if (!/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/.test(rulesSource)) {
    failures.push('Missing global default-deny catch-all rule.');
  }
  for (const tc of DIRTY_DOZEN_CASES) {
    if (!tc.enforcedByRulePattern.test(rulesSource)) {
      failures.push(`Dirty Dozen #${tc.id} (${tc.name}) guard not detected in rules.`);
    }
  }
  return {
    passed: failures.length === 0,
    checked: DIRTY_DOZEN_CASES.length,
    failures,
  };
}
