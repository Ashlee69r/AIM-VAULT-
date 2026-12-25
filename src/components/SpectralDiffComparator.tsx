/**
 * AIM VAULT — Visual Stem-by-Stem Spectral Diff Comparator
 * Examines phase cancellation, comb filtering, and harmonic divergence between
 * Original (A) and Remixed (B) stems using cross-spectral STFT heatmaps, dual-axis
 * harmonic & phase curves, sub-ms delay alignment, and synchronized A/B/Sum/Null playback.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Drum,
  GitCompareArrows,
  Loader2,
  Mic2,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Waves,
  Zap,
} from 'lucide-react';
import { Song } from '../types/aim';
import { getSharedAudioContext } from '../services/audioAnalysis';
import { IsolatedStemKey, StemSeparationSessionResult } from '../services/stemSeparator';
import {
  analyzePcmSpectralDiff,
  analyzeStemPairFiles,
  buildAlignedPairPcm,
  buildSignedSpectralDiffReportJson,
  decodeStereoPcm,
  generateStemPairPreset,
  REMIX_SCENARIO_META,
  RemixForensicScenario,
  requestAiSpectralDiffAdvisory,
  SpectralDiffAiAdvisory,
  StemSpectralDiffResult,
  StereoPcmBuffer,
} from '../services/spectralDiff';
import { calculateSha256 } from '../services/crypto';

interface SpectralDiffComparatorProps {
  song: Song;
  separatedSession?: StemSeparationSessionResult | null;
  onNotice?: (notice: { type: 'success' | 'warning' | 'error'; title: string; detail: string }) => void;
}

type DiffViewMode = 'diff_heatmap' | 'phase_map' | 'harmonic_overlay';
type AuditionBusMode = 'orig' | 'remix' | 'sum' | 'diff';

interface StemSlotData {
  origFile: File;
  remixFile: File;
  origPcm: StereoPcmBuffer;
  remixPcm: StereoPcmBuffer;
  origSha256: string;
  remixSha256: string;
  delayOffsetMs: number;
  invertRemixPhase: boolean;
  result: StemSpectralDiffResult;
}

interface CrosshairReadout {
  xPx: number;
  yPx: number;
  freqHz: number;
  timeSec?: number;
  origDb?: number;
  remixDb?: number;
  deltaDb: number;
  phaseDeg?: number;
  coherence?: number;
  cancelPct?: number;
}

const STEM_ORDER: IsolatedStemKey[] = ['vocals', 'drums', 'bass', 'instrumental'];

const STEM_CONFIG: Record<
  IsolatedStemKey,
  { label: string; Icon: React.FC<{ className?: string }> }
> = {
  vocals: { label: 'Vocals', Icon: Mic2 },
  drums: { label: 'Drums', Icon: Drum },
  bass: { label: 'Bass', Icon: Waves },
  instrumental: { label: 'Instrumental', Icon: Music },
};

const VERDICT_TONE: Record<
  StemSpectralDiffResult['verdict'],
  { text: string; indicator: string }
> = {
  PHASE_COHERENT: { text: 'text-emerald-400', indicator: '●' },
  HARMONIC_DIVERGENCE: { text: 'text-sky-400', indicator: '◆' },
  COMB_FILTERING: { text: 'text-amber-400', indicator: '▲' },
  PHASE_INVERTED: { text: 'text-rose-400', indicator: '✖' },
};

function formatFreq(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

function diffDbToRgb(deltaDb: number): [number, number, number] {
  // Diverging scientific color ramp: -18 dB Rose/Amber -> 0 dB Obsidian Slate -> +18 dB Laser Cyan
  const norm = Math.max(-1, Math.min(1, deltaDb / 16));
  if (norm >= 0) {
    const t = Math.pow(norm, 0.85);
    return [
      Math.round(13 + t * (34 - 13)),
      Math.round(19 + t * (211 - 19)),
      Math.round(33 + t * (238 - 33)),
    ];
  } else {
    const t = Math.pow(-norm, 0.85);
    return [
      Math.round(13 + t * (244 - 13)),
      Math.round(19 + t * (114 - 19)),
      Math.round(33 + t * (63 - 33)),
    ];
  }
}

function cancelRiskToRgb(val: number): [number, number, number] {
  // 0.0 -> Dark Obsidian, 0.5 -> Telemetry Amber, 1.0 -> Critical Crimson
  const v = Math.max(0, Math.min(1, val));
  if (v < 0.45) {
    const t = v / 0.45;
    return [
      Math.round(11 + t * (180 - 11)),
      Math.round(16 + t * (96 - 16)),
      Math.round(28 + t * (18 - 28)),
    ];
  } else {
    const t = (v - 0.45) / 0.55;
    return [
      Math.round(180 + t * (244 - 180)),
      Math.round(96 + t * (63 - 96)),
      Math.round(18 + t * (94 - 18)),
    ];
  }
}

export const SpectralDiffComparator: React.FC<SpectralDiffComparatorProps> = ({
  song,
  separatedSession,
  onNotice,
}) => {
  const [scenario, setScenario] = useState<RemixForensicScenario>('club_remix_phase_sat');
  const [activeStem, setActiveStem] = useState<IsolatedStemKey>('bass');
  const [viewMode, setViewMode] = useState<DiffViewMode>('diff_heatmap');
  const [slots, setSlots] = useState<Partial<Record<IsolatedStemKey, StemSlotData>>>({});
  const [isComputing, setIsComputing] = useState(false);
  const [customLabel, setCustomLabel] = useState<string | null>(null);

  // Interactive hover crosshair state
  const [crosshair, setCrosshair] = useState<CrosshairReadout | null>(null);
  const [resizeTick, setResizeTick] = useState(0);

  // Server-side AI Mastering & Phase Remediation Advisory state
  const [aiAdvisory, setAiAdvisory] = useState<SpectralDiffAiAdvisory | null>(null);
  const [isAiAdvising, setIsAiAdvising] = useState(false);
  const [aiAdvisoryError, setAiAdvisoryError] = useState<string | null>(null);

  // Live A / B / Sum / Null Web Audio playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [auditionMode, setAuditionMode] = useState<AuditionBusMode>('sum');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const origUploadRef = useRef<HTMLInputElement | null>(null);
  const remixUploadRef = useRef<HTMLInputElement | null>(null);

  const stopPlayback = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // Safe stop
      }
      sourceNodeRef.current = null;
    }
    if (gainNodeRef.current) {
      try {
        gainNodeRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      gainNodeRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Build deterministic 4-stem Original vs Remix suite whenever song or scenario changes
  useEffect(() => {
    let cancelled = false;
    stopPlayback();
    setIsComputing(true);
    setCustomLabel(null);
    setAiAdvisory(null);
    setAiAdvisoryError(null);

    const run = async () => {
      try {
        const bundle = generateStemPairPreset({
          scenario,
          songSlug: song.title || song.songId,
          bpm: song.dna?.bpm ?? 118,
          musicalKey: song.dna?.musicalKey ?? 'D Minor',
          durationSeconds: 3.5,
        });

        const nextSlots: Partial<Record<IsolatedStemKey, StemSlotData>> = {};
        for (const key of STEM_ORDER) {
          const pair = bundle.stems[key];
          const { result, origPcm, remixPcm } = await analyzeStemPairFiles({
            stemKey: key,
            origFile: pair.originalFile,
            remixFile: pair.remixFile,
            options: { delayOffsetMs: 0, invertRemixPhase: false, maxAnalyzeSeconds: 4 },
          });
          if (cancelled) return;
          nextSlots[key] = {
            origFile: pair.originalFile,
            remixFile: pair.remixFile,
            origPcm,
            remixPcm,
            origSha256: result.origSha256,
            remixSha256: result.remixSha256,
            delayOffsetMs: 0,
            invertRemixPhase: false,
            result,
          };
        }
        if (!cancelled) {
          setSlots(nextSlots);
        }
      } finally {
        if (!cancelled) setIsComputing(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
      stopPlayback();
    };
  }, [song.songId, song.title, song.dna?.bpm, song.dna?.musicalKey, scenario, stopPlayback]);

  // Clean up playback on unmount
  useEffect(() => {
    return () => stopPlayback();
  }, [stopPlayback]);

  const activeSlot = slots[activeStem];
  const activeResult = activeSlot?.result;

  // Instantaneous PCM re-analysis when user scrubs delay compensation or toggles 180-deg polarity invert
  const updateActiveAlignment = useCallback(
    (nextDelayMs: number, nextInvert: boolean) => {
      setSlots(prev => {
        const cur = prev[activeStem];
        if (!cur) return prev;
        const clampedDelay = Math.max(-15, Math.min(15, Math.round(nextDelayMs * 20) / 20));
        const nextResult = analyzePcmSpectralDiff({
          stemKey: activeStem,
          origPcm: cur.origPcm,
          remixPcm: cur.remixPcm,
          origFilename: cur.origFile.name,
          remixFilename: cur.remixFile.name,
          origSha256: cur.origSha256,
          remixSha256: cur.remixSha256,
          options: {
            delayOffsetMs: clampedDelay,
            invertRemixPhase: nextInvert,
            maxAnalyzeSeconds: 4,
          },
        });
        return {
          ...prev,
          [activeStem]: {
            ...cur,
            delayOffsetMs: clampedDelay,
            invertRemixPhase: nextInvert,
            result: nextResult,
          },
        };
      });
    },
    [activeStem]
  );

  // Start or switch synchronized Web Audio auditioning for active stem
  const playAuditionBus = useCallback(
    (mode: AuditionBusMode, slotOverride?: StemSlotData) => {
      const slot = slotOverride ?? slots[activeStem];
      if (!slot) return;
      stopPlayback();

      const aligned = buildAlignedPairPcm(
        slot.origPcm,
        slot.remixPcm,
        slot.delayOffsetMs,
        slot.invertRemixPhase,
        6
      );

      const ctx = getSharedAudioContext();
      const buffer = ctx.createBuffer(2, aligned.length, aligned.sampleRate);
      const outL = buffer.getChannelData(0);
      const outR = buffer.getChannelData(1);

      for (let i = 0; i < aligned.length; i++) {
        if (mode === 'orig') {
          outL[i] = aligned.origL[i];
          outR[i] = aligned.origR[i];
        } else if (mode === 'remix') {
          outL[i] = aligned.remixL[i];
          outR[i] = aligned.remixR[i];
        } else if (mode === 'sum') {
          outL[i] = 0.5 * (aligned.origL[i] + aligned.remixL[i]);
          outR[i] = 0.5 * (aligned.origR[i] + aligned.remixR[i]);
        } else {
          // Null difference (A - B)
          outL[i] = Math.max(-1, Math.min(1, aligned.origL[i] - aligned.remixL[i]));
          outR[i] = Math.max(-1, Math.min(1, aligned.origR[i] - aligned.remixR[i]));
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.65, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      sourceNodeRef.current = src;
      gainNodeRef.current = gain;
      setAuditionMode(mode);
      setIsPlaying(true);
    },
    [activeStem, slots, stopPlayback]
  );

  // Re-sync live audio if user tweaks alignment/polarity while auditioning
  useEffect(() => {
    if (isPlaying && activeSlot) {
      playAuditionBus(auditionMode, activeSlot);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStem, activeSlot?.delayOffsetMs, activeSlot?.invertRemixPhase]);

  // Load 4 isolated stems from AI Stem Separator as Original (A) bank
  const handleImportFromSeparator = async () => {
    if (!separatedSession) return;
    stopPlayback();
    setIsComputing(true);
    try {
      const updated: Partial<Record<IsolatedStemKey, StemSlotData>> = { ...slots };
      for (const key of STEM_ORDER) {
        const sepArtifact = separatedSession.stems[key];
        const existing = updated[key];
        if (!sepArtifact || !existing) continue;
        const origPcm = await decodeStereoPcm(sepArtifact.file);
        const origSha = await calculateSha256(await sepArtifact.file.arrayBuffer());
        const nextResult = analyzePcmSpectralDiff({
          stemKey: key,
          origPcm,
          remixPcm: existing.remixPcm,
          origFilename: sepArtifact.file.name,
          remixFilename: existing.remixFile.name,
          origSha256: origSha,
          remixSha256: existing.remixSha256,
          options: { delayOffsetMs: 0, invertRemixPhase: false, maxAnalyzeSeconds: 4 },
        });
        updated[key] = {
          ...existing,
          origFile: sepArtifact.file,
          origPcm,
          origSha256: origSha,
          delayOffsetMs: 0,
          invertRemixPhase: false,
          result: nextResult,
        };
      }
      setSlots(updated);
      setCustomLabel(`AI Separated Stems (${separatedSession.sessionId}) vs. Remix`);
      onNotice?.({
        type: 'success',
        title: 'AI Separated Stems Loaded into Comparator (Original A)',
        detail: `Mounted all 4 isolated WAV stems from session ${separatedSession.sessionId} for cross-spectral comparison.`,
      });
    } catch (err: unknown) {
      onNotice?.({
        type: 'error',
        title: 'Failed to Load Separated Stems',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsComputing(false);
    }
  };

  // Upload custom local audio file for Original (A) or Remix (B) on the active stem lane
  const handleCustomStemUpload = async (side: 'orig' | 'remix', file?: File) => {
    if (!file || !activeSlot) return;
    stopPlayback();
    setIsComputing(true);
    try {
      const pcm = await decodeStereoPcm(file);
      const sha = await calculateSha256(await file.arrayBuffer());
      const nextOrigFile = side === 'orig' ? file : activeSlot.origFile;
      const nextRemixFile = side === 'remix' ? file : activeSlot.remixFile;
      const nextOrigPcm = side === 'orig' ? pcm : activeSlot.origPcm;
      const nextRemixPcm = side === 'remix' ? pcm : activeSlot.remixPcm;
      const nextOrigSha = side === 'orig' ? sha : activeSlot.origSha256;
      const nextRemixSha = side === 'remix' ? sha : activeSlot.remixSha256;

      const nextResult = analyzePcmSpectralDiff({
        stemKey: activeStem,
        origPcm: nextOrigPcm,
        remixPcm: nextRemixPcm,
        origFilename: nextOrigFile.name,
        remixFilename: nextRemixFile.name,
        origSha256: nextOrigSha,
        remixSha256: nextRemixSha,
        options: { delayOffsetMs: 0, invertRemixPhase: false, maxAnalyzeSeconds: 6 },
      });

      setSlots(prev => ({
        ...prev,
        [activeStem]: {
          origFile: nextOrigFile,
          remixFile: nextRemixFile,
          origPcm: nextOrigPcm,
          remixPcm: nextRemixPcm,
          origSha256: nextOrigSha,
          remixSha256: nextRemixSha,
          delayOffsetMs: 0,
          invertRemixPhase: false,
          result: nextResult,
        },
      }));
      setCustomLabel('Custom Stem Pair Comparison');
      onNotice?.({
        type: 'success',
        title: `Loaded ${side === 'orig' ? 'Original (A)' : 'Remixed (B)'} ${STEM_CONFIG[activeStem].label} Stem`,
        detail: `${file.name} decoded (${pcm.sampleRate} Hz, SHA-256 ${sha.slice(0, 14)}...) and cross-spectral diff recomputed.`,
      });
    } catch (err: unknown) {
      onNotice?.({
        type: 'error',
        title: 'Audio Decode Failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsComputing(false);
    }
  };

  // Request AI Mastering & Phase Remediation Advisory from server-side Gemini endpoint
  const handleRunAiMasteringReview = async () => {
    const resultMap: Partial<Record<IsolatedStemKey, StemSpectralDiffResult>> = {};
    for (const k of STEM_ORDER) {
      if (slots[k]?.result) resultMap[k] = slots[k]!.result;
    }
    if (Object.keys(resultMap).length === 0) return;

    setIsAiAdvising(true);
    setAiAdvisoryError(null);
    try {
      const advisory = await requestAiSpectralDiffAdvisory({
        songTitle: song.title,
        artist: song.artist,
        scenarioLabel: customLabel || REMIX_SCENARIO_META[scenario].label,
        results: resultMap,
      });
      setAiAdvisory(advisory);
      onNotice?.({
        type: 'success',
        title: 'AI Mastering & Phase Remediation Review Complete',
        detail: `${advisory.derivativeClassification} · Mono Risk: ${advisory.monoCompatibilityRisk} · ${advisory.remediationChecklist.length} prioritized stem actions generated.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setAiAdvisoryError(msg);
      onNotice?.({
        type: 'error',
        title: 'AI Mastering Review Unavailable',
        detail: msg,
      });
    } finally {
      setIsAiAdvising(false);
    }
  };

  // Export signed JSON forensic spectral diff report via revocable Blob URL
  const handleExportSignedReport = async () => {
    const resultMap: Partial<Record<IsolatedStemKey, StemSpectralDiffResult>> = {};
    for (const k of STEM_ORDER) {
      if (slots[k]?.result) resultMap[k] = slots[k]!.result;
    }
    const json = await buildSignedSpectralDiffReportJson({
      songMeta: { songId: song.songId, title: song.title, artist: song.artist },
      scenarioLabel: customLabel || REMIX_SCENARIO_META[scenario].label,
      results: resultMap,
      aiAdvisory,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${song.songId.toLowerCase()}_spectral_diff_report.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Keep canvas redrawing cleanly when container width changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => setResizeTick(t => t + 1));
    obs.observe(canvas);
    return () => obs.disconnect();
  }, [activeResult]);

  // High-DPI Canvas rendering for all 3 scientific views + interactive crosshair
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeResult) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const padL = 54;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, W, H);

    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

    if (viewMode === 'diff_heatmap' || viewMode === 'phase_map') {
      const { timeCols, freqRows, spectralDiffGrid, phaseCancelGrid, analyzedDurationSeconds } =
        activeResult;
      const cellW = plotW / timeCols;
      const cellH = plotH / freqRows;

      // Render 2D Time-Frequency Heatmap (y=0 top = high freq, y=bottom = low freq)
      for (let c = 0; c < timeCols; c++) {
        for (let r = 0; r < freqRows; r++) {
          const val =
            viewMode === 'diff_heatmap'
              ? spectralDiffGrid[c * freqRows + r]
              : phaseCancelGrid[c * freqRows + r];
          const [R, G, B] =
            viewMode === 'diff_heatmap' ? diffDbToRgb(val) : cancelRiskToRgb(val);
          ctx.fillStyle = `rgb(${R},${G},${B})`;
          const x = padL + c * cellW;
          const y = padT + (freqRows - 1 - r) * cellH;
          ctx.fillRect(x, y, Math.ceil(cellW) + 0.3, Math.ceil(cellH) + 0.3);
        }
      }

      // Log-frequency horizontal coordinate gridlines
      const freqTicks = [50, 120, 250, 500, 1000, 2500, 6000, 16000];
      const minF = 30;
      const maxF = Math.min(20000, activeResult.sampleRate * 0.49);
      const logMin = Math.log(minF);
      const logMax = Math.log(maxF);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      for (const f of freqTicks) {
        if (f < minF || f > maxF) continue;
        const frac = (Math.log(f) - logMin) / (logMax - logMin);
        const y = padT + (1 - frac) * plotH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, padL - 6, y);
      }

      // Time axis ticks
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const timeSteps = 6;
      for (let i = 0; i <= timeSteps; i++) {
        const frac = i / timeSteps;
        const x = padL + frac * plotW;
        const sec = frac * analyzedDurationSeconds;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${sec.toFixed(1)}s`, x, padT + plotH + 8);
      }
    } else {
      // DUAL-AXIS HARMONIC OVERLAY & PHASE OFFSET CURVE
      const bins = activeResult.curveBins;
      const upperH = Math.floor(plotH * 0.58);
      const gapH = 18;
      const lowerTop = padT + upperH + gapH;
      const lowerH = plotH - upperH - gapH;

      const xForBin = (i: number) => padL + (i / (bins.length - 1)) * plotW;
      const yForDb = (db: number) => {
        const clamped = Math.max(-84, Math.min(0, db));
        return padT + ((0 - clamped) / 84) * upperH;
      };
      const yForDeg = (deg: number) => {
        const clamped = Math.max(-180, Math.min(180, deg));
        return lowerTop + ((180 - clamped) / 360) * lowerH;
      };

      // Upper panel: dB grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const db of [0, -24, -48, -72]) {
        const y = yForDb(db);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillText(`${db} dB`, padL - 6, y);
      }

      // Shaded harmonic divergence region between Original (A) and Remix (B)
      for (let i = 0; i < bins.length - 1; i++) {
        const x1 = xForBin(i);
        const x2 = xForBin(i + 1);
        const yA1 = yForDb(bins[i].origDb);
        const yA2 = yForDb(bins[i + 1].origDb);
        const yB1 = yForDb(bins[i].remixDb);
        const yB2 = yForDb(bins[i + 1].remixDb);
        const avgDelta = 0.5 * (bins[i].deltaDb + bins[i + 1].deltaDb);
        ctx.fillStyle =
          avgDelta >= 0 ? 'rgba(6, 182, 212, 0.18)' : 'rgba(244, 63, 94, 0.18)';
        ctx.beginPath();
        ctx.moveTo(x1, yA1);
        ctx.lineTo(x2, yA2);
        ctx.lineTo(x2, yB2);
        ctx.lineTo(x1, yB1);
        ctx.closePath();
        ctx.fill();
      }

      // Original (A) solid emerald spectrum curve
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      bins.forEach((b, i) => {
        const x = xForBin(i);
        const y = yForDb(b.origDb);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Remix (B) dashed cyan spectrum curve
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      bins.forEach((b, i) => {
        const x = xForBin(i);
        const y = yForDb(b.remixDb);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Lower panel: Phase Cancellation Danger Bands (+/- 120 to +/- 180 deg)
      ctx.fillStyle = 'rgba(244, 63, 94, 0.10)';
      ctx.fillRect(padL, lowerTop, plotW, lowerH / 6);
      ctx.fillRect(padL, lowerTop + (lowerH * 5) / 6, plotW, lowerH / 6);

      // Phase gridlines (+180, 0, -180)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillStyle = '#94a3b8';
      for (const deg of [180, 0, -180]) {
        const y = yForDeg(deg);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, padL - 6, y);
      }

      // Phase offset curve (Amber)
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      bins.forEach((b, i) => {
        const x = xForBin(i);
        const y = yForDeg(b.phaseOffsetDeg);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Frequency axis ticks across both panels
      const freqTicks = [30, 60, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
      const maxF = Math.min(20000, activeResult.sampleRate * 0.49);
      const logMin = Math.log(20);
      const logMax = Math.log(maxF);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (const f of freqTicks) {
        if (f > maxF) continue;
        const frac = (Math.log(f) - logMin) / (logMax - logMin);
        const x = padL + frac * plotW;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x, padT + plotH + 8);
      }
    }

    // Plot frame border
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Interactive Crosshair Hairlines
    if (crosshair) {
      const cx = Math.max(padL, Math.min(padL + plotW, crosshair.xPx));
      const cy = Math.max(padT, Math.min(padT + plotH, crosshair.yPx));
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.moveTo(padL, cy);
      ctx.lineTo(padL + plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [activeResult, viewMode, crosshair, resizeTick]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeResult) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const xPx = (e.clientX - rect.left) * scaleX;
    const yPx = (e.clientY - rect.top) * scaleY;

    const padL = 54;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = canvas.width - padL - padR;
    const plotH = canvas.height - padT - padB;

    if (xPx < padL || xPx > padL + plotW || yPx < padT || yPx > padT + plotH) {
      setCrosshair(null);
      return;
    }

    const xFrac = (xPx - padL) / plotW;
    const yFrac = 1 - (yPx - padT) / plotH;

    if (viewMode === 'diff_heatmap' || viewMode === 'phase_map') {
      const col = Math.min(
        activeResult.timeCols - 1,
        Math.max(0, Math.floor(xFrac * activeResult.timeCols))
      );
      const row = Math.min(
        activeResult.freqRows - 1,
        Math.max(0, Math.floor(yFrac * activeResult.freqRows))
      );
      const idx = col * activeResult.freqRows + row;
      const freqHz = activeResult.freqRowHz[row] ?? 1000;
      const curveIdx = Math.min(
        activeResult.curveBins.length - 1,
        Math.max(0, Math.floor((row / activeResult.freqRows) * activeResult.curveBins.length))
      );
      const cBin = activeResult.curveBins[curveIdx];
      setCrosshair({
        xPx,
        yPx,
        freqHz,
        timeSec: Math.round(xFrac * activeResult.analyzedDurationSeconds * 100) / 100,
        deltaDb: Math.round(activeResult.spectralDiffGrid[idx] * 10) / 10,
        cancelPct: Math.round(activeResult.phaseCancelGrid[idx] * 100),
        phaseDeg: cBin?.phaseOffsetDeg,
        coherence: cBin?.coherence,
      });
    } else {
      const binIdx = Math.min(
        activeResult.curveBins.length - 1,
        Math.max(0, Math.round(xFrac * (activeResult.curveBins.length - 1)))
      );
      const b = activeResult.curveBins[binIdx];
      setCrosshair({
        xPx,
        yPx,
        freqHz: b.freqHz,
        origDb: b.origDb,
        remixDb: b.remixDb,
        deltaDb: b.deltaDb,
        phaseDeg: b.phaseOffsetDeg,
        coherence: b.coherence,
        cancelPct: Math.round(b.cancellationRisk * 100),
      });
    }
  };

  return (
    <section
      aria-label="Visual Stem-by-Stem Spectral Diff Comparator"
      className="bg-[#0b101c] border border-slate-800 rounded-xl p-5 space-y-5"
    >
      {/* Hidden custom stem upload inputs */}
      <input
        ref={origUploadRef}
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
        onChange={e => {
          void handleCustomStemUpload('orig', e.target.files?.[0]);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={remixUploadRef}
        type="file"
        accept="audio/*,.wav,.flac,.mp3,.ogg,.m4a"
        onChange={e => {
          void handleCustomStemUpload('remix', e.target.files?.[0]);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Top Instrument Header & Scenario Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-sky-400">Cross-Spectral STFT Comparator</span>
            <span aria-hidden="true">·</span>
            <span>1024-pt Hann Window</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{customLabel || REMIX_SCENARIO_META[scenario].shortLabel}</span>
          </div>
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 tracking-tight">
            <GitCompareArrows className="w-4 h-4 text-sky-400 shrink-0" />
            Stem-by-Stem Spectral Diff &amp; Phase Cancellation Comparator
          </h2>
          <p className="text-xs text-slate-400 max-w-3xl">
            Inspect phase cancellation, comb-filter delay fringes, and harmonic divergence between Original (A) and Remixed (B) stems across all 4 buses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select remix comparison scenario"
            value={scenario}
            onChange={e => setScenario(e.target.value as RemixForensicScenario)}
            className="text-xs font-mono bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-200 focus:outline-none focus:border-sky-500"
          >
            {(Object.keys(REMIX_SCENARIO_META) as RemixForensicScenario[]).map(key => (
              <option key={key} value={key}>
                {REMIX_SCENARIO_META[key].label}
              </option>
            ))}
          </select>

          {separatedSession && (
            <button
              onClick={handleImportFromSeparator}
              disabled={isComputing}
              className="px-3 py-2 text-xs font-mono font-medium text-sky-200 bg-sky-950/60 hover:bg-sky-900/60 border border-sky-800 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Mount the 4 WAV stems isolated by the AI Separator above as Original (A)"
            >
              <Zap className="w-3.5 h-3.5 text-sky-400" />
              Use Separated Stems as Original
            </button>
          )}

          <button
            onClick={handleRunAiMasteringReview}
            disabled={isComputing || isAiAdvising || !activeResult}
            className="px-3 py-2 text-xs font-mono font-medium text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isAiAdvising ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isAiAdvising ? 'Auditing Stems...' : 'AI Mastering Review'}
          </button>

          <button
            onClick={handleExportSignedReport}
            disabled={isComputing || !activeResult}
            className="px-3 py-2 text-xs font-mono font-medium text-slate-200 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Export Diff Report
          </button>
        </div>
      </div>

      {/* 4-Stem Matrix Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {STEM_ORDER.map(key => {
          const slot = slots[key];
          const res = slot?.result;
          const { label, Icon } = STEM_CONFIG[key];
          const isSelected = activeStem === key;
          const tone = res ? VERDICT_TONE[res.verdict] : { text: 'text-slate-400', indicator: '●' };

          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setActiveStem(key);
                setCrosshair(null);
              }}
              className={`text-left p-3.5 rounded-lg border transition-colors ${
                isSelected
                  ? 'bg-slate-900 border-sky-500/80'
                  : 'bg-[#07090e] border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-sky-400' : 'text-slate-400'}`} />
                  {label}
                </span>
                <span className={`text-[11px] font-mono font-medium ${tone.text} whitespace-nowrap`}>
                  {res ? `${tone.indicator} ${res.verdictLabel}` : 'Analyzing...'}
                </span>
              </div>

              {res ? (
                <div className="mt-2.5 grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-500">Coherence</div>
                    <div
                      className={`text-xs font-semibold ${
                        res.phaseCoherence < 0.65 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {res.phaseCoherence.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Sum Δ</div>
                    <div
                      className={`text-xs font-semibold ${
                        res.sumCancellationDb <= -4 ? 'text-amber-400' : 'text-slate-200'
                      }`}
                    >
                      {res.sumCancellationDb.toFixed(1)} dB
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Harmonic</div>
                    <div className="text-xs font-semibold text-sky-300">
                      {res.harmonicDivergencePct.toFixed(0)}%
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-3 h-7 flex items-center text-[11px] font-mono text-slate-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  Computing STFT...
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Asymmetric Split Scientific Console */}
      {activeSlot && activeResult ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Main Viewport / Canvas Stage (8 cols) */}
          <div className="lg:col-span-8 flex flex-col justify-between bg-[#07090e] border border-slate-800 rounded-lg p-4 space-y-3">
            {/* View Mode Segmented Switcher & Crosshair HUD */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
                {(
                  [
                    { id: 'diff_heatmap', label: 'Spectral Diff Map' },
                    { id: 'phase_map', label: 'Phase Cancellation Map' },
                    { id: 'harmonic_overlay', label: 'Harmonic & Phase Curve' },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setViewMode(tab.id);
                      setCrosshair(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === tab.id
                        ? 'bg-sky-500/20 text-sky-200 font-semibold border border-sky-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {crosshair ? (
                  <span className="text-slate-200">
                    {formatFreq(crosshair.freqHz)}
                    {crosshair.timeSec !== undefined ? ` · ${crosshair.timeSec.toFixed(2)}s` : ''}
                    {' · '}
                    <span className={crosshair.deltaDb >= 0 ? 'text-sky-300' : 'text-rose-300'}>
                      Δ {crosshair.deltaDb >= 0 ? '+' : ''}
                      {crosshair.deltaDb.toFixed(1)} dB
                    </span>
                    {crosshair.phaseDeg !== undefined ? ` · φ ${crosshair.phaseDeg.toFixed(0)}°` : ''}
                    {crosshair.cancelPct !== undefined ? ` · Cancel ${crosshair.cancelPct}%` : ''}
                  </span>
                ) : (
                  <span>Hover spectrogram to probe exact frequency, dB delta &amp; phase angle</span>
                )}
              </div>
            </div>

            {/* Canvas Frame */}
            <div className="relative rounded border border-slate-800/90 overflow-hidden bg-[#07090e]">
              <canvas
                ref={canvasRef}
                width={840}
                height={340}
                onMouseMove={handleCanvasMouseMove}
                onMouseLeave={() => setCrosshair(null)}
                className="w-full h-[300px] sm:h-[340px] block cursor-crosshair"
              />
              {isComputing && (
                <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center text-xs font-mono text-sky-300 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Computing cross-spectral STFT matrices...
                </div>
              )}
            </div>

            {/* Calibrated Color Legend / Axis Key */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-slate-400 pt-1">
              {viewMode === 'diff_heatmap' ? (
                <div className="flex items-center gap-3">
                  <span>−16 dB (Remix Cut)</span>
                  <div
                    className="w-44 h-2.5 rounded-xs border border-slate-700"
                    style={{
                      background:
                        'linear-gradient(90deg, rgb(244,114,63) 0%, rgb(13,19,33) 50%, rgb(34,211,238) 100%)',
                    }}
                  />
                  <span>+16 dB (Harmonic Boost)</span>
                </div>
              ) : viewMode === 'phase_map' ? (
                <div className="flex items-center gap-3">
                  <span>0° In-Phase</span>
                  <div
                    className="w-44 h-2.5 rounded-xs border border-slate-700"
                    style={{
                      background:
                        'linear-gradient(90deg, rgb(11,16,28) 0%, rgb(180,96,18) 50%, rgb(244,63,94) 100%)',
                    }}
                  />
                  <span>180° Destructive Cancellation</span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <span className="w-4 h-0.5 bg-emerald-400 inline-block" />
                    Original (A)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-sky-400">
                    <span className="w-4 h-0.5 border-t-2 border-dashed border-sky-400 inline-block" />
                    Remixed (B)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-400">
                    <span className="w-4 h-0.5 bg-amber-400 inline-block" />
                    Phase Offset (Δφ°)
                  </span>
                </div>
              )}

              <div className="tabular-nums text-slate-500">
                Centroid: {formatFreq(activeResult.centroidOrigHz)} → {formatFreq(activeResult.centroidRemixHz)} (
                {activeResult.centroidShiftHz >= 0 ? '+' : ''}
                {activeResult.centroidShiftHz} Hz)
              </div>
            </div>
          </div>

          {/* Right Control, Alignment & Live Audition Column (4 cols) */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-4">
            {/* Synchronized A / B / Sum / Null Playback Console */}
            <div className="bg-[#07090e] border border-slate-800 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" />
                  Live Phase &amp; Null Audition ({STEM_CONFIG[activeStem].label})
                </span>
                {isPlaying && (
                  <button
                    type="button"
                    onClick={stopPlayback}
                    className="px-2.5 py-1 text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Pause className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                {(
                  [
                    { id: 'orig', label: 'Original (A)' },
                    { id: 'remix', label: 'Remixed (B)' },
                    { id: 'sum', label: 'Sum (A + B)' },
                    { id: 'diff', label: 'Null Diff (A − B)' },
                  ] as const
                ).map(btn => {
                  const active = isPlaying && auditionMode === btn.id;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => {
                        if (active) stopPlayback();
                        else playAuditionBus(btn.id);
                      }}
                      className={`px-3 py-2 rounded border transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        active
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-semibold'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      {active ? (
                        <Pause className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      {btn.label}
                    </button>
                  );
                })}
              </div>

              {/* Phase Polarity Invert + Sub-ms Delay Compensation */}
              <div className="pt-3 border-t border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveAlignment(activeSlot.delayOffsetMs, !activeSlot.invertRemixPhase)
                    }
                    className={`flex-1 px-3 py-1.5 text-xs font-mono rounded border transition-colors whitespace-nowrap ${
                      activeSlot.invertRemixPhase
                        ? 'bg-rose-950/60 text-rose-200 border-rose-700 font-semibold'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    Invert B Polarity (180°): {activeSlot.invertRemixPhase ? 'ON' : 'OFF'}
                  </button>

                  <button
                    type="button"
                    onClick={() => updateActiveAlignment(0, false)}
                    disabled={activeSlot.delayOffsetMs === 0 && !activeSlot.invertRemixPhase}
                    className="px-2.5 py-1.5 text-xs font-mono text-slate-400 hover:text-slate-200 disabled:opacity-40 bg-slate-900 border border-slate-700 rounded inline-flex items-center gap-1 whitespace-nowrap"
                    title="Reset delay compensation and polarity"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-slate-400 flex items-center gap-1">
                      <SlidersHorizontal className="w-3 h-3 text-sky-400" />
                      Delay Trim (Remix B)
                    </span>
                    <span className="text-slate-200 font-semibold">
                      {activeSlot.delayOffsetMs >= 0 ? '+' : ''}
                      {activeSlot.delayOffsetMs.toFixed(2)} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.1}
                    value={activeSlot.delayOffsetMs}
                    onChange={e =>
                      updateActiveAlignment(Number(e.target.value), activeSlot.invertRemixPhase)
                    }
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-slate-500">
                      Detected Lag: {activeResult.detectedDelayMs >= 0 ? '+' : ''}
                      {activeResult.detectedDelayMs.toFixed(2)} ms
                    </span>
                    {Math.abs(activeResult.detectedDelayMs) >= 0.2 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateActiveAlignment(
                            activeSlot.delayOffsetMs + activeResult.detectedDelayMs,
                            activeSlot.invertRemixPhase
                          )
                        }
                        className="text-sky-400 hover:text-sky-300 underline whitespace-nowrap"
                      >
                        Auto-Align ({activeResult.detectedDelayMs >= 0 ? '+' : ''}
                        {activeResult.detectedDelayMs.toFixed(2)} ms)
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Calibrated Precision Readouts */}
            <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
              <div className="bg-[#07090e] border border-slate-800 rounded-lg p-3">
                <div className="text-[10px] text-slate-400">Phase Coherence</div>
                <div
                  className={`text-xl font-bold mt-0.5 ${
                    activeResult.phaseCoherence < 0.65 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {activeResult.phaseCoherence.toFixed(2)}
                  <span className="text-[11px] font-normal text-slate-500 ml-1">/ 1.00</span>
                </div>
              </div>

              <div className="bg-[#07090e] border border-slate-800 rounded-lg p-3">
                <div className="text-[10px] text-slate-400">Sum Cancellation</div>
                <div
                  className={`text-xl font-bold mt-0.5 ${
                    activeResult.sumCancellationDb <= -4 ? 'text-amber-400' : 'text-slate-100'
                  }`}
                >
                  {activeResult.sumCancellationDb.toFixed(1)}
                  <span className="text-[11px] font-normal text-slate-500 ml-1">dB</span>
                </div>
              </div>

              <div className="bg-[#07090e] border border-slate-800 rounded-lg p-3">
                <div className="text-[10px] text-slate-400">Harmonic Divergence</div>
                <div className="text-xl font-bold text-sky-300 mt-0.5">
                  {activeResult.harmonicDivergencePct.toFixed(1)}
                  <span className="text-[11px] font-normal text-slate-500 ml-1">%</span>
                </div>
              </div>

              <div className="bg-[#07090e] border border-slate-800 rounded-lg p-3">
                <div className="text-[10px] text-slate-400">Null Residual (A−B)</div>
                <div className="text-xl font-bold text-slate-100 mt-0.5">
                  {activeResult.nullResidualDb.toFixed(1)}
                  <span className="text-[11px] font-normal text-slate-500 ml-1">dB</span>
                </div>
              </div>
            </div>

            {/* Custom Local Stem Pair Override */}
            <div className="bg-[#07090e] border border-slate-800 rounded-lg p-3.5 space-y-2">
              <div className="text-[11px] font-mono text-slate-400">
                Custom Audio Override ({STEM_CONFIG[activeStem].label} Lane)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => origUploadRef.current?.click()}
                  className="px-2.5 py-1.5 text-[11px] font-mono text-emerald-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  Load Original (A)
                </button>
                <button
                  type="button"
                  onClick={() => remixUploadRef.current?.click()}
                  className="px-2.5 py-1.5 text-[11px] font-mono text-sky-300 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  Load Remix (B)
                </button>
              </div>
              <div className="text-[10px] font-mono text-slate-500 truncate">
                A: {activeResult.origFilename} ({activeResult.origSha256.slice(0, 10)}…) · B:{' '}
                {activeResult.remixFilename} ({activeResult.remixSha256.slice(0, 10)}…)
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Deterministic Forensic Advisories & 7-Band Acoustic Breakdown Table */}
      {activeResult && (
        <div className="space-y-4">
          <div className="bg-[#07090e] border border-slate-800 rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                {activeResult.verdict === 'PHASE_COHERENT' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                )}
                Forensic Findings — {STEM_CONFIG[activeStem].label}
              </span>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                LSD: {activeResult.logSpectralDistanceDb.toFixed(1)} dB · r(0):{' '}
                {activeResult.zeroLagCorrelation.toFixed(2)}
              </span>
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {activeResult.findings.map((finding, idx) => (
                <li key={idx} className="leading-relaxed">
                  {finding}
                </li>
              ))}
            </ul>
          </div>

          {aiAdvisoryError && (
            <div className="bg-rose-950/30 border border-rose-800/80 rounded-lg p-3.5 text-xs font-mono text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{aiAdvisoryError}</span>
            </div>
          )}

          {aiAdvisory && (
            <div className="bg-[#07090e] border border-emerald-900/70 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-100">
                    AI Mastering &amp; Derivative Phase Remediation Plan
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    · {aiAdvisory.model}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                  <span className="text-sky-300">
                    Classification: {aiAdvisory.derivativeClassification}
                  </span>
                  <span
                    className={
                      aiAdvisory.monoCompatibilityRisk === 'CRITICAL' ||
                      aiAdvisory.monoCompatibilityRisk === 'HIGH'
                        ? 'text-rose-400 font-semibold'
                        : aiAdvisory.monoCompatibilityRisk === 'MODERATE'
                        ? 'text-amber-300 font-semibold'
                        : 'text-emerald-400 font-semibold'
                    }
                  >
                    Mono Risk: {aiAdvisory.monoCompatibilityRisk}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">
                {aiAdvisory.overallMasteringVerdict}
              </p>

              {aiAdvisory.remediationChecklist.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {aiAdvisory.remediationChecklist.map((item, idx) => {
                    const normalizedKey = String(item.stemKey || '').toLowerCase() as IsolatedStemKey;
                    const canFocusStem = STEM_ORDER.includes(normalizedKey);
                    return (
                      <div
                        key={idx}
                        className="bg-slate-950/70 border border-slate-800 rounded-md p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span
                            className={
                              item.priority === 'CRITICAL'
                                ? 'text-rose-400 font-semibold'
                                : item.priority === 'HIGH'
                                ? 'text-amber-300 font-semibold'
                                : 'text-sky-300 font-semibold'
                            }
                          >
                            {item.priority} · {String(item.stemKey || '').toUpperCase()}
                          </span>
                          {canFocusStem && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveStem(normalizedKey);
                                setCrosshair(null);
                              }}
                              className="text-sky-400 hover:text-sky-300 underline whitespace-nowrap"
                            >
                              Inspect Stem
                            </button>
                          )}
                        </div>
                        <div className="text-xs font-medium text-slate-100">{item.issue}</div>
                        <div className="text-[11px] text-slate-400 leading-relaxed">{item.action}</div>
                        <div className="text-[11px] font-mono text-emerald-300 pt-0.5">
                          Target: {item.targetParameters}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="text-[11px] text-slate-400 border-t border-slate-800/80 pt-2.5 leading-relaxed">
                <span className="font-mono text-slate-300">Provenance Advisory:</span>{' '}
                {aiAdvisory.provenanceAdvisory}
              </div>
            </div>
          )}

          {/* 7-Band Acoustic Phase & Harmonic Table */}
          <div className="bg-[#07090e] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">
                7-Band Phase Cancellation &amp; Harmonic Divergence Breakdown
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {STEM_CONFIG[activeStem].label} · {activeResult.sampleRate / 1000} kHz
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px] bg-slate-900/50">
                    <th className="py-2.5 px-4 font-medium">Frequency Band</th>
                    <th className="py-2.5 px-3 text-right font-medium">Orig (A)</th>
                    <th className="py-2.5 px-3 text-right font-medium">Remix (B)</th>
                    <th className="py-2.5 px-3 text-right font-medium">Δ Mag</th>
                    <th className="py-2.5 px-3 text-right font-medium">Mean Phase Δ</th>
                    <th className="py-2.5 px-3 text-right font-medium">Coherence</th>
                    <th className="py-2.5 px-3 text-right font-medium">Cancel Risk</th>
                    <th className="py-2.5 px-3 text-right font-medium">Harmonic Div.</th>
                    <th className="py-2.5 px-4 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {activeResult.bands.map(band => {
                    const statusLabel =
                      band.status === 'PHASE_CANCEL'
                        ? '✖ Phase Cancel'
                        : band.status === 'COMB_RISK'
                        ? '▲ Comb Risk'
                        : band.status === 'HARMONIC_DRIFT'
                        ? '◆ Harmonic Drift'
                        : '● Coherent';
                    const statusTone =
                      band.status === 'PHASE_CANCEL'
                        ? 'text-rose-400'
                        : band.status === 'COMB_RISK'
                        ? 'text-amber-400'
                        : band.status === 'HARMONIC_DRIFT'
                        ? 'text-sky-400'
                        : 'text-emerald-400';

                    return (
                      <tr key={band.id} className="hover:bg-slate-900/30">
                        <td className="py-2.5 px-4">
                          <span className="text-slate-200 font-sans font-medium">{band.label}</span>
                          <span className="text-slate-500 ml-2 text-[11px]">{band.rangeLabel}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">
                          {band.origDb.toFixed(1)} dB
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">
                          {band.remixDb.toFixed(1)} dB
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            Math.abs(band.deltaDb) >= 4
                              ? band.deltaDb > 0
                                ? 'text-sky-300'
                                : 'text-rose-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {band.deltaDb >= 0 ? '+' : ''}
                          {band.deltaDb.toFixed(1)} dB
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right ${
                            Math.abs(band.meanPhaseDeg) >= 120
                              ? 'text-rose-400 font-semibold'
                              : Math.abs(band.meanPhaseDeg) >= 45
                              ? 'text-amber-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {band.meanPhaseDeg >= 0 ? '+' : ''}
                          {band.meanPhaseDeg}°
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-200">
                          {band.coherence.toFixed(2)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right ${
                            band.cancellationRiskPct >= 50
                              ? 'text-rose-400 font-semibold'
                              : band.cancellationRiskPct >= 25
                              ? 'text-amber-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {band.cancellationRiskPct}%
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right ${
                            band.harmonicDivergencePct >= 25 ? 'text-sky-300 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {band.harmonicDivergencePct}%
                        </td>
                        <td className={`py-2.5 px-4 text-right font-medium whitespace-nowrap ${statusTone}`}>
                          {statusLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
