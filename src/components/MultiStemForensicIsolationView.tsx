/**
 * AIM VAULT — Advanced Multi-Stem Forensic Isolation Console
 * Asymmetric scientific workstation for individual audio tracks:
 *   - 6-bus STFT HPSS / Mid-Side / HF forensic decomposition
 *   - Real-time Web Audio Biquad Band-Pass Isolation + Mid/Side/Residual routing + 0.5x/0.75x/1.0x speed
 *   - 4 High-DPI Canvas Viewports: Log-Frequency Spectrogram (with A-B loop & passband mask),
 *     Stereo Lissajous Phase Goniometer, 6x6 Cross-Stem Bleed Matrix, and Transient Envelope Scope
 *   - Timestamped Forensic Marker pinning, Vault SHA-256 sealing, and Signed JSON Dossier export
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Activity,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Drum,
  FileJson,
  Loader2,
  Mic2,
  Music,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { AimFile, Song } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { getPlayableAudioBlob, getSharedAudioContext } from '../services/audioAnalysis';
import { StemSeparationSessionResult } from '../services/stemSeparator';
import {
  buildSignedForensicIsolationDossierJson,
  DEFAULT_ISOLATION_TUNING,
  FORENSIC_BUS_ORDER,
  FORENSIC_BUS_SPECS,
  ForensicAnnotationMarker,
  ForensicBusKey,
  ForensicMarkerCategory,
  generateForensicReferenceMasterWav,
  IsolatedForensicBusArtifact,
  IsolationTuningParams,
  MultiStemIsolationSession,
  runMultiStemForensicIsolation,
} from '../services/stemForensicIsolation';

interface MultiStemForensicIsolationViewProps {
  song: Song;
  activeMasterFile?: AimFile;
  separatedSession?: StemSeparationSessionResult | null;
  actor: {
    userId: string;
    name: string;
    role: string;
    organization: string;
  };
  onNotice?: (notice: { type: 'success' | 'warning' | 'error'; title: string; detail: string }) => void;
  onStemSealed?: (stemId: string) => void;
}

type ViewportMode = 'spectrogram' | 'goniometer' | 'bleed_matrix' | 'transient_scope';
type AuditionRouteMode = 'isolated' | 'master' | 'residual' | 'mid' | 'side';
type PlaybackRateOption = 0.5 | 0.75 | 1.0;

interface HoverProbe {
  xPx: number;
  yPx: number;
  timeSec?: number;
  freqHz?: number;
  magDb?: number;
  rowBus?: ForensicBusKey;
  colBus?: ForensicBusKey;
  bleedDb?: number;
}

const BUS_ICONS: Record<ForensicBusKey, React.FC<{ className?: string; style?: React.CSSProperties }>> = {
  vocals: Mic2,
  drums: Drum,
  bass: Waves,
  harmonics: Music,
  sideAmbience: Radio,
  ultraHigh: Sparkles,
};

const MARKER_LABELS: Record<ForensicMarkerCategory, string> = {
  VOCODER_ARTIFACT: 'Vocoder Artifact',
  SPLICE_EDIT: 'Splice / Edit Seam',
  PHASE_ANOMALY: 'Phase Anomaly',
  LOSSY_CUTOFF: 'Lossy Cutoff',
  HUMAN_MICROTIMING: 'Human Micro-Timing',
};

const MARKER_COLORS: Record<ForensicMarkerCategory, string> = {
  VOCODER_ARTIFACT: '#f43f5e',
  SPLICE_EDIT: '#f59e0b',
  PHASE_ANOMALY: '#22d3ee',
  LOSSY_CUTOFF: '#fb923c',
  HUMAN_MICROTIMING: '#10b981',
};

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function formatFreq(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

// Logarithmic slider conversion helpers for smooth musical frequency sweeping
const LOG_MIN_HZ = Math.log(20);
const LOG_MAX_HZ = Math.log(22050);

function hzToSliderPos(hz: number): number {
  const clamped = Math.max(20, Math.min(22050, hz));
  return Math.round(((Math.log(clamped) - LOG_MIN_HZ) / (LOG_MAX_HZ - LOG_MIN_HZ)) * 1000);
}

function sliderPosToHz(pos: number): number {
  const norm = Math.max(0, Math.min(1, pos / 1000));
  return Math.round(Math.exp(LOG_MIN_HZ + norm * (LOG_MAX_HZ - LOG_MIN_HZ)));
}

/**
 * Calibrated scientific obsidian-to-cobalt-cyan-amber-crimson dBFS color ramp (-90 dB to -6 dB).
 */
function dbToSpectrogramRgb(db: number): [number, number, number] {
  const norm = Math.max(0, Math.min(1, (db + 88) / 80));
  if (norm < 0.25) {
    const t = norm / 0.25;
    return [
      Math.round(7 + t * (12 - 7)),
      Math.round(10 + t * (28 - 10)),
      Math.round(18 + t * (58 - 18)),
    ];
  } else if (norm < 0.55) {
    const t = (norm - 0.25) / 0.3;
    return [
      Math.round(12 + t * (6 - 12)),
      Math.round(28 + t * (170 - 28)),
      Math.round(58 + t * (205 - 58)),
    ];
  } else if (norm < 0.82) {
    const t = (norm - 0.55) / 0.27;
    return [
      Math.round(6 + t * (245 - 6)),
      Math.round(170 + t * (158 - 170)),
      Math.round(205 + t * (11 - 205)),
    ];
  } else {
    const t = (norm - 0.82) / 0.18;
    return [
      Math.round(245 + t * (251 - 245)),
      Math.round(158 + t * (113 - 158)),
      Math.round(11 + t * (133 - 11)),
    ];
  }
}

function bleedDbToColor(db: number): string {
  // -48 dB (clean dark slate) -> -18 dB (cyan) -> -6 dB (amber) -> 0 dB (self slate/emerald)
  if (db >= -0.05) return 'rgba(16, 185, 129, 0.22)';
  const norm = Math.max(0, Math.min(1, (db + 48) / 48));
  if (norm < 0.5) {
    const t = norm / 0.5;
    return `rgba(${Math.round(15 + t * 10)}, ${Math.round(25 + t * 115)}, ${Math.round(45 + t * 135)}, 0.78)`;
  }
  const t = (norm - 0.5) / 0.5;
  return `rgba(${Math.round(25 + t * 220)}, ${Math.round(140 + t * 18)}, ${Math.round(180 - t * 165)}, 0.82)`;
}

