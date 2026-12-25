/**
 * AIM VAULT — Interactive Read-Only Guide for All Required & Optional Keys
 *
 * Security invariant:
 * - Zero browser inputs for entering or storing API keys/secrets.
 * - Queries GET /api/keys/readiness which returns strictly boolean `configured` flags
 *   and non-secret runtime metadata — never exposes key values or prefixes.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Download,
  RefreshCw,
  Server,
  Cloud,
  Database,
  Lock,
  Cpu,
  Terminal,
} from 'lucide-react';
import {
  AIM_VAULT_API_KEYS_GUIDE_MD,
  PORTABLE_ENV_EXAMPLE,
} from '../services/docsBundle';

interface KeyReadinessRow {
  envVar: string;
  group: string;
  tier: 'REQUIRED_FOR_AI' | 'RECOMMENDED' | 'OPTIONAL';
  configured: boolean;
  fallbackBehavior: string;
}

interface ReadinessSnapshot {
  checkedAt: string;
  configuredCount: number;
  totalEnvVars: number;
  firebaseConfigProvisioned: boolean;
  ed25519KeySource: 'env_configured' | 'ephemeral_memory';
  ed25519KeyId: string;
  ffmpegAvailable: boolean;
  keys: KeyReadinessRow[];
}

const NODE_ED25519_GEN_CMD = `node -e "const c=require('crypto');const {privateKey,publicKey}=c.generateKeyPairSync('ed25519');console.log('AIM_ED25519_PRIVATE_KEY_PEM=\\"'+privateKey.export({type:'pkcs8',format:'pem'}).replace(/\\n/g,'\\\\\\\\n')+'\\"');console.error('\\n--- PUBLIC KEY ---\\n'+publicKey.export({type:'spki',format:'pem'}));"`;

const OPENSSL_ED25519_GEN_CMD = `openssl genpkey -algorithm ED25519 -out aim_vault_ed25519_private.pem
awk 'NF {sub(/\\r/, ""); printf "%s\\\\n",$0;}' aim_vault_ed25519_private.pem`;

const AWS_S3_IAM_POLICY_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AimVaultMasterBucketAccess",
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:HeadBucket", "s3:GetObject", "s3:PutObject"],
      "Resource": [
        "arn:aws:s3:::aim-vault-masters",
        "arn:aws:s3:::aim-vault-masters/*"
      ]
    }
  ]
}`;

const FFMPEG_INSTALL_CMDS = `# Windows (PowerShell / winget)
winget install Gyan.FFmpeg

# macOS (Homebrew)
brew install ffmpeg

# Ubuntu / Debian Linux
sudo apt update && sudo apt install -y ffmpeg`;

function downloadPlainText(content: string, filename: string, mimeType: string) {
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

export const KeysSetupGuidePanel: React.FC = () => {
  const [readiness, setReadiness] = useState<ReadinessSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchReadiness = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/keys/readiness');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ReadinessSnapshot;
      setReadiness(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach /api/keys/readiness');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReadiness();
  }, [fetchReadiness]);

  const copyText = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const isEnvConfigured = (envVar: string): boolean | null => {
    if (!readiness) return null;
    const row = readiness.keys.find(k => k.envVar === envVar);
    return row ? row.configured : null;
  };

  const renderStatusBadge = (configured: boolean | null, fallbackLabel?: string) => {
    if (configured === null) {
      return (
        <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-slate-900 border border-slate-700 text-slate-400">
          CHECKING
        </span>
      );
    }
    if (configured) {
      return (
        <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-950 border border-emerald-700 text-emerald-300 inline-flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          CONFIGURED
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-amber-950/70 border border-amber-800 text-amber-300 inline-flex items-center gap-1">
        <AlertTriangle className="w-3 h-3" />
        {fallbackLabel || 'NOT SET'}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Banner + Actions */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              Complete Guide for All Required &amp; Optional Keys (Server-Side Only)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Every secret in AIM VAULT lives exclusively in server environment variables (<code className="text-slate-200">Settings &gt; Secrets</code>, Cloud Run Secret Manager, or local <code className="text-slate-200">.env</code>). Never paste secrets into browser forms or client code.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchReadiness()}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Re-check Server Env
            </button>
            <button
              type="button"
              onClick={() =>
                downloadPlainText(
                  AIM_VAULT_API_KEYS_GUIDE_MD,
                  'API_KEYS_AND_SECRETS_GUIDE.md',
                  'text/markdown'
                )
              }
              className="px-3 py-1.5 text-xs font-mono text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              Keys Guide (.md)
            </button>
            <button
              type="button"
              onClick={() => downloadPlainText(PORTABLE_ENV_EXAMPLE, '.env.example', 'text/plain')}
              className="px-3 py-1.5 text-xs font-mono text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              .env.example
            </button>
          </div>
        </div>

        {/* Live Readiness Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono tabular-nums pt-2 border-t border-slate-800/80">
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase">Server Env Vars Set</div>
            <div className="text-sm font-bold text-emerald-400 mt-0.5">
              {readiness ? `${readiness.configuredCount} / ${readiness.totalEnvVars}` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase">Firebase Cloud RBAC</div>
            <div className="text-sm font-bold text-sky-400 mt-0.5">
              {readiness?.firebaseConfigProvisioned ? 'Auto-Provisioned' : 'Not Provisioned'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase">Ed25519 Root Key</div>
            <div className="text-sm font-bold text-slate-200 mt-0.5">
              {readiness
                ? readiness.ed25519KeySource === 'env_configured'
                  ? 'Persistent Env PEM'
                  : 'Ephemeral Memory'
                : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div className="text-[10px] text-slate-500 uppercase">Host FFmpeg / FFprobe</div>
            <div className={`text-sm font-bold mt-0.5 ${readiness?.ffmpegAvailable ? 'text-emerald-400' : 'text-amber-300'}`}>
              {readiness ? (readiness.ffmpegAvailable ? 'Installed on Host' : 'Not on PATH') : '—'}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800 text-xs font-mono text-rose-200">
            Readiness probe error: {error}
          </div>
        )}
      </div>

      {/* Live Master Environment Variable Checklist */}
      {readiness && (
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
              Live Server Environment Matrix (Read-Only Boolean Check)
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              Verified {new Date(readiness.checkedAt).toLocaleTimeString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Variable</th>
                  <th className="px-4 py-2.5">Service</th>
                  <th className="px-4 py-2.5">Tier</th>
                  <th className="px-4 py-2.5">Live Status</th>
                  <th className="px-4 py-2.5">Behavior When Unset</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {readiness.keys.map(row => (
                  <tr key={row.envVar} className="hover:bg-slate-900/40">
                    <td className="px-4 py-2.5 text-sky-300 font-semibold">{row.envVar}</td>
                    <td className="px-4 py-2.5 text-slate-300 font-sans">{row.group}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] border ${
                          row.tier === 'REQUIRED_FOR_AI'
                            ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                            : row.tier === 'RECOMMENDED'
                            ? 'bg-sky-950/60 border-sky-800 text-sky-300'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {row.tier.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{renderStatusBadge(row.configured)}</td>
                    <td className="px-4 py-2.5 text-slate-400 font-sans text-[11px]">
                      {row.fallbackBehavior}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Step-by-Step Setup Guides Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. GEMINI_API_KEY & Runtime */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-400" />
              1. Core AI &amp; Runtime Keys
            </h3>
            {renderStatusBadge(isEnvConfigured('GEMINI_API_KEY'))}
          </div>
          <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
            <p>
              Powers server-side Gemini multimodal forensic 4-stem calibration and cross-spectral mastering remediation (<code className="text-sky-300">POST /api/audio/*</code>).
            </p>
            <ol className="list-decimal list-inside space-y-1 text-slate-400 text-[11px]">
              <li>
                Open <span className="text-sky-300 font-mono">https://aistudio.google.com/apikey</span> and click <strong>Create API key</strong>.
              </li>
              <li>
                <strong>In AI Studio / Cloud Run:</strong> Add <code className="text-slate-200">GEMINI_API_KEY</code> under <strong>Settings &gt; Secrets</strong>.
              </li>
              <li>
                <strong>On Windows Portable / Local:</strong> Copy <code className="text-slate-200">.env.example</code> to <code className="text-slate-200">.env</code> and set <code className="text-slate-200">GEMINI_API_KEY</code> and <code className="text-slate-200">APP_URL</code>.
              </li>
            </ol>
          </div>
        </div>

        {/* 2. Ed25519 Persistent Root Signing Key */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <Lock className="w-4 h-4 text-sky-400" />
              2. Ed25519 Root Authority Key
            </h3>
            {renderStatusBadge(
              isEnvConfigured('AIM_ED25519_PRIVATE_KEY_PEM'),
              'EPHEMERAL ACTIVE'
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Optional in dev (server auto-generates an ephemeral Ed25519 key per boot). For permanent production C2PA &amp; Certificate continuity across restarts, generate one PKCS#8 key and set <code className="text-sky-300">AIM_ED25519_PRIVATE_KEY_PEM</code>:
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>Node.js One-Liner (Windows PowerShell, macOS &amp; Linux)</span>
              <button
                type="button"
                onClick={() => copyText(NODE_ED25519_GEN_CMD, 'node_ed25519')}
                className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
              >
                {copiedId === 'node_ed25519' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                Copy
              </button>
            </div>
            <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-emerald-300 overflow-x-auto">
              {NODE_ED25519_GEN_CMD}
            </pre>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>OpenSSL Alternative (macOS / Linux / Git Bash)</span>
              <button
                type="button"
                onClick={() => copyText(OPENSSL_ED25519_GEN_CMD, 'openssl_ed25519')}
                className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
              >
                {copiedId === 'openssl_ed25519' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                Copy
              </button>
            </div>
            <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 overflow-x-auto">
              {OPENSSL_ED25519_GEN_CMD}
            </pre>
          </div>
        </div>

        {/* 3. Live External Forensic Connectors */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              3. External Forensic Connectors (Optional)
            </h3>
          </div>
          <div className="space-y-3 text-[11px] text-slate-300">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-100">ACRCloud (HMAC-SHA1)</span>
                {renderStatusBadge(
                  Boolean(
                    isEnvConfigured('ACRCLOUD_HOST') &&
                      isEnvConfigured('ACRCLOUD_ACCESS_KEY') &&
                      isEnvConfigured('ACRCLOUD_ACCESS_SECRET')
                  )
                )}
              </div>
              <p className="text-slate-400">
                Create a project at <span className="font-mono text-sky-300">console.acrcloud.com</span> → Audio Recognition. Set <code className="text-slate-200">ACRCLOUD_HOST</code> (hostname only, e.g. <code className="text-slate-200">identify-us-west-2.acrcloud.com</code>), <code className="text-slate-200">ACRCLOUD_ACCESS_KEY</code>, and <code className="text-slate-200">ACRCLOUD_ACCESS_SECRET</code>.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-100">Cyanite AI (GraphQL Bearer)</span>
                {renderStatusBadge(isEnvConfigured('CYANITE_API_KEY'))}
              </div>
              <p className="text-slate-400">
                Open <span className="font-mono text-sky-300">app.cyanite.ai</span> → Integrations → API Access Tokens → Generate Token → set <code className="text-slate-200">CYANITE_API_KEY</code>.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-100">AcoustID / Chromaprint</span>
                {renderStatusBadge(isEnvConfigured('ACOUSTID_API_KEY'))}
              </div>
              <p className="text-slate-400">
                Register free at <span className="font-mono text-sky-300">acoustid.org/new-application</span> → copy Application API Key → set <code className="text-slate-200">ACOUSTID_API_KEY</code>.
              </p>
            </div>
          </div>
        </div>

        {/* 4. S3 / Cloudflare R2 Object Storage */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              4. S3 / Cloudflare R2 Storage (AWS SigV4)
            </h3>
            {renderStatusBadge(
              Boolean(
                isEnvConfigured('S3_ENDPOINT') &&
                  isEnvConfigured('S3_BUCKET') &&
                  isEnvConfigured('S3_REGION') &&
                  isEnvConfigured('S3_ACCESS_KEY_ID') &&
                  isEnvConfigured('S3_SECRET_ACCESS_KEY')
              )
            )}
          </div>
          <div className="text-[11px] text-slate-400 space-y-2 leading-relaxed">
            <p>
              <strong className="text-slate-200">Cloudflare R2 (Recommended — Zero Egress):</strong> Create a bucket &amp; API Token (Object Read &amp; Write). Use <code className="text-sky-300">S3_ENDPOINT=https://&lt;ACCOUNT_ID&gt;.r2.cloudflarestorage.com</code> and <code className="text-sky-300">S3_REGION=auto</code>.
            </p>
            <p>
              <strong className="text-slate-200">AWS S3 (Sydney AUD Example):</strong> Enable Block Public Access + Versioning (or Object Lock WORM), set <code className="text-sky-300">S3_ENDPOINT=https://s3.ap-southeast-2.amazonaws.com</code>, <code className="text-sky-300">S3_REGION=ap-southeast-2</code>, and attach this least-privilege IAM policy:
            </p>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>Least-Privilege AWS S3 IAM Policy (JSON)</span>
            <button
              type="button"
              onClick={() => copyText(AWS_S3_IAM_POLICY_JSON, 'iam_policy')}
              className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              {copiedId === 'iam_policy' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              Copy JSON
            </button>
          </div>
          <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 overflow-x-auto max-h-44">
            {AWS_S3_IAM_POLICY_JSON}
          </pre>
        </div>

        {/* 5. Firebase Cloud RBAC */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-400" />
              5. Firebase Cloud Sync &amp; RBAC
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-950 border border-emerald-700 text-emerald-300">
              {readiness?.firebaseConfigProvisioned ? 'AUTO-PROVISIONED' : 'OPTIONAL'}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 space-y-2 leading-relaxed">
            <p>
              Already provisioned via <code className="text-slate-200">firebase-applet-config.json</code> and protected server-side by Eight-Pillar <code className="text-slate-200">firestore.rules</code> + Google Sign-In. No extra key is needed inside AI Studio.
            </p>
            <p>
              <strong className="text-slate-200">Self-Hosting / Windows Desktop Checklist:</strong> In Firebase Console → Authentication → Settings → <em>Authorized domains</em>, add <code className="text-sky-300">localhost</code> and your custom domain, keep Google Sign-In enabled, and deploy <code className="text-slate-200">firestore.rules</code>.
            </p>
          </div>
        </div>

        {/* 6. Zero-Key Services & Local FFmpeg */}
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-mono font-bold text-slate-100 uppercase flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" />
              6. Zero-Key Services &amp; Host FFmpeg
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-950 border border-emerald-700 text-emerald-300">
              NO KEY NEEDED
            </span>
          </div>
          <ul className="list-disc list-inside text-[11px] text-slate-400 space-y-1">
            <li><strong className="text-slate-200">MusicBrainz API:</strong> Live public recording search via compliant User-Agent.</li>
            <li><strong className="text-slate-200">Local DSP &amp; Web Crypto:</strong> BS.1770 LUFS, 4-Stem, 6-Bus Isolation &amp; SHA-256 run 100% offline.</li>
            <li><strong className="text-slate-200">Windows Watched-Folder Daemon:</strong> Uses built-in PowerShell <code className="text-slate-200">Get-FileHash</code>.</li>
          </ul>
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1">
            <span>Optional Host FFmpeg / FFprobe Install</span>
            <button
              type="button"
              onClick={() => copyText(FFMPEG_INSTALL_CMDS, 'ffmpeg_cmds')}
              className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              {copiedId === 'ffmpeg_cmds' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              Copy
            </button>
          </div>
          <pre className="p-2.5 bg-slate-950 border border-slate-800 rounded text-[10px] font-mono text-slate-300 overflow-x-auto">
            {FFMPEG_INSTALL_CMDS}
          </pre>
        </div>
      </div>

      {/* Copyable .env Template */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-mono font-bold text-slate-100 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            Ready-to-Use .env Template (Zero Secrets Included)
          </div>
          <button
            type="button"
            onClick={() => copyText(PORTABLE_ENV_EXAMPLE, 'env_template')}
            className="px-3 py-1 text-xs font-mono text-sky-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded inline-flex items-center gap-1.5"
          >
            {copiedId === 'env_template' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy .env Template
              </>
            )}
          </button>
        </div>
        <pre className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono text-slate-300 overflow-x-auto max-h-64">
          {PORTABLE_ENV_EXAMPLE}
        </pre>
      </div>
    </div>
  );
};
