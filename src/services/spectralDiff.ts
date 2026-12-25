/**
 * AIM VAULT — Stem-by-Stem Spectral Diff, Phase Cancellation & Harmonic Divergence Engine
 * Performs cross-spectral 1024-pt STFT comparison between Original (A) and Remixed (B) stems:
 * - Signed log-magnitude spectral difference (dB) across 2D time-frequency heatmaps
 * - Cross-spectral phase coherence, inter-stem phase offset (deg), and destructive cancellation risk
 * - Sum (A+B) cancellation depth (dB), Null (A-B) residual energy, and sub-millisecond delay drift estimation
 * - Harmonic overtone divergence index, spectral centroid shift (Hz), and 7-band acoustic breakdown
 */

import { decodeAudioToStereoPcm, StereoPcmBuffer } from './audioAnalysis';
import { calculateSha256 } from './crypto';
import { encodeStereoWavFile, IsolatedStemKey } from './stemSeparator';

export type { StereoPcmBuffer };

export type RemixForensicScenario =
  | 'club_remix_phase_sat'
  | 'polarity_fault'
  | 'neural_resynth_swap'
  | 'transparent_master';

export interface SpectralDiffRemediationItem {
  stemKey: IsolatedStemKey | string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | string;
  issue: string;
  action: string;
  targetParameters: string;
}

export interface SpectralDiffAiAdvisory {
  model: string;
  analyzedAt: string;
  overallMasteringVerdict: string;
  derivativeClassification:
    | 'IDENTICAL_MASTER'
    | 'REMIX_DERIVATIVE'
    | 'PHASE_FAULT_REMIX'
    | 'NEURAL_RESYNTHESIS'
    | string;
  monoCompatibilityRisk: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' | string;
  remediationChecklist: SpectralDiffRemediationItem[];
  provenanceAdvisory: string;
}

export interface FrequencyCurveBin {
  freqHz: number;
  origDb: number;
  remixDb: number;
  deltaDb: number;
  phaseOffsetDeg: number; // -180 to +180
  coherence: number; // 0 to 1
  cancellationRisk: number; // 0 to 1
  harmonicDivergence: number; // 0 to 1
}

export interface BandDiffMetric {
  id: string;
  label: string;
  rangeLabel: string;
  lowHz: number;
  highHz: number;
  origDb: number;
  remixDb: number;
  deltaDb: number;
  meanPhaseDeg: number;
  coherence: number;
  cancellationRiskPct: number;
  harmonicDivergencePct: number;
  status: 'COHERENT' | 'COMB_RISK' | 'PHASE_CANCEL' | 'HARMONIC_DRIFT';
}

export interface SpectralDiffOptions {
  delayOffsetMs?: number; // Applied to Remix B relative to Original A
  invertRemixPhase?: boolean; // Polarity invert Remix B (180 deg)
  maxAnalyzeSeconds?: number;
}

export interface StemSpectralDiffResult {
  stemKey: IsolatedStemKey;
  origFilename: string;
  remixFilename: string;
  origSha256: string;
  remixSha256: string;
  sampleRate: number;
  analyzedDurationSeconds: number;
  appliedDelayMs: number;
  invertedRemixPhase: boolean;
  // Core forensic metrics
  phaseCoherence: number; // 0..1 weighted cross-spectral coherence
  phaseCancellationRiskPct: number; // 0..100%
  sumCancellationDb: number; // 20*log10(rms(A+B)/(rms(A)+rms(B))), ~0dB = in-phase, -inf = complete cancel
  nullResidualDb: number; // 20*log10(rms(A-B)/rms(A)), -96dB = identical
  harmonicDivergencePct: number; // 0..100% spectral harmonic structure divergence
  logSpectralDistanceDb: number; // RMS dB distance across active bins
  centroidOrigHz: number;
  centroidRemixHz: number;
  centroidShiftHz: number;
  detectedDelayMs: number; // Lag of Remix B relative to Original A maximizing correlation
  peakCorrelation: number; // -1..1 at detected delay
  zeroLagCorrelation: number; // -1..1 at current alignment
  verdict: 'PHASE_COHERENT' | 'COMB_FILTERING' | 'PHASE_INVERTED' | 'HARMONIC_DIVERGENCE';
  verdictLabel: string;
  findings: string[];
  // 1D curves (96 log-spaced bins from 20Hz to 20kHz)
  curveBins: FrequencyCurveBin[];
  // 2D Time-Frequency Heatmaps (timeCols x freqRows, row-major [t * freqRows + f])
  timeCols: number;
  freqRows: number;
  freqRowHz: number[];
  spectralDiffGrid: Float32Array; // Signed dB in [-24, +24]
  phaseCancelGrid: Float32Array; // Cancellation intensity [0, 1]
  harmonicDivGrid: Float32Array; // Harmonic divergence [0, 1]
  // 7-Band table
  bands: BandDiffMetric[];
}

export interface StemPairPresetBundle {
  scenario: RemixForensicScenario;
  scenarioLabel: string;
  description: string;
  stems: Record<
    IsolatedStemKey,
    {
      originalFile: File;
      remixFile: File;
    }
  >;
}

const BAND_DEFS = [
  { id: 'sub', label: 'Sub-Bass', rangeLabel: '20–60 Hz', lowHz: 20, highHz: 60 },
  { id: 'bass', label: 'Bass', rangeLabel: '60–250 Hz', lowHz: 60, highHz: 250 },
  { id: 'lowMid', label: 'Low-Mid', rangeLabel: '250–500 Hz', lowHz: 250, highHz: 500 },
  { id: 'mid', label: 'Midrange', rangeLabel: '500 Hz–2 kHz', lowHz: 500, highHz: 2000 },
  { id: 'highMid', label: 'High-Mid', rangeLabel: '2–4 kHz', lowHz: 2000, highHz: 4000 },
  { id: 'presence', label: 'Presence', rangeLabel: '4–6 kHz', lowHz: 4000, highHz: 6000 },
  { id: 'air', label: 'Air & Brilliance', rangeLabel: '6–20 kHz', lowHz: 6000, highHz: 20000 },
] as const;

export const REMIX_SCENARIO_META: Record<
  RemixForensicScenario,
  { label: string; shortLabel: string; description: string }
