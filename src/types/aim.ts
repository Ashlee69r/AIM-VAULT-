/**
 * AIM VAULT — Core Type Definitions
 * Music Evidence & Provenance Infrastructure
 * Non-negotiable: Nothing is deleted. Evidence, not claims.
 */

export type StorageStatus = 'ONLINE' | 'OFFLINE' | 'MISSING_FROM_STORAGE' | 'VERIFIED' | 'ARCHIVED';

export type VersionRelationship =
  | 'original'
  | 'exact_duplicate'
  | 'same_recording_different_file'
  | 're_encoded'
  | 'remaster'
  | 'edit'
  | 'instrumental'
  | 'acapella'
  | 'speed_pitch_variant'
  | 'remix'
  | 'cover_candidate'
  | 'derivative_candidate'
  | 'unknown';

export type MediaType =
  | 'audio_master'
  | 'audio_reference'
  | 'audio_stem'
  | 'midi_multitrack'
  | 'daw_project_archive'
  | 'artwork'
  | 'document'
  | 'video';

export interface StorageLocation {
  locationId: string;
  fileId: string;
  storageType: 'local_disk' | 's3_compatible' | 'cold_storage' | 'backup_drive' | 'cloud_mirror';
  pathOrUri: string;
  storageStatus: StorageStatus;
  recordedAt: string;
  lastVerifiedAt?: string;
  verifiedBy?: string;
  notes?: string;
}

export interface AudioForensics {
  codec: string;
  container: string;
  bitrateKbps: number;
  sampleRateHz: number;
  bitDepth: number;
  channels: number;
  durationSeconds: number;
  encoder?: string;
  id3Tags?: Record<string, string>;
  technicalWarnings: string[];
}

export interface FrequencyBands {
  subBass: number; // 20-60Hz
  bass: number; // 60-250Hz
  lowMid: number; // 250-500Hz
  mid: number; // 500-2000Hz
  highMid: number; // 2000-4000Hz
  presence: number; // 4000-6000Hz
  air: number; // 6000-20000Hz
}

export interface AudioQualityMetrics {
  integratedLUFS: number; // Target e.g. -14 LUFS for streaming
  shortTermLoudnessLUFS: number;
  truePeakDb: number; // dBTP (target < -1.0 dBTP)
  samplePeakDb: number; // dBFS
  clippingInstances: number; // Samples hitting or exceeding 0dBFS
  rmsDb: number;
  dynamicRangeLRA: number; // Loudness Range LU
  crestFactorDb: number;
  dcOffsetPercent: number; // Ideal < 0.05%
  phaseCorrelation: number; // -1.0 (anti-phase) to +1.0 (pure mono)
  stereoWidthPercent: number; // 0% (mono) to 100% (wide)
  monoCompatibilityScore: number; // 0 to 100
  frequencyBands: FrequencyBands;
  lossyCutoffKhz?: number; // e.g. 16kHz for 128k MP3, 20kHz for 320k
  analyzedAt: string;
}

export interface AcousticFingerprint {
  fingerprintId: string;
  provider:
    | 'Chromaprint'
    | 'AcoustID'
    | 'MusicBrainz'
    | 'MIDI-Structural-SHA256'
    | 'DAW-Manifest-Merkle';
  fingerprintHash: string;
  acoustId?: string;
  musicBrainzRecordingId?: string;
  matchConfidence: number;
  rawResponse?: Record<string, unknown>;
  timestamp: string;
}

export interface SongDNA {
  bpm: number;
  musicalKey: string;
  mode: 'Major' | 'Minor' | 'Modal';
  energyScore: number; // 0 - 100
  moodTags: string[];
  instrumentation: string[];
  vocalCharacteristics: {
    hasVocals: boolean;
    genderEstimate?: 'Female' | 'Male' | 'Duet' | 'Synthetic / Processed' | 'None';
    autotuneDetected?: boolean;
    harmonyDetected?: boolean;
  };
  timbreDescription?: string;
  similarityVectorSnippet?: string;
}

export interface LyricsVersion {
  versionId: string;
  type: 'supplied_original' | 'revised_draft' | 'final_release' | 'sung_transcription';
  title: string;
  content: string;
  textSha256: string;
  isExplicit: boolean;
  authorOrModel: string;
  timestamp: string;
  notes?: string;
}

