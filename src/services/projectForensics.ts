/**
 * AIM VAULT — Multi-Track MIDI & Raw DAW Project ZIP Forensic Analyzer
 *
 * Parses Standard MIDI Files (.mid, .midi, .smf) and PKZIP DAW project archives
 * (.zip) entirely in memory with cryptographic SHA-256 per-track / per-entry
 * fingerprinting, Merkle-style manifest digests, and strict archive hardening
 * (path-traversal rejection, ZIP bomb bounds, encrypted entry handling).
 */

import {
  DawArchiveEntry,
  DawArchiveEntryCategory,
  DawProjectForensics,
  DawprojectPluginSummary,
  DawprojectTrackSummary,
  DawprojectXmlSummary,
  MidiForensics,
  MidiTrackSummary,
} from '../types/aim';
import { calculateSha256 } from './crypto';
import { buildZipArchive, computeCrc32 } from './zipExport';

export type IngestAssetKind = 'audio_master' | 'midi_multitrack' | 'daw_project_archive';

export const MAX_DAW_ZIP_BYTES = 100 * 1024 * 1024; // 100 MB archive ceiling
export const MAX_DAW_ZIP_ENTRIES = 500; // cap stored entry manifest rows
export const MAX_DAW_DEFLATE_ENTRY_BYTES = 16 * 1024 * 1024; // 16 MB per entry decompression cap
export const MAX_DAW_TOTAL_UNCOMPRESSED_BYTES = 256 * 1024 * 1024; // 256 MB total budget

export const ACCEPTED_INGEST_EXTENSIONS =
  'audio/*,.wav,.flac,.mp3,.m4a,.aac,.ogg,.mid,.midi,.smf,.zip,.dawproject,audio/midi,audio/x-midi,application/zip,application/x-zip-compressed';

const MIDI_EXTENSIONS = new Set(['mid', 'midi', 'smf', 'kar']);
const ZIP_EXTENSIONS = new Set(['zip', 'dawproject']);
const PROJECT_EXTENSIONS = new Set([
  'als',
  'adg',
  'adv',
  'alp',
  'flp',
  'ptx',
  'ptf',
  'cpr',
  'npr',
  'song',
  'rpp',
  'rpp-bak',
  'bwproject',
  'reason',
  'logicx',
  'band',
  'aup3',
  'sesx',
]);
const AUDIO_EXTENSIONS = new Set([
  'wav',
  'bwf',
  'aif',
  'aiff',
  'flac',
  'mp3',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'caf',
  'w64',
]);
const PRESET_EXTENSIONS = new Set([
  'fxp',
  'fxb',
  'fst',
  'vstpreset',
  'aupreset',
  'nki',
  'nkm',
  'nksf',
  'sbf',
  'xml',
  'json',
]);
const ARTWORK_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'svg']);

function getExtension(filename: string): string {
  const clean = filename.split('/').pop() || filename;
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function detectIngestAssetKind(fileOrName: File | string): IngestAssetKind {
  const name = typeof fileOrName === 'string' ? fileOrName : fileOrName.name;
  const mime = typeof fileOrName === 'string' ? '' : (fileOrName.type || '').toLowerCase();
  const ext = getExtension(name);

  if (MIDI_EXTENSIONS.has(ext) || mime === 'audio/midi' || mime === 'audio/x-midi') {
    return 'midi_multitrack';
  }
  if (
    ZIP_EXTENSIONS.has(ext) ||
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed'
  ) {
    return 'daw_project_archive';
  }
  return 'audio_master';
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeTextSafe(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: false })
      .decode(bytes)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim();
  } catch {
    return readAscii(bytes, 0, Math.min(bytes.length, 64))
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .trim();
  }
}

function readVlq(bytes: Uint8Array, start: number, limit: number): { value: number; next: number } {
  let value = 0;
  let pos = start;
  for (let i = 0; i < 4 && pos < limit; i++) {
    const b = bytes[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) {
      return { value, next: pos };
    }
  }
  return { value, next: pos };
}

/**
 * Parses a Standard MIDI File (SMF Format 0, 1, or 2) and computes per-track SHA-256
 * hashes plus a canonical structural SHA-256 fingerprint.
 */
