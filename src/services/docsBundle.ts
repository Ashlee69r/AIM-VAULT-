/**
 * AIM VAULT — Master Documentation, PRD, AUD Valuation Guide, OpenAPI, SQL DDL &
 * Windows Portable Kit Bundle Generator
 *
 * Single source of truth for both in-app downloads (individual files or complete
 * SHA-256-verified `.zip` package) and automated verification.
 */

import { calculateSha256 } from './crypto';
import { buildZipArchive, ZipEntryInput } from './zipExport';

export interface DocsBundleResult {
  zipBytes: Uint8Array;
  filename: string;
  fileCount: number;
  manifestSha256: string;
  entries: Array<{ path: string; sizeBytes: number; sha256: string }>;
}

const CRLF = '\r\n';

export const AIM_VAULT_PRD_MD = `# AIM VAULT — Product Requirements Document (PRD)
Version: 1.4.0 | Status: Production Ready (66-Day Master Roadmap 100% Complete — Phases 1–4)

## 1. Executive Summary
AIM VAULT is a forensic-grade Music Evidence, Multitrack & DAW Provenance, Rights & IP Valuation Infrastructure built for independent labels, mastering houses, music publishers, sync licensing agencies, and IP attorneys.

**Core Operating Principle**: *"AIM does not own the truth; AIM owns the evidence."*

## 2. Non-Negotiable Architectural Invariants
1. **Nothing Is Deleted**: Original audio masters, MIDI sequences, DAW project archives, stems, contracts, and certificates are immutable. Storage outages flag locations as \`MISSING_FROM_STORAGE\` while permanently retaining canonical SHA-256 hashes, forensics, and audit entries.
2. **Evidence, Not Claims**: Multi-provider AI detection outputs (e.g., ACRCloud vs. Cyanite) preserve discordance explicitly as \`CONFLICTING_EVIDENCE\` instead of manufacturing false consensus.
3. **Cryptographic Chain of Custody**: Every state mutation appends to a SHA-256 parent-linked audit ledger (\`previousEventHash -> eventHash\`). Backup archives require a valid 64-char hex \`manifestIntegritySha256\` prior to restore.
4. **Non-Destructive Audio & Session Forensics**: Master PCM bytes, SMF MIDI binaries, and DAW ZIP / \`.dawproject\` archives are never altered during loudness analysis, 4-stem separation, 6-bus forensic isolation, Piano Roll playback, or spectral diff comparison.

## 3. Target User Personas
- **Mastering & Audio Forensics Engineers**: Verify ITU-R BS.1770-4 LUFS, 4x True Peak, lossy brickwall cutoffs, phase cancellation, 4-stem separation, 6-bus multi-stem forensic isolation, and interactive Waveform + Multi-Track MIDI / \`.dawproject\` Piano Roll inspection.
- **Label Executives & Rights Managers**: Maintain immutable version lineages, 100% split validation, commercial sync licensing contracts, C2PA v2.2 Content Credentials (Hard + Soft Bindings), DDEX ERN 4.3 AI Disclosure (\`avs:ContainsAI\` & \`AiContribution\`), and signed Master Provenance PDF reports.
- **Music IP Valuators & Attorneys (AUD / Global)**: Execute MNR/NPS multiples and Gordon Growth DCF valuations in AUD with APRA AMCOS / PPCA awareness, empirical provenance risk adjustments, and Ed25519-counter-signed forensic dossiers.

## 4. Functional Requirements (Delivered — Phases 1–4)
- **FR-01 Catalogue & Version Lineage**: Immutable \`AIM-SONG\`, \`AIM-VERSION\`, \`AIM-FILE\` identifiers; duplicate SHA-256 detection preserving all storage nodes; parent-child remaster/edit tracking; 24-bit BWF/RIFF WAV parsing.
- **FR-02 Audio Quality Lab**:
  - Live Web Audio AnalyserNode FFT + Oscilloscope & Mono Sum Check.
  - AI-Calibrated 4-Stem Separation Workbench (\`POST /api/audio/separate-forensics\`) with interactive crossover tuning, null-test energy conservation proof, and Vault SHA-256 sealing.
  - Advanced 6-Bus Multi-Stem Forensic Isolation Console (Vocals, Drums, Bass, Harmonics, Pure L−R Side/Ambience, 12–22 kHz HF Floor) with real-time Web Audio Biquad HPF/LPF filtering, \`0.5x/0.75x/1.0x\` playback speed, 4 high-DPI scientific viewports, timestamped markers, and SHA-256-signed Isolation Dossier JSON export.
  - Visual Stem-by-Stem Spectral Diff Comparator examining phase cancellation, comb-filter delay lag (with Auto-Align), and harmonic divergence + server-side AI Mastering Advisor (\`POST /api/audio/spectral-diff-advise\`).
- **FR-03 Multi-Track MIDI, Raw DAW ZIP & Open \`.dawproject\` Standard Forensics**:
  - Pure-TS Standard MIDI File (SMF Type 0/1/2) parser supporting both PPQN and SMPTE 24/25/29.97/30 fps timing, multi-track note/channel/instrument extraction, and structural SHA-256 fingerprinting.
  - Hardened Raw DAW Project ZIP parser (Ableton, FL Studio, Logic Pro, Cubase, Pro Tools, Studio One, Reaper, Bitwig) with ZIP64 bounds checks, path-traversal rejection, Merkle entry hashing, and zero-dependency synthetic sample generators.
  - Native Open \`.dawproject\` (Bitwig / Studio One / Cubase XML+ZIP interchange) support with XXE-safe \`project.xml\` / \`metadata.xml\` parsing (host DAW, tempo, time signature, track/channel topology, VST3/VST2/AU/CLAP/Built-In plugin chains) and embedded XML \`<Notes>\` timeline extraction.
- **FR-04 Dedicated Waveform & Multi-Track MIDI Roll Inspector**:
  - Interactive high-DPI canvas Waveform peak-envelope viewer and multi-track Piano Roll inside Song Detail with Solo/Mute per track, A–B loop, click-to-seek, live Web Audio WAV & polyphonic MIDI/XML synth playback, ResizeObserver responsiveness, and local-file SHA-256 re-verification badge.
- **FR-05 C2PA v2.2 Content Credentials, DDEX ERN 4.3 AI Disclosure & Signed Master PDF Reports**:
  - C2PA v2.2 sealing (\`Hard Binding SHA-256\` + transcode-resilient \`Soft Binding\` perceptual anchor + IPTC \`digitalSourceType\` URI + DAW/stem ingredients), 1-click live Server Ed25519 Root Authority counter-signing & verification, and batch catalogue C2PA v2.2 sealing.
  - Spec-aligned DDEX ERN 4.3 XML generator emitting \`<avs:ContainsAI>\` (\`None\` | \`Partly\` | \`All\`), \`<AiContribution>\` (\`GenerativeAI\`), and C2PA v2.2 provenance elements with strict \`escapeXml()\` safety.
  - Cryptographically signed Master Catalogue Provenance & Forensic Audit PDF/HTML Dossier (\`SHA-256\` canonical report digest + optional live Server Ed25519 counter-signature) exportable from Catalogue and Audit Trail views.
- **FR-06 Financial Ledger, AUD Valuation & Commercial Sync**: Strict finite non-negative monetary validation, formula-safe RFC-4180 CSV exports, channel-weighted Master/Publishing payout pools, controlled sync licensing with automatic \`SYNC_LICENSING\` posting, and AUD valuation with Gordon Growth guard and provenance risk adjustments.
- **FR-07 Enterprise Infrastructure, Cloud RBAC & Native Windows Packaging**:
  - Firebase Cloud Firestore sync + 4-tier RBAC (\`OWNER\`, \`LABEL_ADMIN\`, \`ARTIST\`, \`AUDITOR\`) with team invitations.
  - Server-side Ed25519 Signing Authority (\`/api/crypto/*\`), SSRF-hardened live external connector probes (ACRCloud, Cyanite, AcoustID, MusicBrainz, C2PA, S3/R2), direct browser-to-S3/R2 AWS SigV4 presigned uploads (\`/api/storage/presign-upload\`), and asynchronous long-form audio batch queue (\`/api/jobs/audio\`) with host FFmpeg/FFprobe detection.
  - Sandboxed Electron + Tauri v2 Windows desktop wrappers and PowerShell Watched-Folder auto-hashing daemon covering Audio, MIDI, Open \`.dawproject\`, and DAW ZIP sessions.
  - 27-test automated QA suite, All Keys & Secrets Readiness audit (\`/api/keys/readiness\`), and one-click SHA-256-verified Docs + Windows Portable ZIP bundle.

## 5. Non-Functional Requirements
- **Zero-Secret Client Bundle**: API keys (\`GEMINI_API_KEY\`, \`AIM_ED25519_PRIVATE_KEY_PEM\`, S3/R2 & detector secrets) remain strictly server-side in \`process.env\`.
- **Zero Unescaped Sinks**: Standard React bindings; \`escapeHtml()\` for archival PDF/HTML dossiers; \`escapeXml()\` for DDEX XML; \`escapeCsvCell()\` for CSV ledger and audit exports.
- **Offline / Portable Operation**: Local-first storage + pure TypeScript DSP/MIDI/ZIP/XML/C2PA engines run cleanly on local Windows 10/11 Node.js installations with zero native binary dependencies.
`;

