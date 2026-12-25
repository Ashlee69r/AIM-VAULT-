/**
 * AIM VAULT — Cryptographic Certificate of Evidence Integrity
 * Displays the tamper-evident certificate with mathematical SHA-256 verification,
 * live Server Ed25519 Root Authority counter-signing & verification,
 * examined file digests, and legal non-ownership disclaimers.
 */

import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  AlertTriangle,
  Award,
  Download,
  Printer,
  CheckCircle2,
  Lock,
  Hash,
  KeyRound,
  Loader2,
} from 'lucide-react';
import { AimCertificate, Song } from '../types/aim';
import { verifyCertificateSignature } from '../services/crypto';
import {
  buildPrintableCertificateHtml,
  downloadPrintableHtmlDossier,
  printHtmlDocumentViaHiddenIframe,
} from '../services/pdfReportExport';

interface Ed25519AttestationReceipt {
  attestationId: string;
  algorithm: 'Ed25519';
  keyId: string;
  keyFingerprint: string;
  payloadSha256: string;
  signatureBase64: string;
  c2paClaimUrn: string;
  signedAt: string;
  publicKeyPem: string;
}

interface CertificateModalProps {
  certificate: AimCertificate | null;
  song: Song | null;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  certificate,
  song,
  onClose,
}) => {
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSignatureValid, setIsSignatureValid] = useState<boolean | null>(null);

  // Phase 2: Live Server-Side Ed25519 Counter-Signature
  const [ed25519Busy, setEd25519Busy] = useState(false);
  const [ed25519Receipt, setEd25519Receipt] = useState<Ed25519AttestationReceipt | null>(null);
  const [ed25519VerifyState, setEd25519VerifyState] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    setEd25519Receipt(null);
    setEd25519VerifyState(null);
    if (certificate) {
      setIsVerifying(true);
      setIsSignatureValid(null);
      verifyCertificateSignature(certificate)
        .then(valid => {
          setIsSignatureValid(valid);
        })
        .catch(() => {
          setIsSignatureValid(false);
        })
        .finally(() => setIsVerifying(false));
    }
  }, [certificate]);

  if (!certificate || !song) return null;

  const isTampered = !isVerifying && isSignatureValid === false;

  const buildCanonicalCertificatePayload = () => ({
    certificateId: certificate.certificateId,
    songId: certificate.songId,
    versionId: certificate.versionId,
    tier: certificate.tier,
    tierLevel: certificate.tierLevel,
    versionNumber: certificate.versionNumber,
    issuedAt: certificate.issuedAt,
    issuer: certificate.issuer,
    signatureHash: certificate.signatureHash,
    examinedHashes: certificate.examinedHashes,
  });

  const handleCounterSignEd25519 = async () => {
    setEd25519Busy(true);
    setEd25519VerifyState(null);
    try {
      const payload = buildCanonicalCertificatePayload();
      const res = await fetch('/api/crypto/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'AIM_CERTIFICATE',
          entityId: certificate.certificateId,
          payload,
        }),
      });
      const data = (await res.json()) as Ed25519AttestationReceipt & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Server Ed25519 signing failed.');
      setEd25519Receipt(data);

      // Immediately verify via /api/crypto/verify
      const vRes = await fetch('/api/crypto/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload,
          signatureBase64: data.signatureBase64,
          publicKeyPem: data.publicKeyPem,
        }),
      });
      const vData = (await vRes.json()) as { valid?: boolean; reason?: string };
      setEd25519VerifyState({
        ok: Boolean(vData.valid),
        message: vData.valid
          ? `Ed25519 Root Authority signature verified (${data.keyId}).`
          : vData.reason || 'Ed25519 signature verification failed.',
      });
    } catch (err: unknown) {
      setEd25519VerifyState({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach Ed25519 authority.',
      });
    } finally {
      setEd25519Busy(false);
    }
  };

  const handleDownloadJson = () => {
    const exportObj = ed25519Receipt
      ? { ...certificate, ed25519RootAttestation: ed25519Receipt }
      : certificate;
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', url);
    downloadAnchor.setAttribute(
      'download',
      `${certificate.certificateId}_${certificate.versionNumber}${ed25519Receipt ? '_ed25519' : ''}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintPdf = () => {
    const html = buildPrintableCertificateHtml({
      certificate,
      song,
      ed25519: ed25519Receipt,
    });
    printHtmlDocumentViaHiddenIframe(html);
  };

  const handleDownloadPrintableDossier = () => {
    const html = buildPrintableCertificateHtml({
      certificate,
      song,
      ed25519: ed25519Receipt,
    });
    downloadPrintableHtmlDossier(
      html,
      `${certificate.certificateId}_${certificate.versionNumber}_Printable_Certificate.html`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in print:p-0 print:bg-white">
      <div
        className={`bg-[#0b101c] border-2 ${
          isTampered ? 'border-rose-500/70' : 'border-emerald-500/40'
        } rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh] print:border-none print:shadow-none print:text-black print:bg-white`}
      >
        {/* Certificate Header Bar */}
        <div className="px-6 py-4 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200 truncate">
              Official Evidence Certificate · {certificate.certificateId}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCounterSignEd25519}
              disabled={ed25519Busy || isTampered}
              className="px-2.5 py-1 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap"
              title="Counter-sign this certificate with the live Server Ed25519 Root Authority"
            >
              {ed25519Busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5" />
              )}
              {ed25519Receipt ? 'Re-Sign Ed25519' : 'Counter-Sign Ed25519'}
            </button>
            <button
              onClick={handleDownloadJson}
              className="px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-800 border border-slate-700 rounded transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              onClick={handleDownloadPrintableDossier}
              className="px-2.5 py-1 text-xs font-mono text-sky-300 hover:text-sky-100 bg-sky-950/60 border border-sky-800 rounded transition-colors flex items-center gap-1.5"
              title="Download standalone archival printable certificate (.html)"
            >
              <Download className="w-3.5 h-3.5" />
              HTML
            </button>
            <button
              onClick={handlePrintPdf}
              className="px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-800 border border-slate-700 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap"
              title="Open Print / Save as PDF dialog for formal archival certificate"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 p-1 rounded transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Certificate Document Content */}
        <div className="p-8 overflow-y-auto space-y-6 print:p-0 font-sans">
          {/* Top Seal & Crest */}
          <div className="text-center space-y-2 border-b border-slate-800 pb-6 print:border-slate-300">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-500/10 border-2 border-emerald-400 text-emerald-400 mb-2">
              <ShieldCheck className="w-8 h-8" />
            </div>

            <div className="text-xs font-mono tracking-widest text-emerald-400 uppercase">
              AIM VAULT EVIDENCE &amp; PROVENANCE INFRASTRUCTURE
            </div>

            <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight print:text-black">
              CERTIFICATE OF EVIDENCE INTEGRITY
            </h1>

            <div className="text-sm font-semibold text-emerald-300 uppercase tracking-wider">
              {certificate.tier} ({certificate.versionNumber})
            </div>

            <div className="text-xs font-mono text-slate-400 print:text-slate-600">
              Certificate Identifier:{' '}
              <span className="font-bold text-slate-200 print:text-black">
                {certificate.certificateId}
              </span>
            </div>
          </div>

          {/* Subject Identification */}
          <div className="grid grid-cols-2 gap-4 text-xs font-mono bg-slate-900/50 p-4 rounded-lg border border-slate-800 print:bg-slate-50 print:border-slate-200">
            <div>
              <div className="text-slate-400 text-[10px] uppercase">Song Title</div>
              <div className="text-slate-100 font-bold text-sm mt-0.5 print:text-black">
                {song.title}
              </div>
            </div>

            <div>
              <div className="text-slate-400 text-[10px] uppercase">Artist / Ensemble</div>
              <div className="text-slate-100 font-bold text-sm mt-0.5 print:text-black">
                {song.artist}
              </div>
            </div>

            <div>
              <div className="text-slate-400 text-[10px] uppercase">Permanent Song ID</div>
              <div className="text-slate-300 mt-0.5">{song.songId}</div>
            </div>

            <div>
              <div className="text-slate-400 text-[10px] uppercase">Certified Version ID</div>
              <div className="text-slate-300 mt-0.5">{certificate.versionId}</div>
            </div>
          </div>

          {/* Examined Hashes Manifest */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5 print:text-black">
              <Hash className="w-3.5 h-3.5 text-emerald-400" />
              Examined Cryptographic Digest Manifest
            </h3>

            <div className="space-y-2 text-xs font-mono">
              <div className="p-3 bg-slate-900/80 rounded border border-slate-800 print:bg-slate-50 print:border-slate-200">
                <div className="text-slate-400 text-[10px] uppercase">Master Audio File SHA-256</div>
                <div className="text-emerald-400 font-semibold break-all mt-0.5 print:text-emerald-700">
                  {certificate.examinedHashes.fileSha256}
                </div>
              </div>

              {certificate.examinedHashes.lyricsSha256 && (
                <div className="p-3 bg-slate-900/80 rounded border border-slate-800 print:bg-slate-50 print:border-slate-200">
                  <div className="text-slate-400 text-[10px] uppercase">Lyrics Document SHA-256</div>
                  <div className="text-sky-400 font-semibold break-all mt-0.5 print:text-sky-700">
                    {certificate.examinedHashes.lyricsSha256}
                  </div>
                </div>
              )}

              {certificate.examinedHashes.evidenceSha256List.length > 0 && (
                <div className="p-3 bg-slate-900/80 rounded border border-slate-800 print:bg-slate-50 print:border-slate-200">
                  <div className="text-slate-400 text-[10px] uppercase">
                    Attached Supporting Evidence Hashes ({certificate.examinedHashes.evidenceSha256List.length})
                  </div>
                  {certificate.examinedHashes.evidenceSha256List.map((h, idx) => (
                    <div
                      key={idx}
                      className="text-slate-300 text-[11px] break-all mt-1 print:text-slate-800"
                    >
                      [{idx + 1}] {h}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Cryptographic Signature & Verification */}
          <div
            className={`p-4 rounded-lg border space-y-2 print:bg-slate-50 ${
              isTampered
                ? 'bg-rose-950/30 border-rose-500/70 print:border-rose-600'
                : 'bg-emerald-950/20 border-emerald-500/40 print:border-emerald-600'
            }`}
          >
            <div className="flex items-center justify-between text-xs gap-2">
              <span
                className={`font-semibold flex items-center gap-1.5 ${
                  isTampered
                    ? 'text-rose-300 print:text-rose-800'
                    : 'text-emerald-300 print:text-emerald-800'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Certificate Digital Signature (SHA-256 Ledger Digest)
              </span>
              {isVerifying || isSignatureValid === null ? (
                <span className="font-mono text-[11px] text-amber-300 font-bold flex items-center gap-1">
                  VERIFYING SHA-256...
                </span>
              ) : isSignatureValid ? (
                <span className="font-mono text-[11px] text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  MATHEMATICALLY VERIFIED
                </span>
              ) : (
                <span className="font-mono text-[11px] text-rose-400 font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  SIGNATURE MISMATCH — TAMPERED
                </span>
              )}
            </div>
            {isTampered && (
              <div className="text-[11px] text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded px-2.5 py-2 font-sans">
                The recomputed SHA-256 payload digest does not match this certificate&apos;s stored signature. Do not rely on this record until re-audited against the immutable vault ledger.
              </div>
            )}
            <div className="font-mono text-[11px] text-slate-300 break-all bg-slate-950/60 p-2.5 rounded border border-slate-800 print:text-black print:bg-white">
              {certificate.signatureHash}
            </div>
            <div className="text-[10px] font-mono text-slate-400 print:text-slate-600 flex items-center justify-between pt-1">
              <span>Authority: {certificate.issuer}</span>
              <span>Issued: {new Date(certificate.issuedAt).toUTCString()}</span>
            </div>
          </div>

          {/* Live Server Ed25519 Root Authority Counter-Signature */}
          {(ed25519Receipt || ed25519VerifyState) && (
            <div className="p-4 rounded-lg border border-sky-700/60 bg-sky-950/20 space-y-2 font-mono text-[11px] print:bg-slate-50 print:border-slate-300">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sky-300 flex items-center gap-1.5 print:text-black">
                  <KeyRound className="w-3.5 h-3.5" />
                  Live Ed25519 Root Authority Counter-Signature
                </span>
                {ed25519VerifyState && (
                  <span
                    className={`font-bold flex items-center gap-1 ${
                      ed25519VerifyState.ok ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {ed25519VerifyState.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    {ed25519VerifyState.ok ? 'ED25519 VERIFIED' : 'VERIFY FAILED'}
                  </span>
                )}
              </div>
              {ed25519Receipt && (
                <div className="space-y-1 text-slate-300 print:text-black">
                  <div className="break-all">
                    <span className="text-slate-500">C2PA URN:</span> {ed25519Receipt.c2paClaimUrn}
                  </div>
                  <div className="break-all">
                    <span className="text-slate-500">Key ID / SPKI SHA-256:</span> {ed25519Receipt.keyId} ({ed25519Receipt.keyFingerprint.slice(0, 20)}...)
                  </div>
                  <div className="break-all bg-slate-950/70 p-2 rounded border border-slate-800 text-amber-300 print:bg-white print:text-black">
                    {ed25519Receipt.signatureBase64}
                  </div>
                </div>
              )}
              {ed25519VerifyState && (
                <div className="text-[10px] text-slate-400">{ed25519VerifyState.message}</div>
              )}
            </div>
          )}

          {/* Non-Negotiable Legal Disclaimer */}
          <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800/80 text-[11px] text-slate-400 leading-relaxed print:bg-slate-50 print:border-slate-200 print:text-slate-700">
            <strong className="text-slate-200 print:text-black">Legal Non-Ownership Disclaimer:</strong>{' '}
            {certificate.legalDisclaimer}
          </div>
        </div>
      </div>
    </div>
  );
};