export interface AiCreationRecord {
  recordId: string;
  tool: string; // e.g. 'Suno v3.5', 'Udio 1.5', 'ElevenLabs', 'Splice AI', 'None / Human'
  model: string;
  generationTimestamp: string;
  prompt: string;
  negativePrompt?: string;
  seed?: string;
  referenceAudioSha256?: string;
  humanContributionPercentage: number; // 0 to 100
  humanContributions: string[]; // e.g. ['Arrangement', 'Live Guitars', 'Vocal Tracking', 'Mixing']
  stemsNotes?: string;
  lineageNotes?: string;
}

export type AiClassification = 'Likely Human' | 'Likely AI' | 'Hybrid / Stem AI' | 'Inconclusive';

export interface AiDetectionResult {
  scanId: string;
  provider: 'ACRCloud' | 'Cyanite' | 'Hive' | 'ElevenLabs';
  modelVersion: string;
  inputSha256: string;
  score: number; // 0 - 100 (probability of synthetic audio)
  classification: AiClassification;
  suspectedModel?: string;
  timestamp: string;
  limitations: string;
  rawResponse: Record<string, unknown>;
}

export interface C2paIngredient {
  title: string;
  format: string;
  sha256: string;
  relationship: string;
}

export interface C2paManifest {
  manifestId: string;
  specVersion?: string; // e.g. '2.2'
  claimGenerator: string;
  digitalSignature: string;
  signatureAlgorithm: string;
  issuedAt: string;
  issuerCommonName: string;
  digitalSourceType?:
    | 'http://cv.iptc.org/newscodes/digitalsourcetype/humanCapture'
    | 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
    | 'http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia'
    | 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCreation';
  hardBinding?: {
    alg: 'sha256';
    hash: string;
    assetFilename: string;
  };
  softBinding?: {
    alg: 'aim.audio.perceptual.v1' | 'c2pa.soft-binding.chromaprint';
    value: string;
    lookupUri: string;
  };
  ddexContainsAi?: 'None' | 'Partly' | 'All';
  ed25519Receipt?: {
    attestationId: string;
    keyId: string;
    keyFingerprint: string;
    payloadSha256: string;
    signatureBase64: string;
    c2paClaimUrn: string;
    signedAt: string;
    publicKeyPem: string;
  };
  assertions: {
    action: string;
    description: string;
    timestamp: string;
  }[];
  ingredients: C2paIngredient[];
  verificationStatus: 'VALID' | 'TAMPERED' | 'UNVERIFIED';
}

export interface RightsParty {
  partyId: string;
  name: string;
  ipiNumber?: string;
  proAffiliation?: string; // e.g. BMI, ASCAP, PRS
  role: 'Composer' | 'Lyricist' | 'Producer' | 'Performer' | 'Mixing Engineer' | 'AI Trainer';
  compositionSplit: number; // Percentage 0 - 100
  masterSplit: number; // Percentage 0 - 100
  contractEvidenceId?: string;
  confirmedWithEvidence: boolean;
}

export interface PerformerRecord {
  performerId: string;
  name: string;
  role: string;
  permissions: {
    streaming: boolean;
    syncCommercial: boolean;
    youtubeContentId: boolean;
    aiVoiceModelCloneAllowed: boolean;
    nameAndLikenessAllowed: boolean;
  };
  evidenceRefId?: string;
  confirmedAt: string;
}

export type EvidenceCategory =
  | 'contract'
  | 'daw_session'
  | 'stem_pack'
  | 'prompt_log'
  | 'invoice_receipt'
  | 'screenshot'
  | 'external_report'
  | 'artwork_original'
  | 'c2pa_manifest'
  | 'distribution_confirmation';

export interface EvidenceAttachment {
  evidenceId: string; // AIM-EVIDENCE-XXXXXX
  title: string;
  category: EvidenceCategory;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
  originalFilename: string;
  storageLocation: string;
  uploadedAt: string;
  notes?: string;
  linkedEntityId: string;
  verified: boolean;
}

export type CertificateTier =
  | 'AIM Registered'
  | 'AIM Analysed'
  | 'AIM Identified'
  | 'AIM Provenance'
  | 'AIM Evidence Verified'
  | 'AIM Certified';

