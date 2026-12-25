/**
 * AIM VAULT — Live Server-Side External Forensic & Cloud Storage Connectors
 *
 * Security invariants:
 * - All API keys & storage secrets stay exclusively in server-side process.env.
 * - Outbound URLs enforce HTTPS + strict host/IP SSRF blocking (no loopback, RFC1918, or metadata IPs).
 * - Never fakes live results: returns explicit CREDENTIALS_REQUIRED when env vars are unset.
 */

import crypto from 'node:crypto';
import net from 'node:net';
import { getAuthorityPublicKeyInfo } from './cryptoAuthority';

export type ConnectorId =
  | 'acrcloud'
  | 'cyanite'
  | 'acoustid'
  | 'musicbrainz'
  | 'c2pa_trust_anchor'
  | 's3_storage';

export interface ConnectorStatusSummary {
  providerId: ConnectorId;
  name: string;
  category: 'ai_detection' | 'fingerprinting' | 'metadata_lookup' | 'cryptography' | 'storage';
  mode: 'LIVE_READY' | 'CREDENTIALS_REQUIRED';
  configuredEnvVars: string[];
  missingEnvVars: string[];
  endpointHost: string;
}

export interface ConnectorProbeResult {
  providerId: ConnectorId;
  ok: boolean;
  mode: 'LIVE_PROBE' | 'CREDENTIALS_REQUIRED';
  httpStatus?: number;
  latencyMs: number;
  message: string;
  missingEnvVars?: string[];
  details?: Record<string, unknown>;
  checkedAt: string;
}

