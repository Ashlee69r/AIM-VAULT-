/**
 * AIM VAULT — Global Evidence Vault View
 * Days 23-24: Central registry of all attached evidence documents,
 * contracts, stem archives, DAW sessions, and prompt logs.
 */

import React, { useState } from 'react';
import {
  FolderLock,
  Search,
  CheckCircle2,
  AlertTriangle,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import { EvidenceAttachment, Song } from '../types/aim';

interface EvidenceVaultViewProps {
  songs: Song[];
  onOpenSongDetail: (songId: string) => void;
}

export const EvidenceVaultView: React.FC<EvidenceVaultViewProps> = ({
  songs,
  onOpenSongDetail,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Flatten all evidence attachments across catalogue
  const allEvidence: { evidence: EvidenceAttachment; song: Song }[] = [];
  songs.forEach(song => {
    song.evidenceAttachments.forEach(evidence => {
      allEvidence.push({ evidence, song });
    });
  });

  const filteredEvidence = allEvidence.filter(item => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      item.evidence.title.toLowerCase().includes(q) ||
      item.evidence.evidenceId.toLowerCase().includes(q) ||
      item.evidence.sha256.toLowerCase().includes(q) ||
      item.song.title.toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (selectedCategory !== 'all' && item.evidence.category !== selectedCategory) return false;

    return true;
  });

  const handleCopyDigest = (e: React.MouseEvent, id: string, digest: string) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(digest);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleExportManifest = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totalRecords: filteredEvidence.length,
      evidenceRecords: filteredEvidence.map(({ evidence, song }) => ({
        evidenceId: evidence.evidenceId,
        title: evidence.title,
        category: evidence.category,
        songId: song.songId,
        songTitle: song.title,
        sha256: evidence.sha256,
        sizeBytes: evidence.sizeBytes,
        verified: evidence.verified,
        uploadedAt: evidence.uploadedAt,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `aim_vault_evidence_manifest_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <FolderLock className="w-6 h-6 text-emerald-400" />
            Global Evidence Vault
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Immutable repository of executed contracts, split sheets, DAW sessions, and prompt logs hashed into the audit trail.
          </p>
        </div>

        <button
          onClick={handleExportManifest}
          className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap self-start md:self-auto"
        >
          <Download className="w-3.5 h-3.5 text-sky-400" />
          Export Manifest JSON
        </button>
      </div>

      {/* Filter and Search */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by Evidence Title, AIM Evidence ID, or SHA-256..."
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md pl-9 pr-3 py-2 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          />
        </div>

        <div className="md:w-64">
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          >
            <option value="all">All Evidence Categories ({allEvidence.length})</option>
            <option value="contract">Contracts &amp; Split Sheets</option>
            <option value="daw_session">DAW Project Sessions</option>
            <option value="stem_pack">Stem Archives</option>
            <option value="prompt_log">AI Prompt Logs</option>
            <option value="invoice_receipt">Invoices &amp; Receipts</option>
            <option value="other">Other Supporting Proof</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-[11px] bg-slate-900/60 uppercase">
                <th className="py-3 px-4 font-semibold">Evidence Title</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Linked Song</th>
                <th className="py-3 px-4 font-semibold">SHA-256 Digest</th>
                <th className="py-3 px-4 font-semibold">Size</th>
                <th className="py-3 px-4 text-right">Integrity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredEvidence.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 italic font-sans text-xs">
                    No evidence records matching current search.
                  </td>
                </tr>
              ) : (
                filteredEvidence.map(({ evidence, song }) => (
                  <tr
                    key={evidence.evidenceId}
                    onClick={() => onOpenSongDetail(song.songId)}
                    className="hover:bg-slate-900/40 cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-4 font-sans font-semibold text-slate-200 group-hover:text-emerald-300">
                      <div>{evidence.title}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">{evidence.evidenceId}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-[10px] font-mono text-sky-400 bg-sky-950/60 border border-sky-800 px-1.5 py-0.5 rounded whitespace-nowrap">
                        {evidence.category}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-slate-300 font-sans">
                      <div>{song.title}</div>
                      <div className="text-[10px] font-mono text-slate-500">{song.songId}</div>
                    </td>

                    <td className="py-3 px-4 text-slate-400 text-[11px] max-w-[230px]">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">
                          {evidence.sha256.slice(0, 14)}...{evidence.sha256.slice(-8)}
                        </span>
                        <button
                          type="button"
                          onClick={e => handleCopyDigest(e, evidence.evidenceId, evidence.sha256)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 shrink-0"
                          title="Copy full SHA-256 digest"
                        >
                          {copiedId === evidence.evidenceId ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-slate-400 text-[11px] tabular-nums whitespace-nowrap">
                      {(evidence.sizeBytes / 1024).toFixed(1)} KB
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {evidence.verified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-[10px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 text-[10px] font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Unverified
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