export interface AimCertificate {
  certificateId: string; // AIM-CERT-XXXXXX
  songId: string;
  versionId: string;
  tier: CertificateTier;
  tierLevel: 1 | 2 | 3 | 4 | 5 | 6;
  versionNumber: string; // e.g. 'v1.0', 'v1.1'
  issuedAt: string;
  issuer: string;
  signatureHash: string; // SHA-256 hash of certificate payload
  examinedHashes: {
    fileSha256: string;
    lyricsSha256?: string;
    evidenceSha256List: string[];
  };
  legalDisclaimer: string;
  isCurrent: boolean;
  supersededAt?: string;
  supersededByCertId?: string;
}

export interface ReleaseChecklist {
  releaseId: string; // AIM-RELEASE-XXXXXX
  songId: string;
  targetDate: string;
  upc?: string;
  isrc?: string;
  status: 'DRAFT' | 'READY_FOR_DISTRIBUTION' | 'BLOCKED_BY_EVIDENCE' | 'DELIVERED';
  checks: {
    masterAudioCompliance: boolean;
    metadataComplete: boolean;
    splitRights100Percent: boolean;
    aiDisclosureCompleted: boolean;
    c2paManifestAttached: boolean;
    evidenceCertified: boolean;
  };
  blockers: string[];
}

export interface MoneyEvent {
  eventId: string;
  songId: string;
  revenueType: 'STREAMING' | 'SYNC_LICENSING' | 'YOUTUBE_CONTENT_ID' | 'MECHANICAL' | 'DIRECT_SALE';
  distributorOrPayer: string;
  amountGross: number;
  amountNet: number;
  currency: string;
  period: string; // e.g. '2026-Q1'
  receivedAt: string;
  evidenceAttachmentId?: string;
  notes?: string;
}

export interface AuditEvent {
  auditId: string; // AIM-AUDIT-XXXXXX
  timestamp: string;
  actor: {
    userId: string;
    name: string;
    role: string;
    organization: string;
  };
  entityType:
    | 'song'
    | 'song_version'
    | 'file'
    | 'storage_location'
    | 'rights'
    | 'certificate'
    | 'evidence'
    | 'ai_detection'
    | 'stem';
  entityId: string;
  action: string;
  previousState?: string;
  newState: string;
  evidenceRefId?: string;
  eventHash: string;
  previousEventHash: string; // Append-only tamper-evident hash chain
}

export interface MidiTrackSummary {
  trackIndex: number;
  name: string;
  channel?: number;
  instrument?: string;
  noteCount: number;
  eventCount: number;
  trackSha256: string;
  hasLyrics: boolean;
  isTempoMap: boolean;
}

export interface MidiForensics {
  format: 0 | 1 | 2;
  trackCount: number;
  ticksPerQuarterNote: number;
  durationSeconds: number;
  estimatedBpm: number;
  timeSignature: string;
  totalNoteOnEvents: number;
  totalControlChanges: number;
  channelsUsed: number[];
  structuralSha256: string;
  tracks: MidiTrackSummary[];
  technicalWarnings: string[];
}

export type DawArchiveEntryCategory =
  | 'project_file'
  | 'audio_asset'
  | 'midi'
  | 'plugin_preset'
  | 'automation'
  | 'artwork'
  | 'other';

export interface DawArchiveEntry {
  path: string;
  extension: string;
  category: DawArchiveEntryCategory;
  compressedSizeBytes: number;
  uncompressedSizeBytes: number;
  crc32Hex: string;
  compressionMethod: number;
  entrySha256?: string;
}

export interface DawprojectTrackSummary {
  id: string;
  name: string;
  contentType: string;
  role?: string;
}

export interface DawprojectPluginSummary {
  format: 'VST3' | 'VST2' | 'AU' | 'CLAP' | 'Built-In';
  name: string;
  deviceId?: string;
}

export interface DawprojectXmlSummary {
  schemaVersion?: string;
  applicationName?: string;
  applicationVersion?: string;
  title?: string;
  artist?: string;
  tempoBpm?: number;
  timeSignature?: string;
  tracks: DawprojectTrackSummary[];
  plugins: DawprojectPluginSummary[];
  embeddedXmlNoteCount: number;
}