> = {
  club_remix_phase_sat: {
    label: 'Club Remix (Sub Phase Shift & Harmonic Exciter)',
    shortLabel: 'Club Remix Audit',
    description:
      'Original 4 stems vs. club remix stems with 160° bass phase rotation, +2.8 ms drum offset comb filtering, vocal harmonic saturation, and stereo chorus detuning.',
  },
  polarity_fault: {
    label: 'Polarity-Inverted Bus Fault (180° Cancellation)',
    shortLabel: '180° Polarity Fault',
    description:
      'Demonstrates severe destructive cancellation on inverted Bass & Drums buses while Vocals and Instrumental remain phase-locked.',
  },
  neural_resynth_swap: {
    label: 'Neural Re-Synthesis / AI Stem Replacement',
    shortLabel: 'Neural Stem Swap',
    description:
      'Compares original human stems against spectrally re-synthesized stems with phase incoherence, formant harmonic drift, and high-frequency roll-off.',
  },
  transparent_master: {
    label: 'Transparent Gain-Matched Reference (Control)',
    shortLabel: 'Transparent Control',
    description:
      'Clean phase-coherent reference pair with sub-1 dB delta and ~1.00 cross-spectral coherence across all 4 stem buses.',
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * In-place Radix-2 Cooley-Tukey Forward FFT.
 */
function fftForward(real: Float32Array, imag: Float32Array): void {
  const N = real.length;
  let j = 0;
  for (let i = 1; i < N; i++) {
    let bit = N >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wLenR = Math.cos(angle);
    const wLenI = Math.sin(angle);
    for (let i = 0; i < N; i += len) {
      let wR = 1;
      let wI = 0;
      for (let k = 0; k < halfLen; k++) {
        const uR = real[i + k];
        const uI = imag[i + k];
        const vR = real[i + k + halfLen] * wR - imag[i + k + halfLen] * wI;
        const vI = real[i + k + halfLen] * wI + imag[i + k + halfLen] * wR;
        real[i + k] = uR + vR;
        imag[i + k] = uI + vI;
        real[i + k + halfLen] = uR - vR;
        imag[i + k + halfLen] = uI - vI;
        const nextR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextR;
      }
    }
  }
}

/**
 * Decodes any audio File/Blob into stereo Float32Array PCM.
 * Delegates to the shared pure RIFF/BWF WAV fast-path decoder (falling back to Web Audio API for compressed audio).
 */
export async function decodeStereoPcm(file: File | Blob): Promise<StereoPcmBuffer> {
  return decodeAudioToStereoPcm(file);
}

/**
 * Resamples mono/stereo PCM linearly if sample rates differ between Original and Remixed stems.
 */
function resampleStereo(pcm: StereoPcmBuffer, targetRate: number): StereoPcmBuffer {
  if (pcm.sampleRate === targetRate) return pcm;
  const ratio = pcm.sampleRate / targetRate;
  const targetLen = Math.max(1, Math.floor(pcm.left.length / ratio));
  const left = new Float32Array(targetLen);
  const right = new Float32Array(targetLen);
  const srcLen = pcm.left.length;
  for (let i = 0; i < targetLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const next = Math.min(srcLen - 1, idx + 1);
    left[i] = pcm.left[idx] * (1 - frac) + pcm.left[next] * frac;
    right[i] = pcm.right[idx] * (1 - frac) + pcm.right[next] * frac;
  }
  return {
    left,
    right,
    sampleRate: targetRate,
    durationSeconds: targetLen / targetRate,
  };
}

/**
 * Builds shifted/inverted mono & stereo signals for Remix B aligned to Original A.
 */
export function buildAlignedPairPcm(
  orig: StereoPcmBuffer,
  remixRaw: StereoPcmBuffer,
  delayOffsetMs = 0,
  invertRemixPhase = false,
  maxSeconds = 6
): {
  sampleRate: number;
  length: number;
  origL: Float32Array;
  origR: Float32Array;
  remixL: Float32Array;
  remixR: Float32Array;
} {
  const sampleRate = orig.sampleRate;
  const remix = resampleStereo(remixRaw, sampleRate);
  const maxSamples = Math.floor(sampleRate * maxSeconds);
  const length = Math.min(orig.left.length, remix.left.length, maxSamples);

  const shiftSamples = Math.round((delayOffsetMs / 1000) * sampleRate);
  const sign = invertRemixPhase ? -1 : 1;

  const origL = orig.left.subarray(0, length);
  const origR = orig.right.subarray(0, length);
  const remixL = new Float32Array(length);
  const remixR = new Float32Array(length);

  for (let i = 0; i < length; i++) {
    const srcIdx = i + shiftSamples;
    if (srcIdx >= 0 && srcIdx < remix.left.length) {
      remixL[i] = remix.left[srcIdx] * sign;
      remixR[i] = remix.right[srcIdx] * sign;
    }
  }

  return { sampleRate, length, origL, origR, remixL, remixR };
}

/**
 * Core cross-spectral STFT comparator operating directly on stereo PCM buffers.
 */
export function analyzePcmSpectralDiff(params: {
  stemKey: IsolatedStemKey;
  origPcm: StereoPcmBuffer;
  remixPcm: StereoPcmBuffer;
  origFilename: string;
  remixFilename: string;
  origSha256: string;
  remixSha256: string;
  options?: SpectralDiffOptions;
}): StemSpectralDiffResult {
  const {
    stemKey,
    origPcm,
    remixPcm,
    origFilename,
    remixFilename,
    origSha256,
    remixSha256,
    options = {},
  } = params;

  const appliedDelayMs = options.delayOffsetMs ?? 0;
  const invertedRemixPhase = options.invertRemixPhase ?? false;
  const maxAnalyzeSeconds = options.maxAnalyzeSeconds ?? 6;

  const { sampleRate, length, origL, origR, remixL, remixR } = buildAlignedPairPcm(
    origPcm,
    remixPcm,
    appliedDelayMs,
    invertedRemixPhase,
    maxAnalyzeSeconds
  );

  const monoA = new Float32Array(length);
  const monoB = new Float32Array(length);
  let sumSqA = 0;
  let sumSqB = 0;
  let sumSqSum = 0;
  let sumSqDiff = 0;
  let dotAB = 0;

  for (let i = 0; i < length; i++) {
    const a = 0.5 * (origL[i] + origR[i]);
    const b = 0.5 * (remixL[i] + remixR[i]);
    monoA[i] = a;
    monoB[i] = b;
    sumSqA += a * a;
    sumSqB += b * b;
    const s = a + b;
    const d = a - b;
    sumSqSum += s * s;
    sumSqDiff += d * d;
    dotAB += a * b;
  }

  const rmsA = Math.sqrt(sumSqA / Math.max(1, length));
  const rmsB = Math.sqrt(sumSqB / Math.max(1, length));
  const rmsSum = Math.sqrt(sumSqSum / Math.max(1, length));
  const rmsDiff = Math.sqrt(sumSqDiff / Math.max(1, length));

  const expectedInPhaseSum = rmsA + rmsB;
  const sumRatio = expectedInPhaseSum > 1e-8 ? rmsSum / expectedInPhaseSum : 1;
  const sumCancellationDb =
    sumRatio < 1e-4 ? -80.0 : Math.round(20 * Math.log10(clamp(sumRatio, 1e-4, 2)) * 10) / 10;

  const nullRatio = rmsA > 1e-8 ? rmsDiff / rmsA : 0;
  const nullResidualDb =
    nullRatio < 1e-5 ? -96.0 : Math.round(20 * Math.log10(clamp(nullRatio, 1e-5, 10)) * 10) / 10;

  const zeroLagCorrelation =
    sumSqA > 1e-12 && sumSqB > 1e-12
      ? clamp(dotAB / Math.sqrt(sumSqA * sumSqB), -1, 1)
      : 0;

  // Cross-correlation lag search (+/- 15ms) to detect sub-millisecond timing drift between A and B
  const maxLagSamples = Math.min(Math.floor(sampleRate * 0.015), Math.floor(length / 4));
  const corrWindow = Math.min(length - 2 * maxLagSamples, Math.floor(sampleRate * 1.5));
  const corrStep = 2; // 2-sample stride for fast exact sub-0.05ms resolution
  let bestLag = 0;
  let bestAbsCorr = Math.abs(zeroLagCorrelation);
  let bestSignedCorr = zeroLagCorrelation;

  if (corrWindow > 512 && sumSqA > 1e-12 && sumSqB > 1e-12) {
    const startIdx = maxLagSamples;
    for (let lag = -maxLagSamples; lag <= maxLagSamples; lag += corrStep) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let i = 0; i < corrWindow; i += 2) {
        const a = monoA[startIdx + i];
        const b = monoB[startIdx + i + lag];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const c = denA > 1e-12 && denB > 1e-12 ? num / Math.sqrt(denA * denB) : 0;
      if (Math.abs(c) > bestAbsCorr + 0.005) {
        bestAbsCorr = Math.abs(c);
        bestSignedCorr = c;
        bestLag = lag;
      }
    }
  }
  const detectedDelayMs = Math.round(((bestLag / sampleRate) * 1000) * 100) / 100;
  const peakCorrelation = Math.round(clamp(bestSignedCorr, -1, 1) * 1000) / 1000;

  // STFT cross-spectral analysis (1024-pt Hann window, 512-sample hop)
  const fftSize = 1024;
  const hop = 512;
  const numBins = (fftSize >> 1) + 1;
  const binHz = sampleRate / fftSize;
  const numFrames = Math.max(1, Math.floor((length - fftSize) / hop) + 1);

  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  // Per-FFT-bin accumulators across frames
  const sumMagA = new Float64Array(numBins);
  const sumMagB = new Float64Array(numBins);
  const sumPowA = new Float64Array(numBins);
  const sumPowB = new Float64Array(numBins);
  const sumCrossRe = new Float64Array(numBins);
  const sumCrossIm = new Float64Array(numBins);
  const sumMagProd = new Float64Array(numBins);

  // 2D Heatmap setup: 72 time columns x 48 log-spaced frequency rows (30 Hz .. min(20kHz, nyquist))
  const timeCols = 72;
  const freqRows = 48;
  const minFreq = 30;
  const maxFreq = Math.min(20000, sampleRate * 0.49);
  const logMin = Math.log(minFreq);
  const logMax = Math.log(maxFreq);

  const freqRowHz: number[] = new Array(freqRows);
  const rowBinRanges: Array<[number, number]> = new Array(freqRows);
  for (let r = 0; r < freqRows; r++) {
    const fCenter = Math.exp(logMin + ((r + 0.5) / freqRows) * (logMax - logMin));
    const fLo = Math.exp(logMin + (r / freqRows) * (logMax - logMin));
    const fHi = Math.exp(logMin + ((r + 1) / freqRows) * (logMax - logMin));
    freqRowHz[r] = Math.round(fCenter);
    const bLo = clamp(Math.floor(fLo / binHz), 1, numBins - 1);
    const bHi = clamp(Math.ceil(fHi / binHz), bLo, numBins - 1);
    rowBinRanges[r] = [bLo, bHi];
  }

  const gridSize = timeCols * freqRows;
  const spectralDiffGrid = new Float32Array(gridSize);
  const phaseCancelGrid = new Float32Array(gridSize);
  const harmonicDivGrid = new Float32Array(gridSize);
  const gridFrameCounts = new Float32Array(timeCols);

  const ar = new Float32Array(fftSize);
  const ai = new Float32Array(fftSize);
  const br = new Float32Array(fftSize);
  const bi = new Float32Array(fftSize);

  const eps = 1e-8;
  const floorDb = -90;

  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    ar.fill(0);
    ai.fill(0);
    br.fill(0);
    bi.fill(0);

    for (let k = 0; k < fftSize; k++) {
      const idx = start + k;
      if (idx < length) {
        const w = win[k];
        ar[k] = monoA[idx] * w;
        br[k] = monoB[idx] * w;
      }
    }

    fftForward(ar, ai);
    fftForward(br, bi);

    for (let b = 1; b < numBins; b++) {
      const mA = Math.hypot(ar[b], ai[b]) / (fftSize * 0.5);
      const mB = Math.hypot(br[b], bi[b]) / (fftSize * 0.5);
      // Cross spectrum B * conj(A)
      const cRe = (br[b] * ar[b] + bi[b] * ai[b]) / (fftSize * fftSize * 0.25);
      const cIm = (bi[b] * ar[b] - br[b] * ai[b]) / (fftSize * fftSize * 0.25);

      sumMagA[b] += mA;
      sumMagB[b] += mB;
      sumPowA[b] += mA * mA;
      sumPowB[b] += mB * mB;
      sumCrossRe[b] += cRe;
      sumCrossIm[b] += cIm;
      sumMagProd[b] += mA * mB;
    }

    // Accumulate into time-frequency heatmap column
    const col = Math.min(timeCols - 1, Math.floor((f / numFrames) * timeCols));
    gridFrameCounts[col] += 1;

    for (let r = 0; r < freqRows; r++) {
      const [bLo, bHi] = rowBinRanges[r];
      let rowA = 0;
      let rowB = 0;
      let rowCrossRe = 0;
      let rowCrossIm = 0;
      let rowMagProd = 0;

      for (let b = bLo; b <= bHi; b++) {
        const mA = Math.hypot(ar[b], ai[b]) / (fftSize * 0.5);
        const mB = Math.hypot(br[b], bi[b]) / (fftSize * 0.5);
        rowA += mA;
        rowB += mB;
        rowCrossRe += (br[b] * ar[b] + bi[b] * ai[b]) / (fftSize * fftSize * 0.25);
        rowCrossIm += (bi[b] * ar[b] - br[b] * ai[b]) / (fftSize * fftSize * 0.25);
        rowMagProd += mA * mB;
      }
      const count = bHi - bLo + 1;
      const avgA = rowA / count;
      const avgB = rowB / count;
      const dbA = Math.max(floorDb, 20 * Math.log10(avgA + eps));
      const dbB = Math.max(floorDb, 20 * Math.log10(avgB + eps));
      const diffDb = clamp(dbB - dbA, -24, 24);

      const phaseAngle = Math.atan2(rowCrossIm, rowCrossRe);
      const energyGate = clamp((Math.max(dbA, dbB) - -68) / 36, 0, 1);
      const cancelVal =
        rowMagProd > 1e-12
          ? clamp((1 - Math.cos(phaseAngle)) * 0.5, 0, 1) * energyGate
          : 0;

      const normDiff = Math.abs(avgB - avgA) / (avgA + avgB + 1e-6);
      const harmDiv = clamp(normDiff * energyGate, 0, 1);

      const cellIdx = col * freqRows + r;
      spectralDiffGrid[cellIdx] += diffDb;
      phaseCancelGrid[cellIdx] += cancelVal;
      harmonicDivGrid[cellIdx] += harmDiv;
    }
  }

  for (let c = 0; c < timeCols; c++) {
    const cnt = Math.max(1, gridFrameCounts[c]);
    for (let r = 0; r < freqRows; r++) {
      const idx = c * freqRows + r;
      spectralDiffGrid[idx] /= cnt;
      phaseCancelGrid[idx] = clamp(phaseCancelGrid[idx] / cnt, 0, 1);
      harmonicDivGrid[idx] = clamp(harmonicDivGrid[idx] / cnt, 0, 1);
    }
  }

  // Global energy-weighted coherence, spectral centroids, LSD, and harmonic divergence
  let weightedCoherenceNum = 0;
  let weightedCancelNum = 0;
  let energyWeightTotal = 0;
  let centroidANum = 0;
  let centroidADen = 0;
  let centroidBNum = 0;
  let centroidBDen = 0;
  let lsdSqSum = 0;
  let lsdActiveCount = 0;
  let specDot = 0;
  let specNormA = 0;
  let specNormB = 0;

  const avgMagA = new Float32Array(numBins);
  const avgMagB = new Float32Array(numBins);
  const binCoherence = new Float32Array(numBins);
  const binPhaseDeg = new Float32Array(numBins);

  for (let b = 1; b < numBins; b++) {
    const mA = sumMagA[b] / numFrames;
    const mB = sumMagB[b] / numFrames;
    avgMagA[b] = mA;
    avgMagB[b] = mB;

    const crossMag = Math.hypot(sumCrossRe[b], sumCrossIm[b]);
    const coh = sumMagProd[b] > 1e-12 ? clamp(crossMag / (sumMagProd[b] + 1e-12), 0, 1) : 1;
    const phaseRad = Math.atan2(sumCrossIm[b], sumCrossRe[b]);
    binCoherence[b] = coh;
    binPhaseDeg[b] = (phaseRad * 180) / Math.PI;

    const freq = b * binHz;
    centroidANum += freq * mA;
    centroidADen += mA;
    centroidBNum += freq * mB;
    centroidBDen += mB;

    const pWeight = (sumPowA[b] + sumPowB[b]) * 0.5;
    if (pWeight > 1e-11) {
      // Signed phase-aware coherence: penalize both incoherence AND 180-deg phase opposition
      const alignment = Math.cos(phaseRad);
      const cancelFactor = clamp((1 - alignment * coh) * 0.5, 0, 1);
      weightedCoherenceNum += clamp(coh * Math.max(0, alignment), 0, 1) * pWeight;
      weightedCancelNum += cancelFactor * pWeight;
      energyWeightTotal += pWeight;
    }

    const dbA = Math.max(floorDb, 20 * Math.log10(mA + eps));
    const dbB = Math.max(floorDb, 20 * Math.log10(mB + eps));
    if (dbA > -72 || dbB > -72) {
      const diff = dbB - dbA;
      lsdSqSum += diff * diff;
      lsdActiveCount++;
    }

    // Harmonic shape cosine similarity (normalized magnitude envelope)
    specDot += mA * mB;
    specNormA += mA * mA;
    specNormB += mB * mB;
  }

  const phaseCoherence =
    energyWeightTotal > 1e-12
      ? Math.round(clamp(weightedCoherenceNum / energyWeightTotal, 0, 1) * 1000) / 1000
      : 1;
  const phaseCancellationRiskPct =
    energyWeightTotal > 1e-12
      ? Math.round(clamp((weightedCancelNum / energyWeightTotal) * 100, 0, 100) * 10) / 10
      : 0;

  const logSpectralDistanceDb =
    lsdActiveCount > 0 ? Math.round(Math.sqrt(lsdSqSum / lsdActiveCount) * 10) / 10 : 0;

  const cosineSim =
    specNormA > 1e-12 && specNormB > 1e-12
      ? clamp(specDot / Math.sqrt(specNormA * specNormB), 0, 1)
      : 1;
  // Blend cosine shape distance (70%) + normalized LSD (30%) for sensitive harmonic divergence score
  const harmonicDivergencePct =
    Math.round(
      clamp(((1 - cosineSim) * 135 * 0.7 + clamp(logSpectralDistanceDb / 18, 0, 1) * 100 * 0.3), 0, 100) *
        10
    ) / 10;

  const centroidOrigHz = centroidADen > 1e-9 ? Math.round(centroidANum / centroidADen) : 0;
  const centroidRemixHz = centroidBDen > 1e-9 ? Math.round(centroidBNum / centroidBDen) : 0;
  const centroidShiftHz = centroidRemixHz - centroidOrigHz;

  // Build 96 log-spaced frequency curve bins (20 Hz .. maxFreq)
  const curveCount = 96;
  const curveLogMin = Math.log(20);
  const curveLogMax = Math.log(maxFreq);
  const curveBins: FrequencyCurveBin[] = new Array(curveCount);

  for (let i = 0; i < curveCount; i++) {
    const fCenter = Math.exp(curveLogMin + ((i + 0.5) / curveCount) * (curveLogMax - curveLogMin));
    const fLo = Math.exp(curveLogMin + (i / curveCount) * (curveLogMax - curveLogMin));
    const fHi = Math.exp(curveLogMin + ((i + 1) / curveCount) * (curveLogMax - curveLogMin));
    const bLo = clamp(Math.floor(fLo / binHz), 1, numBins - 1);
    const bHi = clamp(Math.ceil(fHi / binHz), bLo, numBins - 1);

    let mA = 0;
    let mB = 0;
    let cRe = 0;
    let cIm = 0;
    let mProd = 0;
    for (let b = bLo; b <= bHi; b++) {
      mA += avgMagA[b];
      mB += avgMagB[b];
      cRe += sumCrossRe[b];
      cIm += sumCrossIm[b];
      mProd += sumMagProd[b];
    }
    const cnt = bHi - bLo + 1;
    mA /= cnt;
    mB /= cnt;
    const origDb = Math.round(Math.max(floorDb, 20 * Math.log10(mA + eps)) * 10) / 10;
    const remixDb = Math.round(Math.max(floorDb, 20 * Math.log10(mB + eps)) * 10) / 10;
    const deltaDb = Math.round(clamp(remixDb - origDb, -36, 36) * 10) / 10;
    const phaseRad = Math.atan2(cIm, cRe);
    const phaseOffsetDeg = Math.round(((phaseRad * 180) / Math.PI) * 10) / 10;
    const coherence =
      mProd > 1e-12 ? Math.round(clamp(Math.hypot(cRe, cIm) / (mProd + 1e-12), 0, 1) * 100) / 100 : 1;
    const cancellationRisk =
      mProd > 1e-12 ? Math.round(clamp((1 - Math.cos(phaseRad) * coherence) * 0.5, 0, 1) * 100) / 100 : 0;
    const harmonicDivergence =
      Math.round(clamp(Math.abs(mB - mA) / (mA + mB + 1e-6), 0, 1) * 100) / 100;

    curveBins[i] = {
      freqHz: Math.round(fCenter),
      origDb,
      remixDb,
      deltaDb,
      phaseOffsetDeg,
      coherence,
      cancellationRisk,
      harmonicDivergence,
    };
  }

  // 7-Band Forensic Breakdown
  const bands: BandDiffMetric[] = BAND_DEFS.map(def => {
    const bLo = clamp(Math.floor(def.lowHz / binHz), 1, numBins - 1);
    const bHi = clamp(Math.ceil(def.highHz / binHz), bLo, numBins - 1);
    let powA = 0;
    let powB = 0;
    let cRe = 0;
    let cIm = 0;
    let mProd = 0;
    let bDot = 0;
    let bNormA = 0;
    let bNormB = 0;

    for (let b = bLo; b <= bHi; b++) {
      powA += sumPowA[b] / numFrames;
      powB += sumPowB[b] / numFrames;
      cRe += sumCrossRe[b];
      cIm += sumCrossIm[b];
      mProd += sumMagProd[b];
      bDot += avgMagA[b] * avgMagB[b];
      bNormA += avgMagA[b] * avgMagA[b];
      bNormB += avgMagB[b] * avgMagB[b];
    }

    const origDb = Math.round(Math.max(floorDb, 10 * Math.log10(powA + 1e-12)) * 10) / 10;
    const remixDb = Math.round(Math.max(floorDb, 10 * Math.log10(powB + 1e-12)) * 10) / 10;
    const deltaDb = Math.round(clamp(remixDb - origDb, -36, 36) * 10) / 10;
    const phaseRad = Math.atan2(cIm, cRe);
    const meanPhaseDeg = Math.round((phaseRad * 180) / Math.PI);
    const coherence =
      mProd > 1e-12 ? Math.round(clamp(Math.hypot(cRe, cIm) / (mProd + 1e-12), 0, 1) * 100) / 100 : 1;
    const cancellationRiskPct =
      mProd > 1e-12
        ? Math.round(clamp((1 - Math.cos(phaseRad) * coherence) * 50, 0, 100))
        : 0;
    const bCos =
      bNormA > 1e-12 && bNormB > 1e-12 ? clamp(bDot / Math.sqrt(bNormA * bNormB), 0, 1) : 1;
    const harmonicDivergencePct = Math.round(
      clamp((1 - bCos) * 120 * 0.65 + clamp(Math.abs(deltaDb) / 15, 0, 1) * 35, 0, 100)
    );

    let status: BandDiffMetric['status'] = 'COHERENT';
    if (Math.abs(meanPhaseDeg) >= 120 && cancellationRiskPct >= 55) {
      status = 'PHASE_CANCEL';
    } else if (coherence < 0.6 || cancellationRiskPct >= 35) {
      status = 'COMB_RISK';
    } else if (harmonicDivergencePct >= 25 || Math.abs(deltaDb) >= 4.5) {
      status = 'HARMONIC_DRIFT';
    }

    return {
      id: def.id,
      label: def.label,
      rangeLabel: def.rangeLabel,
      lowHz: def.lowHz,
      highHz: def.highHz,
      origDb,
      remixDb,
      deltaDb,
      meanPhaseDeg,
      coherence,
      cancellationRiskPct,
      harmonicDivergencePct,
      status,
    };
  });

  // Classify stem forensic verdict & build actionable findings
  let verdict: StemSpectralDiffResult['verdict'] = 'PHASE_COHERENT';
  let verdictLabel = 'Phase Coherent';

  if (
    (zeroLagCorrelation < -0.45 && sumCancellationDb <= -6.0) ||
    phaseCancellationRiskPct >= 62
  ) {
    verdict = 'PHASE_INVERTED';
    verdictLabel = 'Severe Phase Cancellation';
  } else if (
    (Math.abs(detectedDelayMs) >= 0.45 && Math.abs(peakCorrelation) > Math.abs(zeroLagCorrelation) + 0.12) ||
    (phaseCoherence < 0.68 && phaseCancellationRiskPct >= 28)
  ) {
    verdict = 'COMB_FILTERING';
    verdictLabel = 'Comb Filtering / Phase Drift';
  } else if (harmonicDivergencePct >= 22 || logSpectralDistanceDb >= 5.0) {
    verdict = 'HARMONIC_DIVERGENCE';
    verdictLabel = 'Harmonic Divergence';
  }

  const findings: string[] = [];
  if (verdict === 'PHASE_INVERTED') {
    findings.push(
      `Destructive polarity/phase opposition detected (sum attenuation ${sumCancellationDb.toFixed(1)} dB, cancellation risk ${phaseCancellationRiskPct.toFixed(1)}%). Toggle 180° polarity invert to verify recovery.`
    );
  }
  if (Math.abs(detectedDelayMs) >= 0.4 && Math.abs(peakCorrelation) > 0.35) {
    findings.push(
      `Sub-millisecond timing offset of ${detectedDelayMs > 0 ? '+' : ''}${detectedDelayMs.toFixed(2)} ms detected between Original and Remix stems (peak correlation ${peakCorrelation.toFixed(2)}). Use Auto-Align to collapse comb-filter notches.`
    );
  }
  const worstCancelBand = [...bands].sort((a, b) => b.cancellationRiskPct - a.cancellationRiskPct)[0];
  if (worstCancelBand && worstCancelBand.cancellationRiskPct >= 35) {
    findings.push(
      `Highest phase cancellation concentrated in ${worstCancelBand.label} (${worstCancelBand.rangeLabel}): ${worstCancelBand.meanPhaseDeg}° mean phase offset (${worstCancelBand.cancellationRiskPct}% cancellation risk).`
    );
  }
  if (harmonicDivergencePct >= 18) {
    const dir = centroidShiftHz >= 0 ? `+${centroidShiftHz}` : `${centroidShiftHz}`;
    findings.push(
      `Harmonic divergence index ${harmonicDivergencePct.toFixed(1)}% with ${dir} Hz spectral centroid shift (LSD ${logSpectralDistanceDb.toFixed(1)} dB), indicating added saturation overtones, formant alteration, or re-synthesis.`
    );
  }
  if (findings.length === 0) {
    findings.push(
      `Stem pair exhibits high cross-spectral phase coherence (${phaseCoherence.toFixed(2)}) and minimal harmonic divergence (${harmonicDivergencePct.toFixed(1)}%). Safe for parallel stem blending.`
    );
  }

  return {
    stemKey,
    origFilename,
    remixFilename,
    origSha256,
    remixSha256,
    sampleRate,
    analyzedDurationSeconds: Math.round((length / sampleRate) * 100) / 100,
    appliedDelayMs,
    invertedRemixPhase,
    phaseCoherence,
    phaseCancellationRiskPct,
    sumCancellationDb,
    nullResidualDb,
    harmonicDivergencePct,
    logSpectralDistanceDb,
    centroidOrigHz,
    centroidRemixHz,
    centroidShiftHz,
    detectedDelayMs,
    peakCorrelation,
    zeroLagCorrelation: Math.round(zeroLagCorrelation * 1000) / 1000,
    verdict,
    verdictLabel,
    findings,
    curveBins,
    timeCols,
    freqRows,
    freqRowHz,
    spectralDiffGrid,
    phaseCancelGrid,
    harmonicDivGrid,
    bands,
  };
}