export async function analyzeMidiBytes(
  rawBytes: Uint8Array,
  filename = 'sequence.mid'
): Promise<MidiForensics> {
  if (rawBytes.byteLength < 14) {
    throw new Error(`Invalid MIDI file "${filename}": file is smaller than the 14-byte MThd header.`);
  }

  const headerMagic = readAscii(rawBytes, 0, 4);
  if (headerMagic !== 'MThd') {
    throw new Error(`Invalid MIDI file "${filename}": missing MThd header signature.`);
  }

  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  const headerLen = view.getUint32(4, false);
  if (headerLen < 6 || 8 + headerLen > rawBytes.byteLength) {
    throw new Error(`Invalid MIDI file "${filename}": corrupted MThd header length (${headerLen}).`);
  }

  const rawFormat = view.getUint16(8, false);
  if (rawFormat !== 0 && rawFormat !== 1 && rawFormat !== 2) {
    throw new Error(`Unsupported MIDI SMF format (${rawFormat}) in "${filename}". Expected 0, 1, or 2.`);
  }
  const format = rawFormat as 0 | 1 | 2;
  const declaredTrackCount = view.getUint16(10, false);
  const division = view.getUint16(12, false);
  const warnings: string[] = [];

  let ticksPerQuarterNote = 480;
  if ((division & 0x8000) !== 0) {
    const fpsRaw = (division >> 8) & 0xff;
    const fps = fpsRaw === 0xe3 ? 29.97 : fpsRaw > 127 ? 256 - fpsRaw : fpsRaw;
    const ticksPerFrame = Math.max(1, division & 0xff);
    ticksPerQuarterNote = Math.max(24, Math.round(fps * ticksPerFrame));
    warnings.push(`SMPTE timecode division detected (${fps} fps, ${ticksPerFrame} tpf); approximated PPQN=${ticksPerQuarterNote}.`);
  } else {
    ticksPerQuarterNote = Math.max(1, division);
  }

  const tracks: MidiTrackSummary[] = [];
  const channelsSet = new Set<number>();
  const tempoEvents: { tick: number; microsecondsPerQuarter: number }[] = [];
  let maxTrackTicks = 0;
  let totalNoteOnEvents = 0;
  let totalControlChanges = 0;
  let timeSignature = '4/4';
  let sawTimeSig = false;

  let offset = 8 + headerLen;
  let trackIndex = 0;

  while (offset + 8 <= rawBytes.byteLength) {
    const chunkId = readAscii(rawBytes, offset, 4);
    const chunkLen = view.getUint32(offset + 4, false);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLen;

    if (chunkEnd > rawBytes.byteLength) {
      warnings.push(
        `Truncated chunk "${chunkId}" at byte ${offset} (declared ${chunkLen} bytes, ${rawBytes.byteLength - chunkStart} available).`
      );
      break;
    }

    if (chunkId === 'MTrk') {
      const trackSlice = rawBytes.subarray(chunkStart, chunkEnd);
      const trackSha256 = await calculateSha256(trackSlice);

      let pos = 0;
      let runningStatus = 0;
      let tick = 0;
      let noteCount = 0;
      let eventCount = 0;
      let trackName = '';
      let instrument = '';
      let hasLyrics = false;
      let hasTempo = false;
      const trackChannels = new Set<number>();

      while (pos < trackSlice.length) {
        const delta = readVlq(trackSlice, pos, trackSlice.length);
        pos = delta.next;
        tick += delta.value;
        if (pos >= trackSlice.length) break;

        let status = trackSlice[pos];
        if (status < 0x80) {
          if (runningStatus === 0) {
            warnings.push(`Track ${trackIndex}: unexpected running status byte at offset ${pos}.`);
            break;
          }
          status = runningStatus;
        } else {
          pos += 1;
          if (status < 0xf0) {
            runningStatus = status;
          }
        }

        eventCount += 1;

        if (status === 0xff) {
          // Meta Event
          if (pos >= trackSlice.length) break;
          const metaType = trackSlice[pos++];
          const lenRes = readVlq(trackSlice, pos, trackSlice.length);
          pos = lenRes.next;
          const dataEnd = Math.min(trackSlice.length, pos + lenRes.value);
          const metaData = trackSlice.subarray(pos, dataEnd);
          pos = dataEnd;

          if (metaType === 0x03 && !trackName) {
            trackName = decodeTextSafe(metaData).slice(0, 80);
          } else if (metaType === 0x04 && !instrument) {
            instrument = decodeTextSafe(metaData).slice(0, 80);
          } else if (metaType === 0x05) {
            hasLyrics = true;
          } else if (metaType === 0x51 && metaData.length >= 3) {
            const uspq = (metaData[0] << 16) | (metaData[1] << 8) | metaData[2];
            if (uspq > 0) {
              tempoEvents.push({ tick, microsecondsPerQuarter: uspq });
              hasTempo = true;
            }
          } else if (metaType === 0x58 && metaData.length >= 2 && !sawTimeSig) {
            const numerator = metaData[0];
            const denominator = Math.pow(2, metaData[1]);
            timeSignature = `${numerator}/${denominator}`;
            sawTimeSig = true;
          } else if (metaType === 0x2f) {
            break; // End of Track
          }
        } else if (status === 0xf0 || status === 0xf7) {
          // SysEx Event
          const lenRes = readVlq(trackSlice, pos, trackSlice.length);
          pos = Math.min(trackSlice.length, lenRes.next + lenRes.value);
        } else {
          // Channel Voice Message
          const eventType = status & 0xf0;
          const channel = (status & 0x0f) + 1; // 1-16
          trackChannels.add(channel);
          channelsSet.add(channel);

          const dataLen = eventType === 0xc0 || eventType === 0xd0 ? 1 : 2;
          const d1 = pos < trackSlice.length ? trackSlice[pos] : 0;
          const d2 = dataLen === 2 && pos + 1 < trackSlice.length ? trackSlice[pos + 1] : 0;
          pos = Math.min(trackSlice.length, pos + dataLen);

          if (eventType === 0x90 && d2 > 0) {
            noteCount += 1;
            totalNoteOnEvents += 1;
          } else if (eventType === 0xb0) {
            totalControlChanges += 1;
          }
          // Suppress unused d1 warning when keeping parser strict
          void d1;
        }
      }

      if (tick > maxTrackTicks) {
        maxTrackTicks = tick;
      }

      const firstChannel =
        trackChannels.size > 0 ? Array.from(trackChannels).sort((a, b) => a - b)[0] : undefined;

      tracks.push({
        trackIndex,
        name: trackName || (hasTempo && noteCount === 0 ? 'Tempo / Conductor Map' : `Track ${trackIndex + 1}`),
        channel: firstChannel,
        instrument: instrument || undefined,
        noteCount,
        eventCount,
        trackSha256,
        hasLyrics,
        isTempoMap: hasTempo && noteCount === 0,
      });

      trackIndex += 1;
    }

    offset = chunkEnd;
  }

  if (tracks.length === 0) {
    throw new Error(`Invalid MIDI file "${filename}": no MTrk track chunks found.`);
  }
  if (tracks.length !== declaredTrackCount) {
    warnings.push(
      `Header declared ${declaredTrackCount} track(s), parsed ${tracks.length} valid MTrk chunk(s).`
    );
  }

  // Compute accurate duration from tempo map
  tempoEvents.sort((a, b) => a.tick - b.tick);
  let durationSeconds = 0;
  let currentTick = 0;
  let currentUspq = 500000; // Default 120 BPM

  for (const te of tempoEvents) {
    if (te.tick > currentTick) {
      const dt = te.tick - currentTick;
      durationSeconds += (dt / ticksPerQuarterNote) * (currentUspq / 1_000_000);
      currentTick = te.tick;
    }
    currentUspq = te.microsecondsPerQuarter;
  }
  if (maxTrackTicks > currentTick) {
    durationSeconds += ((maxTrackTicks - currentTick) / ticksPerQuarterNote) * (currentUspq / 1_000_000);
  }

  const initialUspq = tempoEvents[0]?.microsecondsPerQuarter || 500000;
  const estimatedBpm = Math.round((60_000_000 / initialUspq) * 10) / 10;

  // Canonical structural SHA-256 over format, PPQN, tempo/time-sig, and per-track digests
  const structuralPayload = JSON.stringify({
    schema: 'aim-midi-structural/1.0',
    format,
    ticksPerQuarterNote,
    estimatedBpm,
    timeSignature,
    totalNoteOnEvents,
    tracks: tracks.map(t => ({
      i: t.trackIndex,
      notes: t.noteCount,
      events: t.eventCount,
      ch: t.channel ?? null,
      sha256: t.trackSha256,
    })),
  });
  const structuralSha256 = await calculateSha256(structuralPayload);

  return {
    format,
    trackCount: tracks.length,
    ticksPerQuarterNote,
    durationSeconds: Math.max(0.1, Math.round(durationSeconds * 100) / 100),
    estimatedBpm,
    timeSignature,
    totalNoteOnEvents,
    totalControlChanges,
    channelsUsed: Array.from(channelsSet).sort((a, b) => a - b),
    structuralSha256,
    tracks,
    technicalWarnings: warnings,
  };
}

export async function analyzeMidiFile(file: File): Promise<MidiForensics> {
  const buffer = await file.arrayBuffer();
  return analyzeMidiBytes(new Uint8Array(buffer), file.name);
}

/**
 * Validates archive entry paths strictly against path traversal, drive letters, and control chars.
 */
