import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  getAuthorityPublicKeyInfo,
  signPayloadEd25519,
  verifyPayloadEd25519,
} from './server/cryptoAuthority';
import {
  ConnectorId,
  createPresignedStorageUpload,
  getExternalConnectorsStatus,
  probeExternalConnector,
} from './server/externalConnectors';
import {
  AudioBatchTrackInput,
  cancelAudioBatchJob,
  detectHostFfmpegVersion,
  enqueueAudioBatchJob,
  getAudioBatchJob,
  listAudioBatchJobs,
  ServerAudioBatchJob,
} from './server/audioJobQueue';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/flac',
  'audio/ogg',
  'audio/mp4',
  'audio/webm',
]);

// Max decoded audio snippet size accepted for Gemini multimodal forensic analysis (4 MB)
const MAX_AUDIO_DECODED_BYTES = 4 * 1024 * 1024;
const MAX_BASE64_CHARS = Math.ceil((MAX_AUDIO_DECODED_BYTES * 4) / 3) + 16;

// Lightweight sliding-window per-IP rate limiter for AI endpoints (20 req / 60s)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const ipRequestTimestamps = new Map<string, number[]>();

function apiRateLimiter(req: Request, res: Response, next: NextFunction) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipRequestTimestamps.get(clientIp) || []).filter(ts => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Rate limit exceeded for AI forensic separation. Please retry in ${retryAfterSec}s.`,
    });
    return;
  }

  recent.push(now);
  ipRequestTimestamps.set(clientIp, recent);

  // Bound map size to prevent unbounded memory growth under churn
  if (ipRequestTimestamps.size > 1000) {
    for (const [key, list] of ipRequestTimestamps.entries()) {
      const pruned = list.filter(ts => ts > windowStart);
      if (pruned.length === 0) ipRequestTimestamps.delete(key);
      else ipRequestTimestamps.set(key, pruned);
    }
  }

  next();
}

function sanitizeTextField(val: unknown, fallback: string, maxLen = 140): string {
  if (typeof val !== 'string') return fallback;
  // Strip control characters and newlines to keep prompt context clean
  const cleaned = val.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLen) : fallback;
}

function finiteNumber(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run AI forensic stem separation.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callWithBackoff<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('fetch failed');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 400 * Math.pow(2, attempt);
      await new Promise(resolve => setTimeout(resolve, delayMs));
      attempt++;
    }
  }
  throw lastError;
}

interface StemForensicsRequestBody {
  songTitle?: unknown;
  artist?: unknown;
  genre?: unknown;
  filename?: unknown;
  sourceMode?: unknown;
  audioBase64?: unknown;
  audioMimeType?: unknown;
  dspSummary?: {
    durationSeconds?: unknown;
    sampleRateHz?: unknown;
    channels?: unknown;
    integratedLUFS?: unknown;
    truePeakDb?: unknown;
    phaseCorrelation?: unknown;
    crestFactorDb?: unknown;
    lossyCutoffKhz?: unknown;
    frequencyBands?: {
      subBass?: unknown;
      bass?: unknown;
      lowMid?: unknown;
      mid?: unknown;
      highMid?: unknown;
      presence?: unknown;
      air?: unknown;
    };
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  // Trust first reverse-proxy hop (Cloud Run) so per-IP rate limiting identifies real clients accurately
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options to remain compatible with preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  });

  // Ensure forensic API telemetry & responses are never cached by intermediaries
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Strict JSON body ceiling tailored to 10s mono 16kHz WAV base64 + DSP telemetry
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', async (_req, res) => {
    const keyInfo = getAuthorityPublicKeyInfo();
    const connectors = getExternalConnectorsStatus();
    const ffmpegVersion = await detectHostFfmpegVersion();
    res.json({
      ok: true,
      service: 'aim-vault-audio-lab',
      capabilities: [
        'ai-4stem-forensics',
        'dsp-calibration',
        'spectral-diff-phase-forensics',
        'ai-mastering-remediation',
        'sha256-provenance',
        'ed25519-c2pa-signing',
        'c2pa-v22-soft-bindings',
        'ddex-ern43-ai-disclosure',
        'open-dawproject-xml-forensics',
        'signed-master-provenance-pdf',
        'longform-audio-job-queue',
        'live-external-connectors',
        'firebase-cloud-rbac',
      ],
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      ed25519KeyId: keyInfo.keyId,
      ed25519KeySource: keyInfo.keySource,
      ffmpegAvailable: Boolean(ffmpegVersion),
      liveConnectorsReadyCount: connectors.filter(c => c.mode === 'LIVE_READY').length,
      totalConnectorsCount: connectors.length,
    });
  });

  /**
   * Read-only environment & key readiness audit.
   * Security invariant: Returns ONLY boolean configured flags and non-secret metadata —
   * NEVER returns key values, key lengths, or key prefixes.
   */
  app.get('/api/keys/readiness', async (_req, res) => {
    const isSet = (envName: string): boolean => (process.env[envName] || '').trim().length > 0;
    const keyInfo = getAuthorityPublicKeyInfo();
    const ffmpegVersion = await detectHostFfmpegVersion();
    const firebaseConfigExists = fs.existsSync(path.resolve(__dirname, 'firebase-applet-config.json'));

    const keys = [
      {
        envVar: 'GEMINI_API_KEY',
        group: 'Core AI & Runtime',
        tier: 'REQUIRED_FOR_AI',
        configured: isSet('GEMINI_API_KEY'),
        fallbackBehavior: 'Local DSP, Audio Lab, Hashing & Valuation still work offline',
      },
      {
        envVar: 'APP_URL',
        group: 'Core AI & Runtime',
        tier: 'RECOMMENDED',
        configured: isSet('APP_URL'),
        fallbackBehavior: 'Defaults to http://localhost:3000',
      },
      {
        envVar: 'AIM_ED25519_PRIVATE_KEY_PEM',
        group: 'Ed25519 Root Authority',
        tier: 'RECOMMENDED',
        configured: keyInfo.keySource === 'env_configured',
        fallbackBehavior: `Active ephemeral in-memory key (${keyInfo.keyId})`,
      },
      {
        envVar: 'ACRCLOUD_HOST',
        group: 'ACRCloud Forensic Detector',
        tier: 'OPTIONAL',
        configured: isSet('ACRCLOUD_HOST'),
        fallbackBehavior: 'Connector remains in CREDENTIALS_REQUIRED mode',
      },
      {
        envVar: 'ACRCLOUD_ACCESS_KEY',
        group: 'ACRCloud Forensic Detector',
        tier: 'OPTIONAL',
        configured: isSet('ACRCLOUD_ACCESS_KEY'),
        fallbackBehavior: 'Connector remains in CREDENTIALS_REQUIRED mode',
      },
      {
        envVar: 'ACRCLOUD_ACCESS_SECRET',
        group: 'ACRCloud Forensic Detector',
        tier: 'OPTIONAL',
        configured: isSet('ACRCLOUD_ACCESS_SECRET'),
        fallbackBehavior: 'Connector remains in CREDENTIALS_REQUIRED mode',
      },
      {
        envVar: 'CYANITE_API_KEY',
        group: 'Cyanite AI Voice & Acoustic',
        tier: 'OPTIONAL',
        configured: isSet('CYANITE_API_KEY'),
        fallbackBehavior: 'Connector remains in CREDENTIALS_REQUIRED mode',
      },
      {
        envVar: 'ACOUSTID_API_KEY',
        group: 'AcoustID / Chromaprint',
        tier: 'OPTIONAL',
        configured: isSet('ACOUSTID_API_KEY'),
        fallbackBehavior: 'Connector remains in CREDENTIALS_REQUIRED mode',
      },
      {
        envVar: 'S3_ENDPOINT',
        group: 'S3 / Cloudflare R2 Storage',
        tier: 'OPTIONAL',
        configured: isSet('S3_ENDPOINT'),
        fallbackBehavior: 'Local IndexedDB & ZIP Vault Archive remains active',
      },
      {
        envVar: 'S3_BUCKET',
        group: 'S3 / Cloudflare R2 Storage',
        tier: 'OPTIONAL',
        configured: isSet('S3_BUCKET'),
        fallbackBehavior: 'Local IndexedDB & ZIP Vault Archive remains active',
      },
      {
        envVar: 'S3_REGION',
        group: 'S3 / Cloudflare R2 Storage',
        tier: 'OPTIONAL',
        configured: isSet('S3_REGION'),
        fallbackBehavior: 'Local IndexedDB & ZIP Vault Archive remains active',
      },
      {
        envVar: 'S3_ACCESS_KEY_ID',
        group: 'S3 / Cloudflare R2 Storage',
        tier: 'OPTIONAL',
        configured: isSet('S3_ACCESS_KEY_ID'),
        fallbackBehavior: 'Local IndexedDB & ZIP Vault Archive remains active',
      },
      {
        envVar: 'S3_SECRET_ACCESS_KEY',
        group: 'S3 / Cloudflare R2 Storage',
        tier: 'OPTIONAL',
        configured: isSet('S3_SECRET_ACCESS_KEY'),
        fallbackBehavior: 'Local IndexedDB & ZIP Vault Archive remains active',
      },
    ];

    res.json({
      checkedAt: new Date().toISOString(),
      configuredCount: keys.filter(k => k.configured).length,
      totalEnvVars: keys.length,
      firebaseConfigProvisioned: firebaseConfigExists,
      ed25519KeySource: keyInfo.keySource,
      ed25519KeyId: keyInfo.keyId,
      ffmpegAvailable: Boolean(ffmpegVersion),
      keys,
    });
  });

  /**
   * Phase 2: Real Server-Side Ed25519 Cryptographic Signing Authority Routes
   */
  app.get('/api/crypto/public-key', (_req, res) => {
    res.json(getAuthorityPublicKeyInfo());
  });

  app.post('/api/crypto/sign', apiRateLimiter, (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const body = req.body as {
        entityType?: unknown;
        entityId?: unknown;
        payload?: unknown;
      };
      const allowedTypes = new Set([
        'C2PA_MANIFEST',
        'AIM_CERTIFICATE',
        'AUDIO_BATCH_JOB',
        'MASTER_PROVENANCE_REPORT',
      ]);
      const entityType =
        typeof body.entityType === 'string' && allowedTypes.has(body.entityType)
          ? (body.entityType as
              | 'C2PA_MANIFEST'
              | 'AIM_CERTIFICATE'
              | 'AUDIO_BATCH_JOB'
              | 'MASTER_PROVENANCE_REPORT')
          : null;
      if (!entityType) {
        res.status(400).json({
          error:
            'entityType must be one of C2PA_MANIFEST, AIM_CERTIFICATE, AUDIO_BATCH_JOB, or MASTER_PROVENANCE_REPORT.',
        });
        return;
      }
      const entityId = sanitizeTextField(body.entityId, '', 128);
      if (!entityId) {
        res.status(400).json({ error: 'entityId is required.' });
        return;
      }
      if (!body.payload || typeof body.payload !== 'object') {
        res.status(400).json({ error: 'payload must be a structured JSON object.' });
        return;
      }

      const receipt = signPayloadEd25519({
        entityType,
        entityId,
        payload: body.payload,
      });
      res.json(receipt);
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ed25519 signing failed.',
      });
    }
  });

  app.post('/api/crypto/verify', (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const body = req.body as {
        payload?: unknown;
        signatureBase64?: unknown;
        publicKeyPem?: unknown;
      };
      if (!body.payload || typeof body.payload !== 'object') {
        res.status(400).json({ error: 'payload must be a JSON object.' });
        return;
      }
      if (typeof body.signatureBase64 !== 'string' || body.signatureBase64.length < 40 || body.signatureBase64.length > 256) {
        res.status(400).json({ error: 'signatureBase64 must be a valid base64 Ed25519 signature.' });
        return;
      }
      const publicKeyPem =
        typeof body.publicKeyPem === 'string' && body.publicKeyPem.length <= 2048
          ? body.publicKeyPem
          : undefined;

      const result = verifyPayloadEd25519({
        payload: body.payload,
        signatureBase64: body.signatureBase64.trim(),
        publicKeyPem,
      });
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ed25519 verification failed.',
      });
    }
  });

  /**
   * Phase 2: Live External Forensic & Cloud Storage Connectors (Server-Side)
   */
  app.get('/api/connectors/status', (_req, res) => {
    res.json({
      connectors: getExternalConnectorsStatus(),
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/connectors/:providerId/probe', apiRateLimiter, async (req, res) => {
    const allowedConnectors = new Set<ConnectorId>([
      'acrcloud',
      'cyanite',
      'acoustid',
      'musicbrainz',
      'c2pa_trust_anchor',
      's3_storage',
    ]);
    const rawId = String(req.params.providerId || '').trim() as ConnectorId;
    if (!allowedConnectors.has(rawId)) {
      res.status(400).json({ error: `Unsupported connector ID "${rawId}".` });
      return;
    }
    const queryHint =
      req.body && typeof req.body === 'object' && typeof (req.body as { query?: unknown }).query === 'string'
        ? sanitizeTextField((req.body as { query?: unknown }).query, '', 60)
        : undefined;
    const probe = await probeExternalConnector(rawId, queryHint);
    res.json(probe);
  });

  /**
   * Phase 3: Direct Browser-to-S3 / Cloudflare R2 AWS SigV4 Presigned Upload Route
   */
  app.post('/api/storage/presign-upload', apiRateLimiter, (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const body = req.body as {
        filename?: unknown;
        contentType?: unknown;
        sizeBytes?: unknown;
        sha256?: unknown;
        songId?: unknown;
        expiresInSeconds?: unknown;
      };
      const filename = sanitizeTextField(body.filename, '', 160);
      if (!filename) {
        res.status(400).json({ error: 'filename is required.' });
        return;
      }
      const sha256 =
        typeof body.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(body.sha256.trim())
          ? body.sha256.trim().toLowerCase()
          : undefined;
      const result = createPresignedStorageUpload({
        filename,
        contentType: typeof body.contentType === 'string' ? body.contentType : undefined,
        sizeBytes: finiteNumber(body.sizeBytes, 0, 0, 5 * 1024 * 1024 * 1024),
        sha256,
        songId: typeof body.songId === 'string' ? sanitizeTextField(body.songId, 'vault_general', 64) : undefined,
        expiresInSeconds: finiteNumber(body.expiresInSeconds, 300, 60, 900),
      });
      res.status(result.configured ? 200 : 503).json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to generate presigned storage URL.',
      });
    }
  });

  /**
   * Phase 2: Server-Side Long-Form Audio Batch Processing Queue
   */
  app.get('/api/jobs/audio', async (_req, res) => {
    const ffmpegVersion = await detectHostFfmpegVersion();
    res.json({
      ffmpegAvailable: Boolean(ffmpegVersion),
      ffmpegVersion: ffmpegVersion || null,
      jobs: listAudioBatchJobs(),
    });
  });

  app.post('/api/jobs/audio', apiRateLimiter, (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    const body = req.body as {
      albumOrBatchTitle?: unknown;
      artist?: unknown;
      pipelineMode?: unknown;
      tracks?: unknown;
    };

    const allowedModes = new Set<ServerAudioBatchJob['pipelineMode']>([
      'FORENSIC_MASTER_AUDIT',
      '4STEM_BATCH_PREP',
      'LONGFORM_ALBUM_SEAL',
    ]);
    const pipelineMode =
      typeof body.pipelineMode === 'string' &&
      allowedModes.has(body.pipelineMode as ServerAudioBatchJob['pipelineMode'])
        ? (body.pipelineMode as ServerAudioBatchJob['pipelineMode'])
        : 'LONGFORM_ALBUM_SEAL';

    if (!Array.isArray(body.tracks) || body.tracks.length === 0 || body.tracks.length > 32) {
      res.status(400).json({ error: 'tracks must contain between 1 and 32 audio entries.' });
      return;
    }

    const sanitizedTracks: AudioBatchTrackInput[] = body.tracks.map((raw, idx) => {
      const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const snippet =
        typeof item.sampleSnippetBase64 === 'string' && item.sampleSnippetBase64.length <= 512_000
          ? item.sampleSnippetBase64
          : undefined;
      return {
        filename: sanitizeTextField(item.filename, `track_${idx + 1}.wav`, 160),
        sizeBytes: finiteNumber(item.sizeBytes, 48_000_000, 1024, 2 * 1024 * 1024 * 1024),
        sha256:
          typeof item.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(item.sha256.trim())
            ? item.sha256.trim().toLowerCase()
            : undefined,
        sampleRateHz: finiteNumber(item.sampleRateHz, 48000, 8000, 384000),
        bitDepth: finiteNumber(item.bitDepth, 24, 16, 32),
        durationSeconds: finiteNumber(item.durationSeconds, 210, 1, 7200),
        sampleSnippetBase64: snippet,
      };
    });

    const job = enqueueAudioBatchJob({
      albumOrBatchTitle: sanitizeTextField(body.albumOrBatchTitle, 'Studio Master Album Batch', 140),
      artist: sanitizeTextField(body.artist, 'Various Artists', 120),
      pipelineMode,
      tracks: sanitizedTracks,
    });

    res.status(202).json(job);
  });

  app.get('/api/jobs/audio/:jobId', (req, res) => {
    const jobId = sanitizeTextField(req.params.jobId, '', 80);
    const job = getAudioBatchJob(jobId);
    if (!job) {
      res.status(404).json({ error: `Audio batch job "${jobId}" not found.` });
      return;
    }
    res.json(job);
  });

  app.post('/api/jobs/audio/:jobId/cancel', (req, res) => {
    const jobId = sanitizeTextField(req.params.jobId, '', 80);
    const job = cancelAudioBatchJob(jobId);
    if (!job) {
      res.status(404).json({ error: `Audio batch job "${jobId}" not found.` });
      return;
    }
    res.json(job);
  });

  /**
   * POST /api/audio/separate-forensics
   * Uses Gemini (gemini-4-hydrogen) to listen to an audio snippet + measured DSP telemetry
   * and produce calibrated 4-stem separation parameters (Vocals, Drums, Bass, Instrumental)
   * along with per-stem forensic provenance assessments.
   */
  app.post('/api/audio/separate-forensics', apiRateLimiter, async (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }

      const body = req.body as StemForensicsRequestBody;

      // Validate optional base64 audio attachment strictly
      let validatedAudioBase64: string | undefined;
      let validatedAudioMime: string | undefined;

      if (body.audioBase64 !== undefined && body.audioBase64 !== null && body.audioBase64 !== '') {
        if (typeof body.audioBase64 !== 'string') {
          res.status(400).json({ error: 'audioBase64 must be a base64-encoded string.' });
          return;
        }
        if (body.audioBase64.length > MAX_BASE64_CHARS) {
          res.status(413).json({
            error: `Audio snippet exceeds maximum allowed size (${MAX_AUDIO_DECODED_BYTES / (1024 * 1024)} MB).`,
          });
          return;
        }
        const normalizedMime =
          typeof body.audioMimeType === 'string' ? body.audioMimeType.toLowerCase().trim() : '';
        if (!ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
          res.status(400).json({
            error: `Unsupported audio MIME type "${normalizedMime || 'empty'}". Allowed types: WAV, MP3, FLAC, OGG, MP4, WebM.`,
          });
          return;
        }
        if (!/^[A-Za-z0-9+/=]+$/.test(body.audioBase64)) {
          res.status(400).json({ error: 'audioBase64 contains invalid base64 characters.' });
          return;
        }
        validatedAudioBase64 = body.audioBase64;
        validatedAudioMime = normalizedMime === 'audio/mp3' ? 'audio/mpeg' : normalizedMime;
      }

      const songTitle = sanitizeTextField(body.songTitle, 'Untitled Master');
      const artist = sanitizeTextField(body.artist, 'Unknown');
      const genre = sanitizeTextField(body.genre, 'Unspecified');
      const filename = sanitizeTextField(body.filename, 'master.wav');
      const sourceMode = sanitizeTextField(body.sourceMode, 'audio_master');

      const dspRaw =
        body.dspSummary && typeof body.dspSummary === 'object' ? body.dspSummary : undefined;
      const bandsRaw =
        dspRaw?.frequencyBands && typeof dspRaw.frequencyBands === 'object'
          ? dspRaw.frequencyBands
          : undefined;

      const dsp = {
        durationSeconds: finiteNumber(dspRaw?.durationSeconds, 8, 0.1, 7200),
        sampleRateHz: finiteNumber(dspRaw?.sampleRateHz, 44100, 8000, 384000),
        channels: finiteNumber(dspRaw?.channels, 2, 1, 8),
        integratedLUFS: finiteNumber(dspRaw?.integratedLUFS, -14, -70, 0),
        truePeakDb: finiteNumber(dspRaw?.truePeakDb, -1, -96, 12),
        phaseCorrelation: finiteNumber(dspRaw?.phaseCorrelation, 0.85, -1, 1),
        crestFactorDb: finiteNumber(dspRaw?.crestFactorDb, 12, 0, 40),
        lossyCutoffKhz: finiteNumber(dspRaw?.lossyCutoffKhz, 22.05, 4, 96),
        frequencyBands: {
          subBass: finiteNumber(bandsRaw?.subBass, 15, 0, 100),
          bass: finiteNumber(bandsRaw?.bass, 25, 0, 100),
          lowMid: finiteNumber(bandsRaw?.lowMid, 20, 0, 100),
          mid: finiteNumber(bandsRaw?.mid, 20, 0, 100),
          highMid: finiteNumber(bandsRaw?.highMid, 10, 0, 100),
          presence: finiteNumber(bandsRaw?.presence, 6, 0, 100),
          air: finiteNumber(bandsRaw?.air, 4, 0, 100),
        },
      };

      const ai = getGeminiClient();

      const promptText = `You are a senior forensic audio mastering and source-separation engineer inside AIM VAULT.
Analyze the provided audio recording and its measured ITU-R BS.1770-4 / 2048-pt FFT DSP telemetry to calibrate a 4-stem non-destructive forensic separator (Vocals, Drums, Bass, Instrumental) and produce an objective forensic provenance audit for each isolated stem.

Track Context:
- Title: ${songTitle}
- Artist: ${artist}
- Genre: ${genre}
- Filename: ${filename}
- Source Mode: ${sourceMode}

Measured Master DSP Telemetry:
- Duration: ${dsp.durationSeconds} s | Sample Rate: ${dsp.sampleRateHz} Hz | Channels: ${dsp.channels}
- Integrated Loudness: ${dsp.integratedLUFS} LUFS | True Peak: ${dsp.truePeakDb} dBTP | Crest Factor: ${dsp.crestFactorDb} dB
- Stereo Phase Correlation: ${dsp.phaseCorrelation} | Spectral Cutoff: ${dsp.lossyCutoffKhz} kHz
- 7-Band FFT Power Distribution (%): SubBass(20-60Hz)=${dsp.frequencyBands.subBass}, Bass(60-250Hz)=${dsp.frequencyBands.bass}, LowMid(250-500Hz)=${dsp.frequencyBands.lowMid}, Mid(500-2kHz)=${dsp.frequencyBands.mid}, HighMid(2-4kHz)=${dsp.frequencyBands.highMid}, Presence(4-6kHz)=${dsp.frequencyBands.presence}, Air(6-20kHz)=${dsp.frequencyBands.air}.

Requirements:
1. Output calibrated DSP separation parameters tailored to this audio's actual frequency balance, stereo imaging, and transient profile:
   - vocalLowCutHz (160 to 340), vocalHighCutHz (4500 to 8500), vocalCenterWeight (0.35 to 0.92)
   - bassCutoffHz (140 to 260), bassMonoLock (0.5 to 1.0)
   - drumTransientSensitivity (0.35 to 0.95), drumHighFreqBoost (0.2 to 0.85)
   - instrumentalVocalNotchDepth (0.45 to 0.95)
2. Provide a rigorous forensic assessment for all four stems ('vocals', 'drums', 'bass', 'instrumental'):
   - originAssessment: one of HUMAN_RECORDED, HYBRID_PROCESSED, AI_GENERATED, SAMPLE_LICENSED, UNVERIFIED
   - aiSynthesisLikelihood: integer 0-100 based strictly on observable acoustic cues (formant stability, vocoder smearing, quantization regularity, stereo noise floor, spectral brickwall roll-off)
   - estimatedHumanContribution: integer 0-100
   - estimatedMixEnergyPercent: integer 5-60 (the 4 stems should roughly sum near 100)
   - detectedElements: concise phrase describing what was heard/detected in this stem
   - forensicArtifacts: 2-3 specific technical observations (e.g. phase stability, harmonic overtones, transient snap, spectral cutoff, formant character)
   - verificationNote: concise recommendation for human forensic verification
3. Provide an overall verdict, bleedRiskLevel ('LOW' | 'MODERATE' | 'HIGH'), and recommendedAuditAction. Be objective and evidence-driven; never overclaim certainty.`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (validatedAudioBase64 && validatedAudioMime) {
        parts.push({
          inlineData: {
            mimeType: validatedAudioMime,
            data: validatedAudioBase64,
          },
        });
      }
      parts.push({ text: promptText });

      const stemSchema = {
        type: Type.OBJECT,
        properties: {
          stemKey: { type: Type.STRING, description: "One of 'vocals', 'drums', 'bass', 'instrumental'" },
          originAssessment: {
            type: Type.STRING,
            description:
              'One of HUMAN_RECORDED, HYBRID_PROCESSED, AI_GENERATED, SAMPLE_LICENSED, UNVERIFIED',
          },
          aiSynthesisLikelihood: { type: Type.INTEGER },
          estimatedHumanContribution: { type: Type.INTEGER },
          estimatedMixEnergyPercent: { type: Type.INTEGER },
          detectedElements: { type: Type.STRING },
          forensicArtifacts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          verificationNote: { type: Type.STRING },
        },
        required: [
          'stemKey',
          'originAssessment',
          'aiSynthesisLikelihood',
          'estimatedHumanContribution',
          'estimatedMixEnergyPercent',
          'detectedElements',
          'forensicArtifacts',
          'verificationNote',
        ],
      };

      const response = await callWithBackoff(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            systemInstruction:
              'You are an objective music forensics and DSP separation engine. Return strictly valid JSON matching the schema with precise acoustic observations.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                dspCalibration: {
                  type: Type.OBJECT,
                  properties: {
                    vocalLowCutHz: { type: Type.NUMBER },
                    vocalHighCutHz: { type: Type.NUMBER },
                    vocalCenterWeight: { type: Type.NUMBER },
                    bassCutoffHz: { type: Type.NUMBER },
                    bassMonoLock: { type: Type.NUMBER },
                    drumTransientSensitivity: { type: Type.NUMBER },
                    drumHighFreqBoost: { type: Type.NUMBER },
                    instrumentalVocalNotchDepth: { type: Type.NUMBER },
                    calibrationRationale: { type: Type.STRING },
                  },
                  required: [
                    'vocalLowCutHz',
                    'vocalHighCutHz',
                    'vocalCenterWeight',
                    'bassCutoffHz',
                    'bassMonoLock',
                    'drumTransientSensitivity',
                    'drumHighFreqBoost',
                    'instrumentalVocalNotchDepth',
                    'calibrationRationale',
                  ],
                },
                stems: {
                  type: Type.ARRAY,
                  items: stemSchema,
                },
                overallVerdict: { type: Type.STRING },
                bleedRiskLevel: { type: Type.STRING, description: 'One of LOW, MODERATE, HIGH' },
                recommendedAuditAction: { type: Type.STRING },
              },
              required: [
                'dspCalibration',
                'stems',
                'overallVerdict',
                'bleedRiskLevel',
                'recommendedAuditAction',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty forensic separation response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        model: 'gemini-4-hydrogen',
        analyzedAt: new Date().toISOString(),
        audioAttached: Boolean(validatedAudioBase64),
        result: parsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      let status = 500;
      let publicMessage = 'AI forensic separation failed while processing the audio request.';

      if (message.includes('GEMINI_API_KEY is not configured')) {
        status = 503;
        publicMessage = message;
      } else if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        status = 403;
        publicMessage =
          'Gemini API rejected credentials. Verify GEMINI_API_KEY in Settings > Secrets.';
      } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        status = 429;
        publicMessage =
          'Gemini API rate limit or quota reached. Please wait briefly or verify quota in Settings > Secrets.';
      } else if (err instanceof SyntaxError) {
        status = 502;
        publicMessage = 'Model response could not be parsed as structured forensic JSON.';
      }

      console.error('[AIM VAULT /api/audio/separate-forensics]', message);
      res.status(status).json({ error: publicMessage });
    }
  });

  /**
   * POST /api/audio/spectral-diff-advise
   * Accepts measured 4-stem cross-spectral STFT telemetry (phase coherence, sum cancellation dB,
   * sub-ms delay lag, harmonic divergence, and 7-band phase/delta metrics) and uses server-side
   * Gemini (gemini-4-hydrogen) to generate actionable mastering remediation steps & derivative IP forensics.
   */
  app.post('/api/audio/spectral-diff-advise', apiRateLimiter, async (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }

      const body = req.body as {
        songTitle?: unknown;
        artist?: unknown;
        scenarioLabel?: unknown;
        stems?: unknown;
      };

      if (!Array.isArray(body.stems) || body.stems.length === 0 || body.stems.length > 8) {
        res.status(400).json({
          error: 'stems must be a non-empty array of 1 to 8 measured stem telemetry objects.',
        });
        return;
      }

      const songTitle = sanitizeTextField(body.songTitle, 'Untitled Track');
      const artist = sanitizeTextField(body.artist, 'Unknown Artist');
      const scenarioLabel = sanitizeTextField(body.scenarioLabel, 'Original vs. Remix Comparison');

      const allowedStemKeys = new Set(['vocals', 'drums', 'bass', 'instrumental']);
      const sanitizedStems = body.stems.slice(0, 4).map((rawItem: unknown) => {
        const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<
          string,
          unknown
        >;
        const rawKey = typeof item.stemKey === 'string' ? item.stemKey.toLowerCase().trim() : '';
        const stemKey = allowedStemKeys.has(rawKey) ? rawKey : 'vocals';

        const bandsInput = Array.isArray(item.bands) ? item.bands.slice(0, 7) : [];
        const bands = bandsInput.map((bRaw: unknown) => {
          const b = (bRaw && typeof bRaw === 'object' ? bRaw : {}) as Record<string, unknown>;
          return {
            label: sanitizeTextField(b.label, 'Band', 40),
            deltaDb: finiteNumber(b.deltaDb, 0, -40, 40),
            meanPhaseDeg: finiteNumber(b.meanPhaseDeg, 0, -180, 180),
            coherence: finiteNumber(b.coherence, 1, 0, 1),
            cancellationRiskPct: finiteNumber(b.cancellationRiskPct, 0, 0, 100),
            harmonicDivergencePct: finiteNumber(b.harmonicDivergencePct, 0, 0, 100),
            status: sanitizeTextField(b.status, 'COHERENT', 24),
          };
        });

        return {
          stemKey,
          verdict: sanitizeTextField(item.verdict, 'PHASE_COHERENT', 32),
          phaseCoherence: finiteNumber(item.phaseCoherence, 1, 0, 1),
          phaseCancellationRiskPct: finiteNumber(item.phaseCancellationRiskPct, 0, 0, 100),
          sumCancellationDb: finiteNumber(item.sumCancellationDb, 0, -80, 12),
          nullResidualDb: finiteNumber(item.nullResidualDb, -96, -96, 24),
          harmonicDivergencePct: finiteNumber(item.harmonicDivergencePct, 0, 0, 100),
          logSpectralDistanceDb: finiteNumber(item.logSpectralDistanceDb, 0, 0, 60),
          centroidShiftHz: finiteNumber(item.centroidShiftHz, 0, -15000, 15000),
          detectedDelayMs: finiteNumber(item.detectedDelayMs, 0, -50, 50),
          appliedDelayMs: finiteNumber(item.appliedDelayMs, 0, -50, 50),
          invertedRemixPhase: Boolean(item.invertedRemixPhase),
          bands,
        };
      });

      const ai = getGeminiClient();
      const promptText = `You are a senior mastering engineer and forensic audio IP analyst inside AIM VAULT.
Review the measured 4-stem cross-spectral STFT diff telemetry comparing Original (A) vs. Remixed (B) stems for:
- Track: ${songTitle} by ${artist}
- Comparison Context: ${scenarioLabel}

Measured Stem-by-Stem Cross-Spectral Telemetry (JSON):
${JSON.stringify(sanitizedStems, null, 2)}

Deliver a concise, technically precise mastering remediation plan and derivative provenance assessment:
1. overallMasteringVerdict: 2-sentence engineering summary referencing actual measured dB, ms, and coherence figures.
2. derivativeClassification: one of IDENTICAL_MASTER, REMIX_DERIVATIVE, PHASE_FAULT_REMIX, NEURAL_RESYNTHESIS.
3. monoCompatibilityRisk: one of LOW, MODERATE, HIGH, CRITICAL.
4. remediationChecklist: 2 to 5 concrete stem-level mastering actions ordered by severity, specifying stemKey ('vocals' | 'drums' | 'bass' | 'instrumental'), priority ('CRITICAL' | 'HIGH' | 'MEDIUM'), issue, action, and exact targetParameters (e.g., polarity flip 180 deg, delay shift in ms, HPF/mono-bass frequency Hz, or EQ notch Hz/dB).
5. provenanceAdvisory: 1-2 sentences explaining whether the observed spectral and phase signatures indicate transparent mastering, bus-routing phase/delay faults, intentional harmonic saturation/remixing, or generative stem re-synthesis.`;

      const response = await callWithBackoff(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            systemInstruction:
              'You are a precision mastering and forensic audio engineer. Return strictly valid JSON matching the schema, citing only the measured telemetry provided.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                overallMasteringVerdict: { type: Type.STRING },
                derivativeClassification: {
                  type: Type.STRING,
                  description:
                    'One of IDENTICAL_MASTER, REMIX_DERIVATIVE, PHASE_FAULT_REMIX, NEURAL_RESYNTHESIS',
                },
                monoCompatibilityRisk: {
                  type: Type.STRING,
                  description: 'One of LOW, MODERATE, HIGH, CRITICAL',
                },
                remediationChecklist: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      stemKey: { type: Type.STRING },
                      priority: { type: Type.STRING },
                      issue: { type: Type.STRING },
                      action: { type: Type.STRING },
                      targetParameters: { type: Type.STRING },
                    },
                    required: ['stemKey', 'priority', 'issue', 'action', 'targetParameters'],
                  },
                },
                provenanceAdvisory: { type: Type.STRING },
              },
              required: [
                'overallMasteringVerdict',
                'derivativeClassification',
                'monoCompatibilityRisk',
                'remediationChecklist',
                'provenanceAdvisory',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty mastering advisory response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        model: 'gemini-4-hydrogen',
        analyzedAt: new Date().toISOString(),
        advisory: parsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      let status = 500;
      let publicMessage = 'AI spectral mastering review failed while processing telemetry.';

      if (message.includes('GEMINI_API_KEY is not configured')) {
        status = 503;
        publicMessage = message;
      } else if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        status = 403;
        publicMessage =
          'Gemini API rejected credentials. Verify GEMINI_API_KEY in Settings > Secrets.';
      } else if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        status = 429;
        publicMessage =
          'Gemini API rate limit or quota reached. Please wait briefly or verify quota in Settings > Secrets.';
      } else if (err instanceof SyntaxError) {
        status = 502;
        publicMessage = 'Model response could not be parsed as structured mastering JSON.';
      }

      console.error('[AIM VAULT /api/audio/spectral-diff-advise]', message);
      res.status(status).json({ error: publicMessage });
    }
  });

  // Catch oversized JSON body errors cleanly without stack exposure
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const errObj = err as { type?: string; status?: number };
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        error: 'Request body exceeds the 6 MB maximum allowed size.',
      });
      return;
    }
    if (err instanceof SyntaxError && errObj?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON body.' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      plugins: [
        {
          name: 'aim-vault-disable-hmr-ws-client',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs') || id.includes('@vite/client')) {
              return code.replace(
                /async connect\(handlers\)\s*\{[\s\S]*?throw e;\s*\}\s*\}/,
                'async connect() { return; }'
              );
            }
            return null;
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AIM VAULT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start AIM VAULT server:', err);
  process.exit(1);
});