export const MultiStemForensicIsolationView: React.FC<MultiStemForensicIsolationViewProps> = ({
  song,
  activeMasterFile,
  separatedSession,
  actor,
  onNotice,
  onStemSealed,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [session, setSession] = useState<MultiStemIsolationSession | null>(null);
  const [isIsolating, setIsIsolating] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active inspection & viewport controls
  const [activeBus, setActiveBus] = useState<ForensicBusKey>('vocals');
  const [viewportMode, setViewportMode] = useState<ViewportMode>('spectrogram');
  const [auditionRoute, setAuditionRoute] = useState<AuditionRouteMode>('isolated');
  const [playbackRate, setPlaybackRate] = useState<PlaybackRateOption>(1.0);

  // Multi-bus mixer state (defaults to soloing active bus for focused isolation)
  const [soloBus, setSoloBus] = useState<ForensicBusKey | null>('vocals');
  const [mutedBuses, setMutedBuses] = useState<Record<ForensicBusKey, boolean>>({
    vocals: false,
    drums: false,
    bass: false,
    harmonics: false,
    sideAmbience: false,
    ultraHigh: false,
  });
  const [busGains, setBusGains] = useState<Record<ForensicBusKey, number>>({
    vocals: 1.0,
    drums: 1.0,
    bass: 1.0,
    harmonics: 1.0,
    sideAmbience: 1.0,
    ultraHigh: 1.0,
  });

  // Live Web Audio Band-Pass Filter state
  const [hpfHz, setHpfHz] = useState<number>(20);
  const [lpfHz, setLpfHz] = useState<number>(22050);

  // STFT Decomposition Tuning drawer
  const [isTuningOpen, setIsTuningOpen] = useState(false);
  const [tuning, setTuning] = useState<IsolationTuningParams>(DEFAULT_ISOLATION_TUNING);

  // Playback & A-B Loop state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [loopRegion, setLoopRegion] = useState<{ startSec: number; endSec: number } | null>(null);
  const [dragLoopStartSec, setDragLoopStartSec] = useState<number | null>(null);
  const [hoverProbe, setHoverProbe] = useState<HoverProbe | null>(null);

  // Pinned Forensic Markers
  const [markers, setMarkers] = useState<ForensicAnnotationMarker[]>([]);
  const [markerCategory, setMarkerCategory] = useState<ForensicMarkerCategory>('VOCODER_ARTIFACT');
  const [markerNote, setMarkerNote] = useState('');

  // Action states
  const [isSealingBus, setIsSealingBus] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>({
    width: 820,
    height: 360,
  });

  // Refs for Web Audio graph & canvas
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const audioBuffersRef = useRef<
    Partial<Record<ForensicBusKey | 'master' | `res_${ForensicBusKey}`, AudioBuffer>>
  >({});
  const sourceNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const busGainNodesRef = useRef<Partial<Record<ForensicBusKey | 'master' | 'residual', GainNode>>>({});
  const hpfNodeRef = useRef<BiquadFilterNode | null>(null);
  const lpfNodeRef = useRef<BiquadFilterNode | null>(null);
  const extraNodesRef = useRef<AudioNode[]>([]);
  const rafRef = useRef<number | null>(null);
  const playOffsetRef = useRef(0);
  const playStartCtxTimeRef = useRef(0);
  const runIdRef = useRef(0);

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    for (const src of sourceNodesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    sourceNodesRef.current = [];

    Object.values(busGainNodesRef.current).forEach(node => {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // safe disconnect
        }
      }
    });
    busGainNodesRef.current = {};

    for (const node of extraNodesRef.current) {
      try {
        node.disconnect();
      } catch {
        // safe disconnect
      }
    }
    extraNodesRef.current = [];
    hpfNodeRef.current = null;
    lpfNodeRef.current = null;
    setIsPlaying(false);
  }, []);

  // Responsive canvas sizing via ResizeObserver
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const updateSize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = viewportMode === 'bleed_matrix' ? 370 : 350;
      setCanvasDims(prev => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [viewportMode]);

  // Trigger 6-bus forensic isolation whenever track changes or sourceFile is updated
  const executeIsolation = useCallback(
    async (targetFile: File, originLabel: string, activeTuning: IsolationTuningParams) => {
      const myRun = ++runIdRef.current;
      stopPlayback();
      audioBuffersRef.current = {};
      setIsIsolating(true);
      setErrorMsg(null);
      setProgressPct(8);
      setProgressStage('Initializing 6-bus forensic isolation pipeline...');

      try {
        const result = await runMultiStemForensicIsolation({
          songId: song.songId,
          songTitle: song.title,
          artist: song.artist,
          sourceFile: targetFile,
          sourceOriginLabel: originLabel,
          tuning: activeTuning,
          maxSeconds: 16,
          onProgress: (stage, pct) => {
            if (runIdRef.current !== myRun) return;
            setProgressStage(stage);
            setProgressPct(pct);
          },
        });
        if (runIdRef.current !== myRun) return;
        setSession(result);
        setPlayheadSec(0);
        playOffsetRef.current = 0;
        setLoopRegion(null);
      } catch (err: unknown) {
        if (runIdRef.current !== myRun) return;
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMsg(msg);
        onNotice?.({
          type: 'error',
          title: 'Multi-Stem Forensic Isolation Failed',
          detail: msg,
        });
      } finally {
        if (runIdRef.current === myRun) {
          setIsIsolating(false);
        }
      }
    },
    [song.songId, song.title, song.artist, stopPlayback, onNotice]
  );

  // Auto-load track master (or synthesized BPM/key reference) whenever selected track changes
  useEffect(() => {
    stopPlayback();
    setMarkers([]);
    setLoopRegion(null);
    setHpfHz(20);
    setLpfHz(22050);
    setAuditionRoute('isolated');
    setActiveBus('vocals');
    setSoloBus('vocals');
    setTuning(DEFAULT_ISOLATION_TUNING);

    const mountedBlob = getPlayableAudioBlob(activeMasterFile?.fileId, activeMasterFile?.sha256);
    let nextFile: File;
    let nextLabel: string;

    if (mountedBlob && activeMasterFile) {
      nextFile =
        mountedBlob instanceof File
          ? mountedBlob
          : new File([mountedBlob], activeMasterFile.filename, {
              type: mountedBlob.type || 'audio/wav',
            });
      nextLabel = `Vault Master (${activeMasterFile.fileId})`;
    } else {
      const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const seed = song.songId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
      nextFile = generateForensicReferenceMasterWav({
        filename: `${slug || 'track'}_forensic_master.wav`,
        bpm: song.dna?.bpm ?? 118,
        musicalKey: song.dna?.musicalKey ?? 'D Minor',
        seed,
        durationSeconds: 7,
      });
      nextLabel = `Track Forensic Master (${song.dna?.bpm ?? 118} BPM · ${song.dna?.musicalKey ?? 'D Minor'})`;
    }

    setSourceFile(nextFile);
    setSourceLabel(nextLabel);
    void executeIsolation(nextFile, nextLabel, DEFAULT_ISOLATION_TUNING);

    return () => {
      stopPlayback();
    };
  }, [song.songId, activeMasterFile?.fileId, activeMasterFile?.sha256]);

  // Compute effective gain per bus in 'isolated' route
  const computeBusGain = useCallback(
    (key: ForensicBusKey): number => {
      if (soloBus) return soloBus === key ? busGains[key] : 0;
      if (mutedBuses[key]) return 0;
      return busGains[key] * 0.58;
    },
    [soloBus, mutedBuses, busGains]
  );

  // Real-time parameter updates while playing (filter cutoffs & bus gains)
  useEffect(() => {
    if (!isPlaying) return;
    const ctx = getSharedAudioContext();
    if (hpfNodeRef.current) {
      hpfNodeRef.current.frequency.setTargetAtTime(Math.max(20, hpfHz), ctx.currentTime, 0.015);
    }
    if (lpfNodeRef.current) {
      lpfNodeRef.current.frequency.setTargetAtTime(Math.min(22050, lpfHz), ctx.currentTime, 0.015);
    }
    if (auditionRoute === 'isolated') {
      FORENSIC_BUS_ORDER.forEach(k => {
        const g = busGainNodesRef.current[k];
        if (g) g.gain.setTargetAtTime(computeBusGain(k), ctx.currentTime, 0.015);
      });
    }
  }, [isPlaying, hpfHz, lpfHz, auditionRoute, computeBusGain]);

  const startPlaybackAt = useCallback(
    async (
      offsetSec: number,
      overrideRoute?: AuditionRouteMode,
      overrideRate?: PlaybackRateOption,
      overrideActiveBus?: ForensicBusKey
    ) => {
      if (!session) return;
      stopPlayback();

      const route = overrideRoute ?? auditionRoute;
      const rate = overrideRate ?? playbackRate;
      const targetBus = overrideActiveBus ?? activeBus;

      const ctx = getSharedAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Lazy decode audio buffers as needed
      if (!audioBuffersRef.current.master) {
        const masterAb = await (await fetch(session.masterBlobUrl)).arrayBuffer();
        audioBuffersRef.current.master = await ctx.decodeAudioData(masterAb);
      }

      if (route === 'isolated' || route === 'mid' || route === 'side') {
        for (const k of FORENSIC_BUS_ORDER) {
          if (!audioBuffersRef.current[k]) {
            const ab = await session.buses[k].file.arrayBuffer();
            audioBuffersRef.current[k] = await ctx.decodeAudioData(ab);
          }
        }
      }

      if (route === 'residual') {
        const resKey = `res_${targetBus}` as const;
        if (!audioBuffersRef.current[resKey]) {
          const ab = await session.buses[targetBus].residualFile.arrayBuffer();
          audioBuffersRef.current[resKey] = await ctx.decodeAudioData(ab);
        }
      }

      // Build processing chain: SumBus -> HPF -> LPF -> [Mid/Side Matrix] -> MasterOut
      const sumBus = ctx.createGain();
      sumBus.gain.setValueAtTime(1.0, ctx.currentTime);

      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.setValueAtTime(Math.max(20, hpfHz), ctx.currentTime);
      hpf.Q.setValueAtTime(0.707, ctx.currentTime);

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(Math.min(22050, lpfHz), ctx.currentTime);
      lpf.Q.setValueAtTime(0.707, ctx.currentTime);

      hpfNodeRef.current = hpf;
      lpfNodeRef.current = lpf;

      sumBus.connect(hpf);
      hpf.connect(lpf);

      const nodesToTrack: AudioNode[] = [sumBus, hpf, lpf];

      if (route === 'mid' || route === 'side') {
        const splitter = ctx.createChannelSplitter(2);
        const lGain = ctx.createGain();
        const rGain = ctx.createGain();
        const monoSum = ctx.createGain();
        const merger = ctx.createChannelMerger(2);

        lGain.gain.setValueAtTime(0.5, ctx.currentTime);
        rGain.gain.setValueAtTime(route === 'mid' ? 0.5 : -0.5, ctx.currentTime);
        monoSum.gain.setValueAtTime(1.0, ctx.currentTime);

        lpf.connect(splitter);
        splitter.connect(lGain, 0);
        splitter.connect(rGain, 1);
        lGain.connect(monoSum);
        rGain.connect(monoSum);
        monoSum.connect(merger, 0, 0);
        monoSum.connect(merger, 0, 1);
        merger.connect(ctx.destination);

        nodesToTrack.push(splitter, lGain, rGain, monoSum, merger);
      } else {
        lpf.connect(ctx.destination);
      }

      extraNodesRef.current = nodesToTrack;

      const duration = Math.max(0.2, session.processedDurationSeconds);
      const loopStart = loopRegion ? Math.max(0, Math.min(loopRegion.startSec, duration - 0.1)) : 0;
      const loopEnd = loopRegion
        ? Math.max(loopStart + 0.1, Math.min(loopRegion.endSec, duration))
        : duration;
      const safeOffset =
        offsetSec >= loopStart && offsetSec < loopEnd ? offsetSec : loopStart;

      const mountSource = (buf: AudioBuffer, gainVal: number, gainKey: ForensicBusKey | 'master' | 'residual') => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.setValueAtTime(rate, ctx.currentTime);
        src.loop = true;
        src.loopStart = loopStart;
        src.loopEnd = Math.min(loopEnd, buf.duration);

        const g = ctx.createGain();
        g.gain.setValueAtTime(gainVal, ctx.currentTime);
        src.connect(g);
        g.connect(sumBus);
        src.start(0, Math.min(safeOffset, Math.max(0, buf.duration - 0.02)));

        sourceNodesRef.current.push(src);
        busGainNodesRef.current[gainKey] = g;
      };

      if (route === 'master' && audioBuffersRef.current.master) {
        mountSource(audioBuffersRef.current.master, 0.9, 'master');
      } else if (route === 'residual') {
        const resBuf = audioBuffersRef.current[`res_${targetBus}`];
        if (resBuf) mountSource(resBuf, 0.9, 'residual');
      } else if (route === 'mid' || route === 'side') {
        const busBuf = audioBuffersRef.current[targetBus];
        if (busBuf) mountSource(busBuf, 0.95, targetBus);
      } else {
        FORENSIC_BUS_ORDER.forEach(k => {
          const buf = audioBuffersRef.current[k];
          if (buf) mountSource(buf, computeBusGain(k), k);
        });
      }

      playOffsetRef.current = safeOffset;
      playStartCtxTimeRef.current = ctx.currentTime;
      setIsPlaying(true);

      const loopSpan = Math.max(0.1, loopEnd - loopStart);
      const tick = () => {
        const elapsedAudio = (ctx.currentTime - playStartCtxTimeRef.current) * rate;
        const pos = loopStart + ((safeOffset - loopStart + elapsedAudio) % loopSpan);
        setPlayheadSec(pos);
        playOffsetRef.current = pos;
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [session, auditionRoute, playbackRate, activeBus, hpfHz, lpfHz, loopRegion, stopPlayback, computeBusGain]
  );

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
    } else {
      void startPlaybackAt(playOffsetRef.current);
    }
  }, [isPlaying, stopPlayback, startPlaybackAt]);

  // Restart playback seamlessly if route, rate, or loop region changes while playing
  const handleChangeRoute = (nextRoute: AuditionRouteMode) => {
    setAuditionRoute(nextRoute);
    if (isPlaying) {
      void startPlaybackAt(playOffsetRef.current, nextRoute, playbackRate, activeBus);
    }
  };

  const handleChangeRate = (nextRate: PlaybackRateOption) => {
    setPlaybackRate(nextRate);
    if (isPlaying) {
      void startPlaybackAt(playOffsetRef.current, auditionRoute, nextRate, activeBus);
    }
  };

  const handleSelectBus = (key: ForensicBusKey) => {
    setActiveBus(key);
    setSoloBus(prev => (prev !== null ? key : prev));
    if (isPlaying && (auditionRoute === 'residual' || auditionRoute === 'mid' || auditionRoute === 'side')) {
      void startPlaybackAt(playOffsetRef.current, auditionRoute, playbackRate, key);
    }
  };

  // Keyboard shortcuts: 1-6 select & solo bus, 0 toggle master
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < FORENSIC_BUS_ORDER.length) {
        const k = FORENSIC_BUS_ORDER[idx];
        setActiveBus(k);
        setSoloBus(prev => (prev === k ? null : k));
        setAuditionRoute('isolated');
      } else if (e.key === '0') {
        handleChangeRoute(auditionRoute === 'master' ? 'isolated' : 'master');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, auditionRoute]);

  const activeArtifact: IsolatedForensicBusArtifact | null = session ? session.buses[activeBus] : null;

  // High-DPI Scientific Canvas Renderer (4 modes)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !session || !activeArtifact) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { width: cssW, height: cssH } = canvasDims;
    if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 56;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = Math.max(80, cssW - padL - padR);
    const plotH = Math.max(80, cssH - padT - padB);
    const duration = Math.max(0.2, session.processedDurationSeconds);

    if (viewportMode === 'spectrogram') {
      const rows = activeArtifact.spectrogramDb.length;
      const cols = activeArtifact.spectrogramDb[0]?.length || 0;
      const cellW = plotW / Math.max(1, cols);
      const cellH = plotH / Math.max(1, rows);

      // Draw log-frequency STFT heatmap
      for (let r = 0; r < rows; r++) {
        const y = padT + plotH - (r + 1) * cellH;
        const rowData = activeArtifact.spectrogramDb[r];
        for (let c = 0; c < cols; c++) {
          const [R, G, B] = dbToSpectrogramRgb(rowData[c]);
          ctx.fillStyle = `rgb(${R},${G},${B})`;
          ctx.fillRect(padL + c * cellW, y, Math.ceil(cellW) + 0.5, Math.ceil(cellH) + 0.5);
        }
      }

      // Draw surgical HPF / LPF isolation curtains over attenuated bands
      const minF = activeArtifact.spectrogramFreqsHz[0] || 28;
      const maxF = activeArtifact.spectrogramFreqsHz[rows - 1] || 20500;
      const logMin = Math.log(minF);
      const logMax = Math.log(maxF);
      const freqToY = (hz: number) => {
        const clamped = Math.max(minF, Math.min(maxF, hz));
        const norm = (Math.log(clamped) - logMin) / Math.max(0.001, logMax - logMin);
        return padT + plotH - norm * plotH;
      };

      if (hpfHz > 25) {
        const yHpf = freqToY(hpfHz);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.68)';
        ctx.fillRect(padL, yHpf, plotW, padT + plotH - yHpf);
        ctx.strokeStyle = '#38bdf8';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padL, yHpf);
        ctx.lineTo(padL + plotW, yHpf);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`HPF ${formatFreq(hpfHz)}`, padL + 6, Math.max(padT + 12, yHpf - 4));
      }

      if (lpfHz < 21000) {
        const yLpf = freqToY(lpfHz);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.68)';
        ctx.fillRect(padL, padT, plotW, yLpf - padT);
        ctx.strokeStyle = '#f59e0b';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padL, yLpf);
        ctx.lineTo(padL + plotW, yLpf);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#f59e0b';
        ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`LPF ${formatFreq(lpfHz)}`, padL + 6, Math.min(padT + plotH - 6, yLpf + 12));
      }

      // Frequency gridlines & Y-axis ticks
      const freqTicks = [60, 150, 400, 1000, 3000, 8000, 16000];
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'right';
      for (const ft of freqTicks) {
        if (ft < minF || ft > maxF) continue;
        const y = freqToY(ft);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(formatFreq(ft), padL - 6, y + 3);
      }

      // Time axis ticks
      ctx.textAlign = 'center';
      const timeSteps = 6;
      for (let i = 0; i <= timeSteps; i++) {
        const tVal = (i / timeSteps) * duration;
        const x = padL + (i / timeSteps) * plotW;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${tVal.toFixed(1)}s`, x, cssH - 8);
      }

      // Draw A-B loop region overlay
      if (loopRegion) {
        const x1 = padL + (loopRegion.startSec / duration) * plotW;
        const x2 = padL + (loopRegion.endSec / duration) * plotW;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fillRect(x1, padT, x2 - x1, plotH);
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x1, padT, x2 - x1, plotH);
      }

      // Draw pinned forensic markers for this bus
      markers
        .filter(m => m.busKey === activeBus)
        .forEach(m => {
          const mx = padL + (m.timeSec / duration) * plotW;
          const my = freqToY(m.freqHz);
          const col = MARKER_COLORS[m.category];
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(mx - 9, my);
          ctx.lineTo(mx + 9, my);
          ctx.moveTo(mx, my - 9);
          ctx.lineTo(mx, my + 9);
          ctx.stroke();
        });

      // Live playhead hairline
      const playX = padL + (Math.min(playheadSec, duration) / duration) * plotW;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, padT);
      ctx.lineTo(playX, padT + plotH);
      ctx.stroke();

      // Interactive hover crosshair
      if (hoverProbe && hoverProbe.xPx >= padL && hoverProbe.xPx <= padL + plotW) {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hoverProbe.xPx, padT);
        ctx.lineTo(hoverProbe.xPx, padT + plotH);
        ctx.moveTo(padL, hoverProbe.yPx);
        ctx.lineTo(padL + plotW, hoverProbe.yPx);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (viewportMode === 'goniometer') {
      // Polar Stereo Phase Lissajous Vectorscope
      const cx = cssW * 0.5;
      const cy = cssH * 0.5 + 4;
      const radius = Math.min(cssW, cssH) * 0.39;

      // Concentric reference rings
      [0.33, 0.66, 1.0].forEach((rFrac, idx) => {
        ctx.strokeStyle = idx === 2 ? 'rgba(148, 163, 184, 0.3)' : 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * rFrac, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Axes: Vertical = Mid (L+R), Horizontal = Side (L-R), ±45° = Left / Right
      const axes: Array<{ ang: number; label: string; color: string }> = [
        { ang: -Math.PI / 2, label: 'M (L+R · 0°)', color: '#10b981' },
        { ang: 0, label: '+S (Side)', color: '#22d3ee' },
        { ang: Math.PI, label: '−S (Anti-Phase)', color: '#f43f5e' },
        { ang: -Math.PI * 0.75, label: 'L', color: '#94a3b8' },
        { ang: -Math.PI * 0.25, label: 'R', color: '#94a3b8' },
      ];
      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
      axes.forEach(ax => {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ax.ang) * radius, cy + Math.sin(ax.ang) * radius);
        ctx.stroke();
        ctx.fillStyle = ax.color;
        ctx.textAlign = 'center';
        ctx.fillText(
          ax.label,
          cx + Math.cos(ax.ang) * (radius + 16),
          cy + Math.sin(ax.ang) * (radius + 14) + 3
        );
      });

      // Plot Lissajous stereo phase field (rotated 45° so Mid is vertical, Side is horizontal)
      const gL = activeArtifact.goniometerL;
      const gR = activeArtifact.goniometerR;
      const accent = activeArtifact.spec.defaultColor;
      const invSqrt2 = Math.SQRT1_2;

      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < gL.length; i++) {
        const side = (gL[i] - gR[i]) * invSqrt2;
        const mid = (gL[i] + gR[i]) * invSqrt2;
        const px = cx + side * radius * 0.92;
        const py = cy - mid * radius * 0.92;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.globalAlpha = 0.85;
      ctx.fillStyle = accent;
      for (let i = 0; i < gL.length; i++) {
        const side = (gL[i] - gR[i]) * invSqrt2;
        const mid = (gL[i] + gR[i]) * invSqrt2;
        const px = cx + side * radius * 0.92;
        const py = cy - mid * radius * 0.92;
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }
      ctx.globalAlpha = 1;

      // Phase correlation gauge bar at bottom-left
      const corr = activeArtifact.qualityMetrics.phaseCorrelation;
      const barW = 180;
      const barX = 18;
      const barY = cssH - 28;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(barX, barY, barW, 8);
      ctx.strokeStyle = '#334155';
      ctx.strokeRect(barX, barY, barW, 8);
      const zeroX = barX + barW * 0.5;
      const valX = barX + ((corr + 1) * 0.5) * barW;
      ctx.fillStyle = corr < 0 ? '#f43f5e' : corr < 0.5 ? '#f59e0b' : '#10b981';
      ctx.fillRect(Math.min(zeroX, valX), barY + 1, Math.abs(valX - zeroX), 6);

      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(
        `Phase Correlation r = ${corr.toFixed(2)}  ·  Stereo Width ${activeArtifact.stereoWidthPercent.toFixed(1)}%`,
        barX,
        barY - 6
      );
    } else if (viewportMode === 'bleed_matrix') {
      // 6x6 Cross-Stem Spectral Bleed Matrix Heatmap
      const n = FORENSIC_BUS_ORDER.length;
      const matPadL = 104;
      const matPadT = 46;
      const matPadR = 24;
      const matPadB = 20;
      const gridW = Math.max(180, cssW - matPadL - matPadR);
      const gridH = Math.max(180, cssH - matPadT - matPadB);
      const cellW = gridW / n;
      const cellH = gridH / n;

      ctx.font = '11px ui-monospace, SFMono-Regular, monospace';

      for (let r = 0; r < n; r++) {
        const rowKey = FORENSIC_BUS_ORDER[r];
        const y = matPadT + r * cellH;
        // Row header
        ctx.fillStyle = rowKey === activeBus ? '#38bdf8' : '#cbd5e1';
        ctx.textAlign = 'right';
        ctx.fillText(FORENSIC_BUS_SPECS[rowKey].shortLabel, matPadL - 10, y + cellH * 0.5 + 4);

        for (let c = 0; c < n; c++) {
          const colKey = FORENSIC_BUS_ORDER[c];
          const x = matPadL + c * cellW;
          if (r === 0) {
            ctx.fillStyle = colKey === activeBus ? '#38bdf8' : '#cbd5e1';
            ctx.textAlign = 'center';
            ctx.fillText(FORENSIC_BUS_SPECS[colKey].shortLabel, x + cellW * 0.5, matPadT - 14);
          }

          const db = session.bleedMatrixDb[rowKey][colKey];
          ctx.fillStyle = bleedDbToColor(db);
          ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

          const isHovered = hoverProbe?.rowBus === rowKey && hoverProbe?.colBus === colKey;
          ctx.strokeStyle = isHovered
            ? '#f8fafc'
            : rowKey === activeBus || colKey === activeBus
            ? 'rgba(56, 189, 248, 0.55)'
            : 'rgba(30, 41, 59, 0.9)';
          ctx.lineWidth = isHovered ? 1.8 : 1;
          ctx.strokeRect(x + 2, y + 2, cellW - 4, cellH - 4);

          ctx.fillStyle = r === c ? '#6ee7b7' : '#f1f5f9';
          ctx.textAlign = 'center';
          ctx.fillText(
            r === c ? '0.0 dB' : `${db.toFixed(1)} dB`,
            x + cellW * 0.5,
            y + cellH * 0.5 + 4
          );
        }
      }
    } else {
      // Time-Domain Dual-Channel Waveform, RMS Loudness Contour & Transient Onset Scope
      const bars = activeArtifact.waveformL.length;
      const barStep = plotW / Math.max(1, bars);
      const midY = padT + plotH * 0.5;
      const halfH = plotH * 0.44;

      // Reference center & ±0.5 gridlines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      [0, -0.5, 0.5].forEach(level => {
        const y = midY - level * halfH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
      });

      // Left (upper) & Right (lower) waveform peaks
      const accent = activeArtifact.spec.defaultColor;
      for (let i = 0; i < bars; i++) {
        const x = padL + i * barStep;
        const hL = activeArtifact.waveformL[i] * halfH;
        const hR = activeArtifact.waveformR[i] * halfH;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(x, midY - hL, Math.max(1.5, barStep - 1), hL);
        ctx.globalAlpha = 0.48;
        ctx.fillRect(x, midY, Math.max(1.5, barStep - 1), hR);
      }
      ctx.globalAlpha = 1;

      // RMS loudness envelope polyline
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < activeArtifact.rmsEnvelope.length; i++) {
        const x = padL + (i + 0.5) * barStep;
        const y = midY - activeArtifact.rmsEnvelope[i] * halfH * 0.92;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Detected transient onset ticks
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
      ctx.lineWidth = 1;
      activeArtifact.transientTimestampsSec.forEach(ts => {
        const tx = padL + (ts / duration) * plotW;
        ctx.beginPath();
        ctx.moveTo(tx, padT);
        ctx.lineTo(tx, padT + 14);
        ctx.stroke();
      });

      // Loop region overlay
      if (loopRegion) {
        const x1 = padL + (loopRegion.startSec / duration) * plotW;
        const x2 = padL + (loopRegion.endSec / duration) * plotW;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fillRect(x1, padT, x2 - x1, plotH);
        ctx.strokeStyle = '#10b981';
        ctx.strokeRect(x1, padT, x2 - x1, plotH);
      }

      // Playhead
      const playX = padL + (Math.min(playheadSec, duration) / duration) * plotW;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, padT);
      ctx.lineTo(playX, padT + plotH);
      ctx.stroke();

      // Labels
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText('L +1.0', padL - 6, padT + 12);
      ctx.fillText('0.0', padL - 6, midY + 3);
      ctx.fillText('R −1.0', padL - 6, padT + plotH - 4);

      ctx.textAlign = 'center';
      for (let i = 0; i <= 6; i++) {
        const tVal = (i / 6) * duration;
        ctx.fillText(`${tVal.toFixed(1)}s`, padL + (i / 6) * plotW, cssH - 8);
      }
    }

    ctx.restore();
  }, [
    session,
    activeArtifact,
    viewportMode,
    canvasDims,
    hpfHz,
    lpfHz,
    loopRegion,
    playheadSec,
    hoverProbe,
    markers,
    activeBus,
  ]);

  // Interactive Canvas Mouse Handlers (Hover Crosshair, Click Scrub, Drag A-B Loop, Double-Click Marker)
  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPx = e.clientX - rect.left;
    const yPx = e.clientY - rect.top;
    const padL = 56;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const plotW = Math.max(80, rect.width - padL - padR);
    const plotH = Math.max(80, rect.height - padT - padB);
    const duration = Math.max(0.2, session?.processedDurationSeconds ?? 1);
    const timeRatio = Math.max(0, Math.min(1, (xPx - padL) / plotW));
    const timeSec = Number((timeRatio * duration).toFixed(3));
    const freqRatio = Math.max(0, Math.min(1, 1 - (yPx - padT) / plotH));

    let freqHz = 1000;
    let magDb = -96;
    if (activeArtifact) {
      const freqs = activeArtifact.spectrogramFreqsHz;
      const fIdx = Math.min(freqs.length - 1, Math.max(0, Math.round(freqRatio * (freqs.length - 1))));
      freqHz = freqs[fIdx] || 1000;
      const row = activeArtifact.spectrogramDb[fIdx];
      if (row) {
        const tIdx = Math.min(row.length - 1, Math.max(0, Math.round(timeRatio * (row.length - 1))));
        magDb = row[tIdx];
      }
    }
    return { xPx, yPx, timeSec, freqHz, magDb, rect };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!session || !activeArtifact) return;
    if (viewportMode === 'bleed_matrix') {
      const rect = e.currentTarget.getBoundingClientRect();
      const xPx = e.clientX - rect.left;
      const yPx = e.clientY - rect.top;
      const matPadL = 104;
      const matPadT = 46;
      const matPadR = 24;
      const matPadB = 20;
      const n = FORENSIC_BUS_ORDER.length;
      const cellW = (rect.width - matPadL - matPadR) / n;
      const cellH = (rect.height - matPadT - matPadB) / n;
      const c = Math.floor((xPx - matPadL) / cellW);
      const r = Math.floor((yPx - matPadT) / cellH);
      if (r >= 0 && r < n && c >= 0 && c < n) {
        const rowBus = FORENSIC_BUS_ORDER[r];
        const colBus = FORENSIC_BUS_ORDER[c];
        setHoverProbe({
          xPx,
          yPx,
          rowBus,
          colBus,
          bleedDb: session.bleedMatrixDb[rowBus][colBus],
        });
      } else {
        setHoverProbe(null);
      }
      return;
    }

    const coords = getCanvasCoords(e);
    setHoverProbe({
      xPx: coords.xPx,
      yPx: coords.yPx,
      timeSec: coords.timeSec,
      freqHz: coords.freqHz,
      magDb: coords.magDb,
    });

    if (dragLoopStartSec !== null && (viewportMode === 'spectrogram' || viewportMode === 'transient_scope')) {
      const startSec = Math.min(dragLoopStartSec, coords.timeSec);
      const endSec = Math.max(dragLoopStartSec, coords.timeSec);
      if (endSec - startSec >= 0.12) {
        setLoopRegion({ startSec, endSec });
      }
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!session) return;
    if (viewportMode === 'bleed_matrix') {
      if (hoverProbe?.rowBus) handleSelectBus(hoverProbe.rowBus);
      return;
    }
    if (viewportMode !== 'spectrogram' && viewportMode !== 'transient_scope') return;
    const coords = getCanvasCoords(e);
    setDragLoopStartSec(coords.timeSec);
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!session || dragLoopStartSec === null) return;
    const coords = getCanvasCoords(e);
    const span = Math.abs(coords.timeSec - dragLoopStartSec);
    setDragLoopStartSec(null);

    if (span < 0.12) {
      // Single click: scrub playhead
      setPlayheadSec(coords.timeSec);
      playOffsetRef.current = coords.timeSec;
      if (isPlaying) {
        void startPlaybackAt(coords.timeSec);
      }
    } else if (isPlaying) {
      void startPlaybackAt(Math.min(dragLoopStartSec, coords.timeSec));
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!session || viewportMode !== 'spectrogram') return;
    const coords = getCanvasCoords(e);
    const newMarker: ForensicAnnotationMarker = {
      id: `MRK-${Date.now().toString(36).toUpperCase()}`,
      busKey: activeBus,
      timeSec: coords.timeSec,
      freqHz: coords.freqHz,
      category: markerCategory,
      note:
        markerNote.trim() ||
        `${MARKER_LABELS[markerCategory]} observed at ${formatTimecode(coords.timeSec)} (${formatFreq(coords.freqHz)}, ${coords.magDb.toFixed(1)} dBFS)`,
      createdAt: new Date().toISOString(),
    };
    setMarkers(prev => [newMarker, ...prev]);
    setMarkerNote('');
    onNotice?.({
      type: 'success',
      title: `Forensic Marker Pinned on ${FORENSIC_BUS_SPECS[activeBus].shortLabel}`,
      detail: `${MARKER_LABELS[markerCategory]} @ ${formatTimecode(coords.timeSec)} · ${formatFreq(coords.freqHz)}`,
    });
  };

  const handlePinCurrentMarker = () => {
    if (!session || !activeArtifact) return;
    const freqHz = activeArtifact.spectralCentroidHz || 1000;
    const newMarker: ForensicAnnotationMarker = {
      id: `MRK-${Date.now().toString(36).toUpperCase()}`,
      busKey: activeBus,
      timeSec: Number(playheadSec.toFixed(3)),
      freqHz,
      category: markerCategory,
      note:
        markerNote.trim() ||
        `${MARKER_LABELS[markerCategory]} pinned on ${activeArtifact.spec.shortLabel} @ ${formatTimecode(playheadSec)}`,
      createdAt: new Date().toISOString(),
    };
    setMarkers(prev => [newMarker, ...prev]);
    setMarkerNote('');
  };

  const handleApplyBandPreset = (lo: number, hi: number) => {
    setHpfHz(lo);
    setLpfHz(hi);
  };

  const handleUploadLocalTrack = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 150 * 1024 * 1024) {
      onNotice?.({
        type: 'error',
        title: 'File Too Large',
        detail: 'Maximum audio file size for in-browser multi-stem forensic isolation is 150 MB.',
      });
      return;
    }
    const label = `Local Track Upload (${(file.size / 1024).toFixed(1)} KB)`;
    setSourceFile(file);
    setSourceLabel(label);
    void executeIsolation(file, label, tuning);
  };

  const handleMountSeparatedSessionSource = async () => {
    if (!separatedSession) return;
    try {
      const resp = await fetch(separatedSession.masterBlobUrl);
      const blob = await resp.blob();
      const file = new File([blob], separatedSession.sourceFilename, {
        type: blob.type || 'audio/wav',
      });
      const label = `4-Stem Separator Session (${separatedSession.sessionId})`;
      setSourceFile(file);
      setSourceLabel(label);
      void executeIsolation(file, label, tuning);
    } catch (err: unknown) {
      onNotice?.({
        type: 'error',
        title: 'Could Not Mount Session Master',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDownloadActiveBusWav = () => {
    if (!activeArtifact) return;
    const isResidual = auditionRoute === 'residual';
    const url = isResidual ? activeArtifact.residualBlobUrl : activeArtifact.blobUrl;
    const filename = isResidual ? activeArtifact.residualFile.name : activeArtifact.file.name;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleExportDossier = async () => {
    if (!session) return;
    const json = await buildSignedForensicIsolationDossierJson({
      session,
      tuning,
      markers,
      activeFilterBandHz: { hpfHz, lpfHz },
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aim_vault_forensic_isolation_${session.sessionId.toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotice?.({
      type: 'success',
      title: 'Signed Forensic Isolation Dossier Exported',
      detail: `Exported 6-bus telemetry, 6x6 bleed matrix, and ${markers.length} pinned marker(s) with SHA-256 signature.`,
    });
  };

  const handleSealActiveBusToVault = async () => {
    if (!session || !activeArtifact) return;
    setIsSealingBus(true);
    try {
      const res = await aimVaultStore.ingestStemFile({
        songId: song.songId,
        file: activeArtifact.file,
        name: `Forensic Isolated ${activeArtifact.spec.label} — ${song.title}`,
        category: activeArtifact.spec.vaultCategory,
        originClassification: activeArtifact.inferredOrigin,
        declaredToolOrInstrument: `AIM Vault 6-Bus Forensic Isolator (${activeArtifact.spec.technique})`,
        performerOrCreator: song.artist,
        humanContributionPercent:
          activeArtifact.inferredOrigin === 'HUMAN_RECORDED'
            ? 90
            : activeArtifact.inferredOrigin === 'HYBRID_PROCESSED'
            ? 55
            : 20,
        energyContributionPercent: activeArtifact.rmsEnergySharePercent,
        notes: [
          `Session: ${session.sessionId}`,
          `Master SHA-256: ${session.sourceSha256.slice(0, 16)}...`,
          `Centroid: ${activeArtifact.spectralCentroidHz} Hz`,
          `Flatness: ${activeArtifact.spectralFlatness.toFixed(3)}`,
          `Width: ${activeArtifact.stereoWidthPercent.toFixed(1)}%`,
          `Band Filter: ${formatFreq(hpfHz)}–${formatFreq(lpfHz)}`,
        ].join(' | '),
        actor,
      });

      setSession(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          buses: {
            ...prev.buses,
            [activeBus]: {
              ...prev.buses[activeBus],
              sealedStemId: res.stem.stemId,
            },
          },
        };
      });

      onStemSealed?.(res.stem.stemId);
      onNotice?.({
        type: 'success',
        title: `Isolated Bus Sealed to Vault (${res.stem.stemId})`,
        detail: `${activeArtifact.spec.label} anchored with SHA-256 ${res.stem.sha256.slice(0, 20)}... and logged to audit chain.`,
      });
    } catch (err: unknown) {
      onNotice?.({
        type: 'error',
        title: 'Failed to Seal Isolated Bus',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsSealingBus(false);
    }
  };

  const handleCopyText = (id: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <section className="bg-[#0b101c] border border-slate-800 rounded-xl overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
        onChange={e => handleUploadLocalTrack(e.target.files?.[0])}
        className="hidden"
      />

      {/* TOP TELEMETRY & TRANSPORT RIBBON */}
      <div className="bg-[#070b14] border-b border-slate-800 px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Transport + Speed + Route Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              disabled={!session || isIsolating}
              className="px-4 py-2 bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-mono font-semibold text-xs rounded inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
              {isPlaying ? 'Pause' : 'Audition'}
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayheadSec(loopRegion ? loopRegion.startSec : 0);
                playOffsetRef.current = loopRegion ? loopRegion.startSec : 0;
                if (isPlaying) void startPlaybackAt(loopRegion ? loopRegion.startSec : 0);
              }}
              disabled={!session}
              className="p-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-300 border border-slate-700 rounded transition-colors shrink-0"
              title="Reset playhead"
              aria-label="Reset playhead"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <div className="font-mono text-xs tabular-nums text-slate-100 px-1.5 whitespace-nowrap shrink-0">
              {formatTimecode(playheadSec)}{' '}
              <span className="text-slate-500">
                / {formatTimecode(session?.processedDurationSeconds ?? 0)}
              </span>
            </div>

            {/* Playback Speed Segmented Control */}
            <div className="flex items-center p-0.5 bg-slate-900 border border-slate-800 rounded font-mono text-[11px] shrink-0">
              {([0.5, 0.75, 1.0] as PlaybackRateOption[]).map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleChangeRate(r)}
                  className={`px-2 py-1 rounded transition-colors whitespace-nowrap ${
                    playbackRate === r
                      ? 'bg-slate-800 text-cyan-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={`Forensic playback speed ${r}x`}
                >
                  {r}x
                </button>
              ))}
            </div>

            {/* Audition Signal Routing Matrix */}
            <div className="flex items-center p-0.5 bg-slate-900 border border-slate-800 rounded font-mono text-[11px] shrink-0">
              {(
                [
                  { id: 'isolated', label: 'Isolated' },
                  { id: 'master', label: 'Master' },
                  { id: 'residual', label: 'Residual (M−S)' },
                  { id: 'mid', label: 'Mid (L+R)' },
                  { id: 'side', label: 'Side (L−R)' },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeRoute(opt.id)}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                    auditionRoute === opt.id
                      ? 'bg-slate-800 text-emerald-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Track Source & Export Actions */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs shrink-0">
            {separatedSession && (
              <button
                type="button"
                onClick={() => void handleMountSeparatedSessionSource()}
                disabled={isIsolating}
                className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Activity className="w-3.5 h-3.5" />
                Mount 4-Stem Session
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isIsolating}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              Load Track Audio
            </button>

            <button
              type="button"
              onClick={handleDownloadActiveBusWav}
              disabled={!activeArtifact || isIsolating}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              {auditionRoute === 'residual' ? 'Residual WAV' : 'Bus WAV'}
            </button>

            <button
              type="button"
              onClick={() => void handleExportDossier()}
              disabled={!session || isIsolating}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileJson className="w-3.5 h-3.5 text-sky-400" />
              Signed Dossier
            </button>

            <button
              type="button"
              onClick={() => void handleSealActiveBusToVault()}
              disabled={!activeArtifact || isSealingBus || Boolean(activeArtifact?.sealedStemId)}
              className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-300 border border-emerald-700/80 rounded inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {activeArtifact?.sealedStemId
                ? `Sealed (${activeArtifact.sealedStemId})`
                : isSealingBus
                ? 'Sealing...'
                : 'Seal Bus to Vault'}
            </button>
          </div>
        </div>

        {/* Clean Unboxed Telemetry Sub-Line (Zero Pills) */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 pt-2 border-t border-slate-800/70">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-slate-200 font-semibold">{song.title}</span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel || 'Preparing track audio'}</span>
            {session && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {(session.sampleRateHz / 1000).toFixed(1)} kHz Stereo
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Mean Cross-Bleed:{' '}
                  <strong className="text-cyan-300 tabular-nums">
                    {session.overallIsolationHealthDb.toFixed(1)} dB
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Null Reconstruction:{' '}
                  <strong className="text-emerald-400 tabular-nums">
                    {session.nullReconstructionErrorDb.toFixed(1)} dB
                  </strong>
                </span>
              </>
            )}
          </div>
          <div className="text-slate-500 whitespace-nowrap">
            Keys: 1–6 Solo Bus · 0 Master A/B · Drag canvas for A–B loop · Double-click to pin finding
          </div>
        </div>
      </div>

      {/* LOADING / ERROR BANNER */}
      {isIsolating && (
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-200 inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
              {progressStage}
            </span>
            <span className="text-cyan-400 tabular-nums font-semibold">{progressPct}%</span>
          </div>
          <div className="h-1 w-full bg-slate-900 rounded overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="px-5 py-3 bg-rose-950/30 border-b border-rose-800 text-xs font-mono text-rose-200">
          ✖ Isolation Error: {errorMsg}
        </div>
      )}

      {/* ASYMMETRIC SPLIT CONSOLE BODY */}
      {session && activeArtifact && (
        <div className="flex flex-col lg:flex-row">
          {/* LEFT CONTROL & PARAMETER RAIL (350px fixed on desktop) */}
          <aside className="lg:w-[355px] xl:w-[375px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#090d17] p-4 space-y-5">
            {/* 6-Bus Multi-Stem Forensic Rack */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">
                  6-Bus Isolated Forensic Stems
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setSoloBus(null);
                    setMutedBuses({
                      vocals: false,
                      drums: false,
                      bass: false,
                      harmonics: false,
                      sideAmbience: false,
                      ultraHigh: false,
                    });
                    setAuditionRoute('isolated');
                  }}
                  className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 transition-colors whitespace-nowrap"
                >
                  Un-Solo All
                </button>
              </div>

              <div className="space-y-1.5">
                {FORENSIC_BUS_ORDER.map(key => {
                  const bus = session.buses[key];
                  const Icon = BUS_ICONS[key];
                  const isSelected = activeBus === key;
                  const isSolo = soloBus === key && auditionRoute === 'isolated';
                  const isMuted =
                    auditionRoute === 'isolated' &&
                    ((soloBus !== null && soloBus !== key) || mutedBuses[key]);
                  const highestSeverity = bus.forensicFlags.some(f => f.severity === 'critical')
                    ? 'critical'
                    : bus.forensicFlags.some(f => f.severity === 'warning')
                    ? 'warning'
                    : 'nominal';

                  return (
                    <div
                      key={key}
                      onClick={() => handleSelectBus(key)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectBus(key);
                        }
                      }}
                      className={`p-2.5 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                        isSelected
                          ? 'bg-slate-900/95 border-cyan-500/70'
                          : 'bg-[#0b101c] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: bus.spec.defaultColor }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {bus.spec.shortLabel}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {bus.spec.bandSummary}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0 font-mono text-[10px]"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setAuditionRoute('isolated');
                              setActiveBus(key);
                              setSoloBus(prev => (prev === key ? null : key));
                            }}
                            className={`w-6 h-6 rounded border font-semibold transition-colors ${
                              isSolo
                                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                                : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-slate-100'
                            }`}
                            title={`Solo ${bus.spec.shortLabel} (Key ${bus.spec.shortcut})`}
                          >
                            S
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAuditionRoute('isolated');
                              setSoloBus(null);
                              setMutedBuses(prev => ({ ...prev, [key]: !prev[key] }));
                            }}
                            className={`w-6 h-6 rounded border font-semibold transition-colors ${
                              mutedBuses[key]
                                ? 'bg-rose-500/25 text-rose-300 border-rose-700'
                                : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-slate-100'
                            }`}
                            title={`Mute ${bus.spec.shortLabel}`}
                          >
                            M
                          </button>
                        </div>
                      </div>

                      {/* Gain Fader + Tabular Metrics */}
                      <div
                        className="flex items-center gap-2.5 text-[10px] font-mono"
                        onClick={e => e.stopPropagation()}
                      >
                        {isMuted ? (
                          <VolumeX className="w-3 h-3 text-slate-600 shrink-0" />
                        ) : (
                          <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <input
                          type="range"
                          min={0}
                          max={1.5}
                          step={0.05}
                          value={busGains[key]}
                          onChange={e =>
                            setBusGains(prev => ({ ...prev, [key]: Number(e.target.value) }))
                          }
                          className="flex-1 h-1 bg-slate-800 rounded accent-cyan-400 cursor-pointer"
                          aria-label={`${bus.spec.shortLabel} gain`}
                        />
                        <span className="tabular-nums text-slate-300 w-10 text-right">
                          {bus.rmsEnergySharePercent}%
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                        <span>
                          {bus.qualityMetrics.integratedLUFS.toFixed(1)} LUFS · {formatFreq(bus.spectralCentroidHz)}
                        </span>
                        <span
                          className={
                            highestSeverity === 'critical'
                              ? 'text-rose-400 font-semibold'
                              : highestSeverity === 'warning'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {highestSeverity === 'critical'
                            ? '✖ Alert'
                            : highestSeverity === 'warning'
                            ? '▲ Inspect'
                            : '● Nominal'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Live Web Audio Surgical Band-Pass Isolation Filter */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-200">
                  Live Band-Pass Isolation Filter
                </h3>
                <button
                  type="button"
                  onClick={() => handleApplyBandPreset(20, 22050)}
                  className="text-[11px] font-mono text-slate-400 hover:text-slate-200 transition-colors"
                >
                  Reset
                </button>
              </div>

              <div className="space-y-3 text-[11px] font-mono">
                <label className="block space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>High-Pass Cutoff (HPF)</span>
                    <span className="text-cyan-300 tabular-nums font-semibold">
                      {formatFreq(hpfHz)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={860}
                    value={hzToSliderPos(hpfHz)}
                    onChange={e => {
                      const next = sliderPosToHz(Number(e.target.value));
                      setHpfHz(Math.min(next, Math.max(40, lpfHz - 100)));
                    }}
                    className="w-full h-1.5 bg-slate-800 rounded accent-cyan-400 cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Low-Pass Cutoff (LPF)</span>
                    <span className="text-amber-300 tabular-nums font-semibold">
                      {formatFreq(lpfHz)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={350}
                    max={1000}
                    value={hzToSliderPos(lpfHz)}
                    onChange={e => {
                      const next = sliderPosToHz(Number(e.target.value));
                      setLpfHz(Math.max(next, hpfHz + 100));
                    }}
                    className="w-full h-1.5 bg-slate-800 rounded accent-amber-400 cursor-pointer"
                  />
                </label>
              </div>

              {/* Quick Forensic Band Presets */}
              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                <button
                  type="button"
                  onClick={() => handleApplyBandPreset(20, 160)}
                  className="px-2 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  Sub 20–160 Hz
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyBandPreset(240, 4500)}
                  className="px-2 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  Formants 240–4.5k
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyBandPreset(5000, 11000)}
                  className="px-2 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  Sibilance 5–11 kHz
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyBandPreset(13500, 22050)}
                  className="px-2 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  Codec Floor 13.5k+
                </button>
              </div>
            </div>

            {/* Collapsible STFT Crossover Decomposition Tuning */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <button
                type="button"
                onClick={() => setIsTuningOpen(v => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-200 hover:text-cyan-300 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                  STFT Decomposition Calibration
                </span>
                {isTuningOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {isTuningOpen && (
                <div className="space-y-3 text-[11px] font-mono pt-1">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-400">
                      <span>Vocal Center Focus</span>
                      <span className="text-slate-200 tabular-nums">
                        {Math.round(tuning.vocalCenterFocus * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={0.95}
                      step={0.02}
                      value={tuning.vocalCenterFocus}
                      onChange={e =>
                        setTuning(prev => ({ ...prev, vocalCenterFocus: Number(e.target.value) }))
                      }
                      className="w-full h-1 bg-slate-800 rounded accent-sky-400 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-400">
                      <span>Bass Crossover</span>
                      <span className="text-slate-200 tabular-nums">{tuning.bassCutoffHz} Hz</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={260}
                      step={5}
                      value={tuning.bassCutoffHz}
                      onChange={e =>
                        setTuning(prev => ({ ...prev, bassCutoffHz: Number(e.target.value) }))
                      }
                      className="w-full h-1 bg-slate-800 rounded accent-emerald-400 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-400">
                      <span>Drum HPSS Sensitivity</span>
                      <span className="text-slate-200 tabular-nums">
                        {Math.round(tuning.drumSensitivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={0.95}
                      step={0.02}
                      value={tuning.drumSensitivity}
                      onChange={e =>
                        setTuning(prev => ({ ...prev, drumSensitivity: Number(e.target.value) }))
                      }
                      className="w-full h-1 bg-slate-800 rounded accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-400">
                      <span>Ultra-High Probe Floor</span>
                      <span className="text-slate-200 tabular-nums">
                        {(tuning.ultraHighCutoffHz / 1000).toFixed(1)} kHz
                      </span>
                    </div>
                    <input
                      type="range"
                      min={9000}
                      max={16000}
                      step={250}
                      value={tuning.ultraHighCutoffHz}
                      onChange={e =>
                        setTuning(prev => ({ ...prev, ultraHighCutoffHz: Number(e.target.value) }))
                      }
                      className="w-full h-1 bg-slate-800 rounded accent-rose-400 cursor-pointer"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      if (sourceFile) void executeIsolation(sourceFile, sourceLabel, tuning);
                    }}
                    disabled={isIsolating || !sourceFile}
                    className="w-full py-2 bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold rounded transition-colors"
                  >
                    Re-Isolate All 6 Buses
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* MAIN SCIENTIFIC CANVAS STAGE + BOTTOM TELEMETRY TRAY */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Viewport Header & Mode Selector */}
            <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#0b101c]">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-slate-100 truncate">
                  {activeArtifact.spec.label}
                </div>
                <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2">
                  <span>{activeArtifact.spec.technique}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Attenuation vs Mix: {activeArtifact.attenuationVsMixDb.toFixed(1)} dB
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Route: <strong className="text-cyan-300">{auditionRoute.toUpperCase()}</strong>
                  </span>
                  {loopRegion && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-400 tabular-nums">
                        Loop {loopRegion.startSec.toFixed(2)}s–{loopRegion.endSec.toFixed(2)}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setLoopRegion(null)}
                        className="text-slate-300 underline hover:text-white"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center p-0.5 bg-slate-950 border border-slate-800 rounded-md font-mono text-[11px]">
                {(
                  [
                    { id: 'spectrogram', label: 'Spectrogram' },
                    { id: 'goniometer', label: 'Stereo Phase Scope' },
                    { id: 'bleed_matrix', label: '6×6 Bleed Matrix' },
                    { id: 'transient_scope', label: 'Waveform & Onsets' },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setViewportMode(tab.id);
                      setHoverProbe(null);
                    }}
                    className={`px-2.5 py-1.5 rounded transition-colors whitespace-nowrap ${
                      viewportMode === tab.id
                        ? 'bg-slate-800 text-cyan-300 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive High-DPI Canvas Stage */}
            <div className="p-4 bg-[#070b14] border-b border-slate-800 space-y-2.5">
              <div
                ref={canvasWrapRef}
                className="relative w-full rounded-lg border border-slate-800 overflow-hidden bg-[#070b14]"
              >
                <canvas
                  ref={canvasRef}
                  style={{ width: canvasDims.width, height: canvasDims.height }}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseDown={handleCanvasMouseDown}
                  onMouseUp={handleCanvasMouseUp}
                  onMouseLeave={() => {
                    setHoverProbe(null);
                    setDragLoopStartSec(null);
                  }}
                  onDoubleClick={handleCanvasDoubleClick}
                  className="block w-full cursor-crosshair select-none"
                />

                {/* Corner Monospace Crosshair HUD */}
                {hoverProbe && (
                  <div className="pointer-events-none absolute top-2.5 right-2.5 bg-slate-950/90 border border-slate-700/90 rounded px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-200">
                    {viewportMode === 'bleed_matrix' &&
                    hoverProbe.rowBus &&
                    hoverProbe.colBus &&
                    hoverProbe.bleedDb !== undefined ? (
                      <span>
                        {FORENSIC_BUS_SPECS[hoverProbe.rowBus].shortLabel} ↔{' '}
                        {FORENSIC_BUS_SPECS[hoverProbe.colBus].shortLabel}:{' '}
                        <strong className="text-cyan-300">
                          {hoverProbe.bleedDb.toFixed(1)} dB
                        </strong>
                      </span>
                    ) : (
                      <span>
                        t = {(hoverProbe.timeSec ?? 0).toFixed(2)}s
                        {viewportMode === 'spectrogram' && hoverProbe.freqHz !== undefined && (
                          <>
                            {' · '}f = {formatFreq(hoverProbe.freqHz)}
                            {' · '}
                            <strong className="text-cyan-300">
                              {(hoverProbe.magDb ?? -96).toFixed(1)} dBFS
                            </strong>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Calibrated Legend Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 px-1">
                {viewportMode === 'spectrogram' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span>−88 dBFS</span>
                      <div
                        className="w-36 h-2 rounded-xs border border-slate-800"
                        style={{
                          background:
                            'linear-gradient(90deg, #070a12 0%, #0c1c3a 25%, #06aacd 55%, #f59e0b 82%, #fb7185 100%)',
                        }}
                      />
                      <span>−8 dBFS</span>
                    </div>
                    <span>
                      Passband Window: {formatFreq(hpfHz)} – {formatFreq(lpfHz)} · Double-click spectrogram to pin timestamped forensic marker
                    </span>
                  </>
                )}
                {viewportMode === 'goniometer' && (
                  <>
                    <span>Vertical axis = In-Phase Mono (L+R) · Horizontal axis = Decorrelated Side (L−R)</span>
                    <span>
                      Detected Stereo Width: {activeArtifact.stereoWidthPercent.toFixed(1)}%
                    </span>
                  </>
                )}
                {viewportMode === 'bleed_matrix' && (
                  <>
                    <span>Off-diagonal values below −18 dB confirm clean spectral separation between buses</span>
                    <span>Click any row to switch active forensic isolation bus</span>
                  </>
                )}
                {viewportMode === 'transient_scope' && (
                  <>
                    <span>
                      White trace = RMS loudness contour · Amber top ticks = Detected transient onsets (
                      {activeArtifact.transientTimestampsSec.length})
                    </span>
                    <span>Click to scrub · Drag horizontally to loop any forensic phrase</span>
                  </>
                )}
              </div>
            </div>

            {/* PRECISION METRIC STRIP FOR ACTIVE ISOLATED BUS */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 border-b border-slate-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 bg-[#0b101c]">
              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">Integrated Loudness</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl font-mono font-semibold tabular-nums text-slate-100">
                    {activeArtifact.qualityMetrics.integratedLUFS.toFixed(1)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">LUFS</span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">4x True Peak</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span
                    className={`text-xl font-mono font-semibold tabular-nums ${
                      activeArtifact.qualityMetrics.truePeakDb > -1.0
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {activeArtifact.qualityMetrics.truePeakDb.toFixed(1)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">dBTP</span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">Spectral Centroid</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl font-mono font-semibold tabular-nums text-slate-100">
                    {activeArtifact.spectralCentroidHz >= 1000
                      ? (activeArtifact.spectralCentroidHz / 1000).toFixed(2)
                      : activeArtifact.spectralCentroidHz}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {activeArtifact.spectralCentroidHz >= 1000 ? 'kHz' : 'Hz'}
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">Spectral Flatness</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl font-mono font-semibold tabular-nums text-slate-100">
                    {activeArtifact.spectralFlatness.toFixed(3)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">SFM</span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">Stereo Width / Phase</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl font-mono font-semibold tabular-nums text-cyan-300">
                    {activeArtifact.stereoWidthPercent.toFixed(0)}%
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    r={activeArtifact.qualityMetrics.phaseCorrelation.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[10px] font-mono text-slate-400">Onset Density</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-xl font-mono font-semibold tabular-nums text-slate-100">
                    {activeArtifact.transientDensityPerSec.toFixed(1)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">onsets/s</span>
                </div>
              </div>
            </div>

            {/* BOTTOM FORENSIC FLAGS, CRYPTOGRAPHIC DIGESTS & MARKER LOG */}
            <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-800 bg-[#0b101c]">
              {/* Left: Empirical Forensic Flags & Bus Digests */}
              <div className="p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200">
                    Empirical Bus Forensic Telemetry
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    85% Rolloff: {activeArtifact.hfRolloffKhz.toFixed(2)} kHz · Risk Index:{' '}
                    <strong
                      className={
                        activeArtifact.artifactRiskScore >= 50
                          ? 'text-rose-400'
                          : activeArtifact.artifactRiskScore >= 25
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }
                    >
                      {activeArtifact.artifactRiskScore}/100
                    </strong>
                  </span>
                </div>

                <div className="space-y-2">
                  {activeArtifact.forensicFlags.map(flag => (
                    <div
                      key={flag.code}
                      className="p-3 rounded border border-slate-800 bg-slate-950/70 space-y-1"
                    >
                      <div
                        className={`text-xs font-mono font-semibold ${
                          flag.severity === 'critical'
                            ? 'text-rose-400'
                            : flag.severity === 'warning'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {flag.severity === 'critical'
                          ? '✖ '
                          : flag.severity === 'warning'
                          ? '▲ '
                          : '● '}
                        {flag.label}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{flag.detail}</p>
                    </div>
                  ))}
                </div>

                {/* Cryptographic Digests */}
                <div className="p-3 rounded border border-slate-800 bg-slate-950/70 font-mono text-[10px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 truncate">
                      Isolated WAV SHA-256:{' '}
                      <span className="text-emerald-400">{activeArtifact.sha256}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('bus', activeArtifact.sha256)}
                      className="text-slate-400 hover:text-slate-100 p-0.5 shrink-0"
                      title="Copy isolated bus SHA-256"
                    >
                      {copiedId === 'bus' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 truncate">
                      Residual (M−S) SHA-256:{' '}
                      <span className="text-sky-400">{activeArtifact.residualSha256}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('res', activeArtifact.residualSha256)}
                      className="text-slate-400 hover:text-slate-100 p-0.5 shrink-0"
                      title="Copy residual WAV SHA-256"
                    >
                      {copiedId === 'res' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Timestamped Forensic Findings & Marker Log */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200">
                    Timestamped Forensic Findings ({markers.length})
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500">
                    Embedded in Signed Dossier
                  </span>
                </div>

                {/* Quick Marker Pin Bar */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <select
                    value={markerCategory}
                    onChange={e => setMarkerCategory(e.target.value as ForensicMarkerCategory)}
                    className="px-2.5 py-1.5 text-[11px] font-mono bg-slate-950 border border-slate-700 rounded text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    {(Object.keys(MARKER_LABELS) as ForensicMarkerCategory[]).map(cat => (
                      <option key={cat} value={cat}>
                        {MARKER_LABELS[cat]}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={markerNote}
                    onChange={e => setMarkerNote(e.target.value)}
                    placeholder={`Observation at ${formatTimecode(playheadSec)}...`}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono bg-slate-950 border border-slate-700 rounded text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />

                  <button
                    type="button"
                    onClick={handlePinCurrentMarker}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 rounded text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Pin
                  </button>
                </div>

                {markers.length === 0 ? (
                  <div className="p-4 rounded border border-slate-800 bg-slate-950/60 text-[11px] font-mono text-slate-500 text-center">
                    No forensic markers pinned yet. Double-click anywhere on the Spectrogram or click Pin at the active playhead.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {markers.map(m => (
                      <div
                        key={m.id}
                        className="p-2.5 rounded border border-slate-800 bg-slate-950/70 flex items-start justify-between gap-2 text-[11px] font-mono"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectBus(m.busKey);
                            setPlayheadSec(m.timeSec);
                            playOffsetRef.current = m.timeSec;
                            if (isPlaying) void startPlaybackAt(m.timeSec, auditionRoute, playbackRate, m.busKey);
                          }}
                          className="text-left min-w-0 flex-1 space-y-0.5 hover:text-cyan-300 transition-colors"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 text-slate-200">
                            <span style={{ color: MARKER_COLORS[m.category] }} className="font-semibold">
                              ● {MARKER_LABELS[m.category]}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="text-slate-300">{FORENSIC_BUS_SPECS[m.busKey].shortLabel}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="tabular-nums text-cyan-300">{formatTimecode(m.timeSec)}</span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                            <span className="tabular-nums text-slate-400">{formatFreq(m.freqHz)}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">{m.note}</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMarkers(prev => prev.filter(item => item.id !== m.id))}
                          className="text-slate-500 hover:text-rose-400 p-1 shrink-0"
                          aria-label="Remove marker"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