function assertSafeArchiveEntryPath(rawPath: string): string {
  if (/[\u0000-\u001f\u007f]/.test(rawPath)) {
    throw new Error(`Security rejection: ZIP entry contains illegal control character.`);
  }
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Security rejection: ZIP entry uses absolute path "${rawPath}".`);
  }
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (seg === '..') {
      throw new Error(`Security rejection: ZIP path traversal detected in "${rawPath}".`);
    }
  }
  return normalized.replace(/^(\.\/)+/, '');
}

function classifyDawEntry(entryPath: string): DawArchiveEntryCategory {
  const lower = entryPath.toLowerCase();
  const ext = getExtension(lower);

  const baseName = lower.split('/').pop() || lower;
  if (
    PROJECT_EXTENSIONS.has(ext) ||
    baseName === 'project.xml' ||
    baseName === 'metadata.xml' ||
    lower.includes('.logicx/alternatives/') ||
    lower.endsWith('projectdata')
  ) {
    return 'project_file';
  }
  if (MIDI_EXTENSIONS.has(ext)) return 'midi';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio_asset';
  if (PRESET_EXTENSIONS.has(ext)) return 'plugin_preset';
  if (ARTWORK_EXTENSIONS.has(ext)) return 'artwork';
  if (lower.includes('automation') || lower.includes('envelope')) return 'automation';
  return 'other';
}

function detectDawFromPaths(paths: string[]): DawProjectForensics['detectedDaw'] {
  const lowerPaths = paths.map(p => p.toLowerCase());
  const exts = new Set(lowerPaths.map(getExtension));
  const baseNames = new Set(lowerPaths.map(p => p.split('/').pop() || p));

  if (baseNames.has('project.xml')) {
    return 'DAWproject Open Standard';
  }
  if (exts.has('als') || exts.has('adg') || exts.has('adv') || lowerPaths.some(p => p.includes('ableton project info'))) {
    return 'Ableton Live';
  }
  if (exts.has('flp')) return 'FL Studio';
  if (lowerPaths.some(p => p.includes('.logicx')) || lowerPaths.some(p => p.endsWith('projectdata'))) {
    return 'Logic Pro';
  }
  if (exts.has('ptx') || exts.has('ptf') || lowerPaths.some(p => p.includes('session file backups'))) {
    return 'Pro Tools';
  }
  if (exts.has('cpr') || exts.has('npr')) return 'Cubase / Nuendo';
  if (exts.has('song')) return 'Studio One';
  if (exts.has('rpp') || exts.has('rpp-bak')) return 'Reaper';
  if (exts.has('bwproject')) return 'Bitwig Studio';
  if (exts.has('reason')) return 'Reason';
  return 'Multi-DAW / Generic Project';
}

function readXmlAttr(tag: string, attr: string): string | undefined {
  const re = new RegExp(`\\b${attr}\\s*=\\s*"([^"]*)"`, 'i');
  const m = tag.match(re);
  return m ? decodeXmlEntities(m[1]) : undefined;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function readXmlElementText(xml: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([^<]{1,200})</${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : undefined;
}

/**
 * Pure TypeScript, XXE-safe parser for Open DAWproject (`project.xml` + optional `metadata.xml`).
 * Extracts host DAW app, tempo/time signature, track topology, VST/CLAP/AU/Built-In plugin chain,
 * and embedded XML note count.
 */
export function parseDawprojectXml(
  projectXml: string,
  metadataXml?: string
): DawprojectXmlSummary {
  const projectTag = projectXml.match(/<Project\b[^>]*>/i)?.[0] || '';
  const appTag = projectXml.match(/<Application\b[^>]*>/i)?.[0] || '';
  const tempoTag = projectXml.match(/<Tempo\b[^>]*>/i)?.[0] || '';
  const timeSigTag = projectXml.match(/<TimeSignature\b[^>]*>/i)?.[0] || '';

  const tempoVal = Number(readXmlAttr(tempoTag, 'value'));
  const tsNum = readXmlAttr(timeSigTag, 'numerator');
  const tsDen = readXmlAttr(timeSigTag, 'denominator');

  const tracks: DawprojectTrackSummary[] = [];
  const trackRegex = /<Track\b([^>]*)>([\s\S]*?)<\/Track>/gi;
  let tm: RegExpExecArray | null;
  let trackFallbackIdx = 0;
  while ((tm = trackRegex.exec(projectXml)) !== null && tracks.length < 128) {
    const attrs = tm[1];
    const body = tm[2];
    const channelTag = body.match(/<Channel\b[^>]*>/i)?.[0] || '';
    tracks.push({
      id: readXmlAttr(attrs, 'id') || `track-${trackFallbackIdx}`,
      name: readXmlAttr(attrs, 'name') || `Track ${trackFallbackIdx + 1}`,
      contentType: readXmlAttr(attrs, 'contentType') || 'audio',
      role: readXmlAttr(channelTag, 'role'),
    });
    trackFallbackIdx += 1;
  }

  const plugins: DawprojectPluginSummary[] = [];
  const seenPlugins = new Set<string>();
  const pluginTagMap: { tag: string; format: DawprojectPluginSummary['format'] }[] = [
    { tag: 'Vst3Plugin', format: 'VST3' },
    { tag: 'Vst2Plugin', format: 'VST2' },
    { tag: 'AuPlugin', format: 'AU' },
    { tag: 'ClapPlugin', format: 'CLAP' },
    { tag: 'Equalizer', format: 'Built-In' },
    { tag: 'Compressor', format: 'Built-In' },
    { tag: 'Limiter', format: 'Built-In' },
    { tag: 'NoiseGate', format: 'Built-In' },
  ];

  for (const { tag, format } of pluginTagMap) {
    const re = new RegExp(`<${tag}\\b([^>]*)>`, 'gi');
    let pm: RegExpExecArray | null;
    while ((pm = re.exec(projectXml)) !== null && plugins.length < 128) {
      const name = readXmlAttr(pm[1], 'deviceName') || readXmlAttr(pm[1], 'name') || tag;
      const deviceId = readXmlAttr(pm[1], 'deviceID') || readXmlAttr(pm[1], 'id');
      const dedupeKey = `${format}:${name}:${deviceId || ''}`;
      if (!seenPlugins.has(dedupeKey)) {
        seenPlugins.add(dedupeKey);
        plugins.push({ format, name, deviceId });
      }
    }
  }

  const noteMatches = projectXml.match(/<Note\b[^>]*\bkey\s*=/gi);
  const embeddedXmlNoteCount = noteMatches ? noteMatches.length : 0;

  return {
    schemaVersion: readXmlAttr(projectTag, 'version') || '1.0',
    applicationName: readXmlAttr(appTag, 'name'),
    applicationVersion: readXmlAttr(appTag, 'version'),
    title: metadataXml ? readXmlElementText(metadataXml, 'Title') : undefined,
    artist: metadataXml ? readXmlElementText(metadataXml, 'Artist') : undefined,
    tempoBpm: Number.isFinite(tempoVal) && tempoVal > 0 ? tempoVal : undefined,
    timeSignature: tsNum && tsDen ? `${tsNum}/${tsDen}` : undefined,
    tracks,
    plugins,
    embeddedXmlNoteCount,
  };
}

/**
 * Safely inflates raw DEFLATE bytes (ZIP method 8) with a strict output byte ceiling
 * to protect against ZIP bombs.
 */
async function safeInflateRawWithLimit(
  compressedBytes: Uint8Array,
  maxBytes: number
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') {
    return null;
  }
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressedBytes.byteLength);
    copy.set(compressedBytes);
    const writePromise = writer.write(copy).then(() => writer.close());

    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel('Decompression limit exceeded');
          return null;
        }
        chunks.push(value);
      }
    }

    await writePromise;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Safely inspects a PKZIP raw DAW project archive, rejecting path traversal / ZIP bombs,
 * detecting DAW signature, computing per-entry SHA-256 digests, and sealing a Merkle-style
 * manifest SHA-256 over the sorted archive structure.
 */