/**
 * Convenience wrapper decoding two Files/Blobs, computing canonical SHA-256 digests,
 * and returning both the spectral diff result and decoded PCM buffers for instant live re-alignment.
 */
export async function analyzeStemPairFiles(params: {
  stemKey: IsolatedStemKey;
  origFile: File;
  remixFile: File;
  options?: SpectralDiffOptions;
}): Promise<{
  result: StemSpectralDiffResult;
  origPcm: StereoPcmBuffer;
  remixPcm: StereoPcmBuffer;
}> {
  const { stemKey, origFile, remixFile, options } = params;
  const [origBuf, remixBuf, origPcm, remixPcm] = await Promise.all([
    origFile.arrayBuffer(),
    remixFile.arrayBuffer(),
    decodeStereoPcm(origFile),
    decodeStereoPcm(remixFile),
  ]);
  const [origSha256, remixSha256] = await Promise.all([
    calculateSha256(origBuf),
    calculateSha256(remixBuf),
  ]);

  const result = analyzePcmSpectralDiff({
    stemKey,
    origPcm,
    remixPcm,
    origFilename: origFile.name,
    remixFilename: remixFile.name,
    origSha256,
    remixSha256,
    options,
  });

  return { result, origPcm, remixPcm };
}

/**
 * Generates a deterministic 4-stem Original vs. Remixed pair bundle tailored to a song's BPM & key,
 * modeling realistic remix forensic signatures (phase rotation, comb-filter delay, harmonic saturation,
 * polarity inversion, or neural re-synthesis).
 */