export const AIM_VAULT_DEVELOPER_GUIDE_MD = `# AIM VAULT — Developer Guide & Technical Specification (v1.4.0)

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 (strict zero-\`as any\`, zero raw HTML injection).
- **Backend Proxy (\`server.ts\`)**: Express 4 serving Vite dev middlewares in development or built \`dist/\` in production on Port 3000. Enforces \`trust proxy\`, \`X-Content-Type-Options: nosniff\`, \`Cross-Origin-Resource-Policy: same-origin\`, \`Referrer-Policy: strict-origin-when-cross-origin\`, \`Cache-Control: no-store\` on \`/api/*\`, and sliding-window rate limiting (20 req/min per IP).
- **Pure-TypeScript Core Services (\`src/services/\`)**:
  - \`audioAnalysis.ts\`: RIFF/BWF 16/24/32-bit PCM & 32-bit Float WAV decoder, ITU-R BS.1770-4 K-weighted LUFS, 4x Catmull-Rom True Peak, 2048-pt FFT 7-band profiler, and reference-counted Blob URL registry.
  - \`projectForensics.ts\`: SMF Type 0/1/2 multi-track MIDI parser (PPQN & SMPTE 24/25/29.97/30 fps), hardened ZIP/ZIP64 raw DAW project analyzer (path-traversal rejection, Merkle hashing), Open \`.dawproject\` XXE-safe XML parser (host DAW, tracks, VST3/VST2/AU/CLAP/Built-In plugins, embedded \`<Notes>\` timeline), and synthetic sample generators.
  - \`provenanceStandards.ts\`: C2PA v2.2 Audio Content Credentials builder (Hard Binding SHA-256 + Soft Binding perceptual/Chromaprint anchor + IPTC \`digitalSourceType\`), and spec-aligned DDEX ERN 4.3 XML generator (\`avs:ContainsAI\`, \`AiContribution\`, C2PA v2.2 linkage).
  - \`pdfReportExport.ts\`: Hidden-iframe Print-to-PDF & standalone archival HTML generator (strict \`escapeHtml()\`) for Certificates (with C2PA v2.2 + Ed25519), AUD Valuations, and Cryptographically Signed Master Catalogue Provenance & Forensic Audit Reports.
  - \`stemSeparator.ts\`: AI-calibrated 4-stem STFT HPSS + Mid-Side Wiener separator with null-test energy conservation proof.
  - \`stemForensicIsolation.ts\`: 6-bus STFT forensic isolator (Vocals, Drums, Bass, Harmonics, Pure L−R Side/Ambience, 12–22 kHz Ultra-High), 64×104 log-frequency spectrogram, stereo Lissajous goniometer, 6×6 cross-stem bleed matrix, and SHA-256-signed isolation dossier builder.
  - \`spectralDiff.ts\`: 1024-pt Hann cross-spectral diff comparator, coherence & phase-cancellation estimator, sub-ms cross-correlation delay lag detector, and signed diff report builder.
  - \`crypto.ts\`: Web Crypto SHA-256 with pure-JS 64-bit big-endian fallback, parent-chained audit log verification, certificate signing, \`escapeXml()\`, and \`escapeCsvCell()\`.
  - \`zipExport.ts\` & \`docsBundle.ts\`: Zero-dependency PKZIP STORE archive builder with IEEE 802.3 CRC-32 and SHA-256 file manifests.
  - \`store.ts\`: Local-first append-only vault store, batch C2PA v2.2 upgrader, Ed25519 receipt binder, backup archive signer/verifier, channel-weighted royalty calculator, and 27-test automated QA suite.

## 2. Express Backend API Reference
### \`GET /api/health\`
Returns server readiness, v1.4 capability manifest (C2PA v2.2, DDEX ERN 4.3, Open \`.dawproject\`, Signed Master PDF), Ed25519 key metadata, live connector counts, and host FFmpeg status.

### \`GET /api/keys/readiness\`
Read-only boolean readiness audit for every server environment variable (never exposes secret values, lengths, or prefixes).

### \`GET /api/crypto/public-key\`, \`POST /api/crypto/sign\`, \`POST /api/crypto/verify\`
Real Node.js \`node:crypto\` Ed25519 Root Authority routes supporting \`C2PA_MANIFEST\`, \`AIM_CERTIFICATE\`, \`AUDIO_BATCH_JOB\`, and \`MASTER_PROVENANCE_REPORT\` canonical JSON signing and tamper verification.

### \`POST /api/audio/separate-forensics\`
Multimodal Gemini forensic calibration for 4-stem STFT/HPSS separation. Enforces allowlisted audio MIME types, strict base64 validation, 4 MB decoded audio cap (\`HTTP 413\`), 6 MB JSON body limit, control-character stripping, and 20 req/min per-IP rate limit.

### \`POST /api/audio/spectral-diff-advise\`
Server-side Gemini Mastering & Derivative Phase Remediation Advisor. Validates bounded \`stems\` array (\`1..8\`), clamped numeric DSP metrics, and sanitized text fields.

### \`GET /api/connectors/status\`, \`POST /api/connectors/:providerId/probe\`, \`POST /api/storage/presign-upload\`, \`GET|POST /api/jobs/audio\`
SSRF-hardened external probes (ACRCloud, Cyanite, AcoustID, MusicBrainz, C2PA, S3/R2), direct browser-to-S3/R2 AWS SigV4 presigned uploads, and 2-worker asynchronous long-form audio batch queue with host FFprobe support.

## 3. Audio DSP, MIDI Timing & Forensic Mathematics
### ITU-R BS.1770-4 K-Weighting Loudness
\`\`\`
Stage 1: High-shelf pre-filter (+4.0 dB @ 1.5 kHz)
Stage 2: High-pass RLB filter (-3 dB @ 38 Hz)
LUFS = -0.691 + 10 * log10( sum_i( mean_square(y_k) ) )
\`\`\`

### 4x Oversampled True Peak
\`\`\`
TruePeak_dBTP = 20 * log10( max( abs( y_4x[n] ) ) )
Broadcast / Streaming Safe Ceiling: <= -1.0 dBTP
\`\`\`

### SMF MIDI Timing (PPQN & SMPTE 24/25/29.97/30 fps)
\`\`\`
PPQN mode (bit 15 == 0):   dt_sec = (deltaTicks / ppqn) * (usPerQuarter / 1e6)
SMPTE mode (bit 15 == 1):  fps = (rawFps == 29 ? 29.97 : rawFps)
                           dt_sec = deltaTicks / (fps * ticksPerFrame)
\`\`\`

### 6-Bus Multi-Stem Forensic Isolation (STFT-1024, 75% OLA)
\`\`\`
Harmonic Mask:      M_H(f,t) = H^2 / (H^2 + P^2 * g_sens + eps)
Percussive Mask:    M_P(f,t) = (P^2 * g_sens) / (H^2 + P^2 * g_sens + eps)
Center Wiener:      M_C(f,t) = |Mid|^2 / (|Mid|^2 + alpha * |Side|^2 + eps)
Vocals Bus:         M_V      = M_H * M_C * Bandpass(f_lo .. f_hi)
Bass Bus:           M_B      = (1 / (1 + (f / f_bass)^6)) * (0.25 + 0.75 * M_H)
Ultra-High Probe:   M_HF     = 1 / (1 + (f_cut / f)^8)   for f >= 0.65 * f_cut
Harmonic Bus:       M_Inst   = M_H * (1 - 0.88*M_V) * (1 - 0.90*M_B) * (1 - 0.80*M_HF)
Side / Ambience:    S[n]     = 0.5 * (L[n] - R[n])       (exact L-R decorrelation)
Residual Bus:       Res[n]   = Master[n] - Bus[n]
Cross-Bleed Matrix: B_ij(dB) = 10 * log10( <S_i, S_j> / (||S_i|| * ||S_j||) )
\`\`\`

### Cross-Spectral Diff & Phase Cancellation
\`\`\`
Cross-Spectrum:     S_AB(f,t) = A(f,t) * conj(B(f,t))
Phase Delta:        DeltaPhi  = atan2(Im(S_AB), Re(S_AB))
Coherence:          C_AB(f)   = |sum S_AB| / sqrt(sum |A|^2 * sum |B|^2)
Cancellation Risk:  R_cancel  = clamp((1 - cos(DeltaPhi)) * 0.5 * min(|A|,|B|)/max(|A|,|B|), 0, 1)
\`\`\`

## 4. Running Automated Verification Locally
\`\`\`bash
npm install
npm run lint     # Strict TypeScript check (tsc --noEmit)
npm run build    # Vite production bundle
npx tsx -e "import { aimVaultStore } from './src/services/store.ts'; async function main() { const r = await aimVaultStore.runAutomatedTests(); console.log(r.filter(x => x.passed).length + '/' + r.length + ' passed'); } main();"
\`\`\`
`;