export async function analyzeDawProjectZipBytes(
  rawBytes: Uint8Array,
  filename = 'project.zip'
): Promise<DawProjectForensics> {
  if (rawBytes.byteLength > MAX_DAW_ZIP_BYTES) {
    throw new Error(
      `DAW archive "${filename}" exceeds the ${Math.round(MAX_DAW_ZIP_BYTES / 1024 / 1024)} MB client-side forensic limit.`
    );
  }
  if (rawBytes.byteLength < 22) {
    throw new Error(`Invalid ZIP archive "${filename}": smaller than minimum 22-byte EOCD record.`);
  }

  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);

  // Locate End of Central Directory (PK\x05\x06) scanning backwards
  const minEocdOffset = Math.max(0, rawBytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = rawBytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Invalid ZIP archive "${filename}": missing End of Central Directory (EOCD) signature.`);
  }

  const totalEntriesDeclared = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdOffset + cdSize > rawBytes.byteLength) {
    throw new Error(`Invalid ZIP archive "${filename}": Central Directory extends beyond EOF.`);
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const warnings: string[] = [];
  const entries: DawArchiveEntry[] = [];
  const allPaths: string[] = [];
  const projectFiles: string[] = [];

  let totalUncompressedBytes = 0;
  let totalCompressedBytes = 0;
  let audioAssetCount = 0;
  let midiAssetCount = 0;
  let pluginOrPresetCount = 0;
  let encryptedEntriesCount = 0;
  let skippedOversizeEntries = 0;

  let pos = cdOffset;
  let parsedCount = 0;

  while (pos + 46 <= rawBytes.byteLength && parsedCount < totalEntriesDeclared) {
    if (view.getUint32(pos, true) !== 0x02014b50) {
      warnings.push(`Stopped parsing Central Directory at offset ${pos}: unexpected signature.`);
      break;
    }

    const flags = view.getUint16(pos + 8, true);
    const compressionMethod = view.getUint16(pos + 10, true);
    const crc32 = view.getUint32(pos + 16, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const fileNameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > rawBytes.byteLength) {
      warnings.push(`Truncated filename in Central Directory entry #${parsedCount}.`);
      break;
    }

    const rawName = decoder.decode(rawBytes.subarray(nameStart, nameEnd));
    pos = nameEnd + extraLen + commentLen;
    parsedCount += 1;

    // Security check runs on ALL entries, including directories
    const safePath = assertSafeArchiveEntryPath(rawName);
    if (!safePath || safePath.endsWith('/')) {
      continue;
    }

    allPaths.push(safePath);
    const category = classifyDawEntry(safePath);
    const ext = getExtension(safePath);

    if (category === 'project_file') projectFiles.push(safePath);
    if (category === 'audio_asset') audioAssetCount += 1;
    if (category === 'midi') midiAssetCount += 1;
    if (category === 'plugin_preset') pluginOrPresetCount += 1;

    totalCompressedBytes += compressedSize;
    totalUncompressedBytes += uncompressedSize;

    if (totalUncompressedBytes > MAX_DAW_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error(
        `Security rejection: archive "${filename}" uncompressed size exceeds ${Math.round(MAX_DAW_TOTAL_UNCOMPRESSED_BYTES / 1024 / 1024)} MB safety limit.`
      );
    }

    const isEncrypted = (flags & 0x01) !== 0;
    let entrySha256: string | undefined;

    if (isEncrypted) {
      encryptedEntriesCount += 1;
    } else if (
      localHeaderOffset + 30 <= rawBytes.byteLength &&
      view.getUint32(localHeaderOffset, true) === 0x04034b50
    ) {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;

      if (dataEnd <= rawBytes.byteLength) {
        const entryRaw = rawBytes.subarray(dataStart, dataEnd);
        if (compressionMethod === 0) {
          if (entryRaw.byteLength <= MAX_DAW_DEFLATE_ENTRY_BYTES) {
            entrySha256 = await calculateSha256(entryRaw);
          } else {
            skippedOversizeEntries += 1;
          }
        } else if (compressionMethod === 8) {
          if (uncompressedSize <= MAX_DAW_DEFLATE_ENTRY_BYTES) {
            const inflated = await safeInflateRawWithLimit(entryRaw, MAX_DAW_DEFLATE_ENTRY_BYTES);
            if (inflated) {
              entrySha256 = await calculateSha256(inflated);
            }
          } else {
            skippedOversizeEntries += 1;
          }
        }
      }
    }

    if (entries.length < MAX_DAW_ZIP_ENTRIES) {
      entries.push({
        path: safePath,
        extension: ext ? `.${ext}` : '',
        category,
        compressedSizeBytes: compressedSize,
        uncompressedSizeBytes: uncompressedSize,
        crc32Hex: crc32.toString(16).padStart(8, '0'),
        compressionMethod,
        entrySha256,
      });
    }
  }

  if (allPaths.length === 0) {
    throw new Error(`DAW archive "${filename}" contains no file entries.`);
  }

  if (allPaths.length > MAX_DAW_ZIP_ENTRIES) {
    warnings.push(
      `Archive contains ${allPaths.length} files; manifest detail table capped at first ${MAX_DAW_ZIP_ENTRIES} entries.`
    );
  }
  if (encryptedEntriesCount > 0) {
    warnings.push(`${encryptedEntriesCount} encrypted entry/entries could not be hashed internally.`);
  }
  if (skippedOversizeEntries > 0) {
    warnings.push(
      `${skippedOversizeEntries} entry/entries exceeded ${Math.round(MAX_DAW_DEFLATE_ENTRY_BYTES / 1024 / 1024)} MB per-file hash budget (CRC-32 retained).`
    );
  }

  const detectedDaw = detectDawFromPaths(allPaths);
  if (projectFiles.length === 0) {
    warnings.push(
      'No known native DAW project file (.als, .flp, .logicx, .ptx, .cpr, .song, .rpp) detected; indexed as generic project bundle.'
    );
  }

  let dawprojectMetadata: DawprojectXmlSummary | undefined;
  const projectXmlPath = allPaths.find(p => (p.toLowerCase().split('/').pop() || p) === 'project.xml');
  if (projectXmlPath) {
    const projectXmlBytes = await extractZipEntryBytes(rawBytes, projectXmlPath);
    if (projectXmlBytes) {
      const metadataXmlPath = allPaths.find(p => (p.toLowerCase().split('/').pop() || p) === 'metadata.xml');
      const metadataXmlBytes = metadataXmlPath
        ? await extractZipEntryBytes(rawBytes, metadataXmlPath)
        : null;
      const projectXmlText = decoder.decode(projectXmlBytes);
      const metadataXmlText = metadataXmlBytes ? decoder.decode(metadataXmlBytes) : undefined;
      dawprojectMetadata = parseDawprojectXml(projectXmlText, metadataXmlText);
    }
  }

  // Deterministic sorted Merkle-style manifest SHA-256 over all recorded entries
  const sortedManifest = [...entries]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(e => ({
      path: e.path,
      crc32: e.crc32Hex,
      size: e.uncompressedSizeBytes,
      method: e.compressionMethod,
      sha256: e.entrySha256 || null,
    }));

  const manifestSha256 = await calculateSha256(
    JSON.stringify({
      schema: 'aim-daw-manifest/1.0',
      detectedDaw,
      entryCount: allPaths.length,
      entries: sortedManifest,
    })
  );

  // Quick CRC32 sanity note for very large ZIPs skipped cleanly
  void computeCrc32;

  return {
    detectedDaw,
    projectFiles,
    entryCount: allPaths.length,
    totalUncompressedBytes,
    totalCompressedBytes,
    audioAssetCount,
    midiAssetCount,
    pluginOrPresetCount,
    manifestSha256,
    encryptedEntriesCount,
    skippedOversizeEntries,
    entries,
    dawprojectMetadata,
    technicalWarnings: warnings,
  };
}

export async function analyzeDawProjectZipFile(file: File): Promise<DawProjectForensics> {
  const buffer = await file.arrayBuffer();
  return analyzeDawProjectZipBytes(new Uint8Array(buffer), file.name);
}

// =============================================================================
// Synthetic Binary Test Generators (Real SMF Format 1 MIDI & Ableton-style ZIP)
// =============================================================================

