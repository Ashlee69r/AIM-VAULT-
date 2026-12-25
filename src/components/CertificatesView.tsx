/**
 * AIM VAULT — Certificates Repository View
 * Days 25-26: All issued tamper-evident certificates across catalogue items,
 * with tier levels, signature digests, and quick verification modal trigger.
 */

import React, { useState, useEffect } from 'react';
import {
  Award,
  ShieldCheck,
  AlertTriangle,
  Search,
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  Loader2,
} from 'lucide-react';
import { AimCertificate, Song } from '../types/aim';
import { verifyCertificateSignature } from '../services/crypto';
import { aimVaultStore } from '../services/store';

interface CertificatesViewProps {
  songs: Song[];
  onOpenCertificate: (certificateId: string) => void;
  onOpenSongDetail: (songId: string) => void;
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  songs,
  onOpenCertificate,
  onOpenSongDetail,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [sigStatus, setSigStatus] = useState<Record<string, boolean>>({});
  const [isBatchSealing, setIsBatchSealing] = useState(false);
  const [batchSealNotice, setBatchSealNotice] = useState<string | null>(null);

  const handleBatchSealC2paV22 = async () => {
    setIsBatchSealing(true);
    setBatchSealNotice(null);
    try {
      const summary = await aimVaultStore.batchUpgradeCatalogueToC2paV22({
        userId: 'USR-OPERATOR-01',
        name: 'Alex Vance',
        role: 'Provenance & Mastering Engineer',
        organization: 'AIM Vault Core',
      });
      setBatchSealNotice(
        `C2PA v2.2 Batch Seal Complete: ${summary.upgradedCount} upgraded, ${summary.alreadyV22Count} already v2.2 (${summary.totalSongs} total works).`
      );
    } finally {
      setIsBatchSealing(false);
    }
  };

  const allCerts: { cert: AimCertificate; song: Song }[] = [];
  songs.forEach(song => {
    song.certificates.forEach(cert => {
      allCerts.push({ cert, song });
    });
  });

  useEffect(() => {
    let active = true;
    const verifyAll = async () => {
      const results: Record<string, boolean> = {};
      for (const { cert } of allCerts) {
        try {
          results[cert.certificateId] = await verifyCertificateSignature(cert);
        } catch {
          results[cert.certificateId] = false;
        }
      }
      if (active) {
        setSigStatus(results);
      }
    };
    void verifyAll();
    return () => {
      active = false;
    };
  }, [songs]);

  const filteredCerts = allCerts.filter(({ cert, song }) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      song.title.toLowerCase().includes(q) ||
      song.artist.toLowerCase().includes(q) ||
      cert.certificateId.toLowerCase().includes(q) ||
      cert.signatureHash.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (tierFilter !== 'all' && cert.tier !== tierFilter) return false;
    return true;
  });

  const verifiedCount = Object.values(sigStatus).filter(Boolean).length;
  const tamperedCount = Object.values(sigStatus).filter(v => v === false).length;

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <Award className="w-6 h-6 text-emerald-400" />
            Certificates Repository
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Versioned certificates certifying examined evidence packages. Historical certificates remain permanently accessible.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <button
            type="button"
            disabled={isBatchSealing}
            onClick={() => void handleBatchSealC2paV22()}
            className="px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title="Upgrade every catalogue song to C2PA v2.2 with Hard + Soft Bindings and DDEX ERN 4.3 ContainsAI"
          >
            {isBatchSealing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Fingerprint className="w-3.5 h-3.5" />
            )}
            {isBatchSealing ? 'Sealing All...' : 'Seal All C2PA v2.2'}
          </button>

          <span className="px-2.5 py-1 rounded-md bg-emerald-950/50 border border-emerald-800/80 text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            {verifiedCount}/{allCerts.length} Verified
          </span>
          {tamperedCount > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-rose-950/60 border border-rose-700 text-rose-300 flex items-center gap-1.5 font-bold">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              {tamperedCount} Tampered
            </span>
          )}
        </div>
      </div>

      {batchSealNotice && (
        <div className="p-3 rounded-lg bg-sky-950/40 border border-sky-800/80 text-xs font-mono text-sky-200 flex items-center justify-between gap-3">
          <span>{batchSealNotice}</span>
          <button
            type="button"
            onClick={() => setBatchSealNotice(null)}
            className="text-sky-300 hover:text-white underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by Song Title, Artist, Certificate ID, or Signature..."
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md pl-9 pr-3 py-2 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          />
        </div>

        <div className="md:w-64">
          <select
            value={tierFilter}
            onChange={e => setTierFilter(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          >
            <option value="all">All Certification Tiers ({allCerts.length})</option>
            <option value="AIM Registered">Tier 1: AIM Registered</option>
            <option value="AIM Analysed">Tier 2: AIM Analysed</option>
            <option value="AIM Identified">Tier 3: AIM Identified</option>
            <option value="AIM Provenance">Tier 4: AIM Provenance</option>
            <option value="AIM Evidence Verified">Tier 5: AIM Evidence Verified</option>
            <option value="AIM Certified">Tier 6: AIM Certified</option>
          </select>
        </div>
      </div>

      {filteredCerts.length === 0 ? (
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-12 text-center text-xs text-slate-500 italic">
          No certificates match the current filter criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCerts.map(({ cert, song }) => {
            const sigValid = sigStatus[cert.certificateId];
            const isTampered = sigValid === false;

            return (
              <div
                key={cert.certificateId}
                className={`bg-[#0b101c] border rounded-xl p-5 space-y-3.5 transition-colors shadow-lg flex flex-col justify-between ${
                  isTampered
                    ? 'border-rose-500/70 bg-rose-950/10'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span
                      className={`font-bold flex items-center gap-1.5 ${
                        isTampered ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {isTampered ? (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                      )}
                      {cert.tier}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          cert.isCurrent
                            ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {cert.isCurrent ? 'CURRENT' : 'SUPERSEDED'}
                      </span>
                      <span className="text-slate-400">{cert.versionNumber}</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{song.title}</h3>
                    <div className="text-xs text-slate-400 font-sans">{song.artist}</div>
                  </div>

                  <div className="p-2.5 bg-slate-900/60 rounded border border-slate-800/80 text-[11px] font-mono text-slate-400 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span>ID: {cert.certificateId}</span>
                      {sigValid === undefined ? (
                        <span className="text-[10px] text-amber-300">CHECKING...</span>
                      ) : sigValid ? (
                        <span className="text-[10px] text-emerald-400 font-bold">SHA-256 OK</span>
                      ) : (
                        <span className="text-[10px] text-rose-400 font-bold">TAMPERED</span>
                      )}
                    </div>
                    <div>Issued: {new Date(cert.issuedAt).toLocaleDateString()}</div>
                    <div className="truncate text-slate-500">
                      Signature: {cert.signatureHash.slice(0, 18)}...
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-800/60">
                  <button
                    onClick={() => onOpenCertificate(cert.certificateId)}
                    className="flex-1 py-1.5 text-xs font-mono font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors"
                  >
                    Inspect Certificate
                  </button>
                  <button
                    onClick={() => onOpenSongDetail(song.songId)}
                    className="p-1.5 text-slate-400 hover:text-slate-200 bg-slate-900 border border-slate-800 hover:bg-slate-800 rounded transition-colors"
                    title="View Song Workstation"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