export const AIM_VAULT_PROVENANCE_2026_GUIDE_MD = `# AIM VAULT — 2025/2026 Music Provenance Standards Guide
Version: 1.4.0 | Standards: Open .dawproject · C2PA v2.2 Audio · IPTC digitalSourceType · DDEX ERN 4.3 · Ed25519

## 1. Open \`.dawproject\` Interchange Standard
AIM VAULT natively ingests and inspects Open \`.dawproject\` ZIP+XML archives used by Bitwig Studio, PreSonus Studio One, Steinberg Cubase, and VST Live:
- **XXE-Safe Pure-TS XML Extraction**: Strips DOCTYPE/entity declarations before parsing \`project.xml\` and \`metadata.xml\`.
- **Session Topology**: Extracts host DAW name & version, tempo (BPM), time signature, track/channel roles, mute/solo flags, and complete plugin chains (\`Vst3Plugin\`, \`Vst2Plugin\`, \`AuPlugin\`, \`ClapPlugin\`, \`Equalizer\`, \`Compressor\`, \`Limiter\`, \`BuiltIn\`).
- **Interactive Piano Roll Playback**: Decodes embedded XML \`<Notes>\` blocks directly into the Song Detail Waveform & MIDI Roll Inspector with live Web Audio polyphonic synth playback, even when no \`.mid\` sidecar exists.
- **Cryptographic Sealing**: Every archive entry is hashed individually and combined into a canonical Merkle \`manifestSha256\` alongside the full-file SHA-256 digest.

## 2. C2PA v2.2 Audio Content Credentials (Hard + Soft Bindings)
Streaming platforms routinely re-encode masters to AAC/Opus/MP3, stripping container metadata. AIM VAULT seals every asset with dual C2PA v2.2 bindings:
- **Hard Binding (\`c2pa.hash.data\`)**: Bit-exact SHA-256 digest locked to the canonical master WAV, MIDI, or DAW project archive.
- **Soft Binding (\`c2pa.soft-binding\`)**: Transcode-resilient perceptual/fingerprint anchor (\`c2pa.soft-binding.chromaprint\` or \`aim.audio.perceptual.v1\`) plus a deterministic registry lookup URI so provenance survives lossy re-encoding.
- **IPTC \`digitalSourceType\` Classification**:
  - \`humanCapture\` — Live / studio audio recording with zero generative AI.
  - \`digitalCreation\` — Human DAW / MIDI / \`.dawproject\` production with zero generative AI.
  - \`compositeWithTrainedAlgorithmicMedia\` — Hybrid human + AI stems or assistive generation.
  - \`trainedAlgorithmicMedia\` — Full generative AI audio (human contribution <= 5%).
- **Live Server Ed25519 Counter-Signing**: Click **Counter-Sign Ed25519** in Song Detail TAB 6 (or **Seal All C2PA v2.2** in Certificates) to attach a 64-byte Node.js Ed25519 Root Authority signature with SPKI key fingerprint and live cryptographic verification.

## 3. DDEX ERN 4.3 AI Disclosure (\`avs:ContainsAI\` & \`AiContribution\`)
Release Readiness exports strict XML-escaped DDEX ERN 4.3 \`NewReleaseMessage\` payloads containing:
- \`<avs:ContainsAI>\`: Standardized Allowed Value Set (\`None\` | \`Partly\` | \`All\`) derived automatically from declared tools, native DAW heuristics, and per-stem provenance classifications.
- \`<AiContribution>\`: Emitted whenever \`ContainsAI\` is \`Partly\` or \`All\`, declaring \`<ContributorRole>GenerativeAI</ContributorRole>\`, \`<AiSystemName>\`, and \`<HumanContributionPercentage>\`.
- \`<ProvenanceC2paManifest specVersion="2.2">\`, \`<C2paDigitalSourceType>\`, \`<C2paSoftBindingFingerprint>\`, and \`<DawProjectProvenance>\` when a DAW session archive is bound.

## 4. Cryptographically Signed Master Catalogue Provenance PDF Dossier
Available from both **Catalogue** and **Audit Trail** views:
- Compiles every work's active file SHA-256, MIDI/DAW/\`.dawproject\` topology, C2PA v2.2 Hard+Soft bindings, DDEX \`avs:ContainsAI\`, active certificate tier, AI conflict flags, and the verified parent-linked Audit Ledger.
- Seals the entire snapshot with a canonical 64-char \`reportSha256\` digest and automatically requests a live Server Ed25519 counter-signature (\`entityType: MASTER_PROVENANCE_REPORT\`), falling back gracefully to SHA-256 when offline.
- Prints directly to PDF via a sandboxed hidden iframe (zero \`window.open\` popups) or downloads as a standalone XSS-escaped archival HTML legal dossier.
`;

export const AIM_VAULT_VALUATION_AUD_GUIDE_MD = `# AIM VAULT — Music IP Catalogue Valuation Guide (AUD)
Version: 1.4.0 | Currency Baseline: Australian Dollar (AUD) | Jurisdiction Context: APRA AMCOS & PPCA

## 1. Overview
AIM VAULT values individual tracks or entire catalogues in Australian Dollars (AUD) by combining:
1. **Empirical Market Multiples** applied separately to Master Net Royalty (MNR) and Net Publisher's Share (NPS).
2. **10-Year Discounted Cash Flow (DCF)** with a mathematically guarded Gordon Growth Terminal Value.
3. **Forensic Provenance Risk Adjustments** tied directly to live cryptographic and audio-forensic vault state.

## 2. Empirical Channel-Weighted Revenue Allocation
Rather than assuming a static split, AIM VAULT derives Master vs. Publishing pools directly from recorded \`moneyEvents\` (falling back to 55% Master / 45% Publishing only when a track has zero revenue history):

| Revenue Channel | Master Pool Weight | Publishing Pool Weight | Australian Collection Context |
|---|---|---|---|
| \`STREAMING\` | 100% | 0% | Sound recording DSP royalties (Spotify, Apple Music, YouTube Music) |
| \`YOUTUBE_CONTENT_ID\` | 100% | 0% | Monetized master claims |
| \`DIRECT_SALE\` | 100% | 0% | Direct master downloads & physical sales |
| \`MECHANICAL\` | 0% | 100% | APRA AMCOS mechanical & digital reproduction royalties |
| \`SYNC_LICENSING\` | 50% | 50% | Commercial sync master fee + composition sync fee |

## 3. Valuation Formulas (AUD)
### Currency Normalization
\`\`\`
FX_EUR_TO_AUD = 1.66  (configurable in Valuation Studio; supports AUD, USD, EUR, GBP)
Annualized_AUD = Historical_Annualized_EUR * FX_Rate
\`\`\`

### Market Multiple Valuation
\`\`\`
Master IP Value (AUD)     = Annual_Master_Net_AUD     * Master_Multiple     (default 14.5x, typical 10x–18x)
Publishing IP Value (AUD) = Annual_Publishing_Net_AUD * Publishing_Multiple (default 16.0x, typical 12x–20x)
Gross Multiple Value      = Master IP Value + Publishing IP Value
\`\`\`

### 10-Year DCF & Gordon Growth Convergence Guard
\`\`\`
Terminal Growth Rate: g = 2.5% (0.025)
Discount Rate Guard:  r = max(g + 0.01, userDiscountRate / 100)   # Prevents division by zero / negative denominator
PV(Years 1..10)     = sum_{t=1}^{10} [ CF_t / (1 + r)^t ]
Terminal Value      = CF_10 * (1 + g) / (r - g)
PV(Terminal Value)  = Terminal Value / (1 + r)^10
DCF Enterprise Val  = PV(Years 1..10) + PV(Terminal Value)
\`\`\`

## 4. Forensic Provenance Risk Adjustment Matrix
Every valuation audit inspects live evidence attached to the track(s) and applies transparent adjustments:

| Condition Detected in Vault | Adjustment | Rationale |
|---|---|---|
| **Conflicting AI Detector Evidence** (\`CONFLICTING_EVIDENCE\`) | **−15%** | Discordant AI scores (e.g., ACRCloud vs. Cyanite) create copyrightability & sync-clearance clouds. |
| **Multitrack Stem Hash Tamper Alert** (\`HASH_MISMATCH\`) | **−12%** | One or more sealed multitrack stems failed SHA-256 integrity verification against canonical bytes. |
| **Missing Physical Storage Node** (\`MISSING_FROM_STORAGE\`) | **−10%** | Loss of original lossless master asset increases delivery & remastering liability. |
| **Verified Custody & Certification** (\`CERTIFIED\` / \`EVIDENCE_VERIFIED\`) | **+12%** | Unbroken SHA-256 chain of custody, 100% validated splits, and signed provenance certificates command buyer premiums. |

\`\`\`
Risk_Adjusted_Value (AUD) = Gross_Value * (1 + Net_Risk_Adjustment_Fraction)
\`\`\`

## 5. APRA AMCOS & PPCA Australian Due-Diligence Checklist
- **APRA AMCOS (Publishing)**: Confirm ISWC registration, writer/publisher split sum = 100%, and mechanical/performance collection history.
- **PPCA (Sound Recording)**: Confirm ISRC codes, Australian/reciprocal territory eligibility, and broadcast/public performance registrations.
- **Cryptographic Signing**: Every generated AUD Valuation Certificate embeds a 64-character SHA-256 signature and can be attached directly to the Evidence Vault as an immutable valuation record.
`;

