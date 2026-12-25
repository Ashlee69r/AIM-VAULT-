# AIM VAULT — Complete API Keys, Secrets & Environment Setup Guide (v1.2)

> **Security Rule (Zero-Secret Client Bundle):** Never paste private API keys into browser forms, client-side `VITE_*` variables, or public Git repositories. Every secret below is read exclusively on the Node.js server via `process.env` (AI Studio **Settings -> Secrets**, Cloud Run Secret Manager, or local `.env`).

## 1. Master Key & Environment Matrix

| Variable / File | Service | Tier | Fallback When Unset | Source |
| :--- | :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Google Gemini AI (4-Stem Forensics & Mastering Advisor) | Required for AI | Local DSP, Hashing, Audio Lab & Valuation work offline | https://aistudio.google.com/apikey |
| `APP_URL` | Public Host URL | Recommended | Defaults to `http://localhost:3000` | Cloud Run / Host URL |
| `PORT` | Express HTTP Port | Optional | Defaults to `3000` | Host runtime |
| `AIM_ED25519_PRIVATE_KEY_PEM` | Persistent Ed25519 Root C2PA & Certificate Key | Recommended (Prod) | Auto-generates ephemeral in-memory Ed25519 keypair per boot | Local `node` or `openssl` command |
| `ACRCLOUD_HOST`, `ACRCLOUD_ACCESS_KEY`, `ACRCLOUD_ACCESS_SECRET` | ACRCloud AI Audio & Fingerprint Detector | Optional | Reports `CREDENTIALS_REQUIRED` | https://console.acrcloud.com |
| `CYANITE_API_KEY` | Cyanite AI Voice & Acoustic GraphQL | Optional | Reports `CREDENTIALS_REQUIRED` | https://app.cyanite.ai |
| `ACOUSTID_API_KEY` | AcoustID / Chromaprint Fingerprint Engine | Optional | Reports `CREDENTIALS_REQUIRED` | https://acoustid.org/new-application |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | AWS S3 / Cloudflare R2 Master Archive (SigV4) | Optional | Local IndexedDB & ZIP Vault Archive remains active | AWS IAM or Cloudflare R2 Tokens |
| `firebase-applet-config.json` | Firebase Cloud Sync & Multi-User RBAC | Auto-Provisioned | Local-first vault works without cloud sign-in | Provisioned automatically in AI Studio |

## 2. Core AI Key (`GEMINI_API_KEY`)
1. Open https://aistudio.google.com/apikey and click **Create API key**.
2. In AI Studio: add `GEMINI_API_KEY` under **Settings -> Secrets**.
3. On Windows Portable / Self-Hosted: copy `.env.example` to `.env` and set `GEMINI_API_KEY=your_key`.

## 3. Persistent Ed25519 Root Signing Key (`AIM_ED25519_PRIVATE_KEY_PEM`)
Generate a single-line `\n`-escaped PKCS#8 Ed25519 private key (works identically on Windows PowerShell, macOS & Linux):
```bash
node -e "const c=require('crypto');const {privateKey,publicKey}=c.generateKeyPairSync('ed25519');console.log('AIM_ED25519_PRIVATE_KEY_PEM=\"'+privateKey.export({type:'pkcs8',format:'pem'}).replace(/\n/g,'\\\\n')+'\"');console.error('\n--- PUBLIC KEY ---\n'+publicKey.export({type:'spki',format:'pem'}));"
```
Or with OpenSSL:
```bash
openssl genpkey -algorithm ED25519 -out aim_vault_ed25519_private.pem
awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' aim_vault_ed25519_private.pem
```

## 4. Live External Forensic Connectors (Optional)
- **ACRCloud**: Console -> Audio & Video Recognition -> Create Project -> set `ACRCLOUD_HOST` (hostname only, e.g. `identify-us-west-2.acrcloud.com`), `ACRCLOUD_ACCESS_KEY`, `ACRCLOUD_ACCESS_SECRET`.
- **Cyanite**: https://app.cyanite.ai -> Integrations -> API Access Tokens -> set `CYANITE_API_KEY`.
- **AcoustID**: https://acoustid.org/new-application -> Register App (free) -> set `ACOUSTID_API_KEY`.

## 5. Immutable Master Archive Storage — AWS S3 / Cloudflare R2 (Optional)
- **Cloudflare R2 (Zero Egress)**: Create bucket -> Create R2 API Token (Object Read & Write) -> `S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
- **AWS S3**: Enable Block Public Access + Versioning (optional Object Lock WORM) -> Least-privilege IAM policy allowing `s3:ListBucket`, `s3:HeadBucket`, `s3:GetObject`, `s3:PutObject` on bucket ARN -> `S3_ENDPOINT=https://s3.ap-southeast-2.amazonaws.com`, `S3_REGION=ap-southeast-2`.

## 6. Firebase Cloud RBAC & Zero-Key Services
- **Firebase Cloud Sync**: Auto-provisioned via `firebase-applet-config.json` (public web project config; security enforced server-side by `firestore.rules` + Google Sign-In). For self-hosting, add your domain under Firebase Auth -> Authorized Domains and deploy `firestore.rules`.
- **Zero-Key Services**: MusicBrainz public API, browser Web Audio DSP / 6-Bus Isolation / Web Crypto SHA-256, PowerShell Watched-Folder daemon, and Host FFmpeg/FFprobe (`winget install Gyan.FFmpeg` / `brew install ffmpeg` / `sudo apt install ffmpeg`).

## 7. Live Verification
Query `GET /api/keys/readiness` or open **Phase 2 Hub -> 5. All Keys & Secrets Guide** to verify live boolean configured status for every variable (never exposes secret values).