function encodeVlq(value: number): number[] {
  const bytes = [value & 0x7f];
  let v = value >>> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function encodeAscii(str: string): number[] {
  return Array.from(str).map(ch => ch.charCodeAt(0) & 0x7f);
}

function buildMidiTrackChunk(events: number[]): Uint8Array {
  const withEot = [...events, 0x00, 0xff, 0x2f, 0x00];
  const out = new Uint8Array(8 + withEot.length);
  out.set([0x4d, 0x54, 0x72, 0x6b], 0); // "MTrk"
  const view = new DataView(out.buffer);
  view.setUint32(4, withEot.length, false);
  out.set(withEot, 8);
  return out;
}

function metaTextEvent(delta: number, type: number, text: string): number[] {
  const chars = encodeAscii(text);
  return [...encodeVlq(delta), 0xff, type, ...encodeVlq(chars.length), ...chars];
}

function notePair(deltaOn: number, channel: number, note: number, velocity: number, durationTicks: number): number[] {
  return [
    ...encodeVlq(deltaOn),
    0x90 | (channel & 0x0f),
    note & 0x7f,
    velocity & 0x7f,
    ...encodeVlq(durationTicks),
    0x80 | (channel & 0x0f),
    note & 0x7f,
    0x40,
  ];
}

/**
 * Generates a genuine SMF Format 1 multi-track MIDI binary file containing:
 *  - Track 0: Conductor / Tempo Map (124 BPM, 4/4)
 *  - Track 1: Lead Synth melody (channel 1)
 *  - Track 2: Sub Bass line (channel 2)
 *  - Track 3: Drum Grid (channel 10)
 */
export function buildSyntheticMultiTrackMidiBytes(): Uint8Array {
  const ppqn = 480;
  const uspq = Math.round(60_000_000 / 124); // ~483871 (124 BPM)

  const header = new Uint8Array(14);
  header.set([0x4d, 0x54, 0x68, 0x64], 0); // "MThd"
  const hv = new DataView(header.buffer);
  hv.setUint32(4, 6, false);
  hv.setUint16(8, 1, false); // Format 1 (multi-track synchronous)
  hv.setUint16(10, 4, false); // 4 tracks
  hv.setUint16(12, ppqn, false);

  const track0 = buildMidiTrackChunk([
    ...metaTextEvent(0, 0x03, 'AIM Vault Tempo Map'),
    0x00,
    0xff,
    0x58,
    0x04,
    0x04,
    0x02,
    0x18,
    0x08, // 4/4 time
    0x00,
    0xff,
    0x51,
    0x03,
    (uspq >> 16) & 0xff,
    (uspq >> 8) & 0xff,
    uspq & 0xff,
  ]);

  const track1 = buildMidiTrackChunk([
    ...metaTextEvent(0, 0x03, 'Lead Synth Arp'),
    ...metaTextEvent(0, 0x04, 'Juno-106 Poly'),
    ...notePair(0, 0, 69, 102, 240), // A4
    ...notePair(0, 0, 72, 98, 240), // C5
    ...notePair(0, 0, 76, 108, 240), // E5
    ...notePair(0, 0, 79, 96, 480), // G5
  ]);

  const track2 = buildMidiTrackChunk([
    ...metaTextEvent(0, 0x03, 'Analog Sub Bass'),
    ...metaTextEvent(0, 0x04, 'Moog Sub 37'),
    ...notePair(0, 1, 45, 114, 960), // A2
    ...notePair(0, 1, 48, 110, 960), // C3
  ]);

  const track3 = buildMidiTrackChunk([
    ...metaTextEvent(0, 0x03, 'Drum Rack'),
    ...metaTextEvent(0, 0x04, 'TR-808 Core'),
    ...notePair(0, 9, 36, 120, 120), // Kick
    ...notePair(120, 9, 42, 85, 120), // Hi-hat
    ...notePair(120, 9, 38, 112, 120), // Snare
    ...notePair(120, 9, 42, 88, 120), // Hi-hat
  ]);

  const parts = [header, track0, track1, track2, track3];
  const totalLen = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

export function generateSyntheticMultiTrackMidiFile(
  filename = 'aim_demo_multitrack_124bpm.mid'
): File {
  const bytes = buildSyntheticMultiTrackMidiBytes();
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  return new File([safeCopy.buffer], filename, { type: 'audio/midi' });
}

/**
 * Generates a realistic Ableton Live-structured raw DAW project `.zip` archive in memory
 * containing project XML (`.als`), multi-track MIDI, sample stub, and synth preset JSON.
 */
export function buildSyntheticDawProjectZipBytes(): Uint8Array {
  const midiBytes = buildSyntheticMultiTrackMidiBytes();
  const projectXml = `<?xml version="1.0" encoding="UTF-8"?>\n<Ableton MajorVersion="5" MinorVersion="12.0_12049" Creator="Ableton Live 12.0">\n  <LiveSet>\n    <Tracks>\n      <MidiTrack Id="1" Name="Lead Synth Arp" />\n      <MidiTrack Id="2" Name="Analog Sub Bass" />\n      <AudioTrack Id="3" Name="Vocal Take 01" />\n    </Tracks>\n  </LiveSet>\n</Ableton>\n`;
  const presetJson = JSON.stringify(
    {
      preset: 'Juno_Pad_Warm_01',
      plugin: 'AIM Analog Poly',
      bpm: 124,
      key: 'A Minor',
    },
    null,
    2
  );

  // Genuine short 16-bit mono PCM WAV (8 kHz, 0.8s, decaying harmonic tone) for waveform preview
  const sampleRate = 8000;
  const numSamples = 6400;
  const dataSize = numSamples * 2;
  const wavBuf = new ArrayBuffer(44 + dataSize);
  const wv = new DataView(wavBuf);
  const writeTag = (off: number, str: string) => {
    for (let i = 0; i < 4; i++) wv.setUint8(off + i, str.charCodeAt(i));
  };
  writeTag(0, 'RIFF');
  wv.setUint32(4, 36 + dataSize, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  wv.setUint32(16, 16, true);
  wv.setUint16(20, 1, true); // PCM
  wv.setUint16(22, 1, true); // mono
  wv.setUint32(24, sampleRate, true);
  wv.setUint32(28, sampleRate * 2, true);
  wv.setUint16(32, 2, true);
  wv.setUint16(34, 16, true);
  writeTag(36, 'data');
  wv.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.sin(Math.min(1, t / 0.03) * (Math.PI / 2)) * Math.exp(-t * 2.2) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 4 * t));
    const sig = 0.62 * Math.sin(2 * Math.PI * 220 * t) + 0.25 * Math.sin(2 * Math.PI * 440 * t) + 0.13 * Math.sin(2 * Math.PI * 660 * t);
    const sample = Math.max(-1, Math.min(1, sig * env));
    wv.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  const realWavBytes = new Uint8Array(wavBuf);

  return buildZipArchive([
    { path: 'Midnight_Session Project/Midnight_Session.als', content: projectXml },
    { path: 'Midnight_Session Project/MIDI/aim_demo_multitrack_124bpm.mid', content: midiBytes },
    { path: 'Midnight_Session Project/Samples/Recorded/Vocal_Take_01.wav', content: realWavBytes },
    { path: 'Midnight_Session Project/Presets/Juno_Pad_Warm_01.json', content: presetJson },
  ]);
}

export function generateSyntheticDawProjectZipFile(
  filename = 'aim_demo_ableton_session.zip'
): File {
  const bytes = buildSyntheticDawProjectZipBytes();
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  return new File([safeCopy.buffer], filename, { type: 'application/zip' });
}

/**
 * Builds a spec-compliant Open `.dawproject` archive (Bitwig / Studio One / Cubase interchange)
 * containing `project.xml` (tracks, VST3/CLAP/Built-In plugin chain, embedded XML `<Notes>`),
 * `metadata.xml`, and a genuine 16-bit PCM `audio/Vocal_Take_01.wav`.
 */
export function buildSyntheticDawprojectFileBytes(): Uint8Array {
  const metadataXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<MetaData>
  <Title>Midnight Skyline (Open DAWproject Session)</Title>
  <Artist>Solitude Syndicate</Artist>
  <Comment>Exported in Open DAWproject 1.0 format with VST3/CLAP plugins and embedded note clips.</Comment>
</MetaData>
`;

  const projectXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project version="1.0">
  <Application name="Bitwig Studio" version="5.3" />
  <Transport>
    <Tempo value="124.0" unit="bpm" />
    <TimeSignature numerator="4" denominator="4" />
  </Transport>
  <Structure>
    <Track id="trk-lead" name="Poly Synth Lead" contentType="notes">
      <Channel role="regular">
        <Devices>
          <ClapPlugin id="dev-1" deviceName="u-he Diva" deviceID="com.u-he.diva" />
          <Equalizer id="dev-2" name="EQ-5" />
        </Devices>
      </Channel>
    </Track>
    <Track id="trk-bass" name="Analog Sub Bass" contentType="notes">
      <Channel role="regular">
        <Devices>
          <Vst3Plugin id="dev-3" deviceName="Arturia Mini V4" deviceID="VST3-ARTURIA-MINIV4" />
          <Compressor id="dev-4" name="Bus Glue Comp" />
        </Devices>
      </Channel>
    </Track>
    <Track id="trk-vox" name="Vocal Take 01" contentType="audio">
      <Channel role="regular">
        <Devices>
          <Vst3Plugin id="dev-5" deviceName="FabFilter Pro-Q 4" deviceID="VST3-FF-PROQ4" />
          <Limiter id="dev-6" name="True Peak Limiter" />
        </Devices>
      </Channel>
    </Track>
  </Structure>
  <Arrangement id="arr-1">
    <Lanes timeUnit="beats">
      <Lanes track="trk-lead">
        <Clips>
          <Clip time="0.0" duration="4.0" name="Lead Arp">
            <Notes>
              <Note time="0.0" duration="0.5" channel="0" key="69" vel="0.82" />
              <Note time="0.5" duration="0.5" channel="0" key="72" vel="0.78" />
              <Note time="1.0" duration="0.5" channel="0" key="76" vel="0.88" />
              <Note time="1.5" duration="1.0" channel="0" key="79" vel="0.80" />
              <Note time="2.5" duration="0.75" channel="0" key="76" vel="0.74" />
              <Note time="3.25" duration="0.75" channel="0" key="74" vel="0.76" />
            </Notes>
          </Clip>
        </Clips>
      </Lanes>
      <Lanes track="trk-bass">
        <Clips>
          <Clip time="0.0" duration="4.0" name="Sub Progression">
            <Notes>
              <Note time="0.0" duration="2.0" channel="1" key="45" vel="0.90" />
              <Note time="2.0" duration="2.0" channel="1" key="48" vel="0.86" />
            </Notes>
          </Clip>
        </Clips>
      </Lanes>
    </Lanes>
  </Arrangement>
</Project>
`;

  // Genuine 16-bit mono PCM WAV (8 kHz, 0.8s)
  const sampleRate = 8000;
  const numSamples = 6400;
  const dataSize = numSamples * 2;
  const wavBuf = new ArrayBuffer(44 + dataSize);
  const wv = new DataView(wavBuf);
  const writeTag = (off: number, str: string) => {
    for (let i = 0; i < 4; i++) wv.setUint8(off + i, str.charCodeAt(i));
  };
  writeTag(0, 'RIFF');
  wv.setUint32(4, 36 + dataSize, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  wv.setUint32(16, 16, true);
  wv.setUint16(20, 1, true);
  wv.setUint16(22, 1, true);
  wv.setUint32(24, sampleRate, true);
  wv.setUint32(28, sampleRate * 2, true);
  wv.setUint16(32, 2, true);
  wv.setUint16(34, 16, true);
  writeTag(36, 'data');
  wv.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.sin(Math.min(1, t / 0.03) * (Math.PI / 2)) * Math.exp(-t * 2.0);
    const sig = 0.58 * Math.sin(2 * Math.PI * 261.63 * t) + 0.28 * Math.sin(2 * Math.PI * 329.63 * t) + 0.14 * Math.sin(2 * Math.PI * 523.25 * t);
    wv.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sig * env)) * 32767), true);
  }
  const realWavBytes = new Uint8Array(wavBuf);

  return buildZipArchive([
    { path: 'metadata.xml', content: metadataXml },
    { path: 'project.xml', content: projectXml },
    { path: 'audio/Vocal_Take_01.wav', content: realWavBytes },
    { path: 'plugins/u-he_Diva_Lead.vstpreset', content: '{"preset":"Diva_Midnight_Lead","cutoff":0.68}' },
  ]);
}

