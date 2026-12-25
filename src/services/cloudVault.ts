/**
 * AIM VAULT — Cloud Persistence & Multi-User RBAC Sync Service (Firestore)
 * Enforces firebase-blueprint.json structural & maxLength invariants before writes.
 */

import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { AuditEvent, Song } from '../types/aim';
import { aimVaultStore } from './store';

export type VaultRole = 'LABEL_ADMIN' | 'MASTERING_ENGINEER' | 'RIGHTS_ATTORNEY' | 'AUDITOR';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  role: VaultRole;
  organization: string;
  email?: string;
}

export interface CloudVaultSummary {
  vaultId: string;
  name: string;
  organization: string;
  ownerId: string;
}

export interface CloudVaultMember {
  uid: string;
  vaultId: string;
  displayName: string;
  role: VaultRole;
  addedBy: string;
}

export interface CloudSongRecord {
  songId: string;
  vaultId: string;
  ownerId: string;
  title: string;
  artist: string;
  label: string;
  genre: string;
  isrc?: string;
  creationYear: number;
  masterSha256: string;
  certificateTier: string;
  humanContributionPercent: number;
  versionCount: number;
  stemCount: number;
  totalRoyaltiesGross: number;
  mediaType?: 'audio_master' | 'midi_multitrack' | 'daw_project_archive';
  midiTrackCount?: number;
  dawEntryCount?: number;
  dawType?: string;
  archiveManifestSha256?: string;
  updatedAtIso?: string;
}

