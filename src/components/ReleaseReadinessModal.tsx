/**
 * AIM VAULT — Release Readiness Engine & Distributor Packager
 * Days 27-28: Master Audio Compliance, Metadata verification, 100% Rights clearance,
 * AI disclosure check, and DDEX Delivery Package Manifest generation.
 */

import React, { useState } from 'react';
import {
  X,
  PackageCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  FileCode2,
  ShieldCheck,
  ArrowRight,
  Disc,
} from 'lucide-react';
import { DistributionPackage, Song } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { calculateSha256, generateStableId } from '../services/crypto';
import { buildDdexErn43Xml, deriveDdexAiDisclosure } from '../services/provenanceStandards';

interface ReleaseReadinessModalProps {
  isOpen: boolean;
  onClose: () => void;
  song: Song | null;
  onOpenSongDetail: (songId: string) => void;
}

export const ReleaseReadinessModal: React.FC<ReleaseReadinessModalProps> = ({
  isOpen,
  onClose,
  song,
  onOpenSongDetail,
}) => {
  const [generatedPackage, setGeneratedPackage] = useState<DistributionPackage | null>(null);
  const [isPackaging, setIsPackaging] = useState(false);

  React.useEffect(() => {
    setGeneratedPackage(null);
  }, [song?.songId, isOpen]);

  if (!isOpen || !song) return null;

  const activeVersion = song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const currentCert = song.certificates.find(c => c.isCurrent);

  // Audits
  const totalComp = song.rightsParties.reduce((a, b) => a + b.compositionSplit, 0);
  const totalMaster = song.rightsParties.reduce((a, b) => a + b.masterSplit, 0);
  const is100PercentRights = Math.abs(totalComp - 100) < 0.01 && Math.abs(totalMaster - 100) < 0.01;

  const isAudioCompliant =
    activeFile &&
    (activeFile.qualityMetrics?.truePeakDb ?? 0) <= -1.0 &&
    (activeFile.qualityMetrics?.clippingInstances ?? 0) === 0 &&
    (activeFile.forensics?.bitDepth ?? 16) >= 24;

  const isMetadataComplete = !!(song.title && song.artist && song.genre && song.creationYear);
  const aiDisclosure = deriveDdexAiDisclosure(song, activeFile);
  const isAiDisclosed = !!song.aiCreation || aiDisclosure.containsAi === 'None';
  const isC2paAttached = !!song.c2paManifest;
  const isCertifiedTier = !!(currentCert && currentCert.tierLevel >= 5);

  const allPassed =
    isAudioCompliant &&
    isMetadataComplete &&
    is100PercentRights &&
    isAiDisclosed &&
    isC2paAttached &&
    isCertifiedTier;

  const handleGeneratePackage = async () => {
    setIsPackaging(true);
    try {
      const packageId = generateStableId('DELIVERY');
      const numericSeed = String(parseInt((activeFile?.sha256 || '12345678').slice(0, 10), 16)).padStart(10, '0');
      const isrc = song.isrc || `US-AIM-26-${numericSeed.slice(0, 5)}`;
      const upc = song.releaseChecklist?.upc || `8401${numericSeed.slice(0, 8)}`;

      const xmlSnippet = buildDdexErn43Xml({
        packageId,
        song,
        activeFile,
        isrc,
        upc,
        totalComp,
        totalMaster,
        certificateTier: currentCert?.tier || 'AIM Registered',
      });

      const manifestHash = await calculateSha256(xmlSnippet);

      const pkg: DistributionPackage = {
        packageId,
        songId: song.songId,
        versionId: activeVersion.versionId,
        isrc,
        upc,
        ddexStandard: 'DDEX ERN 4.3 (AVS ContainsAI + C2PA v2.2 Soft Bindings)',
        manifestSha256: manifestHash,
        deliveryStatus: 'PACKAGED',
        audioFileSha256: activeFile?.sha256 || '',
        c2paManifestId: song.c2paManifest?.manifestId || '',
        metadataXmlSnippet: xmlSnippet,
        generatedAt: new Date().toISOString(),
      };

      setGeneratedPackage(pkg);

      // Log audit event
      await aimVaultStore.logAuditEvent({
        actor: {
          userId: 'USR-RELEASE-MGR',
          name: 'Elena Rostova',
          role: 'Release Director',
          organization: 'AIM Vault Core',
        },
        entityType: 'song',
        entityId: song.songId,
        action: 'DISTRIBUTION_PACKAGE_GENERATED',
        newState: `DDEX ERN package ${packageId} generated with ISRC ${isrc}, UPC ${upc}, manifest hash ${manifestHash.slice(0, 16)}...`,
      });
    } finally {
      setIsPackaging(false);
    }
  };

  const handleDownloadXml = () => {
    if (!generatedPackage) return;
    const blob = new Blob([generatedPackage.metadataXmlSnippet], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${generatedPackage.packageId}_DDEX_ERN.xml`;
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
              <PackageCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-100">
                Release Readiness & Delivery Packager
              </h2>
              <p className="text-[11px] text-slate-400">
                Automated multi-point audit for Spotify, Apple Music, and Broadcast Sync clearance.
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
        <div className="p-6 overflow-y-auto space-y-6">
          <div className="flex items-center justify-between bg-slate-900/60 p-4 rounded-lg border border-slate-800">
            <div>
              <div className="text-sm font-bold text-slate-100">{song.title}</div>
              <div className="text-xs text-slate-400 font-mono mt-0.5">
                {song.artist} · ID: {song.songId} · Master: {activeVersion.versionName}
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] font-mono uppercase text-slate-400">Overall Readiness:</div>
              <div
                className={`text-xs font-mono font-bold flex items-center gap-1.5 mt-0.5 ${
                  allPassed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {allPassed ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    READY FOR DELIVERY
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    ACTION ITEMS REQUIRED
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Audit Matrix */}
          <div className="space-y-2 text-xs font-mono">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
              6-Point Release Verification Matrix:
            </div>

            {/* Check 1: Audio Compliance */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {isAudioCompliant ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>1. Master Audio DSP Compliance</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  True Peak: {activeFile?.qualityMetrics?.truePeakDb ?? 0} dBTP (Target &le; -1.0) · Bit Depth: {activeFile?.forensics?.bitDepth}-bit (Target &ge; 24) · Clips: {activeFile?.qualityMetrics?.clippingInstances ?? 0}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isAudioCompliant ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                {isAudioCompliant ? 'PASSED' : 'CHECK HEADROOM'}
              </span>
            </div>

            {/* Check 2: Metadata Complete */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {isMetadataComplete ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>2. Core Metadata & Identifiers</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  Title, Artist, Genre ({song.genre}), Year ({song.creationYear}), ISRC: {song.isrc || 'Pending assignment'}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isMetadataComplete ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                {isMetadataComplete ? 'PASSED' : 'INCOMPLETE'}
              </span>
            </div>

            {/* Check 3: 100% Split Rights */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {is100PercentRights ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>3. 100.0% Rights Split Accounting</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  Composition: {totalComp.toFixed(1)}% / 100% · Sound Recording Master: {totalMaster.toFixed(1)}% / 100%
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${is100PercentRights ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'}`}>
                {is100PercentRights ? '100% ACCOUNTED' : 'SPLITS MISMATCH'}
              </span>
            </div>

            {/* Check 4: AI Disclosure */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {isAiDisclosed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>4. AI Creation Disclosure & Detectors</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  DDEX ERN 4.3 <code className="text-sky-300">avs:ContainsAI={aiDisclosure.containsAi}</code> · Declared Tool: {song.aiCreation?.tool || 'None / Human'} · Human Share: {aiDisclosure.humanContributionPercent}% · Scans: {song.aiDetections.length}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isAiDisclosed ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                {isAiDisclosed ? 'DISCLOSED' : 'UNDECLARED'}
              </span>
            </div>

            {/* Check 5: C2PA Manifest */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {isC2paAttached ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>5. C2PA Content Credentials Manifest</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  {song.c2paManifest ? `Manifest: ${song.c2paManifest.manifestId} (${song.c2paManifest.signatureAlgorithm})` : 'No cryptographic C2PA manifest attached'}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isC2paAttached ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                {isC2paAttached ? 'ATTACHED' : 'OPTIONAL'}
              </span>
            </div>

            {/* Check 6: Certificate Tier */}
            <div className="p-3 bg-slate-950/80 rounded border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  {isCertifiedTier ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>6. AIM Certification Status</span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5 pl-6">
                  Current: {currentCert?.tier || 'AIM Registered'} (Target: Tier 5 AIM Evidence Verified or Tier 6 AIM Certified)
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isCertifiedTier ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                {isCertifiedTier ? 'QUALIFIED' : 'TIER 1-4'}
              </span>
            </div>
          </div>

          {/* Generated Package View */}
          {generatedPackage && (
            <div className="p-4 bg-emerald-950/20 border border-emerald-500/40 rounded-lg space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-300 flex items-center gap-2 font-mono">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  DDEX ERN 4.3 Package Manifest Generated
                </span>
                <span className="font-mono text-emerald-400 font-bold">{generatedPackage.packageId}</span>
              </div>

              <div className="text-[11px] font-mono text-slate-400">
                Package SHA-256 Digest: {generatedPackage.manifestSha256}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={handleDownloadXml}
                  className="px-3 py-1.5 text-xs font-mono font-medium text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download DDEX XML Manifest
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between">
          <button
            onClick={() => {
              onOpenSongDetail(song.songId);
              onClose();
            }}
            className="text-xs text-emerald-400 hover:underline inline-flex items-center gap-1"
          >
            Open in Song Workstation to Resolve Blockers
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleGeneratePackage}
            disabled={isPackaging}
            className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded shadow transition-colors inline-flex items-center gap-1.5"
          >
            <Disc className="w-3.5 h-3.5" />
            {isPackaging ? 'Packaging...' : 'Generate DDEX Delivery Manifest'}
          </button>
        </div>
      </div>
    </div>
  );
};
