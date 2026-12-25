/**
 * AIM VAULT — Audio Player Bar
 * Plays real uploaded/ingested master audio blobs when present in memory,
 * and falls back seamlessly to a key-matched Web Audio harmonic reference bed for seed records.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Sliders,
  ChevronUp,
} from 'lucide-react';
import { Song, SongVersion } from '../types/aim';
import { aimVaultStore } from '../services/store';
import { getPlayableAudioUrl, getSharedAudioContext } from '../services/audioAnalysis';

interface AudioPlayerBarProps {
  activeSong?: Song;
  activeVersion?: SongVersion;
  onSelectVersion?: (versionId: string) => void;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  activeSong,
  activeVersion,
  onSelectVersion,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(180);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [showVersionPicker, setShowVersionPicker] = useState(false);

  const oscillatorLRef = useRef<OscillatorNode | null>(null);
  const oscillatorRRef = useRef<OscillatorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const refGainNodeRef = useRef<GainNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);

  const currentFile = activeVersion ? aimVaultStore.getFileById(activeVersion.fileId) : undefined;
  const playableBlobUrl = getPlayableAudioUrl(currentFile?.fileId, currentFile?.sha256);

  useEffect(() => {
    if (currentFile?.durationSeconds) {
      setDuration(currentFile.durationSeconds);
    }
  }, [currentFile]);

  const stopPlayback = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (oscillatorLRef.current) {
      try {
        oscillatorLRef.current.stop();
        oscillatorLRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      oscillatorLRef.current = null;
    }
    if (oscillatorRRef.current) {
      try {
        oscillatorRRef.current.stop();
        oscillatorRRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      oscillatorRRef.current = null;
    }
    if (refGainNodeRef.current) {
      try {
        refGainNodeRef.current.disconnect();
      } catch {
        // Safe disconnect
      }
      refGainNodeRef.current = null;
    }
  };

  useEffect(() => {
    stopPlayback();
    setIsPlaying(false);
    setCurrentTime(0);
    pausedAtRef.current = 0;

    if (audioElRef.current) {
      audioElRef.current.currentTime = 0;
    }

    return () => {
      stopPlayback();
    };
  }, [activeSong?.songId, activeVersion?.versionId, playableBlobUrl]);

  const startPlayback = () => {
    const ctx = getSharedAudioContext();

    if (playableBlobUrl) {
      // Genuine uploaded / synthetic WAV/MP3/FLAC playback
      if (!audioElRef.current) {
        audioElRef.current = new Audio();
        audioElRef.current.crossOrigin = 'anonymous';
        mediaSourceRef.current = ctx.createMediaElementSource(audioElRef.current);
        const gain = ctx.createGain();
        mediaSourceRef.current.connect(gain);
        gain.connect(ctx.destination);
        gainNodeRef.current = gain;
      }

      const audio = audioElRef.current;
      if (audio.src !== playableBlobUrl) {
        audio.src = playableBlobUrl;
      }
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.setValueAtTime(isMuted ? 0 : volume, ctx.currentTime);
      }

      audio.currentTime = Math.min(pausedAtRef.current, duration);
      void audio.play();

      const tickAudio = () => {
        if (!audioElRef.current) return;
        const curr = audioElRef.current.currentTime;
        setCurrentTime(curr);
        if (audioElRef.current.ended) {
          stopPlayback();
          setIsPlaying(false);
          setCurrentTime(0);
          pausedAtRef.current = 0;
          return;
        }
        animationFrameRef.current = requestAnimationFrame(tickAudio);
      };
      animationFrameRef.current = requestAnimationFrame(tickAudio);
      return;
    }

    // Fallback reference bed for seed records without local binary WAV in browser storage
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isMuted ? 0 : volume * 0.15, ctx.currentTime);
    gain.connect(ctx.destination);
    refGainNodeRef.current = gain;

    let baseFreq = 440;
    if (activeSong?.dna?.musicalKey.includes('D')) baseFreq = 293.66;
    else if (activeSong?.dna?.musicalKey.includes('A')) baseFreq = 220;
    else if (activeSong?.dna?.musicalKey.includes('G')) baseFreq = 196;
    else if (activeSong?.dna?.musicalKey.includes('Eb')) baseFreq = 311.13;

    const oscL = ctx.createOscillator();
    oscL.type = 'triangle';
    oscL.frequency.setValueAtTime(baseFreq, ctx.currentTime);

    const oscR = ctx.createOscillator();
    oscR.type = 'sine';
    oscR.frequency.setValueAtTime(baseFreq * 1.5, ctx.currentTime);

    const merger = ctx.createChannelMerger(2);
    oscL.connect(merger, 0, 0);
    oscR.connect(merger, 0, 1);
    merger.connect(gain);

    oscL.start();
    oscR.start();

    oscillatorLRef.current = oscL;
    oscillatorRRef.current = oscR;

    startTimeRef.current = ctx.currentTime - pausedAtRef.current;

    const tick = () => {
      const elapsed = ctx.currentTime - startTimeRef.current;
      if (elapsed >= duration) {
        stopPlayback();
        setIsPlaying(false);
        setCurrentTime(0);
        pausedAtRef.current = 0;
        return;
      }
      setCurrentTime(elapsed);
      animationFrameRef.current = requestAnimationFrame(tick);
    };
    animationFrameRef.current = requestAnimationFrame(tick);
  };

  const togglePlay = () => {
    if (isPlaying) {
      if (playableBlobUrl && audioElRef.current) {
        pausedAtRef.current = audioElRef.current.currentTime;
      } else {
        const ctx = getSharedAudioContext();
        pausedAtRef.current = ctx.currentTime - startTimeRef.current;
      }
      stopPlayback();
      setIsPlaying(false);
    } else {
      startPlayback();
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    pausedAtRef.current = val;
    if (isPlaying) {
      if (playableBlobUrl && audioElRef.current) {
        audioElRef.current.currentTime = val;
      } else {
        stopPlayback();
        startPlayback();
      }
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    const ctx = getSharedAudioContext();
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.setValueAtTime(isMuted ? 0 : val, ctx.currentTime);
    }
    if (refGainNodeRef.current) {
      refGainNodeRef.current.gain.setValueAtTime(isMuted ? 0 : val * 0.15, ctx.currentTime);
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const ctx = getSharedAudioContext();
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.setValueAtTime(nextMuted ? 0 : volume, ctx.currentTime);
    }
    if (refGainNodeRef.current) {
      refGainNodeRef.current.gain.setValueAtTime(nextMuted ? 0 : volume * 0.15, ctx.currentTime);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (!activeSong) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#070b14]/95 backdrop-blur-lg border-t border-slate-800 text-slate-200 px-6 py-2.5 shadow-2xl">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        {/* Track & Version Info */}
        <div className="flex items-center gap-3.5 min-w-[220px] max-w-[320px]">
          <div className="w-10 h-10 rounded bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 font-mono text-xs font-semibold shrink-0">
            {activeSong.dna?.bpm ? `${activeSong.dna.bpm}` : 'AIM'}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-100 truncate flex items-center gap-1.5">
              <span>{activeSong.title}</span>
              <span className="text-[10px] text-slate-500 font-mono font-normal">
                {activeSong.isrc || activeSong.songId}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
              <span>{activeSong.artist}</span>
              <span>·</span>
              <span className="text-emerald-400 font-mono truncate">
                {activeVersion?.versionName || 'Active Version'}
              </span>
            </div>
          </div>
        </div>

        {/* Central Controls & Scrubber */}
        <div className="flex-1 max-w-2xl flex flex-col items-center gap-1">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setCurrentTime(0);
                pausedAtRef.current = 0;
                if (isPlaying) {
                  stopPlayback();
                  startPlayback();
                }
              }}
              className="text-slate-400 hover:text-slate-200 transition-colors p-1"
              title="Restart from beginning"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={togglePlay}
              className="w-8 h-8 rounded-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 flex items-center justify-center transition-transform active:scale-95 shadow-sm"
              title={
                isPlaying
                  ? 'Pause'
                  : playableBlobUrl
                  ? 'Play Master Audio File'
                  : 'Play Reference Synthesis (Seed Track)'
              }
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>

            <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
              {playableBlobUrl ? 'Master Stream' : 'Reference Bed'}
            </span>

            {/* Version A/B Selector */}
            {activeSong.versions.length > 1 && (
              <div className="relative">
                <button
                  onClick={() => setShowVersionPicker(!showVersionPicker)}
                  className="px-2 py-0.5 text-[10px] font-mono bg-slate-900 border border-slate-700/80 hover:border-slate-600 rounded text-slate-300 flex items-center gap-1"
                  title="Switch between song versions for A/B listening"
                >
                  <Sliders className="w-2.5 h-2.5 text-sky-400" />
                  A/B ({activeSong.versions.length})
                  <ChevronUp className={`w-2.5 h-2.5 transition-transform ${showVersionPicker ? 'rotate-180' : ''}`} />
                </button>

                {showVersionPicker && (
                  <div className="absolute bottom-full mb-2 left-0 w-64 bg-slate-900 border border-slate-700 rounded-lg shadow-xl p-1 z-50">
                    <div className="text-[10px] font-mono text-slate-400 px-2 py-1 uppercase tracking-wider">
                      Select Version for A/B:
                    </div>
                    {activeSong.versions.map(v => (
                      <button
                        key={v.versionId}
                        onClick={() => {
                          onSelectVersion?.(v.versionId);
                          setShowVersionPicker(false);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded text-xs truncate flex items-center justify-between ${
                          v.versionId === activeVersion?.versionId
                            ? 'bg-emerald-500/10 text-emerald-300 font-medium'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{v.versionName}</span>
                        <span className="text-[9px] font-mono text-slate-500 ml-1 shrink-0">{v.relationshipToParent}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Timecode & Scrubber */}
          <div className="w-full flex items-center gap-2 text-[10px] font-mono text-slate-400">
            <span className="w-10 text-right tabular-nums">{formatTime(currentTime)}</span>
            <input
              type="range"
              min="0"
              max={duration}
              step="0.1"
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
            />
            <span className="w-10 tabular-nums">{formatTime(duration)}</span>
          </div>
        </div>

        {/* Forensic Telemetry & Volume */}
        <div className="hidden md:flex items-center gap-4 min-w-[200px] justify-end">
          {currentFile?.qualityMetrics && (
            <div className="flex items-center gap-2 text-[10px] font-mono">
              <div className="text-right">
                <div className="text-slate-400">LUFS</div>
                <div className={`tabular-nums font-semibold ${currentFile.qualityMetrics.integratedLUFS > -13 ? 'text-amber-400' : 'text-slate-200'}`}>
                  {currentFile.qualityMetrics.integratedLUFS.toFixed(1)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-slate-400">PEAK</div>
                <div className={`tabular-nums font-semibold ${currentFile.qualityMetrics.truePeakDb > -1.0 ? 'text-rose-400' : 'text-slate-200'}`}>
                  {currentFile.qualityMetrics.truePeakDb.toFixed(1)} dBTP
                </div>
              </div>
            </div>
          )}

          {/* Volume Control */}
          <div className="flex items-center gap-1.5">
            <button onClick={toggleMute} className="text-slate-400 hover:text-slate-200 p-1">
              {isMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              className="w-16 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
