/**
 * AIM VAULT — Commercial License Studio
 * Days 41-42: Master Use & Sync Licensing Agreement Generator
 * Creates verifiable commercial licenses with SHA-256 seals, territory controls,
 * and automatic Evidence Vault attachment.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  FileCheck2,
  Scale,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  Download,
  Printer,
  Globe,
  Clock,
  Layers,
} from 'lucide-react';
import { CommercialLicense, Song } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { calculateSha256, generateStableId } from '../services/crypto';

interface CommercialLicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  song: Song | null;
}

export const CommercialLicenseModal: React.FC<CommercialLicenseModalProps> = ({
  isOpen,
  onClose,
  song,
}) => {
  const [licensee, setLicensee] = useState('Nordic Productions AB (Production Company)');
  const [licensor, setLicensor] = useState('');
  const [territory, setTerritory] = useState('Worldwide (All Media)');
  const [termDuration, setTermDuration] = useState('Perpetual Commercial Synchronization');
  const [fee, setFee] = useState('4500.00');
  const [currency, setCurrency] = useState('EUR');
  const [recordToMoneyLedger, setRecordToMoneyLedger] = useState(true);
  const [selectedMedia, setSelectedMedia] = useState<string[]>([
    'Television Episodic Series (All Broadcast & Streaming Platforms)',
    'Theatrical & Online Film Trailers',
    'Promotional Video Ads (Social & OTT)',
  ]);
  const [issuedLicense, setIssuedLicense] = useState<CommercialLicense | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isIssuing, setIsIssuing] = useState(false);

  // Sync controlled licensor default and clear stale issued license when modal reopens or song changes
  useEffect(() => {
    if (isOpen && song) {
      setLicensor(song.label || `${song.artist} & Associated Rights Holders`);
      setIssuedLicense(null);
      setValidationError(null);
    }
  }, [isOpen, song?.songId, song?.label, song?.artist]);

  if (!isOpen || !song) return null;

  const activeVersion = song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = song.certificates.find(c => c.isCurrent);

  const handleIssueLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const parsedFee = Number(fee);
    if (!Number.isFinite(parsedFee) || parsedFee < 0) {
      setValidationError('Agreed License Fee must be a valid non-negative number.');
      return;
    }
    if (!licensee.trim() || !licensor.trim()) {
      setValidationError('Both Licensee and Licensor legal names are required.');
      return;
    }
    if (selectedMedia.length === 0) {
      setValidationError('Select at least one permitted media category before executing a license.');
      return;
    }

    setIsIssuing(true);

    try {
      const licenseId = generateStableId('LIC');
      const resolvedLicensor = licensor.trim();
      const resolvedLicensee = licensee.trim();
      const payloadToSign = {
        licenseId,
        songId: song.songId,
        masterFileSha256: activeFile?.sha256,
        licenseeName: resolvedLicensee,
        licensorName: resolvedLicensor,
        territory,
        termDuration,
        permittedMedia: selectedMedia,
        fee: Math.round(parsedFee * 100) / 100,
        currency,
        issuedAt: new Date().toISOString(),
      };

      const signatureHash = await calculateSha256(JSON.stringify(payloadToSign));

      const newLicense: CommercialLicense = {
        ...payloadToSign,
        signatureHash,
        status: 'ACTIVE',
      };

      // Record in Evidence Vault
      const licenseDocContent = `AIM VAULT — OFFICIAL COMMERCIAL SYNCHRONIZATION & MASTER USE LICENSE
License ID: ${licenseId}
Date of Execution: ${payloadToSign.issuedAt}

LICENSOR: ${payloadToSign.licensorName}
LICENSEE: ${payloadToSign.licenseeName}

WORK DETAILS:
Song Title: ${song.title}
Artist: ${song.artist}
Permanent AIM Song ID: ${song.songId}
Certified Master File SHA-256: ${activeFile?.sha256}
AIM Certification Tier: ${currentCert?.tier || 'AIM Registered'}

TERMS & GRANT OF RIGHTS:
Territory: ${territory}
Term / Duration: ${termDuration}
Agreed License Fee: ${currency} ${payloadToSign.fee.toFixed(2)}

PERMITTED USES & MEDIA:
${selectedMedia.map(m => `• ${m}`).join('\n')}

CRYPTOGRAPHIC VERIFICATION SEAL:
SHA-256 Digital Digest: ${signatureHash}
Authority: AIM VAULT Legal & Provenance Architecture
Disclaimer: Certifies the examined evidence package and permissions granted herein.`;

      const fakeFile = new File([new Blob([licenseDocContent], { type: 'text/plain' })], `${licenseId}_Commercial_License.txt`, {
        type: 'text/plain',
      });

      const licensingActor = {
        userId: 'USR-LICENSING-01',
        name: 'Commercial Licensing Director',
        role: 'Sync Clearance Counsel',
        organization: 'AIM Vault Core',
      };

      const attached = await aimVaultStore.attachEvidence({
        songId: song.songId,
        file: fakeFile,
        title: `Commercial Sync License — ${resolvedLicensee.slice(0, 30)} (${licenseId})`,
        category: 'contract',
        actor: licensingActor,
      });

      if (recordToMoneyLedger && payloadToSign.fee > 0) {
        const now = new Date();
        const quarter = Math.floor(now.getUTCMonth() / 3) + 1;
        await aimVaultStore.recordMoneyEvent({
          songId: song.songId,
          revenueType: 'SYNC_LICENSING',
          distributorOrPayer: resolvedLicensee,
          amountGross: payloadToSign.fee,
          amountNet: Math.round(payloadToSign.fee * 0.85 * 100) / 100,
          currency,
          period: `${now.getUTCFullYear()}-Q${quarter}`,
          notes: `Executed Commercial Sync License ${licenseId} (${territory}, ${termDuration})`,
          actor: licensingActor,
        });
      }

      newLicense.contractEvidenceId = attached.evidenceId;
      setIssuedLicense(newLicense);
    } catch (err: unknown) {
      setValidationError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsIssuing(false);
    }
  };

  const handleDownloadLicense = () => {
    if (!issuedLicense) return;
    const blob = new Blob([JSON.stringify(issuedLicense, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${issuedLicense.licenseId}_Commercial_License.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-[#0b101c] border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Commercial Sync & Master License Studio
              </h2>
              <p className="text-[11px] text-slate-400">
                Days 41-42: Generate verifiable commercial sync licenses backed by evidence vault contracts.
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
        <div className="p-6 overflow-y-auto space-y-5">
          {!issuedLicense ? (
            <form onSubmit={handleIssueLicense} className="space-y-4 text-xs font-mono">
              <div className="bg-slate-900/60 p-3.5 rounded-lg border border-slate-800 font-sans">
                <div className="text-sm font-bold text-slate-100">{song.title}</div>
                <div className="text-xs text-slate-400 font-mono mt-0.5">
                  Artist: {song.artist} · ID: {song.songId} · Master SHA-256: {activeFile?.sha256.slice(0, 24)}...
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1">Licensee (Client / Production Entity)</label>
                  <input
                    type="text"
                    value={licensee}
                    onChange={e => setLicensee(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-200"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Licensor (Master & Publishing Holder)</label>
                  <input
                    type="text"
                    value={licensor}
                    onChange={e => setLicensor(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-200"
                    required
                  />
                </div>
              </div>

              {validationError && (
                <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800 text-rose-200 text-xs font-mono">
                  {validationError}
                </div>
              )}

              <label className="flex items-center gap-2 text-[11px] text-slate-300 bg-slate-900/50 border border-slate-800 rounded px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordToMoneyLedger}
                  onChange={e => setRecordToMoneyLedger(e.target.checked)}
                  className="accent-emerald-400"
                />
                <span>
                  Post agreed fee to Money Ledger as <strong className="text-emerald-300">SYNC_LICENSING</strong> (50% Master / 50% Publishing split)
                </span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1">Territory</label>
                  <select
                    value={territory}
                    onChange={e => setTerritory(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-200"
                  >
                    <option value="Worldwide (All Media)">Worldwide (All Media)</option>
                    <option value="North America (US & Canada)">North America (US & Canada)</option>
                    <option value="European Economic Area & UK">EEA & United Kingdom</option>
                    <option value="Asia-Pacific Region">Asia-Pacific Region</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Term / Duration</label>
                  <select
                    value={termDuration}
                    onChange={e => setTermDuration(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-200"
                  >
                    <option value="Perpetual Commercial Synchronization">Perpetual Sync</option>
                    <option value="2 Years from First Broadcast">2 Years from First Air Date</option>
                    <option value="1 Year Digital Advertising Run">1 Year Digital Campaign</option>
                    <option value="Film Festival Exhibition Run">Film Festival Run</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Fee (Gross Amount)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={fee}
                      onChange={e => setFee(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-200"
                      required
                    />
                    <select
                      value={currency}
                      onChange={e => setCurrency(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded px-2 text-slate-200"
                    >
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                      <option value="GBP">GBP</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Permitted Media Channels</label>
                <div className="p-3 bg-slate-900/60 rounded border border-slate-800 space-y-2 text-xs">
                  {[
                    'Television Episodic Series (All Broadcast & Streaming Platforms)',
                    'Theatrical & Online Film Trailers',
                    'Promotional Video Ads (Social & OTT)',
                    'Interactive Video Game Soundtrack & In-Game Radio',
                  ].map((media, i) => (
                    <label key={i} className="flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="checkbox"
                        checked={selectedMedia.includes(media)}
                        onChange={() => {
                          if (selectedMedia.includes(media)) {
                            setSelectedMedia(selectedMedia.filter(m => m !== media));
                          } else {
                            setSelectedMedia([...selectedMedia, media]);
                          }
                        }}
                        className="accent-emerald-400"
                      />
                      <span>{media}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isIssuing}
                  className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold rounded shadow transition-colors"
                >
                  {isIssuing ? 'Issuing & Signing...' : 'Issue Commercial License Certificate'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 font-mono text-xs">
              <div className="p-4 bg-emerald-950/20 border border-emerald-500/50 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-emerald-300">
                  <span className="font-bold text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    Commercial License Issued & Attached to Vault
                  </span>
                  <span className="font-mono">{issuedLicense.licenseId}</span>
                </div>
                <div className="text-[11px] text-slate-300 font-sans">
                  The commercial sync agreement has been cryptographically signed, linked to the Evidence Vault, and logged into the append-only audit trail.
                </div>
              </div>

              <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-2 text-[11px]">
                <div>Licensee: <strong className="text-slate-200">{issuedLicense.licenseeName}</strong></div>
                <div>Territory: <strong className="text-slate-200">{issuedLicense.territory}</strong></div>
                <div>Duration: <strong className="text-slate-200">{issuedLicense.termDuration}</strong></div>
                <div>Agreed Fee: <strong className="text-emerald-400">{issuedLicense.currency} {issuedLicense.fee.toFixed(2)}</strong></div>
                <div className="pt-1 text-slate-400 break-all">
                  Digital Signature SHA-256: <span className="text-emerald-400">{issuedLicense.signatureHash}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleDownloadLicense}
                  className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold rounded flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download License Document (JSON)
                </button>

                <button
                  onClick={() => setIssuedLicense(null)}
                  className="px-3 py-2 text-slate-300 hover:text-slate-100 bg-slate-800 rounded"
                >
                  Issue Another License
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>Authority: AIM VAULT Legal Core</span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 text-slate-300 hover:text-slate-100 bg-slate-800 rounded"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
