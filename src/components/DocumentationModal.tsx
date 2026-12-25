/**
 * AIM VAULT — Master Documentation, Architectural Whitepaper & 66-Day Roadmap Status (v1.4.0)
 */

import React, { useState } from 'react';
import {
  X,
  BookOpen,
  CheckCircle2,
  Code2,
  Package,
  Loader2,
} from 'lucide-react';
import { aimVaultStore } from '../services/store';
import { buildCompleteDocsAndWindowsPortableZip } from '../services/docsBundle';
import { triggerZipDownload } from '../services/zipExport';

interface DocumentationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDevDocs?: () => void;
}

export const DocumentationModal: React.FC<DocumentationModalProps> = ({
  isOpen,
  onClose,
  onOpenDevDocs,
}) => {
  const [activeDocTab, setActiveDocTab] = useState<'architecture' | 'roadmap' | 'api' | 'recovery'>('architecture');
  const [isPackagingZip, setIsPackagingZip] = useState(false);

  if (!isOpen) return null;

  const handleDownloadFullBundle = async () => {
    setIsPackagingZip(true);
    try {
      const vaultSnapshotJson = await aimVaultStore.exportVaultArchive();
      const bundle = await buildCompleteDocsAndWindowsPortableZip({ vaultSnapshotJson });
      triggerZipDownload(bundle.zipBytes, bundle.filename);
    } finally {
      setIsPackagingZip(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                AIM VAULT — Master Architectural Reference & Specification
              </h2>
              <p className="text-[11px] text-slate-400">
                v1.4.0 · Production manual, 66-day roadmap verification, 2026 provenance standards, and disaster recovery protocol.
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

        {/* Tab Selection */}
        <div className="border-b border-slate-800 px-6 flex gap-4 text-xs font-mono">
          <button
            onClick={() => setActiveDocTab('architecture')}
            className={`py-2.5 border-b-2 transition-colors ${
              activeDocTab === 'architecture' ? 'border-emerald-400 text-emerald-400 font-bold' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Core Architecture & Invariants
          </button>
          <button
            onClick={() => setActiveDocTab('roadmap')}
            className={`py-2.5 border-b-2 transition-colors ${
              activeDocTab === 'roadmap' ? 'border-emerald-400 text-emerald-400 font-bold' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            66-Day Roadmap Status (100%)
          </button>
          <button
            onClick={() => setActiveDocTab('api')}
            className={`py-2.5 border-b-2 transition-colors ${
              activeDocTab === 'api' ? 'border-emerald-400 text-emerald-400 font-bold' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            C2PA v2.2, DDEX 4.3 &amp; .dawproject
          </button>
          <button
            onClick={() => setActiveDocTab('recovery')}
            className={`py-2.5 border-b-2 transition-colors ${
              activeDocTab === 'recovery' ? 'border-emerald-400 text-emerald-400 font-bold' : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Security & Disaster Recovery
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs font-sans text-slate-300 leading-relaxed">
          {activeDocTab === 'architecture' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h3 className="font-display font-bold text-sm text-slate-100">
                  The Core Principle: AIM does not own the truth; AIM owns the evidence.
                </h3>
                <p className="text-slate-400 text-xs">
                  Original media files are immutable and never silently overwritten. Every file replacement becomes a new version with an explicit parent relationship. Every scan and detector output is retained with provider, model version, timestamp, and input hash.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-[#0b101c] rounded-lg border border-slate-800 space-y-1.5 font-mono text-xs">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    NON-NEGOTIABLE RULE 1: NOTHING IS DELETED
                  </div>
                  <p className="text-slate-400 font-sans text-[11px]">
                    Catalogue evidence cannot be destructively expunged. If an S3 bucket or local volume disappears, the storage location is marked <code className="text-amber-300">MISSING_FROM_STORAGE</code> while permanently preserving its SHA-256 digest, metadata, and audit entry.
                  </p>
                </div>

                <div className="p-4 bg-[#0b101c] rounded-lg border border-slate-800 space-y-1.5 font-mono text-xs">
                  <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    NON-NEGOTIABLE RULE 2: EVIDENCE, NOT CLAIMS
                  </div>
                  <p className="text-slate-400 font-sans text-[11px]">
                    AIM distinguishes observed facts from provider probabilistic scores. If ACRCloud flags 84% AI and Cyanite flags 14% AI, AIM declares a <code className="text-amber-300">CONFLICTING_EVIDENCE</code> state rather than manufacturing a false consensus.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-[#0b101c] rounded-lg border border-slate-800 space-y-1.5 font-mono text-xs">
                <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  NON-DESTRUCTIVE 4-STEM FORENSIC ISOLATION
                </div>
                <p className="text-slate-400 font-sans text-[11px]">
                  AI-calibrated STFT HPSS + Mid-Side Wiener separation isolates Vocals, Drums, Bass, and Instrumental stems strictly in memory without altering original master audio bytes. Each derived stem carries an independent SHA-256 digest, null-test energy conservation residual, and optional cryptographically signed JSON forensic report.
                </p>
              </div>
            </div>
          )}

          {activeDocTab === 'roadmap' && (
            <div className="space-y-3 font-mono text-xs">
              <div className="text-slate-400 font-sans text-xs">
                Verification audit of all 66 development roadmap milestones (Phases 1–4, 27/27 automated tests):
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                {[
                  'Days 1–2: Foundation / Evidence Core & Hashing',
                  'Days 3–4: File Forensics & Bitstream Inspection',
                  'Days 5–6: Audio Quality Lab & LUFS Analysis',
                  'Days 7–8: Acoustic Fingerprints (Chromaprint / AcoustID)',
                  'Days 9–10: Duplicate & Version Engine Lineage',
                  'Days 11–12: Song DNA Harmonic & Structural Profiling',
                  'Days 13–14: Lyrics Studio & Version Diff Tracking',
                  'Days 15–16: AI Creation Intelligence & Seed Recording',
                  'Days 17–18: Multi-Provider AI Detection & Conflicting State',
                  'Days 19–20: Provenance / C2PA 2.1 Manifest Layer',
                  'Days 21–22: Rights & Performer Permission Registry',
                  'Days 23–24: Evidence Vault Cryptographic Attachments',
                  'Days 25–26: 6-Tier Versioned Certification Engine',
                  'Days 27–28: Release Readiness & DDEX Delivery Packager',
                  'Days 29–30: A&R Sync Licensing Assessment Engine',
                  'Days 31–32: Money & Royalties Financial Ledger',
                  'Days 33–34: Artist Workspace & Author Pipeline',
                  'Days 35–36: Label Workspace & Roster Administration',
                  'Days 37–38: Provider Framework (ACRCloud, Cyanite, S3)',
                  'Days 39–40: Public REST API Explorer & cURL Engine',
                  'Days 41–42: Commercial Sync Licensing Studio',
                  'Days 43–44: Security & Tamper Detection Center',
                  'Days 45–46: Real Catalogue Batch Ingestion Engine',
                  'Days 47–48: V1 Stabilisation, Whitepaper & Documentation',
                  'Days 49–50: AI 4-Stem Forensic Separation, DSP Tuning & API Hardening',
                  'Days 51–52: Visual Stem-by-Stem Spectral Diff Comparator & AI Mastering Advisor',
                  'Days 53–54: Root ErrorBoundary, Sync Ledger Posting, Signed Audit Exports & 17-Test QA Suite',
                  'Days 55–56: 6-Bus Multi-Stem Forensic Isolation Console, PRD/AUD Guides & Windows Portable ZIP Kit',
                  'Days 57–58: Phase 2 Firebase Cloud Firestore Multi-User RBAC & Live External/S3 SigV4 Connectors',
                  'Days 59–60: Phase 2 Real Server Ed25519 Authority, FFprobe Queue & Native Windows Desktop Kit',
                  'Days 61–62: Phase 3 Direct S3/R2 Presigned Uploads, Print-to-PDF Dossiers, Team RBAC & Keys Guide',
                  'Days 63–64: Phase 4 Multi-Track SMF MIDI, Raw DAW Project ZIP Fingerprinting & Interactive Waveform/MIDI Roll Inspector',
                  'Days 65–66: Phase 4 Open .dawproject XML Forensics, C2PA v2.2 Soft Bindings, DDEX ERN 4.3 ContainsAI, Ed25519 Counter-Signing & Signed Master Provenance PDF',
                ].map((item, idx) => (
                  <div key={idx} className="p-2.5 bg-slate-900/60 rounded border border-slate-800 flex items-center justify-between">
                    <span className="text-slate-200">{item}</span>
                    <span className="text-emerald-400 font-bold whitespace-nowrap ml-2">100% COMPLETE</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeDocTab === 'api' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-100 font-mono text-xs uppercase">C2PA v2.2 Content Credentials (Hard + Soft Bindings &amp; Ed25519)</h4>
                <p className="text-slate-400 text-xs">
                  Every certified audio master or DAW session seals a C2PA v2.2 claim manifest combining a SHA-256 Hard Binding (`c2pa.hash.data`), resilient acoustic/structural Soft Binding (`c2pa.soft-binding`), IPTC `digitalSourceType` classification, and live Server Ed25519 Root Authority counter-signing &amp; verification.
                </p>
              </div>

              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-100 font-mono text-xs uppercase">DDEX ERN 4.3 Delivery &amp; avs:ContainsAI Disclosure</h4>
                <p className="text-slate-400 text-xs">
                  Release Readiness generates entity-escaped DDEX ERN 4.3 XML manifests carrying ISRC, UPC, contributor share splits, machine-readable `&lt;avs:ContainsAI&gt;` (`None` / `Partly` / `Fully`), `AiContribution` provenance blocks, and C2PA soft-binding references for Spotify, Apple Music, and Amazon Music.
                </p>
              </div>

              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-100 font-mono text-xs uppercase">Open .dawproject XML Forensics &amp; Multi-Track MIDI</h4>
                <p className="text-slate-400 text-xs">
                  Native browser-side inspection of Bitwig/PreSonus `.dawproject` archives extracts `project.xml` track topology, VST3/CLAP/AU plugin chains, tempo, and embedded XML note clips alongside SMF-0/1/2 MIDI piano rolls and raw DAW ZIP Merkle SHA-256 manifests.
                </p>
              </div>
            </div>
          )}

          {activeDocTab === 'recovery' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-100 font-mono text-xs uppercase">Backup Integrity & Disaster Recovery Protocol</h4>
                <p className="text-slate-400 text-xs">
                  Database archives are exported as complete JSON state trees bundled with a self-referential manifest hash calculated over all songs, files, and audit events. Restoring from backup validates the integrity hash before mounting records into memory.
                </p>
              </div>

              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-100 font-mono text-xs uppercase">Server-Side API Validation & Abuse Protections</h4>
                <p className="text-slate-400 text-xs">
                  Forensic AI calls execute strictly on the backend proxy so credentials are never exposed in client bundles. Both <code className="text-emerald-400">/api/audio/separate-forensics</code> and <code className="text-emerald-400">/api/audio/spectral-diff-advise</code> validate allowlisted audio MIME types and bounded numeric telemetry, cap decoded uploads at 4 MB, strip control characters from metadata fields, enforce a reverse-proxy-aware 20 req/min per-IP rate limit, and return <code className="text-emerald-400">Cache-Control: no-store</code>, <code className="text-emerald-400">Cross-Origin-Resource-Policy: same-origin</code>, and <code className="text-emerald-400">X-Content-Type-Options: nosniff</code> without exposing stack traces.
                </p>
              </div>

              <div className="p-3 bg-slate-950 rounded border border-slate-800 font-mono text-[11px] text-slate-300">
                <div>Backup Command: <span className="text-emerald-400">aim-vault export-archive --verify-hashes</span></div>
                <div>Restore Command: <span className="text-emerald-400">aim-vault restore-archive /path/to/archive.json --strict</span></div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
          <span>AIM VAULT Infrastructure Specification v1.4.0</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadFullBundle()}
              disabled={isPackagingZip}
              className="px-3 py-1 text-slate-950 font-semibold bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isPackagingZip ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Package className="w-3.5 h-3.5" />
              )}
              {isPackagingZip ? 'Packaging...' : 'Download Docs & Windows Kit (.zip)'}
            </button>
            {onOpenDevDocs && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDevDocs();
                }}
                className="px-3 py-1 text-sky-300 hover:text-sky-100 bg-sky-950/60 border border-sky-800 rounded flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5 text-sky-400" />
                Open Dev Docs, PRD &amp; AUD Guide
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 text-slate-300 hover:text-slate-100 bg-slate-800 rounded"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
