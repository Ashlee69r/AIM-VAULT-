/**
 * AIM VAULT — Main Application Entry
 * Music Evidence & Provenance Infrastructure
 * Non-negotiables: Nothing is deleted. Evidence, not claims.
 */

import React, { useState, useEffect } from 'react';
import { Header, NavView } from './components/Header';
import { CatalogueView } from './components/CatalogueView';
import { SongDetailPage } from './components/SongDetailPage';
import { AudioLabStandaloneView } from './components/AudioLabStandaloneView';
import { EvidenceVaultView } from './components/EvidenceVaultView';
import { RightsRegistryView } from './components/RightsRegistryView';
import { CertificatesView } from './components/CertificatesView';
import { AuditTrailView } from './components/AuditTrailView';
import { MoneyLedgerView } from './components/MoneyLedgerView';
import { ProviderConnectorHub } from './components/ProviderConnectorHub';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { IngestModal } from './components/IngestModal';
import { CertificateModal } from './components/CertificateModal';
import { AutomatedTestsModal } from './components/AutomatedTestsModal';
import { EvidenceGraphModal } from './components/EvidenceGraphModal';
import { ReleaseReadinessModal } from './components/ReleaseReadinessModal';
import { PublicApiPlaygroundModal } from './components/PublicApiPlaygroundModal';
import { ArIntelligenceModal } from './components/ArIntelligenceModal';
import { CommercialLicenseModal } from './components/CommercialLicenseModal';
import { SecurityAuditModal } from './components/SecurityAuditModal';
import { BatchImportModal } from './components/BatchImportModal';
import { DocumentationModal } from './components/DocumentationModal';
import { CatalogueValuationModal } from './components/CatalogueValuationModal';
import { DevDocsModal } from './components/DevDocsModal';
import { CloudSyncModal } from './components/CloudSyncModal';
import { aimVaultStore } from './services/store';
import { subscribeToAuthState } from './services/firebase';
import type { User } from 'firebase/auth';
import { Song, VaultStats, WorkspaceMode } from './types/aim';
import { Download, Upload, Database, UserCheck, Sparkles, Scale, BookOpen, TrendingUp, Code2 } from 'lucide-react';

