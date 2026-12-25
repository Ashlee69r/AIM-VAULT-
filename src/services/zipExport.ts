/**
 * AIM VAULT — Standards-Compliant Pure-TypeScript PKZIP Archive Builder
 *
 * Generates valid, zero-dependency `.zip` archives (STORE method, IEEE 802.3 CRC-32,
 * UTF-8 filename flag bit 11, DOS timestamps, Local File Headers, Central Directory,
 * and End of Central Directory record) compatible with Windows Explorer, PowerShell
 * Expand-Archive, macOS Archive Utility, and Linux unzip.
 */

export interface ZipEntryInput {
  path: string;
  content: string | Uint8Array;
  modifiedAt?: Date;
}

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipPath(rawPath: string): string {
  const normalized = rawPath
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split('/')
    .filter(seg => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/');
  if (!normalized) {
    throw new Error(`Invalid ZIP entry path: "${rawPath}"`);
  }
  return normalized;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Builds a complete, standards-compliant PKZIP binary Uint8Array from in-memory entries.
 */
export function buildZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const now = new Date();

  interface PreparedEntry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc32: number;
    dosTime: number;
    dosDate: number;
    localHeaderOffset: number;
  }

  const prepared: PreparedEntry[] = [];
  const seenPaths = new Set<string>();
  let localSectionSize = 0;
  let centralSectionSize = 0;

  for (const entry of entries) {
    const cleanPath = sanitizeZipPath(entry.path);
    if (seenPaths.has(cleanPath)) {
      throw new Error(`Duplicate ZIP entry path: "${cleanPath}"`);
    }
    seenPaths.add(cleanPath);

    const nameBytes = encoder.encode(cleanPath);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc32 = computeCrc32(dataBytes);
    const { dosTime, dosDate } = toDosTimeDate(entry.modifiedAt ?? now);

    prepared.push({
      nameBytes,
      dataBytes,
      crc32,
      dosTime,
      dosDate,
      localHeaderOffset: localSectionSize,
    });

    localSectionSize += 30 + nameBytes.length + dataBytes.length;
    centralSectionSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralSectionSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let offset = 0;

  // 1. Write Local File Headers + Uncompressed Data (Method 0 = STORE)
  for (const item of prepared) {
    view.setUint32(offset, 0x04034b50, true); // PK\x03\x04
    view.setUint16(offset + 4, 20, true); // Version needed: 2.0
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 8, 0, true); // Compression: 0 (STORE)
    view.setUint16(offset + 10, item.dosTime, true);
    view.setUint16(offset + 12, item.dosDate, true);
    view.setUint32(offset + 14, item.crc32, true);
    view.setUint32(offset + 18, item.dataBytes.length, true);
    view.setUint32(offset + 22, item.dataBytes.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true); // Extra field length
    offset += 30;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    out.set(item.dataBytes, offset);
    offset += item.dataBytes.length;
  }

  const centralDirectoryOffset = offset;

  // 2. Write Central Directory Headers
  for (const item of prepared) {
    view.setUint32(offset, 0x02014b50, true); // PK\x01\x02
    view.setUint16(offset + 4, 20, true); // Version made by
    view.setUint16(offset + 6, 20, true); // Version needed
    view.setUint16(offset + 8, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 10, 0, true); // Compression: STORE
    view.setUint16(offset + 12, item.dosTime, true);
    view.setUint16(offset + 14, item.dosDate, true);
    view.setUint32(offset + 16, item.crc32, true);
    view.setUint32(offset + 20, item.dataBytes.length, true);
    view.setUint32(offset + 24, item.dataBytes.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true); // Extra length
    view.setUint16(offset + 32, 0, true); // File comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal attributes
    view.setUint32(offset + 38, 0, true); // External attributes
    view.setUint32(offset + 42, item.localHeaderOffset, true);
    offset += 46;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // 3. Write End of Central Directory (EOCD) Record
  view.setUint32(offset, 0x06054b50, true); // PK\x05\x06
  view.setUint16(offset + 4, 0, true); // Disk number
  view.setUint16(offset + 6, 0, true); // Start disk
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralSectionSize, true);
  view.setUint32(offset + 16, centralDirectoryOffset, true);
  view.setUint16(offset + 20, 0, true); // Archive comment length

  return out;
}

/**
 * Triggers a browser file download for a Uint8Array ZIP archive and safely revokes the Blob URL.
 */
export function triggerZipDownload(zipBytes: Uint8Array, filename: string): void {
  const safeCopy = new Uint8Array(zipBytes.byteLength);
  safeCopy.set(zipBytes);
  const blob = new Blob([safeCopy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.zip') ? filename : `${filename}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