export const AIM_VAULT_WINDOWS_PORTABLE_GUIDE_MD = `# AIM VAULT — Windows 10/11 Portable Workstation Guide (v1.4.0)

Run AIM VAULT completely locally on Windows 10 or Windows 11 with zero cloud lock-in, full offline audio/MIDI/\`.dawproject\` forensics, C2PA v2.2 sealing, and portable backup archives.

## 1. Prerequisites (Portable or Standard Windows)
- **Node.js v20+ LTS** (either installed normally OR extracted from the official \`node-v20.x.x-win-x64.zip\` portable archive into a subfolder named \`node-portable\\\` right next to \`Start-AIM-Vault.bat\`).
- Modern Chromium/Edge/Firefox browser (Web Audio API & Web Crypto API).

## 2. Folder Layout for a True USB / Portable Windows Folder
\`\`\`text
AIM-VAULT-Portable\\
├── Start-AIM-Vault.bat              <-- Double-click to launch on Windows
├── Start-AIM-Vault.ps1              <-- PowerShell launcher with --Port & --Rebuild
├── Build-Windows-Portable-Zip.ps1   <-- Creates a clean distributable .zip
├── .env                             <-- Optional: add GEMINI_API_KEY & Ed25519/S3 keys
├── node-portable\\                   <-- Optional: extracted Node.js Windows x64 zip
├── server.ts
├── package.json
├── src\\
├── dist\\                            <-- Pre-built frontend bundle
├── desktop\\                         <-- Electron, Tauri v2 & Watched-Folder Daemon (.wav/.flac/.mp3/.mid/.dawproject/.zip)
└── docs\\
    ├── PRD_AIM_VAULT.md
    ├── DEVELOPER_GUIDE.md
    ├── PROVENANCE_STANDARDS_2026_GUIDE.md
    ├── VALUATION_AUD_GUIDE.md
    ├── API_KEYS_AND_SECRETS_GUIDE.md
    └── WINDOWS_PORTABLE_GUIDE.md
\`\`\`

## 3. Quick Start (Double-Click Launch)
1. Copy the scripts from \`portable\\\` in this ZIP into your AIM VAULT project root folder.
2. *(Optional)* Copy \`.env.example\` to \`.env\` and set \`GEMINI_API_KEY\` if you want live AI 4-Stem Calibration and AI Mastering Remediation. All core DSP, LUFS, 6-Bus Multi-Stem Forensic Isolation, MIDI/\`.dawproject\` Piano Roll, C2PA v2.2 sealing, DDEX ERN 4.3 XML, Signed Master PDF, AUD Valuation, and ZIP exports work **100% offline** even without an API key.
3. Double-click **\`Start-AIM-Vault.bat\`** (or right-click **\`Start-AIM-Vault.ps1\`** -> *Run with PowerShell*).
4. The launcher automatically detects \`node-portable\\node.exe\`, installs dependencies if missing, builds \`dist\\\`, starts Express on \`http://localhost:3000\`, and opens AIM VAULT in your browser.

## 4. Zero-Install Windows Watched-Folder Auto-Hashing Daemon
Monitor any DAW export folder for incoming \`.wav\`, \`.flac\`, \`.aiff\`, \`.mp3\`, \`.mid\`, \`.midi\`, \`.smf\`, \`.dawproject\`, and \`.zip\` sessions:
\`\`\`powershell
.\\desktop\\Watch-StudioFolder.ps1 -WatchFolder "D:\\StudioMasters\\Dropzone" -SubmitToLocalServer
\`\`\`

## 5. Packaging a Clean Portable Windows ZIP
Run from PowerShell inside your project root:
\`\`\`powershell
.\\portable\\Build-Windows-Portable-Zip.ps1 -OutputPath ".\\AIM-VAULT-Windows-Portable-v1.4.zip"
\`\`\`
This automatically excludes \`.env\` (so private API keys are never leaked), \`.git\`, and temporary caches while including \`dist\\\`, \`server.ts\`, \`docs\\\`, \`desktop\\\`, and the Windows launcher scripts.

## 6. Portable Backup & Migration Between Machines
- Inside AIM VAULT, click **Export Backup JSON** in the footer to export a SHA-256-signed JSON archive.
- On another Windows machine, open AIM VAULT and click **Restore Backup** — the app verifies the 64-character \`manifestIntegritySha256\` and audit chain before mounting records.
`;

export const AIM_VAULT_POSTGRES_DDL_SQL = `-- AIM VAULT Production PostgreSQL Schema DDL (v1.4.0)
-- Enforces non-negotiable invariants: Nothing is deleted. Evidence, not claims.

CREATE TABLE songs (
    song_id VARCHAR(32) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    artist VARCHAR(255) NOT NULL,
    label VARCHAR(255),
    isrc VARCHAR(32),
    genre VARCHAR(64),
    creation_year INT NOT NULL,
    active_version_id VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE files (
    file_id VARCHAR(32) PRIMARY KEY,
    sha256 CHAR(64) NOT NULL UNIQUE,
    filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(64) NOT NULL,
    size_bytes BIGINT NOT NULL,
    duration_seconds NUMERIC(8,2),
    sample_rate_hz INT,
    bit_depth SMALLINT,
    integrated_lufs NUMERIC(6,2),
    true_peak_db NUMERIC(6,2),
    imported_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE song_versions (
    version_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    version_name VARCHAR(128) NOT NULL,
    relationship VARCHAR(64) NOT NULL,
    parent_version_id VARCHAR(32),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE file_locations (
    location_id VARCHAR(32) PRIMARY KEY,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    storage_type VARCHAR(32) NOT NULL,
    path_or_uri TEXT NOT NULL,
    storage_status VARCHAR(32) NOT NULL CHECK (storage_status IN ('ONLINE', 'MISSING_FROM_STORAGE', 'VERIFIED', 'ARCHIVED')),
    verified_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stems (
    stem_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(32) NOT NULL,
    origin_classification VARCHAR(32) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'VERIFIED_MATCH',
    human_contribution_pct SMALLINT CHECK (human_contribution_pct BETWEEN 0 AND 100),
    energy_contribution_pct SMALLINT CHECK (energy_contribution_pct BETWEEN 0 AND 100),
    spectral_centroid_hz NUMERIC(8,1),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stem_isolation_sessions (
    session_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    source_sha256 CHAR(64) NOT NULL,
    mean_cross_bleed_db NUMERIC(6,2) NOT NULL,
    null_reconstruction_db NUMERIC(6,2) NOT NULL,
    bleed_matrix_json JSONB NOT NULL,
    pinned_markers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    dossier_signature_sha256 CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE money_events (
    event_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    revenue_type VARCHAR(32) NOT NULL,
    distributor_or_payer VARCHAR(255) NOT NULL,
    amount_gross NUMERIC(14,2) NOT NULL CHECK (amount_gross >= 0),
    amount_net NUMERIC(14,2) NOT NULL CHECK (amount_net >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'EUR',
    period VARCHAR(32) NOT NULL,
    recorded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE valuations (
    valuation_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) REFERENCES songs(song_id) ON DELETE RESTRICT,
    target_currency CHAR(3) NOT NULL DEFAULT 'AUD',
    annual_master_run_rate NUMERIC(14,2) NOT NULL,
    annual_publishing_run_rate NUMERIC(14,2) NOT NULL,
    gross_ip_value NUMERIC(14,2) NOT NULL,
    provenance_risk_discount_pct NUMERIC(5,2) NOT NULL,
    risk_adjusted_total_value NUMERIC(14,2) NOT NULL,
    signature_hash CHAR(64) NOT NULL,
    audited_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE certificates (
    certificate_id VARCHAR(32) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    tier VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    payload_json JSONB NOT NULL,
    signature_sha256 CHAR(64) NOT NULL,
    issued_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_ledger (
    audit_id VARCHAR(32) PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL,
    actor JSONB NOT NULL,
    entity_type VARCHAR(32) NOT NULL,
    entity_id VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    new_state TEXT NOT NULL,
    event_hash CHAR(64) NOT NULL,
    previous_event_hash CHAR(64) NOT NULL
);

CREATE TABLE c2pa_manifests (
    manifest_id VARCHAR(128) PRIMARY KEY,
    song_id VARCHAR(32) NOT NULL REFERENCES songs(song_id) ON DELETE RESTRICT,
    spec_version VARCHAR(16) NOT NULL DEFAULT '2.2',
    digital_source_type TEXT NOT NULL,
    hard_binding_sha256 CHAR(64) NOT NULL,
    soft_binding_alg VARCHAR(64) NOT NULL,
    soft_binding_value VARCHAR(128) NOT NULL,
    ddex_contains_ai VARCHAR(16) NOT NULL CHECK (ddex_contains_ai IN ('None', 'Partly', 'All')),
    ed25519_key_id VARCHAR(64),
    ed25519_signature_b64 TEXT,
    assertions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ingredients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    issued_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE daw_project_forensics (
    forensics_id VARCHAR(32) PRIMARY KEY,
    file_id VARCHAR(32) NOT NULL REFERENCES files(file_id) ON DELETE RESTRICT,
    detected_daw VARCHAR(64) NOT NULL,
    is_open_dawproject BOOLEAN NOT NULL DEFAULT FALSE,
    merkle_manifest_sha256 CHAR(64) NOT NULL,
    entry_count INT NOT NULL,
    track_count INT,
    plugin_inventory_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    analyzed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_ledger_entity ON audit_ledger (entity_type, entity_id);
CREATE INDEX idx_stems_song_id ON stems (song_id);
CREATE INDEX idx_money_events_song_id ON money_events (song_id);
CREATE INDEX idx_c2pa_manifests_song_id ON c2pa_manifests (song_id);
CREATE INDEX idx_daw_forensics_file_id ON daw_project_forensics (file_id);
`;

