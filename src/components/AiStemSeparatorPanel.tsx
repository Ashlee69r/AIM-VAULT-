/**
 * AIM VAULT — AI-Powered 4-Stem Separation & Forensic Verification Studio
 * Isolates Vocals, Drums, Bass, and Instrumental tracks non-destructively using
 * Gemini multimodal audio forensic calibration + STFT HPSS / Mid-Side DSP,
 * with live bus AnalyserNode FFT, interactive crossover fine-tuning, WAV & signed JSON export,
 * and Vault SHA-256 sealing.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Download,
  ShieldCheck,
  Volume2,
  VolumeX,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Disc3,
  Mic2,
  Drum,
  Waves,
  Music,
  Copy,
  Check,
  FileAudio,
  Loader2,
  Activity,
  FileJson,
  SlidersHorizontal,
} from 'lucide-react';
import { AimFile, Song, StemOriginClassification } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { getPlayableAudioBlob, getSharedAudioContext } from '../services/audioAnalysis';
import {
  buildSignedSeparationReportJson,
  generateCompositeMasterWav,
  IsolatedStemKey,
  reSeparateSessionWithCalibration,
  runAiStemSeparation,
  SeparatedStemArtifact,
  StemDspCalibration,
  StemSeparationSessionResult,
} from '../services/stemSeparator';

interface AiStemSeparatorPanelProps {
  song: Song;
  activeMasterFile?: AimFile;
  actor: {
    userId: string;
    name: string;
    role: string;
    organization: string;
  };
  onNotice: (notice: { type: 'success' | 'warning' | 'error'; title: string; detail: string }) => void;
  onStemSealed?: (stemId: string) => void;
  onSessionChange?: (session: StemSeparationSessionResult | null) => void;
}

const STEM_ORDER: IsolatedStemKey[] = ['vocals', 'drums', 'bass', 'instrumental'];

const STEM_META: Record<
  IsolatedStemKey,
  {
    title: string;
    subtitle: string;
    shortcut: string;
    barColor: string;
    accentText: string;
    accentBorder: string;
    accentBg: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  vocals: {
    title: 'Vocals',
    subtitle: 'Center Formant Mask',
    shortcut: '1',
    barColor: '#38bdf8',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-800/80',
    accentBg: 'bg-sky-950/25',
    Icon: Mic2,
  },
  drums: {
    title: 'Drums',
    subtitle: 'HPSS Percussive Transients',
    shortcut: '2',
    barColor: '#f59e0b',
    accentText: 'text-amber-300',
    accentBorder: 'border-amber-800/80',
    accentBg: 'bg-amber-950/25',
    Icon: Drum,
  },
  bass: {
    title: 'Bass',
    subtitle: 'Harmonic Sub & Low Bus',
    shortcut: '3',
    barColor: '#10b981',
    accentText: 'text-emerald-300',
    accentBorder: 'border-emerald-800/80',
    accentBg: 'bg-emerald-950/25',
    Icon: Waves,
  },
  instrumental: {
    title: 'Instrumental',
    subtitle: 'Vocal-Notched Backing',
    shortcut: '4',
    barColor: '#a78bfa',
    accentText: 'text-violet-300',
    accentBorder: 'border-violet-800/80',
    accentBg: 'bg-violet-950/25',
    Icon: Music,
  },
};

const ORIGIN_TEXT: Record<StemOriginClassification, { label: string; tone: string }> = {
  HUMAN_RECORDED: { label: 'Human Recorded', tone: 'text-emerald-400' },
  HYBRID_PROCESSED: { label: 'Hybrid Processed', tone: 'text-sky-400' },
  AI_GENERATED: { label: 'AI Generated', tone: 'text-amber-400' },
  SAMPLE_LICENSED: { label: 'Licensed Sample', tone: 'text-indigo-400' },
  UNVERIFIED: { label: 'Unverified', tone: 'text-slate-400' },
};

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export const AiStemSeparatorPanel: React.FC<AiStemSeparatorPanelProps> = ({
  song,
  activeMasterFile,
  actor,
  onNotice,
  onStemSealed,
  onSessionChange,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceOriginLabel, setSourceOriginLabel] = useState<string>('');
  const [isSeparating, setIsSeparating] = useState(false);
  const [isRecalibrating, setIsRecalibrating] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [session, setSession] = useState<StemSeparationSessionResult | null>(null);

  useEffect(() => {
    onSessionChange?.(session);
  }, [session, onSessionChange]);

  // Interactive DSP fine-tuning drawer state
  const [isTuningOpen, setIsTuningOpen] = useState(false);
  const [draftCalibration, setDraftCalibration] = useState<StemDspCalibration | null>(null);

  // Synchronized Multitrack Mixer state
  const [isPlaying, setIsPlaying] = useState(false);
  const [listenMode, setListenMode] = useState<'stems' | 'master'>('stems');
  const [soloStem, setSoloStem] = useState<IsolatedStemKey | null>(null);
  const [mutedStems, setMutedStems] = useState<Record<IsolatedStemKey, boolean>>({
    vocals: false,
    drums: false,
    bass: false,
    instrumental: false,
  });
  const [gains, setGains] = useState<Record<IsolatedStemKey, number>>({
    vocals: 1,
    drums: 1,
    bass: 1,
    instrumental: 1,
  });
  const [playheadSec, setPlayheadSec] = useState(0);
  const [sealingKey, setSealingKey] = useState<IsolatedStemKey | 'all' | null>(null);
  const [copiedShaKey, setCopiedShaKey] = useState<string | null>(null);
  const [selectedDetailKey, setSelectedDetailKey] = useState<IsolatedStemKey>('vocals');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Synchronized Web Audio Buffer & Live Bus Analyser refs
  const buffersRef = useRef<Partial<Record<IsolatedStemKey | 'master', AudioBuffer>>>({});
  const sourcesRef = useRef<Partial<Record<IsolatedStemKey | 'master', AudioBufferSourceNode>>>({});
  const gainNodesRef = useRef<Partial<Record<IsolatedStemKey | 'master', GainNode>>>({});
  const busAnalyserRef = useRef<AnalyserNode | null>(null);
  const busCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const busCanvasRafRef = useRef<number | null>(null);
  const playbackStartCtxTimeRef = useRef(0);
  const playbackOffsetRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopMultitrackPlayback = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    (['master', ...STEM_ORDER] as const).forEach(key => {
      const src = sourcesRef.current[key];
      if (src) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // already stopped
        }
      }
      const g = gainNodesRef.current[key];
      if (g) {
        try {
          g.disconnect();
        } catch {
          // safe disconnect
        }
      }
    });
    if (busAnalyserRef.current) {
      try {
        busAnalyserRef.current.disconnect();
      } catch {
        // safe disconnect
      }
      busAnalyserRef.current = null;
    }
    sourcesRef.current = {};
    gainNodesRef.current = {};
    setIsPlaying(false);
  }, []);

  // Reset when user switches songs in Audio Lab
  useEffect(() => {
    stopMultitrackPlayback();
    buffersRef.current = {};
    setSession(null);
    setDraftCalibration(null);
    setIsTuningOpen(false);
    setErrorMessage(null);
    setPlayheadSec(0);
    playbackOffsetRef.current = 0;
    setSoloStem(null);
    setMutedStems({ vocals: false, drums: false, bass: false, instrumental: false });
    setGains({ vocals: 1, drums: 1, bass: 1, instrumental: 1 });
    setListenMode('stems');

    const mountedBlob = getPlayableAudioBlob(activeMasterFile?.fileId, activeMasterFile?.sha256);
    if (mountedBlob && activeMasterFile) {
      const f =
        mountedBlob instanceof File
          ? mountedBlob
          : new File([mountedBlob], activeMasterFile.filename, {
              type: mountedBlob.type || 'audio/wav',
            });
      setSourceFile(f);
      setSourceOriginLabel(`Mounted Vault Master (${activeMasterFile.fileId})`);
    } else {
      setSourceFile(null);
      setSourceOriginLabel('');
    }
  }, [song.songId, activeMasterFile?.fileId, activeMasterFile?.sha256, stopMultitrackPlayback]);

  useEffect(() => {
    return () => {
      stopMultitrackPlayback();
      if (busCanvasRafRef.current) {
        cancelAnimationFrame(busCanvasRafRef.current);
      }
    };
  }, [stopMultitrackPlayback]);

  // Live Real-Time Bus FFT Spectrum Strip inside Sync Deck
  useEffect(() => {
    const canvas = busCanvasRef.current;
    if (!canvas || !session) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const activeAccent =
      listenMode === 'master'
        ? '#94a3b8'
        : soloStem
        ? STEM_META[soloStem].barColor
        : '#10b981';

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 40;
      const barW = canvas.width / bars;

      if (isPlaying && busAnalyserRef.current) {
        const analyser = busAnalyserRef.current;
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const step = Math.max(1, Math.floor(data.length / bars));
        for (let i = 0; i < bars; i++) {
          const norm = data[i * step] / 255;
          const h = Math.max(2, norm * (canvas.height - 4));
          ctx.fillStyle = activeAccent;
          ctx.fillRect(i * barW + 1, canvas.height - h, Math.max(1, barW - 2), h);
        }
      } else {
        // Subtle idle baseline reflecting selected stem's 7-band FFT profile
        const targetMetrics =
          listenMode === 'master'
            ? activeMasterFile?.qualityMetrics?.frequencyBands
            : session.stems[soloStem || selectedDetailKey].qualityMetrics.frequencyBands;
        const bandArr = targetMetrics
          ? [
              targetMetrics.subBass,
              targetMetrics.bass,
              targetMetrics.lowMid,
              targetMetrics.mid,
              targetMetrics.highMid,
              targetMetrics.presence,
              targetMetrics.air,
            ]
          : [16, 22, 18, 20, 12, 7, 5];

        for (let i = 0; i < bars; i++) {
          const bIdx = Math.min(6, Math.floor((i / bars) * 7));
          const norm = Math.min(1, bandArr[bIdx] / 40);
          const h = Math.max(2, norm * (canvas.height - 6));
          ctx.fillStyle = activeAccent;
          ctx.globalAlpha = 0.35;
          ctx.fillRect(i * barW + 1, canvas.height - h, Math.max(1, barW - 2), h);
          ctx.globalAlpha = 1;
        }
      }

      busCanvasRafRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      if (busCanvasRafRef.current) cancelAnimationFrame(busCanvasRafRef.current);
    };
  }, [session, isPlaying, listenMode, soloStem, selectedDetailKey, activeMasterFile]);

  const computeEffectiveGain = useCallback(
    (key: IsolatedStemKey | 'master'): number => {
      if (listenMode === 'master') {
        return key === 'master' ? 0.92 : 0;
      }
      if (key === 'master') return 0;
      if (soloStem) {
        return soloStem === key ? gains[key] : 0;
      }
      if (mutedStems[key]) return 0;
      return gains[key] * 0.65;
    },
    [listenMode, soloStem, mutedStems, gains]
  );

  useEffect(() => {
    if (!isPlaying) return;
    const ctx = getSharedAudioContext();
    (['master', ...STEM_ORDER] as const).forEach(key => {
      const node = gainNodesRef.current[key];
      if (node) {
        node.gain.setTargetAtTime(computeEffectiveGain(key), ctx.currentTime, 0.015);
      }
    });
  }, [isPlaying, computeEffectiveGain]);

  const startMultitrackAt = useCallback(
    async (offsetSec: number) => {
      if (!session) return;
      stopMultitrackPlayback();

      const ctx = getSharedAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      if (!buffersRef.current.vocals) {
        const masterBuf = await (await fetch(session.masterBlobUrl)).arrayBuffer();
        buffersRef.current.master = await ctx.decodeAudioData(masterBuf);
        for (const key of STEM_ORDER) {
          const ab = await session.stems[key].file.arrayBuffer();
          buffersRef.current[key] = await ctx.decodeAudioData(ab);
        }
      }

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      analyser.connect(ctx.destination);
      busAnalyserRef.current = analyser;

      const duration = session.processedDurationSeconds || 1;
      const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, duration - 0.05)));
      playbackOffsetRef.current = safeOffset;
      playbackStartCtxTimeRef.current = ctx.currentTime - safeOffset;

      (['master', ...STEM_ORDER] as const).forEach(key => {
        const buf = buffersRef.current[key];
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = buf.duration;

        const g = ctx.createGain();
        g.gain.setValueAtTime(computeEffectiveGain(key), ctx.currentTime);
        src.connect(g);
        g.connect(analyser);
        src.start(0, safeOffset % buf.duration);

        sourcesRef.current[key] = src;
        gainNodesRef.current[key] = g;
      });

      setIsPlaying(true);

      const tick = () => {
        const elapsed = (ctx.currentTime - playbackStartCtxTimeRef.current) % duration;
        setPlayheadSec(elapsed);
        playbackOffsetRef.current = elapsed;
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [session, stopMultitrackPlayback, computeEffectiveGain]
  );

  const togglePlayPause = useCallback(() => {
    if (isPlaying) {
      stopMultitrackPlayback();
    } else {
      void startMultitrackAt(playbackOffsetRef.current);
    }
  }, [isPlaying, stopMultitrackPlayback, startMultitrackAt]);

  // Keyboard shortcuts when inspecting a separated session (Space = Play/Pause, 1-4 = Solo, 0 = Master A/B)
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '1') {
        setListenMode('stems');
        setSoloStem(prev => (prev === 'vocals' ? null : 'vocals'));
        setSelectedDetailKey('vocals');
      } else if (e.key === '2') {
        setListenMode('stems');
        setSoloStem(prev => (prev === 'drums' ? null : 'drums'));
        setSelectedDetailKey('drums');
      } else if (e.key === '3') {
        setListenMode('stems');
        setSoloStem(prev => (prev === 'bass' ? null : 'bass'));
        setSelectedDetailKey('bass');
      } else if (e.key === '4') {
        setListenMode('stems');
        setSoloStem(prev => (prev === 'instrumental' ? null : 'instrumental'));
        setSelectedDetailKey('instrumental');
      } else if (e.key === '0') {
        setListenMode(prev => (prev === 'master' ? 'stems' : 'master'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session]);

  const handleScrubToRatio = (ratio: number) => {
    if (!session) return;
    const targetSec = Math.max(0, Math.min(1, ratio)) * session.processedDurationSeconds;
    setPlayheadSec(targetSec);
    playbackOffsetRef.current = targetSec;
    if (isPlaying) {
      void startMultitrackAt(targetSec);
    }
  };

  const handleLoadCompositeReference = () => {
    const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const seed = song.songId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
    const wav = generateCompositeMasterWav({
      filename: `${slug || 'track'}_multibus_reference_master.wav`,
      bpm: song.dna?.bpm ?? 118,
      musicalKey: song.dna?.musicalKey ?? 'D Minor',
      seed,
      durationSeconds: 8,
    });
    setSourceFile(wav);
    setSourceOriginLabel(
      `Synthesized 4-Bus Reference Master (${song.dna?.bpm ?? 118} BPM · ${song.dna?.musicalKey ?? 'D Minor'})`
    );
    setErrorMessage(null);
  };

  const handleSelectLocalFile = (file: File | undefined) => {
    if (!file) return;
    setSourceFile(file);
    setSourceOriginLabel(`Local Audio Upload (${(file.size / 1024).toFixed(1)} KB)`);
    setErrorMessage(null);
  };

  const handleRunSeparation = async () => {
    let targetFile = sourceFile;
    let targetOrigin = sourceOriginLabel;

    if (!targetFile) {
      const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const seed = song.songId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
      targetFile = generateCompositeMasterWav({
        filename: `${slug || 'track'}_multibus_reference_master.wav`,
        bpm: song.dna?.bpm ?? 118,
        musicalKey: song.dna?.musicalKey ?? 'D Minor',
        seed,
        durationSeconds: 8,
      });
      targetOrigin = `Synthesized 4-Bus Reference Master (${song.dna?.bpm ?? 118} BPM)`;
      setSourceFile(targetFile);
      setSourceOriginLabel(targetOrigin);
    }

    stopMultitrackPlayback();
    buffersRef.current = {};
    setIsSeparating(true);
    setErrorMessage(null);
    setProgressPct(5);
    setProgressStage('Initializing non-destructive stem separation pipeline...');

    try {
      const result = await runAiStemSeparation({
        sourceFile: targetFile,
        songTitle: song.title,
        artist: song.artist,
        genre: song.genre,
        sourceMode: targetOrigin,
        onProgress: (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });

      setSession(result);
      setDraftCalibration(result.activeCalibration);
      setPlayheadSec(0);
      playbackOffsetRef.current = 0;
      setSoloStem('vocals');
      setSelectedDetailKey('vocals');
      setListenMode('stems');

      onNotice({
        type: 'success',
        title: `4-Stem AI Separation Complete (${result.sessionId})`,
        detail: `Isolated Vocals, Drums, Bass & Instrumental from ${result.sourceFilename} via ${result.aiReport.model}. Null-test residual: ${result.nullTestResidualDb.toFixed(1)} dB.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      onNotice({
        type: 'error',
        title: 'AI Stem Separation Failed',
        detail: msg,
      });
    } finally {
      setIsSeparating(false);
    }
  };

  const handleApplyManualCalibration = async () => {
    if (!session || !sourceFile || !draftCalibration) return;
    stopMultitrackPlayback();
    buffersRef.current = {};
    setIsRecalibrating(true);
    try {
      const updated = await reSeparateSessionWithCalibration(sourceFile, session, draftCalibration);
      setSession(updated);
      setPlayheadSec(0);
      playbackOffsetRef.current = 0;
      onNotice({
        type: 'success',
        title: 'DSP Crossovers Re-Applied Non-Destructively',
        detail: `Re-rendered all 4 isolated WAVs with updated SHA-256 digests and Null-Test residual ${updated.nullTestResidualDb.toFixed(1)} dB.`,
      });
    } catch (err: unknown) {
      onNotice({
        type: 'error',
        title: 'DSP Re-Calibration Failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsRecalibrating(false);
    }
  };

  const handleExportSignedReport = async () => {
    if (!session) return;
    const json = await buildSignedSeparationReportJson(
      { songId: song.songId, title: song.title, artist: song.artist },
      session
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aim_vault_stem_forensics_${session.sessionId.toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadStem = (stem: SeparatedStemArtifact) => {
    const a = document.createElement('a');
    a.href = stem.blobUrl;
    a.download = stem.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const sealSingleStem = async (key: IsolatedStemKey) => {
    if (!session) return;
    const artifact = session.stems[key];
    setSealingKey(key);
    try {
      const ai = artifact.aiAssessment;
      const res = await aimVaultStore.ingestStemFile({
        songId: song.songId,
        file: artifact.file,
        name: `AI Isolated ${STEM_META[key].title} — ${song.title}`,
        category: artifact.vaultCategory,
        originClassification: ai?.originAssessment ?? 'HYBRID_PROCESSED',
        declaredToolOrInstrument: `AIM Vault AI Separator (${session.aiReport.model} + STFT/HPSS)`,
        performerOrCreator: ai?.detectedElements || song.artist,
        humanContributionPercent: ai?.estimatedHumanContribution ?? 50,
        energyContributionPercent: ai?.estimatedMixEnergyPercent ?? artifact.rmsEnergySharePercent,
        notes: [
          `Source SHA-256: ${session.sourceSha256.slice(0, 16)}...`,
          `Centroid: ${artifact.spectralCentroidHz} Hz`,
          ai ? `AI Likelihood: ${ai.aiSynthesisLikelihood}%` : null,
          ai?.verificationNote,
        ]
          .filter(Boolean)
          .join(' | '),
        actor,
      });

      setSession(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          stems: {
            ...prev.stems,
            [key]: {
              ...prev.stems[key],
              sealedStemId: res.stem.stemId,
            },
          },
        };
      });

      onStemSealed?.(res.stem.stemId);
      onNotice({
        type: 'success',
        title: `Isolated ${STEM_META[key].title} Sealed (${res.stem.stemId})`,
        detail: `SHA-256 ${res.stem.sha256.slice(0, 20)}... recorded to immutable Multitrack Provenance Ledger & audit chain.`,
      });
    } catch (err: unknown) {
      onNotice({
        type: 'error',
        title: `Failed to Seal ${STEM_META[key].title} Stem`,
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSealingKey(null);
    }
  };

  const handleSealAllStems = async () => {
    if (!session) return;
    setSealingKey('all');
    let sealedCount = 0;
    try {
      for (const key of STEM_ORDER) {
        if (session.stems[key].sealedStemId) continue;
        const artifact = session.stems[key];
        const ai = artifact.aiAssessment;
        const res = await aimVaultStore.ingestStemFile({
          songId: song.songId,
          file: artifact.file,
          name: `AI Isolated ${STEM_META[key].title} — ${song.title}`,
          category: artifact.vaultCategory,
          originClassification: ai?.originAssessment ?? 'HYBRID_PROCESSED',
          declaredToolOrInstrument: `AIM Vault AI Separator (${session.aiReport.model} + STFT/HPSS)`,
          performerOrCreator: ai?.detectedElements || song.artist,
          humanContributionPercent: ai?.estimatedHumanContribution ?? 50,
          energyContributionPercent: ai?.estimatedMixEnergyPercent ?? artifact.rmsEnergySharePercent,
          notes: `Isolated from ${session.sourceFilename} (${session.sourceSha256.slice(0, 14)}...) | Centroid: ${artifact.spectralCentroidHz} Hz | AI Likelihood: ${ai?.aiSynthesisLikelihood ?? 0}%`,
          actor,
        });
        sealedCount++;
        setSession(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            stems: {
              ...prev.stems,
              [key]: {
                ...prev.stems[key],
                sealedStemId: res.stem.stemId,
              },
            },
          };
        });
        onStemSealed?.(res.stem.stemId);
      }

      onNotice({
        type: 'success',
        title: `Sealed ${sealedCount} Isolated Stems to Vault`,
        detail: `Vocals, Drums, Bass, and Instrumental stems for "${song.title}" are now SHA-256 anchored in the Multitrack Provenance Ledger.`,
      });
    } catch (err: unknown) {
      onNotice({
        type: 'error',
        title: 'Batch Stem Sealing Failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSealingKey(null);
    }
  };

  const handleCopySha = (key: string, sha: string) => {
    void navigator.clipboard.writeText(sha);
    setCopiedShaKey(key);
    setTimeout(() => setCopiedShaKey(null), 1500);
  };

  const activeDetailStem = session ? session.stems[selectedDetailKey] : null;
  const allSealed = session ? STEM_ORDER.every(k => Boolean(session.stems[k].sealedStemId)) : false;

  return (
    <section className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-lg text-slate-100 tracking-tight flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            AI Forensic Stem Separation Workbench
          </h2>
          <p className="text-xs text-slate-400">
            Non-destructively isolates Vocals, Drums, Bass, and Instrumental buses via Gemini spectral calibration and STFT HPSS / Mid-Side DSP for forensic auditioning and SHA-256 sealing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadCompositeReference}
            disabled={isSeparating || isRecalibrating}
            className="px-3 py-2 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded transition-colors whitespace-nowrap shrink-0"
          >
            Load 4-Bus Reference Master
          </button>

          <button
            type="button"
            onClick={() => void handleRunSeparation()}
            disabled={isSeparating || isRecalibrating}
            className="px-4 py-2 text-xs font-mono font-semibold bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {isSeparating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Separating ({progressPct}%)
              </>
            ) : (
              <>
                <Sliders className="w-3.5 h-3.5" />
                {session ? 'Re-Run AI Stem Separation' : 'Run AI Stem Separation'}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Source Intake Bar */}
      <div
        onDragOver={e => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={e => {
          e.preventDefault();
          setIsDraggingFile(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) handleSelectLocalFile(dropped);
        }}
        className={`rounded-lg border p-4 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          isDraggingFile
            ? 'bg-emerald-950/20 border-emerald-500'
            : 'bg-slate-950/70 border-slate-800'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
          onChange={e => handleSelectLocalFile(e.target.files?.[0])}
          className="hidden"
        />

        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
            <FileAudio className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-200 truncate">
              {sourceFile ? sourceFile.name : `No local master binary mounted for "${song.title}"`}
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
              {sourceFile ? (
                <>
                  <span>{sourceOriginLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{(sourceFile.size / 1024).toFixed(1)} KB</span>
                  <span aria-hidden="true">·</span>
                  <span>Original master bytes untouched</span>
                </>
              ) : (
                <span>
                  Drop any WAV/FLAC/MP3 master here, pick a local file, or click "Run AI Stem Separation" to synthesize a {song.dna?.bpm ?? 118} BPM 4-bus reference master.
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isSeparating || isRecalibrating}
          className="px-3 py-1.5 text-xs font-mono text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
        >
          <Upload className="w-3.5 h-3.5 text-emerald-400" />
          Upload Master Audio
        </button>
      </div>

      {/* Live Progress Bar */}
      {isSeparating && (
        <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-200">{progressStage}</span>
            <span className="text-emerald-400 tabular-nums font-semibold">{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full bg-slate-900 rounded overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Explicit Error Display */}
      {errorMessage && (
        <div className="bg-rose-950/30 border border-rose-800 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 font-mono">
            <div className="font-semibold text-rose-300">Separation Pipeline Error</div>
            <div className="text-[11px] opacity-90">{errorMessage}</div>
          </div>
        </div>
      )}

      {/* Separated 4-Stem Interactive Workstation */}
      {session && (
        <div className="space-y-5">
          {/* Synchronized Transport + Live Bus FFT Monitor + Master A/B Bar */}
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-mono font-semibold text-xs rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  {isPlaying ? 'Pause Sync Deck' : 'Play Sync Deck'}
                </button>

                <button
                  type="button"
                  onClick={() => handleScrubToRatio(0)}
                  className="p-2 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded transition-colors"
                  title="Reset playhead to 00:00.0"
                  aria-label="Reset playhead"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>

                <div className="font-mono text-xs tabular-nums text-slate-200 px-1.5">
                  {formatTimecode(playheadSec)}{' '}
                  <span className="text-slate-500">
                    / {formatTimecode(session.processedDurationSeconds)}
                  </span>
                </div>

                {/* A/B Listen Mode Segmented Control */}
                <div className="flex items-center p-0.5 bg-slate-900 border border-slate-800 rounded-md font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setListenMode('stems')}
                    className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                      listenMode === 'stems'
                        ? 'bg-slate-800 text-emerald-300 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Isolated Stems
                  </button>
                  <button
                    type="button"
                    onClick={() => setListenMode('master')}
                    className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                      listenMode === 'master'
                        ? 'bg-slate-800 text-sky-300 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Original Master A/B (0)
                  </button>
                </div>

                {/* Compact Real-Time Bus FFT Canvas */}
                <div className="hidden sm:flex items-center gap-2 bg-slate-900/80 border border-slate-800 rounded px-2 py-1">
                  <canvas ref={busCanvasRef} width={140} height={24} className="block" />
                  <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                    {isPlaying ? 'Live FFT' : 'Bus Profile'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setIsTuningOpen(v => !v)}
                  className={`px-2.5 py-1.5 rounded border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isTuningOpen
                      ? 'bg-sky-950/50 text-sky-300 border-sky-700'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Tune DSP
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportSignedReport()}
                  className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  title="Download cryptographically signed JSON forensic separation report"
                >
                  <FileJson className="w-3.5 h-3.5 text-sky-400" />
                  Export Report
                </button>

                <button
                  type="button"
                  onClick={() => void handleSealAllStems()}
                  disabled={sealingKey !== null || allSealed}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-emerald-300 border border-emerald-800/80 rounded inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {allSealed
                    ? 'All 4 Stems Sealed'
                    : sealingKey === 'all'
                    ? 'Sealing Stems...'
                    : 'Seal All 4 Stems'}
                </button>
              </div>
            </div>

            {/* Telemetry & Keyboard Shortcut Sub-Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-400">
              <div className="flex flex-wrap items-center gap-x-2">
                <span>Null Residual:</span>
                <span className="text-emerald-400 font-semibold tabular-nums">
                  {session.nullTestResidualDb.toFixed(1)} dB
                </span>
                <span aria-hidden="true">·</span>
                <span>Bleed Risk:</span>
                <span
                  className={
                    session.aiReport.bleedRiskLevel === 'LOW'
                      ? 'text-emerald-400 font-semibold'
                      : session.aiReport.bleedRiskLevel === 'HIGH'
                      ? 'text-rose-400 font-semibold'
                      : 'text-amber-400 font-semibold'
                  }
                >
                  {session.aiReport.bleedRiskLevel}
                </span>
                <span aria-hidden="true">·</span>
                <span>Keys: 1–4 Solo Stems, 0 Master A/B</span>
              </div>
              <span className="text-slate-500">Session {session.sessionId}</span>
            </div>
          </div>

          {/* Interactive DSP Crossover Fine-Tuning Drawer */}
          {isTuningOpen && draftCalibration && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div>
                  <h3 className="text-xs font-semibold text-slate-100">
                    Interactive DSP Crossover & Masking Calibration
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Adjust Gemini-calibrated separation parameters and re-isolate stems locally without overwriting the master or calling the AI again.
                  </p>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDraftCalibration(session.aiReport.dspCalibration)}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded transition-colors"
                  >
                    Reset to AI Calibration
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApplyManualCalibration()}
                    disabled={isRecalibrating}
                    className="px-3 py-1 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-semibold rounded transition-colors"
                  >
                    {isRecalibrating ? 'Re-Isolating...' : 'Apply & Re-Isolate'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[11px] font-mono">
                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Vocal Low Cut</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.vocalLowCutHz)} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    min={140}
                    max={360}
                    step={5}
                    value={draftCalibration.vocalLowCutHz}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev ? { ...prev, vocalLowCutHz: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-sky-400 cursor-pointer"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Vocal High Cut</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.vocalHighCutHz)} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4000}
                    max={9000}
                    step={100}
                    value={draftCalibration.vocalHighCutHz}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev ? { ...prev, vocalHighCutHz: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-sky-400 cursor-pointer"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Center Wiener Weight</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.vocalCenterWeight * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.35}
                    max={0.95}
                    step={0.02}
                    value={draftCalibration.vocalCenterWeight}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev ? { ...prev, vocalCenterWeight: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-sky-400 cursor-pointer"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Bass LPF Cutoff</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.bassCutoffHz)} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    min={120}
                    max={270}
                    step={5}
                    value={draftCalibration.bassCutoffHz}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev ? { ...prev, bassCutoffHz: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-emerald-400 cursor-pointer"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Drum HPSS Sensitivity</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.drumTransientSensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={0.95}
                    step={0.02}
                    value={draftCalibration.drumTransientSensitivity}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev ? { ...prev, drumTransientSensitivity: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-amber-400 cursor-pointer"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Instrumental Vocal Notch</span>
                    <span className="text-slate-200 tabular-nums">
                      {Math.round(draftCalibration.instrumentalVocalNotchDepth * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={0.96}
                    step={0.02}
                    value={draftCalibration.instrumentalVocalNotchDepth}
                    onChange={e =>
                      setDraftCalibration(prev =>
                        prev
                          ? { ...prev, instrumentalVocalNotchDepth: Number(e.target.value) }
                          : prev
                      )
                    }
                    className="w-full h-1.5 bg-slate-800 rounded accent-violet-400 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* 4-Track Synchronized Multitrack Waveform Lanes */}
          <div className="space-y-2.5">
            {STEM_ORDER.map(key => {
              const stem = session.stems[key];
              const meta = STEM_META[key];
              const Icon = meta.Icon;
              const isSolo = soloStem === key && listenMode === 'stems';
              const isMuted =
                listenMode === 'master' ||
                mutedStems[key] ||
                (soloStem !== null && soloStem !== key);
              const isSelected = selectedDetailKey === key;
              const ai = stem.aiAssessment;
              const playProgressPct =
                session.processedDurationSeconds > 0
                  ? (playheadSec / session.processedDurationSeconds) * 100
                  : 0;

              return (
                <div
                  key={key}
                  onClick={() => setSelectedDetailKey(key)}
                  className={`rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? `${meta.accentBg} ${meta.accentBorder}`
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    {/* Track Identity & Controls (4 cols) */}
                    <div className="lg:col-span-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${meta.accentText}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {meta.title}{' '}
                              <span className="text-[10px] font-mono font-normal text-slate-500">
                                [{meta.shortcut}]
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {meta.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setListenMode('stems');
                              setSoloStem(prev => (prev === key ? null : key));
                            }}
                            className={`w-7 h-7 rounded border font-bold transition-colors ${
                              isSolo
                                ? 'bg-sky-400 text-slate-950 border-sky-300'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                            title={`Solo ${meta.title} (Key ${meta.shortcut})`}
                          >
                            S
                          </button>

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setListenMode('stems');
                              if (soloStem === key) setSoloStem(null);
                              setMutedStems(prev => ({ ...prev, [key]: !prev[key] }));
                            }}
                            className={`w-7 h-7 rounded border font-bold transition-colors ${
                              mutedStems[key]
                                ? 'bg-rose-500/80 text-white border-rose-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                            title={`Mute ${meta.title}`}
                          >
                            M
                          </button>
                        </div>
                      </div>

                      {/* Gain Fader */}
                      <div className="flex items-center gap-2.5 text-[10px] font-mono text-slate-400">
                        {isMuted ? (
                          <VolumeX className="w-3 h-3 text-slate-500 shrink-0" />
                        ) : (
                          <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <input
                          type="range"
                          min={0}
                          max={1.5}
                          step={0.05}
                          value={gains[key]}
                          onClick={e => e.stopPropagation()}
                          onChange={e =>
                            setGains(prev => ({ ...prev, [key]: parseFloat(e.target.value) }))
                          }
                          aria-label={`${meta.title} gain`}
                          className="flex-1 h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-emerald-400"
                        />
                        <span className="w-10 text-right tabular-nums text-slate-300">
                          {Math.round(gains[key] * 100)}%
                        </span>
                      </div>

                      {/* Precision DSP Readout */}
                      <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-mono text-slate-400 tabular-nums">
                        <span>{stem.qualityMetrics.integratedLUFS.toFixed(1)} LUFS</span>
                        <span aria-hidden="true">·</span>
                        <span className={stem.qualityMetrics.truePeakDb > -1 ? 'text-amber-400' : ''}>
                          {stem.qualityMetrics.truePeakDb.toFixed(1)} dBTP
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{stem.spectralCentroidHz} Hz</span>
                      </div>
                    </div>

                    {/* Interactive Scrubbable Waveform (5 cols) */}
                    <div
                      className="lg:col-span-5 relative h-14 bg-slate-950 border border-slate-800/90 rounded px-1.5 flex items-center gap-[2px] overflow-hidden cursor-crosshair"
                      onClick={e => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = (e.clientX - rect.left) / rect.width;
                        handleScrubToRatio(ratio);
                      }}
                      title="Click anywhere along waveform to seek all synchronized stems"
                    >
                      {stem.waveformPeaks.map((peak, i) => {
                        const barPct = (i / stem.waveformPeaks.length) * 100;
                        const passed = barPct <= playProgressPct;
                        return (
                          <div
                            key={i}
                            className="flex-1 rounded-[1px] transition-opacity"
                            style={{
                              height: `${Math.max(10, Math.round(peak * 86))}%`,
                              backgroundColor: meta.barColor,
                              opacity: isMuted ? 0.18 : passed ? 0.95 : 0.48,
                            }}
                          />
                        );
                      })}
                      <div
                        className="absolute top-0 bottom-0 w-[1.5px] bg-white pointer-events-none"
                        style={{ left: `${playProgressPct}%` }}
                      />
                    </div>

                    {/* AI Provenance Readout & Actions (3 cols) */}
                    <div className="lg:col-span-3 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span
                          className={
                            ORIGIN_TEXT[ai?.originAssessment ?? 'UNVERIFIED'].tone + ' font-semibold'
                          }
                        >
                          {ORIGIN_TEXT[ai?.originAssessment ?? 'UNVERIFIED'].label}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          AI Risk:{' '}
                          <strong className="text-slate-200">{ai?.aiSynthesisLikelihood ?? 0}%</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleDownloadStem(stem);
                          }}
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                          title={`Download isolated ${meta.title} WAV`}
                        >
                          <Download className="w-3 h-3" />
                          WAV
                        </button>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            void sealSingleStem(key);
                          }}
                          disabled={sealingKey !== null || Boolean(stem.sealedStemId)}
                          className={`flex-1 px-2.5 py-1.5 rounded border font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                            stem.sealedStemId
                              ? 'bg-emerald-950/40 text-emerald-300 border-emerald-800/80'
                              : 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-slate-700'
                          }`}
                        >
                          {stem.sealedStemId ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Sealed
                            </>
                          ) : sealingKey === key ? (
                            'Sealing...'
                          ) : (
                            <>
                              <ShieldCheck className="w-3 h-3" />
                              Seal to Vault
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Split: Selected Stem Forensic Dossier + AI DSP Calibration & Verdict */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
            {activeDetailStem && (
              <div className="lg:col-span-7 bg-slate-950/70 border border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold text-slate-100">
                      Forensic Inspection: {STEM_META[activeDetailStem.stemKey].title} Bus
                    </h3>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2 tabular-nums">
                    <span>{activeDetailStem.sampleRateHz / 1000} kHz 16-bit WAV</span>
                    <span aria-hidden="true">·</span>
                    <span>Centroid {activeDetailStem.spectralCentroidHz} Hz</span>
                    <span aria-hidden="true">·</span>
                    <span>Mix Delta {activeDetailStem.attenuationVsMixDb.toFixed(1)} dB</span>
                  </div>
                </div>

                {activeDetailStem.aiAssessment && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-3 font-mono">
                      <div className="bg-slate-900/60 border border-slate-800 rounded p-2.5">
                        <div className="text-[10px] text-slate-400">Origin Assessment</div>
                        <div
                          className={`font-semibold mt-0.5 ${
                            ORIGIN_TEXT[activeDetailStem.aiAssessment.originAssessment].tone
                          }`}
                        >
                          {ORIGIN_TEXT[activeDetailStem.aiAssessment.originAssessment].label}
                        </div>
                      </div>
                      <div className="bg-slate-900/60 border border-slate-800 rounded p-2.5">
                        <div className="text-[10px] text-slate-400">AI Synthesis Likelihood</div>
                        <div className="font-semibold text-slate-100 tabular-nums mt-0.5">
                          {activeDetailStem.aiAssessment.aiSynthesisLikelihood}%
                        </div>
                      </div>
                      <div className="bg-slate-900/60 border border-slate-800 rounded p-2.5">
                        <div className="text-[10px] text-slate-400">Human Authorship Est.</div>
                        <div className="font-semibold text-emerald-400 tabular-nums mt-0.5">
                          {activeDetailStem.aiAssessment.estimatedHumanContribution}%
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Detected Acoustic Elements
                      </div>
                      <div className="text-slate-200 mt-0.5">
                        {activeDetailStem.aiAssessment.detectedElements}
                      </div>
                    </div>

                    {activeDetailStem.aiAssessment.forensicArtifacts.length > 0 && (
                      <div>
                        <div className="text-[11px] font-mono text-slate-400 mb-1">
                          Observable Forensic Markers
                        </div>
                        <ul className="space-y-1 text-slate-300">
                          {activeDetailStem.aiAssessment.forensicArtifacts.map((art, i) => (
                            <li key={i} className="text-[11px] font-mono flex items-start gap-2">
                              <span className="text-emerald-400">•</span>
                              <span>{art}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="text-[11px] text-slate-300 bg-slate-900/50 border border-slate-800 rounded p-2.5">
                      <span className="font-mono text-slate-400">Verification Guidance: </span>
                      {activeDetailStem.aiAssessment.verificationNote}
                    </div>
                  </div>
                )}

                {/* Isolated Stem SHA-256 Digest */}
                <div className="bg-slate-900/60 border border-slate-800 rounded p-2.5 flex items-center justify-between gap-2 text-[11px] font-mono">
                  <div className="min-w-0">
                    <span className="text-slate-400">Isolated Stem SHA-256: </span>
                    <span className="text-emerald-400 break-all">{activeDetailStem.sha256}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopySha(activeDetailStem.stemKey, activeDetailStem.sha256)}
                    className="text-slate-400 hover:text-slate-200 p-1 shrink-0"
                    title="Copy isolated stem SHA-256"
                  >
                    {copiedShaKey === activeDetailStem.stemKey ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Right 5 Cols: Overall AI Verdict & Calibrated Crossover Parameters */}
            <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800 rounded-lg p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Disc3 className="w-4 h-4 text-sky-400" />
                    <h3 className="text-xs font-semibold text-slate-100">
                      AI Forensic Verdict & DSP Calibration
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">
                    {session.aiReport.audioAttached ? 'Audio + DSP' : 'DSP Telemetry'}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {session.aiReport.overallVerdict}
                </p>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                  <div className="p-2 bg-slate-900/60 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400">Vocal Band Window</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {Math.round(session.activeCalibration.vocalLowCutHz)} –{' '}
                      {Math.round(session.activeCalibration.vocalHighCutHz)} Hz
                    </div>
                  </div>
                  <div className="p-2 bg-slate-900/60 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400">Bass LPF / Mono Lock</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {Math.round(session.activeCalibration.bassCutoffHz)} Hz ·{' '}
                      {Math.round(session.activeCalibration.bassMonoLock * 100)}%
                    </div>
                  </div>
                  <div className="p-2 bg-slate-900/60 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400">Center Mask Weight</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {Math.round(session.activeCalibration.vocalCenterWeight * 100)}%
                    </div>
                  </div>
                  <div className="p-2 bg-slate-900/60 border border-slate-800 rounded">
                    <div className="text-[10px] text-slate-400">Drum HPSS Sensitivity</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {Math.round(session.activeCalibration.drumTransientSensitivity * 100)}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-slate-300 bg-slate-900/60 border border-slate-800 rounded p-2.5">
                <span className="text-emerald-400 font-semibold">Next Audit Action: </span>
                {session.aiReport.recommendedAuditAction}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
