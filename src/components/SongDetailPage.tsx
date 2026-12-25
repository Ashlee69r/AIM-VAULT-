/**
 * AIM VAULT — Song Detail Page
 * The central workstation: Identity, Version Tree, Forensics, Audio Quality Lab,
 * Song DNA, Lyrics, AI Evidence, Provenance (C2PA), Rights, Evidence Attachments,
 * Certification Desk, and Audit History.
 */

import React, { useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  GitBranch,
  Activity,
  Dna,
  FileText,
  Cpu,
  Fingerprint,
  Scale,
  FolderLock,
  Award,
  History,
  HardDrive,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Plus,
  Play,
  Upload,
  Lock,
  Layers,
  ChevronRight,
  Maximize2,
  TrendingUp,
  AudioLines,
  Download,
} from 'lucide-react';
import {
  CertificateTier,
  EvidenceCategory,
  RightsParty,
  Song,
  SongVersion,
  StorageLocation,
} from '../types/aim';
import { aimVaultStore } from '../services/store';
import { deriveDdexAiDisclosure } from '../services/provenanceStandards';
import { MidiAndDawInspector } from './MidiAndDawInspector';

type SongTab =
  | 'versions_storage'
  | 'forensics_lab'
  | 'waveform_midi_inspector'
  | 'song_dna'
  | 'lyrics'
  | 'ai_evidence'
  | 'provenance_c2pa'
  | 'rights_people'
  | 'evidence_vault'
  | 'certificates'
  | 'audit_history';

interface SongDetailPageProps {
  song: Song;
  onBack: () => void;
  onSelectVersion: (versionId: string) => void;
  onOpenCertificate: (certificateId: string) => void;
  onOpenIngestNewVersion: () => void;
  onOpenValuation?: (songId: string) => void;
  onOpenAudioLabIsolation?: (songId: string) => void;
}

