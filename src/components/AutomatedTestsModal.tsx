/**
 * AIM VAULT — Automated Foundation QA Test Suite Runner
 * Executes real in-memory tests proving:
 * 1. Duplicate file import detects same SHA-256 & preserves both location records
 * 2. Immutable version lineage created on file change without overwriting
 * 3. Storage location marked MISSING_FROM_STORAGE per non-destructive rule
 * 4. Conflicting AI detector evidence preserved without forced consensus
 * 5. Certificate mathematical signature verification & tamper detection
 * 6. Append-only audit trail cryptographic parent hash chain integrity
 * 7. Catalogue Financial Valuation (AUD) multiple & risk discount mathematical verification
 * 8. Multi-stem provenance & tamper detection
 * 9. Archive integrity & cryptographic signature validation
 * 10. Individual stem SHA-256 verification & multitrack provenance separation
 * 11. 4-Stem STFT HPSS + Mid-Side Wiener DSP separation, null-test energy conservation & sealing
 * 12. Broadcast WAV (24-bit BWF) chunk parsing, unsigned archive rejection & DDEX XML safety
 * 13. Certificate tamper rejection, 24-bit multi-seed batch uniqueness & persisted song metadata
 * 14. CSV formula-injection neutralization & channel-weighted royalty split accounting
 * 15. Stem-by-stem spectral diff, phase cancellation, sub-ms delay auto-align & harmonic divergence
 * 16. Signed spectral diff report SHA-256 integrity, tamper rejection & neural resynthesis detection
 * 17. Revenue ledger validation, 50/50 sync split conservation & signed audit ledger export integrity
 * 18. 6-Bus multi-stem forensic isolation, 6x6 cross-stem bleed matrix & signed dossier SHA-256 integrity
 * 19. Complete Docs, PRD, AUD Valuation, Windows Portable & Desktop PKZIP archive & SHA-256 manifest integrity
 * 20. Phase 2 OpenAPI endpoints, Firestore ID sanitization & 4-tier RBAC permission matrix
 * 21. Native Windows Desktop sandbox hardening, Tauri CSP & watch-folder SHA-256 daemon
 * 22. Phase 3 printable PDF/HTML Certificate & AUD Valuation XSS escaping & integrity
 * 23. Multi-Track MIDI & Raw DAW Project ZIP ingest, SHA-256 fingerprinting & path-traversal rejection
 * 24. Waveform & MIDI roll timeline parser, SMPTE division, ZIP embedded asset extraction & peak envelope verification
 * 25. Open .dawproject XML topology/plugin/note parsing, C2PA v2.2 soft bindings & DDEX ERN 4.3 ContainsAI XML
 * 26. Signed Master Catalogue Provenance & Forensic Audit PDF/HTML report, SHA-256 seal, Ed25519 block & XSS escaping
 * 27. Batch C2PA v2.2 catalogue upgrade, Ed25519 receipt attachment & v1.4 Docs/SQL/OpenAPI/Portable ZIP kit
 */

import React, { useState } from 'react';
import {
  X,
  Play,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { aimVaultStore } from '../services/store';

interface AutomatedTestsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AutomatedTestsModal: React.FC<AutomatedTestsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [testResults, setTestResults] = useState<
    { testName: string; passed: boolean; details: string; timestamp: string }[] | null
  >(null);

  if (!isOpen) return null;

  const handleRunTests = async () => {
    setIsRunning(true);
    try {
      const results = await aimVaultStore.runAutomatedTests();
      setTestResults(results);
    } finally {
      setIsRunning(false);
    }
  };

  const allPassed = testResults && testResults.every(t => t.passed);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Automated Verification & Integrity Suite
              </h2>
              <p className="text-[11px] text-slate-400">
                Tests Phase 1 core non-negotiables directly against live engine & Web Crypto.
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          <div className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                Non-Negotiable Contract, Forensic DSP &amp; 2026 Provenance Standards Suite (27 Tests)
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Executes synthetic BWF/24-bit PCM audio generation, duplicate ingest, multi-track SMF MIDI, Open .dawproject XML topology/plugins/notes &amp; raw DAW project ZIP fingerprinting, C2PA v2.2 hard+soft bindings, batch catalogue sealing, Ed25519 receipt attachment, Signed Master Catalogue Provenance PDF/HTML XSS escaping, DDEX ERN 4.3 avs:ContainsAI XML escaping, interactive MIDI piano roll timeline &amp; embedded WAV peak-envelope extraction, ZIP path-traversal rejection, 4-stem STFT separation, 6-bus multi-stem forensic isolation &amp; cross-stem bleed matrix, stem-by-stem spectral diff &amp; phase cancellation math, signed report &amp; audit ledger integrity, null-test checks, certificate tamper detection, archive signature enforcement, CSV formula neutralization, revenue validation, channel-weighted royalty splits, and PKZIP v1.4 docs/SQL/OpenAPI/Windows portable bundle CRC-32 &amp; SHA-256 manifest integrity.
              </div>
            </div>

            <button
              onClick={handleRunTests}
              disabled={isRunning}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded shadow transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              {isRunning ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  Running Suite...
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Run All Tests Now
                </>
              )}
            </button>
          </div>

          {testResults && (
            <div className="space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] text-slate-400 uppercase tracking-wider">
                  Test Results Summary:
                </span>
                <span
                  className={`font-bold text-xs flex items-center gap-1 ${
                    allPassed ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {allPassed ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      ALL {testResults.length} TESTS PASSED (100% COMPLIANT)
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      FAILURES DETECTED
                    </>
                  )}
                </span>
              </div>

              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
                {testResults.map((t, idx) => (
                  <div key={idx} className="p-3.5 space-y-1 hover:bg-slate-900/40 transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-200 flex items-center gap-2">
                        {t.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                        <span>{t.testName}</span>
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                          t.passed
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : 'bg-rose-950 text-rose-400 border border-rose-800'
                        }`}
                      >
                        {t.passed ? 'PASSED' : 'FAILED'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 pl-5.5 leading-relaxed font-sans">
                      {t.details}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>Engine: AIM-VAULT-LOCAL-FIRST-CORE</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 text-xs text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
