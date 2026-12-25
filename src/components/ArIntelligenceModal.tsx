/**
 * AIM VAULT — A&R & Catalogue Intelligence Engine
 * Days 29-30: Evidence-based catalogue intelligence, sync licensing suitability,
 * hook structure indicators, and stem readiness.
 * Rule: Do not pretend to predict commercial success with certainty.
 */

import React from 'react';
import {
  X,
  Sparkles,
  Film,
  Tv,
  Gamepad2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { Song } from '../types/aim';
import { aimVaultStore } from '../services/store';

interface ArIntelligenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  song: Song | null;
  onOpenSongDetail: (songId: string) => void;
}

export const ArIntelligenceModal: React.FC<ArIntelligenceModalProps> = ({
  isOpen,
  onClose,
  song,
  onOpenSongDetail,
}) => {
  if (!isOpen || !song) return null;

  const activeVersion = song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = song.certificates.find(c => c.isCurrent);

  // Genuine evidence-based A&R & sync readiness checks (no hardcoded pass badges)
  const bitDepth = activeFile?.forensics?.bitDepth ?? 0;
  const sampleRateHz = activeFile?.forensics?.sampleRateHz ?? 0;
  const codecStr = `${activeFile?.forensics?.codec ?? ''} ${activeFile?.forensics?.container ?? ''}`.toUpperCase();
  const isLossy =
    !activeFile?.forensics ||
    /MP3|AAC|M4A|OGG|OPUS|WMA|LOSSY/.test(codecStr) ||
    (activeFile?.qualityMetrics?.lossyCutoffKhz !== undefined &&
      activeFile.qualityMetrics.lossyCutoffKhz < 19.5);
  const is24BitLossless = bitDepth >= 24 && !isLossy;

  const sealedStemCount = song.stems?.length ?? 0;
  const hasStemPackEvidence = song.evidenceAttachments.some(
    e => e.category === 'stem_pack' || e.title.toLowerCase().includes('stem')
  );
  const hasStems = sealedStemCount > 0 || hasStemPackEvidence;
  const hasInstrumental = song.versions.some(v => v.relationshipToParent === 'instrumental');

  const totalCompSplit = song.rightsParties.reduce((acc, p) => acc + p.compositionSplit, 0);
  const totalMasterSplit = song.rightsParties.reduce((acc, p) => acc + p.masterSplit, 0);
  const splitsEqual100 =
    song.rightsParties.length > 0 &&
    Math.abs(totalCompSplit - 100) < 0.01 &&
    Math.abs(totalMasterSplit - 100) < 0.01;
  const allContractsExecuted =
    song.rightsParties.length > 0 && song.rightsParties.every(p => p.confirmedWithEvidence);

  const hasIsrc = Boolean(song.isrc && song.isrc.trim().length > 0);
  const hasCert = Boolean(currentCert);
  const hasIsrcAndCert = hasIsrc && hasCert;

  // Transparent 100-point sync clearance readiness score derived strictly from verifiable evidence
  let suitabilityScore = 0;
  if (is24BitLossless) suitabilityScore += 20;
  else if (!isLossy && bitDepth >= 16) suitabilityScore += 10;
  if (hasStems) suitabilityScore += 20;
  if (hasInstrumental) suitabilityScore += 10;
  if (splitsEqual100) suitabilityScore += 15;
  if (splitsEqual100 && allContractsExecuted) suitabilityScore += 15;
  if (hasIsrc) suitabilityScore += 10;
  if (hasCert) suitabilityScore += 10;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                A&amp;R Catalogue &amp; Sync Intelligence
              </h2>
              <p className="text-[11px] text-slate-400">
                Evidence-based licensing evaluation, structural markers, and asset readiness.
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
          {/* Track Summary */}
          <div className="bg-slate-900/60 p-4 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-sans">
            <div>
              <div className="text-sm font-bold text-slate-100">{song.title}</div>
              <div className="text-xs text-slate-400 font-mono mt-0.5 tabular-nums">
                {song.artist} · Key: {song.dna?.musicalKey || 'Unanalyzed'} · BPM: {song.dna?.bpm ?? '—'} · Energy: {song.dna?.energyScore ?? '—'}/100
              </div>
            </div>

            <div className="text-right font-mono tabular-nums">
              <div className="text-[10px] uppercase text-slate-400">Sync Clearance Readiness:</div>
              <div
                className={`text-base font-bold mt-0.5 ${
                  suitabilityScore >= 80
                    ? 'text-emerald-400'
                    : suitabilityScore >= 50
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              >
                {suitabilityScore}% Qualified
              </div>
            </div>
          </div>

          {/* Sync Suitability & Category Alignments */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-300">
              Aesthetic &amp; Sync Category Alignment:
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 bg-slate-900/60 rounded border border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <Film className="w-3.5 h-3.5 text-sky-400" />
                  Film / Cinematic Trailers
                </div>
                <div className="text-[11px] text-slate-400 font-sans">
                  Dynamic range ({activeFile?.qualityMetrics?.dynamicRangeLRA ?? '—'} LU) provides measurable headroom for dramatic scoring.
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <Tv className="w-3.5 h-3.5 text-purple-400" />
                  Episodic Television Drama
                </div>
                <div className="text-[11px] text-slate-400 font-sans">
                  {song.dna?.moodTags?.length ? song.dna.moodTags.join(', ') : 'Recorded sonic'} textures align with narrative scene placement.
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <Gamepad2 className="w-3.5 h-3.5 text-emerald-400" />
                  Gaming &amp; Interactive Media
                </div>
                <div className="text-[11px] text-slate-400 font-sans">
                  {song.dna?.bpm ? `${song.dna.bpm} BPM` : 'Unmeasured'} pulse{hasStems ? ' with isolated stems ready for adaptive layering.' : ' — isolate stems for adaptive gameplay stems.'}
                </div>
              </div>
            </div>
          </div>

          {/* Deliverables & Asset Audit */}
          <div className="space-y-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-300">
              Licensing Asset Checklist (Live Evidence Evaluation):
            </div>

            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
              {/* Check 1: 24-bit Lossless Master */}
              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {is24BitLossless ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : !isLossy && bitDepth >= 16 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span className="text-slate-200">24-bit Lossless Studio Master File</span>
                </div>
                <span
                  className={`tabular-nums ${
                    is24BitLossless
                      ? 'text-emerald-400'
                      : !isLossy && bitDepth >= 16
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {activeFile?.forensics
                    ? `${bitDepth}-bit / ${sampleRateHz}Hz (${isLossy ? 'LOSSY' : 'LOSSLESS'})`
                    : 'NO MASTER FILE'}
                </span>
              </div>

              {/* Check 2: Multitrack Stems Ready */}
              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {hasStems ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-600 inline-block shrink-0" />
                  )}
                  <span className="text-slate-200">Multitrack Isolated Stems Vaulted</span>
                </div>
                <span className={hasStems ? 'text-emerald-400 tabular-nums' : 'text-slate-500'}>
                  {sealedStemCount > 0
                    ? `${sealedStemCount} STEMS SEALED`
                    : hasStemPackEvidence
                    ? 'STEM PACK ATTACHED'
                    : 'NOT VAULTED'}
                </span>
              </div>

              {/* Check 3: Instrumental Version */}
              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {hasInstrumental ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-600 inline-block shrink-0" />
                  )}
                  <span className="text-slate-200">Instrumental Version Available</span>
                </div>
                <span className={hasInstrumental ? 'text-emerald-400' : 'text-slate-500'}>
                  {hasInstrumental ? 'ATTACHED IN TREE' : 'NOT DETECTED'}
                </span>
              </div>

              {/* Check 4: 100% Split Rights & Executed Contracts */}
              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {splitsEqual100 && allContractsExecuted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : splitsEqual100 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span className="text-slate-200">100% Split Rights Cleared with Executed Contracts</span>
                </div>
                <span
                  className={
                    splitsEqual100 && allContractsExecuted
                      ? 'text-emerald-400'
                      : splitsEqual100
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }
                >
                  {splitsEqual100 && allContractsExecuted
                    ? 'FULLY EXECUTED'
                    : splitsEqual100
                    ? '100% LOGGED · CONTRACTS PENDING'
                    : `INCOMPLETE (${totalCompSplit}% / ${totalMasterSplit}%)`}
                </span>
              </div>

              {/* Check 5: Permanent ISRC & Certificate */}
              <div className="p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {hasIsrcAndCert ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : hasCert || hasIsrc ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-600 inline-block shrink-0" />
                  )}
                  <span className="text-slate-200">Permanent ISRC &amp; Certificate ID Recorded</span>
                </div>
                <span
                  className={
                    hasIsrcAndCert
                      ? 'text-emerald-400'
                      : hasCert || hasIsrc
                      ? 'text-amber-400'
                      : 'text-slate-500'
                  }
                >
                  {hasIsrcAndCert
                    ? `${song.isrc} · ${currentCert?.certificateId}`
                    : hasCert
                    ? `ISRC MISSING · ${currentCert?.certificateId}`
                    : hasIsrc
                    ? `${song.isrc} · CERT MISSING`
                    : 'UNASSIGNED'}
                </span>
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-900/60 rounded border border-slate-800 text-[11px] text-slate-400 font-sans leading-relaxed">
            <strong>Evidence-Based Boundary:</strong> AIM does not predict commercial streaming counts. A&amp;R intelligence scores reflect verifiable technical compliance, stem availability, and contractual clearance required for high-value sync licensing placements.
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-xs">
          <button
            onClick={() => {
              onOpenSongDetail(song.songId);
              onClose();
            }}
            className="text-emerald-400 hover:underline inline-flex items-center gap-1 font-mono"
          >
            Open Song Detail Page
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onClose}
            className="px-3.5 py-1 text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors font-mono"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