export function buildOpenApiSpecObject(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'AIM VAULT Music Evidence, Forensics & Valuation Infrastructure API',
      version: '1.4.0',
      description:
        'REST & AI Forensic Calibration API for immutable audio/MIDI/DAW/.dawproject ingestion, 4-stem & 6-bus forensic isolation, spectral diff phase remediation, C2PA v2.2 Hard+Soft Bindings, DDEX ERN 4.3 avs:ContainsAI delivery, Ed25519 signed master provenance dossiers, and AUD IP valuation.',
    },
    servers: [
      { url: 'http://localhost:3000', description: 'Local / Windows Portable Workstation' },
      { url: 'https://api.aimvault.io/v1', description: 'Production API Gateway' },
    ],
    paths: {
      '/api/health': {
        get: {
          summary: 'Runtime health & security header readiness probe',
          responses: {
            '200': { description: 'Service healthy with active AI capability manifest' },
          },
        },
      },
      '/api/keys/readiness': {
        get: {
          summary: 'Read-only boolean readiness audit for all server environment keys (never returns secret values)',
          responses: {
            '200': { description: 'Boolean configured status for all server keys, Firebase config, Ed25519 source & FFmpeg' },
          },
        },
      },
      '/api/audio/separate-forensics': {
        post: {
          summary: 'AI-calibrated 4-stem STFT/HPSS DSP separation & forensic provenance audit',
          description:
            'Allowlists audio MIME types (WAV, MP3, FLAC, OGG, MP4, WebM), validates base64, enforces 4 MB decoded cap and 20 req/min rate limit.',
          responses: {
            '200': { description: 'Structured DSP calibration and 4-stem forensic assessment' },
            '400': { description: 'Invalid audio MIME type or malformed base64 payload' },
            '413': { description: 'Decoded audio snippet exceeds 4 MB limit' },
            '429': { description: 'Rate limit exceeded (Retry-After returned)' },
          },
        },
      },
      '/api/audio/spectral-diff-advise': {
        post: {
          summary: 'Server-side AI Mastering & Derivative Phase Cancellation Remediation Advisor',
          description:
            'Accepts 1–8 stem spectral diff telemetry entries, clamps numeric ranges, and returns derivative classification, mono risk, and stem remediation checklist.',
          responses: {
            '200': { description: 'Structured mastering & phase remediation advisory' },
            '400': { description: 'Invalid stems array or out-of-bounds payload' },
            '429': { description: 'Rate limit exceeded (Retry-After returned)' },
          },
        },
      },
      '/v1/files': {
        post: {
          summary: 'Ingest audio master and compute canonical SHA-256 + ITU-R BS.1770 LUFS',
          responses: { '201': { description: 'File registered and storage node recorded' } },
        },
      },
      '/v1/certificates/{certId}': {
        get: {
          summary: 'Retrieve tamper-evident cryptographic certificate and signature hash',
          parameters: [{ name: 'certId', in: 'path', required: true }],
          responses: { '200': { description: 'Cryptographic certificate payload' } },
        },
      },
      '/v1/release-check': {
        post: {
          summary: 'Execute 6-point compliance check and generate escaped DDEX ERN 4.3 XML',
          responses: { '200': { description: 'Compliance audit and DDEX ERN XML' } },
        },
      },
      '/v1/valuation/audit': {
        post: {
          summary: 'Calculate catalogue valuation in AUD with empirical channel splits & forensic risk discounts',
          responses: { '200': { description: 'Signed AUD valuation audit payload' } },
        },
      },
      '/v1/provenance/c2pa/{songId}': {
        get: {
          summary: 'Retrieve C2PA v2.2 Hard+Soft Bindings, IPTC digitalSourceType, Open .dawproject topology & DDEX ERN 4.3 ContainsAI',
          parameters: [{ name: 'songId', in: 'path', required: true }],
          responses: { '200': { description: 'C2PA v2.2 and DDEX ERN 4.3 provenance bundle' } },
        },
      },
      '/v1/reports/master-provenance': {
        post: {
          summary: 'Generate cryptographically signed Master Catalogue Provenance & Forensic Audit PDF/HTML Dossier (SHA-256 + Ed25519)',
          responses: { '200': { description: 'Signed master provenance dossier manifest & HTML payload' } },
        },
      },
      '/api/crypto/public-key': {
        get: {
          summary: 'Retrieve AIM Root Authority Ed25519 SPKI Public Key PEM and SHA-256 fingerprint',
          responses: { '200': { description: 'Ed25519 SPKI public key metadata' } },
        },
      },
      '/api/crypto/sign': {
        post: {
          summary: 'Sign canonical C2PA v2.2 manifest, AIM Certificate, Master Provenance Report, or batch receipt using Node.js Ed25519',
          responses: { '200': { description: 'Ed25519 signature receipt & C2PA URN' } },
        },
      },
      '/api/crypto/verify': {
        post: {
          summary: 'Cryptographically verify an Ed25519 signed payload against server or supplied SPKI PEM',
          responses: { '200': { description: 'Boolean cryptographic verification result' } },
        },
      },
      '/api/connectors/status': {
        get: {
          summary: 'Report live server-side readiness for ACRCloud, Cyanite, AcoustID, MusicBrainz, C2PA, and S3/R2',
          responses: { '200': { description: 'External connector status summary' } },
        },
      },
      '/api/connectors/{providerId}/probe': {
        post: {
          summary: 'Execute SSRF-hardened live server probe (HMAC-SHA1 / GraphQL / AWS SigV4 / Ed25519)',
          responses: { '200': { description: 'Live probe result or required env vars' } },
        },
      },
      '/api/jobs/audio': {
        get: {
          summary: 'List background long-form audio batch jobs and host FFmpeg worker status',
          responses: { '200': { description: 'Audio job queue listing' } },
        },
        post: {
          summary: 'Enqueue multi-track (>150 MB) album master audit & Ed25519 sealing job',
          responses: { '202': { description: 'Job accepted and queued for background processing' } },
        },
      },
      '/api/storage/presign-upload': {
        post: {
          summary: 'Mint short-lived AWS SigV4 presigned PUT/GET URLs for direct browser-to-S3/R2 master uploads',
          responses: {
            '200': { description: 'Signed S3/R2 presigned PUT/GET URLs and traversal-safe objectKey' },
            '503': { description: 'S3/R2 server secrets not configured (returns missingEnvVars)' },
          },
        },
      },
    },
  };
}

export const WINDOWS_START_BAT = [
  '@echo off',
  'setlocal EnableExtensions',
  'title AIM VAULT - Windows Portable Workstation',
  'cd /d "%~dp0"',
  'if exist "..\\package.json" cd /d "%~dp0.."',
  '',
  'echo ==================================================================',
  'echo   AIM VAULT - Windows Portable Forensic Audio Workstation (v1.2)',
  'echo ==================================================================',
  '',
  'set "NODE_BIN=node"',
  'set "NPM_BIN=npm"',
  'if exist "%CD%\\node-portable\\node.exe" (',
  '  set "PATH=%CD%\\node-portable;%PATH%"',
  '  set "NODE_BIN=%CD%\\node-portable\\node.exe"',
  '  set "NPM_BIN=%CD%\\node-portable\\npm.cmd"',
  '  echo [OK] Using bundled portable Node.js runtime.',
  ') else (',
  '  where node >nul 2>&1',
  '  if errorlevel 1 (',
  '    echo [ERROR] Node.js v20+ was not found in PATH or .\\node-portable\\',
  '    echo         Download Windows x64 ZIP from https://nodejs.org and extract to .\\node-portable\\',
  '    pause',
  '    exit /b 1',
  '  )',
  ')',
  '',
  'if not exist ".env" if exist ".env.example" (',
  '  copy /Y ".env.example" ".env" >nul',
  '  echo [INFO] Created .env from .env.example. Edit .env to add GEMINI_API_KEY if desired.',
  ')',
  '',
  'if not exist "node_modules" (',
  '  echo [STEP 1/3] Installing workstation dependencies...',
  '  call "%NPM_BIN%" install',
  '  if errorlevel 1 (',
  '    echo [ERROR] npm install failed.',
  '    pause',
  '    exit /b 1',
  '  )',
  ')',
  '',
  'if not exist "dist\\index.html" (',
  '  echo [STEP 2/3] Building production web workstation...',
  '  call "%NPM_BIN%" run build',
  '  if errorlevel 1 (',
  '    echo [ERROR] Production build failed.',
  '    pause',
  '    exit /b 1',
  '  )',
  ')',
  '',
  'set "NODE_ENV=production"',
  'set "PORT=3000"',
  'echo [STEP 3/3] Starting AIM VAULT on http://localhost:%PORT%',
  'start "" "http://localhost:%PORT%"',
  'call npx tsx server.ts',
  'pause',
].join(CRLF) + CRLF;

