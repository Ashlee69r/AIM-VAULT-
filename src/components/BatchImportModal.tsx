/**
 * AIM VAULT — Real Catalogue Batch Importer
 * Days 45-46: Batch ingest engine for catalogues, albums, and stem packs
 * with multi-track duplicate detection, automated SHA-256 calculation, and audit logging.
 */

import React, { useState, useRef } from 'react';
import {
  X,
  Layers,
  Upload,
  Sparkles,
  FolderUp,
} from 'lucide-react';
import { aimVaultStore } from '../services/store';
import { generateSyntheticTestWav } from '../services/audioAnalysis';

interface BatchImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const BatchImportModal: React.FC<BatchImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [importLog, setImportLog] = useState<string[]>([]);
  const [importedCount, setImportedCount] = useState(0);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [storagePrefix, setStoragePrefix] = useState('/volumes/catalogue_batch/2026');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleUploadLocalBatch = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    setImportLog([]);
    setImportedCount(0);
    setDuplicateCount(0);
    const logs: string[] = [];
    const MAX_BATCH_FILE_BYTES = 150 * 1024 * 1024;
    const sanitizedSegments = storagePrefix
      .replace(/[\r\n\t\x00-\x1f\x7f]+/g, '')
      .split(/[\\/]+/)
      .filter(seg => seg.length > 0 && seg !== '.' && seg !== '..');
    const cleanedPrefix =
      sanitizedSegments.length > 0
        ? `/${sanitizedSegments.join('/')}`
        : '/volumes/catalogue_batch/2026';

    try {
      let count = 0;
      let dupes = 0;
      for (const file of Array.from(files)) {
        const safeFileName = file.name.replace(/[\\/\r\n\x00-\x1f\x7f]+/g, '_') || 'unnamed_audio.wav';
        if (file.size === 0) {
          logs.push(`✖ Skipped empty file: ${safeFileName} (0 bytes)`);
          setImportLog([...logs]);
          continue;
        }
        if (file.size > MAX_BATCH_FILE_BYTES) {
          logs.push(`✖ Skipped oversized file: ${safeFileName} (exceeds 150 MB batch ceiling)`);
          setImportLog([...logs]);
          continue;
        }

        try {
          const result = await aimVaultStore.ingestFile({
            file,
            storagePath: `${cleanedPrefix}/${safeFileName}`,
            storageType: 'local_disk',
            versionName: 'Batch Master Ingest 1.0',
            relationship: 'original',
            actor: {
              userId: 'USR-BATCH-UPLOAD',
              name: 'Local Multi-File Batch Ingest',
              role: 'Catalogue Operations Lead',
              organization: 'AIM Vault Core',
            },
          });

          count++;
          if (result.isDuplicate) {
            dupes++;
            logs.push(
              `↺ Duplicate SHA-256 detected: ${safeFileName} → linked location to existing ${result.file.fileId} (${result.file.sha256.slice(0, 16)}...)`
            );
          } else {
            const depth = result.file.forensics?.bitDepth ?? 16;
            const sr = result.file.forensics?.sampleRateHz ?? 44100;
            logs.push(
              `✓ Ingested: ${safeFileName} (${depth}-bit / ${sr}Hz, Song: ${result.song.songId}, SHA-256: ${result.file.sha256.slice(0, 16)}...)`
            );
          }
          setImportedCount(count);
          setDuplicateCount(dupes);
          setImportLog([...logs]);
        } catch (fileErr: unknown) {
          logs.push(
            `✖ Failed to ingest ${safeFileName}: ${fileErr instanceof Error ? fileErr.message : String(fileErr)}`
          );
          setImportLog([...logs]);
        }
      }

      if (count > 0) {
        onSuccess();
      }
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleGenerateBatchAlbum = async () => {
    setIsProcessing(true);
    setImportLog([]);
    setImportedCount(0);
    setDuplicateCount(0);
    const logs: string[] = [];

    const tracks = [
      { title: 'Velvet Horizon', genre: 'Downtempo Chill', type: 'sine_440' as const, key: 'F Minor', bpm: 105, seed: 5001 },
      { title: 'Subterranean Pulse', genre: 'Industrial Techno', type: 'stereo_percussion' as const, key: 'C Minor', bpm: 132, seed: 5002 },
      { title: 'Celestial Drift', genre: 'Ambient Space', type: 'harmonic_chord' as const, key: 'Eb Major', bpm: 78, seed: 5003 },
      { title: 'Analog Memories', genre: 'Lo-Fi Neo Soul', type: 'harmonic_chord' as const, key: 'Ab Minor', bpm: 90, seed: 5004 },
      { title: 'Kinetic Motion', genre: 'Progressive Electro', type: 'stereo_percussion' as const, key: 'D Minor', bpm: 128, seed: 5005 },
    ];

    try {
      let count = 0;
      let dupes = 0;
      for (const track of tracks) {
        const file = generateSyntheticTestWav({
          filename: `${track.title.toLowerCase().replace(/\s+/g, '_')}_master_2448.wav`,
          type: track.type,
          durationSeconds: 2,
          bitDepth: 24,
          seed: track.seed,
        });

        const result = await aimVaultStore.ingestFile({
          file,
          storagePath: `/volumes/album_batch_ingest/2026/${file.name}`,
          storageType: 'local_disk',
          versionName: '24-bit Studio Master 1.0',
          relationship: 'original',
          actor: {
            userId: 'USR-BATCH-INGEST',
            name: 'Batch Catalogue Ingestion Pipeline',
            role: 'Catalogue Operations Lead',
            organization: 'AIM Vault Core',
          },
        });

        aimVaultStore.updateSongMetadata(result.song.songId, {
          title: track.title,
          genre: track.genre,
          bpm: track.bpm,
          musicalKey: track.key,
        });

        count++;
        if (result.isDuplicate) {
          dupes++;
          logs.push(
            `↺ Duplicate SHA-256: ${track.title} → appended new storage location to ${result.file.fileId} (${result.file.sha256.slice(0, 16)}...)`
          );
        } else {
          logs.push(
            `✓ Ingested 24-bit Master: ${track.title} (${result.song.songId}, SHA-256: ${result.file.sha256.slice(0, 16)}...)`
          );
        }
        setImportedCount(count);
        setDuplicateCount(dupes);
        setImportLog([...logs]);
      }

      onSuccess();
    } catch (e: unknown) {
      logs.push(`Error: ${e instanceof Error ? e.message : String(e)}`);
      setImportLog([...logs]);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Real Catalogue Batch Importer
              </h2>
              <p className="text-[11px] text-slate-400">
                Ingest multi-track albums and audio batches with automated SHA-256 hashing &amp; non-destructive duplicate resolution.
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

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs font-mono">
          {/* Real Multi-File Audio Upload */}
          <div className="bg-slate-900/60 p-4 rounded-lg border border-sky-500/30 space-y-3 font-sans">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-100 text-sm flex items-center gap-2">
                <FolderUp className="w-4 h-4 text-sky-400" />
                Multi-File Local Audio Batch Upload
              </div>
              <span className="text-[10px] font-mono text-sky-400 uppercase">WAV / FLAC / MP3 / AIFF</span>
            </div>
            <div className="text-xs text-slate-400 leading-relaxed">
              Select multiple audio masters from your device. Each file is hashed via SHA-256, forensically analyzed, checked for byte-identical duplicates, sealed with a Tier 1 certificate, and logged to the append-only audit chain.
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
              <input
                type="text"
                value={storagePrefix}
                onChange={e => setStoragePrefix(e.target.value)}
                placeholder="/volumes/catalogue_batch/2026"
                className="flex-1 bg-slate-950 border border-slate-700/80 rounded px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*,.wav,.flac,.mp3,.aiff,.aif,.m4a,.ogg"
                onChange={e => void handleUploadLocalBatch(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold rounded flex items-center justify-center gap-1.5 transition-colors font-mono whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {isProcessing ? 'Ingesting...' : 'Select Audio Files'}
              </button>
            </div>
          </div>

          {/* Synthetic 5-Track 24-bit Demo Album */}
          <div className="bg-slate-900/60 p-4 rounded-lg border border-slate-800 space-y-3 font-sans">
            <div className="font-semibold text-slate-200 text-sm">
              One-Click 5-Track 24-Bit Album Verification Batch
            </div>
            <div className="text-xs text-slate-400 leading-relaxed">
              Synthesizes and ingests 5 unique deterministic 24-bit PCM master recordings with distinct SHA-256 digests, persisted genre/BPM/key metadata, storage locations, Tier 1 certificates, and audit ledger blocks.
            </div>

            <button
              onClick={handleGenerateBatchAlbum}
              disabled={isProcessing}
              className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-bold rounded flex items-center gap-1.5 transition-colors font-mono whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isProcessing ? 'Ingesting Batch...' : 'Generate & Ingest 5-Track 24-Bit Album'}
            </button>
          </div>

          {/* Import Logs */}
          {importLog.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span className="uppercase">Ingestion Progress:</span>
                <span className="text-emerald-400 font-bold">
                  {importedCount} processed{duplicateCount > 0 ? ` (${duplicateCount} deduplicated)` : ''}
                </span>
              </div>
              <div className="p-3.5 bg-slate-950 rounded-lg border border-slate-800 text-[11px] text-slate-300 space-y-1 max-h-56 overflow-y-auto">
                {importLog.map((log, idx) => (
                  <div key={idx}>{log}</div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>Pipeline: SHA-256 Deduplicating Batch Ingest</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 text-slate-300 hover:text-slate-100 bg-slate-800 rounded"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
