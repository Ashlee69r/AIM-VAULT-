# AIM VAULT — Developer Guide & Technical Specification (v1.4.0)

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 (strict zero-`as any`, zero raw HTML injection).
- **Backend Proxy (`server.ts`)**: Express 4 serving Vite dev middlewares in development or built `dist/` in production on Port 3000. Enforces `trust proxy`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cache-Control: no-store` on `/api/*`, and sliding-window rate limiting (20 req/min per IP).
- **Pure-TypeScript Core Services (`src/services/`)**:
  - `audioAnalysis.ts`: RIFF/BWF 16/24/32-bit PCM & 32-bit Float WAV decoder, ITU-R BS.1770-4 K-weighted LUFS, 4x Catmull-Rom True Peak, 2048-pt FFT 7-band profiler, and reference-counted Blob URL registry.
  - `projectForensics.ts`: SMF Type 0/1/2 multi-track MIDI parser (PPQN & SMPTE 24/25/29.97/30 fps), hardened ZIP/ZIP64 raw DAW project analyzer (path-traversal rejection, Merkle hashing), Open `.dawproject` XXE-safe XML parser (host DAW, tracks, VST3/VST2/AU/CLAP/Built-In plugins, embedded `<Notes>` timeline), and synthetic sample generators.
  - `provenanceStandards.ts`: C2PA v2.2 Audio Content Credentials builder (Hard Binding SHA-256 + Soft Binding perceptual/Chromaprint anchor + IPTC `digitalSourceType`), and spec-aligned DDEX ERN 4.3 XML generator (`avs:ContainsAI`, `AiContribution`, C2PA v2.2 linkage).
  - `pdfReportExport.ts`: Hidden-iframe Print-to-PDF & standalone archival HTML generator (strict `escapeHtml()`) for Certificates (with C2PA v2.2 + Ed25519), AUD Valuations, and Cryptographically Signed Master Catalogue Provenance & Forensic Audit Reports.
  - `stemSeparator.ts`: AI-calibrated 4-stem STFT HPSS + Mid-Side Wiener separator with null-test energy conservation proof.
  - `stemForensicIsolation.ts`: 6-bus STFT forensic isolator (Vocals, Drums, Bass, Harmonics, Pure L−R Side/Ambience, 12–22 kHz Ultra-High), 64×104 log-frequency spectrogram, stereo Lissajous goniometer, 6×6 cross-stem bleed matrix, and SHA-256-signed isolation dossier builder.
  - `spectralDiff.ts`: 1024-pt Hann cross-spectral diff comparator, coherence & phase-cancellation estimator, sub-ms cross-correlation delay lag detector, and signed diff report builder.
  - `crypto.ts`: Web Crypto SHA-256 with pure-JS 64-bit big-endian fallback, parent-chained audit log verification, certificate signing, `escapeXml()`, and `escapeCsvCell()`.
  - `zipExport.ts` & `docsBundle.ts`: Zero-dependency PKZIP STORE archive builder with IEEE 802.3 CRC-32 and SHA-256 file manifests.
  - `store.ts`: Local-first append-only vault store, batch C2PA v2.2 upgrader, Ed25519 receipt binder, backup archive signer/verifier, channel-weighted royalty calculator, and 27-test automated QA suite.

## 2. Express Backend API Reference
### `GET /api/health`
Returns server readiness, v1.4 capability manifest (C2PA v2.2, DDEX ERN 4.3, Open `.dawproject`, Signed Master PDF), Ed25519 key metadata, live connector counts, and host FFmpeg status.

### `GET /api/keys/readiness`
Read-only boolean readiness audit for every server environment variable (never exposes secret values, lengths, or prefixes).

### `GET /api/crypto/public-key`, `POST /api/crypto/sign`, `POST /api/crypto/verify`
Real Node.js `node:crypto` Ed25519 Root Authority routes supporting `C2PA_MANIFEST`, `AIM_CERTIFICATE`, `AUDIO_BATCH_JOB`, and `MASTER_PROVENANCE_REPORT` canonical JSON signing and tamper verification.

### `POST /api/audio/separate-forensics`
Multimodal Gemini forensic calibration for 4-stem STFT/HPSS separation. Enforces allowlisted audio MIME types, strict base64 validation, 4 MB decoded audio cap (`HTTP 413`), 6 MB JSON body limit, control-character stripping, and 20 req/min per-IP rate limit.

### `POST /api/audio/spectral-diff-advise`
Server-side Gemini Mastering & Derivative Phase Remediation Advisor. Validates bounded `stems` array (`1..8`), clamped numeric DSP metrics, and sanitized text fields.

### `GET /api/connectors/status`, `POST /api/connectors/:providerId/probe`, `POST /api/storage/presign-upload`, `GET|POST /api/jobs/audio`
SSRF-hardened external probes (ACRCloud, Cyanite, AcoustID, MusicBrainz, C2PA, S3/R2), direct browser-to-S3/R2 AWS SigV4 presigned uploads, and 2-worker asynchronous long-form audio batch queue with host FFprobe support.

## 3. Audio DSP, MIDI Timing & Forensic Mathematics
### ITU-R BS.1770-4 K-Weighting Loudness
```
Stage 1: High-shelf pre-filter (+4.0 dB @ 1.5 kHz)
Stage 2: High-pass RLB filter (-3 dB @ 38 Hz)
LUFS = -0.691 + 10 * log10( sum_i( mean_square(y_k) ) )
```

### 4x Oversampled True Peak
```
TruePeak_dBTP = 20 * log10( max( abs( y_4x[n] ) ) )
Broadcast / Streaming Safe Ceiling: <= -1.0 dBTP
```

### SMF MIDI Timing (PPQN & SMPTE 24/25/29.97/30 fps)
```
PPQN mode (bit 15 == 0):   dt_sec = (deltaTicks / ppqn) * (usPerQuarter / 1e6)
SMPTE mode (bit 15 == 1):  fps = (rawFps == 29 ? 29.97 : rawFps)
                           dt_sec = deltaTicks / (fps * ticksPerFrame)
```

### 6-Bus Multi-Stem Forensic Isolation (STFT-1024, 75% OLA)
```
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
```

### Cross-Spectral Diff & Phase Cancellation
```
Cross-Spectrum:     S_AB(f,t) = A(f,t) * conj(B(f,t))
Phase Delta:        DeltaPhi  = atan2(Im(S_AB), Re(S_AB))
Coherence:          C_AB(f)   = |sum S_AB| / sqrt(sum |A|^2 * sum |B|^2)
Cancellation Risk:  R_cancel  = clamp((1 - cos(DeltaPhi)) * 0.5 * min(|A|,|B|)/max(|A|,|B|), 0, 1)
```

## 4. Running Automated Verification Locally
```bash
npm install
npm run lint     # Strict TypeScript check (tsc --noEmit)
npm run build    # Vite production bundle
npx tsx -e "import { aimVaultStore } from './src/services/store.ts'; async function main() { const r = await aimVaultStore.runAutomatedTests(); console.log(r.filter(x => x.passed).length + '/' + r.length + ' passed'); } main();"
```
