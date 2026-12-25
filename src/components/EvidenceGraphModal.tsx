/**
 * AIM VAULT — Relational Evidence Graph Modal
 * Interactive relationship browser showing:
 * Song → Version → File → SHA-256 Hash → Analysis → Fingerprint → Provider Checks →
 * Provenance/C2PA → People → Rights Splits → Evidence Documents → Certificate → Revenue
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Network,
  Music2,
  GitBranch,
  Layers,
  Activity,
  Cpu,
  Fingerprint,
  Scale,
  Award,
  DollarSign,
  ChevronRight,
  ArrowRight,
} from 'lucide-react';
import { Song } from '../types/aim';
import { aimVaultStore } from '../services/store';

interface EvidenceGraphModalProps {
  isOpen: boolean;
  onClose: () => void;
  songs: Song[];
  initialSongId?: string;
  onSelectSong: (songId: string) => void;
}

export const EvidenceGraphModal: React.FC<EvidenceGraphModalProps> = ({
  isOpen,
  onClose,
  songs,
  initialSongId,
  onSelectSong,
}) => {
  const [selectedSongId, setSelectedSongId] = useState(initialSongId || songs[0]?.songId || '');

  useEffect(() => {
    if (isOpen) {
      if (initialSongId && songs.some(s => s.songId === initialSongId)) {
        setSelectedSongId(initialSongId);
      } else if (!songs.some(s => s.songId === selectedSongId) && songs[0]) {
        setSelectedSongId(songs[0].songId);
      }
    }
  }, [isOpen, initialSongId, songs, selectedSongId]);

  if (!isOpen) return null;

  const currentSong = songs.find(s => s.songId === selectedSongId) || songs[0];
  const activeVersion = currentSong?.versions.find(v => v.versionId === currentSong.activeVersionId) || currentSong?.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = currentSong?.certificates.find(c => c.isCurrent);
  const stemSummary = currentSong ? aimVaultStore.getStemProvenanceSummary(currentSong.songId) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-5xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Relational Evidence Graph Explorer
              </h2>
              <p className="text-[11px] text-slate-400">
                Visualizing immutable provenance lineages from sound file to royalty revenue.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={selectedSongId}
              onChange={e => setSelectedSongId(e.target.value)}
              className="text-xs font-mono bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
            >
              {songs.map(s => (
                <option key={s.songId} value={s.songId}>
                  {s.title} ({s.songId})
                </option>
              ))}
            </select>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 p-1 rounded transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Graph Canvas */}
        <div className="p-6 overflow-y-auto space-y-6">
          <div className="text-xs text-slate-400">
            Graph trace for <strong className="text-slate-100">{currentSong?.title}</strong> ({currentSong?.songId})
          </div>

          {/* Sequential Node Chain */}
          <div className="space-y-4">
            {/* Layer 1: Song Identity */}
            <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-4">
              <div className="w-9 h-9 rounded bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Music2 className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-mono uppercase text-slate-400">1. Master Catalogue Entity</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5">{currentSong?.title}</div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  ID: {currentSong?.songId} · Artist: {currentSong?.artist} · Year: {currentSong?.creationYear} · ISRC: {currentSong?.isrc || 'Pending'}
                </div>
              </div>
            </div>

            <div className="flex justify-center text-slate-600">
              <ChevronRight className="w-5 h-5 rotate-90" />
            </div>

            {/* Layer 2: Version Lineage & File */}
            <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-4">
              <div className="w-9 h-9 rounded bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                <GitBranch className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-mono uppercase text-slate-400">2. Active Version & Audio File</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5">{activeVersion?.versionName}</div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  Version ID: {activeVersion?.versionId} ({activeVersion?.relationshipToParent}) · Linked File ID: {activeFile?.fileId}
                </div>
                {activeFile && (
                  <div className="text-[11px] font-mono text-emerald-400 mt-1 break-all bg-slate-950 p-2 rounded border border-slate-800/80">
                    SHA-256 Digest: {activeFile.sha256}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-center text-slate-600">
              <ChevronRight className="w-5 h-5 rotate-90" />
            </div>

            {/* Layer 2B: Isolated Stems & Multitrack Provenance */}
            <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-4">
              <div className="w-9 h-9 rounded bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-mono uppercase text-slate-400">
                  2B. Isolated Stems &amp; Multitrack Provenance
                </div>
                <div className="text-sm font-bold text-slate-100 mt-0.5 tabular-nums">
                  {stemSummary && stemSummary.totalStems > 0
                    ? `${stemSummary.totalStems} Sealed Stem${stemSummary.totalStems === 1 ? '' : 's'} (${stemSummary.verifiedCount} Hash-Verified)`
                    : 'No Isolated Stems Sealed Yet'}
                </div>
                {stemSummary && stemSummary.totalStems > 0 ? (
                  <div className="text-xs text-slate-400 font-mono mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span className="text-emerald-400">Human: {stemSummary.breakdown.HUMAN_RECORDED}%</span>
                    <span className="text-rose-400">AI: {stemSummary.breakdown.AI_GENERATED}%</span>
                    <span className="text-amber-400">Hybrid: {stemSummary.breakdown.HYBRID_PROCESSED}%</span>
                    <span className="text-sky-400">Sample: {stemSummary.breakdown.SAMPLE_LICENSED}%</span>
                    {stemSummary.mismatchCount > 0 && (
                      <span className="text-rose-400 font-bold">
                        · {stemSummary.mismatchCount} HASH MISMATCH
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    Use Audio Lab AI Stem Separation or Multitrack Stems tab to seal per-stem SHA-256 records.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-center text-slate-600">
              <ChevronRight className="w-5 h-5 rotate-90" />
            </div>

            {/* Layer 3: Audio Forensics & Provider Checks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-3">
                <Activity className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs font-mono">
                  <div className="text-[10px] uppercase text-slate-400">3A. Audio Quality Lab</div>
                  <div className="text-slate-200 mt-1">LUFS: {activeFile?.qualityMetrics?.integratedLUFS} LUFS</div>
                  <div className="text-slate-400 mt-0.5">True Peak: {activeFile?.qualityMetrics?.truePeakDb} dBTP</div>
                  <div className="text-slate-400 mt-0.5">Phase: {activeFile?.qualityMetrics?.phaseCorrelation}</div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-3">
                <Cpu className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs font-mono">
                  <div className="text-[10px] uppercase text-slate-400">3B. AI Detector Checks</div>
                  <div className="text-slate-200 mt-1">
                    {currentSong?.aiDetections.map(d => `${d.provider}: ${d.score}%`).join(' | ') || 'Human Recorded'}
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Declared Human Contribution: {currentSong?.aiCreation?.humanContributionPercentage}%
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-center text-slate-600">
              <ChevronRight className="w-5 h-5 rotate-90" />
            </div>

            {/* Layer 4: Provenance C2PA & Rights Splits */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-3">
                <Fingerprint className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                <div className="text-xs font-mono">
                  <div className="text-[10px] uppercase text-slate-400">4A. C2PA Provenance</div>
                  <div className="text-slate-200 mt-1 truncate">
                    {currentSong?.c2paManifest?.manifestId || 'C2PA Engine Manifest'}
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Sig: {currentSong?.c2paManifest?.signatureAlgorithm || 'Ed25519'}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex items-start gap-3">
                <Scale className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs font-mono">
                  <div className="text-[10px] uppercase text-slate-400">4B. Rights Splits & People</div>
                  <div className="text-slate-200 mt-1">
                    {currentSong?.rightsParties.length} Stakeholder Party/Parties
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    Comp: {currentSong?.rightsParties.reduce((a, b) => a + b.compositionSplit, 0)}% · Master: {currentSong?.rightsParties.reduce((a, b) => a + b.masterSplit, 0)}%
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-center text-slate-600">
              <ChevronRight className="w-5 h-5 rotate-90" />
            </div>

            {/* Layer 5: Evidence Vault & Certification */}
            <div className="p-4 rounded-lg bg-emerald-950/20 border border-emerald-500/40 flex items-start gap-4">
              <div className="w-9 h-9 rounded bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <Award className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-mono uppercase text-slate-400">5. Certification & Evidence Package</div>
                <div className="text-sm font-bold text-emerald-300 mt-0.5 flex items-center gap-2">
                  <span>{currentCert?.tier || 'AIM Registered'}</span>
                  <span className="text-xs font-mono text-slate-400">({currentCert?.versionNumber})</span>
                </div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  Attached Evidence Docs: {currentSong?.evidenceAttachments.length} items · Cert ID: {currentCert?.certificateId}
                </div>
                {currentSong?.moneyEvents && currentSong.moneyEvents.length > 0 && (
                  <div className="text-[11px] font-mono text-emerald-400 mt-1 flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5" />
                    Revenue Events: {currentSong.moneyEvents.length} recorded ({currentSong.moneyEvents[0].currency} {currentSong.moneyEvents[0].amountGross})
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400 font-mono">
            Graph nodes permanently linked via immutable SHA-256 digests
          </span>
          <button
            onClick={() => {
              if (currentSong) {
                onSelectSong(currentSong.songId);
                onClose();
              }
            }}
            className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded transition-colors inline-flex items-center gap-1.5"
          >
            Open in Workstation
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
