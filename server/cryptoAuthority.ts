/**
 * AIM VAULT — Real Server-Side Ed25519 Cryptographic Signing Authority
 *
 * Uses Node.js `node:crypto` Ed25519 asymmetric cryptography to sign and verify
 * C2PA v2.2 manifests, AIM Certificates, Master Provenance Reports, and long-form audio batch job receipts.
 * Private keys are read exclusively from process.env (AIM_ED25519_PRIVATE_KEY_PEM)
 * or generated ephemerally in server memory — never written to disk or exposed to clients.
 */

import crypto from 'node:crypto';

export type SignedEntityType =
  | 'C2PA_MANIFEST'
  | 'AIM_CERTIFICATE'
  | 'AUDIO_BATCH_JOB'
  | 'MASTER_PROVENANCE_REPORT';

export interface Ed25519PublicKeyInfo {
  algorithm: 'Ed25519';
  keyId: string;
  keyFingerprint: string;
  keySource: 'env_configured' | 'ephemeral_memory';
  publicKeyPem: string;
  issuerCommonName: string;
  createdAt: string;
}

export interface Ed25519SignatureReceipt {
  attestationId: string;
  entityType: SignedEntityType;
  entityId: string;
  algorithm: 'Ed25519';
  keyId: string;
  keyFingerprint: string;
  keySource: 'env_configured' | 'ephemeral_memory';
  payloadSha256: string;
  signatureBase64: string;
  c2paClaimUrn: string;
  signedAt: string;
  publicKeyPem: string;
}

interface AuthorityKeyPair {
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
  publicKeyPem: string;
  keyFingerprint: string;
  keyId: string;
  keySource: 'env_configured' | 'ephemeral_memory';
  createdAt: string;
}

let cachedAuthority: AuthorityKeyPair | null = null;

/**
 * Deterministic recursive key-sorted canonical JSON serialization so signing & verification
 * are bit-for-bit stable regardless of object key insertion order.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => canonicalizeJson(item)).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter(k => obj[k] !== undefined)
    .sort();
  return (
    '{' +
    sortedKeys
      .map(k => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`)
      .join(',') +
    '}'
  );
}

function getOrCreateAuthority(): AuthorityKeyPair {
  if (cachedAuthority) return cachedAuthority;

  const envPem = (process.env.AIM_ED25519_PRIVATE_KEY_PEM || '').trim();
  let privateKey: crypto.KeyObject;
  let publicKey: crypto.KeyObject;
  let keySource: 'env_configured' | 'ephemeral_memory' = 'ephemeral_memory';

  if (envPem.includes('BEGIN PRIVATE KEY')) {
    const normalizedPem = envPem.replace(/\\n/g, '\n');
    privateKey = crypto.createPrivateKey({ key: normalizedPem, format: 'pem' });
    publicKey = crypto.createPublicKey(privateKey);
    keySource = 'env_configured';
  } else {
    const generated = crypto.generateKeyPairSync('ed25519');
    privateKey = generated.privateKey;
    publicKey = generated.publicKey;
  }

  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const keyFingerprint = crypto
    .createHash('sha256')
    .update(publicKey.export({ type: 'spki', format: 'der' }))
    .digest('hex');

  cachedAuthority = {
    privateKey,
    publicKey,
    publicKeyPem,
    keyFingerprint,
    keyId: `aim-ed25519-${keyFingerprint.slice(0, 12)}`,
    keySource,
    createdAt: new Date().toISOString(),
  };

  return cachedAuthority;
}

export function getAuthorityPublicKeyInfo(): Ed25519PublicKeyInfo {
  const auth = getOrCreateAuthority();
  return {
    algorithm: 'Ed25519',
    keyId: auth.keyId,
    keyFingerprint: auth.keyFingerprint,
    keySource: auth.keySource,
    publicKeyPem: auth.publicKeyPem,
    issuerCommonName: 'AIM VAULT Root Provenance & C2PA Signing Authority',
    createdAt: auth.createdAt,
  };
}

export function signPayloadEd25519(params: {
  entityType: SignedEntityType;
  entityId: string;
  payload: unknown;
}): Ed25519SignatureReceipt {
  const auth = getOrCreateAuthority();
  const canonical = canonicalizeJson(params.payload);
  const canonicalBuf = Buffer.from(canonical, 'utf8');
  const payloadSha256 = crypto.createHash('sha256').update(canonicalBuf).digest('hex');
  const signature = crypto.sign(null, canonicalBuf, auth.privateKey);
  const signatureBase64 = signature.toString('base64');
  const attestationId = `ATT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const safeEntitySlug = params.entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'entity';

  return {
    attestationId,
    entityType: params.entityType,
    entityId: params.entityId,
    algorithm: 'Ed25519',
    keyId: auth.keyId,
    keyFingerprint: auth.keyFingerprint,
    keySource: auth.keySource,
    payloadSha256,
    signatureBase64,
    c2paClaimUrn: `urn:c2pa:aim-vault:ed25519:${safeEntitySlug}:${payloadSha256.slice(0, 12)}`,
    signedAt: new Date().toISOString(),
    publicKeyPem: auth.publicKeyPem,
  };
}

export function verifyPayloadEd25519(params: {
  payload: unknown;
  signatureBase64: string;
  publicKeyPem?: string;
}): {
  valid: boolean;
  payloadSha256: string;
  keyFingerprint: string;
  reason?: string;
} {
  const auth = getOrCreateAuthority();
  const canonical = canonicalizeJson(params.payload);
  const canonicalBuf = Buffer.from(canonical, 'utf8');
  const payloadSha256 = crypto.createHash('sha256').update(canonicalBuf).digest('hex');

  try {
    let verifyKey = auth.publicKey;
    let keyFingerprint = auth.keyFingerprint;

    if (params.publicKeyPem && params.publicKeyPem.trim()) {
      const normalized = params.publicKeyPem.replace(/\\n/g, '\n').trim();
      verifyKey = crypto.createPublicKey({ key: normalized, format: 'pem' });
      if (verifyKey.asymmetricKeyType !== 'ed25519') {
        return {
          valid: false,
          payloadSha256,
          keyFingerprint: '',
          reason: 'Supplied public key is not an Ed25519 key.',
        };
      }
      keyFingerprint = crypto
        .createHash('sha256')
        .update(verifyKey.export({ type: 'spki', format: 'der' }))
        .digest('hex');
    }

    const sigBuf = Buffer.from(params.signatureBase64, 'base64');
    if (sigBuf.length !== 64) {
      return {
        valid: false,
        payloadSha256,
        keyFingerprint,
        reason: `Invalid Ed25519 signature length (${sigBuf.length} bytes; expected 64).`,
      };
    }

    const valid = crypto.verify(null, canonicalBuf, verifyKey, sigBuf);
    return {
      valid,
      payloadSha256,
      keyFingerprint,
      reason: valid ? undefined : 'Cryptographic signature mismatch (payload or signature modified).',
    };
  } catch (err: unknown) {
    return {
      valid: false,
      payloadSha256,
      keyFingerprint: auth.keyFingerprint,
      reason: err instanceof Error ? err.message : 'Verification failed.',
    };
  }
}