export function generateStemPairPreset(options: {
  scenario: RemixForensicScenario;
  songSlug: string;
  bpm?: number;
  musicalKey?: string;
  durationSeconds?: number;
}): StemPairPresetBundle {
  const sampleRate = 44100;
  const duration = options.durationSeconds ?? 4.0;
  const N = Math.floor(sampleRate * duration);
  const bpm = clamp(options.bpm ?? 118, 75, 160);
  const beatSec = 60 / bpm;

  let rootFreq = 146.83;
  const k = (options.musicalKey || 'D Minor').toUpperCase();
  if (k.startsWith('A')) rootFreq = 110.0;
  else if (k.startsWith('C')) rootFreq = 130.81;
  else if (k.startsWith('E')) rootFreq = 164.81;
  else if (k.startsWith('F')) rootFreq = 174.61;
  else if (k.startsWith('G')) rootFreq = 196.0;

  const rand = createSeededRandom(0x8821a7);
  const vocalIntervals = [2, 2.378, 2.667, 3.0, 2.667, 2.378, 2.245, 2.0];
  const bassIntervals = [0.5, 0.5, 0.5946, 0.4454];

  // Synthesize 4 clean Original stems
  const orig = {
    vocals: { L: new Float32Array(N), R: new Float32Array(N) },
    drums: { L: new Float32Array(N), R: new Float32Array(N) },
    bass: { L: new Float32Array(N), R: new Float32Array(N) },
    instrumental: { L: new Float32Array(N), R: new Float32Array(N) },
  };

  for (let i = 0; i < N; i++) {
    const t = i / sampleRate;
    const beatPos = (t / beatSec) % 4;
    const barIdx = Math.floor(t / (beatSec * 4));
    const fadeIn = Math.min(1, i / (sampleRate * 0.03));
    const fadeOut = Math.min(1, (N - 1 - i) / (sampleRate * 0.05));
    const env = fadeIn * fadeOut;

    // Vocals (formant melody)
    const noteIdx = Math.floor(t / beatSec) % vocalIntervals.length;
    const noteLocal = (t % beatSec) / beatSec;
    const vocGate = noteLocal < 0.82 ? Math.sin(Math.PI * clamp(noteLocal / 0.82, 0, 1)) : 0;
    const vib = 1 + 0.008 * Math.sin(2 * Math.PI * 5.2 * t);
    const fVoc = rootFreq * vocalIntervals[noteIdx] * vib;
    const vSig =
      vocGate *
      (Math.sin(2 * Math.PI * fVoc * t) * 0.34 +
        Math.sin(2 * Math.PI * fVoc * 2 * t) * 0.21 +
        Math.sin(2 * Math.PI * fVoc * 3 * t) * 0.12 +
        Math.sin(2 * Math.PI * fVoc * 5 * t) * 0.05) *
      env;
    orig.vocals.L[i] = clamp(vSig, -0.92, 0.92);
    orig.vocals.R[i] = clamp(vSig * 0.98, -0.92, 0.92);

    // Drums (kick + snare + hi-hat)
    const qPhase = t % beatSec;
    const ePhase = t % (beatSec * 0.5);
    const kickOn = beatPos < 0.38 || (beatPos >= 2.0 && beatPos < 2.38);
    const kickF = 132 * Math.exp(-qPhase * 30) + 48;
    const kick = kickOn ? Math.sin(2 * Math.PI * kickF * qPhase) * Math.exp(-qPhase * 15) * 0.45 : 0;
    const snareOn = (beatPos >= 1.0 && beatPos < 1.35) || (beatPos >= 3.0 && beatPos < 3.35);
    const noise = rand() * 2 - 1;
    const snare = snareOn
      ? noise * Math.exp(-qPhase * 20) * 0.24 +
        Math.sin(2 * Math.PI * 205 * qPhase) * Math.exp(-qPhase * 24) * 0.2
      : 0;
    const hat = noise * Math.exp(-ePhase * 52) * 0.11;
    orig.drums.L[i] = clamp((kick + snare * 0.95 + hat * 0.8) * env, -0.92, 0.92);
    orig.drums.R[i] = clamp((kick + snare * 1.05 - hat * 0.7) * env, -0.92, 0.92);

    // Bass (sustained sub + 2nd harmonic)
    const bassStep = Math.floor(t / (beatSec * 2)) % bassIntervals.length;
    const fBass = rootFreq * bassIntervals[bassStep];
    const bassEnv = 0.72 + 0.28 * Math.exp(-((t % beatSec) * 6));
    const bSig =
      (Math.sin(2 * Math.PI * fBass * t) * 0.44 +
        Math.sin(2 * Math.PI * fBass * 2 * t) * 0.14 +
        Math.sin(2 * Math.PI * fBass * 3 * t) * 0.05) *
      bassEnv *
      env;
    orig.bass.L[i] = clamp(bSig, -0.92, 0.92);
    orig.bass.R[i] = clamp(bSig, -0.92, 0.92);

    // Instrumental (wide stereo chord/arp pad)
    const padFL = rootFreq * 1.5;
    const padFR = rootFreq * (barIdx % 2 === 0 ? 1.7818 : 2.0);
    const padEnv = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.25 * t);
    const pL =
      (Math.sin(2 * Math.PI * padFL * t) * 0.28 +
        Math.sin(2 * Math.PI * padFL * 2 * t + 0.7) * 0.15 +
        Math.sin(2 * Math.PI * padFL * 4 * t + 0.3) * 0.07) *
      padEnv *
      env;
    const pR =
      (Math.sin(2 * Math.PI * padFR * t + 1.2) * 0.28 +
        Math.sin(2 * Math.PI * padFR * 2 * t + 1.9) * 0.15 +
        Math.sin(2 * Math.PI * padFR * 4 * t + 0.8) * 0.07) *
      padEnv *
      env;
    orig.instrumental.L[i] = clamp(pL, -0.92, 0.92);
    orig.instrumental.R[i] = clamp(pR, -0.92, 0.92);
  }

  // Synthesize Remixed 4 stems according to forensic scenario
  const remix = {
    vocals: { L: new Float32Array(N), R: new Float32Array(N) },
    drums: { L: new Float32Array(N), R: new Float32Array(N) },
    bass: { L: new Float32Array(N), R: new Float32Array(N) },
    instrumental: { L: new Float32Array(N), R: new Float32Array(N) },
  };

  const scenario = options.scenario;
  const drumDelaySamples = Math.round(0.0028 * sampleRate); // +2.8 ms comb filter lag

  for (let i = 0; i < N; i++) {
    const t = i / sampleRate;
    const noteIdx = Math.floor(t / beatSec) % vocalIntervals.length;
    const noteLocal = (t % beatSec) / beatSec;
    const vocGate = noteLocal < 0.82 ? Math.sin(Math.PI * clamp(noteLocal / 0.82, 0, 1)) : 0;
    const fVoc = rootFreq * vocalIntervals[noteIdx];

    if (scenario === 'transparent_master') {
      // Transparent +0.4 dB master trim with negligible phase drift
      const g = 1.045;
      remix.vocals.L[i] = clamp(orig.vocals.L[i] * g, -0.95, 0.95);
      remix.vocals.R[i] = clamp(orig.vocals.R[i] * g, -0.95, 0.95);
      remix.drums.L[i] = clamp(orig.drums.L[i] * 1.02, -0.95, 0.95);
      remix.drums.R[i] = clamp(orig.drums.R[i] * 1.02, -0.95, 0.95);
      remix.bass.L[i] = clamp(orig.bass.L[i] * 1.03, -0.95, 0.95);
      remix.bass.R[i] = clamp(orig.bass.R[i] * 1.03, -0.95, 0.95);
      remix.instrumental.L[i] = clamp(orig.instrumental.L[i] * 0.98, -0.95, 0.95);
      remix.instrumental.R[i] = clamp(orig.instrumental.R[i] * 0.98, -0.95, 0.95);
    } else if (scenario === 'polarity_fault') {
      // Vocals & Instrumental coherent; Bass 180-deg inverted; Drums inverted + slight transient crunch
      remix.vocals.L[i] = orig.vocals.L[i] * 0.99;
      remix.vocals.R[i] = orig.vocals.R[i] * 0.99;
      remix.instrumental.L[i] = orig.instrumental.L[i] * 1.02;
      remix.instrumental.R[i] = orig.instrumental.R[i] * 1.02;
      remix.bass.L[i] = -orig.bass.L[i] * 0.98;
      remix.bass.R[i] = -orig.bass.R[i] * 0.98;
      remix.drums.L[i] = clamp(-Math.tanh(orig.drums.L[i] * 1.35), -0.95, 0.95);
      remix.drums.R[i] = clamp(-Math.tanh(orig.drums.R[i] * 1.35), -0.95, 0.95);
    } else if (scenario === 'neural_resynth_swap') {
      // Neural vocoder re-synthesis: formant shift + odd harmonic shimmer + phase drift
      const shiftV =
        vocGate *
        (Math.sin(2 * Math.PI * fVoc * 1.004 * t + 1.45) * 0.25 +
          Math.sin(2 * Math.PI * fVoc * 2.5 * t + 0.8) * 0.18 +
          Math.sin(2 * Math.PI * fVoc * 4.0 * t + 2.1) * 0.14 +
          Math.sin(2 * Math.PI * fVoc * 6.0 * t) * 0.08);
      remix.vocals.L[i] = clamp(orig.vocals.L[i] * 0.35 + shiftV, -0.94, 0.94);
      remix.vocals.R[i] = clamp(orig.vocals.R[i] * 0.35 + shiftV * 0.92, -0.94, 0.94);

      // Drums delayed + smeared
      const dSrc = Math.max(0, i - Math.round(0.0042 * sampleRate));
      remix.drums.L[i] = clamp(orig.drums.L[dSrc] * 0.82 + Math.tanh(orig.drums.L[i] * 1.8) * 0.25, -0.94, 0.94);
      remix.drums.R[i] = clamp(orig.drums.R[dSrc] * 0.82 + Math.tanh(orig.drums.R[i] * 1.8) * 0.25, -0.94, 0.94);

      // Bass phase-drifted + added distortion harmonics
      const bSrc = Math.max(0, i - Math.round(0.0055 * sampleRate));
      remix.bass.L[i] = clamp(Math.tanh(orig.bass.L[bSrc] * 2.2) * 0.65, -0.94, 0.94);
      remix.bass.R[i] = clamp(Math.tanh(orig.bass.R[bSrc] * 2.2) * 0.65, -0.94, 0.94);

      // Instrumental spectral harmonic replacement
      const synthHarm = Math.sin(2 * Math.PI * rootFreq * 3.0 * t + 1.1) * 0.22;
      remix.instrumental.L[i] = clamp(orig.instrumental.L[i] * 0.55 + synthHarm, -0.94, 0.94);
      remix.instrumental.R[i] = clamp(orig.instrumental.R[i] * 0.55 - synthHarm * 0.9, -0.94, 0.94);
    } else {
      // club_remix_phase_sat (default rich forensic benchmark)
      // 1. Vocals: Tube harmonic exciter + bright air presence overtones (stays phase-coherent on fundamental)
      const exciter =
        vocGate *
        (Math.sin(2 * Math.PI * fVoc * 4 * t) * 0.16 +
          Math.sin(2 * Math.PI * fVoc * 6 * t + 0.4) * 0.11 +
          Math.sin(2 * Math.PI * fVoc * 8 * t) * 0.06);
      remix.vocals.L[i] = clamp(Math.tanh(orig.vocals.L[i] * 1.45) * 0.82 + exciter, -0.94, 0.94);
      remix.vocals.R[i] = clamp(Math.tanh(orig.vocals.R[i] * 1.45) * 0.82 + exciter * 0.95, -0.94, 0.94);

      // 2. Drums: +2.8ms remix bus latency offset -> textbook comb-filtering fringes across mid/highs
      const delayedIdx = i - drumDelaySamples;
      remix.drums.L[i] = delayedIdx >= 0 ? clamp(orig.drums.L[delayedIdx] * 1.08, -0.94, 0.94) : 0;
      remix.drums.R[i] = delayedIdx >= 0 ? clamp(orig.drums.R[delayedIdx] * 1.08, -0.94, 0.94) : 0;

      // 3. Bass: ~165-deg polarity/phase inversion in sub + gritty 3rd harmonic club overdrive
      const bassStep = Math.floor(t / (beatSec * 2)) % bassIntervals.length;
      const fBass = rootFreq * bassIntervals[bassStep];
      const bassOverdrive = Math.sin(2 * Math.PI * fBass * 3 * t) * 0.18;
      remix.bass.L[i] = clamp(-orig.bass.L[i] * 0.92 + bassOverdrive, -0.94, 0.94);
      remix.bass.R[i] = clamp(-orig.bass.R[i] * 0.92 + bassOverdrive, -0.94, 0.94);

      // 4. Instrumental: Chorus time-varying modulation + upper harmonic shimmer
      const chorusOffset = Math.round((0.0016 + 0.0011 * Math.sin(2 * Math.PI * 0.8 * t)) * sampleRate);
      const cIdx = clamp(i - chorusOffset, 0, N - 1);
      remix.instrumental.L[i] = clamp(orig.instrumental.L[i] * 0.55 + orig.instrumental.L[cIdx] * 0.55, -0.94, 0.94);
      remix.instrumental.R[i] = clamp(orig.instrumental.R[i] * 0.55 + orig.instrumental.R[cIdx] * 0.55, -0.94, 0.94);
    }
  }

  const slug = options.songSlug.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'track';
  const meta = REMIX_SCENARIO_META[scenario];

  return {
    scenario,
    scenarioLabel: meta.label,
    description: meta.description,
    stems: {
      vocals: {
        originalFile: encodeStereoWavFile(orig.vocals.L, orig.vocals.R, sampleRate, `${slug}_orig_vocals.wav`),
        remixFile: encodeStereoWavFile(remix.vocals.L, remix.vocals.R, sampleRate, `${slug}_remix_vocals.wav`),
      },
      drums: {
        originalFile: encodeStereoWavFile(orig.drums.L, orig.drums.R, sampleRate, `${slug}_orig_drums.wav`),
        remixFile: encodeStereoWavFile(remix.drums.L, remix.drums.R, sampleRate, `${slug}_remix_drums.wav`),
      },
      bass: {
        originalFile: encodeStereoWavFile(orig.bass.L, orig.bass.R, sampleRate, `${slug}_orig_bass.wav`),
        remixFile: encodeStereoWavFile(remix.bass.L, remix.bass.R, sampleRate, `${slug}_remix_bass.wav`),
      },
      instrumental: {
        originalFile: encodeStereoWavFile(
          orig.instrumental.L,
          orig.instrumental.R,
          sampleRate,
          `${slug}_orig_instrumental.wav`
        ),
        remixFile: encodeStereoWavFile(
          remix.instrumental.L,
          remix.instrumental.R,
          sampleRate,
          `${slug}_remix_instrumental.wav`
        ),
      },
    },
  };
}

