/**
 * AIM VAULT — File Ingest & Forensic Importer (Audio Masters, Multi-Track MIDI, DAW Project ZIPs)
 * Non-destructive cryptographic ingest with SHA-256 calculation, duplicate detection,
 * per-track MIDI structural hashing, PKZIP DAW archive manifest hashing, and version lineage.
 */

import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  HardDrive,
  FileAudio,
  FileArchive,
  Music,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  GitBranch,
  Layers,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import {
  Song,
  VersionRelationship,
  StorageLocation,
  MidiForensics,
  DawProjectForensics,
} from '../types/aim';
import { aimVaultStore } from '../services/store';
import { calculateSha256 } from '../services/crypto';
import { generateSyntheticTestWav } from '../services/audioAnalysis';
import {
  ACCEPTED_INGEST_EXTENSIONS,
  analyzeDawProjectZipFile,
  analyzeMidiFile,
  detectIngestAssetKind,
  generateSyntheticDawprojectFile,
  generateSyntheticDawProjectZipFile,
  generateSyntheticMultiTrackMidiFile,
  IngestAssetKind,
} from '../services/projectForensics';

interface IngestModalProps {
  isOpen: boolean;
  onClose: () => void;
  songs: Song[];
  targetSongId?: string;
  onSuccess: (songId: string, versionId: string) => void;
}