export function generateSyntheticDawprojectFile(
  filename = 'aim_demo_open_session.dawproject'
): File {
  const bytes = buildSyntheticDawprojectFileBytes();
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  return new File([safeCopy.buffer], filename, { type: 'application/zip' });
}

// =============================================================================
// In-Memory Project Binary Registry (for live Piano Roll & ZIP asset inspection)
// =============================================================================

const MAX_CACHED_PROJECT_BINARIES = 32;
const projectBinaryByFileId = new Map<string, Uint8Array>();
const projectBinaryBySha256 = new Map<string, Uint8Array>();

export async function registerProjectBinary(
  fileId: string,
  sha256: string,
  source: File | Uint8Array | ArrayBuffer
): Promise<void> {
  let bytes: Uint8Array;
  if (source instanceof Uint8Array) {
    bytes = source;
  } else if (source instanceof ArrayBuffer) {
    bytes = new Uint8Array(source);
  } else {
    bytes = new Uint8Array(await source.arrayBuffer());
  }

  // Keep memory bounded
  if (projectBinaryByFileId.size >= MAX_CACHED_PROJECT_BINARIES) {
    const oldestKey = projectBinaryByFileId.keys().next().value;
    if (oldestKey) projectBinaryByFileId.delete(oldestKey);
  }
  if (projectBinaryBySha256.size >= MAX_CACHED_PROJECT_BINARIES) {
    const oldestSha = projectBinaryBySha256.keys().next().value;
    if (oldestSha) projectBinaryBySha256.delete(oldestSha);
  }

  projectBinaryByFileId.set(fileId, bytes);
  if (sha256) projectBinaryBySha256.set(sha256, bytes);
}

export function getProjectBinary(fileId: string, sha256?: string): Uint8Array | null {
  return (
    projectBinaryByFileId.get(fileId) ||
    (sha256 ? projectBinaryBySha256.get(sha256) : undefined) ||
    null
  );
}

// =============================================================================
// Real SMF MIDI Note Timeline Extractor (for interactive Piano Roll & playback)
// =============================================================================

export interface MidiNoteEvent {
  trackIndex: number;
  trackName: string;
  channel: number; // 1..16
  pitch: number; // 0..127
  velocity: number; // 1..127
  startTick: number;
  durationTicks: number;
  startSec: number;
  endSec: number;
}

export interface ParsedMidiTimelineTrack {
  trackIndex: number;
  name: string;
  instrument?: string;
  channel?: number;
  noteCount: number;
  isDrum: boolean;
  isTempoMap: boolean;
}

export interface ParsedMidiTimeline {
  format: 0 | 1 | 2;
  ppqn: number;
  bpm: number;
  timeSignature: string;
  durationSeconds: number;
  totalTicks: number;
  minPitch: number;
  maxPitch: number;
  tracks: ParsedMidiTimelineTrack[];
  notes: MidiNoteEvent[];
}

