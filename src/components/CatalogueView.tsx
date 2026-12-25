/**
 * AIM VAULT — Catalogue View
 * High-density catalogue listing with unboxed metadata discipline,
 * search, tier filtering, and forensic status indicators.
 */

import React, { useState } from 'react';
import {
  Search,
  Filter,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Activity,
  ArrowRight,
  Music2,
  HardDrive,
  FileCheck2,
  TrendingUp,
  FileText,
  Loader2,
} from 'lucide-react';
import { CertificateTier, Song } from '../types/aim';
import { aimVaultStore } from '../services/store';
import {
  downloadPrintableHtmlDossier,
  Ed25519CounterSignatureSummary,
  printHtmlDocumentViaHiddenIframe,
} from '../services/pdfReportExport';

interface CatalogueViewProps {
  songs: Song[];
  onSelectSong: (songId: string) => void;
  onOpenIngest: () => void;
  onOpenValuation?: (songId?: string) => void;
}

export const CatalogueView: React.FC<CatalogueViewProps> = ({
  songs,
  onSelectSong,
  onOpenIngest,
  onOpenValuation,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [aiFilter, setAiFilter] = useState<string>('all');
  const [storageFilter, setStorageFilter] = useState<string>('all');
  const [isExportingMasterPdf, setIsExportingMasterPdf] = useState(false);

  const handleExportMasterProvenancePdf = async (mode: 'print' | 'download') => {
    setIsExportingMasterPdf(true);
    try {
      const draft = await aimVaultStore.buildMasterProvenanceReport({
        operatorName: 'AIM Vault Catalogue Authority',
      });
      let ed25519: Ed25519CounterSignatureSummary | null = null;
      try {
        const res = await fetch('/api/crypto/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entityType: 'MASTER_PROVENANCE_REPORT',
            entityId: draft.reportId,
            payload: draft.canonicalPayload,
          }),
        });
        if (res.ok) {
          ed25519 = (await res.json()) as Ed25519CounterSignatureSummary;
        }
      } catch {
        // Offline / local-only fallback uses canonical SHA-256 report seal
      }
      const signed = ed25519
        ? await aimVaultStore.buildMasterProvenanceReport({
            operatorName: 'AIM Vault Catalogue Authority',
            ed25519,
          })
        : draft;

      if (mode === 'print') {
        printHtmlDocumentViaHiddenIframe(signed.html);
      } else {
        downloadPrintableHtmlDossier(
          signed.html,
          `${signed.reportId}_signed_master_provenance.html`
        );
      }
    } finally {
      setIsExportingMasterPdf(false);
    }
  };

  const filteredSongs = songs.filter(song => {
    // Search query
    const matchQuery =
      song.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      song.artist.toLowerCase().includes(searchQuery.toLowerCase()) ||
      song.songId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (song.isrc && song.isrc.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchQuery) return false;

    // Current certification tier
    const currentCert = song.certificates.find(c => c.isCurrent);
    if (tierFilter !== 'all' && currentCert?.tier !== tierFilter) {
      return false;
    }

    // AI Classification filter
    if (aiFilter === 'conflicting') {
      const isConflicting =
        song.aiDetections.length >= 2 &&
        song.aiDetections.some(d => d.classification === 'Likely AI') &&
        song.aiDetections.some(d => d.classification === 'Likely Human');
      if (!isConflicting) return false;
    } else if (aiFilter === 'ai_generated') {
      if (!song.aiDetections.some(d => d.classification === 'Likely AI')) return false;
    } else if (aiFilter === 'human_composition') {
      if (song.aiDetections.some(d => d.classification === 'Likely AI')) return false;
    }

    // Storage filter
    if (storageFilter === 'has_missing') {
      if (song.storageLocationsSummary.missingCount === 0) return false;
    }

    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* View Header & Metric Highlights */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight">
            Music Evidence Catalogue
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Immutable song records, acoustic fingerprints, multi-provider AI audits, and version lineages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isExportingMasterPdf}
            onClick={() => void handleExportMasterProvenancePdf('print')}
            className="px-3.5 py-2 text-xs font-mono font-medium text-sky-200 hover:text-white bg-sky-950/60 border border-sky-800 rounded-md hover:bg-sky-900/60 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="Generate & Print Cryptographically Signed Master Catalogue Provenance & Audit Trail PDF (SHA-256 + Server Ed25519)"
          >
            {isExportingMasterPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-sky-400" />
            )}
            Master Provenance PDF
          </button>

          {onOpenValuation && (
            <button
              onClick={() => onOpenValuation()}
              className="px-3.5 py-2 text-xs font-mono font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-950/60 border border-emerald-800 rounded-md hover:bg-emerald-900/60 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              title="Open Catalogue Financial Valuation & NPV Audit Station (AUD)"
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              Catalogue Valuation (AUD)
            </button>
          )}

          <button
            onClick={onOpenIngest}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md shadow-sm transition-colors whitespace-nowrap"
          >
            + Ingest Master Audio
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          {/* Search Input */}
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by Song Title, Artist, AIM ID, or ISRC..."
              className="w-full bg-slate-900 border border-slate-700/80 rounded-md pl-9 pr-3 py-2 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono text-xs"
            />
          </div>

          {/* Certification Tier Filter */}
          <div>
            <select
              value={tierFilter}
              onChange={e => setTierFilter(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
            >
              <option value="all">All Certification Tiers</option>
              <option value="AIM Registered">Tier 1: AIM Registered</option>
              <option value="AIM Analysed">Tier 2: AIM Analysed</option>
              <option value="AIM Identified">Tier 3: AIM Identified</option>
              <option value="AIM Provenance">Tier 4: AIM Provenance</option>
              <option value="AIM Evidence Verified">Tier 5: AIM Evidence Verified</option>
              <option value="AIM Certified">Tier 6: AIM Certified</option>
            </select>
          </div>

          {/* AI / Evidence Filter */}
          <div>
            <select
              value={aiFilter}
              onChange={e => setAiFilter(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
            >
              <option value="all">All Creation Profiles</option>
              <option value="conflicting">Conflicting AI Detectors ⚠️</option>
              <option value="human_composition">Human Composition</option>
              <option value="ai_generated">AI Generated / Hybrid</option>
            </select>
          </div>
        </div>

        {/* Quick Filter Count Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
          <div className="flex items-center gap-3 tabular-nums">
            <span>
              Showing <strong className="text-slate-200">{filteredSongs.length}</strong> of{' '}
              {songs.length} catalogue items
            </span>
            {(searchQuery || tierFilter !== 'all' || aiFilter !== 'all' || storageFilter !== 'all') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setTierFilter('all');
                  setAiFilter('all');
                  setStorageFilter('all');
                }}
                className="text-emerald-400 hover:text-emerald-300 hover:underline font-mono whitespace-nowrap"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setStorageFilter(storageFilter === 'has_missing' ? 'all' : 'has_missing')}
              className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors whitespace-nowrap ${
                storageFilter === 'has_missing'
                  ? 'bg-amber-950 text-amber-300 border border-amber-800'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Filter: Missing Storage Nodes Only
            </button>
          </div>
        </div>
      </div>

      {/* Catalogue Table */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-[11px] bg-slate-900/60 uppercase">
                <th className="py-3 px-4 font-semibold">Title & Artist</th>
                <th className="py-3 px-4 font-semibold">Stable ID / ISRC</th>
                <th className="py-3 px-4 font-semibold">Lineage Versions</th>
                <th className="py-3 px-4 font-semibold">Certification Tier</th>
                <th className="py-3 px-4 font-semibold">AI Detection Status</th>
                <th className="py-3 px-4 font-semibold">Storage Health</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredSongs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 italic font-sans text-xs">
                    No songs match current filters. Click "+ Ingest Master Audio" to add.
                  </td>
                </tr>
              ) : (
                filteredSongs.map(song => {
                  const currentCert = song.certificates.find(c => c.isCurrent);
                  const isConflicting =
                    song.aiDetections.length >= 2 &&
                    song.aiDetections.some(d => d.classification === 'Likely AI') &&
                    song.aiDetections.some(d => d.classification === 'Likely Human');
                  const activeVersion =
                    song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
                  const activeFile = activeVersion
                    ? aimVaultStore.getFileById(activeVersion.fileId)
                    : undefined;

                  return (
                    <tr
                      key={song.songId}
                      onClick={() => onSelectSong(song.songId)}
                      className="hover:bg-slate-900/40 cursor-pointer transition-colors group"
                    >
                      {/* Title & Artist */}
                      <td className="py-3.5 px-4 font-sans">
                        <div className="font-semibold text-slate-100 group-hover:text-emerald-300 transition-colors text-xs flex items-center gap-1.5">
                          <span>{song.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <span>{song.artist}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-500">{song.genre}</span>
                        </div>
                      </td>

                      {/* Stable ID */}
                      <td className="py-3.5 px-4 text-slate-300 text-[11px]">
                        <div>{song.songId}</div>
                        {song.isrc && (
                          <div className="text-[10px] text-slate-500 mt-0.5">{song.isrc}</div>
                        )}
                      </td>

                      {/* Versions Count & Forensic Specs */}
                      <td className="py-3.5 px-4 text-slate-300 text-[11px] tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>
                            {song.versions.length} Version{song.versions.length === 1 ? '' : 's'} ·{' '}
                            {song.stems?.length || 0} Stem{(song.stems?.length || 0) === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                          {activeFile?.midiForensics
                            ? `MIDI SMF-${activeFile.midiForensics.format} · ${activeFile.midiForensics.trackCount} tracks · ${activeFile.midiForensics.estimatedBpm} BPM`
                            : activeFile?.dawProjectForensics
                            ? `${activeFile.dawProjectForensics.detectedDaw} · ${activeFile.dawProjectForensics.entryCount} entries`
                            : activeFile?.forensics
                            ? `${activeFile.forensics.bitDepth}-bit / ${(activeFile.forensics.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')}kHz · ${activeVersion?.versionName || 'Master'}`
                            : `Active: ${activeVersion?.versionName || 'Master'}`}
                        </div>
                      </td>

                      {/* Certification Tier */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 text-emerald-400 font-semibold text-[11px]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{currentCert?.tier || 'AIM Registered'}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {currentCert?.versionNumber || 'v1.0'}
                        </div>
                      </td>

                      {/* AI Detection Status */}
                      <td className="py-3.5 px-4 text-[11px]">
                        {isConflicting ? (
                          <div className="text-amber-300 flex items-center gap-1 font-semibold">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                            <span>Conflicting Evidence</span>
                          </div>
                        ) : song.aiDetections.length > 0 ? (
                          <div className="text-slate-300">
                            {song.aiDetections[0].classification} ({song.aiDetections[0].score}%)
                          </div>
                        ) : (
                          <div className="text-slate-400">Human / Unscanned</div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {song.aiDetections.length} Provider Scan{song.aiDetections.length === 1 ? '' : 's'}
                        </div>
                      </td>

                      {/* Storage Health */}
                      <td className="py-3.5 px-4 text-[11px]">
                        {song.storageLocationsSummary.missingCount > 0 ? (
                          <span className="text-amber-400 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {song.storageLocationsSummary.missingCount} Missing
                          </span>
                        ) : (
                          <span className="text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {song.storageLocationsSummary.onlineCount} Online
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            onSelectSong(song.songId);
                          }}
                          className="px-2.5 py-1 text-[11px] font-mono font-medium text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors inline-flex items-center gap-1"
                        >
                          Workstation
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