export interface CloudCryptoAttestation {
  attestationId: string;
  vaultId: string;
  ownerId: string;
  entityType: 'C2PA_MANIFEST' | 'AIM_CERTIFICATE' | 'AUDIO_BATCH_JOB';
  entityId: string;
  algorithm: 'Ed25519';
  keyFingerprint: string;
  payloadSha256: string;
  signatureBase64: string;
  c2paClaimUrn: string;
  createdAtIso?: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_SHA256_REGEX = /^[a-fA-F0-9]{64}$/;
const BOOTSTRAP_ADMIN_EMAIL = 'ashleeai69r@gmail.com';
const FALLBACK_SHA256 = '0'.repeat(64);

function clampString(value: string | undefined | null, fallback: string, maxLen: number): string {
  const cleaned = (value || '').trim();
  const base = cleaned.length > 0 ? cleaned : fallback;
  return base.slice(0, maxLen);
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'ID'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

function normalizeSha256(hash: string | undefined): string {
  if (hash && VALID_SHA256_REGEX.test(hash)) return hash.toLowerCase();
  return FALLBACK_SHA256;
}

function timestampToIso(val: unknown): string | undefined {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

export function canRoleWriteVault(role: VaultRole | undefined): boolean {
  return (
    role === 'LABEL_ADMIN' ||
    role === 'MASTERING_ENGINEER' ||
    role === 'RIGHTS_ATTORNEY'
  );
}

/**
 * Ensures the signed-in user has a profile at /users/{uid}, isolated PII contact at
 * /users/{uid}/private/contact, and a default organization vault at /vaults/{vaultId}.
 */
export async function bootstrapCloudUserAndVault(user: User): Promise<{
  profile: CloudUserProfile;
  vault: CloudVaultSummary;
}> {
  const uid = sanitizeFirestoreId(user.uid, 'USR');
  const userPath = `users/${uid}`;
  const isBootstrapAdmin =
    Boolean(user.emailVerified) &&
    (user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

  let profile: CloudUserProfile;

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const data = snap.data();
      profile = {
        uid,
        displayName: clampString(data.displayName as string, user.displayName || 'Vault Operator', 120),
        role: (data.role as VaultRole) || (isBootstrapAdmin ? 'LABEL_ADMIN' : 'AUDITOR'),
        organization: clampString(data.organization as string, 'AIM Vault Studio', 120),
        email: user.email || undefined,
      };
    } else {
      const assignedRole: VaultRole = isBootstrapAdmin ? 'LABEL_ADMIN' : 'AUDITOR';
      const displayName = clampString(user.displayName || user.email?.split('@')[0], 'Vault Operator', 120);
      const organization = isBootstrapAdmin ? 'AIM Vault Root Authority' : 'Independent Label Workspace';

      await setDoc(doc(db, 'users', uid), {
        uid,
        displayName,
        role: assignedRole,
        organization,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      profile = {
        uid,
        displayName,
        role: assignedRole,
        organization,
        email: user.email || undefined,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Write isolated PII email record strictly under /users/{uid}/private/contact
  if (user.email) {
    const privatePath = `users/${uid}/private/contact`;
    try {
      const contactRef = doc(db, 'users', uid, 'private', 'contact');
      const contactSnap = await getDoc(contactRef);
      if (contactSnap.exists()) {
        await updateDoc(contactRef, {
          email: clampString(user.email, 'unknown@example.com', 254),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(contactRef, {
          uid,
          email: clampString(user.email, 'unknown@example.com', 254),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }

  // Ensure default organization vault exists for this user
  const vaultId = sanitizeFirestoreId(`vault_${uid.slice(0, 20)}`, 'vault');
  const vaultPath = `vaults/${vaultId}`;
  let vault: CloudVaultSummary;

  try {
    const vaultRef = doc(db, 'vaults', vaultId);
    const vaultSnap = await getDoc(vaultRef);
    if (vaultSnap.exists()) {
      const d = vaultSnap.data();
      vault = {
        vaultId,
        name: clampString(d.name as string, 'Primary Evidence Vault', 120),
        organization: clampString(d.organization as string, profile.organization, 120),
        ownerId: String(d.ownerId || uid),
      };
    } else {
      const name = clampString(`${profile.displayName} Vault`, 'Primary Evidence Vault', 120);
      await setDoc(vaultRef, {
        vaultId,
        name,
        organization: profile.organization,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      vault = {
        vaultId,
        name,
        organization: profile.organization,
        ownerId: uid,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, vaultPath);
  }

  return { profile, vault };
}

/**
 * Fetches cloud songs, vault RBAC members, and Ed25519 cryptographic attestations (bounded by limit).
 */
export async function fetchCloudVaultSnapshot(vaultId: string): Promise<{
  songs: CloudSongRecord[];
  members: CloudVaultMember[];
  attestations: CloudCryptoAttestation[];
  auditCount: number;
}> {
  const safeVaultId = sanitizeFirestoreId(vaultId, 'vault');

  let songs: CloudSongRecord[] = [];
  const songsPath = `vaults/${safeVaultId}/songs`;
  try {
    const songsQ = query(
      collection(db, 'vaults', safeVaultId, 'songs'),
      where('vaultId', '==', safeVaultId),
      limit(50)
    );
    const snap = await getDocs(songsQ);
    songs = snap.docs.map(d => {
      const data = d.data();
      return {
        songId: String(data.songId || d.id),
        vaultId: safeVaultId,
        ownerId: String(data.ownerId || ''),
        title: String(data.title || 'Untitled'),
        artist: String(data.artist || 'Unknown'),
        label: String(data.label || 'Independent'),
        genre: String(data.genre || 'Unspecified'),
        isrc: typeof data.isrc === 'string' ? data.isrc : undefined,
        creationYear: Number(data.creationYear || 2026),
        masterSha256: String(data.masterSha256 || FALLBACK_SHA256),
        certificateTier: String(data.certificateTier || 'AIM Registered'),
        humanContributionPercent: Number(data.humanContributionPercent ?? 100),
        versionCount: Number(data.versionCount ?? 1),
        stemCount: Number(data.stemCount ?? 0),
        totalRoyaltiesGross: Number(data.totalRoyaltiesGross ?? 0),
        mediaType:
          data.mediaType === 'midi_multitrack' || data.mediaType === 'daw_project_archive'
            ? data.mediaType
            : 'audio_master',
        midiTrackCount: typeof data.midiTrackCount === 'number' ? data.midiTrackCount : undefined,
        dawEntryCount: typeof data.dawEntryCount === 'number' ? data.dawEntryCount : undefined,
        dawType: typeof data.dawType === 'string' ? data.dawType : undefined,
        archiveManifestSha256:
          typeof data.archiveManifestSha256 === 'string' ? data.archiveManifestSha256 : undefined,
        updatedAtIso: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, songsPath);
  }

  let members: CloudVaultMember[] = [];
  const membersPath = `vaults/${safeVaultId}/members`;
  try {
    const membersQ = query(
      collection(db, 'vaults', safeVaultId, 'members'),
      limit(50)
    );
    const snap = await getDocs(membersQ);
    members = snap.docs.map(d => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        vaultId: safeVaultId,
        displayName: String(data.displayName || 'Member'),
        role: (data.role as VaultRole) || 'AUDITOR',
        addedBy: String(data.addedBy || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, membersPath);
  }

  let attestations: CloudCryptoAttestation[] = [];
  const attPath = `vaults/${safeVaultId}/cryptoAttestations`;
  try {
    const attQ = query(
      collection(db, 'vaults', safeVaultId, 'cryptoAttestations'),
      where('vaultId', '==', safeVaultId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(attQ);
    attestations = snap.docs.map(d => {
      const data = d.data();
      return {
        attestationId: String(data.attestationId || d.id),
        vaultId: safeVaultId,
        ownerId: String(data.ownerId || ''),
        entityType: (data.entityType as CloudCryptoAttestation['entityType']) || 'AIM_CERTIFICATE',
        entityId: String(data.entityId || ''),
        algorithm: 'Ed25519',
        keyFingerprint: String(data.keyFingerprint || ''),
        payloadSha256: String(data.payloadSha256 || ''),
        signatureBase64: String(data.signatureBase64 || ''),
        c2paClaimUrn: String(data.c2paClaimUrn || ''),
        createdAtIso: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    // Fallback without orderBy if composite index is not yet built
    try {
      const fallbackQ = query(
        collection(db, 'vaults', safeVaultId, 'cryptoAttestations'),
        where('vaultId', '==', safeVaultId),
        limit(30)
      );
      const snap = await getDocs(fallbackQ);
      attestations = snap.docs.map(d => {
        const data = d.data();
        return {
          attestationId: String(data.attestationId || d.id),
          vaultId: safeVaultId,
          ownerId: String(data.ownerId || ''),
          entityType: (data.entityType as CloudCryptoAttestation['entityType']) || 'AIM_CERTIFICATE',
          entityId: String(data.entityId || ''),
          algorithm: 'Ed25519',
          keyFingerprint: String(data.keyFingerprint || ''),
          payloadSha256: String(data.payloadSha256 || ''),
          signatureBase64: String(data.signatureBase64 || ''),
          c2paClaimUrn: String(data.c2paClaimUrn || ''),
          createdAtIso: timestampToIso(data.createdAt),
        };
      });
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, attPath);
    }
  }

  let auditCount = 0;
  const auditPath = `vaults/${safeVaultId}/auditEvents`;
  try {
    const auditQ = query(
      collection(db, 'vaults', safeVaultId, 'auditEvents'),
      where('vaultId', '==', safeVaultId),
      limit(50)
    );
    const snap = await getDocs(auditQ);
    auditCount = snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, auditPath);
  }

  return { songs, members, attestations, auditCount };
}

/**
 * Synchronizes local AIM VAULT songs and latest audit blocks to Firestore (non-destructive).
 */
export async function pushLocalVaultToCloud(params: {
  vaultId: string;
  user: User;
  songs: Song[];
  auditEvents: AuditEvent[];
}): Promise<{ syncedSongs: number; syncedAuditEvents: number }> {
  const safeVaultId = sanitizeFirestoreId(params.vaultId, 'vault');
  const uid = sanitizeFirestoreId(params.user.uid, 'USR');
  let syncedSongs = 0;
  let syncedAuditEvents = 0;

  for (const song of params.songs.slice(0, 25)) {
    const songId = sanitizeFirestoreId(song.songId, 'SONG');
    const songPath = `vaults/${safeVaultId}/songs/${songId}`;
    const activeVer = song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
    const activeFile = activeVer ? aimVaultStore.getFileById(activeVer.fileId) : undefined;
    const latestCert = song.certificates.find(c => c.isCurrent) || song.certificates[0];
    const totalGross = song.moneyEvents.reduce((sum, m) => sum + (Number.isFinite(m.amountGross) ? m.amountGross : 0), 0);

    const payloadFields = {
      title: clampString(song.title, 'Untitled', 200),
      artist: clampString(song.artist, 'Unknown Artist', 200),
      label: clampString(song.label, 'Independent', 160),
      genre: clampString(song.genre, 'Unspecified', 120),
      ...(song.isrc ? { isrc: clampString(song.isrc, '', 40) } : {}),
      creationYear: Math.max(1900, Math.min(2100, Math.round(song.creationYear || 2026))),
      masterSha256: normalizeSha256(activeFile?.sha256),
      certificateTier: clampString(latestCert?.tier, 'AIM Registered', 64),
      humanContributionPercent: Math.max(
        0,
        Math.min(100, Math.round(song.aiCreation?.humanContributionPercentage ?? 100))
      ),
      versionCount: Math.max(1, Math.min(1000, song.versions.length)),
      stemCount: Math.max(0, Math.min(200, song.stems?.length ?? 0)),
      totalRoyaltiesGross: Math.max(0, Math.round(totalGross * 100) / 100),
      mediaType:
        activeFile?.mediaType === 'midi_multitrack' || activeFile?.mediaType === 'daw_project_archive'
          ? activeFile.mediaType
          : ('audio_master' as const),
      ...(activeFile?.midiForensics
        ? { midiTrackCount: Math.max(0, Math.min(512, activeFile.midiForensics.trackCount)) }
        : {}),
      ...(activeFile?.dawProjectForensics
        ? {
            dawEntryCount: Math.max(0, Math.min(5000, activeFile.dawProjectForensics.entryCount)),
            dawType: clampString(activeFile.dawProjectForensics.detectedDaw, 'Multi-DAW / Generic Project', 64),
            archiveManifestSha256: normalizeSha256(activeFile.dawProjectForensics.manifestSha256),
          }
        : {}),
    };

    try {
      const ref = doc(db, 'vaults', safeVaultId, 'songs', songId);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...payloadFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          songId,
          vaultId: safeVaultId,
          ownerId: uid,
          ...payloadFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      syncedSongs++;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, songPath);
    }
  }

  // Append recent immutable audit events that are not yet in Firestore
  const recentAudits = params.auditEvents.slice(-10);
  for (const ev of recentAudits) {
    const auditId = sanitizeFirestoreId(ev.auditId, 'AUDIT');
    const auditPath = `vaults/${safeVaultId}/auditEvents/${auditId}`;
    try {
      const ref = doc(db, 'vaults', safeVaultId, 'auditEvents', auditId);
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          auditId,
          vaultId: safeVaultId,
          actorUid: uid,
          actorName: clampString(ev.actor?.name, 'Vault Operator', 120),
          actorRole: clampString(ev.actor?.role, 'Operator', 64),
          entityType: clampString(ev.entityType, 'song', 64),
          entityId: clampString(ev.entityId, 'UNKNOWN', 128),
          action: clampString(ev.action, 'EVENT', 120),
          newState: clampString(ev.newState, 'Recorded', 1200),
          eventHash: normalizeSha256(ev.eventHash),
          previousEventHash: normalizeSha256(ev.previousEventHash),
          createdAt: serverTimestamp(),
        });
        syncedAuditEvents++;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, auditPath);
    }
  }

  return { syncedSongs, syncedAuditEvents };
}

/**
 * Adds or updates a team member's RBAC role inside a Vault.
 */
export async function upsertVaultMember(params: {
  vaultId: string;
  memberUid: string;
  displayName: string;
  role: VaultRole;
  addedByUid: string;
}): Promise<void> {
  const safeVaultId = sanitizeFirestoreId(params.vaultId, 'vault');
  const safeMemberUid = sanitizeFirestoreId(params.memberUid, 'USR');
  const path = `vaults/${safeVaultId}/members/${safeMemberUid}`;

  try {
    const ref = doc(db, 'vaults', safeVaultId, 'members', safeMemberUid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: clampString(params.displayName, 'Team Member', 120),
        role: params.role,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: safeMemberUid,
        vaultId: safeVaultId,
        displayName: clampString(params.displayName, 'Team Member', 120),
        role: params.role,
        addedBy: clampString(params.addedByUid, 'admin', 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeVaultMember(vaultId: string, memberUid: string): Promise<void> {
  const safeVaultId = sanitizeFirestoreId(vaultId, 'vault');
  const safeMemberUid = sanitizeFirestoreId(memberUid, 'USR');
  const path = `vaults/${safeVaultId}/members/${safeMemberUid}`;
  try {
    await deleteDoc(doc(db, 'vaults', safeVaultId, 'members', safeMemberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Persists an immutable Ed25519 cryptographic attestation into Firestore.
 */
export async function saveCryptoAttestationToCloud(params: {
  vaultId: string;
  user: User;
  attestationId: string;
  entityType: CloudCryptoAttestation['entityType'];
  entityId: string;
  keyFingerprint: string;
  payloadSha256: string;
  signatureBase64: string;
  c2paClaimUrn: string;
}): Promise<void> {
  const safeVaultId = sanitizeFirestoreId(params.vaultId, 'vault');
  const safeAttId = sanitizeFirestoreId(params.attestationId, 'ATT');
  const uid = sanitizeFirestoreId(params.user.uid, 'USR');
  const path = `vaults/${safeVaultId}/cryptoAttestations/${safeAttId}`;

  try {
    await setDoc(doc(db, 'vaults', safeVaultId, 'cryptoAttestations', safeAttId), {
      attestationId: safeAttId,
      vaultId: safeVaultId,
      ownerId: uid,
      entityType: params.entityType,
      entityId: clampString(params.entityId, 'UNKNOWN', 128),
      algorithm: 'Ed25519',
      keyFingerprint: clampString(params.keyFingerprint, 'UNKNOWN_KEY_FINGERPRINT', 128),
      payloadSha256: normalizeSha256(params.payloadSha256),
      signatureBase64: clampString(params.signatureBase64, '0'.repeat(64), 256),
      c2paClaimUrn: clampString(params.c2paClaimUrn, 'urn:c2pa:aim-vault:ed25519', 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