export function parseMidiNoteTimeline(
  rawBytes: Uint8Array,
  filename = 'sequence.mid'
): ParsedMidiTimeline {
  if (rawBytes.byteLength < 14 || readAscii(rawBytes, 0, 4) !== 'MThd') {
    throw new Error(`Invalid MIDI file "${filename}": missing MThd header.`);
  }

  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  const headerLen = view.getUint32(4, false);
  const rawFormat = view.getUint16(8, false);
  const format = (rawFormat === 0 || rawFormat === 1 || rawFormat === 2 ? rawFormat : 1) as 0 | 1 | 2;
  const division = view.getUint16(12, false);
  let ppqn: number;
  if ((division & 0x8000) !== 0) {
    const fpsRaw = (division >> 8) & 0xff;
    const fps = fpsRaw === 0xe3 ? 29.97 : fpsRaw > 127 ? 256 - fpsRaw : fpsRaw;
    const ticksPerFrame = Math.max(1, division & 0xff);
    ppqn = Math.max(24, Math.round(fps * ticksPerFrame));
  } else {
    ppqn = Math.max(1, division);
  }

  const tempoEvents: { tick: number; uspq: number }[] = [];
  const tracks: ParsedMidiTimelineTrack[] = [];
  const rawNotes: {
    trackIndex: number;
    trackName: string;
    channel: number;
    pitch: number;
    velocity: number;
    startTick: number;
    endTick: number;
  }[] = [];

  let timeSignature = '4/4';
  let sawTimeSig = false;
  let maxTick = 0;
  let offset = 8 + headerLen;
  let trackIndex = 0;

  while (offset + 8 <= rawBytes.byteLength) {
    const chunkId = readAscii(rawBytes, offset, 4);
    const chunkLen = view.getUint32(offset + 4, false);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLen;
    if (chunkEnd > rawBytes.byteLength) break;

    if (chunkId === 'MTrk') {
      const trackSlice = rawBytes.subarray(chunkStart, chunkEnd);
      let pos = 0;
      let runningStatus = 0;
      let tick = 0;
      let trackName = '';
      let instrument = '';
      let hasTempo = false;
      let noteCount = 0;
      const trackChannels = new Set<number>();
      const activeByKey = new Map<string, { startTick: number; velocity: number; channel: number; pitch: number }[]>();

      while (pos < trackSlice.length) {
        const delta = readVlq(trackSlice, pos, trackSlice.length);
        pos = delta.next;
        tick += delta.value;
        if (pos >= trackSlice.length) break;

        let status = trackSlice[pos];
        if (status < 0x80) {
          if (runningStatus === 0) break;
          status = runningStatus;
        } else {
          pos += 1;
          if (status < 0xf0) runningStatus = status;
        }

        if (status === 0xff) {
          if (pos >= trackSlice.length) break;
          const metaType = trackSlice[pos++];
          const lenRes = readVlq(trackSlice, pos, trackSlice.length);
          pos = lenRes.next;
          const dataEnd = Math.min(trackSlice.length, pos + lenRes.value);
          const metaData = trackSlice.subarray(pos, dataEnd);
          pos = dataEnd;

          if (metaType === 0x03 && !trackName) trackName = decodeTextSafe(metaData).slice(0, 80);
          else if (metaType === 0x04 && !instrument) instrument = decodeTextSafe(metaData).slice(0, 80);
          else if (metaType === 0x51 && metaData.length >= 3) {
            const uspq = (metaData[0] << 16) | (metaData[1] << 8) | metaData[2];
            if (uspq > 0) {
              tempoEvents.push({ tick, uspq });
              hasTempo = true;
            }
          } else if (metaType === 0x58 && metaData.length >= 2 && !sawTimeSig) {
            timeSignature = `${metaData[0]}/${Math.pow(2, metaData[1])}`;
            sawTimeSig = true;
          } else if (metaType === 0x2f) {
            break;
          }
        } else if (status === 0xf0 || status === 0xf7) {
          const lenRes = readVlq(trackSlice, pos, trackSlice.length);
          pos = Math.min(trackSlice.length, lenRes.next + lenRes.value);
        } else {
          const eventType = status & 0xf0;
          const channel = (status & 0x0f) + 1;
          trackChannels.add(channel);
          const dataLen = eventType === 0xc0 || eventType === 0xd0 ? 1 : 2;
          const d1 = pos < trackSlice.length ? trackSlice[pos] : 0;
          const d2 = dataLen === 2 && pos + 1 < trackSlice.length ? trackSlice[pos + 1] : 0;
          pos = Math.min(trackSlice.length, pos + dataLen);

          const key = `${channel}:${d1}`;
          if (eventType === 0x90 && d2 > 0) {
            const stack = activeByKey.get(key) || [];
            stack.push({ startTick: tick, velocity: d2, channel, pitch: d1 });
            activeByKey.set(key, stack);
            noteCount += 1;
          } else if (eventType === 0x80 || (eventType === 0x90 && d2 === 0)) {
            const stack = activeByKey.get(key);
            const open = stack?.shift();
            if (open) {
              rawNotes.push({
                trackIndex,
                trackName: trackName || `Track ${trackIndex + 1}`,
                channel: open.channel,
                pitch: open.pitch,
                velocity: open.velocity,
                startTick: open.startTick,
                endTick: Math.max(open.startTick + Math.round(ppqn / 16), tick),
              });
            }
          }
        }
      }

      // Close any dangling note-on events at track end
      const finalName = trackName || (hasTempo && noteCount === 0 ? 'Tempo / Conductor Map' : `Track ${trackIndex + 1}`);
      for (const stack of activeByKey.values()) {
        for (const open of stack) {
          rawNotes.push({
            trackIndex,
            trackName: finalName,
            channel: open.channel,
            pitch: open.pitch,
            velocity: open.velocity,
            startTick: open.startTick,
            endTick: Math.max(open.startTick + Math.round(ppqn / 4), tick),
          });
        }
      }

      // Backfill track name on notes emitted before trackName meta event was parsed
      for (const n of rawNotes) {
        if (n.trackIndex === trackIndex && n.trackName.startsWith('Track ') && trackName) {
          n.trackName = trackName;
        }
      }

      if (tick > maxTick) maxTick = tick;
      const firstChannel =
        trackChannels.size > 0 ? Array.from(trackChannels).sort((a, b) => a - b)[0] : undefined;

      tracks.push({
        trackIndex,
        name: finalName,
        instrument: instrument || undefined,
        channel: firstChannel,
        noteCount,
        isDrum: firstChannel === 10,
        isTempoMap: hasTempo && noteCount === 0,
      });

      trackIndex += 1;
    }

    offset = chunkEnd;
  }

  tempoEvents.sort((a, b) => a.tick - b.tick);
  const tickToSec = (targetTick: number): number => {
    let sec = 0;
    let curTick = 0;
    let curUspq = 500000;
    for (const te of tempoEvents) {
      if (te.tick >= targetTick) break;
      sec += ((te.tick - curTick) / ppqn) * (curUspq / 1_000_000);
      curTick = te.tick;
      curUspq = te.uspq;
    }
    sec += ((targetTick - curTick) / ppqn) * (curUspq / 1_000_000);
    return Math.round(sec * 1000) / 1000;
  };

  const notes: MidiNoteEvent[] = rawNotes
    .map(n => {
      const startSec = tickToSec(n.startTick);
      const endSec = Math.max(startSec + 0.04, tickToSec(n.endTick));
      return {
        trackIndex: n.trackIndex,
        trackName: n.trackName,
        channel: n.channel,
        pitch: n.pitch,
        velocity: n.velocity,
        startTick: n.startTick,
        durationTicks: Math.max(1, n.endTick - n.startTick),
        startSec,
        endSec,
      };
    })
    .sort((a, b) => a.startSec - b.startSec || a.pitch - b.pitch);

  const minPitch = notes.length > 0 ? Math.max(0, Math.min(...notes.map(n => n.pitch)) - 2) : 36;
  const maxPitch = notes.length > 0 ? Math.min(127, Math.max(...notes.map(n => n.pitch)) + 2) : 84;
  const bpm = Math.round((60_000_000 / (tempoEvents[0]?.uspq || 500000)) * 10) / 10;
  const totalTicks = Math.max(
    maxTick,
    notes.length > 0 ? Math.max(...notes.map(n => n.startTick + n.durationTicks)) : ppqn * 4
  );
  const durationSeconds = Math.max(
    0.5,
    tickToSec(totalTicks),
    notes.length > 0 ? Math.max(...notes.map(n => n.endSec)) : 0.5
  );

  return {
    format,
    ppqn,
    bpm,
    timeSignature,
    durationSeconds,
    totalTicks,
    minPitch,
    maxPitch,
    tracks,
    notes,
  };
}

// =============================================================================
// Safe PKZIP Single-Entry Extractor (for embedded MIDI / WAV inspection)
// =============================================================================

export async function extractZipEntryBytes(
  zipBytes: Uint8Array,
  targetPath: string
): Promise<Uint8Array | null> {
  const safeTarget = assertSafeArchiveEntryPath(targetPath);
  if (zipBytes.byteLength < 22) return null;

  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const minEocdOffset = Math.max(0, zipBytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = zipBytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= zipBytes.byteLength; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > zipBytes.byteLength) break;
    const entryName = assertSafeArchiveEntryPath(decoder.decode(zipBytes.subarray(nameStart, nameEnd)));
    pos = nameEnd + extraLen + commentLen;

    if (entryName !== safeTarget) continue;
    if ((flags & 0x01) !== 0) return null; // encrypted
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) return null; // ZIP64 unsupported
    if (uncompSize > MAX_DAW_DEFLATE_ENTRY_BYTES) return null;
    if (localOffset + 30 > zipBytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      return null;
    }

    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > zipBytes.byteLength) return null;

    const rawSlice = zipBytes.subarray(dataStart, dataEnd);
    if (method === 0) {
      const copy = new Uint8Array(rawSlice.byteLength);
      copy.set(rawSlice);
      return copy;
    }
    if (method === 8) {
      return safeInflateRawWithLimit(rawSlice, MAX_DAW_DEFLATE_ENTRY_BYTES);
    }
    return null;
  }

  return null;
}