export const WINDOWS_START_PS1 = [
  'param(',
  '  [int]$Port = 3000,',
  '  [switch]$Rebuild,',
  '  [switch]$NoBrowser',
  ')',
  '',
  '$ErrorActionPreference = "Stop"',
  '$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path',
  '$RootDir = if (Test-Path (Join-Path $ScriptDir "package.json")) { $ScriptDir } else { Split-Path -Parent $ScriptDir }',
  'Set-Location $RootDir',
  '',
  '$PortableNode = Join-Path $RootDir "node-portable"',
  'if (Test-Path (Join-Path $PortableNode "node.exe")) {',
  '  $env:PATH = "$PortableNode;$env:PATH"',
  '  Write-Host "[OK] Using portable Node.js in $PortableNode" -ForegroundColor Green',
  '}',
  '',
  'if (-not (Get-Command node -ErrorAction SilentlyContinue)) {',
  '  Write-Error "Node.js v20+ is required. Install Node.js or extract node-win-x64.zip into .\\node-portable\\."',
  '  exit 1',
  '}',
  '',
  'if (-not (Test-Path ".env") -and (Test-Path ".env.example")) {',
  '  Copy-Item ".env.example" ".env"',
  '  Write-Host "[INFO] Created .env from .env.example (optional GEMINI_API_KEY)." -ForegroundColor Yellow',
  '}',
  '',
  'if (-not (Test-Path "node_modules")) {',
  '  Write-Host "[1/3] Installing dependencies..." -ForegroundColor Cyan',
  '  npm install',
  '}',
  '',
  'if ($Rebuild -or -not (Test-Path "dist\\index.html")) {',
  '  Write-Host "[2/3] Building AIM VAULT production bundle..." -ForegroundColor Cyan',
  '  npm run build',
  '}',
  '',
  '$env:NODE_ENV = "production"',
  '$env:PORT = "$Port"',
  '$Url = "http://localhost:$Port"',
  'Write-Host "[3/3] Launching AIM VAULT at $Url ..." -ForegroundColor Green',
  '',
  'if (-not $NoBrowser) {',
  '  Start-Job -ScriptBlock {',
  '    param($TargetUrl)',
  '    for ($i = 0; $i -lt 30; $i++) {',
  '      Start-Sleep -Milliseconds 400',
  '      try {',
  '        $res = Invoke-WebRequest -Uri "$TargetUrl/api/health" -UseBasicParsing -TimeoutSec 2',
  '        if ($res.StatusCode -eq 200) { Start-Process $TargetUrl; break }',
  '      } catch {}',
  '    }',
  '  } -ArgumentList $Url | Out-Null',
  '}',
  '',
  'npx tsx server.ts',
].join(CRLF) + CRLF;

export const WINDOWS_BUILD_PORTABLE_ZIP_PS1 = [
  'param(',
  '  [string]$OutputPath = ".\\AIM-VAULT-Windows-Portable-v1.2.zip"',
  ')',
  '',
  '$ErrorActionPreference = "Stop"',
  '$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path',
  '$RootDir = if (Test-Path (Join-Path $ScriptDir "package.json")) { $ScriptDir } else { Split-Path -Parent $ScriptDir }',
  'Set-Location $RootDir',
  '',
  'Write-Host "[1/3] Compiling fresh production dist/ bundle..." -ForegroundColor Cyan',
  'npm run build',
  '',
  '$Stage = Join-Path ([System.IO.Path]::GetTempPath()) ("aim-vault-portable-" + [System.Guid]::NewGuid().ToString("N").Substring(0,8))',
  'New-Item -ItemType Directory -Path $Stage | Out-Null',
  '',
  '$IncludeItems = @("package.json", "tsconfig.json", "vite.config.ts", "index.html", "metadata.json", "server.ts", ".env.example", "src", "dist", "docs", "portable")',
  'Write-Host "[2/3] Staging clean portable files (excluding .env secrets and caches)..." -ForegroundColor Cyan',
  'foreach ($item in $IncludeItems) {',
  '  $srcPath = Join-Path $RootDir $item',
  '  if (Test-Path $srcPath) {',
  '    Copy-Item -Path $srcPath -Destination (Join-Path $Stage $item) -Recurse -Force',
  '  }',
  '}',
  '',
  '# Place Start-AIM-Vault.bat at archive root for one-click launch',
  'if (Test-Path (Join-Path $Stage "portable\\Start-AIM-Vault.bat")) {',
  '  Copy-Item (Join-Path $Stage "portable\\Start-AIM-Vault.bat") (Join-Path $Stage "Start-AIM-Vault.bat") -Force',
  '}',
  '',
  'if (Test-Path $OutputPath) { Remove-Item $OutputPath -Force }',
  'Write-Host "[3/3] Creating ZIP archive at $OutputPath ..." -ForegroundColor Green',
  'Compress-Archive -Path (Join-Path $Stage "*") -DestinationPath $OutputPath -CompressionLevel Optimal',
  'Remove-Item -Path $Stage -Recurse -Force',
  'Write-Host "[DONE] Windows Portable ZIP ready: $OutputPath" -ForegroundColor Green',
].join(CRLF) + CRLF;

export const PORTABLE_ENV_EXAMPLE = [
  '# ==============================================================================',
  '# AIM VAULT (v1.2) — Server-Side Environment Variables Template (Zero Secrets)',
  '# ==============================================================================',
  '# Copy to .env for local / Windows Portable runs, or configure in Settings > Secrets.',
  '# Full step-by-step guide: docs/API_KEYS_AND_SECRETS_GUIDE.md',
  '',
  '# --- 1. Core AI & Runtime ---',
  '# Required for Gemini AI forensic stem separation & mastering advice (https://aistudio.google.com/apikey)',
  'GEMINI_API_KEY=',
  'APP_URL=http://localhost:3000',
  'PORT=3000',
  '',
  '# --- 2. Persistent Ed25519 Root Signing Authority (Recommended for Prod) ---',
  '# PKCS#8 PEM with newlines escaped as \\n. Unset = ephemeral in-memory key per boot.',
  'AIM_ED25519_PRIVATE_KEY_PEM=',
  '',
  '# --- 3. Optional Live External Forensic Connectors (Server-Side Only) ---',
  '# ACRCloud (https://console.acrcloud.com) — hostname only, no https://',
  'ACRCLOUD_HOST=',
  'ACRCLOUD_ACCESS_KEY=',
  'ACRCLOUD_ACCESS_SECRET=',
  '# Cyanite AI Voice & Acoustic GraphQL (https://app.cyanite.ai)',
  'CYANITE_API_KEY=',
  '# AcoustID / Chromaprint Fingerprint Engine (https://acoustid.org/new-application)',
  'ACOUSTID_API_KEY=',
  '',
  '# --- 4. Optional S3 / Cloudflare R2 Immutable Master Storage (AWS SigV4) ---',
  '# AWS S3: https://s3.ap-southeast-2.amazonaws.com (region: ap-southeast-2)',
  '# Cloudflare R2: https://<ACCOUNT_ID>.r2.cloudflarestorage.com (region: auto)',
  'S3_ENDPOINT=',
  'S3_BUCKET=',
  'S3_REGION=',
  'S3_ACCESS_KEY_ID=',
  'S3_SECRET_ACCESS_KEY=',
].join(CRLF) + CRLF;

