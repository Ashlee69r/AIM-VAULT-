/**
 * AIM VAULT — Rights & Ownership Registry View
 * Days 21-22: Publishing splits, master recording shares, performer permissions,
 * and release split validation (100% check).
 */

import React, { useState } from 'react';
import {
  Scale,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Search,
} from 'lucide-react';
import { Song } from '../types/aim';

interface RightsRegistryViewProps {
  songs: Song[];
  onOpenSongDetail: (songId: string) => void;
}

export const RightsRegistryView: React.FC<RightsRegistryViewProps> = ({
  songs,
  onOpenSongDetail,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'cleared' | 'attention'>('all');

  const evaluated = songs.map(song => {
    const totalComp = song.rightsParties.reduce((a, b) => a + b.compositionSplit, 0);
    const totalMaster = song.rightsParties.reduce((a, b) => a + b.masterSplit, 0);
    const isCompValid = Math.abs(totalComp - 100) < 0.01;
    const isMasterValid = Math.abs(totalMaster - 100) < 0.01;
    const allExecuted =
      song.rightsParties.length > 0 && song.rightsParties.every(p => p.confirmedWithEvidence);
    const fullyCleared = isCompValid && isMasterValid && allExecuted;
    return { song, totalComp, totalMaster, isCompValid, isMasterValid, allExecuted, fullyCleared };
  });

  const clearedCount = evaluated.filter(e => e.fullyCleared).length;
  const attentionCount = evaluated.length - clearedCount;

  const filtered = evaluated.filter(entry => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      entry.song.title.toLowerCase().includes(q) ||
      entry.song.artist.toLowerCase().includes(q) ||
      entry.song.songId.toLowerCase().includes(q) ||
      entry.song.rightsParties.some(
        p =>
          p.name.toLowerCase().includes(q) ||
          (p.proAffiliation && p.proAffiliation.toLowerCase().includes(q)) ||
          (p.ipiNumber && p.ipiNumber.toLowerCase().includes(q))
      );
    if (!matchesSearch) return false;
    if (statusFilter === 'cleared' && !entry.fullyCleared) return false;
    if (statusFilter === 'attention' && entry.fullyCleared) return false;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-emerald-400" />
            Rights &amp; Publishing Registry
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Audited splits across composition, master recordings, performer commercial consent, and AI likeness clauses.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
          <span className="px-2.5 py-1 rounded-md bg-emerald-950/50 border border-emerald-800/80 text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            {clearedCount} Executed
          </span>
          {attentionCount > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-amber-950/50 border border-amber-800/80 text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              {attentionCount} Pending Proof
            </span>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by Song, Stakeholder, PRO (BMI/PRS/ASCAP), or IPI Number..."
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md pl-9 pr-3 py-2 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          />
        </div>

        <div className="md:w-64">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'all' | 'cleared' | 'attention')}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono text-xs"
          >
            <option value="all">All Rights Records ({songs.length})</option>
            <option value="cleared">100% Splits &amp; Executed Proof ({clearedCount})</option>
            <option value="attention">Incomplete / Pending Proof ({attentionCount})</option>
          </select>
        </div>
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-12 text-center text-xs text-slate-500 italic">
            No rights split sheets match the current filter.
          </div>
        ) : (
          filtered.map(({ song, totalComp, totalMaster, isCompValid, isMasterValid }) => (
            <div
              key={song.songId}
              className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                <div>
                  <div className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    <span>{song.title}</span>
                    <span className="text-xs font-mono font-normal text-slate-500">{song.songId}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Artist: {song.artist} {song.label ? `· Label: ${song.label}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                    <span className={`px-2 py-0.5 rounded ${isCompValid ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                      Comp: {totalComp.toFixed(1)}%
                    </span>
                    <span className={`px-2 py-0.5 rounded ${isMasterValid ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                      Master: {totalMaster.toFixed(1)}%
                    </span>
                  </div>

                  <button
                    onClick={() => onOpenSongDetail(song.songId)}
                    className="px-3 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    Edit Splits
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Splits Breakdown */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="text-slate-400 text-[10px] uppercase border-b border-slate-800/60">
                      <th className="py-2">Stakeholder</th>
                      <th className="py-2">Role</th>
                      <th className="py-2">PRO Affiliation</th>
                      <th className="py-2 text-right">Composition Split</th>
                      <th className="py-2 text-right">Master Split</th>
                      <th className="py-2 text-center">Contract Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40">
                    {song.rightsParties.map(p => (
                      <tr key={p.partyId} className="hover:bg-slate-900/20">
                        <td className="py-2 font-semibold text-slate-200">{p.name}</td>
                        <td className="py-2 text-slate-400">{p.role}</td>
                        <td className="py-2 text-slate-400">
                          {p.proAffiliation
                            ? p.ipiNumber
                              ? `${p.proAffiliation} (${p.ipiNumber})`
                              : p.proAffiliation
                            : p.ipiNumber
                            ? `IPI ${p.ipiNumber}`
                            : '—'}
                        </td>
                        <td className="py-2 text-right font-bold text-slate-200 tabular-nums">{p.compositionSplit}%</td>
                        <td className="py-2 text-right font-bold text-slate-200 tabular-nums">{p.masterSplit}%</td>
                        <td className="py-2 text-center">
                          {p.confirmedWithEvidence ? (
                            <span className="text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Executed
                            </span>
                          ) : (
                            <span className="text-amber-400">Pending Proof</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