function isBlockedPrivateIp(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipType === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

export function validateSafeExternalHttpsUrl(rawUrl: string, allowedDomainSuffixes?: string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Malformed external endpoint URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS external endpoints are permitted.');
  }
  if (isBlockedPrivateIp(parsed.hostname)) {
    throw new Error('Blocked private, loopback, or metadata host address.');
  }
  if (allowedDomainSuffixes && allowedDomainSuffixes.length > 0) {
    const host = parsed.hostname.toLowerCase();
    const matched = allowedDomainSuffixes.some(
      suffix => host === suffix || host.endsWith(`.${suffix}`)
    );
    if (!matched) {
      throw new Error(`Host "${host}" is outside the permitted allowlist.`);
    }
  }
  return parsed;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Computes AWS Signature Version 4 headers for S3 / Cloudflare R2 / MinIO HTTPS HEAD probes.
 */
export function buildAwsSigV4Headers(params: {
  method: 'HEAD' | 'GET';
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now || new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const payloadHash = sha256Hex('');

  const canonicalUri = params.url.pathname || '/';
  const canonicalQuerystring = params.url.searchParams.toString();
  const host = params.url.host;
  const canonicalHeaders =
    `host:${host}\n` + `x-amz-content-sha256:${payloadHash}\n` + `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuerystring,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    Host: host,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function checkEnvVars(required: string[]): { configured: string[]; missing: string[] } {
  const configured: string[] = [];
  const missing: string[] = [];
  for (const key of required) {
    if ((process.env[key] || '').trim().length > 0) configured.push(key);
    else missing.push(key);
  }
  return { configured, missing };
}

export function getExternalConnectorsStatus(): ConnectorStatusSummary[] {
  const acr = checkEnvVars(['ACRCLOUD_HOST', 'ACRCLOUD_ACCESS_KEY', 'ACRCLOUD_ACCESS_SECRET']);
  const cyanite = checkEnvVars(['CYANITE_API_KEY']);
  const acoustid = checkEnvVars(['ACOUSTID_API_KEY']);
  const s3 = checkEnvVars([
    'S3_ENDPOINT',
    'S3_BUCKET',
    'S3_REGION',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ]);

  return [
    {
      providerId: 'acrcloud',
      name: 'ACRCloud AI Audio Forensic Detector',
      category: 'ai_detection',
      mode: acr.missing.length === 0 ? 'LIVE_READY' : 'CREDENTIALS_REQUIRED',
      configuredEnvVars: acr.configured,
      missingEnvVars: acr.missing,
      endpointHost: (process.env.ACRCLOUD_HOST || 'identify-us-west-2.acrcloud.com').trim(),
    },
    {
      providerId: 'cyanite',
      name: 'Cyanite AI Voice & Acoustic Analysis',
      category: 'ai_detection',
      mode: cyanite.missing.length === 0 ? 'LIVE_READY' : 'CREDENTIALS_REQUIRED',
      configuredEnvVars: cyanite.configured,
      missingEnvVars: cyanite.missing,
      endpointHost: 'api.cyanite.ai',
    },
    {
      providerId: 'acoustid',
      name: 'AcoustID / Chromaprint Fingerprint Engine',
      category: 'fingerprinting',
      mode: acoustid.missing.length === 0 ? 'LIVE_READY' : 'CREDENTIALS_REQUIRED',
      configuredEnvVars: acoustid.configured,
      missingEnvVars: acoustid.missing,
      endpointHost: 'api.acoustid.org',
    },
    {
      providerId: 'musicbrainz',
      name: 'MusicBrainz Canonical Recording Registry',
      category: 'metadata_lookup',
      mode: 'LIVE_READY',
      configuredEnvVars: ['PUBLIC_USER_AGENT'],
      missingEnvVars: [],
      endpointHost: 'musicbrainz.org',
    },
    {
      providerId: 'c2pa_trust_anchor',
      name: 'C2PA 2.1 Ed25519 Root Trust Anchor',
      category: 'cryptography',
      mode: 'LIVE_READY',
      configuredEnvVars: process.env.AIM_ED25519_PRIVATE_KEY_PEM
        ? ['AIM_ED25519_PRIVATE_KEY_PEM']
        : ['EPHEMERAL_SERVER_ED25519'],
      missingEnvVars: [],
      endpointHost: 'local://aim-vault-ed25519-authority',
    },
    {
      providerId: 's3_storage',
      name: 'S3 / Cloudflare R2 Master Archive Storage',
      category: 'storage',
      mode: s3.missing.length === 0 ? 'LIVE_READY' : 'CREDENTIALS_REQUIRED',
      configuredEnvVars: s3.configured,
      missingEnvVars: s3.missing,
      endpointHost: (process.env.S3_ENDPOINT || 's3.amazonaws.com').trim(),
    },
  ];
}

export async function probeExternalConnector(
  providerId: ConnectorId,
  queryHint?: string
): Promise<ConnectorProbeResult> {
  const t0 = Date.now();
  const checkedAt = new Date().toISOString();

  if (providerId === 'c2pa_trust_anchor') {
    const info = getAuthorityPublicKeyInfo();
    return {
      providerId,
      ok: true,
      mode: 'LIVE_PROBE',
      httpStatus: 200,
      latencyMs: Math.max(1, Date.now() - t0),
      message: `Live Ed25519 Root Authority active (${info.keyId}, ${info.keySource}).`,
      details: {
        algorithm: info.algorithm,
        keyId: info.keyId,
        keyFingerprint: info.keyFingerprint,
        keySource: info.keySource,
      },
      checkedAt,
    };
  }

  if (providerId === 'musicbrainz') {
    const safeQuery = (queryHint || 'Solitude').replace(/[^\w\s-]/g, '').trim().slice(0, 60) || 'Solitude';
    const url = validateSafeExternalHttpsUrl(
      `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(safeQuery)}&fmt=json&limit=1`,
      ['musicbrainz.org']
    );
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'AIM-VAULT/1.2.0 ( https://aim-vault.local )',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const json = (await res.json().catch(() => ({}))) as { count?: number };
      return {
        providerId,
        ok: res.ok,
        mode: 'LIVE_PROBE',
        httpStatus: res.status,
        latencyMs: Math.max(1, Date.now() - t0),
        message: res.ok
          ? `Live MusicBrainz API reachable (${json.count ?? 0} catalog matches for "${safeQuery}").`
          : `MusicBrainz API returned HTTP ${res.status}.`,
        details: { matchedRecordings: json.count ?? 0, query: safeQuery },
        checkedAt,
      };
    } catch (err: unknown) {
      return {
        providerId,
        ok: false,
        mode: 'LIVE_PROBE',
        latencyMs: Math.max(1, Date.now() - t0),
        message: `MusicBrainz probe failed: ${err instanceof Error ? err.message : 'Network error'}`,
        checkedAt,
      };
    }
  }

  if (providerId === 'acrcloud') {
    const check = checkEnvVars(['ACRCLOUD_HOST', 'ACRCLOUD_ACCESS_KEY', 'ACRCLOUD_ACCESS_SECRET']);
    if (check.missing.length > 0) {
      return {
        providerId,
        ok: false,
        mode: 'CREDENTIALS_REQUIRED',
        latencyMs: Math.max(1, Date.now() - t0),
        missingEnvVars: check.missing,
        message: `Configure server secrets (${check.missing.join(', ')}) in Settings > Secrets to enable live ACRCloud forensic identification.`,
        checkedAt,
      };
    }

    try {
      const rawHost = process.env.ACRCLOUD_HOST!.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      const url = validateSafeExternalHttpsUrl(`https://${rawHost}/v1/identify`, ['acrcloud.com']);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const stringToSign = ['POST', '/v1/identify', process.env.ACRCLOUD_ACCESS_KEY!, 'audio', '1', timestamp].join('\n');
      const signature = crypto
        .createHmac('sha1', process.env.ACRCLOUD_ACCESS_SECRET!)
        .update(stringToSign)
        .digest('base64');

      const form = new FormData();
      form.append('access_key', process.env.ACRCLOUD_ACCESS_KEY!);
      form.append('data_type', 'audio');
      form.append('signature_version', '1');
      form.append('signature', signature);
      form.append('timestamp', timestamp);
      form.append('sample_bytes', '0');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url.toString(), { method: 'POST', body: form, signal: controller.signal });
      clearTimeout(timeout);

      return {
        providerId,
        ok: res.status < 500,
        mode: 'LIVE_PROBE',
        httpStatus: res.status,
        latencyMs: Math.max(1, Date.now() - t0),
        message: `Live signed HMAC-SHA1 probe reached ${url.hostname} (HTTP ${res.status}).`,
        checkedAt,
      };
    } catch (err: unknown) {
      return {
        providerId,
        ok: false,
        mode: 'LIVE_PROBE',
        latencyMs: Math.max(1, Date.now() - t0),
        message: `ACRCloud probe error: ${err instanceof Error ? err.message : 'Request failed'}`,
        checkedAt,
      };
    }
  }

  if (providerId === 'cyanite') {
    const check = checkEnvVars(['CYANITE_API_KEY']);
    if (check.missing.length > 0) {
      return {
        providerId,
        ok: false,
        mode: 'CREDENTIALS_REQUIRED',
        latencyMs: Math.max(1, Date.now() - t0),
        missingEnvVars: check.missing,
        message: 'Configure CYANITE_API_KEY in Settings > Secrets to enable live Cyanite GraphQL analysis.',
        checkedAt,
      };
    }

    try {
      const url = validateSafeExternalHttpsUrl('https://api.cyanite.ai/graphql', ['cyanite.ai']);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.CYANITE_API_KEY!.trim()}`,
        },
        body: JSON.stringify({ query: '{ __typename }' }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return {
        providerId,
        ok: res.ok,
        mode: 'LIVE_PROBE',
        httpStatus: res.status,
        latencyMs: Math.max(1, Date.now() - t0),
        message: res.ok
          ? 'Live Cyanite GraphQL API authenticated and reachable.'
          : `Cyanite API responded with HTTP ${res.status}.`,
        checkedAt,
      };
    } catch (err: unknown) {
      return {
        providerId,
        ok: false,
        mode: 'LIVE_PROBE',
        latencyMs: Math.max(1, Date.now() - t0),
        message: `Cyanite probe error: ${err instanceof Error ? err.message : 'Request failed'}`,
        checkedAt,
      };
    }
  }

  if (providerId === 'acoustid') {
    const check = checkEnvVars(['ACOUSTID_API_KEY']);
    if (check.missing.length > 0) {
      return {
        providerId,
        ok: false,
        mode: 'CREDENTIALS_REQUIRED',
        latencyMs: Math.max(1, Date.now() - t0),
        missingEnvVars: check.missing,
        message: 'Configure ACOUSTID_API_KEY in Settings > Secrets to enable live Chromaprint fingerprint lookups.',
        checkedAt,
      };
    }

    try {
      const url = validateSafeExternalHttpsUrl('https://api.acoustid.org/v2/lookup', ['acoustid.org']);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const body = new URLSearchParams({
        client: process.env.ACOUSTID_API_KEY!.trim(),
        duration: '180',
        fingerprint: 'AQAA',
      });
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return {
        providerId,
        ok: res.status < 500,
        mode: 'LIVE_PROBE',
        httpStatus: res.status,
        latencyMs: Math.max(1, Date.now() - t0),
        message: `Live AcoustID endpoint responded with HTTP ${res.status}.`,
        checkedAt,
      };
    } catch (err: unknown) {
      return {
        providerId,
        ok: false,
        mode: 'LIVE_PROBE',
        latencyMs: Math.max(1, Date.now() - t0),
        message: `AcoustID probe error: ${err instanceof Error ? err.message : 'Request failed'}`,
        checkedAt,
      };
    }
  }

  // S3 / Cloudflare R2 Object Storage
  const s3Check = checkEnvVars([
    'S3_ENDPOINT',
    'S3_BUCKET',
    'S3_REGION',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ]);
  if (s3Check.missing.length > 0) {
    return {
      providerId,
      ok: false,
      mode: 'CREDENTIALS_REQUIRED',
      latencyMs: Math.max(1, Date.now() - t0),
      missingEnvVars: s3Check.missing,
      message: `Configure server storage secrets (${s3Check.missing.join(', ')}) in Settings > Secrets for live S3/R2 SigV4 verification.`,
      checkedAt,
    };
  }

  try {
    const rawEndpoint = process.env.S3_ENDPOINT!.trim().replace(/\/+$/, '');
    const bucket = encodeURIComponent(process.env.S3_BUCKET!.trim());
    const url = validateSafeExternalHttpsUrl(
      `${rawEndpoint.startsWith('https://') ? rawEndpoint : `https://${rawEndpoint}`}/${bucket}`
    );
    const headers = buildAwsSigV4Headers({
      method: 'HEAD',
      url,
      region: process.env.S3_REGION!.trim(),
      accessKeyId: process.env.S3_ACCESS_KEY_ID!.trim(),
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!.trim(),
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url.toString(), { method: 'HEAD', headers, signal: controller.signal });
    clearTimeout(timeout);
    return {
      providerId,
      ok: res.ok,
      mode: 'LIVE_PROBE',
      httpStatus: res.status,
      latencyMs: Math.max(1, Date.now() - t0),
      message: res.ok
        ? `Live AWS SigV4 HEAD verified bucket "${process.env.S3_BUCKET!.trim()}" at ${url.hostname}.`
        : `S3/R2 SigV4 HEAD returned HTTP ${res.status}.`,
      checkedAt,
    };
  } catch (err: unknown) {
    return {
      providerId,
      ok: false,
      mode: 'LIVE_PROBE',
      latencyMs: Math.max(1, Date.now() - t0),
      message: `S3/R2 probe error: ${err instanceof Error ? err.message : 'Request failed'}`,
      checkedAt,
    };
  }
}

const ALLOWED_STORAGE_EXTENSIONS = new Set([
  '.wav',
  '.flac',
  '.mp3',
  '.aif',
  '.aiff',
  '.ogg',
  '.json',
  '.zip',
]);

/**
 * Produces a traversal-safe S3/R2 object key bound to the song & SHA-256 prefix.
 */
export function sanitizeStorageObjectKey(params: {
  filename: string;
  songId?: string;
  sha256?: string;
}): string {
  const rawBase = params.filename.replace(/\\/g, '/').split('/').pop() || 'master.wav';
  const dotIdx = rawBase.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawBase.slice(dotIdx).toLowerCase() : '.wav';
  const ext = ALLOWED_STORAGE_EXTENSIONS.has(rawExt) ? rawExt : '.wav';
  const stemName = (dotIdx >= 0 ? rawBase.slice(0, dotIdx) : rawBase)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^[_.-]+/, '')
    .slice(0, 80) || 'audio_master';

  const safeSong = (params.songId || 'vault_general')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'vault_general';

  const shaPrefix =
    params.sha256 && /^[a-fA-F0-9]{64}$/.test(params.sha256)
      ? params.sha256.toLowerCase().slice(0, 12)
      : crypto.randomBytes(6).toString('hex');

  return `aim-vault/masters/${safeSong}/${shaPrefix}_${stemName}${ext}`;
}

function encodeRfc3986(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Generates an authentic AWS Signature Version 4 Query-String Presigned URL (PUT or GET)
 * compatible with Amazon S3, Cloudflare R2, and MinIO.
 */
export function buildAwsSigV4PresignedUrl(params: {
  method: 'PUT' | 'GET';
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresInSeconds?: number;
  now?: Date;
}): string {
  const now = params.now || new Date();
  const expires = Math.max(60, Math.min(900, Math.round(params.expiresInSeconds ?? 300)));
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 's3';
  const credentialScope = `${dateStamp}/${params.region}/${service}/aws4_request`;
  const host = params.url.host;

  const canonicalUri = params.url.pathname
    .split('/')
    .map(seg => encodeRfc3986(decodeURIComponent(seg)))
    .join('/') || '/';

  const queryEntries: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${params.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryEntries.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQuerystring = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQuerystring,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return `${params.url.origin}${canonicalUri}?${canonicalQuerystring}&X-Amz-Signature=${signature}`;
}

export interface PresignedUploadResponse {
  configured: boolean;
  mode: 'LIVE_PRESIGNED' | 'CREDENTIALS_REQUIRED';
  missingEnvVars?: string[];
  message: string;
  objectKey?: string;
  bucket?: string;
  region?: string;
  endpointHost?: string;
  uploadUrl?: string;
  downloadUrl?: string;
  expiresInSeconds?: number;
  expiresAt?: string;
  requiredHeaders?: Record<string, string>;
}

export function createPresignedStorageUpload(params: {
  filename: string;
  contentType?: string;
  sizeBytes?: number;
  sha256?: string;
  songId?: string;
  expiresInSeconds?: number;
}): PresignedUploadResponse {
  const s3Check = checkEnvVars([
    'S3_ENDPOINT',
    'S3_BUCKET',
    'S3_REGION',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
  ]);
  const objectKey = sanitizeStorageObjectKey({
    filename: params.filename,
    songId: params.songId,
    sha256: params.sha256,
  });

  if (s3Check.missing.length > 0) {
    return {
      configured: false,
      mode: 'CREDENTIALS_REQUIRED',
      missingEnvVars: s3Check.missing,
      objectKey,
      message: `Configure server storage secrets (${s3Check.missing.join(', ')}) in Settings > Secrets or .env to mint live S3/R2 SigV4 presigned upload URLs.`,
    };
  }

  const rawEndpoint = process.env.S3_ENDPOINT!.trim().replace(/\/+$/, '');
  const bucket = process.env.S3_BUCKET!.trim();
  const region = process.env.S3_REGION!.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID!.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!.trim();

  const encodedPath = objectKey.split('/').map(encodeURIComponent).join('/');
  const targetUrl = validateSafeExternalHttpsUrl(
    `${rawEndpoint.startsWith('https://') ? rawEndpoint : `https://${rawEndpoint}`}/${encodeURIComponent(bucket)}/${encodedPath}`
  );

  const now = new Date();
  const expiresInSeconds = Math.max(60, Math.min(900, Math.round(params.expiresInSeconds ?? 300)));

  const uploadUrl = buildAwsSigV4PresignedUrl({
    method: 'PUT',
    url: targetUrl,
    region,
    accessKeyId,
    secretAccessKey,
    expiresInSeconds,
    now,
  });

  const downloadUrl = buildAwsSigV4PresignedUrl({
    method: 'GET',
    url: targetUrl,
    region,
    accessKeyId,
    secretAccessKey,
    expiresInSeconds: 900,
    now,
  });

  const safeContentType =
    params.contentType && /^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/.test(params.contentType.trim())
      ? params.contentType.trim()
      : 'application/octet-stream';

  return {
    configured: true,
    mode: 'LIVE_PRESIGNED',
    message: `Minted short-lived AWS SigV4 presigned PUT URL for "${objectKey}" (${expiresInSeconds}s TTL).`,
    objectKey,
    bucket,
    region,
    endpointHost: targetUrl.hostname,
    uploadUrl,
    downloadUrl,
    expiresInSeconds,
    expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString(),
    requiredHeaders: {
      'Content-Type': safeContentType,
    },
  };
}

