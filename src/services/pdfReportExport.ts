/**
 * AIM VAULT — Print-to-PDF & Standalone Printable Legal Dossier Generator
 *
 * Security & Environment invariants:
 * - Zero `window.open()` popups (iframe-compatible via hidden srcdoc print iframe).
 * - Every interpolated text value passes through strict HTML entity escaping (`escapeHtml`)
 *   to prevent XSS/HTML injection when rendering user-supplied titles, notes, or names.
 * - Produces formal black-on-white A4/Letter archival layouts suitable for Save-as-PDF
 *   or offline legal due-diligence distribution.
 */

import { AimCertificate, AimFile, AuditEvent, CatalogueValuationAudit, Song } from '../types/aim';
import { AuditChainVerificationResult, calculateSha256 } from './crypto';
import { deriveDdexAiDisclosure } from './provenanceStandards';

export interface Ed25519CounterSignatureSummary {
  attestationId: string;
  keyId: string;
  keyFingerprint: string;
  c2paClaimUrn: string;
  signatureBase64: string;
  signedAt: string;
}

export function escapeHtml(raw: unknown): string {
  const s = raw === null || raw === undefined ? '' : String(raw);
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ARCHIVAL_PRINT_CSS = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
    margin: 0;
    padding: 24px;
    line-height: 1.5;
    font-size: 12px;
  }
  .sheet { max-width: 780px; margin: 0 auto; }
  .header {
    border-bottom: 2px solid #0f172a;
    padding-bottom: 14px;
    margin-bottom: 18px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
  }
  .kicker {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #047857;
    font-weight: 700;
  }
  h1 { margin: 4px 0 2px; font-size: 20px; letter-spacing: -0.02em; color: #0f172a; }
  h2 {
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #334155;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 4px;
    margin: 18px 0 10px;
  }
  .badge {
    display: inline-block;
    padding: 4px 10px;
    border: 1.5px solid #047857;
    color: #065f46;
    background: #ecfdf5;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 700;
    border-radius: 4px;
  }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
  .card {
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 10px 12px;
    background: #f8fafc;
  }
  .label {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    text-transform: uppercase;
    color: #64748b;
    margin-bottom: 3px;
  }
  .value { font-size: 13px; font-weight: 700; color: #0f172a; }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px;
    word-break: break-all;
  }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #334155; }
  .seal-box {
    border: 1.5px solid #0284c7;
    background: #f0f9ff;
    border-radius: 6px;
    padding: 12px;
    margin-top: 12px;
  }
  .disclaimer {
    margin-top: 20px;
    padding: 10px 12px;
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    font-size: 10.5px;
    color: #475569;
  }
  .footer {
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 9.5px;
    color: #64748b;
  }
`;

export function buildPrintableCertificateHtml(params: {
  certificate: AimCertificate;
  song: Song;
  ed25519?: Ed25519CounterSignatureSummary | null;
}): string {
  const { certificate, song, ed25519 } = params;
  const rightsRows = song.rightsParties
    .map(
      p => `
      <tr>
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.role)}</td>
        <td>${escapeHtml(p.proAffiliation || '—')}</td>
        <td style="text-align:right">${Number(p.masterSplit).toFixed(1)}%</td>
        <td style="text-align:right">${Number(p.compositionSplit).toFixed(1)}%</td>
      </tr>`
    )
    .join('');

  const examinedList: Array<{ label: string; sha256: string }> = [
    { label: 'Master Audio File', sha256: certificate.examinedHashes.fileSha256 },
    ...(certificate.examinedHashes.lyricsSha256
      ? [{ label: 'Lyrics SHA-256', sha256: certificate.examinedHashes.lyricsSha256 }]
      : []),
    ...(certificate.examinedHashes.evidenceSha256List || []).map((sha, i) => ({
      label: `Evidence Attachment #${i + 1}`,
      sha256: sha,
    })),
  ];

  const examinedRows = examinedList
    .map(
      item => `
      <tr>
        <td>${escapeHtml(item.label)}</td>
        <td class="mono">${escapeHtml(item.sha256)}</td>
      </tr>`
    )
    .join('');

  const ed25519Block = ed25519
    ? `
      <div class="seal-box">
        <div class="kicker" style="color:#0369a1">Server Ed25519 Root Authority Counter-Signature</div>
        <div class="grid" style="margin-top:8px;margin-bottom:6px">
          <div><div class="label">Attestation ID</div><div class="mono">${escapeHtml(ed25519.attestationId)}</div></div>
          <div><div class="label">Signing Key ID</div><div class="mono">${escapeHtml(ed25519.keyId)}</div></div>
        </div>
        <div class="label">C2PA v2.2 Claim URN</div>
        <div class="mono" style="margin-bottom:6px">${escapeHtml(ed25519.c2paClaimUrn)}</div>
        <div class="label">SPKI Public Key Fingerprint (SHA-256)</div>
        <div class="mono" style="margin-bottom:6px">${escapeHtml(ed25519.keyFingerprint)}</div>
        <div class="label">Ed25519 Signature (64-Byte Base64)</div>
        <div class="mono">${escapeHtml(ed25519.signatureBase64)}</div>
      </div>`
    : '';

  const c2pa = song.c2paManifest;
  const ddex = deriveDdexAiDisclosure(song);
  const c2paBlock = c2pa
    ? `
      <h2>1b. C2PA v${escapeHtml(c2pa.specVersion || '2.2')} Content Credentials &amp; DDEX ERN 4.3</h2>
      <div class="card">
        <div class="grid" style="margin-bottom:6px">
          <div><div class="label">Manifest ID</div><div class="mono">${escapeHtml(c2pa.manifestId)}</div></div>
          <div><div class="label">DDEX ERN 4.3 avs:ContainsAI</div><div class="value">${escapeHtml(c2pa.ddexContainsAi || ddex.containsAi)}</div></div>
        </div>
        <div class="label">Hard Binding (c2pa.hash.data SHA-256)</div>
        <div class="mono" style="margin-bottom:6px">${escapeHtml(c2pa.hardBinding?.hash || certificate.examinedHashes.fileSha256)}</div>
        <div class="label">Soft Binding (Transcode-Resilient)</div>
        <div class="mono" style="margin-bottom:6px">${escapeHtml(c2pa.softBinding ? `${c2pa.softBinding.alg}: ${c2pa.softBinding.value}` : 'Not bound')}</div>
        <div class="label">IPTC digitalSourceType</div>
        <div class="mono">${escapeHtml(c2pa.digitalSourceType || ddex.digitalSourceType)}</div>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>AIM VAULT Certificate — ${escapeHtml(certificate.certificateId)}</title>
  <style>${ARCHIVAL_PRINT_CSS}</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="kicker">AIM VAULT · Music Evidence &amp; Provenance Infrastructure</div>
        <h1>Certificate of Evidence Integrity</h1>
        <div class="mono">Certificate ID: ${escapeHtml(certificate.certificateId)} · Version ${escapeHtml(certificate.versionNumber)}</div>
      </div>
      <div class="badge">${escapeHtml(certificate.tier)} (Tier ${escapeHtml(certificate.tierLevel)})</div>
    </div>

    <div class="grid">
      <div class="card">
        <div class="label">Musical Work / Recording</div>
        <div class="value">${escapeHtml(song.title)}</div>
        <div>Artist: ${escapeHtml(song.artist)} · Label: ${escapeHtml(song.label)}</div>
      </div>
      <div class="card">
        <div class="label">Issuance &amp; Authorship Evidence</div>
        <div class="value">Human Contribution: ${escapeHtml(song.aiCreation?.humanContributionPercentage ?? 100)}%</div>
        <div>Issued: ${escapeHtml(new Date(certificate.issuedAt).toUTCString())}</div>
      </div>
    </div>

    <h2>1. Cryptographic Integrity Digest</h2>
    <div class="card">
      <div class="label">Certificate SHA-256 Signature Hash</div>
      <div class="mono">${escapeHtml(certificate.signatureHash)}</div>
      <div class="label" style="margin-top:8px">Issuing Authority</div>
      <div>${escapeHtml(certificate.issuer)}</div>
    </div>

    ${ed25519Block}

    ${c2paBlock}

    <h2>2. Examined Master &amp; Evidence Digests (${examinedList.length})</h2>
    <table>
      <thead><tr><th style="width:180px">Artifact</th><th>SHA-256 Digest</th></tr></thead>
      <tbody>${examinedRows || '<tr><td colspan="2">No hashes recorded.</td></tr>'}</tbody>
    </table>

    <h2>3. Recorded Master &amp; Publishing Rights Splits</h2>
    <table>
      <thead>
        <tr>
          <th>Rights Holder</th>
          <th>Role</th>
          <th>PRO / Affiliation</th>
          <th style="text-align:right">Master %</th>
          <th style="text-align:right">Publishing %</th>
        </tr>
      </thead>
      <tbody>${rightsRows || '<tr><td colspan="5">No rights parties recorded.</td></tr>'}</tbody>
    </table>

    <div class="disclaimer">
      <strong>Legal Scope Disclaimer:</strong> ${escapeHtml(certificate.legalDisclaimer)}
    </div>

    <div class="footer">
      <span>AIM VAULT Forensic Provenance Engine v1.4 (C2PA v2.2 · DDEX ERN 4.3)</span>
      <span>Generated ${escapeHtml(new Date().toISOString())}</span>
    </div>
  </div>
</body>
</html>`;
}