export const AIM_VAULT_API_KEYS_GUIDE_MD = `# AIM VAULT — Complete API Keys, Secrets & Environment Setup Guide (v1.2)

> **Security Rule (Zero-Secret Client Bundle):** Never paste private API keys into browser forms, client-side \`VITE_*\` variables, or public Git repositories. Every secret below is read exclusively on the Node.js server via \`process.env\` (AI Studio **Settings -> Secrets**, Cloud Run Secret Manager, or local \`.env\`).

## 1. Master Key & Environment Matrix

| Variable / File | Service | Tier | Fallback When Unset | Source |
| :--- | :--- | :--- | :--- | :--- |
| \`GEMINI_API_KEY\` | Google Gemini AI (4-Stem Forensics & Mastering Advisor) | Required for AI | Local DSP, Hashing, Audio Lab & Valuation work offline | https://aistudio.google.com/apikey |
| \`APP_URL\` | Public Host URL | Recommended | Defaults to \`http://localhost:3000\` | Cloud Run / Host URL |
| \`PORT\` | Express HTTP Port | Optional | Defaults to \`3000\` | Host runtime |
| \`AIM_ED25519_PRIVATE_KEY_PEM\` | Persistent Ed25519 Root C2PA & Certificate Key | Recommended (Prod) | Auto-generates ephemeral in-memory Ed25519 keypair per boot | Local \`node\` or \`openssl\` command |
| \`ACRCLOUD_HOST\`, \`ACRCLOUD_ACCESS_KEY\`, \`ACRCLOUD_ACCESS_SECRET\` | ACRCloud AI Audio & Fingerprint Detector | Optional | Reports \`CREDENTIALS_REQUIRED\` | https://console.acrcloud.com |
| \`CYANITE_API_KEY\` | Cyanite AI Voice & Acoustic GraphQL | Optional | Reports \`CREDENTIALS_REQUIRED\` | https://app.cyanite.ai |
| \`ACOUSTID_API_KEY\` | AcoustID / Chromaprint Fingerprint Engine | Optional | Reports \`CREDENTIALS_REQUIRED\` | https://acoustid.org/new-application |
| \`S3_ENDPOINT\`, \`S3_BUCKET\`, \`S3_REGION\`, \`S3_ACCESS_KEY_ID\`, \`S3_SECRET_ACCESS_KEY\` | AWS S3 / Cloudflare R2 Master Archive (SigV4) | Optional | Local IndexedDB & ZIP Vault Archive remains active | AWS IAM or Cloudflare R2 Tokens |
| \`firebase-applet-config.json\` | Firebase Cloud Sync & Multi-User RBAC | Auto-Provisioned | Local-first vault works without cloud sign-in | Provisioned automatically in AI Studio |

## 2. Core AI Key (\`GEMINI_API_KEY\`)
1. Open https://aistudio.google.com/apikey and click **Create API key**.
2. In AI Studio: add \`GEMINI_API_KEY\` under **Settings -> Secrets**.
3. On Windows Portable / Self-Hosted: copy \`.env.example\` to \`.env\` and set \`GEMINI_API_KEY=your_key\`.

## 3. Persistent Ed25519 Root Signing Key (\`AIM_ED25519_PRIVATE_KEY_PEM\`)
Generate a single-line \`\\n\`-escaped PKCS#8 Ed25519 private key (works identically on Windows PowerShell, macOS & Linux):
\`\`\`bash
node -e "const c=require('crypto');const {privateKey,publicKey}=c.generateKeyPairSync('ed25519');console.log('AIM_ED25519_PRIVATE_KEY_PEM=\\"'+privateKey.export({type:'pkcs8',format:'pem'}).replace(/\\n/g,'\\\\\\\\n')+'\\"');console.error('\\n--- PUBLIC KEY ---\\n'+publicKey.export({type:'spki',format:'pem'}));"
\`\`\`
Or with OpenSSL:
\`\`\`bash
openssl genpkey -algorithm ED25519 -out aim_vault_ed25519_private.pem
awk 'NF {sub(/\\r/, ""); printf "%s\\\\n",$0;}' aim_vault_ed25519_private.pem
\`\`\`

## 4. Live External Forensic Connectors (Optional)
- **ACRCloud**: Console -> Audio & Video Recognition -> Create Project -> set \`ACRCLOUD_HOST\` (hostname only, e.g. \`identify-us-west-2.acrcloud.com\`), \`ACRCLOUD_ACCESS_KEY\`, \`ACRCLOUD_ACCESS_SECRET\`.
- **Cyanite**: https://app.cyanite.ai -> Integrations -> API Access Tokens -> set \`CYANITE_API_KEY\`.
- **AcoustID**: https://acoustid.org/new-application -> Register App (free) -> set \`ACOUSTID_API_KEY\`.

## 5. Immutable Master Archive Storage — AWS S3 / Cloudflare R2 (Optional)
- **Cloudflare R2 (Zero Egress)**: Create bucket -> Create R2 API Token (Object Read & Write) -> \`S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com\`, \`S3_REGION=auto\`, \`S3_BUCKET\`, \`S3_ACCESS_KEY_ID\`, \`S3_SECRET_ACCESS_KEY\`.
- **AWS S3**: Enable Block Public Access + Versioning (optional Object Lock WORM) -> Least-privilege IAM policy allowing \`s3:ListBucket\`, \`s3:HeadBucket\`, \`s3:GetObject\`, \`s3:PutObject\` on bucket ARN -> \`S3_ENDPOINT=https://s3.ap-southeast-2.amazonaws.com\`, \`S3_REGION=ap-southeast-2\`.

## 6. Firebase Cloud RBAC & Zero-Key Services
- **Firebase Cloud Sync**: Auto-provisioned via \`firebase-applet-config.json\` (public web project config; security enforced server-side by \`firestore.rules\` + Google Sign-In). For self-hosting, add your domain under Firebase Auth -> Authorized Domains and deploy \`firestore.rules\`.
- **Zero-Key Services**: MusicBrainz public API, browser Web Audio DSP / 6-Bus Isolation / Web Crypto SHA-256, PowerShell Watched-Folder daemon, and Host FFmpeg/FFprobe (\`winget install Gyan.FFmpeg\` / \`brew install ffmpeg\` / \`sudo apt install ffmpeg\`).

## 7. Live Verification
Query \`GET /api/keys/readiness\` or open **Phase 2 Hub -> 5. All Keys & Secrets Guide** to verify live boolean configured status for every variable (never exposes secret values).
`;

export const DESKTOP_ELECTRON_MAIN_CJS = [
  'const { app, BrowserWindow, dialog, ipcMain } = require("electron");',
  'const path = require("node:path");',
  'const fs = require("node:fs");',
  'const crypto = require("node:crypto");',
  'const { spawn } = require("node:child_process");',
  'const AUDIO_EXT = new Set([".wav", ".flac", ".aif", ".aiff", ".mp3", ".mid", ".midi", ".smf", ".dawproject", ".zip"]);',
  'const PORT = Number(process.env.PORT) || 3000;',
  'let mainWindow = null, serverProcess = null, activeWatcher = null, watchedFolderPath = null;',
  'const ledger = [];',
  'function sha256File(p) { return new Promise((res, rej) => { const h = crypto.createHash("sha256"); fs.createReadStream(p).on("data", c => h.update(c)).on("end", () => res(h.digest("hex"))).on("error", rej); }); }',
  'async function ingestWatchedFile(dir, name) {',
  '  if (!name || !AUDIO_EXT.has(path.extname(name).toLowerCase())) return;',
  '  const base = path.resolve(dir), full = path.resolve(base, name);',
  '  if (!full.startsWith(base + path.sep) || !fs.existsSync(full)) return;',
  '  const st = fs.statSync(full); if (!st.isFile() || st.size === 0) return;',
  '  const sha256 = await sha256File(full);',
  '  if (ledger.some(e => e.sha256 === sha256 && e.fullPath === full)) return;',
  '  ledger.unshift({ ingestedAt: new Date().toISOString(), filename: path.basename(full), fullPath: full, sizeBytes: st.size, sha256 });',
  '}',
  'app.whenReady().then(() => {',
  '  const root = path.resolve(__dirname, "..", "..");',
  '  const tsxBin = path.join(root, "node_modules", ".bin", process.platform === "win32" ? "tsx.cmd" : "tsx");',
  '  serverProcess = spawn(tsxBin, [path.join(root, "server.ts")], { cwd: root, env: { ...process.env, NODE_ENV: "production", PORT: String(PORT) } });',
  '  setTimeout(() => {',
  '    mainWindow = new BrowserWindow({ width: 1440, height: 920, backgroundColor: "#07090e", webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true } });',
  '    mainWindow.loadURL(`http://127.0.0.1:${PORT}`);',
  '  }, 1200);',
  '});',
  'ipcMain.handle("aim-vault:select-watch-folder", async () => {',
  '  const r = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });',
  '  if (!r.canceled && r.filePaths[0]) { if (activeWatcher) activeWatcher.close(); watchedFolderPath = r.filePaths[0]; activeWatcher = fs.watch(watchedFolderPath, (_e, f) => { if (typeof f === "string") setTimeout(() => ingestWatchedFile(watchedFolderPath, f), 450); }); }',
  '  return { watchedFolderPath };',
  '});',
  'ipcMain.handle("aim-vault:get-watcher-status", () => ({ watchedFolderPath, ingestedCount: ledger.length, recent: ledger.slice(0, 25) }));',
  'app.on("window-all-closed", () => { if (activeWatcher) activeWatcher.close(); if (serverProcess) serverProcess.kill(); if (process.platform !== "darwin") app.quit(); });',
].join(CRLF) + CRLF;

export const DESKTOP_ELECTRON_PRELOAD_CJS = [
  'const { contextBridge, ipcRenderer } = require("electron");',
  'contextBridge.exposeInMainWorld("aimVaultDesktop", {',
  '  selectWatchFolder: () => ipcRenderer.invoke("aim-vault:select-watch-folder"),',
  '  getWatcherStatus: () => ipcRenderer.invoke("aim-vault:get-watcher-status"),',
  '});',
].join(CRLF) + CRLF;

export const DESKTOP_ELECTRON_PACKAGE_JSON = JSON.stringify(
  {
    name: 'aim-vault-windows-desktop',
    version: '1.2.0',
    main: 'main.cjs',
    scripts: {
      start: 'electron .',
      'dist:win': 'electron-builder --win nsis portable',
    },
    devDependencies: {
      electron: '^33.2.0',
      'electron-builder': '^25.1.8',
    },
    build: {
      appId: 'com.aimvault.workstation',
      productName: 'AIM VAULT Workstation',
      win: { target: [{ target: 'nsis', arch: ['x64'] }, { target: 'portable', arch: ['x64'] }] },
    },
  },
  null,
  2
);

export const DESKTOP_TAURI_CONF_JSON = JSON.stringify(
  {
    $schema: 'https://schema.tauri.app/config/2',
    productName: 'AIM VAULT Workstation',
    version: '1.2.0',
    identifier: 'com.aimvault.workstation',
    build: { frontendDist: '../../dist', devUrl: 'http://127.0.0.1:3000' },
    app: {
      windows: [
        {
          title: 'AIM VAULT — Forensic Music Provenance Workstation',
          width: 1440,
          height: 920,
          resizable: true,
        },
      ],
      security: {
        csp: "default-src 'self' http://127.0.0.1:3000 https://*.googleapis.com https://*.firebaseio.com; img-src 'self' data: blob:; media-src 'self' blob:;",
      },
    },
    bundle: {
      active: true,
      targets: ['nsis', 'msi'],
      windows: {
        webviewInstallMode: { type: 'embedBootstrapper' },
      },
    },
  },
  null,
  2
);

