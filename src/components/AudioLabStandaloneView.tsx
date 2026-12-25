/**
 * AIM VAULT — Audio Quality Lab & Multitrack Provenance Workstation
 * - Non-destructive ITU-R BS.1770-4 LUFS, 4x Catmull-Rom True Peak, 2048-pt FFT & Codec Forensics
 * - Live Web Audio AnalyserNode FFT / Oscilloscope (Full Master + Individual Stem Solo Auditioning)
 * - Multitrack Provenance Separation (Human Recorded vs. Hybrid Processed vs. AI Generated vs. Sample Licensed)
 * - Individual Stem SHA-256 Integrity Verification & Non-Destructive Tamper Detection
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  BarChart3,
  Play,
  Pause,
  ArrowRight,
  Headphones,
  Layers,
  ShieldCheck,
  ShieldAlert,
  FileAudio,
  Upload,
  Plus,
  Copy,
  Check,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  Song,
  StemCategory,
  StemOriginClassification,
  StemProvenanceRecord,
} from '../types/aim';
import { aimVaultStore } from '../services/store';
import {
  generateSyntheticTestWav,
  getPlayableAudioBlob,
  getPlayableAudioUrl,
  getSharedAudioContext,
} from '../services/audioAnalysis';
import { AiStemSeparatorPanel } from './AiStemSeparatorPanel';
import { SpectralDiffComparator } from './SpectralDiffComparator';
import { MultiStemForensicIsolationView } from './MultiStemForensicIsolationView';
import { StemSeparationSessionResult } from '../services/stemSeparator';

type AudioLabWorkspaceTab = 'forensic_isolation' | 'lab_overview' | 'spectral_diff';

interface AudioLabStandaloneViewProps {
  songs: Song[];
  initialSongId?: string;
  onOpenSongDetail: (songId: string) => void;
}

const LAB_ACTOR = {
  userId: 'USR-AUDIO-FORENSIC-01',
  name: 'Sarah Connor',
  role: 'Lead Audio Forensics Engineer',
  organization: 'Aura Soundworks / AIM Vault System',
};

const ORIGIN_LABELS: Record<StemOriginClassification, string> = {
  HUMAN_RECORDED: 'HUMAN RECORDED',
  HYBRID_PROCESSED: 'HYBRID PROCESSED',
  AI_GENERATED: 'AI GENERATED',
  SAMPLE_LICENSED: 'LICENSED SAMPLE',
  UNVERIFIED: 'UNVERIFIED ORIGIN',
};

const ORIGIN_STYLES: Record<StemOriginClassification, string> = {
  HUMAN_RECORDED: 'bg-emerald-950/60 text-emerald-300 border-emerald-800',
  HYBRID_PROCESSED: 'bg-sky-950/60 text-sky-300 border-sky-800',
  AI_GENERATED: 'bg-amber-950/60 text-amber-300 border-amber-800',
  SAMPLE_LICENSED: 'bg-indigo-950/60 text-indigo-300 border-indigo-800',
  UNVERIFIED: 'bg-slate-900 text-slate-400 border-slate-700',
};

const CATEGORY_LABELS: Record<StemCategory, string> = {
  vocals: 'Vocals',
  drums: 'Drums & Perc',
  bass: 'Bass & Sub',
  keys_synths: 'Keys & Synths',
  guitars_strings: 'Guitars & Strings',
  fx_ambience: 'FX & Ambience',
  other: 'Other Bus',
};

function getStemOscillatorProfile(category: StemCategory): { freqL: number; freqR: number; typeL: OscillatorType; typeR: OscillatorType } {
  switch (category) {
    case 'bass':
      return { freqL: 55, freqR: 110, typeL: 'sine', typeR: 'triangle' };
    case 'vocals':
      return { freqL: 261.63, freqR: 392.0, typeL: 'sine', typeR: 'sine' };
    case 'drums':
      return { freqL: 110, freqR: 165, typeL: 'square', typeR: 'triangle' };
    case 'keys_synths':
      return { freqL: 293.66, freqR: 440.0, typeL: 'sawtooth', typeR: 'triangle' };
    case 'guitars_strings':
      return { freqL: 196.0, freqR: 293.66, typeL: 'triangle', typeR: 'sine' };
    default:
      return { freqL: 220, freqR: 330, typeL: 'triangle', typeR: 'sine' };
  }
}

export const AudioLabStandaloneView: React.FC<AudioLabStandaloneViewProps> = ({
  songs,
  initialSongId,
  onOpenSongDetail,
}) => {
  const [selectedSongId, setSelectedSongId] = useState(
    initialSongId && songs.some(s => s.songId === initialSongId)
      ? initialSongId
      : songs[0]?.songId || ''
  );
  const [labTab, setLabTab] = useState<AudioLabWorkspaceTab>('forensic_isolation');
  const [, setStoreVersion] = useState(0);
  const [separatedSession, setSeparatedSession] = useState<StemSeparationSessionResult | null>(null);

  // Audio playback & Web Audio AnalyserNode state
  const [isAuditioning, setIsAuditioning] = useState(false);
  const [isMonoMode, setIsMonoMode] = useState(false);
  const [auditionTarget, setAuditionTarget] = useState<'master' | string>('master');

  // Multitrack Provenance Filter & Notifications
  const [originFilter, setOriginFilter] = useState<'ALL' | StemOriginClassification | 'ALERTS'>('ALL');
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    title: string;
    detail: string;
  } | null>(null);
  const [verifyingStemId, setVerifyingStemId] = useState<string | null>(null);

  // Add / Ingest Stem Drawer state
  const [isAddStemOpen, setIsAddStemOpen] = useState(false);
  const [stemName, setStemName] = useState('');
  const [stemCategory, setStemCategory] = useState<StemCategory>('vocals');
  const [stemOrigin, setStemOrigin] = useState<StemOriginClassification>('HUMAN_RECORDED');
  const [stemTool, setStemTool] = useState('');
  const [stemCreator, setStemCreator] = useState('');
  const [stemHumanPct, setStemHumanPct] = useState(100);
  const [stemEnergyPct, setStemEnergyPct] = useState(25);
  const [stemFile, setStemFile] = useState<File | null>(null);
  const [isIngestingStem, setIsIngestingStem] = useState(false);

  // Per-stem hidden file input ref for local byte-for-byte SHA-256 verification
  const verifyFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingVerifyStemRef = useRef<StemProvenanceRecord | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const oscLRef = useRef<OscillatorNode | null>(null);
  const oscRRef = useRef<OscillatorNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);

  useEffect(() => {
    const unsub = aimVaultStore.subscribe(() => {
      setStoreVersion(v => v + 1);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (initialSongId && songs.some(s => s.songId === initialSongId)) {
      setSelectedSongId(initialSongId);
      setLabTab('forensic_isolation');
    }
  }, [initialSongId, songs]);

  useEffect(() => {
    if (songs.length > 0 && !songs.some(s => s.songId === selectedSongId)) {
      setSelectedSongId(songs[0].songId);
    }
  }, [songs, selectedSongId]);

  const currentSong =
    aimVaultStore.getSongById(selectedSongId) || songs.find(s => s.songId === selectedSongId) || songs[0];
  const activeVersion =
    currentSong?.versions.find(v => v.versionId === currentSong.activeVersionId) ||
    currentSong?.versions[0];
  const activeFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;

  const stems = currentSong ? aimVaultStore.getStemsForSong(currentSong.songId) : [];
  const stemSummary = currentSong
    ? aimVaultStore.getStemProvenanceSummary(currentSong.songId)
    : {
        totalStems: 0,
        verifiedCount: 0,
        mismatchCount: 0,
        unverifiedCount: 0,
        breakdown: {
          HUMAN_RECORDED: 0,
          HYBRID_PROCESSED: 0,
          AI_GENERATED: 0,
          SAMPLE_LICENSED: 0,
          UNVERIFIED: 0,
        },
        weightedHumanPercent: 0,
      };

  const activeSoloStem =
    auditionTarget !== 'master' ? stems.find(s => s.stemId === auditionTarget) : undefined;
  const activeSourceFileId = activeSoloStem ? activeSoloStem.fileId : activeFile?.fileId;
  const activeSourceSha256 = activeSoloStem ? activeSoloStem.sha256 : activeFile?.sha256;
  const playableBlobUrl = getPlayableAudioUrl(activeSourceFileId, activeSourceSha256);

  const stopAudition = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    if (oscLRef.current) {
      try {
        oscLRef.current.stop();
        oscLRef.current.disconnect();
      } catch {
        // Safe stop
      }
      oscLRef.current = null;
    }
    if (oscRRef.current) {
      try {
        oscRRef.current.stop();
        oscRRef.current.disconnect();
      } catch {
        // Safe stop
      }
      oscRRef.current = null;
    }
    if (gainRef.current) {
      try {
        gainRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      gainRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      analyserRef.current = null;
    }
    setIsAuditioning(false);
  };

  useEffect(() => {
    stopAudition();
    setAuditionTarget('master');
    setActionNotice(null);
    return () => {
      stopAudition();
    };
  }, [selectedSongId]);

  // Real Web Audio AnalyserNode rendering + baseline static spectral view when idle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const inspectedFile = activeSoloStem
      ? aimVaultStore.getFileById(activeSoloStem.fileId) || activeFile
      : activeFile;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Grid lines
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      for (let y = 0; y < canvas.height; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }

      const numBars = 48;
      const barWidth = canvas.width / numBars;

      if (isAuditioning && analyserRef.current) {
        const analyser = analyserRef.current;
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        const step = Math.max(1, Math.floor(freqData.length / numBars));
        for (let i = 0; i < numBars; i++) {
          const val = freqData[i * step] / 255;
          const height = Math.max(4, val * canvas.height * 0.85);
          ctx.fillStyle = i > 36 ? '#f59e0b' : activeSoloStem ? '#38bdf8' : '#10b981';
          ctx.fillRect(i * barWidth + 1, canvas.height - height, barWidth - 2, height);
        }

        // Live Time-Domain Oscilloscope
        ctx.strokeStyle = activeSoloStem ? '#10b981' : '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const sliceWidth = canvas.width / timeData.length;
        for (let i = 0; i < timeData.length; i++) {
          const v = timeData[i] / 128.0;
          const y = (v * canvas.height) / 2;
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * sliceWidth, y);
        }
        ctx.stroke();
      } else {
        // Static FFT Band Preview derived from stored active file/stem qualityMetrics.frequencyBands
        const bands = inspectedFile?.qualityMetrics?.frequencyBands;
        const bandValues = bands
          ? [
              bands.subBass,
              bands.bass,
              bands.lowMid,
              bands.mid,
              bands.highMid,
              bands.presence,
              bands.air,
            ]
          : [18, 24, 20, 22, 10, 4, 2];

        for (let i = 0; i < numBars; i++) {
          const bandIdx = Math.min(6, Math.floor((i / numBars) * 7));
          const normalized = Math.min(1, bandValues[bandIdx] / 35);
          const height = Math.max(6, normalized * canvas.height * 0.65);
          ctx.fillStyle =
            i > 36
              ? 'rgba(245, 158, 11, 0.35)'
              : activeSoloStem
              ? 'rgba(56, 189, 248, 0.35)'
              : 'rgba(16, 185, 129, 0.35)';
          ctx.fillRect(i * barWidth + 1, canvas.height - height, barWidth - 2, height);
        }

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height * 0.5);
        ctx.lineTo(canvas.width, canvas.height * 0.5);
        ctx.stroke();
      }

      if (isAuditioning) {
        animRef.current = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };
  }, [isAuditioning, activeFile, activeSoloStem]);

  const startAuditionForTarget = (target: 'master' | string) => {
    stopAudition();
    setAuditionTarget(target);

    const targetStem = target !== 'master' ? stems.find(s => s.stemId === target) : undefined;
    const blobUrl = targetStem
      ? getPlayableAudioUrl(targetStem.fileId, targetStem.sha256)
      : getPlayableAudioUrl(activeFile?.fileId, activeFile?.sha256);

    const ctx = getSharedAudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.78;
    analyserRef.current = analyser;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(blobUrl ? 0.8 : 0.12, ctx.currentTime);
    gain.connect(analyser);
    analyser.connect(ctx.destination);
    gainRef.current = gain;

    if (blobUrl) {
      if (!audioElRef.current) {
        audioElRef.current = new Audio();
        audioElRef.current.crossOrigin = 'anonymous';
        mediaSourceRef.current = ctx.createMediaElementSource(audioElRef.current);
      }
      const audio = audioElRef.current;
      audio.src = blobUrl;
      audio.loop = true;
      if (mediaSourceRef.current) {
        mediaSourceRef.current.disconnect();
        if (isMonoMode) {
          mediaSourceRef.current.channelCount = 1;
          mediaSourceRef.current.channelCountMode = 'explicit';
        } else {
          mediaSourceRef.current.channelCount = 2;
          mediaSourceRef.current.channelCountMode = 'max';
        }
        mediaSourceRef.current.connect(gain);
      }
      void audio.play();
      setIsAuditioning(true);
      return;
    }

    const oscProfile = targetStem
      ? getStemOscillatorProfile(targetStem.category)
      : { freqL: 220, freqR: 330, typeL: 'triangle' as OscillatorType, typeR: 'sine' as OscillatorType };

    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    oscL.type = oscProfile.typeL;
    oscR.type = oscProfile.typeR;
    oscL.frequency.setValueAtTime(oscProfile.freqL, ctx.currentTime);
    oscR.frequency.setValueAtTime(isMonoMode ? oscProfile.freqL : oscProfile.freqR, ctx.currentTime);

    const merger = ctx.createChannelMerger(2);
    oscL.connect(merger, 0, 0);
    oscR.connect(merger, 0, 1);
    merger.connect(gain);

    oscL.start();
    oscR.start();

    oscLRef.current = oscL;
    oscRRef.current = oscR;
    setIsAuditioning(true);
  };

  const toggleAudition = () => {
    if (isAuditioning) {
      stopAudition();
      return;
    }
    startAuditionForTarget(auditionTarget);
  };

  const handleSoloStem = (stemId: string) => {
    if (isAuditioning && auditionTarget === stemId) {
      stopAudition();
      return;
    }
    startAuditionForTarget(stemId);
  };

  const toggleMono = () => {
    const nextMono = !isMonoMode;
    setIsMonoMode(nextMono);
    if (isAuditioning && oscRRef.current) {
      const ctx = getSharedAudioContext();
      const oscProfile = activeSoloStem
        ? getStemOscillatorProfile(activeSoloStem.category)
        : { freqL: 220, freqR: 330 };
      oscRRef.current.frequency.setValueAtTime(nextMono ? oscProfile.freqL : oscProfile.freqR, ctx.currentTime);
    }
    if (mediaSourceRef.current) {
      mediaSourceRef.current.channelCount = nextMono ? 1 : 2;
      mediaSourceRef.current.channelCountMode = nextMono ? 'explicit' : 'max';
    }
  };

  const handleCopyHash = (id: string, sha: string) => {
    void navigator.clipboard.writeText(sha);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 1600);
  };

  const triggerVerifyLocalStemFile = (stem: StemProvenanceRecord) => {
    pendingVerifyStemRef.current = stem;
    if (verifyFileInputRef.current) {
      verifyFileInputRef.current.value = '';
      verifyFileInputRef.current.click();
    }
  };

  const handleLocalVerifyFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetStem = pendingVerifyStemRef.current;
    pendingVerifyStemRef.current = null;
    if (!file || !targetStem || !currentSong) return;

    setVerifyingStemId(targetStem.stemId);
    try {
      const result = await aimVaultStore.verifyStemIntegrity({
        songId: currentSong.songId,
        stemId: targetStem.stemId,
        candidateFile: file,
        actor: LAB_ACTOR,
      });

      setActionNotice({
        type: result.matched ? 'success' : 'error',
        title: result.matched
          ? `SHA-256 Verified: ${targetStem.name}`
          : `Hash Mismatch Detected: ${targetStem.name}`,
        detail: result.matched
          ? `File "${file.name}" matches sealed stem digest (${result.computedSha256.slice(0, 16)}...). Audit chain updated.`
          : `Uploaded "${file.name}" (${result.computedSha256.slice(0, 16)}...) does NOT match sealed digest (${targetStem.sha256.slice(0, 16)}...). Original stem record preserved.`,
      });
    } catch (err: unknown) {
      setActionNotice({
        type: 'error',
        title: 'Stem Verification Failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setVerifyingStemId(null);
    }
  };

  const handleReverifyVaultBlob = async (stem: StemProvenanceRecord) => {
    if (!currentSong) return;
    setVerifyingStemId(stem.stemId);
    try {
      const result = await aimVaultStore.verifyStemIntegrity({
        songId: currentSong.songId,
        stemId: stem.stemId,
        actor: LAB_ACTOR,
      });
      setActionNotice({
        type: result.matched ? 'success' : 'error',
        title: result.matched
          ? `In-Memory Stem Verified: ${stem.name}`
          : `In-Memory Hash Mismatch: ${stem.name}`,
        detail: `Recomputed SHA-256 ${result.computedSha256.slice(0, 16)}... against canonical ${stem.sha256.slice(0, 16)}...`,
      });
    } catch (err: unknown) {
      setActionNotice({
        type: 'warning',
        title: 'Local Stem File Required',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setVerifyingStemId(null);
    }
  };

  const handleSimulateTamperCheck = async (stem: StemProvenanceRecord) => {
    if (!currentSong) return;
    const rawBlob = getPlayableAudioBlob(stem.fileId, stem.sha256);
    if (!rawBlob) return;

    setVerifyingStemId(stem.stemId);
    try {
      const orig = new Uint8Array(await rawBlob.arrayBuffer());
      const mutated = new Uint8Array(orig);
      mutated[mutated.length - 1] ^= 0x01; // Flip 1 bit in an isolated copy only
      const tamperedBlob = new Blob([mutated], { type: rawBlob.type || 'audio/wav' });

      const result = await aimVaultStore.verifyStemIntegrity({
        songId: currentSong.songId,
        stemId: stem.stemId,
        candidateFile: tamperedBlob,
        actor: LAB_ACTOR,
      });

      setActionNotice({
        type: 'warning',
        title: `Non-Destructive 1-Bit Tamper Detected (${stem.stemId})`,
        detail: `Mutated candidate hash ${result.computedSha256.slice(0, 16)}... rejected against sealed ${stem.sha256.slice(0, 16)}... Original stem bytes remain intact; click "Re-Verify Bytes" to confirm recovery.`,
      });
    } finally {
      setVerifyingStemId(null);
    }
  };

  const handleChangeStemOrigin = async (
    stem: StemProvenanceRecord,
    nextOrigin: StemOriginClassification
  ) => {
    if (!currentSong) return;
    const defaultHumanPct =
      nextOrigin === 'HUMAN_RECORDED'
        ? 100
        : nextOrigin === 'HYBRID_PROCESSED'
        ? 55
        : nextOrigin === 'SAMPLE_LICENSED'
        ? 35
        : nextOrigin === 'AI_GENERATED'
        ? 15
        : 0;

    await aimVaultStore.updateStemProvenanceClassification({
      songId: currentSong.songId,
      stemId: stem.stemId,
      originClassification: nextOrigin,
      humanContributionPercent: defaultHumanPct,
      actor: LAB_ACTOR,
    });

    setActionNotice({
      type: 'success',
      title: `Stem Provenance Reclassified: ${stem.name}`,
      detail: `Updated lane to ${ORIGIN_LABELS[nextOrigin]} (${defaultHumanPct}% human). Logged STEM_PROVENANCE_CLASSIFIED to audit chain.`,
    });
  };

  const handleGenerateSyntheticStem = (
    preset: 'vocal_formant' | 'sub_bass' | 'stereo_percussion'
  ) => {
    const map = {
      vocal_formant: {
        filename: 'studio_lead_vocal_take1.wav',
        name: 'Lead Vocal Performance (Neumann U87)',
        category: 'vocals' as StemCategory,
        origin: 'HUMAN_RECORDED' as StemOriginClassification,
        tool: 'Neumann U87 Ai -> API 512c',
        creator: 'Session Lead Vocalist',
        human: 100,
      },
      sub_bass: {
        filename: 'synthetic_sub_bass_render.wav',
        name: 'Neural Sub Bass Layer (Gen Engine)',
        category: 'bass' as StemCategory,
        origin: 'AI_GENERATED' as StemOriginClassification,
        tool: 'Generative Sub Diffusion Engine v2',
        creator: 'AI Synthesis Engine',
        human: 15,
      },
      stereo_percussion: {
        filename: 'hybrid_drum_transient_bus.wav',
        name: 'Hybrid Stereo Percussion Bus',
        category: 'drums' as StemCategory,
        origin: 'HYBRID_PROCESSED' as StemOriginClassification,
        tool: 'Hardware Drum Machine + Neural Saturation',
        creator: 'Studio Producer',
        human: 65,
      },
    }[preset];

    const wav = generateSyntheticTestWav({
      filename: map.filename,
      type: preset,
      durationSeconds: 3,
      seed: preset === 'vocal_formant' ? 111 : preset === 'sub_bass' ? 222 : 333,
    });
    setStemFile(wav);
    setStemName(map.name);
    setStemCategory(map.category);
    setStemOrigin(map.origin);
    setStemTool(map.tool);
    setStemCreator(map.creator);
    setStemHumanPct(map.human);
  };

  const handleIngestStemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSong || !stemFile) return;

    setIsIngestingStem(true);
    try {
      const res = await aimVaultStore.ingestStemFile({
        songId: currentSong.songId,
        file: stemFile,
        name: stemName || stemFile.name,
        category: stemCategory,
        originClassification: stemOrigin,
        declaredToolOrInstrument: stemTool || 'Studio Hardware / DAW Bus',
        performerOrCreator: stemCreator || LAB_ACTOR.name,
        humanContributionPercent: stemHumanPct,
        energyContributionPercent: stemEnergyPct,
        actor: LAB_ACTOR,
      });

      setActionNotice({
        type: 'success',
        title: `Stem Registered & Sealed: ${res.stem.stemId}`,
        detail: `${res.stem.name} (${ORIGIN_LABELS[res.stem.originClassification]}) ingested with SHA-256 ${res.stem.sha256.slice(0, 16)}... and BS.1770 LUFS ${res.stem.integratedLUFS.toFixed(1)}.`,
      });
      setStemFile(null);
      setStemName('');
      setIsAddStemOpen(false);
    } catch (err: unknown) {
      setActionNotice({
        type: 'error',
        title: 'Stem Ingestion Failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsIngestingStem(false);
    }
  };

  const filteredStems = stems.filter(s => {
    if (originFilter === 'ALL') return true;
    if (originFilter === 'ALERTS') {
      return s.verificationStatus !== 'VERIFIED_MATCH' || s.truePeakDb > -1.0 || (s.lossyCutoffKhz ?? 22) < 18;
    }
    return s.originClassification === originFilter;
  });

  const inspectedMetrics = activeSoloStem
    ? {
        integratedLUFS: activeSoloStem.integratedLUFS,
        truePeakDb: activeSoloStem.truePeakDb,
        phaseCorrelation: activeSoloStem.phaseCorrelation,
        monoCompatibilityScore: Math.max(0, Math.min(100, Math.round((activeSoloStem.phaseCorrelation + 1) * 50))),
        dynamicRangeLRA: aimVaultStore.getFileById(activeSoloStem.fileId)?.qualityMetrics?.dynamicRangeLRA ?? 7.5,
        crestFactorDb: aimVaultStore.getFileById(activeSoloStem.fileId)?.qualityMetrics?.crestFactorDb ?? 12.8,
      }
    : {
        integratedLUFS: activeFile?.qualityMetrics?.integratedLUFS ?? -14.0,
        truePeakDb: activeFile?.qualityMetrics?.truePeakDb ?? -1.0,
        phaseCorrelation: activeFile?.qualityMetrics?.phaseCorrelation ?? 0.9,
        monoCompatibilityScore: activeFile?.qualityMetrics?.monoCompatibilityScore ?? 95,
        dynamicRangeLRA: activeFile?.qualityMetrics?.dynamicRangeLRA ?? 8.0,
        crestFactorDb: activeFile?.qualityMetrics?.crestFactorDb ?? 13.0,
      };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 pb-28 space-y-6">
      {/* Hidden per-stem local verification input */}
      <input
        ref={verifyFileInputRef}
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
        onChange={handleLocalVerifyFileSelected}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl text-slate-100 tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-emerald-400" />
            Audio Quality Lab & Multitrack Stem Forensics
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            ITU-R BS.1770-4 LUFS, 4x True Peak, FFT Spectrum, AI 4-Stem Separation, Stem-by-Stem Spectral Diff &amp; Phase Cancellation Comparator, and Per-Stem SHA-256 Verification.
          </p>
        </div>

        {/* Track Selector & Detail Link */}
        <div className="flex items-center gap-3">
          <select
            value={selectedSongId}
            onChange={e => setSelectedSongId(e.target.value)}
            className="text-xs font-mono bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5 text-slate-200 focus:outline-none focus:border-emerald-500"
          >
            {songs.map(s => (
              <option key={s.songId} value={s.songId}>
                {s.title} — {s.artist} ({s.songId})
              </option>
            ))}
          </select>

          {currentSong && (
            <button
              onClick={() => onOpenSongDetail(currentSong.songId)}
              className="px-3 py-1.5 text-xs font-mono font-medium text-slate-300 hover:text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded transition-colors inline-flex items-center gap-1.5"
            >
              Song Workstation
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {actionNotice && (
        <div
          className={`rounded-lg border p-3.5 flex items-start justify-between gap-3 text-xs ${
            actionNotice.type === 'success'
              ? 'bg-emerald-950/30 border-emerald-800 text-emerald-200'
              : actionNotice.type === 'warning'
              ? 'bg-amber-950/30 border-amber-800 text-amber-200'
              : 'bg-rose-950/40 border-rose-800 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  actionNotice.type === 'warning' ? 'text-amber-400' : 'text-rose-400'
                }`}
              />
            )}
            <div>
              <div className="font-semibold font-mono">{actionNotice.title}</div>
              <div className="text-[11px] opacity-90 mt-0.5 font-mono">{actionNotice.detail}</div>
            </div>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="text-slate-400 hover:text-slate-200 p-0.5"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Audio Lab Workspace Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap items-center p-1 bg-[#070b14] border border-slate-800 rounded-lg font-mono text-xs gap-1">
          {(
            [
              { id: 'forensic_isolation', label: 'Multi-Stem Forensic Isolation' },
              { id: 'lab_overview', label: 'Master Lab & 4-Stem Separation' },
              { id: 'spectral_diff', label: 'Spectral Diff Comparator' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id !== 'lab_overview' && isAuditioning) stopAudition();
                setLabTab(tab.id);
              }}
              className={`px-3.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                labTab === tab.id
                  ? 'bg-slate-800 text-cyan-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {currentSong && (
          <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2">
            <span className="text-slate-200 font-semibold">{currentSong.title}</span>
            <span aria-hidden="true">·</span>
            <span>{currentSong.artist}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stems.length} Sealed Vault Stems</span>
          </div>
        )}
      </div>

      {activeFile && currentSong && labTab === 'forensic_isolation' && (
        <MultiStemForensicIsolationView
          song={currentSong}
          activeMasterFile={activeFile}
          separatedSession={separatedSession}
          actor={LAB_ACTOR}
          onNotice={notice => setActionNotice(notice)}
          onStemSealed={() => setStoreVersion(v => v + 1)}
        />
      )}

      {activeFile && currentSong && labTab === 'spectral_diff' && (
        <SpectralDiffComparator
          song={currentSong}
          separatedSession={separatedSession}
          onNotice={notice => setActionNotice(notice)}
        />
      )}

      {activeFile && labTab === 'lab_overview' ? (
        <div className="space-y-6">
          {/* Real-time Web Audio AnalyserNode Oscilloscope & FFT Canvas */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
                  Live Web Audio AnalyserNode FFT & Oscilloscope
                  {activeSoloStem ? (
                    <span className="px-2 py-0.5 text-[10px] font-mono bg-sky-950/70 text-sky-300 border border-sky-800 rounded">
                      SOLO BUS: {activeSoloStem.name}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-[10px] font-mono bg-emerald-950/60 text-emerald-300 border border-emerald-800 rounded">
                      MASTER MIX BUS
                    </span>
                  )}
                </h3>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {playableBlobUrl
                    ? `Active Source: Decoded ${activeSoloStem ? 'Stem' : 'Master'} Audio Blob (Real-time AnalyserNode FFT)`
                    : `Active Source: Stored 7-Band FFT Profile / ${activeSoloStem ? `${CATEGORY_LABELS[activeSoloStem.category]} Stem` : 'Master'} Reference Tone`}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                {activeSoloStem && (
                  <button
                    onClick={() => {
                      if (isAuditioning) startAuditionForTarget('master');
                      else setAuditionTarget('master');
                    }}
                    className="px-2.5 py-1 rounded border bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700 transition-colors"
                  >
                    Return to Master Mix
                  </button>
                )}

                <button
                  onClick={toggleMono}
                  className={`px-2.5 py-1 rounded border transition-colors flex items-center gap-1.5 ${
                    isMonoMode
                      ? 'bg-amber-950 text-amber-300 border-amber-800'
                      : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="Sum channels to mono to test phase cancellation"
                >
                  <Headphones className="w-3 h-3" />
                  Mono Sum Check: {isMonoMode ? 'ACTIVE (L+R)' : 'STEREO'}
                </button>

                <button
                  onClick={toggleAudition}
                  className="px-3 py-1 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold rounded flex items-center gap-1.5 transition-colors"
                >
                  {isAuditioning ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  {isAuditioning ? 'Stop Analyser' : 'Audition & Analyse Live'}
                </button>
              </div>
            </div>

            <div className="bg-slate-950 rounded-lg border border-slate-800 p-2">
              <canvas ref={canvasRef} width={800} height={160} className="w-full h-40 block rounded" />
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-1">
              <span>20 Hz (Sub-Bass)</span>
              <span>1 kHz (Midrange)</span>
              <span>16 kHz (Lossy MP3 Cutoff Point)</span>
              <span>22.05 kHz (Nyquist Limit / 44.1k Master)</span>
            </div>
          </div>

          {/* Top Metric Gauges (Reflects Active Master OR Soloed Stem) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">
                Integrated Loudness {activeSoloStem ? '(Stem Solo)' : ''}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {inspectedMetrics.integratedLUFS.toFixed(1)}{' '}
                <span className="text-xs text-slate-400">LUFS</span>
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-1">
                Target: -14.0 LUFS (ITU-R BS.1770-4)
              </div>
            </div>

            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">
                4x True Peak Over-Shoot {activeSoloStem ? '(Stem Solo)' : ''}
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  inspectedMetrics.truePeakDb > -1.0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {inspectedMetrics.truePeakDb.toFixed(1)}{' '}
                <span className="text-xs text-slate-400">dBTP</span>
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-1">
                Ceiling threshold: -1.0 dBTP
              </div>
            </div>

            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">
                Phase Correlation {activeSoloStem ? '(Stem Solo)' : ''}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {inspectedMetrics.phaseCorrelation.toFixed(2)}
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-1">
                Mono compatibility: {inspectedMetrics.monoCompatibilityScore}/100
              </div>
            </div>

            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4">
              <div className="text-[10px] font-mono uppercase text-slate-400">
                Dynamic Range (LRA) {activeSoloStem ? '(Stem Solo)' : ''}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-100 mt-1">
                {inspectedMetrics.dynamicRangeLRA.toFixed(1)}{' '}
                <span className="text-xs text-slate-400">LU</span>
              </div>
              <div className="text-[10px] text-slate-500 font-mono mt-1">
                Crest factor: {inspectedMetrics.crestFactorDb.toFixed(1)} dB
              </div>
            </div>
          </div>

          {/* AI-POWERED 4-STEM SEPARATION & FORENSIC VERIFICATION WORKBENCH */}
          {currentSong && (
            <AiStemSeparatorPanel
              song={currentSong}
              activeMasterFile={activeFile}
              actor={LAB_ACTOR}
              onNotice={notice => setActionNotice(notice)}
              onStemSealed={() => setStoreVersion(v => v + 1)}
              onSessionChange={setSeparatedSession}
            />
          )}

          {/* MULTITRACK PROVENANCE SEPARATION & INDIVIDUAL STEM HASH VERIFICATION */}
          <div className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-400" />
                  Multitrack Provenance Separation & Individual Stem SHA-256 Verification
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Isolates human-performed instruments, hybrid DSP processing, and generative AI stems into immutable cryptographic evidence buses without overwriting master records.
                </p>
              </div>

              <button
                onClick={() => setIsAddStemOpen(v => !v)}
                className="px-3.5 py-2 text-xs font-mono font-semibold bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAddStemOpen ? 'Close Stem Ingest' : 'Ingest & Seal Individual Stem'}
              </button>
            </div>

            {/* Ingest Stem Drawer */}
            {isAddStemOpen && (
              <form
                onSubmit={handleIngestStemSubmit}
                className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono font-semibold text-slate-200 uppercase tracking-wider">
                    Register Non-Destructive Multitrack Stem (audio_stem)
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="text-slate-400">Deterministic QA Presets:</span>
                    <button
                      type="button"
                      onClick={() => handleGenerateSyntheticStem('vocal_formant')}
                      className="px-2 py-1 bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800 rounded transition-colors"
                    >
                      + Vocal WAV (Human)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateSyntheticStem('stereo_percussion')}
                      className="px-2 py-1 bg-sky-950/50 hover:bg-sky-900/60 text-sky-300 border border-sky-800 rounded transition-colors"
                    >
                      + Percussion WAV (Hybrid)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateSyntheticStem('sub_bass')}
                      className="px-2 py-1 bg-amber-950/50 hover:bg-amber-900/60 text-amber-300 border border-amber-800 rounded transition-colors"
                    >
                      + Sub Bass WAV (AI)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Stem Audio File (.wav, .flac, .mp3)
                    </label>
                    <label className="flex items-center justify-between px-3 py-2 bg-slate-900 border border-slate-700 hover:border-emerald-500 rounded cursor-pointer text-slate-200 font-mono">
                      <span className="truncate">
                        {stemFile ? `${stemFile.name} (${(stemFile.size / 1024).toFixed(1)} KB)` : 'Select local stem audio...'}
                      </span>
                      <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-2" />
                      <input
                        type="file"
                        accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
                        onChange={ev => {
                          const f = ev.target.files?.[0];
                          if (f) {
                            setStemFile(f);
                            if (!stemName) setStemName(f.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' '));
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Stem Name / Bus Label
                    </label>
                    <input
                      type="text"
                      value={stemName}
                      onChange={e => setStemName(e.target.value)}
                      placeholder="e.g. Lead Vocal Dry Take 2"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Stem Category
                    </label>
                    <select
                      value={stemCategory}
                      onChange={e => setStemCategory(e.target.value as StemCategory)}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
                    >
                      {(Object.keys(CATEGORY_LABELS) as StemCategory[]).map(cat => (
                        <option key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Provenance Origin Lane
                    </label>
                    <select
                      value={stemOrigin}
                      onChange={e => {
                        const val = e.target.value as StemOriginClassification;
                        setStemOrigin(val);
                        if (val === 'HUMAN_RECORDED') setStemHumanPct(100);
                        else if (val === 'AI_GENERATED') setStemHumanPct(15);
                        else if (val === 'HYBRID_PROCESSED') setStemHumanPct(55);
                      }}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
                    >
                      {(Object.keys(ORIGIN_LABELS) as StemOriginClassification[]).map(org => (
                        <option key={org} value={org}>
                          {ORIGIN_LABELS[org]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Instrument / Mic / AI Engine
                    </label>
                    <input
                      type="text"
                      value={stemTool}
                      onChange={e => setStemTool(e.target.value)}
                      placeholder="e.g. Neumann U87 / Suno v3.5"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                      Performer / Creator
                    </label>
                    <input
                      type="text"
                      value={stemCreator}
                      onChange={e => setStemCreator(e.target.value)}
                      placeholder="e.g. Session Musician or Model"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex items-center gap-6 text-xs font-mono">
                    <label className="flex items-center gap-2 text-slate-300">
                      Human Contribution %:
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={stemHumanPct}
                        onChange={e => setStemHumanPct(Number(e.target.value))}
                        className="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-right"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-slate-300">
                      Mix Energy Weight %:
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={stemEnergyPct}
                        onChange={e => setStemEnergyPct(Number(e.target.value))}
                        className="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded text-slate-100 text-right"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={!stemFile || isIngestingStem}
                    className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-mono font-semibold text-xs rounded transition-colors"
                  >
                    {isIngestingStem ? 'Computing SHA-256 & DSP...' : 'Compute SHA-256 & Seal Stem'}
                  </button>
                </div>
              </form>
            )}

            {/* Multitrack Provenance Separation Bar + KPI Strip */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
              <div className="lg:col-span-3 bg-slate-950/70 border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase text-slate-300 font-semibold">
                    Weighted Multitrack Provenance Separation ({stemSummary.totalStems} Stems Sealed)
                  </span>
                  <span className="text-xs font-mono text-emerald-400 font-semibold tabular-nums">
                    Weighted Human Authorship: {stemSummary.weightedHumanPercent}%
                  </span>
                </div>

                {/* Stacked Bar */}
                <div className="h-3.5 w-full bg-slate-900 rounded overflow-hidden flex border border-slate-800">
                  {stemSummary.breakdown.HUMAN_RECORDED > 0 && (
                    <div
                      style={{ width: `${stemSummary.breakdown.HUMAN_RECORDED}%` }}
                      className="bg-emerald-500 h-full transition-all"
                      title={`Human Recorded: ${stemSummary.breakdown.HUMAN_RECORDED}%`}
                    />
                  )}
                  {stemSummary.breakdown.HYBRID_PROCESSED > 0 && (
                    <div
                      style={{ width: `${stemSummary.breakdown.HYBRID_PROCESSED}%` }}
                      className="bg-sky-400 h-full transition-all"
                      title={`Hybrid Processed: ${stemSummary.breakdown.HYBRID_PROCESSED}%`}
                    />
                  )}
                  {stemSummary.breakdown.SAMPLE_LICENSED > 0 && (
                    <div
                      style={{ width: `${stemSummary.breakdown.SAMPLE_LICENSED}%` }}
                      className="bg-indigo-400 h-full transition-all"
                      title={`Licensed Sample: ${stemSummary.breakdown.SAMPLE_LICENSED}%`}
                    />
                  )}
                  {stemSummary.breakdown.AI_GENERATED > 0 && (
                    <div
                      style={{ width: `${stemSummary.breakdown.AI_GENERATED}%` }}
                      className="bg-amber-400 h-full transition-all"
                      title={`AI Generated: ${stemSummary.breakdown.AI_GENERATED}%`}
                    />
                  )}
                  {stemSummary.breakdown.UNVERIFIED > 0 && (
                    <div
                      style={{ width: `${stemSummary.breakdown.UNVERIFIED}%` }}
                      className="bg-slate-600 h-full transition-all"
                      title={`Unverified: ${stemSummary.breakdown.UNVERIFIED}%`}
                    />
                  )}
                </div>

                {/* Tabular Legend */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                    Human Recorded: <strong className="tabular-nums">{stemSummary.breakdown.HUMAN_RECORDED}%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" />
                    Hybrid Processed: <strong className="tabular-nums">{stemSummary.breakdown.HYBRID_PROCESSED}%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" />
                    AI Generated: <strong className="tabular-nums">{stemSummary.breakdown.AI_GENERATED}%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-indigo-400" />
                    Licensed Sample: <strong className="tabular-nums">{stemSummary.breakdown.SAMPLE_LICENSED}%</strong>
                  </span>
                </div>
              </div>

              {/* Cryptographic Stem Hash Status Summary */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 flex flex-col justify-between">
                <div className="text-[10px] font-mono uppercase text-slate-400">
                  Stem Hash Verification Gate
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-100">
                    {stemSummary.verifiedCount}/{stemSummary.totalStems}
                  </span>
                  <span className="text-xs font-mono text-emerald-400">SHA-256 Verified</span>
                </div>
                <div className="text-[11px] font-mono mt-2 flex items-center gap-3">
                  <span className={stemSummary.mismatchCount > 0 ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                    {stemSummary.mismatchCount} Mismatch
                  </span>
                  <span className={stemSummary.unverifiedCount > 0 ? 'text-amber-400' : 'text-slate-500'}>
                    {stemSummary.unverifiedCount} Pending Binary
                  </span>
                </div>
              </div>
            </div>

            {/* Provenance Lane Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                {(
                  [
                    { id: 'ALL', label: `All Stems (${stems.length})` },
                    { id: 'HUMAN_RECORDED', label: 'Human Recorded' },
                    { id: 'HYBRID_PROCESSED', label: 'Hybrid Processed' },
                    { id: 'AI_GENERATED', label: 'AI Generated' },
                    { id: 'ALERTS', label: 'Verification & DSP Alerts' },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setOriginFilter(tab.id)}
                    className={`px-2.5 py-1 rounded border transition-colors ${
                      originFilter === tab.id
                        ? 'bg-slate-800 text-slate-100 border-slate-600 font-semibold'
                        : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Individual Stem Verification Matrix */}
            {filteredStems.length === 0 ? (
              <div className="p-6 bg-slate-950/60 border border-slate-800 rounded-lg text-center text-xs font-mono text-slate-400">
                No stems match the active provenance filter for this track. Use "Ingest & Seal Individual Stem" above to separate multitrack stems.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredStems.map(stem => {
                  const hasMountedBlob = Boolean(getPlayableAudioBlob(stem.fileId, stem.sha256));
                  const isSoloActive = isAuditioning && auditionTarget === stem.stemId;
                  const isVerifying = verifyingStemId === stem.stemId;

                  return (
                    <div
                      key={stem.stemId}
                      className={`p-4 rounded-lg border transition-colors ${
                        stem.verificationStatus === 'HASH_MISMATCH'
                          ? 'bg-rose-950/20 border-rose-800/80'
                          : isSoloActive
                          ? 'bg-sky-950/20 border-sky-700'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        {/* Left: Stem Identity & Provenance Lane */}
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-mono text-slate-400">{stem.stemId}</span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-mono font-semibold border rounded ${
                                ORIGIN_STYLES[stem.originClassification]
                              }`}
                            >
                              {ORIGIN_LABELS[stem.originClassification]}
                            </span>
                            <span className="px-2 py-0.5 text-[10px] font-mono bg-slate-900 text-slate-300 border border-slate-700 rounded">
                              {CATEGORY_LABELS[stem.category]}
                            </span>
                            {stem.verificationStatus === 'VERIFIED_MATCH' ? (
                              <span className="px-2 py-0.5 text-[10px] font-mono bg-emerald-950/60 text-emerald-300 border border-emerald-800 rounded inline-flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3" />
                                VERIFIED SHA-256
                              </span>
                            ) : stem.verificationStatus === 'HASH_MISMATCH' ? (
                              <span className="px-2 py-0.5 text-[10px] font-mono bg-rose-950 text-rose-300 border border-rose-700 rounded inline-flex items-center gap-1 font-semibold">
                                <ShieldAlert className="w-3 h-3" />
                                HASH MISMATCH DETECTED
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[10px] font-mono bg-amber-950/60 text-amber-300 border border-amber-800 rounded inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                UNVERIFIED BINARY
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-baseline gap-2">
                            <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                              <FileAudio className="w-4 h-4 text-sky-400 shrink-0" />
                              {stem.name}
                            </h4>
                            <span className="text-[11px] font-mono text-slate-400">({stem.filename})</span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono text-slate-300 pt-1">
                            <div className="bg-slate-900/60 border border-slate-800 rounded px-2.5 py-1.5">
                              <span className="text-slate-500 block text-[9px] uppercase">Signal Chain / Engine</span>
                              <span className="truncate block">{stem.declaredToolOrInstrument}</span>
                            </div>
                            <div className="bg-slate-900/60 border border-slate-800 rounded px-2.5 py-1.5">
                              <span className="text-slate-500 block text-[9px] uppercase">Performer / Creator</span>
                              <span className="truncate block">{stem.performerOrCreator}</span>
                            </div>
                            <div className="bg-slate-900/60 border border-slate-800 rounded px-2.5 py-1.5">
                              <span className="text-slate-500 block text-[9px] uppercase">Mix Weight / Human %</span>
                              <span>
                                {stem.energyContributionPercent}% Mix • {stem.humanContributionPercent}% Human
                              </span>
                            </div>
                          </div>

                          {/* Canonical SHA-256 Digest + Last Verified Digest */}
                          <div className="bg-slate-900/70 border border-slate-800 rounded p-2.5 font-mono text-[11px] space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">
                                Canonical SHA-256:{' '}
                                <span className="text-emerald-400 break-all">{stem.sha256}</span>
                              </span>
                              <button
                                onClick={() => handleCopyHash(stem.stemId, stem.sha256)}
                                className="text-slate-400 hover:text-slate-200 p-1 shrink-0"
                                title="Copy canonical SHA-256"
                              >
                                {copiedHashId === stem.stemId ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            {stem.lastVerifiedSha256 && (
                              <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-x-3">
                                <span>
                                  Last Verified Digest:{' '}
                                  <span
                                    className={
                                      stem.lastVerifiedSha256.toLowerCase() === stem.sha256.toLowerCase()
                                        ? 'text-emerald-300'
                                        : 'text-rose-400 font-semibold'
                                    }
                                  >
                                    {stem.lastVerifiedSha256.slice(0, 24)}...
                                  </span>
                                </span>
                                {stem.lastVerifiedAt && (
                                  <span>At: {new Date(stem.lastVerifiedAt).toLocaleString()}</span>
                                )}
                              </div>
                            )}
                            {stem.notes && (
                              <div className="text-[10px] text-slate-400 pt-0.5">Note: {stem.notes}</div>
                            )}
                          </div>
                        </div>

                        {/* Right: Stem DSP Telemetry & Actions */}
                        <div className="lg:w-72 shrink-0 flex flex-col justify-between gap-3">
                          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                            <div className="p-2 bg-slate-900/70 border border-slate-800 rounded">
                              <div className="text-[9px] text-slate-500">LUFS / TRUE PEAK</div>
                              <div
                                className={`font-semibold tabular-nums ${
                                  stem.truePeakDb > -1.0 ? 'text-amber-400' : 'text-slate-200'
                                }`}
                              >
                                {stem.integratedLUFS.toFixed(1)} / {stem.truePeakDb.toFixed(1)} dBTP
                              </div>
                            </div>
                            <div className="p-2 bg-slate-900/70 border border-slate-800 rounded">
                              <div className="text-[9px] text-slate-500">PHASE / CUTOFF</div>
                              <div className="font-semibold tabular-nums text-slate-200">
                                {stem.phaseCorrelation.toFixed(2)} / {stem.lossyCutoffKhz ?? 22.0} kHz
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                            <button
                              onClick={() => handleSoloStem(stem.stemId)}
                              className={`flex-1 px-2.5 py-1.5 rounded border font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                                isSoloActive
                                  ? 'bg-sky-400 text-slate-950 border-sky-300'
                                  : 'bg-slate-900 hover:bg-slate-800 text-sky-300 border-slate-700'
                              }`}
                            >
                              {isSoloActive ? (
                                <>
                                  <Pause className="w-3 h-3 fill-current" />
                                  Stop Solo
                                </>
                              ) : (
                                <>
                                  <Play className="w-3 h-3 fill-current" />
                                  Audition Solo
                                </>
                              )}
                            </button>

                            <button
                              onClick={() => triggerVerifyLocalStemFile(stem)}
                              disabled={isVerifying}
                              className="flex-1 px-2.5 py-1.5 rounded border bg-slate-900 hover:bg-slate-800 text-emerald-300 border-slate-700 font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                              title="Select local stem file to verify SHA-256 byte-for-byte against canonical vault hash"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {isVerifying ? 'Hashing...' : 'Verify Local File'}
                            </button>
                          </div>

                          {hasMountedBlob && (
                            <div className="flex gap-2 text-[10px] font-mono">
                              <button
                                onClick={() => handleReverifyVaultBlob(stem)}
                                disabled={isVerifying}
                                className="flex-1 px-2 py-1 rounded border bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border-emerald-800 inline-flex items-center justify-center gap-1 transition-colors"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Re-Verify Bytes
                              </button>
                              <button
                                onClick={() => handleSimulateTamperCheck(stem)}
                                disabled={isVerifying}
                                className="flex-1 px-2 py-1 rounded border bg-rose-950/40 hover:bg-rose-900/50 text-rose-300 border-rose-800 inline-flex items-center justify-center gap-1 transition-colors"
                                title="Verify an isolated 1-byte mutated copy against canonical hash without changing the original file"
                              >
                                <ShieldAlert className="w-3 h-3" />
                                Test 1-Byte Tamper
                              </button>
                            </div>
                          )}

                          <div>
                            <label className="block text-[9px] font-mono uppercase text-slate-500 mb-1">
                              Reclassify Provenance Lane (Audit Logged)
                            </label>
                            <select
                              value={stem.originClassification}
                              onChange={e =>
                                handleChangeStemOrigin(
                                  stem,
                                  e.target.value as StemOriginClassification
                                )
                              }
                              className="w-full px-2 py-1 text-[11px] font-mono bg-slate-900 border border-slate-700 rounded text-slate-200 focus:outline-none focus:border-sky-500"
                            >
                              {(Object.keys(ORIGIN_LABELS) as StemOriginClassification[]).map(org => (
                                <option key={org} value={org}>
                                  {ORIGIN_LABELS[org]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Forensic Parameters & Warnings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Master Container Forensics
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                  <div className="text-slate-400 text-[10px]">CODEC / CONTAINER</div>
                  <div className="text-slate-200 font-semibold mt-0.5">
                    {activeFile.forensics?.codec} ({activeFile.forensics?.container})
                  </div>
                </div>

                <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                  <div className="text-slate-400 text-[10px]">BIT DEPTH / SAMPLE RATE</div>
                  <div className="text-slate-200 font-semibold mt-0.5">
                    {activeFile.forensics?.bitDepth}-bit / {(activeFile.forensics?.sampleRateHz ?? 0) / 1000} kHz
                  </div>
                </div>

                <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                  <div className="text-slate-400 text-[10px]">CHANNELS</div>
                  <div className="text-slate-200 font-semibold mt-0.5">
                    {activeFile.forensics?.channels === 2 ? 'Stereo (2-Channel)' : 'Mono (1-Channel)'}
                  </div>
                </div>

                <div className="p-3 bg-slate-900/60 rounded border border-slate-800">
                  <div className="text-slate-400 text-[10px]">BITRATE</div>
                  <div className="text-slate-200 font-semibold mt-0.5">
                    {activeFile.forensics?.bitrateKbps} kbps
                  </div>
                </div>
              </div>

              <div className="p-3 bg-slate-900/60 rounded border border-slate-800 text-xs font-mono">
                <div className="text-slate-400 text-[10px]">CANONICAL MASTER SHA-256 HASH</div>
                <div className="text-emerald-400 font-semibold mt-0.5 break-all">
                  {activeFile.sha256}
                </div>
              </div>
            </div>

            <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Master DSP Quality Assessment
              </h3>

              <div className="space-y-2 text-xs">
                <div className="p-3 bg-slate-900/60 rounded border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">DC Offset:</span>
                  <span className="font-mono text-slate-200 font-semibold">
                    {activeFile.qualityMetrics?.dcOffsetPercent}%{' '}
                    {(activeFile.qualityMetrics?.dcOffsetPercent ?? 0) < 0.05 ? '(Nominal)' : '(Warning)'}
                  </span>
                </div>

                <div className="p-3 bg-slate-900/60 rounded border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">Full-Scale Clipping:</span>
                  <span
                    className={`font-mono font-semibold ${
                      (activeFile.qualityMetrics?.clippingInstances ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {activeFile.qualityMetrics?.clippingInstances} clipped samples detected
                  </span>
                </div>

                <div className="p-3 bg-slate-900/60 rounded border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">Lossy Cutoff Frequency:</span>
                  <span className="font-mono text-slate-200 font-semibold">
                    {activeFile.qualityMetrics?.lossyCutoffKhz} kHz{' '}
                    {(activeFile.qualityMetrics?.lossyCutoffKhz ?? 22) < 18 ? '(Lossy Origin Transcode)' : '(Full Bandwidth)'}
                  </span>
                </div>
              </div>

              {activeFile.forensics?.technicalWarnings && activeFile.forensics.technicalWarnings.length > 0 ? (
                <div className="p-3 bg-amber-950/30 border border-amber-800 rounded text-xs text-amber-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Forensic Advisory:
                  </div>
                  {activeFile.forensics.technicalWarnings.map((w, idx) => (
                    <div key={idx} className="text-[11px] text-amber-200/90 ml-5">
                      • {w}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 bg-emerald-950/20 border border-emerald-800 rounded text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>No forensic defects, clipping, or lossy transcode cutoffs detected.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