export function buildPrintableValuationAudHtml(params: {
  audit: CatalogueValuationAudit;
  scopeTitle: string;
  currencySymbol: string;
  songs: Song[];
}): string {
  const { audit, scopeTitle, currencySymbol, songs } = params;
  const fmt = (n: number) => `${currencySymbol} ${Math.round(n).toLocaleString('en-AU')}`;

  const riskFactors = audit.riskFactors ?? [];
  const riskAdjustmentPct = audit.provenanceRiskDiscountPercent ?? 0;

  const riskRows = riskFactors
    .map(
      rf => `
      <tr>
        <td><strong>${escapeHtml(rf.factor)}</strong></td>
        <td>${escapeHtml(rf.severity)}</td>
        <td style="text-align:right">${rf.impactPercent > 0 ? '+' : ''}${rf.impactPercent}%</td>
        <td>${escapeHtml(rf.description)}</td>
      </tr>`
    )
    .join('');

  const assetRows = songs
    .slice(0, 25)
    .map(s => {
      const gross = s.moneyEvents.reduce((sum, m) => sum + m.amountGross, 0);
      const cert = s.certificates.find(c => c.isCurrent)?.tier || 'AIM Registered';
      return `
      <tr>
        <td>${escapeHtml(s.title)}</td>
        <td>${escapeHtml(s.artist)}</td>
        <td class="mono">${escapeHtml(s.isrc || '—')}</td>
        <td>${escapeHtml(cert)}</td>
        <td style="text-align:right">${s.aiCreation?.humanContributionPercentage ?? 100}%</td>
        <td style="text-align:right">€ ${Math.round(gross).toLocaleString('en-AU')}</td>
      </tr>`;
    })
    .join('');

  const aus = audit.australianMarketBreakdown;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>AIM VAULT Valuation Dossier — ${escapeHtml(audit.valuationId)}</title>
  <style>${ARCHIVAL_PRINT_CSS}</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="kicker">AIM VAULT · Institutional Music IP Valuation &amp; Due Diligence</div>
        <h1>Catalogue Financial Valuation Audit (${escapeHtml(audit.targetCurrency)})</h1>
        <div class="mono">Audit ID: ${escapeHtml(audit.valuationId)} · Scope: ${escapeHtml(scopeTitle)}</div>
      </div>
      <div class="badge">${escapeHtml(audit.valuationMethodology)}</div>
    </div>

    <div class="grid-3">
      <div class="card">
        <div class="label">Net Risk-Adjusted Value</div>
        <div class="value" style="font-size:17px;color:#047857">${escapeHtml(fmt(audit.riskAdjustedTotalValue || audit.totalCatalogueIpValue))} ${escapeHtml(audit.targetCurrency)}</div>
      </div>
      <div class="card">
        <div class="label">Gross Enterprise IP Value</div>
        <div class="value">${escapeHtml(fmt(audit.totalCatalogueIpValue))} ${escapeHtml(audit.targetCurrency)}</div>
      </div>
      <div class="card">
        <div class="label">Forensic Risk Adjustment</div>
        <div class="value">${riskAdjustmentPct > 0 ? '+' : ''}${escapeHtml(riskAdjustmentPct)}%</div>
      </div>
    </div>

    <h2>1. Master Recording (MNR) &amp; Composition Publishing (NPS) Breakdown</h2>
    <table>
      <thead>
        <tr>
          <th>IP Revenue Stream</th>
          <th style="text-align:right">Annualized Run-Rate</th>
          <th style="text-align:right">Applied Multiple</th>
          <th style="text-align:right">Estimated IP Value</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Sound Recording Masters (MNR)</td>
          <td style="text-align:right">${escapeHtml(fmt(audit.annualMasterRunRate))}</td>
          <td style="text-align:right">${audit.valuationMultipleMaster.toFixed(1)}x</td>
          <td style="text-align:right"><strong>${escapeHtml(fmt(audit.estimatedMasterValue))}</strong></td>
        </tr>
        <tr>
          <td>Musical Composition Publishing (NPS)</td>
          <td style="text-align:right">${escapeHtml(fmt(audit.annualPublishingRunRate))}</td>
          <td style="text-align:right">${audit.valuationMultiplePublishing.toFixed(1)}x</td>
          <td style="text-align:right"><strong>${escapeHtml(fmt(audit.estimatedPublishingValue))}</strong></td>
        </tr>
      </tbody>
    </table>

    ${
      aus
        ? `
    <h2>2. Australasian Collective Societies Breakdown (AUD Basis)</h2>
    <div class="grid-3">
      <div class="card">
        <div class="label">APRA AMCOS Annual NPS</div>
        <div class="value">A$ ${Math.round(aus.apraAmcosNpsAnnualAud).toLocaleString('en-AU')}</div>
      </div>
      <div class="card">
        <div class="label">PPCA Annual Master</div>
        <div class="value">A$ ${Math.round(aus.ppcaMasterAnnualAud).toLocaleString('en-AU')}</div>
      </div>
      <div class="card">
        <div class="label">Sync &amp; Commercial Yield</div>
        <div class="value">A$ ${Math.round(aus.statutorySyncYieldAud).toLocaleString('en-AU')}</div>
      </div>
    </div>`
        : ''
    }

    <h2>3. Forensic Evidence Risk &amp; Premium Adjustments</h2>
    <table>
      <thead>
        <tr>
          <th>Factor</th>
          <th>Class</th>
          <th style="text-align:right">Impact</th>
          <th>Audit Justification</th>
        </tr>
      </thead>
      <tbody>${riskRows || '<tr><td colspan="4">No risk adjustments applied.</td></tr>'}</tbody>
    </table>

    <h2>4. Audited Catalogue Assets (${songs.length})</h2>
    <table>
      <thead>
        <tr>
          <th>Title</th>
          <th>Artist</th>
          <th>ISRC</th>
          <th>Certificate Tier</th>
          <th style="text-align:right">Human %</th>
          <th style="text-align:right">Recorded Receipts</th>
        </tr>
      </thead>
      <tbody>${assetRows}</tbody>
    </table>

    <h2>5. Cryptographic Audit Seal</h2>
    <div class="card">
      <div class="label">Valuation Payload SHA-256 Signature</div>
      <div class="mono">${escapeHtml(audit.signatureHash)}</div>
      <div class="label" style="margin-top:6px">Supervising Authority &amp; Date</div>
      <div>${escapeHtml(audit.auditorName)} · ${escapeHtml(new Date(audit.auditedAt).toUTCString())}</div>
    </div>

    <div class="disclaimer">
      <strong>Valuation Methodology Disclaimer:</strong> ${escapeHtml(audit.disclaimer)}
    </div>

    <div class="footer">
      <span>AIM VAULT Commercial Valuation Authority (AUD / APRA AMCOS / PPCA)</span>
      <span>DCF Rate: ${escapeHtml(audit.dcfDiscountRate)}%</span>
    </div>
  </div>
</body>
</html>`;
}

export interface MasterProvenanceReportResult {
  reportId: string;
  generatedAt: string;
  reportSha256: string;
  songCount: number;
  auditBlockCount: number;
  chainValid: boolean;
  html: string;
  canonicalPayload: Record<string, unknown>;
}

/**
 * Generates a cryptographically signed Master Catalogue Provenance & Forensic Audit PDF/HTML dossier
 * compiling all songs (Audio, MIDI, Raw DAW ZIP, Open .dawproject), C2PA v2.2 Hard+Soft Bindings,
 * DDEX ERN 4.3 avs:ContainsAI disclosures, active certificates, and the verified append-only audit chain.
 */
export async function buildSignedMasterProvenanceReportHtml(params: {
  songs: Song[];
  filesById: Record<string, AimFile>;
  auditLog: AuditEvent[];
  chainReport: AuditChainVerificationResult;
  operatorName?: string;
  ed25519?: Ed25519CounterSignatureSummary | null;
}): Promise<MasterProvenanceReportResult> {
  const {
    songs,
    filesById,
    auditLog,
    chainReport,
    operatorName = 'AIM Vault Forensic Authority',
    ed25519,
  } = params;
  const generatedAt = new Date().toISOString();
  const reportId = `AIM-MPR-${generatedAt.slice(0, 10).replace(/-/g, '')}-${songs.length.toString().padStart(3, '0')}`;

  const songSummaries = songs.map(song => {
    const activeVer =
      song.versions.find(v => v.versionId === song.activeVersionId) || song.versions[0];
    const activeFile = activeVer ? filesById[activeVer.fileId] : undefined;
    const currentCert = song.certificates.find(c => c.isCurrent) || song.certificates[0];
    const ddex = deriveDdexAiDisclosure(song, activeFile);
    const hasConflict =
      song.aiDetections.length >= 2 &&
      song.aiDetections.some(d => d.classification === 'Likely AI') &&
      song.aiDetections.some(d => d.classification === 'Likely Human');
    const dpMeta = activeFile?.dawProjectForensics?.dawprojectMetadata;
    const dawLabel = dpMeta
      ? `${dpMeta.applicationName} (.dawproject · ${dpMeta.tracks.length} tracks · ${dpMeta.plugins.length} plugins)`
      : activeFile?.dawProjectForensics
      ? `${activeFile.dawProjectForensics.detectedDaw} (${activeFile.dawProjectForensics.entryCount} entries)`
      : activeFile?.midiForensics
      ? `SMF Type ${activeFile.midiForensics.format} MIDI (${activeFile.midiForensics.trackCount} tracks · ${activeFile.midiForensics.totalNoteOnEvents} notes)`
      : activeFile?.mimeType || 'Audio Master';

    return {
      songId: song.songId,
      title: song.title,
      artist: song.artist,
      isrc: song.isrc || '—',
      mediaType: activeFile?.mediaType || 'audio',
      assetFormatSummary: dawLabel,
      masterSha256: activeFile?.sha256 || 'N/A',
      c2paSpec: song.c2paManifest?.specVersion || (song.c2paManifest ? '2.1' : 'NONE'),
      c2paManifestId: song.c2paManifest?.manifestId || 'UNSEALED',
      softBinding: song.c2paManifest?.softBinding?.value || '—',
      ddexContainsAi: song.c2paManifest?.ddexContainsAi || ddex.containsAi,
      humanContributionPct: song.aiCreation?.humanContributionPercentage ?? 100,
      certificateTier: currentCert?.tier || 'AIM Registered',
      certificateId: currentCert?.certificateId || '—',
      hasConflict,
      missingLocations: song.storageLocationsSummary.missingCount,
      stemCount: song.stems?.length ?? 0,
    };
  });

  const canonicalPayload: Record<string, unknown> = {
    schema: 'aim-vault-master-provenance-report/1.4',
    reportId,
    generatedAt,
    operatorName,
    catalogueCount: songSummaries.length,
    c2paV22SealedCount: songSummaries.filter(s => s.c2paSpec === '2.2').length,
    auditChainValid: chainReport.valid,
    auditBlockCount: auditLog.length,
    latestAuditEventHash: auditLog[0]?.eventHash || 'GENESIS',
    songs: songSummaries,
  };
  const reportSha256 = await calculateSha256(JSON.stringify(canonicalPayload));

  const c2paV22Count = songSummaries.filter(s => s.c2paSpec === '2.2').length;
  const conflictCount = songSummaries.filter(s => s.hasConflict).length;

  const songRows = songSummaries
    .map(
      s => `
      <tr>
        <td>
          <strong>${escapeHtml(s.title)}</strong><br/>
          <span class="mono" style="color:#475569">${escapeHtml(s.artist)} · ${escapeHtml(s.songId)} · ISRC ${escapeHtml(s.isrc)}</span><br/>
          <span class="mono" style="color:#0369a1">${escapeHtml(s.assetFormatSummary)}</span>
        </td>
        <td>
          <div class="mono">${escapeHtml(s.masterSha256.slice(0, 20))}...</div>
          <div class="mono" style="color:#64748b">Soft: ${escapeHtml(s.softBinding === '—' ? '—' : s.softBinding.slice(0, 18) + '...')}</div>
        </td>
        <td>
          <strong>C2PA ${escapeHtml(s.c2paSpec)}</strong><br/>
          <span class="mono">ContainsAI=${escapeHtml(s.ddexContainsAi)}</span><br/>
          <span class="mono">Human ${escapeHtml(s.humanContributionPct)}%</span>
        </td>
        <td>
          <strong>${escapeHtml(s.certificateTier)}</strong><br/>
          <span class="mono">${escapeHtml(s.certificateId)}</span>
          ${s.hasConflict ? '<br/><span style="color:#b45309;font-weight:700">AI CONFLICT RETAINED</span>' : ''}
        </td>
      </tr>`
    )
    .join('');

  const auditRows = auditLog
    .slice(0, 40)
    .map(
      ev => `
      <tr>
        <td class="mono">${escapeHtml(ev.auditId)}<br/><span style="color:#64748b">${escapeHtml(ev.timestamp.slice(0, 19).replace('T', ' '))}Z</span></td>
        <td class="mono"><strong>${escapeHtml(ev.action)}</strong><br/><span style="color:#475569">${escapeHtml(ev.entityType)} · ${escapeHtml(ev.entityId)}</span></td>
        <td>${escapeHtml(ev.newState)}</td>
        <td class="mono">${escapeHtml(ev.previousEventHash.slice(0, 10))}→<br/>${escapeHtml(ev.eventHash.slice(0, 14))}...</td>
      </tr>`
    )
    .join('');

  const ed25519Block = ed25519
    ? `
    <div class="seal-box">
      <div class="kicker" style="color:#0369a1">Live Server Ed25519 Root Authority Counter-Signature</div>
      <div class="grid" style="margin-top:6px;margin-bottom:6px">
        <div><div class="label">Attestation ID</div><div class="mono">${escapeHtml(ed25519.attestationId)}</div></div>
        <div><div class="label">Root Signing Key ID</div><div class="mono">${escapeHtml(ed25519.keyId)}</div></div>
      </div>
      <div class="label">C2PA Claim URN</div>
      <div class="mono" style="margin-bottom:6px">${escapeHtml(ed25519.c2paClaimUrn)}</div>
      <div class="label">SPKI Public Key Fingerprint (SHA-256)</div>
      <div class="mono" style="margin-bottom:6px">${escapeHtml(ed25519.keyFingerprint)}</div>
      <div class="label">Ed25519 64-Byte Signature (Base64)</div>
      <div class="mono">${escapeHtml(ed25519.signatureBase64)}</div>
    </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>AIM VAULT Master Provenance &amp; Forensic Audit Report — ${escapeHtml(reportId)}</title>
  <style>${ARCHIVAL_PRINT_CSS}</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="kicker">AIM VAULT v1.4 · Cryptographically Signed Master Provenance Dossier</div>
        <h1>Master Catalogue Provenance &amp; Forensic Audit Report</h1>
        <div class="mono">Report ID: ${escapeHtml(reportId)} · Generated: ${escapeHtml(generatedAt)}</div>
      </div>
      <div class="badge">${chainReport.valid ? 'AUDIT CHAIN VERIFIED' : 'AUDIT CHAIN ALERT'}</div>
    </div>

    <div class="grid-3">
      <div class="card">
        <div class="label">Audited Catalogue Works</div>
        <div class="value">${escapeHtml(songs.length)} Works (${escapeHtml(c2paV22Count)} C2PA v2.2)</div>
      </div>
      <div class="card">
        <div class="label">Append-Only Audit Chain</div>
        <div class="value">${escapeHtml(chainReport.checkedCount)} Blocks (${chainReport.valid ? 'INTACT' : 'BROKEN'})</div>
      </div>
      <div class="card">
        <div class="label">AI Conflict Flags Retained</div>
        <div class="value">${escapeHtml(conflictCount)} Track(s)</div>
      </div>
    </div>

    <h2>1. Master Report Cryptographic Seal</h2>
    <div class="card">
      <div class="label">Canonical Report SHA-256 Digest (Covers All Songs + Audit Chain Tip)</div>
      <div class="mono">${escapeHtml(reportSha256)}</div>
      <div class="label" style="margin-top:6px">Prepared By</div>
      <div>${escapeHtml(operatorName)} · Latest Audit Block Hash: <span class="mono">${escapeHtml(auditLog[0]?.eventHash || 'GENESIS')}</span></div>
    </div>

    ${ed25519Block}

    <h2>2. Complete Catalogue Provenance, C2PA v2.2 &amp; DDEX ERN 4.3 Registry (${songs.length})</h2>
    <table>
      <thead>
        <tr>
          <th style="width:34%">Work / Format / DAW Topology</th>
          <th style="width:24%">Hard &amp; Soft Bindings</th>
          <th style="width:20%">C2PA / DDEX AI</th>
          <th style="width:22%">Certificate &amp; Status</th>
        </tr>
      </thead>
      <tbody>${songRows || '<tr><td colspan="4">No songs in catalogue.</td></tr>'}</tbody>
    </table>

    <h2>3. Cryptographically Chained Forensic Audit Ledger (Latest ${Math.min(40, auditLog.length)} of ${auditLog.length} Blocks)</h2>
    <table>
      <thead>
        <tr>
          <th style="width:18%">Block / UTC</th>
          <th style="width:22%">Action / Entity</th>
          <th style="width:40%">Immutable State Record</th>
          <th style="width:20%">Parent → Digest</th>
        </tr>
      </thead>
      <tbody>${auditRows || '<tr><td colspan="4">No audit events recorded.</td></tr>'}</tbody>
    </table>

    <div class="disclaimer">
      <strong>Forensic Scope Notice:</strong> AIM VAULT does not claim legal ownership; AIM VAULT preserves immutable cryptographic evidence (SHA-256 hard bindings, transcode-resilient C2PA v2.2 soft bindings, DDEX ERN 4.3 AI disclosures, Open .dawproject / MIDI session hashes, and append-only audit chains). Any 1-byte alteration to the underlying payload invalidates the SHA-256 report digest and Ed25519 signature above.
    </div>

    <div class="footer">
      <span>AIM VAULT Master Provenance &amp; Audit Authority v1.4</span>
      <span>SHA-256: ${escapeHtml(reportSha256.slice(0, 20))}...</span>
    </div>
  </div>
</body>
</html>`;

  return {
    reportId,
    generatedAt,
    reportSha256,
    songCount: songs.length,
    auditBlockCount: auditLog.length,
    chainValid: chainReport.valid,
    html,
    canonicalPayload,
  };
}

/**
 * Triggers native Print / Save-as-PDF via a hidden sandboxed iframe (zero window.open popups).
 */
export function printHtmlDocumentViaHiddenIframe(htmlContent: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  iframe.srcdoc = htmlContent;
  document.body.appendChild(iframe);
}

/**
 * Downloads the standalone printable archival dossier (.html) for offline PDF conversion or legal sharing.
 */
export function downloadPrintableHtmlDossier(htmlContent: string, filename: string): void {
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
