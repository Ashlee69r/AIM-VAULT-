/**
 * AIM VAULT — Audit Ledger View
 * Append-only immutable event trail with reactive store updates,
 * full SHA-256 payload + parent chain verification, and ledger JSON export.
 */

import React, { useState, useEffect } from 'react';
import {
  ScrollText,
  Search,
  ShieldCheck,
  AlertTriangle,
  Download,
  FileText,
  Loader2,
} from 'lucide-react';
import { AuditEvent } from '../types/aim';
import { aimVaultStore } from '../services/store';
import {
  AuditChainVerificationResult,
  calculateSha256,
  escapeCsvCell,
} from '../services/crypto';
import {
  downloadPrintableHtmlDossier,
  Ed25519CounterSignatureSummary,
  printHtmlDocumentViaHiddenIframe,
} from '../services/pdfReportExport';

export const AuditTrailView: React.FC = () => {
  const [auditLog, setAuditLog] = useState<AuditEvent[]>(() => [...aimVaultStore.getAuditLog()]);
  const [searchQuery, setSearchQuery] = useState('');
  const [chainReport, setChainReport] = useState<AuditChainVerificationResult>({
    valid: true,
    checkedCount: 0,
    brokenIndex: -1,
    failureType: 'NONE',
  });
  const [selectedEntity, setSelectedEntity] = useState<string>('all');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const handleExportMasterPdf = async (mode: 'print' | 'download') => {
    setIsExportingPdf(true);
    try {
      const draft = await aimVaultStore.buildMasterProvenanceReport({
        operatorName: 'AIM Vault Forensic Auditor',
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
        // Offline fallback preserves SHA-256 report seal
      }
      const signed = ed25519
        ? await aimVaultStore.buildMasterProvenanceReport({
            operatorName: 'AIM Vault Forensic Auditor',
            ed25519,
          })
        : draft;
      if (mode === 'print') {
        printHtmlDocumentViaHiddenIframe(signed.html);
      } else {
        downloadPrintableHtmlDossier(
          signed.html,
          `${signed.reportId}_forensic_audit_dossier.html`
        );
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const log = [...aimVaultStore.getAuditLog()];
      if (!active) return;
      setAuditLog(log);
      const report = await aimVaultStore.verifyAuditChain();
      if (active) {
        setChainReport(report);
      }
    };

    void refresh();
    const unsub = aimVaultStore.subscribe(() => {
      void refresh();
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const filteredLog = auditLog.filter(event => {
    const matchSearch =
      event.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      event.entityId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      event.newState.toLowerCase().includes(searchQuery.toLowerCase()) ||
      event.actor.name.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchSearch) return false;
    if (selectedEntity !== 'all' && event.entityType !== selectedEntity) return false;

    return true;
  });

  const handleExportLedger = async () => {
    const payload = {
      schemaVersion: 'aim-vault-audit-ledger/1.1',
      exportedAt: new Date().toISOString(),
      verification: chainReport,
      events: auditLog,
    };
    const ledgerExportSha256 = await calculateSha256(JSON.stringify(payload));
    const signedBundle = { ...payload, ledgerExportSha256 };
    const blob = new Blob([JSON.stringify(signedBundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `aim_vault_audit_ledger_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportLedgerCsv = () => {
    const headers = [
      'Audit ID',
      'Timestamp',
      'Action',
      'Entity Type',
      'Entity ID',
      'Actor Name',
      'Actor Role',
      'Organization',
      'Previous State',
      'New State',
      'Parent Hash',
      'Event SHA-256 Digest',
    ];
    const rows = filteredLog.map(ev => [
      ev.auditId,
      ev.timestamp,
      ev.action,
      ev.entityType,
      ev.entityId,
      ev.actor.name,
      ev.actor.role,
      ev.actor.organization,
      ev.previousState || '',
      ev.newState,
      ev.previousEventHash,
      ev.eventHash,
    ]);
    const csv = [headers, ...rows]
      .map(row => row.map(cell => escapeCsvCell(cell)).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `aim_vault_audit_ledger_${new Date().toISOString().split('T')[0]}.csv`);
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
            <ScrollText className="w-6 h-6 text-emerald-400" />
            Append-Only Audit Ledger
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Cryptographically chained record of every ingest, location state change, rights adjustment, and certificate issuance.
          </p>
        </div>

        {/* Chain Integrity Badge & Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold flex items-center gap-1.5 ${
              chainReport.valid
                ? 'bg-emerald-950/40 border-emerald-500/60 text-emerald-300'
                : 'bg-rose-950/40 border-rose-500/60 text-rose-300'
            }`}
          >
            {chainReport.valid ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            )}
            <span>
              SHA-256 PAYLOAD & CHAIN:{' '}
              {chainReport.valid
                ? `VERIFIED (${chainReport.checkedCount} BLOCKS)`
                : `COMPROMISED AT #${chainReport.brokenIndex} (${chainReport.failureType})`}
            </span>
          </div>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportMasterPdf('print')}
            className="px-3 py-1.5 rounded-lg border border-sky-700/80 bg-sky-950/60 hover:bg-sky-900/70 disabled:opacity-50 text-xs font-mono text-sky-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            title="Print / Save Signed Master Provenance & Forensic Audit Trail PDF"
          >
            {isExportingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-sky-400" />
            )}
            Signed Master PDF
          </button>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportMasterPdf('download')}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            title="Download Standalone Signed HTML Forensic Dossier"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Signed HTML
          </button>

          <button
            onClick={() => void handleExportLedger()}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            Export Signed JSON
          </button>

          <button
            onClick={handleExportLedgerCsv}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3 text-xs">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by Action, Entity ID, Actor, or Event State..."
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md pl-9 pr-3 py-2 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div className="md:w-56">
          <select
            value={selectedEntity}
            onChange={e => setSelectedEntity(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700/80 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono"
          >
            <option value="all">All Entity Types</option>
            <option value="song">Songs</option>
            <option value="song_version">Song Versions</option>
            <option value="file">Files</option>
            <option value="stem">Stems</option>
            <option value="storage_location">Storage Locations</option>
            <option value="certificate">Certificates</option>
            <option value="evidence">Evidence Vault</option>
            <option value="rights">Rights & Splits</option>
            <option value="ai_detection">AI Detection Scans</option>
          </select>
        </div>
        {(searchQuery.trim() !== '' || selectedEntity !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedEntity('all');
            }}
            className="px-3 py-2 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono whitespace-nowrap transition-colors"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Ledger Table */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="divide-y divide-slate-800/80 font-mono text-xs">
          {filteredLog.length === 0 && (
            <div className="p-8 text-center text-slate-400 space-y-2">
              <div>No audit ledger blocks match the current search or entity filter.</div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedEntity('all');
                }}
                className="text-sky-400 hover:text-sky-300 underline"
              >
                Clear filters to show all {auditLog.length} blocks
              </button>
            </div>
          )}
          {filteredLog.map(event => (
            <div key={event.auditId} className="p-4 hover:bg-slate-900/30 transition-colors space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-200">{event.auditId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400 font-semibold">{event.action}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500 uppercase">{event.entityType} ({event.entityId})</span>
                </div>
                <span>{new Date(event.timestamp).toLocaleString()}</span>
              </div>

              <div className="text-slate-100 font-sans text-xs bg-slate-900/60 p-3 rounded border border-slate-800/80">
                {event.newState}
                {event.previousState && (
                  <div className="text-slate-400 text-[11px] mt-1 italic">
                    Previous: {event.previousState}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 pt-1">
                <div>
                  Actor: <strong className="text-slate-300">{event.actor.name}</strong> ({event.actor.role}) · {event.actor.organization}
                </div>
                <div className="flex items-center gap-2">
                  <span>Parent Hash: {event.previousEventHash.slice(0, 10)}...</span>
                  <span className="text-slate-400">→</span>
                  <span className="text-emerald-400">Digest: {event.eventHash.slice(0, 14)}...</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