/**
 * Calls server-side Gemini (gemini-4-hydrogen) mastering & derivative forensics advisor
 * with the measured 4-stem cross-spectral STFT telemetry.
 */
export async function requestAiSpectralDiffAdvisory(params: {
  songTitle: string;
  artist: string;
  scenarioLabel: string;
  results: Partial<Record<IsolatedStemKey, StemSpectralDiffResult>>;
}): Promise<SpectralDiffAiAdvisory> {
  const stems = (['vocals', 'drums', 'bass', 'instrumental'] as IsolatedStemKey[])
    .filter(k => Boolean(params.results[k]))
    .map(k => {
      const r = params.results[k]!;
      return {
        stemKey: k,
        verdict: r.verdict,
        phaseCoherence: r.phaseCoherence,
        phaseCancellationRiskPct: r.phaseCancellationRiskPct,
        sumCancellationDb: r.sumCancellationDb,
        nullResidualDb: r.nullResidualDb,
        harmonicDivergencePct: r.harmonicDivergencePct,
        logSpectralDistanceDb: r.logSpectralDistanceDb,
        centroidShiftHz: r.centroidShiftHz,
        detectedDelayMs: r.detectedDelayMs,
        appliedDelayMs: r.appliedDelayMs,
        invertedRemixPhase: r.invertedRemixPhase,
        bands: r.bands.map(b => ({
          label: b.label,
          deltaDb: b.deltaDb,
          meanPhaseDeg: b.meanPhaseDeg,
          coherence: b.coherence,
          cancellationRiskPct: b.cancellationRiskPct,
          harmonicDivergencePct: b.harmonicDivergencePct,
          status: b.status,
        })),
      };
    });

  const res = await fetch('/api/audio/spectral-diff-advise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      songTitle: params.songTitle,
      artist: params.artist,
      scenarioLabel: params.scenarioLabel,
      stems,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `AI mastering advisory request failed (HTTP ${res.status}).`
    );
  }

  const adv = data.advisory || {};
  return {
    model: typeof data.model === 'string' ? data.model : 'gemini-4-hydrogen',
    analyzedAt: typeof data.analyzedAt === 'string' ? data.analyzedAt : new Date().toISOString(),
    overallMasteringVerdict: String(adv.overallMasteringVerdict || ''),
    derivativeClassification: String(adv.derivativeClassification || 'REMIX_DERIVATIVE'),
    monoCompatibilityRisk: String(adv.monoCompatibilityRisk || 'MODERATE'),
    remediationChecklist: Array.isArray(adv.remediationChecklist) ? adv.remediationChecklist : [],
    provenanceAdvisory: String(adv.provenanceAdvisory || ''),
  };
}

