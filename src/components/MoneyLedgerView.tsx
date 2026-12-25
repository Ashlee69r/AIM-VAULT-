/**
 * AIM VAULT — Money & Royalties Ledger
 * Days 31-32: Financial evidence ledger, distributor statement ingestion,
 * and automated rights-split payout calculator.
 */

import React, { useState, useEffect } from 'react';
import {
  DollarSign,
  Plus,
  TrendingUp,
  FileSpreadsheet,
  Download,
  PieChart,
} from 'lucide-react';
import { MoneyEvent, Song } from '../types/aim';
import { aimVaultStore, calculateChannelSplitPayouts } from '../services/store';
import { escapeCsvCell } from '../services/crypto';

interface MoneyLedgerViewProps {
  songs: Song[];
  onOpenSongDetail: (songId: string) => void;
  onOpenValuation?: (songId?: string) => void;
}

export const MoneyLedgerView: React.FC<MoneyLedgerViewProps> = ({
  songs,
  onOpenSongDetail,
  onOpenValuation,
}) => {
  const [selectedSongId, setSelectedSongId] = useState<string>(songs[0]?.songId || '');
  const [isAddingEvent, setIsAddingEvent] = useState(false);

  // Form state
  const [revenueType, setRevenueType] = useState<MoneyEvent['revenueType']>('STREAMING');
  const [distributor, setDistributor] = useState('Spotify for Artists / DistroKid');
  const [amountGross, setAmountGross] = useState('1250.00');
  const [currency, setCurrency] = useState('EUR');
  const [period, setPeriod] = useState('2026-Q3');
  const [notes, setNotes] = useState('Digital streaming master royalties.');

  // Sync selected song when workspace mode or catalogue changes
  useEffect(() => {
    if (songs.length === 0) {
      if (selectedSongId !== '') setSelectedSongId('');
      return;
    }
    if (!songs.some(s => s.songId === selectedSongId)) {
      setSelectedSongId(songs[0].songId);
    }
  }, [songs, selectedSongId]);

  // Collect all money events across catalogue
  const allEvents: { event: MoneyEvent; song: Song }[] = [];
  songs.forEach(song => {
    song.moneyEvents.forEach(event => {
      allEvents.push({ event, song });
    });
  });

  const totalGross = allEvents.reduce((acc, curr) => acc + curr.event.amountGross, 0);
  const currentSong = songs.find(s => s.songId === selectedSongId) || songs[0];

  const handleExportLedgerCsv = () => {
    const headers = [
      'Event ID',
      'Period',
      'Revenue Channel',
      'Song ID',
      'Song Title',
      'Payer / Distributor',
      'Currency',
      'Gross Amount',
      'Net Amount',
      'Received At',
      'Notes',
    ];
    const rows = allEvents.map(({ event, song }) =>
      [
        event.eventId,
        event.period,
        event.revenueType,
        song.songId,
        song.title,
        event.distributorOrPayer,
        event.currency,
        event.amountGross.toFixed(2),
        event.amountNet.toFixed(2),
        event.receivedAt,
        event.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `aim_royalties_ledger_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRecordEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSong) return;

    const gross = parseFloat(amountGross);
    if (isNaN(gross) || gross <= 0) return;

    await aimVaultStore.recordMoneyEvent({
      songId: currentSong.songId,
      revenueType,
      distributorOrPayer: distributor.trim(),
      amountGross: gross,
      amountNet: Math.round(gross * 0.85 * 100) / 100, // 15% distributor fee standard
      currency,
      period,
      notes: notes.trim(),
      actor: {
        userId: 'USR-FINANCE-01',
        name: 'Financial Operations Lead',
        role: 'Royalty Accountant',
        organization: 'AIM Vault Core',
      },
    });

    setIsAddingEvent(false);
  };

  const handleSimulateStatementImport = async () => {
    if (!currentSong) return;
    const sampleStatement = [
      { type: 'STREAMING' as const, payer: 'Apple Music Master Ingest', amount: 840.50, period: '2026-08' },
      { type: 'YOUTUBE_CONTENT_ID' as const, payer: 'YouTube Content ID Automated Monetization', amount: 310.20, period: '2026-08' },
      { type: 'SYNC_LICENSING' as const, payer: 'Nordic Indie Film Soundtrack Placement', amount: 3500.00, period: '2026-Q3' },
    ];

    for (const item of sampleStatement) {
      await aimVaultStore.recordMoneyEvent({
        songId: currentSong.songId,
        revenueType: item.type,
        distributorOrPayer: item.payer,
        amountGross: item.amount,
        amountNet: Math.round(item.amount * 0.85 * 100) / 100,
        currency: 'EUR',
        period: item.period,
        notes: 'Imported via automated distributor statement ingestion.',
        actor: {
          userId: 'USR-FINANCE-AUTO',
          name: 'Distributor API Bridge',
          role: 'Statement Auditor',
          organization: 'AIM Vault Core',
        },
      });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <DollarSign className="w-6 h-6 text-emerald-400" />
            Money & Royalties Ledger
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Rule: Do not claim revenue without supporting evidence. Track gross receipts, distributor statements, and split calculations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenValuation && (
            <button
              onClick={() => onOpenValuation(selectedSongId)}
              className="px-3 py-1.5 text-xs font-mono font-medium text-emerald-300 hover:text-emerald-100 bg-emerald-950/60 border border-emerald-800 rounded-md hover:bg-emerald-900 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              title="Valuate Catalogue IP Assets in AUD / DCF / Market Multiples"
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              Valuate Catalogue (AUD)
            </button>
          )}

          <button
            onClick={handleExportLedgerCsv}
            disabled={allEvents.length === 0}
            className="px-3 py-1.5 text-xs font-mono font-medium text-slate-300 hover:text-slate-100 disabled:opacity-50 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="Export formula-safe RFC-4180 CSV ledger"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Export Ledger CSV
          </button>

          <button
            onClick={handleSimulateStatementImport}
            className="px-3 py-1.5 text-xs font-mono font-medium text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="Import simulated multi-channel distributor statement"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
            Import Statement Batch
          </button>

          <button
            onClick={() => setIsAddingEvent(true)}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md shadow-sm transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Revenue Event
          </button>
        </div>
      </div>

      {/* Financial Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
          <div className="text-[10px] font-mono uppercase text-slate-400">Total Catalogue Gross</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
            EUR {totalGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">
            {allEvents.length} recorded receipt event(s)
          </div>
        </div>

        <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
          <div className="text-[10px] font-mono uppercase text-slate-400">Sync Licensing Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
            EUR{' '}
            {allEvents
              .filter(e => e.event.revenueType === 'SYNC_LICENSING')
              .reduce((a, b) => a + b.event.amountGross, 0)
              .toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">
            High-margin commercial placements
          </div>
        </div>

        <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
          <div className="text-[10px] font-mono uppercase text-slate-400">Streaming & DSP Mechanicals</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
            EUR{' '}
            {allEvents
              .filter(e => e.event.revenueType === 'STREAMING' || e.event.revenueType === 'MECHANICAL')
              .reduce((a, b) => a + b.event.amountGross, 0)
              .toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">
            DSP micro-cent aggregations
          </div>
        </div>

        <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
          <div className="text-[10px] font-mono uppercase text-slate-400">YouTube Content ID Claims</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
            EUR{' '}
            {allEvents
              .filter(e => e.event.revenueType === 'YOUTUBE_CONTENT_ID')
              .reduce((a, b) => a + b.event.amountGross, 0)
              .toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-slate-500 font-mono mt-1">
            Fingerprint match automated monetization
          </div>
        </div>
      </div>

      {/* Record Event Form Modal */}
      {isAddingEvent && (
        <form onSubmit={handleRecordEvent} className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Record Inbound Revenue Evidence
            </h3>
            <button
              type="button"
              onClick={() => setIsAddingEvent(false)}
              className="text-slate-400 hover:text-slate-200 text-xs"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-mono">
            <div>
              <label className="block text-slate-400 mb-1">Target Song</label>
              <select
                value={selectedSongId}
                onChange={e => setSelectedSongId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-slate-200"
              >
                {songs.map(s => (
                  <option key={s.songId} value={s.songId}>
                    {s.title} ({s.songId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Revenue Channel</label>
              <select
                value={revenueType}
                onChange={e => setRevenueType(e.target.value as MoneyEvent['revenueType'])}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-slate-200"
              >
                <option value="STREAMING">Digital Streaming (DSP)</option>
                <option value="SYNC_LICENSING">Sync Licensing (Film / TV)</option>
                <option value="YOUTUBE_CONTENT_ID">YouTube Content ID Claims</option>
                <option value="MECHANICAL">Mechanical Royalties</option>
                <option value="DIRECT_SALE">Direct Master Sale / Stem Pack</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Gross Amount (EUR)</label>
              <input
                type="number"
                step="0.01"
                value={amountGross}
                onChange={e => setAmountGross(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-slate-200"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Accounting Period</label>
              <input
                type="text"
                value={period}
                onChange={e => setPeriod(e.target.value)}
                placeholder="2026-Q3"
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-slate-200"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-slate-400 mb-1">Payer / Distributor Statement Name</label>
            <input
              type="text"
              value={distributor}
              onChange={e => setDistributor(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-200 font-mono"
              required
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded"
          >
            Append Revenue Event to Audit Ledger
          </button>
        </form>
      )}

      {/* Split Payout Breakdown for Selected Song */}
      {currentSong && currentSong.rightsParties.length > 0 && (() => {
        const payoutSummary = calculateChannelSplitPayouts(currentSong);
        return (
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                  <PieChart className="w-3.5 h-3.5 text-emerald-400" />
                  Channel-Weighted Rights Split Calculator: {currentSong.title}
                </h3>
                <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                  Master Pool: EUR {payoutSummary.masterPool.toFixed(2)} (Streaming/YT/Direct 100%, Sync 50%) · Publishing Pool: EUR {payoutSummary.publishingPool.toFixed(2)} (Mechanical 100%, Sync 50%)
                </div>
              </div>

              <div className="flex items-center gap-2">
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
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead>
                  <tr className="text-slate-400 text-[10px] uppercase border-b border-slate-800/80">
                    <th className="py-2">Stakeholder</th>
                    <th className="py-2">Role</th>
                    <th className="py-2 text-right">Comp / Master %</th>
                    <th className="py-2 text-right">Master Payout</th>
                    <th className="py-2 text-right">Publishing Payout</th>
                    <th className="py-2 text-right">Total Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {payoutSummary.rows.map(({ party, masterPayout, publishingPayout, totalNetPayout }) => (
                    <tr key={party.partyId} className="hover:bg-slate-900/20">
                      <td className="py-2.5 font-semibold text-slate-200">{party.name}</td>
                      <td className="py-2.5 text-slate-400">{party.role}</td>
                      <td className="py-2.5 text-right font-bold text-slate-300">
                        {party.compositionSplit}% / {party.masterSplit}%
                      </td>
                      <td className="py-2.5 text-right text-slate-300">
                        EUR {masterPayout.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right text-sky-300">
                        EUR {publishingPayout.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right font-bold text-emerald-400">
                        EUR {totalNetPayout.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Revenue Transactions Table */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="p-4 border-b border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center justify-between">
          <span>Recorded Financial Evidence Events ({allEvents.length})</span>
          <span className="text-[11px] font-mono text-slate-400 normal-case">All transactions immutable</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 text-[10px] uppercase bg-slate-900/60">
                <th className="py-3 px-4">Event ID / Period</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Song</th>
                <th className="py-3 px-4">Payer / Source</th>
                <th className="py-3 px-4 text-right">Gross</th>
                <th className="py-3 px-4 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {allEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 italic font-sans">
                    No revenue events recorded yet. Click "Record Revenue Event" or "Import Statement Batch".
                  </td>
                </tr>
              ) : (
                allEvents.map(({ event, song }) => (
                  <tr
                    key={event.eventId}
                    onClick={() => onOpenSongDetail(song.songId)}
                    className="hover:bg-slate-900/30 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-200">{event.eventId}</div>
                      <div className="text-[10px] text-slate-500">{event.period}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-sky-400">
                        {event.revenueType}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-sans font-medium text-slate-200">
                      <div>{song.title}</div>
                      <div className="text-[10px] font-mono text-slate-500">{song.songId}</div>
                    </td>

                    <td className="py-3 px-4 text-slate-300">
                      <div>{event.distributorOrPayer}</div>
                      {event.notes && <div className="text-[10px] text-slate-500 italic truncate max-w-xs">{event.notes}</div>}
                    </td>

                    <td className="py-3 px-4 text-right font-bold text-slate-100">
                      {event.currency} {event.amountGross.toFixed(2)}
                    </td>

                    <td className="py-3 px-4 text-right font-bold text-emerald-400">
                      {event.currency} {event.amountNet.toFixed(2)}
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