const DEFAULT_PATH_BY_KIND: Record<IngestAssetKind, string> = {
  audio_master: '/volumes/studio_primary/masters/',
  midi_multitrack: '/volumes/studio_primary/midi/',
  daw_project_archive: '/volumes/studio_primary/daw_projects/',
};

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const IngestModal: React.FC<IngestModalProps> = ({
  isOpen,
  onClose,
  songs,
  targetSongId,
  onSuccess,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [assetKind, setAssetKind] = useState<IngestAssetKind>('audio_master');
  const [storagePath, setStoragePath] = useState(DEFAULT_PATH_BY_KIND.audio_master);
  const [storageType, setStorageType] = useState<StorageLocation['storageType']>('local_disk');
  const [isNewSong, setIsNewSong] = useState(!targetSongId);
  const [selectedSongId, setSelectedSongId] = useState(targetSongId || (songs[0]?.songId || ''));
  const [versionName, setVersionName] = useState('Master 24-bit PCM');
  const [relationship, setRelationship] = useState<VersionRelationship>('original');
  const [computingHash, setComputingHash] = useState(false);
  const [fileSha256, setFileSha256] = useState<string | null>(null);
  const [midiPreview, setMidiPreview] = useState<MidiForensics | null>(null);
  const [dawPreview, setDawPreview] = useState<DawProjectForensics | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setIsNewSong(!targetSongId);
      setSelectedSongId(targetSongId || songs[0]?.songId || '');
      setSelectedFile(null);
      setAssetKind('audio_master');
      setFileSha256(null);
      setMidiPreview(null);
      setDawPreview(null);
      setDuplicateWarning(null);
      setIngestError(null);
      setIsDragging(false);
      setStoragePath(DEFAULT_PATH_BY_KIND.audio_master);
      setVersionName('Master 24-bit PCM');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen, targetSongId, songs]);

  if (!isOpen) return null;

  const handleFileChosen = async (file: File) => {
    const detected = detectIngestAssetKind(file);
    setSelectedFile(file);
    setAssetKind(detected);
    setStoragePath(`${DEFAULT_PATH_BY_KIND[detected]}${file.name}`);
    setVersionName(
      detected === 'midi_multitrack'
        ? `${file.name.replace(/\.[^/.]+$/, '')} (Multi-Track MIDI)`
        : detected === 'daw_project_archive'
        ? `${file.name.replace(/\.[^/.]+$/, '')} (DAW Archive)`
        : `${file.name.replace(/\.[^/.]+$/, '')} (Import)`
    );
    setComputingHash(true);
    setDuplicateWarning(null);
    setIngestError(null);
    setMidiPreview(null);
    setDawPreview(null);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const hash = await calculateSha256(arrayBuffer);
      setFileSha256(hash);

      // Check duplicate
      const existing = aimVaultStore.getFileBySha256(hash);
      if (existing) {
        setDuplicateWarning(
          `Identical SHA-256 detected in Vault (File ID: ${existing.fileId}, Original: ${existing.filename}). Per non-negotiable rule, original file will NOT be overwritten. Ingesting will append this new storage location and preserve all evidence.`
        );
      }

      if (detected === 'midi_multitrack') {
        const midi = await analyzeMidiFile(file);
        setMidiPreview(midi);
      } else if (detected === 'daw_project_archive') {
        const daw = await analyzeDawProjectZipFile(file);
        setDawPreview(daw);
      }
    } catch (e: unknown) {
      setIngestError(e instanceof Error ? e.message : String(e));
    } finally {
      setComputingHash(false);
    }
  };

  const handleGenerateSynthetic = (
    type: 'sine_440' | 'harmonic_chord' | 'stereo_percussion' | 'midi_multitrack' | 'daw_zip' | 'dawproject'
  ) => {
    if (type === 'midi_multitrack') {
      void handleFileChosen(generateSyntheticMultiTrackMidiFile());
      return;
    }
    if (type === 'daw_zip') {
      void handleFileChosen(generateSyntheticDawProjectZipFile());
      return;
    }
    if (type === 'dawproject') {
      void handleFileChosen(generateSyntheticDawprojectFile());
      return;
    }
    const names = {
      sine_440: 'aim_test_sine_440hz_master_2444.wav',
      harmonic_chord: 'aim_test_d_minor_triad_2444.wav',
      stereo_percussion: 'aim_test_transient_beat_master_2444.wav',
    };
    const syntheticFile = generateSyntheticTestWav({
      filename: names[type],
      type,
      durationSeconds: 3,
      bitDepth: 24,
    });
    void handleFileChosen(syntheticFile);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    setIsProcessing(true);
    setIngestError(null);
    try {
      const actor = {
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Mastering & Ingest Engineer',
        organization: 'AIM Vault Core',
      };

      const safePath =
        storagePath.trim() || `${DEFAULT_PATH_BY_KIND[assetKind]}${selectedFile.name}`;
      const safeVersionName =
        versionName.trim() || `${selectedFile.name.replace(/\.[^/.]+$/, '')} (Import)`;

      const result = await aimVaultStore.ingestFile({
        file: selectedFile,
        storagePath: safePath,
        storageType,
        songId: isNewSong ? undefined : selectedSongId,
        versionName: safeVersionName,
        relationship: isNewSong ? 'original' : relationship,
        actor,
      });

      onSuccess(result.song.songId, result.version.versionId);
      onClose();
    } catch (err: unknown) {
      setIngestError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const renderAssetIcon = () => {
    if (assetKind === 'midi_multitrack') {
      return (
        <div className="w-10 h-10 rounded bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
          <Music className="w-5 h-5" />
        </div>
      );
    }
    if (assetKind === 'daw_project_archive') {
      return (
        <div className="w-10 h-10 rounded bg-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
          <FileArchive className="w-5 h-5" />
        </div>
      );
    }
    return (
      <div className="w-10 h-10 rounded bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
        <FileAudio className="w-5 h-5" />
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-[#0b101a] border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wide">
                Ingest Master, MIDI or DAW Project
              </h2>
              <p className="text-xs text-slate-400">
                Non-destructive SHA-256 ingest for audio masters, multi-track MIDI (.mid/.smf), Open .dawproject, and raw DAW ZIP archives.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* File Upload / Generation Area */}
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-300 mb-2">
              Select Audio Master, Multi-Track MIDI, or DAW Project ZIP
            </label>

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={e => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleFileChosen(dropped);
              }}
              className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-sky-400 bg-sky-950/20'
                  : selectedFile
                  ? 'border-emerald-500/60 bg-emerald-950/10'
                  : 'border-slate-700/80 hover:border-slate-600 bg-slate-900/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_INGEST_EXTENSIONS}
                className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileChosen(f);
                }}
              />

              {selectedFile ? (
                <div className="flex items-center justify-center gap-3 text-left">
                  {renderAssetIcon()}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 flex flex-wrap items-center gap-2">
                      <span className="truncate">{selectedFile.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        ({formatBytesCompact(selectedFile.size)})
                      </span>
                      <span className="text-[10px] font-mono uppercase text-slate-300 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
                        {assetKind === 'midi_multitrack'
                          ? 'MIDI Multi-Track'
                          : assetKind === 'daw_project_archive'
                          ? 'DAW Project ZIP'
                          : 'Audio Master'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      {computingHash ? (
                        <span className="text-amber-400">
                          Computing SHA-256 digest &amp; inspecting binary structure...
                        </span>
                      ) : fileSha256 ? (
                        <span className="text-emerald-400">
                          SHA-256: {fileSha256.slice(0, 24)}...{fileSha256.slice(-8)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                  <div className="text-xs font-medium text-slate-200">
                    Drop WAV, FLAC, MP3, M4A, OGG, multi-track MID/SMF, Open .dawproject, or raw DAW ZIP
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Computes SHA-256 digests, MIDI track hashes, DAWproject XML topology/plugins, and Merkle manifest hashes in memory
                  </div>
                </div>
              )}
            </div>

            {/* Quick Synthetic Test Generator */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="flex items-center gap-1 text-slate-300">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                Or generate in-memory sample:
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('sine_440')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 text-[10px] font-mono transition-colors"
                >
                  440Hz Sine
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('harmonic_chord')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 text-[10px] font-mono transition-colors"
                >
                  D-Minor Triad
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('stereo_percussion')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 text-[10px] font-mono transition-colors"
                >
                  Stereo Beat
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('midi_multitrack')}
                  className="px-2 py-0.5 rounded bg-sky-950/50 border border-sky-700/70 hover:border-sky-500 text-sky-300 text-[10px] font-mono transition-colors"
                >
                  Multi-Track MIDI
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('daw_zip')}
                  className="px-2 py-0.5 rounded bg-purple-950/50 border border-purple-700/70 hover:border-purple-500 text-purple-300 text-[10px] font-mono transition-colors"
                >
                  Ableton ZIP
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateSynthetic('dawproject')}
                  className="px-2 py-0.5 rounded bg-indigo-950/50 border border-indigo-700/70 hover:border-indigo-500 text-indigo-300 text-[10px] font-mono transition-colors"
                >
                  Open .dawproject
                </button>
              </div>
            </div>
          </div>

          {/* Live MIDI Multi-Track Preview */}
          {midiPreview && (
            <div className="p-3.5 rounded-lg bg-sky-950/20 border border-sky-800/60 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-sky-300 flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5" />
                  MIDI SMF-{midiPreview.format} Fingerprinted ({midiPreview.trackCount} tracks)
                </div>
                <div className="text-[10px] font-mono text-slate-300 tabular-nums">
                  {midiPreview.estimatedBpm} BPM · {midiPreview.timeSignature} · {midiPreview.totalNoteOnEvents} notes · {midiPreview.ticksPerQuarterNote} PPQN
                </div>
              </div>
              <div className="text-[10px] font-mono text-sky-200/90 break-all">
                Structural SHA-256: {midiPreview.structuralSha256}
              </div>
              <div className="max-h-28 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded bg-slate-950/70">
                {midiPreview.tracks.map(t => (
                  <div
                    key={t.trackIndex}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono"
                  >
                    <div className="min-w-0 truncate text-slate-200">
                      <span className="text-slate-500">#{t.trackIndex}</span> {t.name}
                      {t.instrument ? <span className="text-slate-400"> ({t.instrument})</span> : null}
                    </div>
                    <div className="text-slate-400 shrink-0 tabular-nums">
                      {t.noteCount} notes · {t.trackSha256.slice(0, 10)}...
                    </div>
                  </div>
                ))}
              </div>
              {midiPreview.technicalWarnings.length > 0 && (
                <div className="text-[10px] text-amber-300 font-mono">
                  Warnings: {midiPreview.technicalWarnings.join(' | ')}
                </div>
              )}
            </div>
          )}

          {/* Live Raw DAW Project ZIP Preview */}
          {dawPreview && (
            <div className="p-3.5 rounded-lg bg-purple-950/20 border border-purple-800/60 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-purple-300 flex items-center gap-1.5">
                  <FileArchive className="w-3.5 h-3.5" />
                  {dawPreview.detectedDaw} Archive Verified ({dawPreview.entryCount} entries)
                </div>
                <div className="text-[10px] font-mono text-slate-300 tabular-nums">
                  {dawPreview.audioAssetCount} audio · {dawPreview.midiAssetCount} MIDI · {dawPreview.pluginOrPresetCount} presets · {formatBytesCompact(dawPreview.totalUncompressedBytes)}
                </div>
              </div>
              <div className="text-[10px] font-mono text-purple-200/90 break-all">
                Merkle Manifest SHA-256: {dawPreview.manifestSha256}
              </div>
              {dawPreview.dawprojectMetadata && (
                <div className="p-2.5 rounded bg-indigo-950/30 border border-indigo-800/50 space-y-1.5 text-[10px] font-mono">
                  <div className="text-indigo-300 font-semibold">
                    Open DAWproject XML · {dawPreview.dawprojectMetadata.applicationName || 'Cross-DAW'}{' '}
                    {dawPreview.dawprojectMetadata.applicationVersion || ''} ·{' '}
                    {dawPreview.dawprojectMetadata.tempoBpm ? `${dawPreview.dawprojectMetadata.tempoBpm} BPM` : ''} ·{' '}
                    {dawPreview.dawprojectMetadata.tracks.length} tracks ·{' '}
                    {dawPreview.dawprojectMetadata.embeddedXmlNoteCount} XML notes
                  </div>
                  {dawPreview.dawprojectMetadata.plugins.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {dawPreview.dawprojectMetadata.plugins.map((pl, idx) => (
                        <span
                          key={idx}
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                        >
                          <span className="text-indigo-400">[{pl.format}]</span> {pl.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded bg-slate-950/70">
                {dawPreview.entries.slice(0, 30).map(entry => (
                  <div
                    key={entry.path}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono"
                  >
                    <div className="min-w-0 truncate text-slate-200">
                      <span className="text-purple-400 uppercase mr-1.5">[{entry.category.replace('_', ' ')}]</span>
                      {entry.path}
                    </div>
                    <div className="text-slate-400 shrink-0 tabular-nums">
                      {formatBytesCompact(entry.uncompressedSizeBytes)} ·{' '}
                      {entry.entrySha256 ? `${entry.entrySha256.slice(0, 10)}...` : `CRC:${entry.crc32Hex}`}
                    </div>
                  </div>
                ))}
              </div>
              {dawPreview.technicalWarnings.length > 0 && (
                <div className="text-[10px] text-amber-300 font-mono">
                  Warnings: {dawPreview.technicalWarnings.join(' | ')}
                </div>
              )}
            </div>
          )}

          {/* Ingest Error Banner */}
          {ingestError && (
            <div className="p-3.5 rounded-lg bg-rose-950/40 border border-rose-800/80 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-rose-300">Ingest / Verification Error</div>
                <div className="text-[11px] text-rose-200/90 mt-0.5 leading-relaxed">
                  {ingestError}
                </div>
              </div>
            </div>
          )}

          {/* Duplicate Detected Warning Banner */}
          {duplicateWarning && (
            <div className="p-3.5 rounded-lg bg-amber-950/30 border border-amber-800/80 flex items-start gap-2.5 text-xs text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-300">Duplicate File Recognized</div>
                <div className="text-[11px] text-amber-200/90 mt-0.5 leading-relaxed">
                  {duplicateWarning}
                </div>
              </div>
            </div>
          )}

          {/* Storage Node Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                Storage Node Type
              </label>
              <select
                value={storageType}
                onChange={e => setStorageType(e.target.value as StorageLocation['storageType'])}
                className="w-full text-xs bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
              >
                <option value="local_disk">Local High-Performance NVMe Disk</option>
                <option value="s3_compatible">Cloudflare R2 / AWS S3 Primary Bucket</option>
                <option value="cold_storage">Offsite LTO-8 Tape / Glacier Cold Storage</option>
                <option value="backup_drive">Secondary Studio Backup RAID</option>
                <option value="cloud_mirror">Distributor Staging Mirror</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Storage Path / Canonical URI
              </label>
              <input
                type="text"
                value={storagePath}
                onChange={e => setStoragePath(e.target.value)}
                placeholder="/volumes/vault/masters/file.wav"
                className="w-full text-xs bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          </div>

          {/* Target: New Song vs Existing Song Version */}
          <div className="pt-2 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-4 text-xs font-medium text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="song_mode"
                  checked={isNewSong}
                  onChange={() => setIsNewSong(true)}
                  className="accent-emerald-400"
                />
                Create New Song Record
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="song_mode"
                  checked={!isNewSong}
                  onChange={() => setIsNewSong(false)}
                  className="accent-emerald-400"
                />
                Append as New Version to Existing Song
              </label>
            </div>

            {!isNewSong ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-900/50 p-3.5 rounded-lg border border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Select Target Song
                  </label>
                  <select
                    value={selectedSongId}
                    onChange={e => setSelectedSongId(e.target.value)}
                    className="w-full text-xs bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
                  >
                    {songs.map(s => (
                      <option key={s.songId} value={s.songId}>
                        {s.title} — {s.artist} ({s.songId})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1 flex items-center gap-1">
                    <GitBranch className="w-3 h-3 text-sky-400" />
                    Version Relationship
                  </label>
                  <select
                    value={relationship}
                    onChange={e => setRelationship(e.target.value as VersionRelationship)}
                    className="w-full text-xs bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200 font-mono"
                  >
                    <option value="remaster">Remaster</option>
                    <option value="edit">Radio / Broadcast Edit</option>
                    <option value="instrumental">Instrumental Mix</option>
                    <option value="acapella">Acapella / Vocal Stem</option>
                    <option value="speed_pitch_variant">Speed / Pitch Variant (Nightcore/Sped Up)</option>
                    <option value="remix">Remix</option>
                    <option value="derivative_candidate">Derivative Candidate</option>
                    <option value="exact_duplicate">Exact Duplicate Mirror</option>
                    <option value="re_encoded">Re-encoded Format</option>
                  </select>
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                Version Display Name
              </label>
              <input
                type="text"
                value={versionName}
                onChange={e => setVersionName(e.target.value)}
                placeholder="e.g. Master 24/48, Multi-Track MIDI, Ableton Session ZIP"
                className="w-full text-xs bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
              />
            </div>
          </div>
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-slate-900/60 border-t border-slate-800 flex items-center justify-between">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Append-only ledger · No data overwritten</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs text-slate-300 hover:text-slate-100 hover:bg-slate-800 rounded transition-colors"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={!selectedFile || isProcessing || computingHash || (!!ingestError && !fileSha256)}
              onClick={handleSubmit}
              className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed rounded shadow-sm flex items-center gap-1.5 transition-colors"
            >
              {isProcessing ? 'Ingesting...' : 'Ingest & Compute Forensics'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