// =============================================================================
// Waveform Peak Envelope Helper (for crisp peak + RMS canvas visualization)
// =============================================================================

export interface WaveformPeakBucket {
  min: number;
  max: number;
  rms: number;
}

export function computeWaveformPeaksFromChannel(
  samples: Float32Array,
  bucketCount = 260
): WaveformPeakBucket[] {
  const count = Math.max(16, Math.min(1024, bucketCount));
  if (samples.length === 0) {
    return Array.from({ length: count }, () => ({ min: 0, max: 0, rms: 0 }));
  }

  const blockSize = Math.max(1, Math.floor(samples.length / count));
  const out: WaveformPeakBucket[] = [];

  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * samples.length) / count);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor(((i + 1) * samples.length) / count), start + Math.min(blockSize, 1)));
    let min = 1;
    let max = -1;
    let sumSq = 0;
    let n = 0;
    for (let j = start; j < end; j++) {
      const v = samples[j];
      if (v < min) min = v;
      if (v > max) max = v;
      sumSq += v * v;
      n += 1;
    }
    out.push({
      min: n > 0 ? Math.max(-1, min) : 0,
      max: n > 0 ? Math.min(1, max) : 0,
      rms: n > 0 ? Math.min(1, Math.sqrt(sumSq / n)) : 0,
    });
  }

  return out;
}

// =============================================================================
// Open DAWproject XML `<Notes>` -> ParsedMidiTimeline Converter
// =============================================================================

export function parseDawprojectNoteTimeline(projectXml: string): ParsedMidiTimeline | null {
  const summary = parseDawprojectXml(projectXml);
  const bpm = summary.tempoBpm || 120;
  const ppqn = 480;
  const beatSec = 60 / bpm;

  const trackNameById = new Map<string, string>();
  for (const t of summary.tracks) {
    trackNameById.set(t.id, t.name);
  }

  const notes: MidiNoteEvent[] = [];
  const tracks: ParsedMidiTimelineTrack[] = [];
  const trackIndexByKey = new Map<string, number>();

  const ensureTrack = (trackKey: string, channel: number): { index: number; name: string } => {
    const existing = trackIndexByKey.get(trackKey);
    if (existing !== undefined) {
      return { index: existing, name: tracks[existing].name };
    }
    const idx = tracks.length;
    const name = trackNameById.get(trackKey) || trackKey || `Track ${idx + 1}`;
    tracks.push({
      trackIndex: idx,
      name,
      channel,
      noteCount: 0,
      isDrum: channel === 10,
      isTempoMap: false,
    });
    trackIndexByKey.set(trackKey, idx);
    return { index: idx, name };
  };

  const extractNotesFromBlock = (xmlBlock: string, trackKey: string, clipOffsetBeats: number) => {
    const noteRe = /<Note\b([^>]*)\/?>/gi;
    let nm: RegExpExecArray | null;
    while ((nm = noteRe.exec(xmlBlock)) !== null && notes.length < 4000) {
      const attrs = nm[1];
      const keyNum = Number(readXmlAttr(attrs, 'key'));
      const timeBeats = Number(readXmlAttr(attrs, 'time') ?? '0');
      const durBeats = Number(readXmlAttr(attrs, 'duration') ?? '0.5');
      const velRaw = Number(readXmlAttr(attrs, 'vel') ?? '0.8');
      const chRaw = Number(readXmlAttr(attrs, 'channel') ?? '0');
      if (!Number.isFinite(keyNum) || keyNum < 0 || keyNum > 127) continue;

      const channel = Number.isFinite(chRaw) ? Math.max(1, Math.min(16, Math.round(chRaw) + 1)) : 1;
      const velocity =
        Number.isFinite(velRaw) && velRaw <= 1
          ? Math.max(1, Math.min(127, Math.round(velRaw * 127)))
          : Math.max(1, Math.min(127, Math.round(velRaw || 100)));

      const absStartBeats = Math.max(0, clipOffsetBeats + (Number.isFinite(timeBeats) ? timeBeats : 0));
      const safeDurBeats = Math.max(0.0625, Number.isFinite(durBeats) && durBeats > 0 ? durBeats : 0.5);
      const startSec = Math.round(absStartBeats * beatSec * 1000) / 1000;
      const endSec = Math.round((absStartBeats + safeDurBeats) * beatSec * 1000) / 1000;
      const startTick = Math.round(absStartBeats * ppqn);
      const durationTicks = Math.max(1, Math.round(safeDurBeats * ppqn));

      const trk = ensureTrack(trackKey, channel);
      tracks[trk.index].noteCount += 1;
      notes.push({
        trackIndex: trk.index,
        trackName: trk.name,
        channel,
        pitch: Math.round(keyNum),
        velocity,
        startTick,
        durationTicks,
        startSec,
        endSec: Math.max(startSec + 0.04, endSec),
      });
    }
  };

  // Walk `<Lanes track="...">` blocks (with nested `<Clip time="...">` offsets)
  const laneRe = /<Lanes\b([^>]*\btrack\s*=\s*"[^"]*"[^>]*)>([\s\S]*?)<\/Lanes>/gi;
  let lm: RegExpExecArray | null;
  let foundLaneBlocks = false;
  while ((lm = laneRe.exec(projectXml)) !== null) {
    foundLaneBlocks = true;
    const trackId = readXmlAttr(lm[1], 'track') || `Track ${tracks.length + 1}`;
    const laneBody = lm[2];
    const clipRe = /<Clip\b([^>]*)>([\s\S]*?)<\/Clip>/gi;
    let cm: RegExpExecArray | null;
    let foundClips = false;
    while ((cm = clipRe.exec(laneBody)) !== null) {
      foundClips = true;
      const clipTime = Number(readXmlAttr(cm[1], 'time') ?? '0');
      extractNotesFromBlock(cm[2], trackId, Number.isFinite(clipTime) ? clipTime : 0);
    }
    if (!foundClips) {
      extractNotesFromBlock(laneBody, trackId, 0);
    }
  }

  // Fallback for flat `<Notes>` blocks without `<Lanes track="...">`
  if (!foundLaneBlocks) {
    extractNotesFromBlock(projectXml, summary.tracks[0]?.id || 'DAWproject Notes', 0);
  }

  if (notes.length === 0) return null;

  notes.sort((a, b) => a.startSec - b.startSec || a.pitch - b.pitch);
  const minPitch = Math.max(0, Math.min(...notes.map(n => n.pitch)) - 2);
  const maxPitch = Math.min(127, Math.max(...notes.map(n => n.pitch)) + 2);
  const totalTicks = Math.max(...notes.map(n => n.startTick + n.durationTicks));
  const durationSeconds = Math.max(0.5, ...notes.map(n => n.endSec));

  return {
    format: 1,
    ppqn,
    bpm,
    timeSignature: summary.timeSignature || '4/4',
    durationSeconds,
    totalTicks,
    minPitch,
    maxPitch,
    tracks,
    notes,
  };
}

export async function parseDawprojectNoteTimelineFromZip(
  zipBytes: Uint8Array,
  projectXmlPath = 'project.xml'
): Promise<ParsedMidiTimeline | null> {
  const xmlBytes = await extractZipEntryBytes(zipBytes, projectXmlPath);
  if (!xmlBytes) return null;
  const xmlText = new TextDecoder('utf-8', { fatal: false }).decode(xmlBytes);
  return parseDawprojectNoteTimeline(xmlText);
}