export default function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [stats, setStats] = useState<VaultStats>(aimVaultStore.getStats());
  const [currentView, setCurrentView] = useState<NavView>('catalogue');
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('label_workspace');

  // Modals
  const [isIngestOpen, setIsIngestOpen] = useState(false);
  const [isTestsOpen, setIsTestsOpen] = useState(false);
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [isReleaseCheckOpen, setIsReleaseCheckOpen] = useState(false);
  const [isApiPlaygroundOpen, setIsApiPlaygroundOpen] = useState(false);
  const [isArModalOpen, setIsArModalOpen] = useState(false);
  const [isCommercialLicenseOpen, setIsCommercialLicenseOpen] = useState(false);
  const [isSecurityAuditOpen, setIsSecurityAuditOpen] = useState(false);
  const [isBatchImportOpen, setIsBatchImportOpen] = useState(false);
  const [isDocsOpen, setIsDocsOpen] = useState(false);
  const [isValuationOpen, setIsValuationOpen] = useState(false);
  const [valuationTargetSongId, setValuationTargetSongId] = useState<string | undefined>(undefined);
  const [audioLabTargetSongId, setAudioLabTargetSongId] = useState<string | undefined>(undefined);
  const [isDevDocsOpen, setIsDevDocsOpen] = useState(false);
  const [isCloudSyncOpen, setIsCloudSyncOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [selectedCertId, setSelectedCertId] = useState<string | null>(null);
  const [ingestTargetSongId, setIngestTargetSongId] = useState<string | undefined>(undefined);
  const [vaultNotice, setVaultNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const unsubAuth = subscribeToAuthState(user => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsubAuth();
  }, []);

  // Sync state from store
  useEffect(() => {
    const update = () => {
      setSongs([...aimVaultStore.getSongs()]);
      setStats(aimVaultStore.getStats());
    };
    update();
    const unsubscribe = aimVaultStore.subscribe(update);
    return () => unsubscribe();
  }, []);

  // Global Escape key dismissal for any open modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedCertId) {
        setSelectedCertId(null);
      } else if (isIngestOpen) {
        setIsIngestOpen(false);
      } else if (isTestsOpen) {
        setIsTestsOpen(false);
      } else if (isGraphOpen) {
        setIsGraphOpen(false);
      } else if (isReleaseCheckOpen) {
        setIsReleaseCheckOpen(false);
      } else if (isApiPlaygroundOpen) {
        setIsApiPlaygroundOpen(false);
      } else if (isArModalOpen) {
        setIsArModalOpen(false);
      } else if (isCommercialLicenseOpen) {
        setIsCommercialLicenseOpen(false);
      } else if (isSecurityAuditOpen) {
        setIsSecurityAuditOpen(false);
      } else if (isBatchImportOpen) {
        setIsBatchImportOpen(false);
      } else if (isDocsOpen) {
        setIsDocsOpen(false);
      } else if (isValuationOpen) {
        setIsValuationOpen(false);
      } else if (isDevDocsOpen) {
        setIsDevDocsOpen(false);
      } else if (isCloudSyncOpen) {
        setIsCloudSyncOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedCertId,
    isIngestOpen,
    isTestsOpen,
    isGraphOpen,
    isReleaseCheckOpen,
    isApiPlaygroundOpen,
    isArModalOpen,
    isCommercialLicenseOpen,
    isSecurityAuditOpen,
    isBatchImportOpen,
    isDocsOpen,
    isValuationOpen,
    isDevDocsOpen,
    isCloudSyncOpen,
  ]);

  const handleSelectSong = (songId: string) => {
    setSelectedSongId(songId);
    const s = aimVaultStore.getSongById(songId);
    if (s) {
      setActiveVersionId(s.activeVersionId);
    }
    setCurrentView('song_detail');
  };

  // Filter songs if in Artist Workspace mode (e.g. Kaelen Vance catalogue)
  const displayedSongs =
    workspaceMode === 'artist_workspace'
      ? songs.filter(s => s.artist.includes('Kaelen') || s.rightsParties.some(p => p.name.includes('Vance')))
      : songs;

  const activeSong = selectedSongId
    ? aimVaultStore.getSongById(selectedSongId) || displayedSongs[0] || songs[0]
    : displayedSongs[0] || songs[0];
  const activeVersion = activeSong
    ? activeSong.versions.find(v => v.versionId === activeVersionId) ||
      activeSong.versions.find(v => v.versionId === activeSong.activeVersionId) ||
      activeSong.versions[0]
    : undefined;

  const currentCertificate = selectedCertId
    ? songs.flatMap(s => s.certificates).find(c => c.certificateId === selectedCertId) || null
    : null;
  const currentCertSong = currentCertificate
    ? songs.find(s => s.songId === currentCertificate.songId) || null
    : null;

  const handleExportArchive = async () => {
    const jsonStr = await aimVaultStore.exportVaultArchive();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `aim_vault_export_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRestoreArchive = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async e => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        setVaultNotice({
          type: 'error',
          message: 'Restore rejected: archive file exceeds the 25 MB maximum allowed size.',
        });
        return;
      }
      const text = await file.text();
      try {
        await aimVaultStore.restoreVaultArchive(text, {
          userId: 'USR-OPERATOR-01',
          name: 'Vault Administrator',
          role: 'Root Admin',
          organization: 'AIM Vault Core',
        });
        setVaultNotice({
          type: 'success',
          message: 'Vault database verified (SHA-256 manifest & audit chain intact) and restored from archive.',
        });
      } catch (err: unknown) {
        setVaultNotice({
          type: 'error',
          message: `Restore rejected: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    };
    input.click();
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-200 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Top Header */}
      <Header
        currentView={currentView}
        onNavigate={view => {
          setCurrentView(view);
          if (view !== 'song_detail') {
            setSelectedSongId(null);
          }
        }}
        onOpenIngest={() => {
          setIngestTargetSongId(undefined);
          setIsIngestOpen(true);
        }}
        onOpenTests={() => setIsTestsOpen(true)}
        onOpenGraph={() => setIsGraphOpen(true)}
        onOpenApi={() => setIsApiPlaygroundOpen(true)}
        onOpenReleaseCheck={() => setIsReleaseCheckOpen(true)}
        onOpenBatchImport={() => setIsBatchImportOpen(true)}
        onOpenSecurityAudit={() => setIsSecurityAuditOpen(true)}
        onOpenDocs={() => setIsDocsOpen(true)}
        onOpenValuation={() => {
          setValuationTargetSongId(undefined);
          setIsValuationOpen(true);
        }}
        onOpenDevDocs={() => setIsDevDocsOpen(true)}
        onOpenCloudSync={() => setIsCloudSyncOpen(true)}
        firebaseUser={firebaseUser}
        workspaceMode={workspaceMode}
        onToggleWorkspaceMode={mode => setWorkspaceMode(mode)}
        stats={stats}
      />

      {/* Artist Workspace Focused Banner */}
      {workspaceMode === 'artist_workspace' && (
        <div className="bg-emerald-950/20 border-b border-emerald-900/60 px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold text-slate-200">Artist Workspace Mode: Kaelen Vance</span>
              <span className="text-slate-400 font-mono">· Direct Author Holdings & Rights Splits</span>
            </div>

            <div className="flex items-center gap-2 font-mono text-[11px]">
              <button
                onClick={() => {
                  setValuationTargetSongId(undefined);
                  setIsValuationOpen(true);
                }}
                className="px-2.5 py-1 text-emerald-300 bg-emerald-950/60 border border-emerald-800 rounded hover:bg-emerald-900 transition-colors flex items-center gap-1"
                title="Valuate Artist Holdings in AUD"
              >
                <TrendingUp className="w-3 h-3 text-emerald-400" />
                Valuation (AUD)
              </button>

              <button
                onClick={() => setIsArModalOpen(true)}
                className="px-2.5 py-1 text-purple-300 bg-purple-950/60 border border-purple-800 rounded hover:bg-purple-900 transition-colors flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3 text-purple-400" />
                A&R Sync Assessment
              </button>

              <button
                onClick={() => setIsCommercialLicenseOpen(true)}
                className="px-2.5 py-1 text-sky-300 bg-sky-950/60 border border-sky-800 rounded hover:bg-sky-900 transition-colors flex items-center gap-1"
              >
                <Scale className="w-3 h-3 text-sky-400" />
                Issue Sync License
              </button>

              <button
                onClick={() => setIsReleaseCheckOpen(true)}
                className="px-2.5 py-1 text-emerald-300 bg-emerald-950/60 border border-emerald-800 rounded hover:bg-emerald-900 transition-colors"
              >
                Release Audit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking Vault Notification Banner */}
      {vaultNotice && (
        <div
          className={`px-6 py-2.5 border-b text-xs font-mono ${
            vaultNotice.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-200'
              : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
          }`}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <span>{vaultNotice.message}</span>
            <button
              onClick={() => setVaultNotice(null)}
              className="text-slate-300 hover:text-white underline text-[11px]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main View Area */}
      <main className="flex-1">
        {currentView === 'catalogue' && (
          <CatalogueView
            songs={displayedSongs}
            onSelectSong={handleSelectSong}
            onOpenIngest={() => {
              setIngestTargetSongId(undefined);
              setIsIngestOpen(true);
            }}
            onOpenValuation={(songId) => {
              setValuationTargetSongId(songId);
              setIsValuationOpen(true);
            }}
          />
        )}

        {currentView === 'song_detail' && activeSong && (
          <SongDetailPage
            song={activeSong}
            onBack={() => {
              setCurrentView('catalogue');
              setSelectedSongId(null);
            }}
            onSelectVersion={verId => setActiveVersionId(verId)}
            onOpenCertificate={certId => setSelectedCertId(certId)}
            onOpenIngestNewVersion={() => {
              setIngestTargetSongId(activeSong.songId);
              setIsIngestOpen(true);
            }}
            onOpenValuation={(songId) => {
              setValuationTargetSongId(songId);
              setIsValuationOpen(true);
            }}
            onOpenAudioLabIsolation={(songId) => {
              setAudioLabTargetSongId(songId);
              setCurrentView('audio_lab');
            }}
          />
        )}

        {currentView === 'audio_lab' && (
          <AudioLabStandaloneView
            songs={displayedSongs}
            initialSongId={audioLabTargetSongId}
            onOpenSongDetail={handleSelectSong}
          />
        )}

        {currentView === 'evidence_vault' && (
          <EvidenceVaultView
            songs={displayedSongs}
            onOpenSongDetail={handleSelectSong}
          />
        )}

        {currentView === 'rights_registry' && (
          <RightsRegistryView
            songs={displayedSongs}
            onOpenSongDetail={handleSelectSong}
          />
        )}

        {currentView === 'certificates' && (
          <CertificatesView
            songs={displayedSongs}
            onOpenCertificate={certId => setSelectedCertId(certId)}
            onOpenSongDetail={handleSelectSong}
          />
        )}

        {currentView === 'money_ledger' && (
          <MoneyLedgerView
            songs={displayedSongs}
            onOpenSongDetail={handleSelectSong}
            onOpenValuation={(songId) => {
              setValuationTargetSongId(songId);
              setIsValuationOpen(true);
            }}
          />
        )}

        {currentView === 'providers' && <ProviderConnectorHub firebaseUser={firebaseUser} />}

        {currentView === 'audit_trail' && <AuditTrailView />}
      </main>

      {/* Global Bottom Utilities Bar (Archive Export & Local DB Health) */}
      <div className="bg-[#05070a] border-t border-slate-900 px-6 py-2 text-[11px] font-mono text-slate-500 mb-14">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-400">
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>Local-First Vault: <strong className="text-slate-200">{stats.totalSongs}</strong> songs · <strong className="text-slate-200">{stats.totalFiles}</strong> files · <strong className="text-slate-200">{stats.totalCertificates}</strong> certificates</span>
            </span>

            {stats.totalRoyaltiesLogged > 0 && (
              <span className="text-emerald-400">
                EUR {stats.totalRoyaltiesLogged.toLocaleString()} logged in royalties
              </span>
            )}

            {stats.conflictingDetectionsCount > 0 && (
              <span className="text-amber-400 flex items-center gap-1">
                <span>{stats.conflictingDetectionsCount} conflicting AI detection result(s) retained</span>
              </span>
            )}

            {stats.missingLocationsCount > 0 && (
              <span className="text-amber-400">
                {stats.missingLocationsCount} location(s) flagged MISSING FROM STORAGE
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDevDocsOpen(true)}
              className="text-sky-400 hover:text-sky-300 flex items-center gap-1 hover:underline mr-1"
              title="Open Complete Developer Reference & API Documentation"
            >
              <Code2 className="w-3 h-3 text-sky-400" />
              Dev Docs
            </button>
            <span aria-hidden="true">·</span>
            <button
              onClick={() => setIsDocsOpen(true)}
              className="text-slate-400 hover:text-slate-200 flex items-center gap-1 hover:underline mr-1"
              title="Open Master Architecture Whitepaper"
            >
              <BookOpen className="w-3 h-3 text-purple-400" />
              Whitepaper
            </button>
            <span aria-hidden="true">·</span>
            <button
              onClick={handleExportArchive}
              className="text-slate-400 hover:text-slate-200 flex items-center gap-1 hover:underline"
              title="Export complete database archive with SHA-256 integrity manifest"
            >
              <Download className="w-3 h-3" />
              Export Backup JSON
            </button>
            <span aria-hidden="true">·</span>
            <button
              onClick={handleRestoreArchive}
              className="text-slate-400 hover:text-slate-200 flex items-center gap-1 hover:underline"
              title="Restore from JSON backup"
            >
              <Upload className="w-3 h-3" />
              Restore Backup
            </button>
          </div>
        </div>
      </div>

      {/* Audio Playback Bar */}
      <AudioPlayerBar
        activeSong={activeSong}
        activeVersion={activeVersion}
        onSelectVersion={verId => setActiveVersionId(verId)}
      />

      {/* Ingest Modal */}
      <IngestModal
        isOpen={isIngestOpen}
        onClose={() => setIsIngestOpen(false)}
        songs={songs}
        targetSongId={ingestTargetSongId}
        onSuccess={(songId, verId) => {
          setSelectedSongId(songId);
          setActiveVersionId(verId);
          setCurrentView('song_detail');
        }}
      />

      {/* Certificate Modal */}
      <CertificateModal
        certificate={currentCertificate}
        song={currentCertSong}
        onClose={() => setSelectedCertId(null)}
      />

      {/* Automated Tests Modal */}
      <AutomatedTestsModal
        isOpen={isTestsOpen}
        onClose={() => setIsTestsOpen(false)}
      />

      {/* Evidence Graph Modal */}
      <EvidenceGraphModal
        isOpen={isGraphOpen}
        onClose={() => setIsGraphOpen(false)}
        songs={songs}
        initialSongId={selectedSongId || songs[0]?.songId}
        onSelectSong={songId => {
          setSelectedSongId(songId);
          setCurrentView('song_detail');
        }}
      />

      {/* Release Readiness Modal */}
      <ReleaseReadinessModal
        isOpen={isReleaseCheckOpen}
        onClose={() => setIsReleaseCheckOpen(false)}
        song={activeSong}
        onOpenSongDetail={songId => {
          setSelectedSongId(songId);
          setCurrentView('song_detail');
        }}
      />

      {/* Public API Playground Modal */}
      <PublicApiPlaygroundModal
        isOpen={isApiPlaygroundOpen}
        onClose={() => setIsApiPlaygroundOpen(false)}
        songs={songs}
      />

      {/* A&R Intelligence Modal */}
      <ArIntelligenceModal
        isOpen={isArModalOpen}
        onClose={() => setIsArModalOpen(false)}
        song={activeSong}
        onOpenSongDetail={songId => {
          setSelectedSongId(songId);
          setCurrentView('song_detail');
        }}
      />

      {/* Commercial License Modal */}
      <CommercialLicenseModal
        isOpen={isCommercialLicenseOpen}
        onClose={() => setIsCommercialLicenseOpen(false)}
        song={activeSong}
      />

      {/* Security Audit Modal */}
      <SecurityAuditModal
        isOpen={isSecurityAuditOpen}
        onClose={() => setIsSecurityAuditOpen(false)}
      />

      {/* Batch Import Modal */}
      <BatchImportModal
        isOpen={isBatchImportOpen}
        onClose={() => setIsBatchImportOpen(false)}
        onSuccess={() => {
          setSongs([...aimVaultStore.getSongs()]);
          setStats(aimVaultStore.getStats());
        }}
      />

      {/* Documentation & Roadmap Whitepaper Modal */}
      <DocumentationModal
        isOpen={isDocsOpen}
        onClose={() => setIsDocsOpen(false)}
        onOpenDevDocs={() => setIsDevDocsOpen(true)}
      />

      {/* Catalogue Financial Valuation & AUD Audit Station */}
      <CatalogueValuationModal
        isOpen={isValuationOpen}
        onClose={() => setIsValuationOpen(false)}
        songs={songs}
        targetSongId={valuationTargetSongId}
        onOpenSongDetail={handleSelectSong}
      />

      {/* Developer Documentation & Technical Specifications Modal */}
      <DevDocsModal
        isOpen={isDevDocsOpen}
        onClose={() => setIsDevDocsOpen(false)}
      />

      {/* Cloud Persistence & Multi-User RBAC Modal */}
      <CloudSyncModal
        isOpen={isCloudSyncOpen}
        onClose={() => setIsCloudSyncOpen(false)}
        user={firebaseUser}
        authReady={authReady}
      />
    </div>
  );
}