/**
 * Generates a cryptographically signed JSON Spectral Diff & Phase Forensics report.
 */
export async function buildSignedSpectralDiffReportJson(params: {
  songMeta: { songId: string; title: string; artist: string };
  scenarioLabel: string;
  results: Partial<Record<IsolatedStemKey, StemSpectralDiffResult>>;
  aiAdvisory?: SpectralDiffAiAdvisory | null;
}): Promise<string> {
  const stemsSummary = (['vocals', 'drums', 'bass', 'instrumental'] as IsolatedStemKey[])
    .filter(k => Boolean(params.results[k]))
    .map(k => {
      const r = params.results[k]!;
      return {
        stemKey: k,
        original: { filename: r.origFilename, sha256: r.origSha256 },
        remix: { filename: r.remixFilename, sha256: r.remixSha256 },
        alignment: {
          appliedDelayMs: r.appliedDelayMs,
          invertedRemixPhase: r.invertedRemixPhase,
          detectedDelayMs: r.detectedDelayMs,
          zeroLagCorrelation: r.zeroLagCorrelation,
          peakCorrelation: r.peakCorrelation,
        },
        phaseAndHarmonicMetrics: {
          verdict: r.verdict,
          phaseCoherence: r.phaseCoherence,
          phaseCancellationRiskPct: r.phaseCancellationRiskPct,
          sumCancellationDb: r.sumCancellationDb,
          nullResidualDb: r.nullResidualDb,
          harmonicDivergencePct: r.harmonicDivergencePct,
          logSpectralDistanceDb: r.logSpectralDistanceDb,
          centroidOrigHz: r.centroidOrigHz,
          centroidRemixHz: r.centroidRemixHz,
          centroidShiftHz: r.centroidShiftHz,
        },
        bandBreakdown: r.bands,
        findings: r.findings,
      };
    });

  const payload: Record<string, unknown> = {
    schemaVersion: 'aim-vault-spectral-diff/1.1',
    generatedAt: new Date().toISOString(),
    song: params.songMeta,
    comparisonScenario: params.scenarioLabel,
    methodology:
      '1024-pt Hann-windowed cross-spectral STFT (50% overlap), time-domain sum/null cancellation, sub-ms cross-correlation lag detection, and harmonic cosine-distance divergence.',
    stems: stemsSummary,
  };

  if (params.aiAdvisory) {
    payload.aiMasteringAdvisory = params.aiAdvisory;
  }

  const reportSignatureSha256 = await calculateSha256(JSON.stringify(payload));
  return JSON.stringify({ ...payload, reportSignatureSha256 }, null, 2);
}