export interface DawProjectForensics {
  detectedDaw:
    | 'DAWproject Open Standard'
    | 'Ableton Live'
    | 'FL Studio'
    | 'Logic Pro'
    | 'Pro Tools'
    | 'Cubase / Nuendo'
    | 'Studio One'
    | 'Reaper'
    | 'Bitwig Studio'
    | 'Reason'
    | 'Multi-DAW / Generic Project';
  projectFiles: string[];
  entryCount: number;
  totalUncompressedBytes: number;
  totalCompressedBytes: number;
  audioAssetCount: number;
  midiAssetCount: number;
  pluginOrPresetCount: number;
  manifestSha256: string;
  encryptedEntriesCount: number;
  skippedOversizeEntries: number;
  entries: DawArchiveEntry[];
  dawprojectMetadata?: DawprojectXmlSummary;
  technicalWarnings: string[];
}

export interface AimFile {
  fileId: string; // AIM-FILE-XXXXXX
  sha256: string;
  filename: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  importedAt: string;
  originalLocation: string;
  locations: StorageLocation[];
  forensics?: AudioForensics;
  qualityMetrics?: AudioQualityMetrics;
  midiForensics?: MidiForensics;
  dawProjectForensics?: DawProjectForensics;
  mediaType: MediaType;
  parentFileId?: string;
  isOriginal: boolean;
}

export interface SongVersion {
  versionId: string; // AIM-VERSION-XXXXXX
  songId: string;
  fileId: string;
  versionName: string; // e.g. 'Original 24-bit Master', 'Radio Edit', 'Club Remix'
  relationshipToParent: VersionRelationship;
  parentVersionId?: string;
  createdAt: string;
  notes?: string;
}

export type StemOriginClassification =
  | 'HUMAN_RECORDED'
  | 'HYBRID_PROCESSED'
  | 'AI_GENERATED'
  | 'SAMPLE_LICENSED'
  | 'UNVERIFIED';

export type StemCategory =
  | 'vocals'
  | 'drums'
  | 'bass'
  | 'keys_synths'
  | 'guitars_strings'
  | 'fx_ambience'
  | 'other';

export type StemVerificationStatus = 'VERIFIED_MATCH' | 'HASH_MISMATCH' | 'UNVERIFIED_BINARY';

export interface StemProvenanceRecord {
  stemId: string; // AIM-STEM-XXXXXX
  songId: string;
  versionId: string;
  fileId: string;
  name: string;
  category: StemCategory;
  originClassification: StemOriginClassification;
  declaredToolOrInstrument: string;
  performerOrCreator: string;
  humanContributionPercent: number;
  energyContributionPercent: number;
  filename: string;
  sha256: string;
  lastVerifiedSha256?: string;
  verificationStatus: StemVerificationStatus;
  lastVerifiedAt?: string;
  sampleRateHz: number;
  bitDepth: number;
  integratedLUFS: number;
  truePeakDb: number;
  phaseCorrelation: number;
  lossyCutoffKhz?: number;
  isolatedStoragePath: string;
  evidenceRefId?: string;
  notes?: string;
  recordedAt: string;
}

export interface Song {
  songId: string; // AIM-SONG-XXXXXX
  title: string;
  artist: string;
  label?: string;
  isrc?: string;
  genre: string;
  creationYear: number;
  organizationId: string;
  activeVersionId: string;
  versions: SongVersion[];
  stems?: StemProvenanceRecord[];
  dna?: SongDNA;
  lyrics: LyricsVersion[];
  aiCreation?: AiCreationRecord;
  aiDetections: AiDetectionResult[];
  c2paManifest?: C2paManifest;
  fingerprints: AcousticFingerprint[];
  rightsParties: RightsParty[];
  performers: PerformerRecord[];
  evidenceAttachments: EvidenceAttachment[];
  certificates: AimCertificate[];
  releaseChecklist?: ReleaseChecklist;
  moneyEvents: MoneyEvent[];
  storageLocationsSummary: {
    onlineCount: number;
    missingCount: number;
  };
}

