/**
 * AIM VAULT — Cryptographic and Hashing Services
 * Computes authentic SHA-256 digests via Web Crypto API and maintains tamper-evident audit chains.
 */

import { AimCertificate, AuditEvent } from '../types/aim';

export type AimIdType =
  | 'SONG'
  | 'FILE'
  | 'VERSION'
  | 'EVIDENCE'
  | 'CERT'
  | 'SCAN'
  | 'RELEASE'
  | 'AUDIT'
  | 'PARTY'
  | 'LOC'
  | 'LYR'
  | 'MONEY'
  | 'LIC'
  | 'VAL'
  | 'FP'
  | 'DELIVERY'
  | 'STEM';

let idCounters: Record<string, number> = {
  SONG: 104,
  FILE: 218,
  VERSION: 312,
  EVIDENCE: 419,
  CERT: 508,
  SCAN: 614,
  RELEASE: 709,
  AUDIT: 950,
  PARTY: 150,
  LOC: 200,
  LYR: 100,
  MONEY: 100,
  LIC: 100,
  VAL: 100,
  FP: 100,
  DELIVERY: 100,
  STEM: 200,
};

export function generateStableId(type: AimIdType): string {
  const current = (idCounters[type] = (idCounters[type] || 100) + 1);
  const padded = String(current).padStart(6, '0');
  return `AIM-${type}-${padded}`;
}

export function syncIdCounters(existingIds: string[]) {
  for (const id of existingIds) {
    const match = id.match(/^AIM-([A-Z]+)-(\d+)$/);
    if (match) {
      const type = match[1];
      const num = parseInt(match[2], 10);
      if (idCounters[type] === undefined || num >= idCounters[type]) {
        idCounters[type] = num + 1;
      }
    }
  }
}

/**
 * Snapshot & restore counters (used by isolated QA test sandboxes)
 */
export function snapshotIdCounters(): Record<string, number> {
  return { ...idCounters };
}

export function restoreIdCounters(snapshot: Record<string, number>) {
  idCounters = { ...snapshot };
}

/**
 * Calculates genuine SHA-256 hash using the standard Web Crypto API.
 */
export async function calculateSha256(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  let buffer: ArrayBuffer;
  if (typeof data === 'string') {
    const encoder = new TextEncoder();
    const encoded = encoder.encode(data);
    buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) as ArrayBuffer;
  } else if (data instanceof Uint8Array) {
    buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  } else {
    buffer = data;
  }

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(digest));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  return fallbackSha256(new Uint8Array(buffer));
}

export async function calculateFileSha256(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  return calculateSha256(arrayBuffer);
}

/**
 * Computes tamper-evident audit hash chained to previous event hash.
 * Strips undefined keys for strict determinism across serialization boundaries.
 */
export async function buildChainHash(
  previousHash: string,
  payload: Record<string, unknown>
): Promise<string> {
  const cleanPayload: Record<string, unknown> = {};
  for (const key of Object.keys(payload).sort()) {
    if (payload[key] !== undefined) {
      cleanPayload[key] = payload[key];
    }
  }
  const serialized = JSON.stringify(cleanPayload);
  const input = `${previousHash}::${serialized}`;
  return calculateSha256(input);
}

/**
 * Builds canonical payload for certificate signing and signature verification.
 */
export function buildCertificatePayload(certificate: Omit<AimCertificate, 'signatureHash' | 'isCurrent' | 'supersededAt' | 'supersededByCertId'>) {
  return {
    certificateId: certificate.certificateId,
    songId: certificate.songId,
    versionId: certificate.versionId,
    tier: certificate.tier,
    tierLevel: certificate.tierLevel,
    versionNumber: certificate.versionNumber,
    issuedAt: certificate.issuedAt,
    issuer: certificate.issuer,
    examinedHashes: certificate.examinedHashes,
    legalDisclaimer: certificate.legalDisclaimer,
  };
}

export async function signCertificatePayload(
  certificate: Omit<AimCertificate, 'signatureHash' | 'isCurrent' | 'supersededAt' | 'supersededByCertId'>
): Promise<string> {
  return calculateSha256(JSON.stringify(buildCertificatePayload(certificate)));
}

/**
 * Cryptographically verifies that a certificate's signature matches its examined contents
 */
export async function verifyCertificateSignature(certificate: AimCertificate): Promise<boolean> {
  const computedHash = await signCertificatePayload(certificate);
  return computedHash === certificate.signatureHash;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenIndex: number;
  failureType: 'NONE' | 'LINK_MISMATCH' | 'PAYLOAD_HASH_MISMATCH';
  brokenAuditId?: string;
}

/**
 * Full mathematical verification of every block in an audit trail:
 * Verifies both parent linkage AND recomputed SHA-256 payload digest.
 */
export async function verifyFullAuditChain(events: AuditEvent[]): Promise<AuditChainVerificationResult> {
  if (events.length === 0) {
    return { valid: true, checkedCount: 0, brokenIndex: -1, failureType: 'NONE' };
  }

  for (let i = 0; i < events.length; i++) {
    const curr = events[i];
    const expectedPrev =
      i === 0
        ? '0000000000000000000000000000000000000000000000000000000000000000'
        : events[i - 1].eventHash;

    if (curr.previousEventHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        failureType: 'LINK_MISMATCH',
        brokenAuditId: curr.auditId,
      };
    }

    const expectedHash = await buildChainHash(curr.previousEventHash, {
      auditId: curr.auditId,
      timestamp: curr.timestamp,
      actor: curr.actor,
      entityType: curr.entityType,
      entityId: curr.entityId,
      action: curr.action,
      previousState: curr.previousState,
      newState: curr.newState,
      evidenceRefId: curr.evidenceRefId,
    });

    if (curr.eventHash !== expectedHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenIndex: i,
        failureType: 'PAYLOAD_HASH_MISMATCH',
        brokenAuditId: curr.auditId,
      };
    }
  }

  return {
    valid: true,
    checkedCount: events.length,
    brokenIndex: -1,
    failureType: 'NONE',
  };
}

/**
 * Escapes XML special characters so metadata interpolated into DDEX ERN manifests
 * cannot break XML well-formedness or inject unexpected tags.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Escapes CSV cells per RFC 4180 and neutralizes leading spreadsheet formula prefixes
 * (=, +, -, @, tab, CR) so exported royalty ledgers cannot execute formulas in Excel/Sheets.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Lightweight software SHA-256 implementation fallback
 */
function fallbackSha256(bytes: Uint8Array): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

  const length = bytes.length;
  const bitLength = length * 8;
  const paddingLength = ((56 - ((length + 1) % 64)) + 64) % 64;
  const totalLength = length + 1 + paddingLength + 8;
  const padded = new Uint8Array(totalLength);
  padded.set(bytes);
  padded[length] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLengthHigh = Math.floor(bitLength / 0x100000000);
  const bitLengthLow = bitLength >>> 0;
  view.setUint32(totalLength - 8, bitLengthHigh, false);
  view.setUint32(totalLength - 4, bitLengthLow, false);

  const W = new Uint32Array(64);
  for (let i = 0; i < totalLength; i += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] = view.getUint32(i + t * 4, false);
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rightRotate(W[t - 15], 7) ^ rightRotate(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rightRotate(W[t - 2], 17) ^ rightRotate(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const parts = [h0, h1, h2, h3, h4, h5, h6, h7];
  return parts.map(val => val.toString(16).padStart(8, '0')).join('');
}
