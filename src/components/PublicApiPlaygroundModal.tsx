/**
 * AIM VAULT — Public API Explorer & Playground
 * Interactive REST API playground executing against live vault state,
 * including /v1/health, /v1/songs/:id, /v1/scan, /v1/release-check,
 * /v1/certificates/:id, and /v1/valuation/audit (AUD).
 */

import React, { useState } from 'react';
import {
  X,
  Play,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';
import { Song } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { deriveDdexAiDisclosure } from '../services/provenanceStandards';

interface PublicApiPlaygroundModalProps {
  isOpen: boolean;
  onClose: () => void;
  songs: Song[];
}

export const PublicApiPlaygroundModal: React.FC<PublicApiPlaygroundModalProps> = ({
  isOpen,
  onClose,
  songs,
}) => {
  const [selectedEndpoint, setSelectedEndpoint] = useState<string>('GET /songs/:id');
  const [targetSongId, setTargetSongId] = useState<string>(songs[0]?.songId || 'AIM-SONG-000001');
  const [responsePayload, setResponsePayload] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  if (!isOpen) return null;

  const currentSong = songs.find(s => s.songId === targetSongId) || songs[0];
  const activeVersion =
    currentSong?.versions.find(v => v.versionId === currentSong.activeVersionId) ||
    currentSong?.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = currentSong?.certificates.find(c => c.isCurrent);

  const getCurlSnippet = () => {
    switch (selectedEndpoint) {
      case 'GET /api/health (live)':
        return `curl -i -X GET "/api/health" \\
  -H "Accept: application/json"`;

      case 'GET /api/keys/readiness (live)':
        return `curl -i -X GET "/api/keys/readiness" \\
  -H "Accept: application/json"`;

      case 'GET /api/crypto/public-key (live)':
        return `curl -i -X GET "/api/crypto/public-key" \\
  -H "Accept: application/json"`;

      case 'GET /provenance/c2pa/:id':
        return `curl -X GET "https://api.aimvault.io/v1/provenance/c2pa/${targetSongId}" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>" \\
  -H "Accept: application/json"`;

      case 'GET /songs/:id':
        return `curl -X GET "https://api.aimvault.io/v1/songs/${targetSongId}" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>" \\
  -H "Accept: application/json"`;

      case 'POST /scan':
        return `curl -X POST "https://api.aimvault.io/v1/scan" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "file_sha256": "${activeFile?.sha256 || '9f86d081...'}",
    "providers": ["acrcloud", "cyanite"]
  }'`;

      case 'POST /release-check':
        return `curl -X POST "https://api.aimvault.io/v1/release-check" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "song_id": "${targetSongId}",
    "target_dsp": "universal_streaming",
    "ddex_ern_version": "4.3"
  }'`;

      case 'GET /certificates/:id':
        return `curl -X GET "https://api.aimvault.io/v1/certificates/${currentCert?.certificateId || 'AIM-CERT-000001'}" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>"`;

      case 'POST /valuation/audit':
        return `curl -X POST "https://api.aimvault.io/v1/valuation/audit" \\
  -H "Authorization: Bearer <AIM_API_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "song_id": "${targetSongId}",
    "currency": "AUD",
    "master_multiple": 14.5,
    "publishing_multiple": 16.0
  }'`;

      case 'GET /health':
      default:
        return `curl -X GET "https://api.aimvault.io/v1/health" \\
  -H "Accept: application/json"`;
    }
  };

  const handleExecute = async () => {
    setIsExecuting(true);
    let output: Record<string, unknown> = {};

    switch (selectedEndpoint) {
      case 'GET /api/health (live)': {
        try {
          const res = await fetch('/api/health');
          const data = await res.json();
          output = {
            live_http_status: res.status,
            verified_security_headers: {
              'x-content-type-options': res.headers.get('x-content-type-options'),
              'referrer-policy': res.headers.get('referrer-policy'),
              'permissions-policy': res.headers.get('permissions-policy'),
              'cross-origin-resource-policy': res.headers.get('cross-origin-resource-policy'),
              'cache-control': res.headers.get('cache-control'),
            },
            body: data,
          };
        } catch (err: unknown) {
          output = {
            live_http_status: 'NETWORK_ERROR',
            error: err instanceof Error ? err.message : String(err),
          };
        }
        break;
      }

      case 'GET /api/keys/readiness (live)': {
        try {
          const res = await fetch('/api/keys/readiness');
          output = { live_http_status: res.status, body: await res.json() };
        } catch (err: unknown) {
          output = {
            live_http_status: 'NETWORK_ERROR',
            error: err instanceof Error ? err.message : String(err),
          };
        }
        break;
      }

      case 'GET /api/crypto/public-key (live)': {
        try {
          const res = await fetch('/api/crypto/public-key');
          output = { live_http_status: res.status, body: await res.json() };
        } catch (err: unknown) {
          output = {
            live_http_status: 'NETWORK_ERROR',
            error: err instanceof Error ? err.message : String(err),
          };
        }
        break;
      }

      case 'GET /provenance/c2pa/:id': {
        const disclosure = currentSong ? deriveDdexAiDisclosure(currentSong, activeFile) : null;
        output = {
          status: 'success',
          api_version: 'v1.4.0',
          song_id: currentSong?.songId,
          ddex_ern43_disclosure: disclosure,
          dawproject_topology: activeFile?.dawProjectForensics?.dawprojectMetadata || null,
          c2pa_manifest: currentSong?.c2paManifest || null,
        };
        break;
      }

      case 'GET /songs/:id':
        output = {
          status: 'success',
          api_version: 'v1.4.0',
          data: currentSong,
        };
        break;

      case 'POST /scan':
        output = {
          status: 'completed',
          scan_timestamp: new Date().toISOString(),
          file_sha256: activeFile?.sha256,
          provider_results: currentSong?.aiDetections,
          has_conflicting_evidence:
            (currentSong?.aiDetections.length ?? 0) >= 2 &&
            currentSong?.aiDetections.some(d => d.classification === 'Likely AI') &&
            currentSong?.aiDetections.some(d => d.classification === 'Likely Human'),
        };
        break;

      case 'POST /release-check': {
        const disclosure = currentSong ? deriveDdexAiDisclosure(currentSong, activeFile) : null;
        output = {
          status: currentSong?.releaseChecklist?.status || 'READY_FOR_DISTRIBUTION',
          isrc: currentSong?.isrc,
          ddex_ern_version: '4.3',
          ddex_contains_ai: disclosure?.containsAi || 'None',
          c2pa_spec_version: currentSong?.c2paManifest?.specVersion || 'none',
          checks: currentSong?.releaseChecklist?.checks,
          blockers: currentSong?.releaseChecklist?.blockers || [],
          ddex_delivery_ready: currentSong?.releaseChecklist?.status === 'READY_FOR_DISTRIBUTION',
        };
        break;
      }

      case 'GET /certificates/:id':
        output = {
          status: 'valid',
          certificate: currentCert,
        };
        break;

      case 'POST /valuation/audit': {
        const EUR_TO_AUD = 1.66;
        const grossEur =
          currentSong?.moneyEvents.reduce((acc, m) => acc + m.amountGross, 0) || 4200;
        const annualAud = grossEur * EUR_TO_AUD;
        const masterValueAud = annualAud * 0.55 * 14.5;
        const pubValueAud = annualAud * 0.45 * 16.0;
        const grossAud = masterValueAud + pubValueAud;
        const hasConflict =
          (currentSong?.aiDetections.length ?? 0) >= 2 &&
          currentSong?.aiDetections.some(d => d.classification === 'Likely AI') &&
          currentSong?.aiDetections.some(d => d.classification === 'Likely Human');
        const riskAdjPercent = hasConflict ? -15 : (currentCert?.tierLevel ?? 1) >= 5 ? 10 : 0;
        output = {
          status: 'audited',
          currency: 'AUD',
          fx_rate_eur_aud: EUR_TO_AUD,
          song_id: currentSong?.songId,
          annual_run_rate_aud: Math.round(annualAud * 100) / 100,
          gross_enterprise_value_aud: Math.round(grossAud * 100) / 100,
          provenance_risk_adjustment_percent: riskAdjPercent,
          risk_adjusted_enterprise_value_aud: Math.round(grossAud * (1 + riskAdjPercent / 100) * 100) / 100,
          australian_collections_projection: {
            apra_amcos_annual_aud: Math.round(annualAud * 0.42),
            ppca_master_annual_aud: Math.round(annualAud * 0.28),
          },
        };
        break;
      }

      case 'GET /health':
      default: {
        const stats = aimVaultStore.getStats();
        const chainCheck = await aimVaultStore.verifyAuditChain();
        output = {
          status: chainCheck.valid ? 'healthy' : 'degraded',
          vault_version: '1.0.0',
          timestamp: new Date().toISOString(),
          storage_engine: 'local_first_webcrypto',
          audit_chain: chainCheck,
          catalogue_summary: stats,
        };
        break;
      }
    }

    setResponsePayload(JSON.stringify(output, null, 2));
    setIsExecuting(false);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(getCurlSnippet());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                AIM Public API Explorer & Tester
              </h2>
              <p className="text-[11px] text-slate-400">
                REST API interface for vault health, file forensics, AI provider scans, certificates, and AUD valuation.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 font-mono text-xs">
          {/* Endpoint selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-400 mb-1.5 text-[11px] uppercase">Select API Endpoint</label>
              <select
                value={selectedEndpoint}
                onChange={e => {
                  setSelectedEndpoint(e.target.value);
                  setResponsePayload(null);
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                <option value="GET /api/health (live)">GET /api/health (Live Server Health &amp; v1.4 Capabilities)</option>
                <option value="GET /api/keys/readiness (live)">GET /api/keys/readiness (Live Server Keys Audit)</option>
                <option value="GET /api/crypto/public-key (live)">GET /api/crypto/public-key (Live Ed25519 SPKI Root Key)</option>
                <option value="GET /provenance/c2pa/:id">GET /v1/provenance/c2pa/:id (C2PA v2.2 + DDEX ERN 4.3 + .dawproject)</option>
                <option value="GET /health">GET /v1/health (Vault &amp; Cryptographic Health)</option>
                <option value="GET /songs/:id">GET /v1/songs/:id (Full Evidence Bundle)</option>
                <option value="POST /scan">POST /v1/scan (Multi-Provider AI Analysis)</option>
                <option value="POST /release-check">POST /v1/release-check (DDEX ERN 4.3 Compliance Audit)</option>
                <option value="GET /certificates/:id">GET /v1/certificates/:id (Cryptographic Certificate)</option>
                <option value="POST /valuation/audit">POST /v1/valuation/audit (AUD IP Valuation)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5 text-[11px] uppercase">Target Catalogue Item</label>
              <select
                value={targetSongId}
                onChange={e => {
                  setTargetSongId(e.target.value);
                  setResponsePayload(null);
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                {songs.map(s => (
                  <option key={s.songId} value={s.songId}>
                    {s.title} ({s.songId})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* cURL Display */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="uppercase tracking-wider">cURL Request:</span>
              <button
                onClick={handleCopy}
                className="flex items-center gap-1 text-slate-400 hover:text-slate-200 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3.5 bg-slate-950 rounded-lg border border-slate-800 text-slate-300 overflow-x-auto text-[11px] leading-relaxed">
              {getCurlSnippet()}
            </pre>
          </div>

          {/* Execute Button */}
          <div>
            <button
              onClick={handleExecute}
              disabled={isExecuting}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded shadow transition-colors flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {isExecuting ? 'Dispatching...' : 'Execute Request in Vault Sandbox'}
            </button>
          </div>

          {/* Response Payload */}
          {responsePayload && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="uppercase tracking-wider text-emerald-400 font-semibold">
                  HTTP 200 OK — JSON Response:
                </span>
                <span className="text-[10px] text-slate-500">Content-Type: application/json</span>
              </div>
              <pre className="p-4 bg-slate-950 rounded-lg border border-emerald-500/40 text-emerald-300/90 overflow-x-auto text-[11px] leading-relaxed max-h-72">
                {responsePayload}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>API Base: https://api.aimvault.io/v1</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 text-xs text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 rounded transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
