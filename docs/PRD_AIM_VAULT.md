# AIM VAULT — Product Requirements Document (PRD)
Version: 1.4.0 | Status: Production Ready (66-Day Master Roadmap 100% Complete — Phases 1–4)

## 1. Executive Summary
AIM VAULT is a forensic-grade Music Evidence, Multitrack & DAW Provenance, Rights & IP Valuation Infrastructure built for independent labels, mastering houses, music publishers, sync licensing agencies, and IP attorneys.

**Core Operating Principle**: *"AIM does not own the truth; AIM owns the evidence."*

## 2. Non-Negotiable Architectural Invariants
1. **Nothing Is Deleted**: Original audio masters, MIDI sequences, DAW project archives, stems, contracts, and certificates are immutable. Storage outages flag locations as `MISSING_FROM_STORAGE` while permanently retaining canonical SHA-256 hashes, forensics, and audit entries.
2. **Evidence, Not Claims**: Multi-provider AI detection outputs (e.g., ACRCloud vs. Cyanite) preserve discordance explicitly as `CONFLICTING_EVIDENCE` instead of manufacturing false consensus.
3. **Cryptographic Chain of Custody**: Every state mutation appends to a SHA-256 parent-linked audit ledger (`previousEventHash -> eventHash`). Backup archives require a valid 64-char hex `manifestIntegritySha256` prior to restore.
4. **Non-Destructive Audio & Session Forensics**: Master PCM bytes, SMF MIDI binaries, and DAW ZIP / `.dawproject` archives are never altered during loudness analysis, 4-stem separation, 6-bus forensic isolation, Piano Roll playback, or spectral diff comparison.

## 3. Target User Personas
- **Mastering & Audio Forensics Engineers**: Verify ITU-R BS.1770-4 LUFS, 4x True Peak, lossy brickwall cutoffs, phase cancellation, 4-stem separation, 6-bus multi-stem forensic isolation, and interactive Waveform + Multi-Track MIDI / `.dawproject` Piano Roll inspection.
- **Label Executives & Rights Managers**: Maintain immutable version lineages, 100% split validation, commercial sync licensing contracts, C2PA v2.2 Content Credentials (Hard + Soft Bindings), DDEX ERN 4.3 AI Disclosure (`avs:ContainsAI` & `AiContribution`), and signed Master Provenance PDF reports.
- **Music IP Valuators & Attorneys (AUD / Global)**: Execute MNR/NPS multiples and Gordon Growth DCF valuations in AUD with APRA AMCOS / PPCA awareness, empirical provenance risk adjustments, and Ed25519-counter-signed forensic dossiers.

## 4. Functional Requirements (Delivered — Phases 1–4)
- **FR-01 Catalogue & Version Lineage**: Immutable `AIM-SONG`, `AIM-VERSION`, `AIM-FILE` identifiers; duplicate SHA-256 detection preserving all storage nodes; parent-child remaster/edit tracking; 24-bit BWF/RIFF WAV parsing.
- **FR-02 Audio Quality Lab**:
  - Live Web Audio AnalyserNode FFT + Oscilloscope & Mono Sum Check.
  - AI-Calibrated 4-Stem Separation Workbench (`POST /api/audio/separate-forensics`) with interactive crossover tuning, null-test energy conservation proof, and Vault SHA-256 sealing.
  - Advanced 6-Bus Multi-Stem Forensic Isolation Console (Vocals, Drums, Bass, Harmonics, Pure L−R Side/Ambience, 12–22 kHz HF Floor) with real-time Web Audio Biquad HPF/LPF filtering, `0.5x/0.75x/1.0x` playback speed, 4 high-DPI scientific viewports, timestamped markers, and SHA-256-signed Isolation Dossier JSON export.
  - Visual Stem-by-Stem Spectral Diff Comparator examining phase cancellation, comb-filter delay lag (with Auto-Align), and harmonic divergence + server-side AI Mastering Advisor (`POST /api/audio/spectral-diff-advise`).
