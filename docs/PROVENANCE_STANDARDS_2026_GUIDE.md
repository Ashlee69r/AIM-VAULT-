# AIM VAULT — 2025/2026 Music Provenance Standards Guide
Version: 1.4.0 | Standards: Open .dawproject · C2PA v2.2 Audio · IPTC digitalSourceType · DDEX ERN 4.3 · Ed25519

## 1. Open `.dawproject` Interchange Standard
AIM VAULT natively ingests and inspects Open `.dawproject` ZIP+XML archives used by Bitwig Studio, PreSonus Studio One, Steinberg Cubase, and VST Live:
- **XXE-Safe Pure-TS XML Extraction**: Strips DOCTYPE/entity declarations before parsing `project.xml` and `metadata.xml`.
- **Session Topology**: Extracts host DAW name & version, tempo (BPM), time signature, track/channel roles, mute/solo flags, and complete plugin chains (`Vst3Plugin`, `Vst2Plugin`, `AuPlugin`, `ClapPlugin`, `Equalizer`, `Compressor`, `Limiter`, `BuiltIn`).
- **Interactive Piano Roll Playback**: Decodes embedded XML `<Notes>` blocks directly into the Song Detail Waveform & MIDI Roll Inspector with live Web Audio polyphonic synth playback, even when no `.mid` sidecar exists.
- **Cryptographic Sealing**: Every archive entry is hashed individually and combined into a canonical Merkle `manifestSha256` alongside the full-file SHA-256 digest.

## 2. C2PA v2.2 Audio Content Credentials (Hard + Soft Bindings)
Streaming platforms routinely re-encode masters to AAC/Opus/MP3, stripping container metadata. AIM VAULT seals every asset with dual C2PA v2.2 bindings:
- **Hard Binding (`c2pa.hash.data`)**: Bit-exact SHA-256 digest locked to the canonical master WAV, MIDI, or DAW project archive.
- **Soft Binding (`c2pa.soft-binding`)**: Transcode-resilient perceptual/fingerprint anchor (`c2pa.soft-binding.chromaprint` or `aim.audio.perceptual.v1`) plus a deterministic registry lookup URI so provenance survives lossy re-encoding.
- **IPTC `digitalSourceType` Classification**:
  - `humanCapture` — Live / studio audio recording with zero generative AI.
  - `digitalCreation` — Human DAW / MIDI / `.dawproject` production with zero generative AI.
  - `compositeWithTrainedAlgorithmicMedia` — Hybrid human + AI stems or assistive generation.
  - `trainedAlgorithmicMedia` — Full generative AI audio (human contribution <= 5%).
- **Live Server Ed25519 Counter-Signing**: Click **Counter-Sign Ed25519** in Song Detail TAB 6 (or **Seal All C2PA v2.2** in Certificates) to attach a 64-byte Node.js Ed25519 Root Authority signature with SPKI key fingerprint and live cryptographic verification.

## 3. DDEX ERN 4.3 AI Disclosure (`avs:ContainsAI` & `AiContribution`)
Release Readiness exports strict XML-escaped DDEX ERN 4.3 `NewReleaseMessage` payloads containing:
- `<avs:ContainsAI>`: Standardized Allowed Value Set (`None` | `Partly` | `All`) derived automatically from declared tools, native DAW heuristics, and per-stem provenance classifications.
- `<AiContribution>`: Emitted whenever `ContainsAI` is `Partly` or `All`, declaring `<ContributorRole>GenerativeAI</ContributorRole>`, `<AiSystemName>`, and `<HumanContributionPercentage>`.
- `<ProvenanceC2paManifest specVersion="2.2">`, `<C2paDigitalSourceType>`, `<C2paSoftBindingFingerprint>`, and `<DawProjectProvenance>` when a DAW session archive is bound.

## 4. Cryptographically Signed Master Catalogue Provenance PDF Dossier
Available from both **Catalogue** and **Audit Trail** views:
- Compiles every work's active file SHA-256, MIDI/DAW/`.dawproject` topology, C2PA v2.2 Hard+Soft bindings, DDEX `avs:ContainsAI`, active certificate tier, AI conflict flags, and the verified parent-linked Audit Ledger.
- Seals the entire snapshot with a canonical 64-char `reportSha256` digest and automatically requests a live Server Ed25519 counter-signature (`entityType: MASTER_PROVENANCE_REPORT`), falling back gracefully to SHA-256 when offline.
- Prints directly to PDF via a sandboxed hidden iframe (zero `window.open` popups) or downloads as a standalone XSS-escaped archival HTML legal dossier.
