/**
 * AIM VAULT — Phase 2 Enterprise Infrastructure, Live Connectors, Ed25519 Root Authority,
 * Server-Side Long-Form Audio Queue & Native Windows Desktop Hub
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  Server,
  RefreshCw,
  CheckCircle2,
  Activity,
  ShieldCheck,
  AlertTriangle,
  KeyRound,
  Cpu,
  Monitor,
  Play,
  XCircle,
  Download,
  Lock,
  CloudUpload,
  Upload,
} from 'lucide-react';
import { aimVaultStore } from '../services/store';
import { calculateSha256 } from '../services/crypto';
import { Song } from '../types/aim';
import { buildCompleteDocsAndWindowsPortableZip } from '../services/docsBundle';
import { triggerZipDownload } from '../services/zipExport';
import {
  bootstrapCloudUserAndVault,
  saveCryptoAttestationToCloud,
} from '../services/cloudVault';
import { KeysSetupGuidePanel } from './KeysSetupGuidePanel';

type HubTab = 'connectors' | 'ed25519' | 'audio_queue' | 'windows_desktop' | 'keys_guide';

interface LiveBackendHealth {
  status: 'checking' | 'online' | 'error';
  httpStatus?: number;
  latencyMs?: number;
  geminiConfigured?: boolean;
  nosniffHeader?: boolean;
  ed25519KeyId?: string;
  ed25519KeySource?: string;
  ffmpegAvailable?: boolean;
  liveConnectorsReadyCount?: number;
  totalConnectorsCount?: number;
  error?: string;
}

interface ServerConnectorStatus {
  providerId: string;
  name: string;
  category: string;
  mode: 'LIVE_READY' | 'CREDENTIALS_REQUIRED';
  configuredEnvVars: string[];
  missingEnvVars: string[];
  endpointHost: string;
}

interface ProbeResponse {
  providerId: string;
  ok: boolean;
  mode: 'LIVE_PROBE' | 'CREDENTIALS_REQUIRED';
  httpStatus?: number;
  latencyMs: number;
  message: string;
  missingEnvVars?: string[];
  checkedAt: string;
}

interface Ed25519KeyInfo {
  algorithm: 'Ed25519';
  keyId: string;
  keyFingerprint: string;
  keySource: 'env_configured' | 'ephemeral_memory';
  publicKeyPem: string;
  issuerCommonName: string;
  createdAt: string;
}

interface Ed25519Receipt {
  attestationId: string;
  entityType: 'C2PA_MANIFEST' | 'AIM_CERTIFICATE' | 'AUDIO_BATCH_JOB';
  entityId: string;
  algorithm: 'Ed25519';
  keyId: string;
  keyFingerprint: string;
  payloadSha256: string;
  signatureBase64: string;
  c2paClaimUrn: string;
  signedAt: string;
  publicKeyPem: string;
}

interface ServerAudioJob {
  jobId: string;
  albumOrBatchTitle: string;
  artist: string;
  pipelineMode: 'FORENSIC_MASTER_AUDIT' | '4STEM_BATCH_PREP' | 'LONGFORM_ALBUM_SEAL';
  stage: string;
  progressPercent: number;
  createdAt: string;
  completedAt?: string;
  totalDeclaredBytes: number;
  trackCount: number;
  tracks: Array<{
    filename: string;
    sizeBytes: number;
    sha256: string;
    format: string;
    sampleRateHz: number;
    bitDepth: number;
    estimatedLufs: number;
    truePeakDb: number;
    complianceStatus: string;
  }>;
  ed25519Receipt?: Ed25519Receipt;
  workerEngine: string;
  error?: string;
}

interface ProviderConnectorHubProps {
  firebaseUser?: User | null;
}

export const ProviderConnectorHub: React.FC<ProviderConnectorHubProps> = ({ firebaseUser }) => {
  const [activeTab, setActiveTab] = useState<HubTab>('connectors');
  const [songs, setSongs] = useState<Song[]>(() => [...aimVaultStore.getSongs()]);
  const [backendHealth, setBackendHealth] = useState<LiveBackendHealth>({ status: 'checking' });

  // Tab 1: Live External Connectors & Direct S3/R2 Presigned Upload
  const [connectors, setConnectors] = useState<ServerConnectorStatus[]>([]);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, ProbeResponse>>({});
  const [s3UploadBusy, setS3UploadBusy] = useState(false);
  const [s3UploadResult, setS3UploadResult] = useState<{
    ok: boolean;
    message: string;
    objectKey?: string;
    sha256?: string;
    mode?: string;
  } | null>(null);
  const s3FileInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 2: Real Ed25519 Signing Authority
  const [publicKeyInfo, setPublicKeyInfo] = useState<Ed25519KeyInfo | null>(null);
  const [selectedSongId, setSelectedSongId] = useState<string>(() => aimVaultStore.getSongs()[0]?.songId || '');
  const [signingEntityType, setSigningEntityType] = useState<'C2PA_MANIFEST' | 'AIM_CERTIFICATE'>('C2PA_MANIFEST');
  const [latestReceipt, setLatestReceipt] = useState<Ed25519Receipt | null>(null);
  const [signedPayloadSnapshot, setSignedPayloadSnapshot] = useState<Record<string, unknown> | null>(null);
  const [verifyOutcome, setVerifyOutcome] = useState<{ valid: boolean; message: string } | null>(null);
  const [cryptoBusy, setCryptoBusy] = useState(false);
  const [cloudAnchorNotice, setCloudAnchorNotice] = useState<string | null>(null);

  // Tab 3: Server-Side Long-Form Audio Queue
  const [jobs, setJobs] = useState<ServerAudioJob[]>([]);
  const [ffmpegInfo, setFfmpegInfo] = useState<{ available: boolean; version: string | null }>({
    available: false,
    version: null,
  });
  const [batchTitle, setBatchTitle] = useState('Solitude Eclipse — 24-bit/96kHz Deluxe Album Masters');
  const [batchArtist, setBatchArtist] = useState('Kaelen Vance');
  const [batchMode, setBatchMode] = useState<ServerAudioJob['pipelineMode']>('LONGFORM_ALBUM_SEAL');
  const [queueBusy, setQueueBusy] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const realBatchFileInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 4: Windows Desktop Kit Download
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipNotice, setZipNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const probeLiveBackend = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBackendHealth(prev => ({ ...prev, status: 'checking', error: undefined }));
    const t0 = performance.now();
    try {
      const [healthRes, connRes, keyRes, jobsRes] = await Promise.all([
        fetch('/api/health', { signal: controller.signal }),
        fetch('/api/connectors/status', { signal: controller.signal }),
        fetch('/api/crypto/public-key', { signal: controller.signal }),
        fetch('/api/jobs/audio', { signal: controller.signal }),
      ]);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const nosniffHeader = healthRes.headers.get('x-content-type-options') === 'nosniff';
      const healthData = await healthRes.json().catch(() => ({}));
      const connData = await connRes.json().catch(() => ({}));
      const keyData = await keyRes.json().catch(() => null);
      const jobsData = await jobsRes.json().catch(() => ({}));

      if (controller.signal.aborted) return;

      setBackendHealth({
        status: healthRes.ok ? 'online' : 'error',
        httpStatus: healthRes.status,
        latencyMs,
        geminiConfigured: Boolean(healthData?.geminiConfigured),
        nosniffHeader,
        ed25519KeyId: healthData?.ed25519KeyId,
        ed25519KeySource: healthData?.ed25519KeySource,
        ffmpegAvailable: Boolean(healthData?.ffmpegAvailable),
        liveConnectorsReadyCount: healthData?.liveConnectorsReadyCount,
        totalConnectorsCount: healthData?.totalConnectorsCount,
        error: healthRes.ok ? undefined : `Unexpected HTTP ${healthRes.status}`,
      });
      if (Array.isArray(connData?.connectors)) setConnectors(connData.connectors);
      if (keyData?.publicKeyPem) setPublicKeyInfo(keyData as Ed25519KeyInfo);
      if (Array.isArray(jobsData?.jobs)) setJobs(jobsData.jobs);
      setFfmpegInfo({
        available: Boolean(jobsData?.ffmpegAvailable),
        version: jobsData?.ffmpegVersion || null,
      });
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setBackendHealth({
        status: 'error',
        latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        error: err instanceof Error ? err.message : 'Unable to reach /api/health',
      });
    }
  }, []);

  useEffect(() => {
    const unsub = aimVaultStore.subscribe(() => setSongs([...aimVaultStore.getSongs()]));
    void probeLiveBackend();
    return () => {
      unsub();
      abortRef.current?.abort();
    };
  }, [probeLiveBackend]);

  // Poll active audio jobs while any job is in-flight
  useEffect(() => {
    const hasInFlight = jobs.some(
      j => j.stage === 'QUEUED' || j.stage === 'PROBING' || j.stage === 'DSP_ANALYZING' || j.stage === 'ED25519_SIGNING'
    );
    if (!hasInFlight) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/jobs/audio');
        const data = await res.json();
        if (Array.isArray(data?.jobs)) setJobs(data.jobs);
      } catch {
        // Ignore transient poll error
      }
    }, 350);
    return () => window.clearInterval(timer);
  }, [jobs]);

  const handleLiveConnectorProbe = async (providerId: string) => {
    setProbingId(providerId);
    try {
      const res = await fetch(`/api/connectors/${encodeURIComponent(providerId)}/probe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: songs[0]?.title || 'Solitude Eclipse' }),
      });
      const data = (await res.json()) as ProbeResponse;
      setProbeResults(prev => ({ ...prev, [providerId]: data }));
    } catch (err: unknown) {
      setProbeResults(prev => ({
        ...prev,
        [providerId]: {
          providerId,
          ok: false,
          mode: 'LIVE_PROBE',
          latencyMs: 0,
          message: err instanceof Error ? err.message : 'Probe request failed.',
          checkedAt: new Date().toISOString(),
        },
      }));
    } finally {
      setProbingId(null);
    }
  };

  const handleDirectS3MasterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setS3UploadBusy(true);
    setS3UploadResult(null);
    try {
      const buf = await file.arrayBuffer();
      const sha256 = await calculateSha256(buf);
      const presignRes = await fetch('/api/storage/presign-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          sha256,
          songId: selectedSongId || 'vault_general',
          expiresInSeconds: 300,
        }),
      });
      const presign = (await presignRes.json()) as {
        configured?: boolean;
        mode?: string;
        message?: string;
        error?: string;
        objectKey?: string;
        uploadUrl?: string;
        requiredHeaders?: Record<string, string>;
      };

      if (!presign.configured || !presign.uploadUrl) {
        setS3UploadResult({
          ok: false,
          mode: presign.mode || 'CREDENTIALS_REQUIRED',
          objectKey: presign.objectKey,
          sha256,
          message:
            presign.message ||
            presign.error ||
            'Configure S3/R2 server secrets in Tab 5 (All Keys Guide) to enable direct bucket uploads.',
        });
        return;
      }

      const putRes = await fetch(presign.uploadUrl, {
        method: 'PUT',
        headers: presign.requiredHeaders || { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });

      if (!putRes.ok) {
        throw new Error(`Bucket PUT returned HTTP ${putRes.status}. Verify bucket CORS allows PUT from this origin.`);
      }

      setS3UploadResult({
        ok: true,
        mode: 'LIVE_UPLOADED',
        objectKey: presign.objectKey,
        sha256,
        message: `Uploaded ${(file.size / (1024 * 1024)).toFixed(2)} MB directly to S3/R2 via AWS SigV4 presigned PUT.`,
      });
    } catch (err: unknown) {
      setS3UploadResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Direct S3/R2 presigned upload failed.',
      });
    } finally {
      setS3UploadBusy(false);
    }
  };

  const handleSignEd25519 = async () => {
    const targetSong = songs.find(s => s.songId === selectedSongId) || songs[0];
    if (!targetSong) return;
    setCryptoBusy(true);
    setVerifyOutcome(null);
    setCloudAnchorNotice(null);
    try {
      const activeVer =
        targetSong.versions.find(v => v.versionId === targetSong.activeVersionId) ||
        targetSong.versions[0];
      const activeFile = activeVer ? aimVaultStore.getFileById(activeVer.fileId) : undefined;
      const latestCert =
        targetSong.certificates.find(c => c.isCurrent) || targetSong.certificates[0];

      const payload = {
        schema: 'aim-vault-c2pa-ed25519/2.2',
        songId: targetSong.songId,
        title: targetSong.title,
        artist: targetSong.artist,
        versionId: activeVer?.versionId || 'v1',
        hardBindingSha256: targetSong.c2paManifest?.hardBinding?.hash || activeFile?.sha256 || '0'.repeat(64),
        softBinding: targetSong.c2paManifest?.softBinding || null,
        digitalSourceType: targetSong.c2paManifest?.digitalSourceType || 'http://cv.iptc.org/newscodes/digitalsourcetype/humanCapture',
        ddexContainsAi: targetSong.c2paManifest?.ddexContainsAi || 'None',
        certificateId: latestCert?.certificateId || 'UNISSUED',
        certificateTier: latestCert?.tier || 'AIM Registered',
        humanContributionPercent: targetSong.aiCreation?.humanContributionPercentage ?? 100,
        issuedAt: new Date().toISOString(),
      };

      const res = await fetch('/api/crypto/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: signingEntityType,
          entityId:
            signingEntityType === 'AIM_CERTIFICATE'
              ? latestCert?.certificateId || targetSong.songId
              : targetSong.songId,
          payload,
        }),
      });
      const receipt = (await res.json()) as Ed25519Receipt & { error?: string };
      if (!res.ok) throw new Error(receipt.error || 'Ed25519 signing failed');
      setLatestReceipt(receipt);
      setSignedPayloadSnapshot(payload);
    } catch (err: unknown) {
      setVerifyOutcome({
        valid: false,
        message: err instanceof Error ? err.message : 'Signing failed.',
      });
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleVerifyEd25519 = async (tamperPayload: boolean) => {
    if (!latestReceipt || !signedPayloadSnapshot) return;
    setCryptoBusy(true);
    try {
      const testPayload = tamperPayload
        ? { ...signedPayloadSnapshot, humanContributionPercent: 0, tamperedFlag: true }
        : signedPayloadSnapshot;
      const res = await fetch('/api/crypto/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: testPayload,
          signatureBase64: latestReceipt.signatureBase64,
          publicKeyPem: latestReceipt.publicKeyPem,
        }),
      });
      const data = (await res.json()) as { valid: boolean; reason?: string; payloadSha256?: string };
      if (tamperPayload) {
        setVerifyOutcome({
          valid: !data.valid,
          message: !data.valid
            ? `Tamper Drill PASSED: Server Ed25519 cryptographic verifier rejected the altered payload (${data.reason || 'signature mismatch'}).`
            : 'Unexpected: tampered payload verified!',
        });
      } else {
        setVerifyOutcome({
          valid: data.valid,
          message: data.valid
            ? `Authentic Ed25519 Signature Verified! Canonical SHA-256: ${data.payloadSha256?.slice(0, 20)}...`
            : `Verification failed: ${data.reason || 'Invalid signature'}`,
        });
      }
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleAnchorAttestationToCloud = async () => {
    if (!firebaseUser || !latestReceipt) return;
    setCryptoBusy(true);
    setCloudAnchorNotice(null);
    try {
      const { vault } = await bootstrapCloudUserAndVault(firebaseUser);
      await saveCryptoAttestationToCloud({
        vaultId: vault.vaultId,
        user: firebaseUser,
        attestationId: latestReceipt.attestationId,
        entityType: latestReceipt.entityType,
        entityId: latestReceipt.entityId,
        keyFingerprint: latestReceipt.keyFingerprint,
        payloadSha256: latestReceipt.payloadSha256,
        signatureBase64: latestReceipt.signatureBase64,
        c2paClaimUrn: latestReceipt.c2paClaimUrn,
      });
      setCloudAnchorNotice(
        `Anchored immutable Ed25519 attestation (${latestReceipt.attestationId}) to Firestore vault ${vault.vaultId}.`
      );
    } catch (err: unknown) {
      setCloudAnchorNotice(
        `Cloud anchor failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleEnqueueLongformBatch = async () => {
    setQueueBusy(true);
    try {
      const res = await fetch('/api/jobs/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          albumOrBatchTitle: batchTitle,
          artist: batchArtist,
          pipelineMode: batchMode,
          tracks: [
            { filename: '01_Solitude_Eclipse_24bit96k.wav', sizeBytes: 62_450_000, sampleRateHz: 96000, bitDepth: 24, durationSeconds: 242 },
            { filename: '02_Midnight_Horizon_24bit96k.wav', sizeBytes: 58_120_000, sampleRateHz: 96000, bitDepth: 24, durationSeconds: 226 },
            { filename: '03_Acoustic_Mirage_Live_24bit96k.flac', sizeBytes: 41_900_000, sampleRateHz: 96000, bitDepth: 24, durationSeconds: 215 },
            { filename: '04_Crystalline_Outro_24bit96k.wav', sizeBytes: 53_780_000, sampleRateHz: 96000, bitDepth: 24, durationSeconds: 209 },
          ],
        }),
      });
      const created = (await res.json()) as ServerAudioJob;
      if (res.ok) {
        setJobs(prev => [created, ...prev.filter(j => j.jobId !== created.jobId)]);
      }
    } finally {
      setQueueBusy(false);
    }
  };

  const handleUploadRealBatchFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []).slice(0, 12);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    setQueueBusy(true);
    setUploadNotice(null);
    try {
      const toBase64 = (bytes: Uint8Array): string => {
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        return btoa(binary);
      };

      const tracks = await Promise.all(
        selectedFiles.map(async file => {
          const fullBuffer = await file.arrayBuffer();
          const sha256 = await calculateSha256(fullBuffer);
          // Send bounded 256KB header/audio snippet so server FFprobe + PCM parser can inspect real codec telemetry safely
          const snippetBytes = new Uint8Array(fullBuffer.slice(0, 262_144));
          return {
            filename: file.name,
            sizeBytes: file.size,
            sha256,
            sampleSnippetBase64: toBase64(snippetBytes),
          };
        })
      );

      const res = await fetch('/api/jobs/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          albumOrBatchTitle: batchTitle.trim() || `Uploaded Studio Batch (${tracks.length} files)`,
          artist: batchArtist.trim() || 'Studio Master Upload',
          pipelineMode: batchMode,
          tracks,
        }),
      });
      const created = (await res.json()) as ServerAudioJob & { error?: string };
      if (!res.ok) {
        throw new Error(created.error || `HTTP ${res.status}`);
      }
      setJobs(prev => [created, ...prev.filter(j => j.jobId !== created.jobId)]);
      setUploadNotice(
        `Queued ${tracks.length} real audio file(s) with full-file SHA-256 & 256 KB header snippets for live server FFprobe + Ed25519 sealing.`
      );
    } catch (err: unknown) {
      setUploadNotice(
        `Upload failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    const res = await fetch(`/api/jobs/audio/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
    if (res.ok) {
      const updated = (await res.json()) as ServerAudioJob;
      setJobs(prev => prev.map(j => (j.jobId === jobId ? updated : j)));
    }
  };

  const handleDownloadCompleteKit = async () => {
    setZipDownloading(true);
    setZipNotice(null);
    try {
      const vaultSnapshotJson = await aimVaultStore.exportVaultArchive();
      const bundle = await buildCompleteDocsAndWindowsPortableZip({ vaultSnapshotJson });
      triggerZipDownload(bundle.zipBytes, bundle.filename);
      setZipNotice(
        `Downloaded ${bundle.filename} (${bundle.fileCount} files incl. Electron/Tauri Windows Desktop & Watched-Folder Daemon · Manifest SHA-256: ${bundle.manifestSha256.slice(0, 14)}...).`
      );
    } finally {
      setZipDownloading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <Server className="w-6 h-6 text-emerald-400" />
            Phase 2 Infrastructure, Live Connectors &amp; Signing Authority
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real server-side forensic &amp; S3/R2 SigV4 connectors, live Ed25519 C2PA signing, long-form audio batch queue, and native Windows desktop kit.
          </p>
        </div>

        <button
          onClick={probeLiveBackend}
          disabled={backendHealth.status === 'checking'}
          className="px-3.5 py-2 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md transition-colors flex items-center gap-1.5 self-start md:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${backendHealth.status === 'checking' ? 'animate-spin' : ''}`} />
          Refresh Server Telemetry
        </button>
      </div>

      {/* Live Backend Health Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs font-mono tabular-nums bg-[#0b101c] border border-emerald-800/60 p-4 rounded-xl">
        <div>
          <div className="text-[10px] text-slate-500 uppercase">Backend Health</div>
          <div className={`font-bold mt-0.5 flex items-center gap-1 ${backendHealth.status === 'online' ? 'text-emerald-400' : 'text-rose-400'}`}>
            <Activity className="w-3.5 h-3.5" />
            {backendHealth.status === 'online' ? `HTTP ${backendHealth.httpStatus} (${backendHealth.latencyMs}ms)` : backendHealth.error || 'Checking...'}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500 uppercase">Ed25519 Root Key</div>
          <div className="font-bold text-sky-400 mt-0.5 truncate">
            {backendHealth.ed25519KeyId || '—'}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500 uppercase">Live Connectors</div>
          <div className="font-bold text-emerald-300 mt-0.5">
            {backendHealth.liveConnectorsReadyCount ?? '—'}/{backendHealth.totalConnectorsCount ?? 6} Ready
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500 uppercase">Host FFmpeg Worker</div>
          <div className={`font-bold mt-0.5 ${backendHealth.ffmpegAvailable ? 'text-emerald-400' : 'text-amber-300'}`}>
            {backendHealth.ffmpegAvailable ? 'Native FFmpeg' : 'PCM Fallback'}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500 uppercase">Security Headers</div>
          <div className="font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            {backendHealth.nosniffHeader ? 'nosniff + no-store' : '—'}
          </div>
        </div>
      </div>

      {/* Phase 2 Sub-Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-800 pb-2 text-xs font-mono">
        {(
          [
            { id: 'connectors', label: '1. Live External & S3/R2 Connectors', icon: Server },
            { id: 'ed25519', label: '2. Real Ed25519 Signing Authority', icon: KeyRound },
            { id: 'audio_queue', label: '3. Long-Form Audio Job Queue', icon: Cpu },
            { id: 'windows_desktop', label: '4. Windows Desktop & Watch-Folder', icon: Monitor },
            { id: 'keys_guide', label: '5. All Keys & Secrets Guide', icon: Lock },
          ] as const
        ).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-md flex items-center gap-2 whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-800 text-emerald-300 border border-emerald-700/60 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LIVE EXTERNAL CONNECTORS */}
      {activeTab === 'connectors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {connectors.map(c => {
            const probe = probeResults[c.providerId];
            const isLiveReady = c.mode === 'LIVE_READY';
            return (
              <div
                key={c.providerId}
                className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4 shadow-lg"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="uppercase text-slate-400">{c.category.replace('_', ' ')}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold border ${
                        isLiveReady
                          ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                          : 'bg-amber-950/60 text-amber-300 border-amber-800/80'
                      }`}
                    >
                      {isLiveReady ? 'LIVE READY' : 'SERVER SECRETS NEEDED'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{c.name}</h3>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                      Host: {c.endpointHost}
                    </div>
                  </div>

                  {c.missingEnvVars.length > 0 ? (
                    <div className="p-2.5 rounded bg-slate-900/70 border border-slate-800 text-[10px] font-mono text-amber-300 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 uppercase">Required Server Secrets (.env):</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('keys_guide')}
                          className="text-sky-300 hover:text-sky-200 underline"
                        >
                          Open Key Guide
                        </button>
                      </div>
                      <div className="break-words">{c.missingEnvVars.join(', ')}</div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded bg-emerald-950/20 border border-emerald-900/60 text-[10px] font-mono text-emerald-300">
                      Active server binding: {c.configuredEnvVars.join(', ')}
                    </div>
                  )}

                  {probe && (
                    <div
                      className={`p-2.5 rounded border text-[11px] font-mono leading-relaxed ${
                        probe.ok
                          ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                          : 'bg-slate-900 border-slate-700 text-amber-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="font-bold">{probe.ok ? 'LIVE PROBE OK' : probe.mode}</span>
                        <span>{probe.latencyMs}ms</span>
                      </div>
                      <div>{probe.message}</div>
                    </div>
                  )}
                </div>

                <button
                  onClick={() => handleLiveConnectorProbe(c.providerId)}
                  disabled={probingId === c.providerId}
                  className="w-full py-2 text-xs font-mono font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${probingId === c.providerId ? 'animate-spin' : ''}`} />
                  {probingId === c.providerId ? 'Probing Server Route...' : 'Run Live Server Probe'}
                </button>
              </div>
            );
          })}

          {/* Phase 3: Direct Browser-to-S3 / Cloudflare R2 SigV4 Presigned Master Uploader */}
          <div className="md:col-span-2 lg:col-span-3 bg-[#0b101c] border border-sky-800/60 rounded-xl p-5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100 flex items-center gap-2">
                  <CloudUpload className="w-4 h-4 text-sky-400" />
                  Direct Browser-to-Bucket S3 / Cloudflare R2 Presigned Master Upload (AWS SigV4)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Computes full-file SHA-256 in browser, mints a short-lived 5-minute SigV4 PUT URL via <code className="text-sky-300">POST /api/storage/presign-upload</code>, and streams large WAV/FLAC masters straight to your bucket without exposing credentials.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={s3FileInputRef}
                  type="file"
                  accept=".wav,.flac,.mp3,.aif,.aiff,.ogg,.mid,.midi,.smf,.dawproject,.zip,.json"
                  onChange={handleDirectS3MasterUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => s3FileInputRef.current?.click()}
                  disabled={s3UploadBusy}
                  className="px-3.5 py-2 text-xs font-mono font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {s3UploadBusy ? 'Hashing & Presigning...' : 'Select Master File for Direct S3/R2 PUT'}
                </button>
              </div>
            </div>

            {s3UploadResult && (
              <div
                className={`p-3 rounded-lg border text-xs font-mono space-y-1 ${
                  s3UploadResult.ok
                    ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                    : 'bg-slate-950 border-amber-800/80 text-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{s3UploadResult.ok ? 'DIRECT S3/R2 UPLOAD COMPLETE' : s3UploadResult.mode || 'UPLOAD NOTICE'}</span>
                  {!s3UploadResult.ok && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('keys_guide')}
                      className="text-[11px] text-sky-300 hover:text-sky-200 underline"
                    >
                      Configure S3/R2 Keys
                    </button>
                  )}
                </div>
                <div>{s3UploadResult.message}</div>
                {s3UploadResult.objectKey && (
                  <div className="text-[10px] text-slate-400 break-all">
                    Target Key: <span className="text-sky-300">{s3UploadResult.objectKey}</span>
                    {s3UploadResult.sha256 ? ` · Full SHA-256: ${s3UploadResult.sha256}` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REAL ED25519 CRYPTOGRAPHIC SIGNING AUTHORITY */}
      {activeTab === 'ed25519' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Public Key & Sign Form */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                AIM Root Ed25519 Signing Authority
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-950 border border-emerald-800 text-emerald-300">
                {publicKeyInfo?.keySource === 'env_configured' ? 'PERSISTENT ENV KEY' : 'EPHEMERAL SERVER KEY'}
              </span>
            </div>

            {publicKeyInfo && (
              <div className="space-y-2 text-[11px] font-mono">
                <div className="text-slate-400">
                  Key ID: <span className="text-slate-200">{publicKeyInfo.keyId}</span>
                </div>
                <div className="text-slate-400 break-all">
                  SPKI Fingerprint (SHA-256): <span className="text-sky-300">{publicKeyInfo.keyFingerprint}</span>
                </div>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-[10px] text-emerald-300 overflow-x-auto">
                  {publicKeyInfo.publicKeyPem}
                </pre>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Target Song / Asset
                </label>
                <select
                  value={selectedSongId}
                  onChange={e => setSelectedSongId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-xs font-mono text-slate-200"
                >
                  {songs.map(s => (
                    <option key={s.songId} value={s.songId}>
                      {s.title} ({s.songId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Attestation Type
                </label>
                <select
                  value={signingEntityType}
                  onChange={e => setSigningEntityType(e.target.value as 'C2PA_MANIFEST' | 'AIM_CERTIFICATE')}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-xs font-mono text-slate-200"
                >
                  <option value="C2PA_MANIFEST">C2PA v2.2 Manifest (Hard + Soft Bindings)</option>
                  <option value="AIM_CERTIFICATE">AIM Evidence Certificate</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleSignEd25519}
              disabled={cryptoBusy}
              className="w-full py-2.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {cryptoBusy ? 'Signing via Node.js Ed25519...' : 'Sign Canonical Manifest with Real Ed25519'}
            </button>
          </div>

          {/* Right: Signed Receipt & Live Verification Drill */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-100">
              Cryptographic Signature Receipt &amp; Verification Drill
            </h2>

            {!latestReceipt ? (
              <div className="p-8 text-center text-xs font-mono text-slate-500 border border-dashed border-slate-800 rounded-lg">
                Sign a song manifest or certificate on the left to generate a real 64-byte Ed25519 cryptographic signature and test live tamper rejection.
              </div>
            ) : (
              <div className="space-y-3 text-xs font-mono">
                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-1.5 text-[11px]">
                  <div className="text-emerald-400 font-bold">{latestReceipt.attestationId} ({latestReceipt.algorithm})</div>
                  <div className="text-slate-400 break-all">URN: <span className="text-slate-200">{latestReceipt.c2paClaimUrn}</span></div>
                  <div className="text-slate-400 break-all">Canonical SHA-256: <span className="text-sky-300">{latestReceipt.payloadSha256}</span></div>
                  <div className="text-slate-400 break-all">Base64 Signature (64 bytes): <span className="text-amber-300">{latestReceipt.signatureBase64}</span></div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleVerifyEd25519(false)}
                    disabled={cryptoBusy}
                    className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verify Authentic Signature
                  </button>
                  <button
                    onClick={() => handleVerifyEd25519(true)}
                    disabled={cryptoBusy}
                    className="px-3 py-1.5 text-xs font-mono text-rose-300 bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800 rounded inline-flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Run 1-Byte Tamper Drill
                  </button>
                  {firebaseUser && (
                    <button
                      onClick={handleAnchorAttestationToCloud}
                      disabled={cryptoBusy}
                      className="px-3 py-1.5 text-xs font-mono text-sky-300 bg-sky-950/50 hover:bg-sky-900/60 border border-sky-800 rounded inline-flex items-center gap-1.5"
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      Anchor to Cloud Firestore
                    </button>
                  )}
                </div>

                {verifyOutcome && (
                  <div
                    className={`p-3 rounded-lg border text-xs ${
                      verifyOutcome.valid
                        ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                        : 'bg-rose-950/40 border-rose-800 text-rose-200'
                    }`}
                  >
                    {verifyOutcome.message}
                  </div>
                )}

                {cloudAnchorNotice && (
                  <div className="p-3 rounded-lg border bg-sky-950/40 border-sky-800 text-sky-200 text-xs">
                    {cloudAnchorNotice}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SERVER-SIDE LONG-FORM AUDIO BATCH QUEUE */}
      {activeTab === 'audio_queue' && (
        <div className="space-y-5">
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  Server-Side Long-Form Album &amp; Mastering Batch Queue (&gt;150 MB)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Asynchronous 2-worker server queue performing multi-track WAV/FLAC header forensics, SHA-256 sealing, and automatic Ed25519 batch signing.
                </p>
              </div>
              <span className="px-2.5 py-1 text-[10px] font-mono rounded bg-slate-900 border border-slate-700 text-slate-300">
                {ffmpegInfo.available ? `FFmpeg Detected: ${ffmpegInfo.version}` : 'Worker: Node.js PCM/SHA-256 (FFmpeg-Ready)'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                value={batchTitle}
                onChange={e => setBatchTitle(e.target.value)}
                className="md:col-span-2 bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200"
                placeholder="Album / Batch Title"
              />
              <input
                type="text"
                value={batchArtist}
                onChange={e => setBatchArtist(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200"
                placeholder="Artist"
              />
              <select
                value={batchMode}
                onChange={e => setBatchMode(e.target.value as ServerAudioJob['pipelineMode'])}
                className="bg-slate-900 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200"
              >
                <option value="LONGFORM_ALBUM_SEAL">Long-Form Album Seal</option>
                <option value="FORENSIC_MASTER_AUDIT">Forensic Master Audit</option>
                <option value="4STEM_BATCH_PREP">4-Stem Batch Prep</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleEnqueueLongformBatch}
                disabled={queueBusy}
                className="px-4 py-2 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md inline-flex items-center gap-2"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {queueBusy ? 'Enqueuing Batch...' : 'Enqueue 216 MB 4-Track 24-bit/96kHz Album Batch'}
              </button>

              <input
                ref={realBatchFileInputRef}
                type="file"
                multiple
                accept=".wav,.flac,.mp3,.aif,.aiff,.ogg"
                onChange={handleUploadRealBatchFiles}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => realBatchFileInputRef.current?.click()}
                disabled={queueBusy}
                className="px-4 py-2 text-xs font-mono font-semibold text-sky-200 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-700/80 disabled:opacity-50 rounded-md inline-flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Real Audio Files (Live FFprobe + Ed25519)
              </button>
            </div>

            {uploadNotice && (
              <div className="p-2.5 rounded-lg bg-sky-950/40 border border-sky-800/70 text-[11px] font-mono text-sky-200">
                {uploadNotice}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {jobs.length === 0 ? (
              <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-8 text-center text-xs font-mono text-slate-500">
                No server audio jobs queued yet. Enqueue an album master batch above to watch the background worker pipeline execute and seal with Ed25519.
              </div>
            ) : (
              jobs.map(job => (
                <div
                  key={job.jobId}
                  className="bg-[#0b101c] border border-slate-800 rounded-xl p-4 space-y-3 font-mono text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-slate-100 font-bold">{job.albumOrBatchTitle}</span>{' '}
                      <span className="text-slate-400">— {job.artist}</span>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {job.jobId} · {job.trackCount} tracks · {(job.totalDeclaredBytes / (1024 * 1024)).toFixed(1)} MB · {job.workerEngine}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          job.stage === 'COMPLETED'
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                            : job.stage === 'CANCELLED' || job.stage === 'FAILED'
                            ? 'bg-rose-950 text-rose-300 border-rose-800'
                            : 'bg-sky-950 text-sky-300 border-sky-800'
                        }`}
                      >
                        {job.stage} ({job.progressPercent}%)
                      </span>
                      {(job.stage === 'QUEUED' || job.stage === 'PROBING' || job.stage === 'DSP_ANALYZING') && (
                        <button
                          onClick={() => handleCancelJob(job.jobId)}
                          className="text-rose-400 hover:text-rose-300 text-[10px] flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${job.progressPercent}%` }}
                    />
                  </div>

                  {job.tracks.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                      {job.tracks.map(t => (
                        <div key={t.filename} className="p-2.5 bg-slate-950 border border-slate-800 rounded flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-slate-200 truncate">{t.filename}</div>
                            <div className="text-[10px] text-slate-500">
                              {t.format} · {t.sampleRateHz / 1000}kHz · {t.estimatedLufs} LUFS · {t.truePeakDb} dBTP
                            </div>
                          </div>
                          <span className="text-[10px] text-emerald-400 whitespace-nowrap">
                            {t.sha256.slice(0, 10)}...
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {job.ed25519Receipt && (
                    <div className="p-2.5 bg-emerald-950/30 border border-emerald-800/70 rounded text-[11px] text-emerald-200">
                      <strong>Ed25519 Batch Seal:</strong> {job.ed25519Receipt.c2paClaimUrn} · Sig: {job.ed25519Receipt.signatureBase64.slice(0, 28)}...
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: NATIVE WINDOWS DESKTOP & WATCHED-FOLDER AUTO-INGEST */}
      {activeTab === 'windows_desktop' && (
        <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Monitor className="w-4 h-4 text-sky-400" />
                Native Windows Desktop Wrapper (Electron &amp; Tauri v2) + Watched-Folder Auto-Ingestion
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Includes hardened Electron desktop shell (sandboxed, context-isolated), Tauri v2 MSI/NSIS manifest, and zero-install PowerShell FileSystemWatcher daemon for automatic studio master SHA-256 sealing.
              </p>
            </div>
            <button
              onClick={handleDownloadCompleteKit}
              disabled={zipDownloading}
              className="px-4 py-2.5 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {zipDownloading ? 'Building ZIP...' : 'Download Full Desktop & Docs Kit (.zip)'}
            </button>
          </div>

          {zipNotice && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-800 rounded-lg text-xs font-mono text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{zipNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-mono">
            {[
              {
                file: 'desktop/electron/main.cjs',
                desc: 'Sandboxed Electron wrapper booting Express + fs.watch studio folder daemon with local ledger persistence.',
              },
              {
                file: 'desktop/electron/preload.cjs',
                desc: 'Minimal contextBridge IPC surface exposing folder picker & ingestion events securely.',
              },
              {
                file: 'desktop/electron/package.json',
                desc: 'electron-builder config targeting Windows x64 NSIS Installer (.exe) and Portable .exe.',
              },
              {
                file: 'desktop/tauri/tauri.conf.json',
                desc: 'Lightweight Tauri v2 Windows MSI/NSIS configuration with strict Content Security Policy.',
              },
              {
                file: 'desktop/Watch-StudioFolder.ps1',
                desc: 'Zero-install Windows PowerShell FileSystemWatcher daemon computing instant SHA-256 & optional local queue submission.',
              },
              {
                file: 'desktop/Build-Windows-Installer.ps1',
                desc: 'One-click Windows build script producing desktop/electron/dist/*.exe binaries.',
              },
            ].map(item => (
              <div key={item.file} className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-1.5">
                <div className="text-sky-300 font-bold">{item.file}</div>
                <div className="text-[11px] font-sans text-slate-400 leading-relaxed">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: COMPLETE ALL KEYS & SECRETS SETUP GUIDE */}
      {activeTab === 'keys_guide' && <KeysSetupGuidePanel />}
    </div>
  );
};
