/**
 * AIM VAULT — Developer Documentation Center, PRD, 2026 Provenance Standards,
 * AUD Valuation Guide & Windows Portable ZIP Export Studio (v1.4.0)
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Code2,
  Terminal,
  Database,
  Activity,
  Fingerprint,
  TrendingUp,
  Copy,
  Check,
  CheckCircle2,
  Download,
  FileCode,
  FileText,
  Package,
  Monitor,
  Loader2,
} from 'lucide-react';
import { aimVaultStore } from '../services/store';
import {
  AIM_VAULT_API_KEYS_GUIDE_MD,
  AIM_VAULT_DEVELOPER_GUIDE_MD,
  AIM_VAULT_POSTGRES_DDL_SQL,
  AIM_VAULT_PRD_MD,
  AIM_VAULT_PROVENANCE_2026_GUIDE_MD,
  AIM_VAULT_VALUATION_AUD_GUIDE_MD,
  AIM_VAULT_WINDOWS_PORTABLE_GUIDE_MD,
  buildCompleteDocsAndWindowsPortableZip,
  buildOpenApiSpecObject,
  DESKTOP_BUILD_INSTALLER_PS1,
  DESKTOP_ELECTRON_MAIN_CJS,
  DESKTOP_TAURI_CONF_JSON,
  DESKTOP_WATCH_STUDIO_FOLDER_PS1,
  PORTABLE_ENV_EXAMPLE,
  WINDOWS_BUILD_PORTABLE_ZIP_PS1,
  WINDOWS_START_BAT,
  WINDOWS_START_PS1,
} from '../services/docsBundle';
import { triggerZipDownload } from '../services/zipExport';
import { KeysSetupGuidePanel } from './KeysSetupGuidePanel';

export type DevDocsChapter =
  | 'prd'
  | 'api_reference'
  | 'dsp_math'
  | 'db_schema'
  | 'c2pa_ddex'
  | 'valuation_aud'
  | 'windows_portable'
  | 'keys_guide'
  | 'roadmap_status';

interface DevDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultChapter?: DevDocsChapter;
}

function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DevDocsModal: React.FC<DevDocsModalProps> = ({
  isOpen,
  onClose,
  defaultChapter = 'prd',
}) => {
  const [activeChapter, setActiveChapter] = useState<DevDocsChapter>(defaultChapter);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [includeVaultSnapshot, setIncludeVaultSnapshot] = useState(true);
  const [isBuildingZip, setIsBuildingZip] = useState(false);
  const [lastZipInfo, setLastZipInfo] = useState<{
    filename: string;
    fileCount: number;
    sizeKb: string;
    manifestSha256: string;
  } | null>(null);

  useEffect(() => {
    setActiveChapter(defaultChapter);
  }, [defaultChapter]);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, key: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadCompleteZip = async () => {
    setIsBuildingZip(true);
    try {
      const vaultSnapshotJson = includeVaultSnapshot
        ? await aimVaultStore.exportVaultArchive()
        : undefined;
      const bundle = await buildCompleteDocsAndWindowsPortableZip({ vaultSnapshotJson });
      triggerZipDownload(bundle.zipBytes, bundle.filename);
      setLastZipInfo({
        filename: bundle.filename,
        fileCount: bundle.fileCount,
        sizeKb: (bundle.zipBytes.byteLength / 1024).toFixed(1),
        manifestSha256: bundle.manifestSha256,
      });
    } finally {
      setIsBuildingZip(false);
    }
  };

  const handleDownloadOpenApiSpec = () => {
    downloadTextFile(
      JSON.stringify(buildOpenApiSpecObject(), null, 2),
      'aim_vault_openapi_v1.4.json',
      'application/json'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-6xl overflow-hidden shadow-2xl flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
              <Code2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100 truncate">
                AIM VAULT — Developer Docs, PRD, AUD Valuation &amp; Windows Portable Kit
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                v1.4.0 · Full PRD, C2PA v2.2 / DDEX ERN 4.3 / .dawproject guide, SQL DDL, OpenAPI 3.1, AUD IP models &amp; SHA-256 ZIP kit.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadCompleteZip()}
              disabled={isBuildingZip}
              className="text-xs font-mono font-semibold px-3 py-1.5 rounded bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Download complete PRD, Developer Guide, 2026 Provenance Guide, AUD Valuation Guide, OpenAPI v1.4, SQL DDL & Windows Portable Scripts (.zip)"
            >
              {isBuildingZip ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Package className="w-3.5 h-3.5" />
              )}
              {isBuildingZip ? 'Building ZIP...' : 'Download All (.zip)'}
            </button>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  AIM_VAULT_DEVELOPER_GUIDE_MD,
                  'AIM_VAULT_DEVELOPER_GUIDE_v1.4.md',
                  'text/markdown'
                )
              }
              className="text-xs font-mono px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors inline-flex items-center gap-1.5 border border-slate-700 whitespace-nowrap shrink-0"
              title="Download Developer Guide (Markdown)"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              Dev Guide (.md)
            </button>

            <button
              type="button"
              onClick={handleDownloadOpenApiSpec}
              className="text-xs font-mono px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors inline-flex items-center gap-1.5 border border-slate-700 whitespace-nowrap shrink-0"
              title="Download OpenAPI 3.1 Specification (JSON)"
            >
              <FileCode className="w-3.5 h-3.5 text-emerald-400" />
              OpenAPI (.json)
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 p-1 rounded transition-colors ml-1"
              aria-label="Close developer documentation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="border-b border-slate-800 px-6 flex items-center gap-4 text-xs font-mono overflow-x-auto bg-slate-950/40">
          {(
            [
              { id: 'prd', label: '1. PRD' },
              { id: 'api_reference', label: '2. REST & AI API' },
              { id: 'dsp_math', label: '3. DSP & 6-Bus Math' },
              { id: 'db_schema', label: '4. PostgreSQL DDL' },
              { id: 'c2pa_ddex', label: '5. C2PA v2.2 & DDEX 4.3' },
              { id: 'valuation_aud', label: '6. Valuation (AUD)' },
              { id: 'windows_portable', label: '7. Windows Portable & ZIP' },
              { id: 'keys_guide', label: '8. All Keys & Secrets Guide' },
              { id: 'roadmap_status', label: '9. 66-Day Roadmap' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveChapter(tab.id)}
              className={`py-3 border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                activeChapter === tab.id
                  ? 'border-emerald-400 text-emerald-400 font-bold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-300 font-sans">
          {/* CHAPTER 1: PRODUCT REQUIREMENTS DOCUMENT (PRD) */}
          {activeChapter === 'prd' && (
            <div className="space-y-5">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-400" />
                    Product Requirements Document (PRD v1.4.0)
                  </h3>
                  <p className="text-slate-400 text-xs">
                    Executive vision, non-negotiable custody invariants, functional specifications across all 66 roadmap days, 2026 provenance standards, and signed master PDF dossiers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(AIM_VAULT_PRD_MD, 'PRD_AIM_VAULT_v1.4.md', 'text/markdown')
                  }
                  className="px-3 py-1.5 text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Download PRD (.md)
                </button>
              </div>

              <pre className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                {AIM_VAULT_PRD_MD}
              </pre>
            </div>
          )}

          {/* CHAPTER 2: REST & AI API */}
          {activeChapter === 'api_reference' && (
            <div className="space-y-5">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  Express Backend &amp; REST API Conventions
                </h3>
                <p className="text-slate-400 leading-relaxed text-xs">
                  External gateway calls authenticate via{' '}
                  <code className="text-emerald-400 font-mono">{'Authorization: Bearer <AIM_API_TOKEN>'}</code>.
                  Local Express AI proxy routes enforce reverse-proxy IP rate limiting (20 req/min), audio MIME allowlisting, control-character sanitization,{' '}
                  <code className="text-sky-300 font-mono">Cache-Control: no-store</code>, and{' '}
                  <code className="text-sky-300 font-mono">Cross-Origin-Resource-Policy: same-origin</code>.
                </p>
              </div>

              {/* Endpoint: POST /api/audio/separate-forensics */}
              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-3 font-mono">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-400 font-bold text-xs">POST</span>
                    <span className="text-slate-100 font-semibold text-xs">/api/audio/separate-forensics</span>
                  </div>
                  <span className="text-[11px] text-slate-500">AI 4-Stem DSP Calibration &amp; Provenance</span>
                </div>
                <p className="text-slate-400 text-[11px] font-sans">
                  Inspects a compact mono 16 kHz WAV snippet and DSP summary to return calibrated STFT/HPSS crossovers and per-stem AI provenance risk assessments. Enforces 4 MB decoded cap, MIME allowlist, and 20 req/min rate limit.
                </p>
                <div className="relative">
                  <pre className="p-3 bg-slate-900 rounded border border-slate-800/80 text-[11px] text-slate-300 overflow-x-auto">
{`curl -X POST "/api/audio/separate-forensics" \\
  -H "Content-Type: application/json" \\
  -d '{
    "songTitle": "Midnight Signals",
    "artist": "Kaelen Vance",
    "genre": "Electronic",
    "audioMimeType": "audio/wav",
    "audioBase64": "<base64-encoded-16khz-mono-wav>",
    "dspSummary": { "sampleRateHz": 44100, "integratedLUFS": -14.1, "truePeakDb": -1.2 }
  }'`}
                  </pre>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `curl -X POST "/api/audio/separate-forensics" \\\n  -H "Content-Type: application/json" \\\n  -d '{"songTitle":"Midnight Signals","artist":"Kaelen Vance","audioMimeType":"audio/wav","audioBase64":"<base64>"}'`,
                        'curl_stems'
                      )
                    }
                    className="absolute top-2 right-2 text-slate-400 hover:text-slate-200"
                    title="Copy cURL command"
                  >
                    {copiedKey === 'curl_stems' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Endpoint: POST /api/audio/spectral-diff-advise */}
              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-3 font-mono">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-emerald-400 font-bold text-xs">POST</span>
                    <span className="text-slate-100 font-semibold text-xs">/api/audio/spectral-diff-advise</span>
                  </div>
                  <span className="text-[11px] text-slate-500">AI Mastering &amp; Phase Remediation Advisor</span>
                </div>
                <p className="text-slate-400 text-[11px] font-sans">
                  Accepts 1–8 stem spectral diff telemetry objects (coherence, phase cancellation risk, sub-ms delay lag, harmonic divergence) and returns a derivative classification, mono risk rating, and prioritized stem remediation checklist.
                </p>
                <div className="relative">
                  <pre className="p-3 bg-slate-900 rounded border border-slate-800/80 text-[11px] text-slate-300 overflow-x-auto">
{`curl -X POST "/api/audio/spectral-diff-advise" \\
  -H "Content-Type: application/json" \\
  -d '{
    "songTitle": "Midnight Signals",
    "comparisonScenario": "Club Remix Phase & Saturation",
    "stems": [{ "stemKey": "bass", "verdict": "PHASE_INVERTED", "meanCoherence": 0.14, "delayLagMs": 2.4 }]
  }'`}
                  </pre>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `curl -X POST "/api/audio/spectral-diff-advise" \\\n  -H "Content-Type: application/json" \\\n  -d '{"songTitle":"Midnight Signals","stems":[{"stemKey":"bass","verdict":"PHASE_INVERTED","meanCoherence":0.14,"delayLagMs":2.4}]}'`,
                        'curl_diff'
                      )
                    }
                    className="absolute top-2 right-2 text-slate-400 hover:text-slate-200"
                    title="Copy cURL command"
                  >
                    {copiedKey === 'curl_diff' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Endpoint: GET /api/health & v1 Gateway */}
              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2 font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-sky-400 font-bold text-xs">
                    GET /api/health · POST /v1/files · GET /v1/certificates/:certId · POST /v1/valuation/audit
                  </span>
                </div>
                <pre className="p-3 bg-slate-900 rounded border border-slate-800/80 text-[11px] text-slate-300 overflow-x-auto">
{`curl -i "http://localhost:3000/api/health"`}
                </pre>
              </div>
            </div>
          )}

          {/* CHAPTER 3: DSP & 6-BUS FORENSIC MATH */}
          {activeChapter === 'dsp_math' && (
            <div className="space-y-5">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-1.5">
                <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  Digital Signal Processing, 6-Bus Forensic Isolation &amp; Spectral Diff Math
                </h3>
                <p className="text-slate-400 text-xs">
                  All audio inspection, 4-stem separation, 6-bus forensic isolation, and spectral diff calculations execute non-destructively in pure TypeScript without altering original master binaries.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                  <div className="font-bold text-emerald-400 font-mono text-xs">
                    1. ITU-R BS.1770-4 Loudness &amp; 4x True Peak
                  </div>
                  <pre className="p-2.5 bg-slate-900 rounded text-[10px] font-mono text-slate-300 overflow-x-auto">
{`Stage 1: High-shelf (+4.0 dB @ 1.5 kHz)
Stage 2: High-pass RLB (-3 dB @ 38 Hz)
LUFS = -0.691 + 10 * log10( sum_i( mean_square(y_k) ) )
TruePeak_dBTP = 20 * log10( max( abs(y_4x[n]) ) )`}
                  </pre>
                </div>

                <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                  <div className="font-bold text-emerald-400 font-mono text-xs">
                    2. Cross-Spectral Diff &amp; Phase Cancellation
                  </div>
                  <pre className="p-2.5 bg-slate-900 rounded text-[10px] font-mono text-slate-300 overflow-x-auto">
{`S_AB(f,t) = A(f,t) * conj(B(f,t))
DeltaPhi  = atan2(Im(S_AB), Re(S_AB))
Coherence = |sum S_AB| / sqrt(sum |A|^2 * sum |B|^2)
R_cancel  = (1 - cos(DeltaPhi))/2 * min(|A|,|B|)/max(|A|,|B|)`}
                  </pre>
                </div>
              </div>

              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                <div className="font-bold text-cyan-400 font-mono text-xs">
                  3. 6-Bus Multi-Stem Forensic Isolation &amp; 6×6 Bleed Matrix (STFT-1024, 75% OLA)
                </div>
                <p className="text-slate-400 text-[11px]">
                  Decomposes any individual audio track into Vocals, Drums, Bass, Harmonics, Pure Stereo Side (`L − R`), and an Ultra-High Codec/Vocoder Floor (`12–22 kHz`), plus exact phase-inverted residual complements (`Master − Bus`) and a symmetric 6×6 spectral bleed matrix.
                </p>
                <pre className="p-2.5 bg-slate-900 rounded text-[10px] font-mono text-slate-300 overflow-x-auto">
{`Harmonic Mask:      M_H(f,t) = H^2 / (H^2 + P^2 * g_sens + eps)
Percussive Mask:    M_P(f,t) = (P^2 * g_sens) / (H^2 + P^2 * g_sens + eps)
Center Wiener:      M_C(f,t) = |Mid|^2 / (|Mid|^2 + alpha * |Side|^2 + eps)
Vocals Bus:         M_V      = M_H * M_C * Bandpass(f_lo .. f_hi)
Bass Bus:           M_B      = (1 / (1 + (f / f_bass)^6)) * (0.25 + 0.75 * M_H)
Ultra-High Probe:   M_HF     = 1 / (1 + (f_cut / f)^8)   (f >= 0.65 * f_cut)
Harmonics Bus:      M_Inst   = M_H * (1 - 0.88*M_V) * (1 - 0.90*M_B) * (1 - 0.80*M_HF)
Stereo Side Bus:    S[n]     = 0.5 * (L[n] - R[n])
Residual Bus:       Res[n]   = Master[n] - Bus[n]
Cross-Bleed (dB):   B_ij     = 10 * log10( <S_i, S_j> / (||S_i|| * ||S_j||) )`}
                </pre>
              </div>
            </div>
          )}

          {/* CHAPTER 4: POSTGRESQL DDL */}
          {activeChapter === 'db_schema' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-400" />
                    PostgreSQL Production Schema DDL (v1.4.0)
                  </h3>
                  <p className="text-slate-400 text-xs mt-0.5">
                    Includes immutable songs, versions, files, locations, stems, 6-bus isolation sessions, C2PA v2.2 manifests, Open .dawproject/DAW forensics, money events, valuations, certificates, and append-only audit ledger.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      AIM_VAULT_POSTGRES_DDL_SQL,
                      'aim_vault_postgresql_schema.sql',
                      'text/sql'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Download SQL (.sql)
                </button>
              </div>

              <pre className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-[10px] font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                {AIM_VAULT_POSTGRES_DDL_SQL}
              </pre>
            </div>
          )}

          {/* CHAPTER 5: C2PA v2.2, DDEX ERN 4.3 & OPEN .DAWPROJECT */}
          {activeChapter === 'c2pa_ddex' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                    <Fingerprint className="w-4 h-4 text-emerald-400" />
                    C2PA v2.2 Content Credentials, DDEX ERN 4.3 &amp; Open .dawproject (2026)
                  </h3>
                  <p className="text-slate-400 text-xs">
                    AIM VAULT seals C2PA v2.2 hard + soft bindings with IPTC <code className="text-cyan-300 font-mono">digitalSourceType</code>, live Server Ed25519 counter-signatures, entity-escaped DDEX ERN 4.3 <code className="text-emerald-400 font-mono">avs:ContainsAI</code> XML, and Open <code className="text-sky-300 font-mono">.dawproject</code> XML session forensics.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      AIM_VAULT_PROVENANCE_2026_GUIDE_MD,
                      'PROVENANCE_STANDARDS_2026_GUIDE_v1.4.md',
                      'text/markdown'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Download 2026 Standards Guide (.md)
                </button>
              </div>

              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2 font-mono text-xs">
                <div className="text-emerald-400 font-bold">C2PA v2.2 Claim Assertion Manifest (Hard + Soft Bindings + Ed25519):</div>
                <pre className="p-3 bg-slate-900 rounded text-[10px] text-slate-300 overflow-x-auto">
{`{
  "specVersion": "2.2",
  "claim_generator": "AIM VAULT C2PA v2.2 Engine / v1.4",
  "signature_info": {
    "issuer": "AIM Vault Root Provenance CA",
    "alg": "Ed25519"
  },
  "hardBinding": { "alg": "sha256", "hash": "<64-char-hex-master-digest>" },
  "softBinding": { "alg": "org.aimvault.chromaprint-acoustid", "value": "<acoustic-fingerprint>" },
  "digitalSourceType": "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCreation",
  "ddexContainsAi": "None | Partly | Fully",
  "assertions": [
    { "label": "c2pa.actions.v2", "data": { "actions": [{ "action": "c2pa.created", "digitalSourceType": "..." }] } },
    { "label": "c2pa.hash.data", "data": { "alg": "sha256", "hash": "<64-char-hex>" } },
    { "label": "c2pa.soft-binding", "data": { "alg": "org.aimvault.chromaprint-acoustid" } },
    { "label": "org.ddex.ern43.ai_disclosure", "data": { "avs_contains_ai": "None" } }
  ]
}`}
                </pre>
              </div>

              <pre className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                {AIM_VAULT_PROVENANCE_2026_GUIDE_MD}
              </pre>
            </div>
          )}

          {/* CHAPTER 6: VALUATION & AUD GUIDE */}
          {activeChapter === 'valuation_aud' && (
            <div className="space-y-5">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Music IP Catalogue Valuation Guide (AUD / APRA AMCOS / PPCA)
                  </h3>
                  <p className="text-slate-400 text-xs">
                    Empirical channel-weighted Master/Publishing pools, guarded Gordon Growth DCF convergence, and forensic provenance risk discounting.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      AIM_VAULT_VALUATION_AUD_GUIDE_MD,
                      'AIM_VAULT_VALUATION_AUD_GUIDE_v1.4.md',
                      'text/markdown'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Download AUD Guide (.md)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px]">
                <div className="p-3 bg-slate-950 rounded border border-slate-800">
                  <div className="text-amber-400 font-mono font-bold">−15% AI Conflict</div>
                  <div className="text-slate-400 text-[10px] mt-1">
                    Discordant multi-provider AI detector scores create copyrightability &amp; sync clearance risk.
                  </div>
                </div>
                <div className="p-3 bg-slate-950 rounded border border-slate-800">
                  <div className="text-rose-400 font-mono font-bold">−12% Stem Tamper</div>
                  <div className="text-slate-400 text-[10px] mt-1">
                    One or more sealed multitrack stems flagged HASH_MISMATCH during SHA-256 verification.
                  </div>
                </div>
                <div className="p-3 bg-slate-950 rounded border border-slate-800">
                  <div className="text-amber-400 font-mono font-bold">−10% Missing Storage</div>
                  <div className="text-slate-400 text-[10px] mt-1">
                    Master lossless storage node flagged MISSING_FROM_STORAGE.
                  </div>
                </div>
                <div className="p-3 bg-slate-950 rounded border border-slate-800">
                  <div className="text-emerald-400 font-mono font-bold">+12% Custody Premium</div>
                  <div className="text-slate-400 text-[10px] mt-1">
                    CERTIFIED / EVIDENCE_VERIFIED tier with unbroken SHA-256 chain of custody.
                  </div>
                </div>
              </div>

              <pre className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                {AIM_VAULT_VALUATION_AUD_GUIDE_MD}
              </pre>
            </div>
          )}

          {/* CHAPTER 7: WINDOWS PORTABLE & COMPLETE ZIP BUNDLE */}
          {activeChapter === 'windows_portable' && (
            <div className="space-y-5">
              <div className="p-5 bg-slate-950 rounded-lg border border-slate-800 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-cyan-400" />
                      Windows 10/11 Portable Kit &amp; Complete Documentation Bundle (.zip)
                    </h3>
                    <p className="text-slate-400 text-xs">
                      Generates a standards-compliant PKZIP archive (IEEE CRC-32 + SHA-256 manifest) bundling the PRD, Developer Guide, AUD Valuation Guide, Windows Portable Guide, OpenAPI 3.1 JSON, PostgreSQL DDL, and ready-to-run Windows `.bat` / `.ps1` launcher &amp; packager scripts.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDownloadCompleteZip()}
                    disabled={isBuildingZip}
                    className="px-4 py-2.5 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 font-mono font-semibold text-xs rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    {isBuildingZip ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Package className="w-4 h-4" />
                    )}
                    {isBuildingZip ? 'Packaging ZIP...' : 'Download Complete Bundle (.zip)'}
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVaultSnapshot}
                    onChange={e => setIncludeVaultSnapshot(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-900 accent-emerald-400"
                  />
                  Include live SHA-256-signed Vault Catalogue Snapshot JSON inside the ZIP archive
                </label>

                {lastZipInfo && (
                  <div className="p-3 bg-emerald-950/30 border border-emerald-800 rounded text-[11px] font-mono text-emerald-200 space-y-1">
                    <div className="font-semibold text-emerald-300">
                      ● Exported {lastZipInfo.filename} ({lastZipInfo.fileCount} files · {lastZipInfo.sizeKb} KB)
                    </div>
                    <div className="text-[10px] text-emerald-300/80 break-all">
                      MANIFEST_SHA256: {lastZipInfo.manifestSha256}
                    </div>
                  </div>
                )}

                {/* Individual File Downloads Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px] font-mono pt-1">
                  {[
                    {
                      label: 'PRD_AIM_VAULT.md',
                      onClick: () =>
                        downloadTextFile(AIM_VAULT_PRD_MD, 'PRD_AIM_VAULT.md', 'text/markdown'),
                    },
                    {
                      label: 'DEVELOPER_GUIDE.md',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_DEVELOPER_GUIDE_MD,
                          'DEVELOPER_GUIDE.md',
                          'text/markdown'
                        ),
                    },
                    {
                      label: 'PROVENANCE_STANDARDS_2026_GUIDE.md',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_PROVENANCE_2026_GUIDE_MD,
                          'PROVENANCE_STANDARDS_2026_GUIDE.md',
                          'text/markdown'
                        ),
                    },
                    {
                      label: 'VALUATION_AUD_GUIDE.md',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_VALUATION_AUD_GUIDE_MD,
                          'VALUATION_AUD_GUIDE.md',
                          'text/markdown'
                        ),
                    },
                    {
                      label: 'WINDOWS_PORTABLE_GUIDE.md',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_WINDOWS_PORTABLE_GUIDE_MD,
                          'WINDOWS_PORTABLE_GUIDE.md',
                          'text/markdown'
                        ),
                    },
                    {
                      label: 'Start-AIM-Vault.bat',
                      onClick: () =>
                        downloadTextFile(WINDOWS_START_BAT, 'Start-AIM-Vault.bat', 'text/plain'),
                    },
                    {
                      label: 'Start-AIM-Vault.ps1',
                      onClick: () =>
                        downloadTextFile(WINDOWS_START_PS1, 'Start-AIM-Vault.ps1', 'text/plain'),
                    },
                    {
                      label: 'Build-Windows-Portable-Zip.ps1',
                      onClick: () =>
                        downloadTextFile(
                          WINDOWS_BUILD_PORTABLE_ZIP_PS1,
                          'Build-Windows-Portable-Zip.ps1',
                          'text/plain'
                        ),
                    },
                    {
                      label: 'aim_vault_openapi_v1.4.json',
                      onClick: handleDownloadOpenApiSpec,
                    },
                    {
                      label: 'aim_vault_postgresql_schema.sql',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_POSTGRES_DDL_SQL,
                          'aim_vault_postgresql_schema.sql',
                          'text/sql'
                        ),
                    },
                    {
                      label: 'desktop/electron/main.cjs',
                      onClick: () =>
                        downloadTextFile(
                          DESKTOP_ELECTRON_MAIN_CJS,
                          'main.cjs',
                          'text/javascript'
                        ),
                    },
                    {
                      label: 'desktop/tauri/tauri.conf.json',
                      onClick: () =>
                        downloadTextFile(
                          DESKTOP_TAURI_CONF_JSON,
                          'tauri.conf.json',
                          'application/json'
                        ),
                    },
                    {
                      label: 'desktop/Watch-StudioFolder.ps1',
                      onClick: () =>
                        downloadTextFile(
                          DESKTOP_WATCH_STUDIO_FOLDER_PS1,
                          'Watch-StudioFolder.ps1',
                          'text/plain'
                        ),
                    },
                    {
                      label: 'API_KEYS_AND_SECRETS_GUIDE.md',
                      onClick: () =>
                        downloadTextFile(
                          AIM_VAULT_API_KEYS_GUIDE_MD,
                          'API_KEYS_AND_SECRETS_GUIDE.md',
                          'text/markdown'
                        ),
                    },
                    {
                      label: '.env.example (Template)',
                      onClick: () =>
                        downloadTextFile(PORTABLE_ENV_EXAMPLE, '.env.example', 'text/plain'),
                    },
                    {
                      label: 'desktop/Build-Windows-Installer.ps1',
                      onClick: () =>
                        downloadTextFile(
                          DESKTOP_BUILD_INSTALLER_PS1,
                          'Build-Windows-Installer.ps1',
                          'text/plain'
                        ),
                    },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 rounded flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">{item.label}</span>
                      <Download className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-cyan-300">
                    Windows Double-Click Portable Launcher (Start-AIM-Vault.bat)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(WINDOWS_START_BAT, 'win_bat')}
                    className="text-xs font-mono text-slate-400 hover:text-slate-100 inline-flex items-center gap-1"
                  >
                    {copiedKey === 'win_bat' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy
                  </button>
                </div>
                <pre className="p-3 bg-slate-900 rounded text-[10px] font-mono text-slate-300 overflow-x-auto max-h-56">
                  {WINDOWS_START_BAT}
                </pre>
              </div>

              <pre className="p-4 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                {AIM_VAULT_WINDOWS_PORTABLE_GUIDE_MD}
              </pre>
            </div>
          )}

          {/* CHAPTER 8: ALL KEYS & SECRETS SETUP GUIDE */}
          {activeChapter === 'keys_guide' && <KeysSetupGuidePanel />}

          {/* CHAPTER 9: 66-DAY ROADMAP STATUS */}
          {activeChapter === 'roadmap_status' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800 space-y-2">
                <h3 className="text-sm font-bold text-slate-100 font-mono flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  AIM VAULT 66-Day Master Roadmap (Phases 1–4 Complete)
                </h3>
                <p className="text-slate-400 text-xs">
                  All 33 two-day build sprints verified, architected, and passing 27/27 automated QA tests.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                {[
                  { days: 'Days 1–2', title: 'Foundation & Append-Only Core' },
                  { days: 'Days 3–4', title: 'File Forensics & SHA-256 Hashing' },
                  { days: 'Days 5–6', title: 'Audio Quality Lab & BS.1770 LUFS' },
                  { days: 'Days 7–8', title: 'Identity & Fingerprints (Chromaprint/AcoustID)' },
                  { days: 'Days 9–10', title: 'Duplicate & Version Lineage Engine' },
                  { days: 'Days 11–12', title: 'Song DNA & Audio Signal Features' },
                  { days: 'Days 13–14', title: 'Lyrics Studio & Version Comparison' },
                  { days: 'Days 15–16', title: 'AI Creation Record & Human Contributions' },
                  { days: 'Days 17–18', title: 'Multi-Provider AI Detection & Conflicting Evidence' },
                  { days: 'Days 19–20', title: 'Provenance Events & C2PA Content Credentials' },
                  { days: 'Days 21–22', title: 'Rights Registry & 100% Split Validation' },
                  { days: 'Days 23–24', title: 'Evidence Vault Attachments & Contracts' },
                  { days: 'Days 25–26', title: 'Certification Desk (Tier 1-6 Certificates)' },
                  { days: 'Days 27–28', title: 'Tamper-Evident Audit Ledger & Chained Hashes' },
                  { days: 'Days 29–30', title: 'Release Readiness Audit & DDEX ERN 4.3' },
                  { days: 'Days 31–32', title: 'Money & Royalties Ledger' },
                  { days: 'Days 33–34', title: 'A&R Intelligence & Sync Pitch Engine' },
                  { days: 'Days 35–36', title: 'Commercial Sync & Master Licensing' },
                  { days: 'Days 37–38', title: 'Public REST API & Bearer Auth' },
                  { days: 'Days 39–40', title: 'External Provider Connector Hub' },
                  { days: 'Days 41–42', title: 'Security Audit & Tamper Simulation Drill' },
                  { days: 'Days 43–44', title: 'Batch Album & Archive Ingestion' },
                  { days: 'Days 45–46', title: 'Catalogue Financial Valuation (AUD) & DCF' },
                  { days: 'Days 47–48', title: 'Developer Reference & Whitepaper Specs' },
                  { days: 'Days 49–50', title: 'AI 4-Stem Forensic Separation, DSP Tuning & API Hardening' },
                  { days: 'Days 51–52', title: 'Visual Stem-by-Stem Spectral Diff Comparator & AI Mastering Advisor' },
                  { days: 'Days 53–54', title: 'Root ErrorBoundary, Sync Ledger Posting, Signed Audit Exports & 17-Test QA' },
                  { days: 'Days 55–56', title: '6-Bus Multi-Stem Forensic Isolation, PRD/AUD Guides & Windows Portable ZIP Kit' },
                  { days: 'Days 57–58', title: 'Phase 2: Firebase Cloud Firestore Multi-User RBAC & Live External/S3 SigV4 Connectors' },
                  { days: 'Days 59–60', title: 'Phase 2: Real Server Ed25519 Authority, FFprobe Long-Form Queue & Native Windows Desktop Kit' },
                  { days: 'Days 61–62', title: 'Phase 3: Direct S3/R2 SigV4 Presigned Uploads, Print-to-PDF Certificates/AUD Dossiers, Team RBAC Invite & All Keys Guide' },
                  { days: 'Days 63–64', title: 'Phase 4: Multi-Track SMF MIDI & Raw DAW Project ZIP Ingestion, Merkle Forensics & Interactive Waveform/MIDI Roll Inspector' },
                  { days: 'Days 65–66', title: 'Phase 4: Open .dawproject XML Forensics, C2PA v2.2 Hard+Soft Bindings, DDEX ERN 4.3 ContainsAI, Ed25519 Counter-Signing & Signed Master Provenance PDF' },
                ].map((sprint, i) => (
                  <div
                    key={i}
                    className="p-3 bg-slate-950 rounded border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] text-emerald-400 font-bold block">{sprint.days}</span>
                      <span className="text-slate-200 text-[11px]">{sprint.title}</span>
                    </div>
                    <span className="text-[10px] text-emerald-400 font-semibold whitespace-nowrap shrink-0">
                      ● COMPLETE
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>AIM VAULT Technical Whitepaper, PRD, 2026 Provenance Guide, AUD Valuation &amp; Windows Portable Kit (v1.4.0)</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1 text-slate-300 hover:text-slate-100 bg-slate-800 rounded transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
