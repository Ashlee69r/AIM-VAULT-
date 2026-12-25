/**
 * AIM VAULT — Cloud Persistence & Multi-User RBAC Workstation Modal
 * Backed by Firebase Authentication (Google Sign-In) and Cloud Firestore with
 * hardened Eight-Pillar security rules & split-PII profile isolation.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Cloud,
  LogIn,
  LogOut,
  RefreshCw,
  UploadCloud,
  Users,
  ShieldCheck,
  UserPlus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
} from 'lucide-react';
import {
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  getFirebaseConnectionStatus,
  signInWithGoogle,
  signOutVaultUser,
} from '../services/firebase';
import {
  bootstrapCloudUserAndVault,
  canRoleWriteVault,
  CloudCryptoAttestation,
  CloudSongRecord,
  CloudUserProfile,
  CloudVaultMember,
  CloudVaultSummary,
  fetchCloudVaultSnapshot,
  pushLocalVaultToCloud,
  removeVaultMember,
  upsertVaultMember,
  VaultRole,
} from '../services/cloudVault';
import { aimVaultStore } from '../services/store';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
}

const ROLE_OPTIONS: { value: VaultRole; label: string; perms: string }[] = [
  { value: 'LABEL_ADMIN', label: 'Label Admin', perms: 'Full vault sync, RBAC management & signing' },
  { value: 'MASTERING_ENGINEER', label: 'Mastering Engineer', perms: 'Audio forensic sync & Ed25519 sealing' },
  { value: 'RIGHTS_ATTORNEY', label: 'Rights Attorney', perms: 'Catalogue splits, certs & audit append' },
  { value: 'AUDITOR', label: 'Read-Only Auditor', perms: 'Read-only access to vault evidence & ledger' },
];

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  onClose,
  user,
  authReady,
}) => {
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [vault, setVault] = useState<CloudVaultSummary | null>(null);
  const [cloudSongs, setCloudSongs] = useState<CloudSongRecord[]>([]);
  const [members, setMembers] = useState<CloudVaultMember[]>([]);
  const [attestations, setAttestations] = useState<CloudCryptoAttestation[]>([]);
  const [cloudAuditCount, setCloudAuditCount] = useState(0);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add/update RBAC member form
  const [newMemberUid, setNewMemberUid] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<VaultRole>('MASTERING_ENGINEER');
  const [copiedFlag, setCopiedFlag] = useState<'uid' | 'invite' | null>(null);

  const loadCloudState = useCallback(async (activeUser: User) => {
    setBusyAction('loading');
    setNotice(null);
    try {
      const { profile: loadedProfile, vault: loadedVault } = await bootstrapCloudUserAndVault(activeUser);
      setProfile(loadedProfile);
      setVault(loadedVault);

      const snapshot = await fetchCloudVaultSnapshot(loadedVault.vaultId);
      setCloudSongs(snapshot.songs);
      setMembers(snapshot.members);
      setAttestations(snapshot.attestations);
      setCloudAuditCount(snapshot.auditCount);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load Cloud Vault state.',
      });
    } finally {
      setBusyAction(null);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !authReady) return;
    if (user) {
      void loadCloudState(user);
    } else {
      setProfile(null);
      setVault(null);
      setCloudSongs([]);
      setMembers([]);
      setAttestations([]);
      setCloudAuditCount(0);
    }
  }, [isOpen, authReady, user, loadCloudState]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setBusyAction('signin');
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Google Sign-In was cancelled or blocked.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    setNotice(null);
    try {
      await signOutVaultUser();
      setNotice({ type: 'success', text: 'Signed out. Local-first vault remains safely preserved.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Sign-out failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncToCloud = async () => {
    if (!user || !vault) return;
    setBusyAction('sync');
    setNotice(null);
    try {
      const res = await pushLocalVaultToCloud({
        vaultId: vault.vaultId,
        user,
        songs: aimVaultStore.getSongs(),
        auditEvents: aimVaultStore.getAuditLog(),
      });
      const snapshot = await fetchCloudVaultSnapshot(vault.vaultId);
      setCloudSongs(snapshot.songs);
      setMembers(snapshot.members);
      setAttestations(snapshot.attestations);
      setCloudAuditCount(snapshot.auditCount);
      setNotice({
        type: 'success',
        text: `Synced ${res.syncedSongs} song provenance records and ${res.syncedAuditEvents} new immutable audit blocks to Cloud Firestore.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cloud Vault sync failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !vault || !newMemberUid.trim() || !newMemberName.trim()) return;
    setBusyAction('member');
    setNotice(null);
    try {
      await upsertVaultMember({
        vaultId: vault.vaultId,
        memberUid: newMemberUid.trim(),
        displayName: newMemberName.trim(),
        role: newMemberRole,
        addedByUid: user.uid,
      });
      setNewMemberUid('');
      setNewMemberName('');
      const snapshot = await fetchCloudVaultSnapshot(vault.vaultId);
      setMembers(snapshot.members);
      setNotice({ type: 'success', text: 'RBAC member role updated in Cloud Firestore.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update team member.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangeMemberRole = async (member: CloudVaultMember, nextRole: VaultRole) => {
    if (!user || !vault || member.role === nextRole) return;
    setBusyAction('member');
    setNotice(null);
    try {
      await upsertVaultMember({
        vaultId: vault.vaultId,
        memberUid: member.uid,
        displayName: member.displayName,
        role: nextRole,
        addedByUid: user.uid,
      });
      const snapshot = await fetchCloudVaultSnapshot(vault.vaultId);
      setMembers(snapshot.members);
      setNotice({
        type: 'success',
        text: `Updated ${member.displayName} role to ${nextRole} in Cloud Firestore.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update member role.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyUid = () => {
    if (!user) return;
    void navigator.clipboard.writeText(user.uid);
    setCopiedFlag('uid');
    setTimeout(() => setCopiedFlag(null), 1800);
  };

  const handleCopyTeamInvite = () => {
    if (!vault || !user) return;
    const inviteText = [
      `AIM VAULT — Team Collaborator Onboarding Invite`,
      `Vault: ${vault.name} (${vault.vaultId})`,
      `App URL: ${window.location.origin}`,
      `Steps to join:`,
      `1. Open ${window.location.origin} and click "Cloud RBAC" in the top bar.`,
      `2. Sign in with Google and click "Copy My UID".`,
      `3. Send your UID back to ${profile?.displayName || user.email} to be granted your RBAC role (LABEL_ADMIN / MASTERING_ENGINEER / RIGHTS_ATTORNEY / AUDITOR).`,
    ].join('\n');
    void navigator.clipboard.writeText(inviteText);
    setCopiedFlag('invite');
    setTimeout(() => setCopiedFlag(null), 2000);
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!vault) return;
    setBusyAction('member');
    setNotice(null);
    try {
      await removeVaultMember(vault.vaultId, memberUid);
      const snapshot = await fetchCloudVaultSnapshot(vault.vaultId);
      setMembers(snapshot.members);
      setNotice({ type: 'success', text: `Revoked RBAC access for member ${memberUid}.` });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to revoke member access.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const canManageTeam = Boolean(
    user && vault && (vault.ownerId === user.uid || profile?.role === 'LABEL_ADMIN')
  );
  const canWrite = Boolean(
    user && vault && (vault.ownerId === user.uid || canRoleWriteVault(profile?.role))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Cloud Persistence &amp; Multi-User RBAC Sync (Firebase Firestore)
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                Project: {FIREBASE_PROJECT_ID} · DB: {FIREBASE_DATABASE_ID.slice(0, 26)}... · Link: {getFirebaseConnectionStatus()}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {notice && (
            <div
              className={`p-3 rounded-lg border text-xs font-mono flex items-start gap-2 ${
                notice.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-800 text-rose-200'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span className="break-words">{notice.text}</span>
            </div>
          )}

          {!user ? (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-400 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-bold text-slate-100">
                  Sign in with Google to Enable Cloud Vault Sync &amp; Team RBAC
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Synchronize immutable song provenance, append-only audit blocks, and Ed25519 C2PA attestations across devices with role-based access enforced by Firestore security rules.
                </p>
              </div>
              <button
                onClick={handleSignIn}
                disabled={busyAction === 'signin'}
                className="px-5 py-2.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md inline-flex items-center gap-2 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                {busyAction === 'signin' ? 'Opening Google Sign-In...' : 'Sign In with Google'}
              </button>
            </div>
          ) : (
            <>
              {/* Signed-In Identity & Sync Actions */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-100">
                      {profile?.displayName || user.displayName || 'Vault Operator'}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                      {profile?.role || 'LOADING'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {user.email}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
                    <span>
                      Vault ID: <span className="text-slate-200">{vault?.vaultId || '—'}</span>
                    </span>
                    <span>·</span>
                    <span>
                      UID: <span className="text-slate-300">{user.uid}</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUid}
                      className="px-1.5 py-0.5 text-[10px] rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 inline-flex items-center gap-1"
                    >
                      {copiedFlag === 'uid' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {copiedFlag === 'uid' ? 'Copied UID' : 'Copy My UID'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => loadCloudState(user)}
                    disabled={busyAction !== null}
                    className="px-3 py-1.5 text-xs font-mono text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'loading' ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  {canWrite && (
                    <button
                      onClick={handleSyncToCloud}
                      disabled={busyAction !== null}
                      className="px-3.5 py-1.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      {busyAction === 'sync' ? 'Syncing...' : 'Sync Local Vault to Cloud'}
                    </button>
                  )}
                  <button
                    onClick={handleSignOut}
                    disabled={busyAction !== null}
                    className="px-3 py-1.5 text-xs font-mono text-rose-300 bg-rose-950/40 hover:bg-rose-900/50 border border-rose-800/70 rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>

              {/* Cloud Vault KPI Strip */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] text-slate-500 uppercase">Cloud Songs</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">{cloudSongs.length}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] text-slate-500 uppercase">Immutable Audit Blocks</div>
                  <div className="text-lg font-bold text-emerald-400 mt-0.5">{cloudAuditCount}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] text-slate-500 uppercase">Ed25519 Attestations</div>
                  <div className="text-lg font-bold text-sky-400 mt-0.5">{attestations.length}</div>
                </div>
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] text-slate-500 uppercase">RBAC Team Members</div>
                  <div className="text-lg font-bold text-amber-300 mt-0.5">{members.length + 1}</div>
                </div>
              </div>

              {/* Cloud Synced Songs Table */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
                  <span className="font-semibold text-slate-200">Cloud-Synced Catalogue Records (Non-Destructive)</span>
                  <span className="text-[10px] text-slate-500">/vaults/{vault?.vaultId}/songs</span>
                </div>
                {cloudSongs.length === 0 ? (
                  <div className="p-5 text-xs text-slate-500 text-center font-mono">
                    No songs pushed to Firestore yet. Click &ldquo;Sync Local Vault to Cloud&rdquo; above.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70 max-h-48 overflow-y-auto">
                    {cloudSongs.map(s => (
                      <div key={s.songId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono">
                        <div className="min-w-0">
                          <div className="text-slate-100 font-semibold truncate">
                            {s.title} <span className="text-slate-400 font-normal">— {s.artist}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {s.songId} · SHA-256: {s.masterSha256.slice(0, 18)}... · {s.versionCount} ver · {s.stemCount} stems
                          </div>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] rounded bg-emerald-950/60 border border-emerald-800/80 text-emerald-300 whitespace-nowrap">
                          {s.certificateTier}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Immutable Ed25519 Cloud Attestations */}
              {attestations.length > 0 && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                      Immutable Ed25519 Cloud Attestations
                    </span>
                    <span className="text-[10px] text-slate-500">Append-Only</span>
                  </div>
                  <div className="divide-y divide-slate-800/70 max-h-36 overflow-y-auto">
                    {attestations.map(att => (
                      <div key={att.attestationId} className="px-4 py-2 text-[11px] font-mono flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-slate-200 truncate">
                            {att.entityType} · {att.entityId}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {att.c2paClaimUrn} · Sig: {att.signatureBase64.slice(0, 22)}...
                          </div>
                        </div>
                        <span className="text-[10px] text-emerald-400 font-bold whitespace-nowrap">
                          {att.algorithm} SEALED
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Team RBAC Access Control */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                    <Users className="w-4 h-4 text-sky-400" />
                    Multi-User Team Invite &amp; RBAC Access Control
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyTeamInvite}
                      className="px-2.5 py-1 text-[10px] font-mono text-sky-300 bg-sky-950/60 hover:bg-sky-900/70 border border-sky-800 rounded inline-flex items-center gap-1"
                    >
                      {copiedFlag === 'invite' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      {copiedFlag === 'invite' ? 'Copied Onboarding Invite' : 'Copy Team Invite Guide'}
                    </button>
                    <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
                      /vaults/{vault?.vaultId}/members
                    </span>
                  </div>
                </div>

                {/* Role Permissions Matrix */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[10px] font-mono">
                  {ROLE_OPTIONS.map(opt => (
                    <div key={opt.value} className="p-2 rounded bg-slate-900/70 border border-slate-800 space-y-0.5">
                      <div className="text-sky-300 font-bold">{opt.label}</div>
                      <div className="text-slate-400 font-sans leading-snug">{opt.perms}</div>
                    </div>
                  ))}
                </div>

                {canManageTeam && (
                  <form onSubmit={handleAddMember} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={newMemberUid}
                      onChange={e => setNewMemberUid(e.target.value)}
                      placeholder="Collaborator Firebase UID"
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      required
                    />
                    <input
                      type="text"
                      value={newMemberName}
                      onChange={e => setNewMemberName(e.target.value)}
                      placeholder="Display Name"
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      required
                    />
                    <select
                      value={newMemberRole}
                      onChange={e => setNewMemberRole(e.target.value as VaultRole)}
                      className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
                    >
                      {ROLE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={busyAction === 'member'}
                      className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-50 rounded inline-flex items-center justify-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Grant Role
                    </button>
                  </form>
                )}

                <div className="space-y-1.5 text-xs font-mono">
                  <div className="px-3 py-2 rounded bg-slate-900/80 border border-slate-800 flex items-center justify-between">
                    <span>
                      <strong className="text-slate-100">{profile?.displayName}</strong>{' '}
                      <span className="text-slate-500">(Vault Owner)</span>
                    </span>
                    <span className="text-emerald-400 font-bold">{profile?.role}</span>
                  </div>
                  {members.map(m => (
                    <div
                      key={m.uid}
                      className="px-3 py-2 rounded bg-slate-900/50 border border-slate-800/80 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="truncate">
                        <span className="text-slate-200">{m.displayName}</span>{' '}
                        <span className="text-[10px] text-slate-500">({m.uid})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {canManageTeam ? (
                          <select
                            value={m.role}
                            disabled={busyAction === 'member'}
                            onChange={e => void handleChangeMemberRole(m, e.target.value as VaultRole)}
                            className="bg-slate-800 text-sky-300 border border-slate-700 rounded px-2 py-0.5 text-[10px] font-mono focus:outline-none focus:border-emerald-500"
                            aria-label={`Change role for ${m.displayName}`}
                          >
                            {ROLE_OPTIONS.map(opt => (
                              <option key={opt.value} value={opt.value}>
                                {opt.value}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] rounded bg-slate-800 text-sky-300 border border-slate-700">
                            {m.role}
                          </span>
                        )}
                        {canManageTeam && (
                          <button
                            onClick={() => handleRemoveMember(m.uid)}
                            className="text-rose-400 hover:text-rose-300 p-1"
                            title="Revoke Vault Access"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Security: Eight-Pillar Firestore Rules + Isolated PII + Append-Only Audit</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 text-xs text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