export interface ArIntelligence {
  licensingSuitabilityScore: number; // 0 - 100
  syncCategories: string[];
  hookTimingSeconds?: number;
  stemsAvailable: boolean;
  vocalPresenceRatio: number; // 0 - 100
  recommendations: string[];
}

export interface DistributionPackage {
  packageId: string;
  songId: string;
  versionId: string;
  isrc: string;
  upc: string;
  ddexStandard: string;
  manifestSha256: string;
  deliveryStatus: 'DRAFT' | 'PACKAGED' | 'DISPATCHED';
  audioFileSha256: string;
  c2paManifestId: string;
  metadataXmlSnippet: string;
  generatedAt: string;
}

export interface VaultStats {
  totalSongs: number;
  totalFiles: number;
  totalEvidenceItems: number;
  totalCertificates: number;
  conflictingDetectionsCount: number;
  missingLocationsCount: number;
  totalRoyaltiesLogged: number;
}

export type WorkspaceMode = 'label_workspace' | 'artist_workspace';

export interface ProviderConnector {
  providerId: 'acrcloud' | 'cyanite' | 'acoustid' | 'musicbrainz' | 'c2pa' | 's3_storage';
  name: string;
  category: 'ai_detection' | 'fingerprinting' | 'provenance' | 'storage';
  status: 'ONLINE_CONNECTED' | 'LOCAL_MOCK_ACTIVE' | 'ERROR_RATE_LIMITED' | 'CREDENTIALS_REQUIRED';
  costPerScan: number;
  totalRequests: number;
  averageLatencyMs: number;
  rateLimitPerMin: number;
  lastPingAt: string;
  notes: string;
}

export interface CommercialLicense {
  licenseId: string; // AIM-LIC-XXXXXX
  songId: string;
  licenseeName: string;
  licensorName: string;
  territory: string; // e.g. 'Worldwide'
  termDuration: string; // e.g. 'Perpetual Sync' or '2 Years Broadcast'
  permittedMedia: string[]; // e.g. ['Television Drama', 'Theatrical Trailers', 'Social Video Ads']
  fee: number;
  currency: string;
  signatureHash: string;
  issuedAt: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  contractEvidenceId?: string;
}

export interface BatchImportSummary {
  batchId: string;
  totalRows: number;
  importedCount: number;
  duplicateCount: number;
  errorsCount: number;
  timestamp: string;
}

export interface ValuationRiskFactor {
  factor: string;
  impactPercent: number;
  description: string;
  severity: 'POSITIVE' | 'NEUTRAL' | 'WARNING' | 'CRITICAL';
}

export interface AustralianMarketBreakdown {
  apraAmcosNpsAnnualAud: number; // Australian Performing Right & Mechanical collection
  ppcaMasterAnnualAud: number; // Phonographic Performance Company of Australia broadcasting share
  statutorySyncYieldAud: number; // Australian commercial screen & sync license potential
  australianTaxCreditEligible: boolean; // Screen Australia / Producer Offset qualifying sound recording
}

export interface CatalogueValuationAudit {
  valuationId: string; // AIM-VAL-XXXXXX
  songId?: string; // Optional: specific track or catalogue-wide
  targetCurrency: 'AUD' | 'USD' | 'EUR' | 'GBP';
  exchangeRateToAud: number;
  annualMasterRunRate: number;
  annualPublishingRunRate: number;
  valuationMultipleMaster: number; // e.g. 14.5x
  valuationMultiplePublishing: number; // e.g. 16.0x
  dcfDiscountRate: number; // e.g. 8.5%
  estimatedMasterValue: number;
  estimatedPublishingValue: number;
  totalCatalogueIpValue: number;
  provenanceRiskDiscountPercent?: number; // e.g. -15% if unverified samples or conflicting AI
  riskAdjustedTotalValue?: number; // Final risk-weighted enterprise value
  riskFactors?: ValuationRiskFactor[];
  australianMarketBreakdown?: AustralianMarketBreakdown;
  valuationMethodology: 'NPS Multiple' | 'Discounted Cash Flow (DCF)' | 'Historical 3Y Run Rate' | 'Hybrid Market Multiple';
  auditedAt: string;
  auditorName: string;
  supportingEvidenceIds: string[];
  signatureHash: string;
  disclaimer: string;
}


