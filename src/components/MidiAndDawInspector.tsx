/**
 * AIM VAULT — Waveform & Multi-Track MIDI Roll Visualization Inspector
 *
 * Interactive studio-grade inspector inside SongDetailPage for:
 *  - Multi-track MIDI (.mid/.midi/.smf) Piano Roll + Velocity Lane + Web Audio synth preview
 *  - Solo / Mute per track, Loop toggle, click-to-seek playhead, voice-capped scheduling & CSV export
 *  - Raw DAW Project ZIP (.zip) structure map + embedded MIDI roll & WAV waveform extraction
 *  - Stereo WAV playback with live playhead + peak/RMS envelope visualization
 *  - Non-destructive local file loader with live SHA-256 vault hash verification badge
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  Download,
  FileArchive,
  FolderOpen,
  Music,
  Play,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AimFile, DawArchiveEntryCategory, DawProjectForensics } from '../types/aim';
import { decodeRiffWavStereoPcm, getPlayableAudioBlob, StereoPcmBuffer } from '../services/audioAnalysis';
import { calculateSha256, escapeCsvCell } from '../services/crypto';
import {
  analyzeDawProjectZipBytes,
  buildSyntheticDawProjectZipBytes,
  buildSyntheticMultiTrackMidiBytes,
  computeWaveformPeaksFromChannel,
  extractZipEntryBytes,
  getProjectBinary,
  MidiNoteEvent,
  parseDawprojectNoteTimelineFromZip,
  ParsedMidiTimeline,
  parseMidiNoteTimeline,
  WaveformPeakBucket,
} from '../services/projectForensics';

interface MidiAndDawInspectorProps {
  activeFile: AimFile;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAX_MIDI_PREVIEW_NOTES = 800;

const TRACK_COLORS = [
  '#34d399', // emerald
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#fbbf24', // amber
  '#f472b6', // pink
  '#2dd4bf', // teal
  '#fb7185', // rose
  '#818cf8', // indigo
];

const CATEGORY_COLORS: Record<DawArchiveEntryCategory, { bar: string; text: string; label: string }> = {
  project_file: { bar: 'bg-purple-500', text: 'text-purple-300', label: 'Project' },
  audio_asset: { bar: 'bg-emerald-500', text: 'text-emerald-300', label: 'Audio' },
  midi: { bar: 'bg-sky-500', text: 'text-sky-300', label: 'MIDI' },
  plugin_preset: { bar: 'bg-amber-500', text: 'text-amber-300', label: 'Presets' },
  automation: { bar: 'bg-pink-500', text: 'text-pink-300', label: 'Automation' },
  artwork: { bar: 'bg-cyan-500', text: 'text-cyan-300', label: 'Artwork' },
  other: { bar: 'bg-slate-600', text: 'text-slate-300', label: 'Other' },
};

const PIANO_PAD_LEFT = 46;
const PIANO_PAD_RIGHT = 8;
const PIANO_PAD_TOP = 22;
const PIANO_PAD_BOTTOM = 10;

function midiPitchToLabel(pitch: number): string {
  const octave = Math.floor(pitch / 12) - 1;
  return `${NOTE_NAMES[pitch % 12]}${octave}`;
}

function midiPitchToFreq(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function deterministicHashSeed(hex: string): () => number {
  let s = 2166136261;
  for (let i = 0; i < hex.length; i++) {
    s ^= hex.charCodeAt(i);
    s = Math.imul(s, 16777619) >>> 0;
  }
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deriveSyntheticWaveform(sha256: string, energyHint = 0.7, bucketCount = 240): WaveformPeakBucket[] {
  const rand = deterministicHashSeed(sha256 || 'aimvault');
  const out: WaveformPeakBucket[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const pos = i / bucketCount;
    const macro =
      pos < 0.08
        ? pos / 0.08
        : pos > 0.92
        ? (1 - pos) / 0.08
        : 0.55 + 0.45 * Math.sin(pos * Math.PI * 5);
    const transient = i % 16 === 0 ? 1.18 : 1.0;
    const amp = Math.min(0.96, Math.max(0.04, macro * energyHint * (0.45 + rand() * 0.55) * transient));
    const rms = amp * (0.52 + rand() * 0.24);
    out.push({ min: -amp, max: amp, rms });
  }
  return out;
}

export const MidiAndDawInspector: React.FC<MidiAndDawInspectorProps> = ({ activeFile }) => {
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(760);

  const [midiTimeline, setMidiTimeline] = useState<ParsedMidiTimeline | null>(null);
  const [midiSourceLabel, setMidiSourceLabel] = useState<string>('');
  const [isOriginalVaultMidi, setIsOriginalVaultMidi] = useState(false);

  const [waveformLeft, setWaveformLeft] = useState<WaveformPeakBucket[] | null>(null);
  const [waveformRight, setWaveformRight] = useState<WaveformPeakBucket[] | null>(null);
  const [waveformSourceLabel, setWaveformSourceLabel] = useState<string>('');
  const [waveformDurationSec, setWaveformDurationSec] = useState<number>(activeFile.durationSeconds || 0);
  const [waveformPcm, setWaveformPcm] = useState<StereoPcmBuffer | null>(null);

  const [localDawBytes, setLocalDawBytes] = useState<Uint8Array | null>(null);
  const [activeDawForensics, setActiveDawForensics] = useState<DawProjectForensics | null>(
    activeFile.dawProjectForensics || null
  );
  const [activeZipEntryPath, setActiveZipEntryPath] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<'all' | DawArchiveEntryCategory>('all');

  const [isBinaryLive, setIsBinaryLive] = useState(false);
  const [localHashStatus, setLocalHashStatus] = useState<{
    filename: string;
    sha256: string;
    matchesVault: boolean;
  } | null>(null);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  // Track controls
  const [hiddenTracks, setHiddenTracks] = useState<Set<number>>(new Set());
  const [soloTrack, setSoloTrack] = useState<number | null>(null);
  const [hoveredNote, setHoveredNote] = useState<MidiNoteEvent | null>(null);

  // MIDI playback state
  const [isPlayingMidi, setIsPlayingMidi] = useState(false);
  const [loopMidi, setLoopMidi] = useState(false);
  const [midiPlayheadSec, setMidiPlayheadSec] = useState(0);
  const [midiVoiceCapped, setMidiVoiceCapped] = useState(false);
  const midiCtxRef = useRef<AudioContext | null>(null);
  const midiRafRef = useRef<number | null>(null);
  const midiStopTimerRef = useRef<number | null>(null);
  const midiStartWallRef = useRef<number>(0);
  const midiStartOffsetRef = useRef<number>(0);

  // WAV playback state
  const [isPlayingWav, setIsPlayingWav] = useState(false);
  const [wavPlayheadSec, setWavPlayheadSec] = useState(0);
  const wavCtxRef = useRef<AudioContext | null>(null);
  const wavSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const wavRafRef = useRef<number | null>(null);
  const wavStartWallRef = useRef<number>(0);
  const wavStartOffsetRef = useRef<number>(0);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const pianoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const velocityCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drawnNotesRef = useRef<{ note: MidiNoteEvent; x: number; y: number; w: number; h: number }[]>([]);
  const pianoCssWidthRef = useRef<number>(760);

  // Observe container width for sharp responsive high-DPI canvas redraws
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 240) setContainerWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isTrackAudible = useCallback(
    (trackIndex: number) => {
      if (soloTrack !== null) return trackIndex === soloTrack;
      return !hiddenTracks.has(trackIndex);
    },
    [soloTrack, hiddenTracks]
  );

  const stopMidiPlayback = useCallback((resetHead = false) => {
    if (midiRafRef.current !== null) {
      cancelAnimationFrame(midiRafRef.current);
      midiRafRef.current = null;
    }
    if (midiStopTimerRef.current !== null) {
      window.clearTimeout(midiStopTimerRef.current);
      midiStopTimerRef.current = null;
    }
    if (midiCtxRef.current) {
      void midiCtxRef.current.close().catch(() => undefined);
      midiCtxRef.current = null;
    }
    setIsPlayingMidi(false);
    setMidiVoiceCapped(false);
    if (resetHead) setMidiPlayheadSec(0);
  }, []);

  const stopWavPlayback = useCallback((resetHead = false) => {
    if (wavRafRef.current !== null) {
      cancelAnimationFrame(wavRafRef.current);
      wavRafRef.current = null;
    }
    if (wavSourceRef.current) {
      try {
        wavSourceRef.current.onended = null;
        wavSourceRef.current.stop();
      } catch {
        // already stopped
      }
      wavSourceRef.current = null;
    }
    if (wavCtxRef.current) {
      void wavCtxRef.current.close().catch(() => undefined);
      wavCtxRef.current = null;
    }
    setIsPlayingWav(false);
    if (resetHead) setWavPlayheadSec(0);
  }, []);

  useEffect(() => {
    return () => {
      stopMidiPlayback(false);
      stopWavPlayback(false);
    };
  }, [stopMidiPlayback, stopWavPlayback]);

  // Helper to apply decoded WAV PCM to state
  const applyDecodedWav = useCallback(
    (pcm: StereoPcmBuffer, label: string, bucketCount = 280) => {
      stopWavPlayback(true);
      setWaveformPcm(pcm);
      setWaveformLeft(computeWaveformPeaksFromChannel(pcm.left, bucketCount));
      setWaveformRight(computeWaveformPeaksFromChannel(pcm.right, bucketCount));
      setWaveformDurationSec(pcm.durationSeconds);
      setWaveformSourceLabel(label);
    },
    [stopWavPlayback]
  );

  // Load real binary data from in-memory caches whenever activeFile changes
  useEffect(() => {
    let cancelled = false;
    stopMidiPlayback(true);
    stopWavPlayback(true);
    setInspectorError(null);
    setHiddenTracks(new Set());
    setSoloTrack(null);
    setHoveredNote(null);
    setActiveZipEntryPath(null);
    setLocalDawBytes(null);
    setLocalHashStatus(null);
    setActiveDawForensics(activeFile.dawProjectForensics || null);
    setSelectedCategory('all');
    setIsOriginalVaultMidi(false);

    const loadInitial = async () => {
      try {
        if (activeFile.mediaType === 'midi_multitrack') {
          const cached = getProjectBinary(activeFile.fileId, activeFile.sha256);
          if (cached && !cancelled) {
            const parsed = parseMidiNoteTimeline(cached, activeFile.filename);
            setMidiTimeline(parsed);
            setMidiSourceLabel(`Live binary decoded (${activeFile.filename})`);
            setIsOriginalVaultMidi(true);
            setWaveformPcm(null);
            setWaveformLeft(null);
            setWaveformRight(null);
            setIsBinaryLive(true);
            return;
          }
          if (!cancelled) {
            setMidiTimeline(null);
            setMidiSourceLabel('No raw binary cached in this browser tab yet.');
            setWaveformPcm(null);
            setWaveformLeft(null);
            setWaveformRight(null);
            setIsBinaryLive(false);
          }
          return;
        }

        if (activeFile.mediaType === 'daw_project_archive') {
          const cachedZip = getProjectBinary(activeFile.fileId, activeFile.sha256);
          if (cachedZip && !cancelled) {
            setLocalDawBytes(cachedZip);
            setIsBinaryLive(true);
            const forensics =
              activeFile.dawProjectForensics || (await analyzeDawProjectZipBytes(cachedZip, activeFile.filename));
            if (!cancelled) setActiveDawForensics(forensics);

            const firstMidi = forensics.entries.find(e => e.category === 'midi');
            const firstWav = forensics.entries.find(
              e => e.category === 'audio_asset' && e.extension.toLowerCase() === '.wav'
            );

            if (firstMidi) {
              const midiBytes = await extractZipEntryBytes(cachedZip, firstMidi.path);
              if (midiBytes && !cancelled) {
                setMidiTimeline(parseMidiNoteTimeline(midiBytes, firstMidi.path));
                setMidiSourceLabel(`Extracted from ZIP: ${firstMidi.path}`);
                setActiveZipEntryPath(firstMidi.path);
              }
            } else {
              const projectXmlEntry = forensics.entries.find(
                e => (e.path.toLowerCase().split('/').pop() || e.path) === 'project.xml'
              );
              const xmlTimeline = projectXmlEntry
                ? await parseDawprojectNoteTimelineFromZip(cachedZip, projectXmlEntry.path)
                : null;
              if (xmlTimeline && !cancelled) {
                setMidiTimeline(xmlTimeline);
                setMidiSourceLabel(`Decoded DAWproject XML Notes (${projectXmlEntry?.path || 'project.xml'})`);
                setActiveZipEntryPath(projectXmlEntry?.path || 'project.xml');
              } else if (!cancelled) {
                setMidiTimeline(null);
                setMidiSourceLabel('No embedded MIDI or DAWproject XML note clips detected inside archive.');
              }
            }

            if (firstWav) {
              const wavBytes = await extractZipEntryBytes(cachedZip, firstWav.path);
              if (wavBytes && !cancelled) {
                const copy = wavBytes.buffer.slice(
                  wavBytes.byteOffset,
                  wavBytes.byteOffset + wavBytes.byteLength
                ) as ArrayBuffer;
                const pcm = decodeRiffWavStereoPcm(copy);
                if (pcm) {
                  applyDecodedWav(pcm, `Extracted WAV from ZIP: ${firstWav.path}`, 280);
                }
              }
            } else if (!cancelled) {
              setWaveformPcm(null);
              setWaveformLeft(null);
              setWaveformRight(null);
            }
            return;
          }

          if (!cancelled) {
            setMidiTimeline(null);
            setWaveformPcm(null);
            setWaveformLeft(null);
            setWaveformRight(null);
            setIsBinaryLive(false);
            setMidiSourceLabel('Raw DAW ZIP not cached in memory (load file below to extract embedded MIDI/WAV).');
          }
          return;
        }

        // Audio Master: real PCM waveform if cached, else derived envelope from qualityMetrics
        setMidiTimeline(null);
        const audioBlob = getPlayableAudioBlob(activeFile.fileId, activeFile.sha256);
        if (audioBlob) {
          const buf = await audioBlob.arrayBuffer();
          const pcm = decodeRiffWavStereoPcm(buf);
          if (pcm && !cancelled) {
            applyDecodedWav(pcm, `Live PCM waveform decoded (${activeFile.filename})`, 320);
            setIsBinaryLive(true);
            return;
          }
        }

        if (!cancelled) {
          const lufs = activeFile.qualityMetrics?.integratedLUFS ?? -14;
          const energyHint = Math.max(0.28, Math.min(0.95, (lufs + 32) / 24));
          const derived = deriveSyntheticWaveform(activeFile.sha256, energyHint, 240);
          setWaveformPcm(null);
          setWaveformLeft(derived);
          setWaveformRight(derived);
          setWaveformDurationSec(activeFile.durationSeconds || 180);
          setWaveformSourceLabel('Envelope derived from Quality Lab LUFS & SHA-256 (load WAV for exact PCM & playback)');
          setIsBinaryLive(false);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setInspectorError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [activeFile, applyDecodedWav, stopMidiPlayback, stopWavPlayback]);

  const handleLoadLocalFile = async (file: File) => {
    stopMidiPlayback(true);
    stopWavPlayback(true);
    setInspectorError(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const sha256 = await calculateSha256(arrayBuf);
      setLocalHashStatus({
        filename: file.name,
        sha256,
        matchesVault: sha256 === activeFile.sha256,
      });

      const lower = file.name.toLowerCase();
      if (lower.endsWith('.mid') || lower.endsWith('.midi') || lower.endsWith('.smf')) {
        const parsed = parseMidiNoteTimeline(bytes, file.name);
        setMidiTimeline(parsed);
        setMidiSourceLabel(`Loaded local MIDI: ${file.name}`);
        setIsOriginalVaultMidi(sha256 === activeFile.sha256 && !!activeFile.midiForensics);
        setIsBinaryLive(true);
        setHiddenTracks(new Set());
        setSoloTrack(null);
      } else if (lower.endsWith('.zip') || lower.endsWith('.dawproject')) {
        const forensics = await analyzeDawProjectZipBytes(bytes, file.name);
        setLocalDawBytes(bytes);
        setActiveDawForensics(forensics);
        setSelectedCategory('all');
        setIsOriginalVaultMidi(false);
        setIsBinaryLive(true);

        const firstMidi = forensics.entries.find(e => e.category === 'midi');
        if (firstMidi) {
          const midiBytes = await extractZipEntryBytes(bytes, firstMidi.path);
          if (midiBytes) {
            setMidiTimeline(parseMidiNoteTimeline(midiBytes, firstMidi.path));
            setMidiSourceLabel(`Extracted from local archive: ${firstMidi.path}`);
            setActiveZipEntryPath(firstMidi.path);
            setHiddenTracks(new Set());
            setSoloTrack(null);
          }
        } else {
          const projectXmlEntry = forensics.entries.find(
            e => (e.path.toLowerCase().split('/').pop() || e.path) === 'project.xml'
          );
          const xmlTimeline = projectXmlEntry
            ? await parseDawprojectNoteTimelineFromZip(bytes, projectXmlEntry.path)
            : null;
          if (xmlTimeline) {
            setMidiTimeline(xmlTimeline);
            setMidiSourceLabel(`Decoded local DAWproject XML Notes (${projectXmlEntry?.path || 'project.xml'})`);
            setActiveZipEntryPath(projectXmlEntry?.path || 'project.xml');
            setHiddenTracks(new Set());
            setSoloTrack(null);
          } else {
            setMidiTimeline(null);
          }
        }

        const firstWav = forensics.entries.find(
          e => e.category === 'audio_asset' && e.extension.toLowerCase() === '.wav'
        );
        if (firstWav) {
          const wavBytes = await extractZipEntryBytes(bytes, firstWav.path);
          if (wavBytes) {
            const copy = wavBytes.buffer.slice(
              wavBytes.byteOffset,
              wavBytes.byteOffset + wavBytes.byteLength
            ) as ArrayBuffer;
            const pcm = decodeRiffWavStereoPcm(copy);
            if (pcm) {
              applyDecodedWav(pcm, `Extracted WAV from local ZIP: ${firstWav.path}`, 280);
            }
          }
        } else {
          setWaveformPcm(null);
          setWaveformLeft(null);
          setWaveformRight(null);
        }
      } else {
        const pcm = decodeRiffWavStereoPcm(arrayBuf);
        if (!pcm) {
          throw new Error('Could not decode WAV PCM header. Drop a 16/24/32-bit RIFF WAV, MID, or DAW ZIP.');
        }
        applyDecodedWav(pcm, `Loaded local WAV: ${file.name}`, 320);
        setIsBinaryLive(true);
      }
    } catch (err: unknown) {
      setInspectorError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadDemoPreview = async () => {
    stopMidiPlayback(true);
    stopWavPlayback(true);
    setInspectorError(null);
    setLocalHashStatus(null);
    setIsOriginalVaultMidi(false);
    try {
      if (activeFile.mediaType === 'midi_multitrack') {
        const demo = buildSyntheticMultiTrackMidiBytes();
        setMidiTimeline(parseMidiNoteTimeline(demo, 'aim_demo_multitrack_124bpm.mid'));
        setMidiSourceLabel('Loaded interactive demo MIDI (4 tracks, 124 BPM)');
        setHiddenTracks(new Set());
        setSoloTrack(null);
        setIsBinaryLive(true);
      } else if (activeFile.mediaType === 'daw_project_archive') {
        const demoZip = buildSyntheticDawProjectZipBytes();
        const demoForensics = await analyzeDawProjectZipBytes(demoZip, 'Midnight_Session_Demo.zip');
        setLocalDawBytes(demoZip);
        setActiveDawForensics(demoForensics);
        setSelectedCategory('all');
        setIsBinaryLive(true);
        const midiEntry = await extractZipEntryBytes(
          demoZip,
          'Midnight_Session Project/MIDI/aim_demo_multitrack_124bpm.mid'
        );
        if (midiEntry) {
          setMidiTimeline(parseMidiNoteTimeline(midiEntry, 'aim_demo_multitrack_124bpm.mid'));
          setMidiSourceLabel('Demo ZIP extracted MIDI: aim_demo_multitrack_124bpm.mid');
          setActiveZipEntryPath('Midnight_Session Project/MIDI/aim_demo_multitrack_124bpm.mid');
          setHiddenTracks(new Set());
          setSoloTrack(null);
        }
        const wavEntry = await extractZipEntryBytes(
          demoZip,
          'Midnight_Session Project/Samples/Recorded/Vocal_Take_01.wav'
        );
        if (wavEntry) {
          const copy = wavEntry.buffer.slice(
            wavEntry.byteOffset,
            wavEntry.byteOffset + wavEntry.byteLength
          ) as ArrayBuffer;
          const pcm = decodeRiffWavStereoPcm(copy);
          if (pcm) {
            applyDecodedWav(pcm, 'Demo ZIP extracted WAV: Vocal_Take_01.wav', 280);
          }
        }
      }
    } catch (err: unknown) {
      setInspectorError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInspectZipEntry = async (entryPath: string, category: DawArchiveEntryCategory) => {
    if (!localDawBytes) return;
    setInspectorError(null);
    try {
      const extracted = await extractZipEntryBytes(localDawBytes, entryPath);
      if (!extracted) {
        setInspectorError(`Could not extract "${entryPath}" (encrypted, ZIP64, or exceeds safety cap).`);
        return;
      }
      setActiveZipEntryPath(entryPath);
      if (category === 'midi') {
        stopMidiPlayback(true);
        setMidiTimeline(parseMidiNoteTimeline(extracted, entryPath));
        setMidiSourceLabel(`Extracted from ZIP: ${entryPath}`);
        setIsOriginalVaultMidi(false);
        setHiddenTracks(new Set());
        setSoloTrack(null);
      } else if (category === 'audio_asset') {
        const copy = extracted.buffer.slice(
          extracted.byteOffset,
          extracted.byteOffset + extracted.byteLength
        ) as ArrayBuffer;
        const pcm = decodeRiffWavStereoPcm(copy);
        if (!pcm) {
          setInspectorError(`Entry "${entryPath}" is not a RIFF PCM WAV previewable in-browser.`);
          return;
        }
        applyDecodedWav(pcm, `Extracted WAV from ZIP: ${entryPath}`, 280);
      }
    } catch (err: unknown) {
      setInspectorError(err instanceof Error ? err.message : String(err));
    }
  };

  const startMidiPlaybackFrom = useCallback(
    (offsetSec: number) => {
      if (!midiTimeline || midiTimeline.notes.length === 0) return;
      stopMidiPlayback(false);
      stopWavPlayback(false);

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;

      const clampedOffset = Math.max(0, Math.min(Math.max(0, midiTimeline.durationSeconds - 0.05), offsetSec));
      const ctx = new AudioContextClass();
      midiCtxRef.current = ctx;
      const baseTime = ctx.currentTime + 0.04;

      const audibleFromOffset = midiTimeline.notes.filter(
        n => isTrackAudible(n.trackIndex) && n.endSec > clampedOffset
      );
      const capped = audibleFromOffset.length > MAX_MIDI_PREVIEW_NOTES;
      setMidiVoiceCapped(capped);
      const scheduledNotes = capped
        ? audibleFromOffset.slice(0, MAX_MIDI_PREVIEW_NOTES)
        : audibleFromOffset;

      for (const note of scheduledNotes) {
        const relStart = Math.max(0, note.startSec - clampedOffset);
        const startAt = baseTime + relStart;
        const dur = Math.max(0.05, note.endSec - Math.max(note.startSec, clampedOffset));
        const velGain = (note.velocity / 127) * 0.12;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (note.channel === 10) {
          osc.type = 'square';
          const baseFreq = note.pitch <= 36 ? 78 : note.pitch === 38 ? 190 : 340;
          osc.frequency.setValueAtTime(baseFreq, startAt);
          osc.frequency.exponentialRampToValueAtTime(42, startAt + 0.07);
          gain.gain.setValueAtTime(velGain * 1.15, startAt);
          gain.gain.exponentialRampToValueAtTime(0.0008, startAt + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(startAt);
          osc.stop(startAt + 0.1);
        } else {
          osc.type = note.trackIndex % 3 === 1 ? 'sawtooth' : note.trackIndex % 3 === 2 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(midiPitchToFreq(note.pitch), startAt);
          gain.gain.setValueAtTime(0.0008, startAt);
          gain.gain.linearRampToValueAtTime(velGain, startAt + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0008, startAt + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(startAt);
          osc.stop(startAt + dur + 0.02);
        }
      }

      setIsPlayingMidi(true);
      setMidiPlayheadSec(clampedOffset);
      midiStartWallRef.current = performance.now();
      midiStartOffsetRef.current = clampedOffset;
      const totalSec = midiTimeline.durationSeconds;

      const tick = () => {
        const elapsed = midiStartOffsetRef.current + (performance.now() - midiStartWallRef.current) / 1000;
        if (elapsed >= totalSec) {
          if (loopMidi) {
            startMidiPlaybackFrom(0);
          } else {
            stopMidiPlayback(true);
          }
          return;
        }
        setMidiPlayheadSec(elapsed);
        midiRafRef.current = requestAnimationFrame(tick);
      };
      midiRafRef.current = requestAnimationFrame(tick);

      const remainingSec = Math.max(0.1, totalSec - clampedOffset);
      midiStopTimerRef.current = window.setTimeout(() => {
        if (loopMidi) {
          startMidiPlaybackFrom(0);
        } else {
          stopMidiPlayback(true);
        }
      }, Math.ceil((remainingSec + 0.25) * 1000));
    },
    [midiTimeline, isTrackAudible, loopMidi, stopMidiPlayback, stopWavPlayback]
  );

  const toggleMidiPlayback = () => {
    if (isPlayingMidi) {
      stopMidiPlayback(false);
    } else {
      const startAt =
        midiTimeline && midiPlayheadSec >= midiTimeline.durationSeconds - 0.1 ? 0 : midiPlayheadSec;
      startMidiPlaybackFrom(startAt);
    }
  };

  const startWavPlaybackFrom = useCallback(
    (offsetSec: number) => {
      if (!waveformPcm) return;
      stopWavPlayback(false);
      stopMidiPlayback(false);

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      wavCtxRef.current = ctx;

      const frames = waveformPcm.left.length;
      const audioBuf = ctx.createBuffer(2, frames, waveformPcm.sampleRate);
      audioBuf.getChannelData(0).set(waveformPcm.left);
      audioBuf.getChannelData(1).set(waveformPcm.right);

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      src.connect(ctx.destination);
      const clampedOffset = Math.max(0, Math.min(Math.max(0, waveformPcm.durationSeconds - 0.02), offsetSec));
      src.onended = () => {
        stopWavPlayback(true);
      };
      src.start(0, clampedOffset);
      wavSourceRef.current = src;

      setIsPlayingWav(true);
      setWavPlayheadSec(clampedOffset);
      wavStartWallRef.current = performance.now();
      wavStartOffsetRef.current = clampedOffset;

      const tick = () => {
        const elapsed = wavStartOffsetRef.current + (performance.now() - wavStartWallRef.current) / 1000;
        if (elapsed >= waveformPcm.durationSeconds) {
          stopWavPlayback(true);
          return;
        }
        setWavPlayheadSec(elapsed);
        wavRafRef.current = requestAnimationFrame(tick);
      };
      wavRafRef.current = requestAnimationFrame(tick);
    },
    [waveformPcm, stopWavPlayback, stopMidiPlayback]
  );

  const toggleWavPlayback = () => {
    if (isPlayingWav) {
      stopWavPlayback(false);
    } else {
      const startAt =
        waveformPcm && wavPlayheadSec >= waveformPcm.durationSeconds - 0.05 ? 0 : wavPlayheadSec;
      startWavPlaybackFrom(startAt);
    }
  };

  const handleExportMidiCsv = () => {
    if (!midiTimeline) return;
    const header = [
      'TrackIndex',
      'TrackName',
      'Channel',
      'PitchMIDI',
      'NoteName',
      'Velocity',
      'StartTick',
      'DurationTicks',
      'StartSec',
      'EndSec',
    ]
      .map(escapeCsvCell)
      .join(',');

    const rows = midiTimeline.notes.map(n =>
      [
        n.trackIndex,
        n.trackName,
        n.channel,
        n.pitch,
        midiPitchToLabel(n.pitch),
        n.velocity,
        n.startTick,
        n.durationTicks,
        n.startSec.toFixed(3),
        n.endSec.toFixed(3),
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeFile.filename.replace(/[^a-zA-Z0-9._-]+/g, '_')}_midi_notes.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Draw Multi-Track MIDI Piano Roll & Velocity Lane
  useEffect(() => {
    if (!midiTimeline || !pianoCanvasRef.current) return;
    const canvas = pianoCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.max(480, Math.round(Math.max(containerWidth - 44, 480) * zoom));
    const cssH = 260;
    pianoCssWidthRef.current = cssW;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gridW = cssW - PIANO_PAD_LEFT - PIANO_PAD_RIGHT;
    const gridH = cssH - PIANO_PAD_TOP - PIANO_PAD_BOTTOM;

    ctx.fillStyle = '#060912';
    ctx.fillRect(0, 0, cssW, cssH);

    const pitchSpan = Math.max(12, midiTimeline.maxPitch - midiTimeline.minPitch + 1);
    const rowH = gridH / pitchSpan;

    // Horizontal pitch lane striping + key labels
    ctx.font = '10px monospace';
    ctx.textBaseline = 'middle';
    for (let p = midiTimeline.minPitch; p <= midiTimeline.maxPitch; p++) {
      const y = PIANO_PAD_TOP + (midiTimeline.maxPitch - p) * rowH;
      const semitone = p % 12;
      const isBlack = semitone === 1 || semitone === 3 || semitone === 6 || semitone === 8 || semitone === 10;
      ctx.fillStyle = isBlack ? '#0b101d' : '#0f1626';
      ctx.fillRect(PIANO_PAD_LEFT, y, gridW, Math.max(1, rowH - 0.5));

      if (semitone === 0 || pitchSpan <= 24) {
        ctx.fillStyle = semitone === 0 ? '#94a3b8' : '#475569';
        ctx.fillText(midiPitchToLabel(p), 6, y + rowH / 2);
      }
      if (semitone === 0) {
        ctx.strokeStyle = 'rgba(148,163,184,0.18)';
        ctx.beginPath();
        ctx.moveTo(PIANO_PAD_LEFT, y + rowH);
        ctx.lineTo(PIANO_PAD_LEFT + gridW, y + rowH);
        ctx.stroke();
      }
    }

    // Vertical beat grid & time ruler
    const beatSec = 60 / Math.max(30, midiTimeline.bpm);
    const totalBeats = Math.ceil(midiTimeline.durationSeconds / beatSec);
    const beatStep = totalBeats > 32 ? 4 : totalBeats > 16 ? 2 : 1;

    ctx.fillStyle = '#090e1a';
    ctx.fillRect(0, 0, cssW, PIANO_PAD_TOP);
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';

    for (let b = 0; b <= totalBeats; b += beatStep) {
      const tSec = b * beatSec;
      const x = PIANO_PAD_LEFT + (tSec / midiTimeline.durationSeconds) * gridW;
      if (x > PIANO_PAD_LEFT + gridW) break;
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.09)';
      ctx.beginPath();
      ctx.moveTo(x, PIANO_PAD_TOP);
      ctx.lineTo(x, PIANO_PAD_TOP + gridH);
      ctx.stroke();
      if (isBar || totalBeats <= 12) {
        ctx.fillText(`${tSec.toFixed(1)}s`, x + 3, 11);
      }
    }

    // Left key sidebar border
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(PIANO_PAD_LEFT, 0);
    ctx.lineTo(PIANO_PAD_LEFT, cssH);
    ctx.stroke();

    // Draw audible note bars
    const drawn: { note: MidiNoteEvent; x: number; y: number; w: number; h: number }[] = [];
    for (const note of midiTimeline.notes) {
      if (!isTrackAudible(note.trackIndex)) continue;
      const color = TRACK_COLORS[note.trackIndex % TRACK_COLORS.length];
      const x = PIANO_PAD_LEFT + (note.startSec / midiTimeline.durationSeconds) * gridW;
      const w = Math.max(4, ((note.endSec - note.startSec) / midiTimeline.durationSeconds) * gridW);
      const y = PIANO_PAD_TOP + (midiTimeline.maxPitch - note.pitch) * rowH + 0.8;
      const h = Math.max(3, rowH - 1.6);
      const isHovered = hoveredNote === note;
      const alpha = isHovered ? 1 : 0.45 + (note.velocity / 127) * 0.55;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = isHovered ? 1.5 : 1;
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 1;

      drawn.push({ note, x, y, w, h });
    }
    drawnNotesRef.current = drawn;

    // Playhead (shown whenever scrubbed or playing)
    if (isPlayingMidi || midiPlayheadSec > 0) {
      const px = PIANO_PAD_LEFT + (Math.min(midiPlayheadSec, midiTimeline.durationSeconds) / midiTimeline.durationSeconds) * gridW;
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cssH);
      ctx.stroke();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 7);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 1;
    }

    // Draw Velocity Lane (synchronized with playhead)
    if (velocityCanvasRef.current) {
      const vc = velocityCanvasRef.current;
      const vctx = vc.getContext('2d');
      if (vctx) {
        const vh = 64;
        vc.width = Math.round(cssW * dpr);
        vc.height = Math.round(vh * dpr);
        vc.style.width = `${cssW}px`;
        vc.style.height = `${vh}px`;
        vctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        vctx.fillStyle = '#070b14';
        vctx.fillRect(0, 0, cssW, vh);
        vctx.fillStyle = '#64748b';
        vctx.font = '9px monospace';
        vctx.fillText('VEL', 12, vh / 2 + 3);
        vctx.strokeStyle = '#1e293b';
        vctx.beginPath();
        vctx.moveTo(PIANO_PAD_LEFT, 0);
        vctx.lineTo(PIANO_PAD_LEFT, vh);
        vctx.stroke();

        // Faint 50% velocity guide
        vctx.strokeStyle = 'rgba(148,163,184,0.08)';
        vctx.beginPath();
        vctx.moveTo(PIANO_PAD_LEFT, vh - 4 - (vh - 10) * 0.5);
        vctx.lineTo(cssW, vh - 4 - (vh - 10) * 0.5);
        vctx.stroke();

        for (const note of midiTimeline.notes) {
          if (!isTrackAudible(note.trackIndex)) continue;
          const x = PIANO_PAD_LEFT + (note.startSec / midiTimeline.durationSeconds) * gridW;
          const barH = Math.max(3, (note.velocity / 127) * (vh - 10));
          vctx.fillStyle = hoveredNote === note ? '#ffffff' : TRACK_COLORS[note.trackIndex % TRACK_COLORS.length];
          vctx.fillRect(x - 1.5, vh - 4 - barH, 3.5, barH);
        }

        if (isPlayingMidi || midiPlayheadSec > 0) {
          const px = PIANO_PAD_LEFT + (Math.min(midiPlayheadSec, midiTimeline.durationSeconds) / midiTimeline.durationSeconds) * gridW;
          vctx.strokeStyle = '#34d399';
          vctx.lineWidth = 2;
          vctx.beginPath();
          vctx.moveTo(px, 0);
          vctx.lineTo(px, vh);
          vctx.stroke();
          vctx.lineWidth = 1;
        }
      }
    }
  }, [midiTimeline, isTrackAudible, zoom, containerWidth, isPlayingMidi, midiPlayheadSec, hoveredNote]);

  // Draw Stereo Waveform Peak + RMS Canvas
  useEffect(() => {
    if (!waveformLeft || !waveformCanvasRef.current) return;
    const canvas = waveformCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.max(480, Math.round(Math.max(containerWidth - 44, 480) * zoom));
    const cssH = 148;

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#060912';
    ctx.fillRect(0, 0, cssW, cssH);

    const midL = cssH * 0.28;
    const midR = cssH * 0.72;
    const halfAmp = cssH * 0.2;

    // Channel center lines
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    [midL, midR].forEach(y => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    });
    // -1.0 dBTP reference lines
    ctx.strokeStyle = 'rgba(245,158,11,0.22)';
    ctx.setLineDash([4, 4]);
    [midL - halfAmp * 0.89, midL + halfAmp * 0.89, midR - halfAmp * 0.89, midR + halfAmp * 0.89].forEach(y => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    const rightArr = waveformRight || waveformLeft;
    const count = waveformLeft.length;
    const step = cssW / Math.max(1, count);

    const drawChannel = (buckets: WaveformPeakBucket[], centerY: number, peakColor: string, rmsColor: string) => {
      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i];
        const x = i * step;
        const barW = Math.max(1, step - 0.8);
        const yTop = centerY - b.max * halfAmp;
        const yBot = centerY - b.min * halfAmp;
        ctx.fillStyle = peakColor;
        ctx.fillRect(x, yTop, barW, Math.max(1, yBot - yTop));

        const rmsH = b.rms * halfAmp;
        ctx.fillStyle = rmsColor;
        ctx.fillRect(x, centerY - rmsH, barW, Math.max(1, rmsH * 2));
      }
    };

    drawChannel(waveformLeft, midL, 'rgba(56,189,248,0.45)', 'rgba(56,189,248,0.92)');
    drawChannel(rightArr, midR, 'rgba(52,211,153,0.45)', 'rgba(52,211,153,0.92)');

    // Playhead for live WAV playback
    if (waveformDurationSec > 0 && (isPlayingWav || wavPlayheadSec > 0)) {
      const px = (Math.min(wavPlayheadSec, waveformDurationSec) / waveformDurationSec) * cssW;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cssH);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('L CH', 8, midL - halfAmp + 9);
    ctx.fillText('R CH', 8, midR - halfAmp + 9);
    if (waveformDurationSec > 0) {
      ctx.fillStyle = '#64748b';
      ctx.fillText('0.00s', 8, cssH - 6);
      ctx.fillText(`${waveformDurationSec.toFixed(2)}s`, cssW - 44, cssH - 6);
    }
  }, [waveformLeft, waveformRight, zoom, containerWidth, waveformDurationSec, isPlayingWav, wavPlayheadSec]);

  // Reverse hit-test so overlapping top-drawn notes match mouse pointer accurately
  const handlePianoMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let found: MidiNoteEvent | null = null;
    for (let i = drawnNotesRef.current.length - 1; i >= 0; i--) {
      const d = drawnNotesRef.current[i];
      if (mx >= d.x && mx <= d.x + d.w && my >= d.y && my <= d.y + d.h) {
        found = d.note;
        break;
      }
    }
    setHoveredNote(found);
  };

  const handlePianoClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!midiTimeline) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const gridW = pianoCssWidthRef.current - PIANO_PAD_LEFT - PIANO_PAD_RIGHT;
    if (mx < PIANO_PAD_LEFT || gridW <= 0) return;
    const ratio = Math.max(0, Math.min(1, (mx - PIANO_PAD_LEFT) / gridW));
    const targetSec = ratio * midiTimeline.durationSeconds;
    if (isPlayingMidi) {
      startMidiPlaybackFrom(targetSec);
    } else {
      setMidiPlayheadSec(targetSec);
    }
  };

  const handleWaveformClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!waveformPcm || waveformDurationSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = ratio * waveformDurationSec;
    if (isPlayingWav) {
      startWavPlaybackFrom(targetSec);
    } else {
      setWavPlayheadSec(targetSec);
    }
  };

  const dawCategoryStats = useMemo(() => {
    if (!activeDawForensics) return [];
    const totals = new Map<DawArchiveEntryCategory, number>();
    for (const entry of activeDawForensics.entries) {
      totals.set(entry.category, (totals.get(entry.category) || 0) + Math.max(1, entry.uncompressedSizeBytes));
    }
    const grand = Array.from(totals.values()).reduce((s, v) => s + v, 0) || 1;
    return Array.from(totals.entries())
      .map(([category, bytes]) => ({
        category,
        bytes,
        exactPct: (bytes / grand) * 100,
        displayPct: Math.round((bytes / grand) * 100),
      }))
      .sort((a, b) => b.bytes - a.bytes);
  }, [activeDawForensics]);

  const filteredDawEntries = useMemo(() => {
    if (!activeDawForensics) return [];
    if (selectedCategory === 'all') return activeDawForensics.entries;
    return activeDawForensics.entries.filter(e => e.category === selectedCategory);
  }, [activeDawForensics, selectedCategory]);

  const toggleTrackMute = (trackIndex: number) => {
    setSoloTrack(null);
    setHiddenTracks(prev => {
      const next = new Set(prev);
      if (next.has(trackIndex)) next.delete(trackIndex);
      else next.add(trackIndex);
      return next;
    });
  };

  const toggleTrackSolo = (trackIndex: number) => {
    setSoloTrack(prev => (prev === trackIndex ? null : trackIndex));
  };

  const hasTrackFilter = soloTrack !== null || hiddenTracks.size > 0;

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-[#0b101c] border border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              {activeFile.mediaType === 'midi_multitrack' ? (
                <Music className="w-4 h-4 text-sky-400" />
              ) : activeFile.mediaType === 'daw_project_archive' ? (
                <FileArchive className="w-4 h-4 text-purple-400" />
              ) : (
                <AudioLines className="w-4 h-4 text-emerald-400" />
              )}
              Waveform &amp; Multi-Track MIDI Roll Inspector
            </h3>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
              {isBinaryLive ? 'Live Binary Decoded' : 'Structural / Digest View'}
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-400">
            {activeFile.filename} · SHA-256: {activeFile.sha256.slice(0, 16)}...{activeFile.sha256.slice(-8)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".mid,.midi,.smf,.zip,.dawproject,.wav,audio/midi,application/zip,audio/wav"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleLoadLocalFile(f);
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-mono text-slate-200 flex items-center gap-1.5 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
            Load Local File
          </button>

          {!isBinaryLive &&
            (activeFile.mediaType === 'midi_multitrack' || activeFile.mediaType === 'daw_project_archive') && (
              <button
                type="button"
                onClick={() => void handleLoadDemoPreview()}
                className="px-3 py-1.5 rounded-md border border-sky-700/80 bg-sky-950/50 hover:bg-sky-900/60 text-xs font-mono text-sky-300 flex items-center gap-1.5 transition-colors"
              >
                <Activity className="w-3.5 h-3.5" />
                Preview Sample Structure
              </button>
            )}

          <div className="flex items-center gap-1 border border-slate-800 bg-slate-950 rounded-md px-2 py-1 font-mono text-[11px] text-slate-300">
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(1, Number((z - 0.5).toFixed(1))))}
              className="p-0.5 hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[32px] text-center tabular-nums">{zoom.toFixed(1)}x</span>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(4, Number((z + 0.5).toFixed(1))))}
              className="p-0.5 hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Local File Forensic Hash Check Badge */}
      {localHashStatus && (
        <div
          className={`p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 font-mono ${
            localHashStatus.matchesVault
              ? 'bg-emerald-950/35 border-emerald-700/70 text-emerald-200'
              : 'bg-amber-950/35 border-amber-700/70 text-amber-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {localHashStatus.matchesVault ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>
              {localHashStatus.matchesVault
                ? `VERIFIED VAULT MATCH — "${localHashStatus.filename}" matches sealed SHA-256`
                : `HASH MISMATCH — "${localHashStatus.filename}" differs from sealed record (read-only preview)`}
            </span>
          </span>
          <span className="text-[10px] opacity-80">
            Local: {localHashStatus.sha256.slice(0, 12)}...{localHashStatus.sha256.slice(-8)}
          </span>
        </div>
      )}

      {inspectorError && (
        <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{inspectorError}</span>
        </div>
      )}

      {/* RAW DAW PROJECT STRUCTURE MAP */}
      {activeDawForensics && (
        <div className="bg-[#0b101c] border border-purple-800/60 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-purple-300 uppercase tracking-wider">
                {activeDawForensics.detectedDaw} Project Archive Map
              </h4>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5 break-all">
                Merkle Manifest SHA-256: {activeDawForensics.manifestSha256}
              </p>
            </div>
            <div className="text-[11px] font-mono text-slate-300 tabular-nums">
              {activeDawForensics.entryCount} entries ·{' '}
              {formatBytesCompact(activeDawForensics.totalUncompressedBytes)} raw
            </div>
          </div>

          {/* Open DAWproject Session Topology & Plugin Chain */}
          {activeDawForensics.dawprojectMetadata && (
            <div className="p-3.5 rounded-lg bg-indigo-950/25 border border-indigo-800/50 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono font-semibold text-indigo-300">
                  Open DAWproject v{activeDawForensics.dawprojectMetadata.schemaVersion || '1.0'} ·{' '}
                  {activeDawForensics.dawprojectMetadata.applicationName || 'Cross-DAW Host'}{' '}
                  {activeDawForensics.dawprojectMetadata.applicationVersion || ''}
                </div>
                <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                  {activeDawForensics.dawprojectMetadata.tempoBpm
                    ? `${activeDawForensics.dawprojectMetadata.tempoBpm} BPM · `
                    : ''}
                  {activeDawForensics.dawprojectMetadata.timeSignature
                    ? `${activeDawForensics.dawprojectMetadata.timeSignature} · `
                    : ''}
                  {activeDawForensics.dawprojectMetadata.tracks.length} tracks ·{' '}
                  {activeDawForensics.dawprojectMetadata.plugins.length} plugins ·{' '}
                  {activeDawForensics.dawprojectMetadata.embeddedXmlNoteCount} XML notes
                </div>
              </div>

              {activeDawForensics.dawprojectMetadata.tracks.length > 0 && (
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  {activeDawForensics.dawprojectMetadata.tracks.map(t => (
                    <span
                      key={t.id}
                      className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                    >
                      {t.name} <span className="text-slate-400">({t.contentType})</span>
                    </span>
                  ))}
                </div>
              )}

              {activeDawForensics.dawprojectMetadata.plugins.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase text-slate-400">
                    Inventoried DAW Plugin Chain (Human Production Provenance)
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                    {activeDawForensics.dawprojectMetadata.plugins.map((pl, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-700/60 text-indigo-200"
                      >
                        <span className="text-emerald-300 font-bold mr-1">{pl.format}</span>
                        {pl.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Exact Proportional Byte Allocation Bar */}
          <div className="space-y-2">
            <div className="h-3.5 w-full rounded overflow-hidden bg-slate-900 border border-slate-800 flex">
              {dawCategoryStats.map(stat => (
                <div
                  key={stat.category}
                  className={`${CATEGORY_COLORS[stat.category].bar} h-full border-r border-slate-950/60 last:border-r-0 min-w-[3px]`}
                  style={{ width: `${stat.exactPct}%` }}
                  title={`${CATEGORY_COLORS[stat.category].label}: ${formatBytesCompact(stat.bytes)} (${stat.displayPct}%)`}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-2 py-0.5 rounded border transition-colors ${
                  selectedCategory === 'all'
                    ? 'border-slate-500 bg-slate-800 text-slate-100'
                    : 'border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                All ({activeDawForensics.entries.length})
              </button>
              {dawCategoryStats.map(stat => {
                const count = activeDawForensics.entries.filter(e => e.category === stat.category).length;
                return (
                  <button
                    key={stat.category}
                    type="button"
                    onClick={() => setSelectedCategory(stat.category)}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors ${
                      selectedCategory === stat.category
                        ? 'border-slate-500 bg-slate-800 text-slate-100'
                        : 'border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-sm ${CATEGORY_COLORS[stat.category].bar}`} />
                    <span>
                      {CATEGORY_COLORS[stat.category].label} ({count}) · {stat.displayPct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clickable Entries Table */}
          <div className="overflow-x-auto max-h-56 overflow-y-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px] sticky top-0">
                <tr>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Archive Path</th>
                  <th className="py-2 px-3 text-right">Size</th>
                  <th className="py-2 px-3">SHA-256 / CRC</th>
                  <th className="py-2 px-3 text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredDawEntries.map(entry => {
                  const canPreview =
                    localDawBytes &&
                    (entry.category === 'midi' ||
                      (entry.category === 'audio_asset' && entry.extension.toLowerCase() === '.wav'));
                  const isActive = activeZipEntryPath === entry.path;
                  return (
                    <tr
                      key={entry.path}
                      className={isActive ? 'bg-sky-950/30' : 'hover:bg-slate-900/40'}
                    >
                      <td className={`py-1.5 px-3 uppercase text-[10px] ${CATEGORY_COLORS[entry.category].text}`}>
                        {CATEGORY_COLORS[entry.category].label}
                      </td>
                      <td className="py-1.5 px-3 text-slate-200">{entry.path}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums text-slate-400">
                        {formatBytesCompact(entry.uncompressedSizeBytes)}
                      </td>
                      <td className="py-1.5 px-3 text-slate-400">
                        {entry.entrySha256 ? `${entry.entrySha256.slice(0, 12)}...` : `CRC:${entry.crc32Hex}`}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {canPreview ? (
                          <button
                            type="button"
                            onClick={() => void handleInspectZipEntry(entry.path, entry.category)}
                            className="text-[10px] px-2 py-0.5 rounded border border-sky-700/70 bg-sky-950/50 hover:bg-sky-900/70 text-sky-300"
                          >
                            {isActive ? 'Viewing' : entry.category === 'midi' ? 'MIDI Roll' : 'Waveform'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MULTI-TRACK MIDI PIANO ROLL & VELOCITY LANE */}
      {midiTimeline && (
        <div className="bg-[#0b101c] border border-sky-800/60 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-sky-300 uppercase tracking-wider flex items-center gap-2">
                <Music className="w-3.5 h-3.5" />
                Multi-Track MIDI Piano Roll (SMF-{midiTimeline.format})
              </h4>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                {midiSourceLabel} · {midiTimeline.bpm} BPM · {midiTimeline.timeSignature} · {midiTimeline.notes.length} notes ·{' '}
                {midiPlayheadSec.toFixed(2)}s / {midiTimeline.durationSeconds.toFixed(2)}s
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hoveredNote && (
                <div className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200 tabular-nums">
                  {midiPitchToLabel(hoveredNote.pitch)} (#{hoveredNote.pitch}) · {hoveredNote.trackName} · CH {hoveredNote.channel} · VEL {hoveredNote.velocity} · {hoveredNote.startSec.toFixed(2)}s–{hoveredNote.endSec.toFixed(2)}s
                </div>
              )}
              <button
                type="button"
                onClick={handleExportMidiCsv}
                className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[11px] font-mono text-slate-300 flex items-center gap-1 transition-colors"
                title="Export MIDI note list as CSV"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => setLoopMidi(l => !l)}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono flex items-center gap-1 transition-colors ${
                  loopMidi
                    ? 'border-sky-500 bg-sky-950/60 text-sky-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
                title="Loop MIDI preview"
              >
                <Repeat className="w-3.5 h-3.5" />
                Loop
              </button>
              <button
                type="button"
                onClick={toggleMidiPlayback}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isPlayingMidi
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                }`}
              >
                {isPlayingMidi ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                {isPlayingMidi ? 'Stop' : midiPlayheadSec > 0 ? 'Resume' : 'Play MIDI Synth'}
              </button>
            </div>
          </div>

          {midiVoiceCapped && (
            <div className="text-[10px] font-mono text-amber-300 bg-amber-950/30 border border-amber-800/60 rounded px-2.5 py-1">
              Preview capped at {MAX_MIDI_PREVIEW_NOTES} scheduled voices from playhead for responsive browser playback.
            </div>
          )}

          {/* Track Toggle Strip (Mute + Solo) */}
          <div className="flex flex-wrap items-center gap-2">
            {midiTimeline.tracks.map(track => {
              const color = TRACK_COLORS[track.trackIndex % TRACK_COLORS.length];
              const audible = isTrackAudible(track.trackIndex);
              const isSolo = soloTrack === track.trackIndex;
              const isTempoOnly = track.isTempoMap && track.noteCount === 0;
              const metaTrack = isOriginalVaultMidi
                ? activeFile.midiForensics?.tracks.find(t => t.trackIndex === track.trackIndex)
                : undefined;

              return (
                <div
                  key={track.trackIndex}
                  className={`inline-flex items-center rounded-md border text-[11px] font-mono overflow-hidden ${
                    isTempoOnly
                      ? 'border-slate-800 bg-slate-950/60 text-slate-500'
                      : audible
                      ? 'border-slate-700 bg-slate-900/90 text-slate-200'
                      : 'border-slate-800 bg-slate-950 text-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isTempoOnly}
                    onClick={() => toggleTrackMute(track.trackIndex)}
                    className={`px-2.5 py-1.5 flex items-center gap-2 transition-colors ${
                      isTempoOnly ? 'cursor-default' : 'hover:bg-slate-800/80'
                    } ${!audible && !isTempoOnly ? 'line-through' : ''}`}
                    title={isTempoOnly ? 'Tempo / Conductor map' : 'Toggle track mute'}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: audible || isTempoOnly ? color : '#334155' }}
                    />
                    <span>
                      #{track.trackIndex} {track.name}
                      {track.channel ? ` (CH ${track.channel})` : ''}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums">{track.noteCount}n</span>
                    {metaTrack && (
                      <span className="text-[10px] text-slate-500 hidden sm:inline">
                        {metaTrack.trackSha256.slice(0, 8)}
                      </span>
                    )}
                    {!isTempoOnly &&
                      (audible ? <Volume2 className="w-3 h-3 text-slate-400" /> : <VolumeX className="w-3 h-3" />)}
                  </button>
                  {!isTempoOnly && (
                    <button
                      type="button"
                      onClick={() => toggleTrackSolo(track.trackIndex)}
                      className={`px-2 py-1.5 border-l border-slate-800 text-[10px] font-bold transition-colors ${
                        isSolo
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                      }`}
                      title="Solo track"
                    >
                      S
                    </button>
                  )}
                </div>
              );
            })}
            {hasTrackFilter && (
              <button
                type="button"
                onClick={() => {
                  setSoloTrack(null);
                  setHiddenTracks(new Set());
                }}
                className="px-2 py-1 rounded text-[10px] font-mono border border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                All On
              </button>
            )}
          </div>

          {/* Scrollable High-DPI Piano Roll + Synchronized Velocity Lane */}
          <div className="space-y-1">
            <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#060912]">
              <canvas
                ref={pianoCanvasRef}
                onMouseMove={handlePianoMouseMove}
                onMouseLeave={() => setHoveredNote(null)}
                onClick={handlePianoClick}
                className="block cursor-crosshair"
                title="Hover notes for details · Click anywhere to seek playhead"
              />
              <div className="border-t border-slate-800/80">
                <canvas ref={velocityCanvasRef} className="block" />
              </div>
            </div>
            <div className="text-[10px] font-mono text-slate-500 flex items-center justify-between">
              <span>Click piano roll to scrub playhead · Hover notes for pitch, channel &amp; velocity</span>
              <span>PPQN {midiTimeline.ppqn}</span>
            </div>
          </div>
        </div>
      )}

      {/* STEREO WAVEFORM & RMS ENVELOPE */}
      {waveformLeft && (
        <div className="bg-[#0b101c] border border-emerald-800/60 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold text-emerald-300 uppercase tracking-wider flex items-center gap-2">
                <AudioLines className="w-3.5 h-3.5" />
                Stereo Waveform &amp; RMS Envelope
              </h4>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                {waveformSourceLabel}
                {waveformPcm
                  ? ` · ${(waveformPcm.sampleRate / 1000).toFixed(1)} kHz · ${wavPlayheadSec.toFixed(2)}s / ${waveformDurationSec.toFixed(2)}s`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-[10px] font-mono text-slate-400 flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-sky-400" /> Left
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-emerald-400" /> Right
                </span>
                <span className="text-amber-400">- - -1.0 dBTP Ref</span>
              </div>
              {waveformPcm && (
                <button
                  type="button"
                  onClick={toggleWavPlayback}
                  className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    isPlayingWav
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                  }`}
                >
                  {isPlayingWav ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                  {isPlayingWav ? 'Stop WAV' : 'Play WAV'}
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#060912]">
            <canvas
              ref={waveformCanvasRef}
              onClick={handleWaveformClick}
              className={`block ${waveformPcm ? 'cursor-pointer' : ''}`}
              title={waveformPcm ? 'Click waveform to seek playhead' : 'Load raw WAV for exact PCM playback'}
            />
          </div>
        </div>
      )}

      {/* Empty Binary Notice (when refreshed on MIDI / DAW without cached bytes) */}
      {!midiTimeline && !waveformLeft && (
        <div className="bg-[#0b101c] border border-dashed border-slate-700 rounded-lg p-8 text-center space-y-3">
          <Music className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-xs text-slate-200 font-semibold">
            Raw binary not cached in this browser session
          </div>
          <p className="text-[11px] text-slate-400 max-w-md mx-auto">
            {midiSourceLabel ||
              'Load the original .mid, .zip, or .wav file from disk to inspect live notes and waveforms without modifying the sealed vault record.'}
          </p>
        </div>
      )}
    </div>
  );
};