export const SongDetailPage: React.FC<SongDetailPageProps> = ({
  song,
  onBack,
  onSelectVersion,
  onOpenCertificate,
  onOpenIngestNewVersion,
  onOpenValuation,
  onOpenAudioLabIsolation,
}) => {
  const initialVersion = song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
  const initialFile = initialVersion ? aimVaultStore.getFileById(initialVersion.fileId) : undefined;
  const initialTab: SongTab =
    initialFile?.mediaType === 'midi_multitrack' || initialFile?.mediaType === 'daw_project_archive'
      ? 'waveform_midi_inspector'
      : 'versions_storage';
  const [activeTab, setActiveTab] = useState<SongTab>(initialTab);
  const [activeVersionId, setActiveVersionId] = useState(song.activeVersionId);

  // Modals / forms states inside detail page
  const [showAttachEvidence, setShowAttachEvidence] = useState(false);
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceCategory, setEvidenceCategory] = useState<EvidenceCategory>('contract');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [showAddLyrics, setShowAddLyrics] = useState(false);
  const [lyricsTitle, setLyricsTitle] = useState('');
  const [lyricsType, setLyricsType] = useState<'supplied_original' | 'revised_draft' | 'final_release' | 'sung_transcription'>('revised_draft');
  const [lyricsContent, setLyricsContent] = useState('');
  const [lyricsAuthor, setLyricsAuthor] = useState('Lyricist / Producer');

  const [selectedLyricVersionId, setSelectedLyricVersionId] = useState<string>(
    song.lyrics[0]?.versionId || ''
  );
  const [showLyricsDiff, setShowLyricsDiff] = useState(false);
  const [diffBaseLyricId, setDiffBaseLyricId] = useState<string>(song.lyrics[0]?.versionId || '');
  const [diffTargetLyricId, setDiffTargetLyricId] = useState<string>(
    song.lyrics[1]?.versionId || song.lyrics[0]?.versionId || ''
  );

  // Inline missing-location confirmation state (replaces window.prompt)
  const [pendingMissingLoc, setPendingMissingLoc] = useState<StorageLocation | null>(null);
  const [missingReasonNote, setMissingReasonNote] = useState(
    'Storage volume unmounted or remote URL unreachable.'
  );
  const [isRunningAiScan, setIsRunningAiScan] = useState(false);
  const [isSealingC2pa, setIsSealingC2pa] = useState(false);
  const [c2paVerifyBanner, setC2paVerifyBanner] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  React.useEffect(() => {
    setActiveVersionId(song.activeVersionId);
    const v = song.versions.find(ver => ver.versionId === song.activeVersionId) || song.versions[0];
    const f = v ? aimVaultStore.getFileById(v.fileId) : undefined;
    if (f?.mediaType === 'midi_multitrack' || f?.mediaType === 'daw_project_archive') {
      setActiveTab('waveform_midi_inspector');
    }
    setSelectedLyricVersionId(song.lyrics[0]?.versionId || '');
    setDiffBaseLyricId(song.lyrics[0]?.versionId || '');
    setDiffTargetLyricId(song.lyrics[1]?.versionId || song.lyrics[0]?.versionId || '');
    setPendingMissingLoc(null);
  }, [song.songId]);

  const activeVersion = song.versions.find(v => v.versionId === activeVersionId) || song.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = song.certificates.find(c => c.isCurrent);

  // Check if AI detector evidence conflicts
  const isConflictingAi =
    song.aiDetections.length >= 2 &&
    song.aiDetections.some(d => d.classification === 'Likely AI') &&
    song.aiDetections.some(d => d.classification === 'Likely Human');

  const handleMarkLocationMissing = (location: StorageLocation) => {
    setPendingMissingLoc(location);
    setMissingReasonNote('Storage volume unmounted or remote URL unreachable.');
  };

  const handleConfirmMarkMissing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMissingLoc || !activeFile || !missingReasonNote.trim()) return;

    await aimVaultStore.markLocationMissing({
      fileId: activeFile.fileId,
      locationId: pendingMissingLoc.locationId,
      notes: missingReasonNote.trim(),
      actor: {
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Catalogue Manager',
        organization: 'AIM Vault Core',
      },
    });
    setPendingMissingLoc(null);
  };

  const handleRunMultiProviderScan = async () => {
    setIsRunningAiScan(true);
    try {
      await aimVaultStore.runMultiProviderScan({
        songId: song.songId,
        actor: {
          userId: 'USR-OPERATOR-01',
          name: 'Alex Vance',
          role: 'Catalogue Manager',
          organization: 'AIM Vault Core',
        },
      });
    } finally {
      setIsRunningAiScan(false);
    }
  };

  const handleVerifyLocation = async (location: StorageLocation) => {
    if (!activeFile) return;
    await aimVaultStore.verifyLocation({
      fileId: activeFile.fileId,
      locationId: location.locationId,
      actor: {
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Catalogue Manager',
        organization: 'AIM Vault Core',
      },
    });
  };

  const handleAttachEvidenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceFile || !evidenceTitle.trim()) return;

    await aimVaultStore.attachEvidence({
      songId: song.songId,
      file: evidenceFile,
      title: evidenceTitle.trim(),
      category: evidenceCategory,
      actor: {
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Catalogue Manager',
        organization: 'AIM Vault Core',
      },
    });

    setEvidenceFile(null);
    setEvidenceTitle('');
    setShowAttachEvidence(false);
  };

  const handleAddLyricsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lyricsContent.trim() || !lyricsTitle.trim()) return;

    await aimVaultStore.addLyricsVersion({
      songId: song.songId,
      type: lyricsType,
      title: lyricsTitle.trim(),
      content: lyricsContent.trim(),
      isExplicit: false,
      authorOrModel: lyricsAuthor.trim(),
      actor: {
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Catalogue Manager',
        organization: 'AIM Vault Core',
      },
    });

    setLyricsContent('');
    setLyricsTitle('');
    setShowAddLyrics(false);
  };

  const handleIssueNextTier = async (tier: CertificateTier, tierLevel: 1 | 2 | 3 | 4 | 5 | 6) => {
    const cert = await aimVaultStore.issueCertificate({
      songId: song.songId,
      versionId: activeVersion.versionId,
      tier,
      tierLevel,
      actor: {
        userId: 'USR-GOV-01',
        name: 'Sarah Connor',
        role: 'Governance Lead',
        organization: 'AIM Vault Authority',
      },
    });
    onOpenCertificate(cert.certificateId);
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Catalogue
        </button>

        <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
          <span>{song.songId}</span>
          <span aria-hidden="true">·</span>
          <span>Active: {activeVersion?.versionId}</span>
        </div>
      </div>

      {/* Main Identity Banner */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
              <span className="font-semibold text-emerald-400">{song.genre}</span>
              <span aria-hidden="true">·</span>
              <span>{song.creationYear}</span>
              {song.label && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{song.label}</span>
                </>
              )}
              {song.isrc && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-300">ISRC: {song.isrc}</span>
                </>
              )}
            </div>

            <h1 className="font-display font-extrabold text-2xl md:text-3xl text-slate-100 tracking-tight">
              {song.title}
            </h1>

            <div className="text-sm font-medium text-slate-300 flex items-center gap-2">
              <span>{song.artist}</span>
              <span className="text-slate-600">|</span>
              <span className="text-xs font-mono text-slate-400">
                {song.versions.length} Version{song.versions.length === 1 ? '' : 's'} in Lineage Tree
              </span>
            </div>
          </div>

          {/* Certification & Storage Status Pill-Free Block */}
          <div className="flex flex-wrap items-center gap-4 bg-slate-900/80 border border-slate-800 p-3.5 rounded-lg">
            <div className="text-right">
              <div className="text-[10px] uppercase font-mono tracking-wider text-slate-400">
                Current Certification
              </div>
              <div className="text-sm font-bold text-emerald-300 flex items-center gap-1.5 justify-end">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                {currentCert?.tier || 'AIM Registered'}
                <span className="text-xs font-mono text-slate-400">({currentCert?.versionNumber || 'v1.0'})</span>
              </div>
            </div>

            <div className="h-8 w-[1px] bg-slate-800" />

            <div>
              <div className="text-[10px] uppercase font-mono tracking-wider text-slate-400">
                Storage Status
              </div>
              <div className="text-xs font-mono mt-0.5">
                {song.storageLocationsSummary.missingCount > 0 ? (
                  <span className="text-amber-400 font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {song.storageLocationsSummary.missingCount} node(s) missing
                  </span>
                ) : (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    All nodes verified
                  </span>
                )}
              </div>
            </div>

            {currentCert && (
              <button
                onClick={() => onOpenCertificate(currentCert.certificateId)}
                className="px-3 py-1.5 text-xs font-mono font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors flex items-center gap-1.5"
              >
                <Award className="w-3.5 h-3.5 text-amber-400" />
                View Certificate
              </button>
            )}

            {onOpenAudioLabIsolation && (
              <button
                onClick={() => onOpenAudioLabIsolation(song.songId)}
                className="px-3 py-1.5 text-xs font-mono font-medium text-cyan-300 hover:text-cyan-200 bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-800 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap"
                title="Open track in 6-Bus Multi-Stem Forensic Isolation Console"
              >
                <Activity className="w-3.5 h-3.5 text-cyan-400" />
                Forensic Isolation
              </button>
            )}

            {onOpenValuation && (
              <button
                onClick={() => onOpenValuation(song.songId)}
                className="px-3 py-1.5 text-xs font-mono font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-800 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap"
                title="Valuate Song IP Assets in AUD / DCF / Market Multiples"
              >
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                Valuate IP (AUD)
              </button>
            )}
          </div>
        </div>

        {/* Conflicting Evidence Notice if Detectors Disagree */}
        {isConflictingAi && (
          <div className="mt-5 p-3.5 rounded-lg bg-amber-950/30 border border-amber-800/80 flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-semibold text-amber-300">
                Conflicting External AI Provider Evidence
              </div>
              <div className="text-amber-200/90 mt-0.5">
                ACRCloud and Cyanite detectors produced discordant probabilistic classifications for this recording.
                Per AIM VAULT core policy, conflicting evidence is preserved transparently and uncertainty is never converted into false certainty.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Workstation Navigation Tabs */}
      <div className="border-b border-slate-800 flex items-center gap-1 overflow-x-auto pb-1">
        <button
          onClick={() => setActiveTab('versions_storage')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'versions_storage'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          Version Tree & Storage ({song.versions.length})
        </button>

        <button
          onClick={() => setActiveTab('forensics_lab')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'forensics_lab'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          Audio Quality Lab & Forensics
        </button>

        <button
          onClick={() => setActiveTab('waveform_midi_inspector')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'waveform_midi_inspector'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-sky-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <AudioLines className="w-3.5 h-3.5" />
          Waveform &amp; MIDI Roll
        </button>

        <button
          onClick={() => setActiveTab('song_dna')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'song_dna'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Dna className="w-3.5 h-3.5" />
          Song DNA
        </button>

        <button
          onClick={() => setActiveTab('lyrics')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'lyrics'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Lyrics Studio ({song.lyrics.length})
        </button>

        <button
          onClick={() => setActiveTab('ai_evidence')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'ai_evidence'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          AI Creation & Detectors
          {isConflictingAi && (
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse ml-0.5" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('provenance_c2pa')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'provenance_c2pa'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Fingerprint className="w-3.5 h-3.5" />
          Provenance & C2PA
        </button>

        <button
          onClick={() => setActiveTab('rights_people')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'rights_people'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          Rights & People
        </button>

        <button
          onClick={() => setActiveTab('evidence_vault')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'evidence_vault'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FolderLock className="w-3.5 h-3.5" />
          Evidence Attachments ({song.evidenceAttachments.length})
        </button>

        <button
          onClick={() => setActiveTab('certificates')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'certificates'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          Certification Desk
        </button>

        <button
          onClick={() => setActiveTab('audit_history')}
          className={`px-3 py-2 text-xs font-medium rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${
            activeTab === 'audit_history'
              ? 'bg-[#0b101c] text-slate-100 border-t-2 border-emerald-400 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Audit Ledger
        </button>
      </div>

      {/* TAB 1: VERSION & STORAGE LINEAGE */}
      {activeTab === 'versions_storage' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Immutable Version Tree & Storage Nodes
              </h2>
              <p className="text-xs text-slate-400">
                Every file modification creates a permanent version. Original masters are never overwritten.
              </p>
            </div>
            <button
              onClick={onOpenIngestNewVersion}
              className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Ingest New Version File
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Version List */}
            <div className="lg:col-span-1 bg-[#0b101c] border border-slate-800 rounded-lg p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-sky-400" />
                Lineage Tree ({song.versions.length})
              </div>

              <div className="space-y-2">
                {song.versions.map((ver, idx) => {
                  const isCurrentActive = ver.versionId === activeVersionId;
                  const f = aimVaultStore.getFileById(ver.fileId);
                  return (
                    <div
                      key={ver.versionId}
                      onClick={() => {
                        setActiveVersionId(ver.versionId);
                        onSelectVersion(ver.versionId);
                      }}
                      className={`p-3 rounded-md border cursor-pointer transition-all ${
                        isCurrentActive
                          ? 'bg-slate-800/90 border-emerald-500/50 shadow-sm'
                          : 'bg-slate-900/40 border-slate-800 hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-medium text-xs text-slate-100 truncate">
                          {ver.versionName}
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800 shrink-0">
                          {ver.relationshipToParent}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-400 font-mono mt-1 truncate">
                        ID: {ver.versionId} · File: {ver.fileId}
                      </div>

                      {f && (
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          SHA-256: {f.sha256.slice(0, 12)}...{f.sha256.slice(-4)}
                        </div>
                      )}

                      {ver.notes && (
                        <div className="text-[11px] text-slate-400 mt-1 italic line-clamp-1">
                          "{ver.notes}"
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Storage Locations of Active Version File */}
            <div className="lg:col-span-2 bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                    Storage Locations for {activeVersion.versionName}
                  </h3>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">
                    File ID: {activeFile?.fileId} · Format: {activeFile?.extension.toUpperCase()} · SHA-256: {activeFile?.sha256}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-800/80 border border-slate-800/80 rounded-lg overflow-hidden">
                {activeFile?.locations.map(loc => {
                  const isMissing = loc.storageStatus === 'MISSING_FROM_STORAGE';
                  return (
                    <div
                      key={loc.locationId}
                      className={`p-3.5 text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isMissing ? 'bg-amber-950/15' : 'bg-slate-900/30'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-200">{loc.storageType}</span>
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                              isMissing
                                ? 'bg-amber-950 text-amber-300 border border-amber-800'
                                : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            }`}
                          >
                            {loc.storageStatus}
                          </span>
                        </div>
                        <div className="font-mono text-slate-400 truncate text-[11px]">
                          {loc.pathOrUri}
                        </div>
                        {loc.notes && (
                          <div className="text-slate-400 italic text-[11px]">{loc.notes}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isMissing ? (
                          <button
                            onClick={() => handleVerifyLocation(loc)}
                            className="px-2.5 py-1 text-[11px] font-medium text-emerald-300 bg-emerald-950/60 border border-emerald-800/80 hover:bg-emerald-900 rounded transition-colors"
                          >
                            Mark Verified Online
                          </button>
                        ) : (
                          <button
                            onClick={() => handleMarkLocationMissing(loc)}
                            className="px-2.5 py-1 text-[11px] font-medium text-amber-300 bg-amber-950/50 border border-amber-800/80 hover:bg-amber-900 rounded transition-colors"
                            title="Non-destructively mark missing from storage"
                          >
                            Mark Missing From Storage
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {pendingMissingLoc && (
                <form
                  onSubmit={handleConfirmMarkMissing}
                  className="p-4 bg-amber-950/25 border border-amber-800/80 rounded-lg space-y-3 text-xs"
                >
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    Confirm Non-Destructive Status Flag: MISSING_FROM_STORAGE
                  </div>
                  <div className="text-[11px] font-mono text-slate-300">
                    Node URI: {pendingMissingLoc.pathOrUri}
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      Audit Reason / Verification Notes
                    </label>
                    <input
                      type="text"
                      value={missingReasonNote}
                      onChange={e => setMissingReasonNote(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-slate-100 font-mono text-xs focus:outline-none focus:border-amber-500"
                      required
                    />
                  </div>
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setPendingMissingLoc(null)}
                      className="px-3 py-1 text-slate-300 hover:text-white bg-slate-800 rounded"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded"
                    >
                      Confirm Missing Status
                    </button>
                  </div>
                </form>
              )}

              <div className="p-3 bg-slate-900/50 rounded border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong>AIM Preservation Guarantee:</strong> In accordance with Non-Negotiable Rule 1, files are never deleted.
                  If a storage server, drive, or bucket goes offline, the record is flagged as <code className="text-amber-300">MISSING_FROM_STORAGE</code> while preserving its metadata and audit history permanently.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: WAVEFORM & MIDI ROLL VISUALIZATION INSPECTOR */}
      {activeTab === 'waveform_midi_inspector' && activeFile && (
        <MidiAndDawInspector activeFile={activeFile} />
      )}

      {/* TAB 2: AUDIO QUALITY LAB & FORENSICS */}
      {activeTab === 'forensics_lab' && activeFile && (
        <div className="space-y-6">
          {activeFile.midiForensics && (
            <div className="bg-[#0b101c] border border-sky-800/60 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-sky-300 uppercase tracking-wider">
                    Multi-Track MIDI Forensics (SMF Format {activeFile.midiForensics.format})
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono mt-0.5 break-all">
                    Structural SHA-256: {activeFile.midiForensics.structuralSha256}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                    {activeFile.midiForensics.trackCount} tracks · {activeFile.midiForensics.estimatedBpm} BPM · {activeFile.midiForensics.timeSignature} · {activeFile.midiForensics.totalNoteOnEvents} notes
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('waveform_midi_inspector')}
                    className="px-2.5 py-1 rounded border border-sky-700/80 bg-sky-950/50 hover:bg-sky-900/60 text-[11px] font-mono text-sky-300 flex items-center gap-1.5 transition-colors"
                  >
                    <AudioLines className="w-3.5 h-3.5" />
                    Inspect Piano Roll
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="bg-slate-900/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Track / Instrument</th>
                      <th className="py-2 px-3">Ch</th>
                      <th className="py-2 px-3 text-right">Notes</th>
                      <th className="py-2 px-3">Track SHA-256</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {activeFile.midiForensics.tracks.map(t => (
                      <tr key={t.trackIndex}>
                        <td className="py-2 px-3 text-slate-500">{t.trackIndex}</td>
                        <td className="py-2 px-3">
                          {t.name}
                          {t.instrument ? <span className="text-slate-400"> ({t.instrument})</span> : null}
                        </td>
                        <td className="py-2 px-3 text-slate-400">{t.channel ?? '—'}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{t.noteCount}</td>
                        <td className="py-2 px-3 text-sky-300">{t.trackSha256.slice(0, 18)}...{t.trackSha256.slice(-8)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeFile.dawProjectForensics && (
            <div className="bg-[#0b101c] border border-purple-800/60 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-purple-300 uppercase tracking-wider">
                    Raw DAW Project Archive — {activeFile.dawProjectForensics.detectedDaw}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono mt-0.5 break-all">
                    Merkle Manifest SHA-256: {activeFile.dawProjectForensics.manifestSha256}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                    {activeFile.dawProjectForensics.entryCount} entries · {activeFile.dawProjectForensics.audioAssetCount} audio · {activeFile.dawProjectForensics.midiAssetCount} MIDI · {activeFile.dawProjectForensics.pluginOrPresetCount} presets
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('waveform_midi_inspector')}
                    className="px-2.5 py-1 rounded border border-purple-700/80 bg-purple-950/50 hover:bg-purple-900/60 text-[11px] font-mono text-purple-300 flex items-center gap-1.5 transition-colors"
                  >
                    <AudioLines className="w-3.5 h-3.5" />
                    Inspect Archive Map
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="bg-slate-900/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Archive Path</th>
                      <th className="py-2 px-3 text-right">Size</th>
                      <th className="py-2 px-3">CRC-32</th>
                      <th className="py-2 px-3">Entry SHA-256</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-slate-200">
                    {activeFile.dawProjectForensics.entries.map(entry => (
                      <tr key={entry.path}>
                        <td className="py-2 px-3 text-purple-300 uppercase text-[10px]">{entry.category.replace('_', ' ')}</td>
                        <td className="py-2 px-3">{entry.path}</td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-400">
                          {(entry.uncompressedSizeBytes / 1024).toFixed(1)} KB
                        </td>
                        <td className="py-2 px-3 text-slate-400">{entry.crc32Hex}</td>
                        <td className="py-2 px-3 text-emerald-300">
                          {entry.entrySha256
                            ? `${entry.entrySha256.slice(0, 14)}...${entry.entrySha256.slice(-6)}`
                            : 'Encrypted / Oversize'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeFile.qualityMetrics && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Integrated LUFS */}
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[11px] font-mono uppercase text-slate-400">Integrated LUFS (ITU-R BS.1770)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {activeFile.qualityMetrics?.integratedLUFS.toFixed(1)} <span className="text-xs text-slate-400">LUFS</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Streaming benchmark: -14.0 ± 1.0 LUFS
              </div>
            </div>

            {/* True Peak */}
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[11px] font-mono uppercase text-slate-400">True Peak (Inter-sample)</div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  (activeFile.qualityMetrics?.truePeakDb ?? 0) > -1.0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {activeFile.qualityMetrics?.truePeakDb.toFixed(1)} <span className="text-xs text-slate-400">dBTP</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {(activeFile.qualityMetrics?.truePeakDb ?? 0) > -1.0 ? 'Exceeds -1.0 dBTP limit' : 'Safe headroom verified'}
              </div>
            </div>

            {/* Phase Correlation */}
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[11px] font-mono uppercase text-slate-400">Phase Correlation & Width</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {activeFile.qualityMetrics?.phaseCorrelation.toFixed(2)}{' '}
                <span className="text-xs text-slate-400">({activeFile.qualityMetrics?.stereoWidthPercent}% width)</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Mono compatibility score: {activeFile.qualityMetrics?.monoCompatibilityScore}/100
              </div>
            </div>

            {/* Clipping Count */}
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[11px] font-mono uppercase text-slate-400">Full-Scale Clipping Events</div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  (activeFile.qualityMetrics?.clippingInstances ?? 0) > 0 ? 'text-rose-400' : 'text-slate-100'
                }`}
              >
                {activeFile.qualityMetrics?.clippingInstances}{' '}
                <span className="text-xs text-slate-400">samples</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Sample Peak: {activeFile.qualityMetrics?.samplePeakDb.toFixed(1)} dBFS
              </div>
            </div>
          </div>
          )}

          {/* Technical Forensics Table */}
          {activeFile.forensics && (
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Container & Bitstream Forensics
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono">
              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Codec</div>
                <div className="text-slate-200 font-semibold mt-0.5">{activeFile.forensics?.codec}</div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Container</div>
                <div className="text-slate-200 font-semibold mt-0.5">{activeFile.forensics?.container}</div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Sample Rate</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {(activeFile.forensics?.sampleRateHz ?? 0) / 1000} kHz
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Bit Depth</div>
                <div className="text-slate-200 font-semibold mt-0.5">{activeFile.forensics?.bitDepth}-bit</div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Channels</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {activeFile.forensics?.channels === 2 ? 'Stereo (2)' : 'Mono (1)'}
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Bitrate</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {activeFile.forensics?.bitrateKbps} kbps
                </div>
              </div>
            </div>

            {/* Technical Warnings if any */}
            {activeFile.forensics?.technicalWarnings && activeFile.forensics.technicalWarnings.length > 0 && (
              <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/80 text-xs text-amber-300 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Forensic Technical Advisories:
                </div>
                {activeFile.forensics.technicalWarnings.map((w, i) => (
                  <div key={i} className="text-amber-200/90 ml-5 text-[11px] list-disc">
                    • {w}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* 7-Band Spectral Distribution Visualizer */}
          {activeFile.qualityMetrics?.frequencyBands && (
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                Spectral Energy Distribution & Band Balance
              </h3>
              <div className="grid grid-cols-7 gap-2 pt-2">
                {[
                  { name: 'Sub (20-60Hz)', val: activeFile.qualityMetrics.frequencyBands.subBass },
                  { name: 'Bass (60-250Hz)', val: activeFile.qualityMetrics.frequencyBands.bass },
                  { name: 'Low-Mid (250-500Hz)', val: activeFile.qualityMetrics.frequencyBands.lowMid },
                  { name: 'Mid (500-2kHz)', val: activeFile.qualityMetrics.frequencyBands.mid },
                  { name: 'High-Mid (2-4kHz)', val: activeFile.qualityMetrics.frequencyBands.highMid },
                  { name: 'Presence (4-6kHz)', val: activeFile.qualityMetrics.frequencyBands.presence },
                  { name: 'Air (6-20kHz)', val: activeFile.qualityMetrics.frequencyBands.air },
                ].map((band, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5 text-center">
                    <div className="w-full bg-slate-900 rounded h-24 flex items-end p-1 border border-slate-800">
                      <div
                        className="w-full bg-emerald-500/80 rounded-sm transition-all"
                        style={{ height: `${Math.min(100, band.val * 3)}%` }}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate w-full">{band.name}</div>
                    <div className="text-[10px] font-mono font-semibold text-slate-200">{band.val}%</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SONG DNA */}
      {activeTab === 'song_dna' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Dna className="w-3.5 h-3.5 text-sky-400" />
              Harmonic & Rhythmic Structure
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 uppercase">Tempo (BPM)</div>
                <div className="text-xl font-bold font-mono text-slate-100 mt-1">
                  {song.dna?.bpm || 'Unknown'}
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 uppercase">Musical Key</div>
                <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                  {song.dna?.musicalKey || 'Unknown'}
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-[10px] font-mono text-slate-400 uppercase">Scale Mode</div>
                <div className="text-xl font-bold font-mono text-slate-100 mt-1">
                  {song.dna?.mode || 'Unknown'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">Energy & Dynamics Profile</div>
              <div className="flex items-center gap-3">
                <div className="flex-1 bg-slate-900 h-3 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="bg-emerald-400 h-full rounded-full"
                    style={{ width: `${song.dna?.energyScore || 50}%` }}
                  />
                </div>
                <span className="font-mono text-xs text-slate-200 font-semibold">
                  {song.dna?.energyScore || 50}/100
                </span>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1.5">Mood & Aesthetic Tags</div>
              <div className="flex flex-wrap gap-1.5">
                {song.dna?.moodTags.map((tag, i) => (
                  <span
                    key={i}
                    className="text-xs text-slate-300 font-mono bg-slate-900 border border-slate-700/80 px-2 py-0.5 rounded"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Instrumentation & Vocal Profile
            </h3>

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1.5">Identified Instrumentation</div>
              <div className="space-y-1.5">
                {song.dna?.instrumentation.map((inst, i) => (
                  <div
                    key={i}
                    className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800/80 p-2 rounded flex items-center justify-between"
                  >
                    <span>{inst}</span>
                    <span className="text-[10px] font-mono text-emerald-400">Separable Stem</span>
                  </div>
                ))}
              </div>
            </div>

            {song.dna?.vocalCharacteristics && (
              <div className="pt-3 border-t border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-slate-300">Vocal Characteristics</div>
                <div className="grid grid-cols-2 gap-2 text-slate-300 font-mono text-[11px]">
                  <div className="p-2 bg-slate-900/60 rounded border border-slate-800">
                    Lead: {song.dna.vocalCharacteristics.genderEstimate || 'None'}
                  </div>
                  <div className="p-2 bg-slate-900/60 rounded border border-slate-800">
                    Pitch Correction: {song.dna.vocalCharacteristics.autotuneDetected ? 'Detected' : 'Natural'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LYRICS STUDIO */}
      {activeTab === 'lyrics' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Lyrics Versioning & Text Forensics
              </h2>
              <p className="text-xs text-slate-400">
                Never silently overwrite lyrics. Every draft, sung transcription, or edit is permanently stored with SHA-256 digests.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {song.lyrics.length >= 2 && (
                <button
                  onClick={() => setShowLyricsDiff(!showLyricsDiff)}
                  className={`px-3 py-1.5 text-xs font-mono rounded border transition-colors ${
                    showLyricsDiff
                      ? 'bg-sky-950/60 border-sky-700 text-sky-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  {showLyricsDiff ? 'Single Version View' : 'Compare Written vs. Sung (Diff)'}
                </button>
              )}
              <button
                onClick={() => setShowAddLyrics(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Append New Lyric Version
              </button>
            </div>
          </div>

          {/* Form to Append New Lyric Version */}
          {showAddLyrics && (
            <form onSubmit={handleAddLyricsSubmit} className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                  Append New Lyric Version Record
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddLyrics(false)}
                  className="text-slate-400 hover:text-slate-200 text-xs"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Version Title</label>
                  <input
                    type="text"
                    value={lyricsTitle}
                    onChange={e => setLyricsTitle(e.target.value)}
                    placeholder="e.g. Broadcast Clean Edit"
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Lyric Type</label>
                  <select
                    value={lyricsType}
                    onChange={e => setLyricsType(e.target.value as 'supplied_original' | 'revised_draft' | 'final_release' | 'sung_transcription')}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                  >
                    <option value="supplied_original">Supplied Original Draft</option>
                    <option value="revised_draft">Revised Studio Draft</option>
                    <option value="final_release">Final Master Release Lyrics</option>
                    <option value="sung_transcription">Sung Audio Transcription</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Author / Transcriber</label>
                  <input
                    type="text"
                    value={lyricsAuthor}
                    onChange={e => setLyricsAuthor(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Lyric Lines</label>
                <textarea
                  rows={6}
                  value={lyricsContent}
                  onChange={e => setLyricsContent(e.target.value)}
                  placeholder="Paste lyric text here..."
                  className="w-full bg-slate-900 border border-slate-700 rounded p-3 text-xs text-slate-200 font-mono"
                  required
                />
              </div>

              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded"
              >
                Save & Hash Lyric Version
              </button>
            </form>
          )}

          {/* Side-by-Side Written vs Sung / Version Diff Comparison */}
          {showLyricsDiff && song.lyrics.length >= 2 ? (
            (() => {
              const base = song.lyrics.find(l => l.versionId === diffBaseLyricId) || song.lyrics[0];
              const target = song.lyrics.find(l => l.versionId === diffTargetLyricId) || song.lyrics[1];
              const baseLines = base.content.split('\n').map(l => l.trim()).filter(Boolean);
              const targetLines = target.content.split('\n').map(l => l.trim()).filter(Boolean);
              const baseSet = new Set(baseLines.map(l => l.toLowerCase()));
              const targetSet = new Set(targetLines.map(l => l.toLowerCase()));
              const sharedCount = targetLines.filter(l => baseSet.has(l.toLowerCase())).length;
              const unionSize = new Set([...baseSet, ...targetSet]).size;
              const matchPct = unionSize > 0 ? Math.round((sharedCount / unionSize) * 100) : 100;

              return (
                <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                    <div className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                      Forensic Lyric Diff & Written-vs-Sung Comparison
                    </div>
                    <div className="text-xs font-mono text-emerald-400">
                      Line Similarity: {matchPct}% ({base.versionId} → {target.versionId})
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2">
                      <select
                        value={base.versionId}
                        onChange={e => setDiffBaseLyricId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                      >
                        {song.lyrics.map(l => (
                          <option key={l.versionId} value={l.versionId}>
                            Baseline: {l.title} ({l.type})
                          </option>
                        ))}
                      </select>
                      <div className="bg-slate-950 border border-slate-800 rounded p-3 space-y-1 font-mono text-[11px]">
                        {baseLines.map((line, idx) => {
                          const removed = !targetSet.has(line.toLowerCase());
                          return (
                            <div
                              key={idx}
                              className={`px-2 py-0.5 rounded ${
                                removed ? 'bg-rose-950/50 text-rose-300' : 'text-slate-300'
                              }`}
                            >
                              {removed ? `- ${line}` : `  ${line}`}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <select
                        value={target.versionId}
                        onChange={e => setDiffTargetLyricId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                      >
                        {song.lyrics.map(l => (
                          <option key={l.versionId} value={l.versionId}>
                            Comparison: {l.title} ({l.type})
                          </option>
                        ))}
                      </select>
                      <div className="bg-slate-950 border border-slate-800 rounded p-3 space-y-1 font-mono text-[11px]">
                        {targetLines.map((line, idx) => {
                          const added = !baseSet.has(line.toLowerCase());
                          return (
                            <div
                              key={idx}
                              className={`px-2 py-0.5 rounded ${
                                added ? 'bg-emerald-950/50 text-emerald-300' : 'text-slate-300'
                              }`}
                            >
                              {added ? `+ ${line}` : `  ${line}`}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            /* Versions Selector & Content */
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-1 space-y-2">
                <div className="text-xs font-mono uppercase text-slate-400 mb-1">Versions ({song.lyrics.length})</div>
                {song.lyrics.map(lyr => (
                  <button
                    key={lyr.versionId}
                    onClick={() => setSelectedLyricVersionId(lyr.versionId)}
                    className={`w-full text-left p-3 rounded-md border text-xs transition-all ${
                      (selectedLyricVersionId || song.lyrics[0]?.versionId) === lyr.versionId
                        ? 'bg-slate-800 border-emerald-500/50 text-slate-100 shadow-sm'
                        : 'bg-[#0b101c] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-semibold truncate">{lyr.title}</div>
                    <div className="text-[10px] font-mono text-emerald-400 mt-0.5">{lyr.type}</div>
                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                      {new Date(lyr.timestamp).toLocaleDateString()}
                    </div>
                  </button>
                ))}
              </div>

              <div className="md:col-span-3 bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-3">
                {(() => {
                  const current = song.lyrics.find(l => l.versionId === selectedLyricVersionId) || song.lyrics[0];
                  if (!current) {
                    return (
                      <div className="text-xs text-slate-500 italic py-8 text-center">
                        No lyrics currently registered. Click "Append New Lyric Version" to record lyric evidence.
                      </div>
                    );
                  }
                  return (
                    <div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-100">{current.title}</h3>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">
                            Author: {current.authorOrModel} · SHA-256: {current.textSha256}
                          </div>
                        </div>
                      </div>
                      <pre className="font-sans text-xs text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-900/60 p-4 rounded border border-slate-800/80">
                        {current.content}
                      </pre>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: AI CREATION & EXTERNAL DETECTORS */}
      {activeTab === 'ai_evidence' && (
        <div className="space-y-6">
          {/* Creation Record */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              AI Creation & Human Contribution Record
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Declared Engine / Tool</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {song.aiCreation?.tool || '100% Human Audio'}
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Model / Checkpoint</div>
                <div className="text-slate-200 font-semibold mt-0.5">
                  {song.aiCreation?.model || 'N/A'}
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                <div className="text-slate-400 text-[10px] uppercase">Human Contribution</div>
                <div className="text-emerald-400 font-bold mt-0.5">
                  {song.aiCreation?.humanContributionPercentage || 100}%
                </div>
              </div>
            </div>

            {song.aiCreation?.prompt && song.aiCreation.prompt !== 'None.' && (
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-300">Prompt / Generation Condition:</div>
                <div className="p-3 bg-slate-900/60 rounded border border-slate-800 text-slate-200 font-mono text-[11px] leading-relaxed">
                  "{song.aiCreation.prompt}"
                </div>
              </div>
            )}
          </div>

          {/* External Detector Providers (ACRCloud, Cyanite) */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                  External Forensic AI Detectors
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  Rule: Evidence, not claims. Probabilistic scores stored without alteration.
                </span>
              </div>

              <button
                onClick={handleRunMultiProviderScan}
                disabled={isRunningAiScan}
                className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded transition-colors flex items-center gap-1.5"
              >
                <Cpu className="w-3.5 h-3.5" />
                {isRunningAiScan ? 'Running Providers...' : 'Run Multi-Provider Scan'}
              </button>
            </div>

            {song.aiDetections.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 border border-slate-800 rounded-lg bg-slate-900/30">
                No AI provider scans recorded yet. Click "Run Multi-Provider Scan" to dispatch ACRCloud & Cyanite adapters.
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {song.aiDetections.map((scan, i) => (
                <div
                  key={scan.scanId}
                  className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100">{scan.provider}</span>
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded ${
                        scan.classification === 'Likely AI'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                      }`}
                    >
                      {scan.classification} ({scan.score}%)
                    </span>
                  </div>

                  <div className="font-mono text-[11px] text-slate-400">
                    Model: {scan.modelVersion} · Timestamp: {new Date(scan.timestamp).toLocaleString()}
                  </div>

                  <div className="text-[11px] text-slate-400 italic">
                    Limitations: {scan.limitations}
                  </div>

                  <div className="pt-2">
                    <div className="text-[10px] font-mono text-slate-500 uppercase">Raw Provider JSON:</div>
                    <pre className="text-[10px] font-mono bg-slate-950 p-2 rounded border border-slate-800/80 text-slate-300 overflow-x-auto">
                      {JSON.stringify(scan.rawResponse, null, 2)}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PROVENANCE & C2PA v2.2 */}
      {activeTab === 'provenance_c2pa' && (() => {
        const ddexInfo = deriveDdexAiDisclosure(song, activeFile);
        const manifest = song.c2paManifest;
        const isV22 = manifest?.specVersion === '2.2';

        const handleSealC2paV22 = async () => {
          setIsSealingC2pa(true);
          setC2paVerifyBanner(null);
          try {
            await aimVaultStore.attachC2paV22Manifest({
              songId: song.songId,
              actor: {
                userId: 'USR-OPERATOR-01',
                name: 'Alex Vance',
                role: 'Provenance & Mastering Engineer',
                organization: 'AIM Vault Core',
              },
            });
          } finally {
            setIsSealingC2pa(false);
          }
        };

        const handleCounterSignEd25519 = async () => {
          setIsSealingC2pa(true);
          setC2paVerifyBanner(null);
          try {
            const activeManifest =
              song.c2paManifest?.specVersion === '2.2'
                ? song.c2paManifest
                : await aimVaultStore.attachC2paV22Manifest({
                    songId: song.songId,
                    actor: {
                      userId: 'USR-OPERATOR-01',
                      name: 'Alex Vance',
                      role: 'Provenance & Mastering Engineer',
                      organization: 'AIM Vault Core',
                    },
                  });

            const canonicalC2paPayload = {
              manifestId: activeManifest.manifestId,
              specVersion: activeManifest.specVersion || '2.2',
              songId: song.songId,
              digitalSourceType: activeManifest.digitalSourceType,
              ddexContainsAi: activeManifest.ddexContainsAi,
              hardBinding: activeManifest.hardBinding,
              softBinding: activeManifest.softBinding,
              digitalSignature: activeManifest.digitalSignature,
              issuedAt: activeManifest.issuedAt,
            };

            const res = await fetch('/api/crypto/sign', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                entityType: 'C2PA_MANIFEST',
                entityId: activeManifest.manifestId,
                payload: canonicalC2paPayload,
              }),
            });
            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || `HTTP ${res.status}`);
            }
            await aimVaultStore.attachC2paEd25519Receipt({
              songId: song.songId,
              receipt: data,
              actor: {
                userId: 'USR-OPERATOR-01',
                name: 'Alex Vance',
                role: 'Provenance & Mastering Engineer',
                organization: 'AIM Vault Core',
              },
            });
            setC2paVerifyBanner({
              ok: true,
              message: `Counter-signed by Server Ed25519 Authority (${data.keyId} · Attestation ${data.attestationId}).`,
            });
          } catch (err: unknown) {
            setC2paVerifyBanner({
              ok: false,
              message: `Server Ed25519 counter-signing failed: ${err instanceof Error ? err.message : String(err)}`,
            });
          } finally {
            setIsSealingC2pa(false);
          }
        };

        const handleVerifyEd25519Receipt = async () => {
          if (!manifest?.ed25519Receipt) return;
          setIsSealingC2pa(true);
          try {
            const canonicalC2paPayload = {
              manifestId: manifest.manifestId,
              specVersion: manifest.specVersion || '2.2',
              songId: song.songId,
              digitalSourceType: manifest.digitalSourceType,
              ddexContainsAi: manifest.ddexContainsAi,
              hardBinding: manifest.hardBinding,
              softBinding: manifest.softBinding,
              digitalSignature: manifest.digitalSignature,
              issuedAt: manifest.issuedAt,
            };
            const res = await fetch('/api/crypto/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                payload: canonicalC2paPayload,
                signatureBase64: manifest.ed25519Receipt.signatureBase64,
                publicKeyPem: manifest.ed25519Receipt.publicKeyPem,
              }),
            });
            const data = (await res.json()) as { valid: boolean; reason?: string; payloadSha256?: string };
            setC2paVerifyBanner({
              ok: Boolean(data.valid),
              message: data.valid
                ? `Ed25519 Cryptographic Signature Verified! Canonical SHA-256: ${data.payloadSha256?.slice(0, 20)}...`
                : `Verification failed: ${data.reason || 'Signature mismatch'}`,
            });
          } catch (err: unknown) {
            setC2paVerifyBanner({
              ok: false,
              message: `Verification error: ${err instanceof Error ? err.message : String(err)}`,
            });
          } finally {
            setIsSealingC2pa(false);
          }
        };

        const handleDownloadC2paJson = () => {
          if (!manifest) return;
          const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${song.songId}_c2pa_v${manifest.specVersion || '2.1'}_manifest.json`;
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Fingerprint className="w-3.5 h-3.5 text-sky-400" />
                  C2PA v2.2 Content Credentials &amp; DDEX ERN 4.3 Provenance Layer
                </h3>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  DDEX ERN 4.3 <span className="text-sky-300">avs:ContainsAI={ddexInfo.containsAi}</span> ·{' '}
                  {ddexInfo.digitalSourceLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {manifest && (
                  <span className="font-mono text-xs text-emerald-400 bg-emerald-950/60 border border-emerald-800 px-2 py-0.5 rounded">
                    C2PA {manifest.specVersion || '2.1'} · {manifest.verificationStatus}
                  </span>
                )}
                {manifest && (
                  <button
                    type="button"
                    onClick={handleDownloadC2paJson}
                    className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[11px] font-mono text-slate-200 flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSealingC2pa}
                  onClick={() => void handleCounterSignEd25519()}
                  className="px-2.5 py-1 rounded border border-emerald-700/80 bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-50 text-emerald-200 text-[11px] font-mono flex items-center gap-1 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-emerald-400" />
                  {manifest?.ed25519Receipt ? 'Re-Sign Ed25519' : 'Counter-Sign Ed25519'}
                </button>
                <button
                  type="button"
                  disabled={isSealingC2pa}
                  onClick={() => void handleSealC2paV22()}
                  className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-[11px] font-semibold font-mono transition-colors"
                >
                  {isSealingC2pa
                    ? 'Sealing...'
                    : !manifest
                    ? 'Seal C2PA v2.2 Manifest'
                    : isV22
                    ? 'Re-Seal C2PA v2.2'
                    : 'Upgrade to C2PA v2.2'}
                </button>
              </div>
            </div>

            {c2paVerifyBanner && (
              <div
                className={`p-3 rounded-lg border text-xs font-mono ${
                  c2paVerifyBanner.ok
                    ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                    : 'bg-rose-950/40 border-rose-800 text-rose-200'
                }`}
              >
                {c2paVerifyBanner.message}
              </div>
            )}

            {manifest?.ed25519Receipt && (
              <div className="p-3.5 rounded-lg bg-emerald-950/20 border border-emerald-800/70 font-mono text-[11px] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-emerald-300 font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Server Ed25519 Root Authority Attestation ({manifest.ed25519Receipt.keyId})
                  </span>
                  <button
                    type="button"
                    disabled={isSealingC2pa}
                    onClick={() => void handleVerifyEd25519Receipt()}
                    className="px-2.5 py-0.5 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-[10px]"
                  >
                    Verify Live Ed25519 Signature
                  </button>
                </div>
                <div className="text-slate-400 break-all">
                  SPKI Fingerprint: <span className="text-sky-300">{manifest.ed25519Receipt.keyFingerprint}</span>
                </div>
                <div className="text-slate-400 break-all">
                  64-Byte Signature: <span className="text-amber-300">{manifest.ed25519Receipt.signatureBase64}</span>
                </div>
              </div>
            )}

            {manifest ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono">
                  <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                    <div className="text-slate-400 text-[10px] uppercase">Manifest ID</div>
                    <div className="text-slate-200 truncate mt-0.5">{manifest.manifestId}</div>
                  </div>
                  <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                    <div className="text-slate-400 text-[10px] uppercase">Signature Algorithm &amp; Generator</div>
                    <div className="text-slate-200 mt-0.5">{manifest.signatureAlgorithm}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{manifest.claimGenerator}</div>
                  </div>
                  <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                    <div className="text-slate-400 text-[10px] uppercase">Hard Binding (c2pa.hash.data SHA-256)</div>
                    <div className="text-emerald-300 truncate mt-0.5">
                      {manifest.hardBinding?.hash || activeFile?.sha256 || 'Not bound'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                    <div className="text-slate-400 text-[10px] uppercase">
                      Soft Binding (MP3/AAC Transcode-Resilient)
                    </div>
                    <div className="text-sky-300 truncate mt-0.5">
                      {manifest.softBinding
                        ? `${manifest.softBinding.alg}: ${manifest.softBinding.value}`
                        : 'Click "Upgrade to C2PA v2.2" to anchor soft binding'}
                    </div>
                  </div>
                </div>

                {manifest.digitalSourceType && (
                  <div className="p-3 bg-slate-900/50 rounded border border-slate-800 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-400 uppercase text-[10px]">IPTC digitalSourceType</span>
                    <span className="text-slate-200 break-all">{manifest.digitalSourceType}</span>
                  </div>
                )}

                <div>
                  <div className="font-semibold text-slate-300 mb-2">Recorded Cryptographic Assertions</div>
                  <div className="space-y-2">
                    {manifest.assertions.map((ass, i) => (
                      <div
                        key={i}
                        className="p-3 rounded bg-slate-900/60 border border-slate-800 flex items-start gap-2.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-mono text-xs font-semibold text-slate-200">{ass.action}</div>
                          <div className="text-slate-400 text-[11px] mt-0.5">{ass.description}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {manifest.ingredients.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-300 mb-2">
                      Bound Asset &amp; Stem Ingredients ({manifest.ingredients.length})
                    </div>
                    <div className="overflow-x-auto border border-slate-800 rounded-lg">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead className="bg-slate-900/80 text-slate-400 uppercase text-[10px]">
                          <tr>
                            <th className="py-2 px-3">Ingredient</th>
                            <th className="py-2 px-3">Relationship</th>
                            <th className="py-2 px-3">Format</th>
                            <th className="py-2 px-3">SHA-256</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 text-slate-200">
                          {manifest.ingredients.map((ing, idx) => (
                            <tr key={idx}>
                              <td className="py-1.5 px-3">{ing.title}</td>
                              <td className="py-1.5 px-3 text-sky-300">{ing.relationship}</td>
                              <td className="py-1.5 px-3 text-slate-400">{ing.format}</td>
                              <td className="py-1.5 px-3 text-slate-400">{ing.sha256.slice(0, 18)}...</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-slate-400 text-xs py-8 text-center space-y-2 border border-dashed border-slate-800 rounded-lg">
                <p>
                  No C2PA Content Credentials manifest attached yet.
                </p>
                <p className="text-[11px] text-slate-500">
                  Click <strong className="text-sky-300">Seal C2PA v2.2 Manifest</strong> above to bind this track&apos;s SHA-256 hard hash, transcode-resilient soft binding, IPTC digitalSourceType, and DDEX ERN 4.3 AI disclosure.
                </p>
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 7: RIGHTS & PEOPLE */}
      {activeTab === 'rights_people' && (
        <div className="space-y-6">
          {/* Rights Splits */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                Publishing & Master Ownership Splits
              </h3>
              <div className="text-xs font-mono text-slate-400">
                Total Comp: {song.rightsParties.reduce((a, b) => a + b.compositionSplit, 0)}% · Master: {song.rightsParties.reduce((a, b) => a + b.masterSplit, 0)}%
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
                    <th className="py-2">Party Name</th>
                    <th className="py-2">Role</th>
                    <th className="py-2">PRO / IPI</th>
                    <th className="py-2 text-right">Composition %</th>
                    <th className="py-2 text-right">Master %</th>
                    <th className="py-2 text-center">Evidence Confirmed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {song.rightsParties.map(party => (
                    <tr key={party.partyId} className="hover:bg-slate-900/30">
                      <td className="py-2.5 font-semibold text-slate-200">{party.name}</td>
                      <td className="py-2.5 text-slate-400">{party.role}</td>
                      <td className="py-2.5 text-slate-400">
                        {party.proAffiliation ? `${party.proAffiliation} (${party.ipiNumber})` : '—'}
                      </td>
                      <td className="py-2.5 text-right font-bold text-slate-200">
                        {party.compositionSplit.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-right font-bold text-slate-200">
                        {party.masterSplit.toFixed(1)}%
                      </td>
                      <td className="py-2.5 text-center">
                        {party.confirmedWithEvidence ? (
                          <span className="text-emerald-400 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="text-amber-400">Unverified Assertion</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Performer Permissions */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Performer Consent & AI Voice Transformation Permissions
            </h3>

            <div className="space-y-3">
              {song.performers.map(perf => (
                <div
                  key={perf.performerId}
                  className="p-3.5 rounded-lg bg-slate-900/50 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-100">{perf.name}</div>
                    <div className="text-slate-400 font-mono text-[11px]">{perf.role}</div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                    <span className={`px-2 py-0.5 rounded ${perf.permissions.streaming ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-500'}`}>
                      Streaming: {perf.permissions.streaming ? 'YES' : 'NO'}
                    </span>
                    <span className={`px-2 py-0.5 rounded ${perf.permissions.syncCommercial ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-500'}`}>
                      Sync: {perf.permissions.syncCommercial ? 'YES' : 'NO'}
                    </span>
                    <span className={`px-2 py-0.5 rounded ${perf.permissions.youtubeContentId ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-500'}`}>
                      Content ID: {perf.permissions.youtubeContentId ? 'YES' : 'NO'}
                    </span>
                    <span className={`px-2 py-0.5 rounded ${perf.permissions.aiVoiceModelCloneAllowed ? 'bg-amber-950 text-amber-300' : 'bg-slate-800 text-slate-400'}`}>
                      AI Voice Clone: {perf.permissions.aiVoiceModelCloneAllowed ? 'ALLOWED' : 'FORBIDDEN'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: EVIDENCE ATTACHMENTS (VAULT) */}
      {activeTab === 'evidence_vault' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Cryptographically Linked Evidence Records
              </h2>
              <p className="text-xs text-slate-400">
                Contracts, DAW screenshots, stem packages, prompt logs, and receipts attached to this song record.
              </p>
            </div>
            <button
              onClick={() => setShowAttachEvidence(true)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Attach Evidence File
            </button>
          </div>

          {/* Attach Evidence Modal / Form */}
          {showAttachEvidence && (
            <form onSubmit={handleAttachEvidenceSubmit} className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                  Attach Evidence Document
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAttachEvidence(false)}
                  className="text-slate-400 hover:text-slate-200 text-xs"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Evidence Title</label>
                  <input
                    type="text"
                    value={evidenceTitle}
                    onChange={e => setEvidenceTitle(e.target.value)}
                    placeholder="e.g. Master Split Agreement (Executed)"
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Evidence Category</label>
                  <select
                    value={evidenceCategory}
                    onChange={e => setEvidenceCategory(e.target.value as EvidenceCategory)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                  >
                    <option value="contract">Executed Contract / Split Sheet</option>
                    <option value="daw_session">DAW Project File / Session Export</option>
                    <option value="stem_pack">Multi-track Stem Archive</option>
                    <option value="prompt_log">AI Prompt / API Generation Log</option>
                    <option value="invoice_receipt">Payment Invoice / Studio Receipt</option>
                    <option value="screenshot">Screenshot / Video Proof</option>
                    <option value="external_report">External Legal / Forensic Report</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">File Upload</label>
                <input
                  type="file"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) setEvidenceFile(f);
                  }}
                  className="text-xs text-slate-400"
                  required
                />
              </div>

              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded"
              >
                Compute SHA-256 & Attach
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden bg-[#0b101c]">
            {song.evidenceAttachments.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs italic">
                No external evidence records attached yet.
              </div>
            ) : (
              song.evidenceAttachments.map(ev => (
                <div key={ev.evidenceId} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-slate-200 flex items-center gap-2">
                      <span>{ev.title}</span>
                      <span className="text-[10px] font-mono text-sky-400 bg-sky-950/60 border border-sky-800 px-1.5 py-0.2 rounded">
                        {ev.category}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 truncate">
                      ID: {ev.evidenceId} · SHA-256: {ev.sha256}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      Filename: {ev.originalFilename} · {(ev.sizeBytes / 1024).toFixed(1)} KB · Uploaded: {new Date(ev.uploadedAt).toLocaleString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-emerald-400 font-mono text-[10px] flex items-center gap-1 bg-emerald-950/40 border border-emerald-800 px-2 py-1 rounded">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Hash Verified
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 9: CERTIFICATION DESK */}
      {activeTab === 'certificates' && (
        <div className="space-y-6">
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              AIM 6-Tier Certification Track
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(
                [
                  { level: 1, tier: 'AIM Registered' as CertificateTier, desc: 'File identity & SHA-256 digest recorded' },
                  { level: 2, tier: 'AIM Analysed' as CertificateTier, desc: 'Technical forensics & Audio Quality Lab completed' },
                  { level: 3, tier: 'AIM Identified' as CertificateTier, desc: 'Chromaprint & AcoustID checked' },
                  { level: 4, tier: 'AIM Provenance' as CertificateTier, desc: 'AI creation parameters & C2PA manifest recorded' },
                  { level: 5, tier: 'AIM Evidence Verified' as CertificateTier, desc: '100% split rights & contracts verified' },
                  { level: 6, tier: 'AIM Certified' as CertificateTier, desc: 'Complete qualifying audit completed' },
                ] as const
              ).map(item => {
                const isReached = currentCert && currentCert.tierLevel >= item.level;
                const isExact = currentCert?.tierLevel === item.level;

                return (
                  <div
                    key={item.level}
                    className={`p-3.5 rounded-lg border text-xs space-y-2 transition-all ${
                      isExact
                        ? 'bg-emerald-950/20 border-emerald-500/80 shadow-md'
                        : isReached
                        ? 'bg-slate-900/60 border-slate-700/80'
                        : 'bg-slate-950/40 border-slate-900 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-400">Tier {item.level}</span>
                      {isReached ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <button
                          onClick={() => handleIssueNextTier(item.tier, item.level)}
                          className="text-[10px] font-mono text-emerald-400 hover:underline"
                        >
                          Qualify & Issue
                        </button>
                      )}
                    </div>
                    <div className="font-semibold text-slate-100">{item.tier}</div>
                    <div className="text-[11px] text-slate-400 leading-tight">{item.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Certificate Records */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Issued Certificates Archive ({song.certificates.length})
            </h3>
            <div className="space-y-2">
              {song.certificates.map(cert => (
                <div
                  key={cert.certificateId}
                  className="p-4 rounded-lg bg-[#0b101c] border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-100 flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-400" />
                      <span>{cert.tier}</span>
                      <span className="text-slate-400 font-mono">({cert.versionNumber})</span>
                      {cert.isCurrent && (
                        <span className="text-[10px] font-mono text-emerald-300 bg-emerald-950 border border-emerald-800 px-1.5 py-0.2 rounded">
                          CURRENT ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Certificate ID: {cert.certificateId} · Issued: {new Date(cert.issuedAt).toLocaleString()}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 truncate max-w-xl">
                      Digital Signature: {cert.signatureHash}
                    </div>
                  </div>

                  <button
                    onClick={() => onOpenCertificate(cert.certificateId)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors"
                  >
                    View Official Certificate
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 10: AUDIT HISTORY */}
      {activeTab === 'audit_history' && (
        <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
          <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-emerald-400" />
            Append-Only Audit Ledger
          </h3>

          <div className="divide-y divide-slate-800/80">
            {aimVaultStore
              .getAuditLog()
              .filter(a => a.entityId === song.songId || song.versions.some(v => v.versionId === a.entityId || v.fileId === a.entityId))
              .map(event => (
                <div key={event.auditId} className="py-3 text-xs space-y-1 font-mono">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="font-semibold text-emerald-400">{event.action}</span>
                    <span>{new Date(event.timestamp).toLocaleString()}</span>
                  </div>
                  <div className="text-slate-200 font-sans">{event.newState}</div>
                  <div className="text-[10px] text-slate-500 truncate">
                    Actor: {event.actor.name} ({event.actor.role}) · Event Hash: {event.eventHash.slice(0, 24)}...
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
