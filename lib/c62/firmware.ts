// What may be written where on the C62's 4 MB flash. The loader only writes
// these four places; the radio's calibration (0x3b0000) and the factory
// areas are never touched.

export const FIRMWARE_ADDR = 0x000000;
export const DSP_ADDR = 0x100000;
export const CHANNELS_ADDR = 0x2c0000;
/** The other languages of the interface, in the unused end of the DSP's partition */
export const LANG_ADDR = 0x1c0000;
const LANG_SIZE = 0x40000;
/** Two banks of 64 kB where the list edited on the radio is kept (read only here) */
export const EDIT_ADDR = 0x320000;
/** Where older firmware kept them */
const OLD_EDIT_ADDR = 0x380000;

/**
 * Where to read the edited list from, as the radio does: the old place while
 * neither bank of the new one has a valid header.
 */
export async function editAddr(read: (addr: number, size: number) => Promise<Uint8Array>): Promise<number> {
  for (const addr of [EDIT_ADDR, EDIT_ADDR + 0x10000]) {
    const h = await read(addr, 28);
    const v = new DataView(h.buffer, h.byteOffset, h.byteLength);
    // "OCHE", then the CRC of the header
    if (v.getUint32(0, true) === 0x4548434f && v.getUint32(24, true) === crc32(h.subarray(0, 24))) return EDIT_ADDR;
  }
  return OLD_EDIT_ADDR;
}
/** The firmware and the DSP firmware each have a 1 MB partition */
export const PARTITION_SIZE = 0x100000;

/** Where the CSK6 runs code from flash, and its application SRAM */
const XIP_BASE = 0x18000000;
const SRAM_BASE = 0x80000;
const SRAM_END = 0xc0000;

export class FirmwareError extends Error {}

function contains(data: Uint8Array, text: string): boolean {
  const needle = new TextEncoder().encode(text);
  outer: for (let i = 0; i + needle.length <= data.length; i++) {
    for (let j = 0; j < needle.length; j++) if (data[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/**
 * Check that a file is a Super62 (OpenRTX) firmware for the C62: a Cortex-M
 * vector table for the CSK6 at its start, OpenRTX's credits inside, and it
 * fits its partition.
 * @return the version it was built from, when it says.
 */
export function checkFirmware(data: Uint8Array): string | undefined {
  if (data.length >= 4 && new TextDecoder().decode(data.subarray(0, 4)) === "OCHL")
    throw new FirmwareError("this is a channel list, not the firmware: open it under your list instead");
  if (data.length < 1024) throw new FirmwareError("too small to be the firmware");
  if (data.length > PARTITION_SIZE)
    throw new FirmwareError(
      `${data.length} bytes, more than the 1 MB the firmware has: pick zephyr.bin (not zephyr.elf, or a backup of the whole radio)`,
    );
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const sp = v.getUint32(0, true);
  const reset = v.getUint32(4, true);
  if (sp < SRAM_BASE || sp > SRAM_END || sp % 8 || reset < XIP_BASE || reset >= XIP_BASE + data.length || !(reset & 1))
    throw new FirmwareError("not a firmware for the C62 (its start isn't a CSK6 program). use zephyr.bin from build_c62/zephyr/");
  if (!contains(data, "OpenRTX by:"))
    throw new FirmwareError("this isn't Super62: only Super62 (or OpenRTX for the C62) can be written here");
  const text = new TextDecoder("latin1").decode(data);
  return text.match(/(?:super62|c62)-v\d+\.\d+\.\d+[\w.+-]*/)?.[0];
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** Check that a file is a whole language pack (lang.bin, the firmware's i18n.c) */
export function checkLang(data: Uint8Array): void {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 20 || new TextDecoder().decode(data.subarray(0, 4)) !== "S62L" || v.getUint16(4, true) !== 1)
    throw new FirmwareError("this isn't a language pack: use lang.bin from build_c62/zephyr/");
  if (data.length > LANG_SIZE || v.getUint32(12, true) !== data.length || v.getUint32(16, true) !== crc32(data.subarray(20)))
    throw new FirmwareError("this language pack is damaged or cut short");
}

export async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

/** SHA256SUMS.txt as file name to hash */
export function parseSums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^([0-9a-f]{64})\s+\*?(\S+)$/i);
    if (m) sums.set(m[2], m[1].toLowerCase());
  }
  return sums;
}