export const DESKTOP_WATCH_STUDIO_FOLDER_PS1 = [
  'param([string]$WatchFolder = "$env:USERPROFILE\\Documents\\AIM_VAULT_Dropzone", [string]$ServerUrl = "http://127.0.0.1:3000", [switch]$SubmitToLocalServer)',
  '$ErrorActionPreference = "Stop"',
  'New-Item -ItemType Directory -Force -Path $WatchFolder | Out-Null',
  '$LedgerPath = Join-Path $WatchFolder "_aim_vault_watched_ledger.jsonl"',
  'Write-Host "AIM VAULT Watching: $WatchFolder -> $LedgerPath" -ForegroundColor Cyan',
  '$watcher = New-Object System.IO.FileSystemWatcher $WatchFolder',
  '$watcher.EnableRaisingEvents = $true',
  'Register-ObjectEvent $watcher "Created" -Action {',
  '  $p = $Event.SourceEventArgs.FullPath; $n = $Event.SourceEventArgs.Name',
  '  if (@(".wav",".flac",".aif",".aiff",".mp3",".mid",".midi",".smf",".dawproject",".zip") -notcontains [System.IO.Path]::GetExtension($n).ToLowerInvariant()) { return }',
  '  Start-Sleep -Milliseconds 500; if (-not (Test-Path $p)) { return }',
  '  $sha = (Get-FileHash -Path $p -Algorithm SHA256).Hash.ToLowerInvariant()',
  '  (@{ ingestedAt = (Get-Date).ToUniversalTime().ToString("o"); filename = $n; sha256 = $sha } | ConvertTo-Json -Compress) | Add-Content -Path $using:LedgerPath -Encoding UTF8',
  '  Write-Host "[SEALED] $n | SHA-256: $sha" -ForegroundColor Green',
  '} | Out-Null',
  'while ($true) { Start-Sleep -Seconds 2 }',
].join(CRLF) + CRLF;

export const DESKTOP_BUILD_INSTALLER_PS1 = [
  '$ErrorActionPreference = "Stop"',
  '$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")',
  'Set-Location $RepoRoot',
  'npm run build',
  'Set-Location (Join-Path $RepoRoot "desktop\\electron")',
  'npm install',
  'npm run dist:win',
].join(CRLF) + CRLF;

export const PORTABLE_README_TXT = [
  '=======================================================================',
  '  AIM VAULT v1.4 — Complete Docs, PRD, 2026 Standards & Windows Kit',
  '=======================================================================',
  '',
  'Included in this SHA-256-verified ZIP bundle:',
  '  1. docs/PRD_AIM_VAULT.md                     — Full Product Requirements Document (v1.4 / 66-Day Roadmap)',
  '  2. docs/DEVELOPER_GUIDE.md                   — Architecture, REST API, MIDI/DAW, DSP & Forensic Math',
  '  3. docs/PROVENANCE_STANDARDS_2026_GUIDE.md   — Open .dawproject, C2PA v2.2 Hard+Soft Bindings & DDEX ERN 4.3',
  '  4. docs/VALUATION_AUD_GUIDE.md               — Music IP Valuation (AUD / APRA AMCOS / PPCA / DCF)',
  '  5. docs/WINDOWS_PORTABLE_GUIDE.md            — Windows 10/11 Portable Offline Launch Guide',
  '  6. docs/API_KEYS_AND_SECRETS_GUIDE.md        — Complete Guide for All Required & Optional Keys',
  '  7. api/aim_vault_openapi_v1.4.json           — OpenAPI 3.1 Spec (v1.4 C2PA v2.2, Master PDF & Keys Audit)',
  '  8. database/aim_vault_postgresql_schema.sql  — Production PostgreSQL DDL (incl. c2pa_manifests & daw_project_forensics)',
  '  9. portable/Start-AIM-Vault.bat              — Windows Double-Click Portable Launcher',
  ' 10. portable/Start-AIM-Vault.ps1              — Windows PowerShell Launcher (--Port / --Rebuild)',
  ' 11. portable/Build-Windows-Portable-Zip.ps1   — Windows Portable App Packager Script',
  ' 12. portable/.env.example                     — Safe Server-Side Environment Variable Template',
  ' 13. desktop/electron/main.cjs                 — Sandboxed Electron Wrapper + Audio/MIDI/.dawproject Watcher',
  ' 14. desktop/electron/preload.cjs              — Minimal contextBridge IPC Preload',
  ' 15. desktop/electron/package.json             — Windows NSIS Installer (.exe) & Portable .exe Build Config',
  ' 16. desktop/tauri/tauri.conf.json             — Tauri v2 Windows MSI/NSIS Config',
  ' 17. desktop/Watch-StudioFolder.ps1            — Zero-Install Windows PowerShell Watched-Folder Daemon',
  ' 18. desktop/Build-Windows-Installer.ps1       — One-Click Windows .exe Installer Build Script',
  ' 19. vault_snapshot/aim_vault_catalogue_snapshot.json — Live Signed Vault Export (if included)',
  ' 20. MANIFEST_SHA256.json                      — SHA-256 Integrity Checksums for Every File',
].join(CRLF) + CRLF;

/**
 * Builds the complete, SHA-256-manifested AIM VAULT Docs, PRD, 2026 Provenance Standards,
 * AUD Valuation, Windows Portable & Native Desktop Kit `.zip` archive in memory.
 */
export async function buildCompleteDocsAndWindowsPortableZip(options?: {
  vaultSnapshotJson?: string;
}): Promise<DocsBundleResult> {
  const baseEntries: ZipEntryInput[] = [
    { path: 'README.txt', content: PORTABLE_README_TXT },
    { path: 'docs/PRD_AIM_VAULT.md', content: AIM_VAULT_PRD_MD },
    { path: 'docs/DEVELOPER_GUIDE.md', content: AIM_VAULT_DEVELOPER_GUIDE_MD },
    { path: 'docs/PROVENANCE_STANDARDS_2026_GUIDE.md', content: AIM_VAULT_PROVENANCE_2026_GUIDE_MD },
    { path: 'docs/VALUATION_AUD_GUIDE.md', content: AIM_VAULT_VALUATION_AUD_GUIDE_MD },
    { path: 'docs/WINDOWS_PORTABLE_GUIDE.md', content: AIM_VAULT_WINDOWS_PORTABLE_GUIDE_MD },
    { path: 'docs/API_KEYS_AND_SECRETS_GUIDE.md', content: AIM_VAULT_API_KEYS_GUIDE_MD },
    {
      path: 'api/aim_vault_openapi_v1.4.json',
      content: JSON.stringify(buildOpenApiSpecObject(), null, 2),
    },
    { path: 'database/aim_vault_postgresql_schema.sql', content: AIM_VAULT_POSTGRES_DDL_SQL },
    { path: 'portable/Start-AIM-Vault.bat', content: WINDOWS_START_BAT },
    { path: 'portable/Start-AIM-Vault.ps1', content: WINDOWS_START_PS1 },
    {
      path: 'portable/Build-Windows-Portable-Zip.ps1',
      content: WINDOWS_BUILD_PORTABLE_ZIP_PS1,
    },
    { path: 'portable/.env.example', content: PORTABLE_ENV_EXAMPLE },
    { path: 'desktop/electron/main.cjs', content: DESKTOP_ELECTRON_MAIN_CJS },
    { path: 'desktop/electron/preload.cjs', content: DESKTOP_ELECTRON_PRELOAD_CJS },
    { path: 'desktop/electron/package.json', content: DESKTOP_ELECTRON_PACKAGE_JSON },
    { path: 'desktop/tauri/tauri.conf.json', content: DESKTOP_TAURI_CONF_JSON },
    { path: 'desktop/Watch-StudioFolder.ps1', content: DESKTOP_WATCH_STUDIO_FOLDER_PS1 },
    { path: 'desktop/Build-Windows-Installer.ps1', content: DESKTOP_BUILD_INSTALLER_PS1 },
  ];

  if (options?.vaultSnapshotJson) {
    baseEntries.push({
      path: 'vault_snapshot/aim_vault_catalogue_snapshot.json',
      content: options.vaultSnapshotJson,
    });
  }

  const encoder = new TextEncoder();
  const entryChecksums: Array<{ path: string; sizeBytes: number; sha256: string }> = [];

  for (const item of baseEntries) {
    const bytes =
      typeof item.content === 'string' ? encoder.encode(item.content) : item.content;
    const sha256 = await calculateSha256(bytes);
    entryChecksums.push({
      path: item.path,
      sizeBytes: bytes.byteLength,
      sha256,
    });
  }

  const manifestPayload = {
    schemaVersion: 'aim-vault-docs-portable-bundle/1.4',
    generatedAt: new Date().toISOString(),
    fileCount: entryChecksums.length,
    files: entryChecksums,
  };
  const manifestSha256 = await calculateSha256(JSON.stringify(manifestPayload));
  const manifestJson = JSON.stringify({ ...manifestPayload, manifestSha256 }, null, 2);

  const allEntries: ZipEntryInput[] = [
    ...baseEntries,
    { path: 'MANIFEST_SHA256.json', content: manifestJson },
  ];

  const zipBytes = buildZipArchive(allEntries);
  const dateTag = new Date().toISOString().slice(0, 10);

  return {
    zipBytes,
    filename: `AIM_VAULT_Docs_PRD_2026_Standards_Windows_Portable_${dateTag}.zip`,
    fileCount: allEntries.length,
    manifestSha256,
    entries: entryChecksums,
  };
}