- **FR-03 Multi-Track MIDI, Raw DAW ZIP & Open `.dawproject` Standard Forensics**:
  - Pure-TS Standard MIDI File (SMF Type 0/1/2) parser supporting both PPQN and SMPTE 24/25/29.97/30 fps timing, multi-track note/channel/instrument extraction, and structural SHA-256 fingerprinting.
  - Hardened Raw DAW Project ZIP parser (Ableton, FL Studio, Logic Pro, Cubase, Pro Tools, Studio One, Reaper, Bitwig) with ZIP64 bounds checks, path-traversal rejection, Merkle entry hashing, and zero-dependency synthetic sample generators.
  - Native Open `.dawproject` (Bitwig / Studio One / Cubase XML+ZIP interchange) support with XXE-safe `project.xml` / `metadata.xml` parsing (host DAW, tempo, time signature, track/channel topology, VST3/VST2/AU/CLAP/Built-In plugin chains) and embedded XML `<Notes>` timeline extraction.
- **FR-04 Dedicated Waveform & Multi-Track MIDI Roll Inspector**:
  - Interactive high-DPI canvas Waveform peak-envelope viewer and multi-track Piano Roll inside Song Detail with Solo/Mute per track, A–B loop, click-to-seek, live Web Audio WAV & polyphonic MIDI/XML synth playback, ResizeObserver responsiveness, and local-file SHA-256 re-verification badge.
- **FR-05 C2PA v2.2 Content Credentials, DDEX ERN 4.3 AI Disclosure & Signed Master PDF Reports**:
  - C2PA v2.2 sealing (`Hard Binding SHA-256` + transcode-resilient `Soft Binding` perceptual anchor + IPTC `digitalSourceType` URI + DAW/stem ingredients), 1-click live Server Ed25519 Root Authority counter-signing & verification, and batch catalogue C2PA v2.2 sealing.
  - Spec-aligned DDEX ERN 4.3 XML generator emitting `<avs:ContainsAI>` (`None` | `Partly` | `All`), `<AiContribution>` (`GenerativeAI`), and C2PA v2.2 provenance elements with strict `escapeXml()` safety.
  - Cryptographically signed Master Catalogue Provenance & Forensic Audit PDF/HTML Dossier (`SHA-256` canonical report digest + optional live Server Ed25519 counter-signature) exportable from Catalogue and Audit Trail views.
- **FR-06 Financial Ledger, AUD Valuation & Commercial Sync**: Strict finite non-negative monetary validation, formula-safe RFC-4180 CSV exports, channel-weighted Master/Publishing payout pools, controlled sync licensing with automatic `SYNC_LICENSING` posting, and AUD valuation with Gordon Growth guard and provenance risk adjustments.
- **FR-07 Enterprise Infrastructure, Cloud RBAC & Native Windows Packaging**:
  - Firebase Cloud Firestore sync + 4-tier RBAC (`OWNER`, `LABEL_ADMIN`, `ARTIST`, `AUDITOR`) with team invitations.
  - Server-side Ed25519 Signing Authority (`/api/crypto/*`), SSRF-hardened live external connector probes (ACRCloud, Cyanite, AcoustID, MusicBrainz, C2PA, S3/R2), direct browser-to-S3/R2 AWS SigV4 presigned uploads (`/api/storage/presign-upload`), and asynchronous long-form audio batch queue (`/api/jobs/audio`) with host FFmpeg/FFprobe detection.
  - Sandboxed Electron + Tauri v2 Windows desktop wrappers and PowerShell Watched-Folder auto-hashing daemon covering Audio, MIDI, Open `.dawproject`, and DAW ZIP sessions.
  - 27-test automated QA suite, All Keys & Secrets Readiness audit (`/api/keys/readiness`), and one-click SHA-256-verified Docs + Windows Portable ZIP bundle.

## 5. Non-Functional Requirements
- **Zero-Secret Client Bundle**: API keys (`GEMINI_API_KEY`, `AIM_ED25519_PRIVATE_KEY_PEM`, S3/R2 & detector secrets) remain strictly server-side in `process.env`.
- **Zero Unescaped Sinks**: Standard React bindings; `escapeHtml()` for archival PDF/HTML dossiers; `escapeXml()` for DDEX XML; `escapeCsvCell()` for CSV ledger and audit exports.
- **Offline / Portable Operation**: Local-first storage + pure TypeScript DSP/MIDI/ZIP/XML/C2PA engines run cleanly on local Windows 10/11 Node.js installations with zero native binary dependencies.
