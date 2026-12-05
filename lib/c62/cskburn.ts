// Writing the C62's flash from the browser over Web Serial, as LISTENAI's
// cskburn does (github.com/LISTENAI/cskburn, Apache-2.0): with the radio in
// burn mode its CSK6 ROM answers SLIP framed commands; a small burner
// program (cskburn's burner_venus.bin) is loaded into RAM, and it writes the
// flash in 4 KB blocks and reads back an MD5 to check them. It also reads the
// flash back, 64 bytes a command, for a backup.

import { md5, hex } from "./md5";

/* Web Serial, as much of it as is used here (not in TypeScript's DOM lib) */
export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}
export interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
}
export function webSerial(): SerialLike | null {
  const nav = typeof navigator !== "undefined" ? (navigator as unknown as { serial?: SerialLike }) : null;
  return nav?.serial ?? null;
}

const BAUD = 115200;
const DIR_REQ = 0x00;
const DIR_RES = 0x01;
const CMD_FLASH_BEGIN = 0x02;
const CMD_FLASH_DATA = 0x03;
const CMD_FLASH_END = 0x04;
const CMD_MEM_BEGIN = 0x05;
const CMD_MEM_END = 0x06;
const CMD_MEM_DATA = 0x07;
const CMD_SYNC = 0x08;
const CMD_READ_FLASH = 0x0e;
const CMD_CHANGE_BAUDRATE = 0x0f;
const CMD_SPI_FLASH_MD5 = 0x13;
const CHECKSUM_MAGIC = 0xef;
const RAM_BLOCK = 2048;
const FLASH_BLOCK = 4096;
/** The most the CSK6 burner reads in one command */
const FLASH_READ_SIZE = 64;
/** Where the burner runs, on the CSK6 ("venus") */
const BURNER_ADDR = 0x0;
const OPTION_REBOOT = 0;

const END = 0xc0;
const ESC = 0xdb;
const ESC_END = 0xdc;
const ESC_ESC = 0xdd;

export class BurnError extends Error {}

const LOST = "lost the radio: the cable came out, or the radio was turned off. put it back in burn mode and try again.";

/** A Web Serial error, in words */
export function explainSerialError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "SecurityError")
    return "this site isn't allowed to use serial ports. allow it in the site settings (the icon left of the address), then try again.";
  if (name === "NetworkError")
    return "the port couldn't be opened: another program has it (cskburn, a serial monitor, or this page in another tab). close that and try again.";
  if (name === "InvalidStateError") return "the port is already open. reload this page and try again.";
  if (name === "NotFoundError")
    return "no port picked. if the cable isn't in the list, check it's plugged in (and on Windows, its driver).";
  return `error: ${e instanceof Error ? e.message : String(e)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function le32(view: DataView, at: number, v: number) {
  view.setUint32(at, v >>> 0, true);
}

export class CskBurner {
  private port: SerialPortLike;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private frames: Uint8Array[] = [];
  private wake: (() => void) | null = null;
  private frame: number[] = [];
  private inFrame = false;
  private escaped = false;
  private reading = false;
  /** The port went away while in use */
  private lost = false;

  constructor(port: SerialPortLike) {
    this.port = port;
  }

  async open() {
    try {
      await this.port.open({ baudRate: BAUD });
    } catch (e) {
      throw new BurnError(explainSerialError(e));
    }
    if (!this.port.readable || !this.port.writable) throw new BurnError("the port cannot be read or written");
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.reading = true;
    void this.readLoop();
  }

  async close() {
    this.reading = false;
    try {
      await this.reader?.cancel();
    } catch {
      // already closed
    }
    this.reader?.releaseLock();
    this.writer?.releaseLock();
    try {
      await this.port.close();
    } catch {
      // already closed
    }
  }

  /** Bytes in, SLIP frames out, into the queue */
  private async readLoop() {
    while (this.reading && this.reader) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await this.reader.read();
      } catch {
        break;
      }
      if (chunk.done || !chunk.value) break;
      for (const b of chunk.value) this.slipByte(b);
    }
    // Not closed by us: the port is gone
    if (this.reading) {
      this.lost = true;
      this.wake?.();
    }
  }

  private slipByte(b: number) {
    if (!this.inFrame) {
      if (b === END) {
        this.inFrame = true;
        this.frame = [];
      }
      return;
    }
    if (this.escaped) {
      this.escaped = false;
      if (b === ESC_END) this.frame.push(END);
      else if (b === ESC_ESC) this.frame.push(ESC);
      else this.inFrame = false;
      return;
    }
    if (b === ESC) {
      this.escaped = true;
    } else if (b === END) {
      // Back to back ENDs: the second starts the next frame
      if (this.frame.length) {
        this.frames.push(Uint8Array.from(this.frame));
        this.wake?.();
      }
      this.frame = [];
    } else {
      this.frame.push(b);
    }
  }

  private async send(payload: Uint8Array) {
    const out: number[] = [END];
    for (const b of payload) {
      if (b === END) out.push(ESC, ESC_END);
      else if (b === ESC) out.push(ESC, ESC_ESC);
      else out.push(b);
    }
    out.push(END);
    if (this.lost) throw new BurnError(LOST);
    try {
      await this.writer!.write(Uint8Array.from(out));
    } catch {
      this.lost = true;
      throw new BurnError(LOST);
    }
  }

  /** The reply to a command, or null after the timeout */
  private async receive(op: number, timeoutMs: number): Promise<{ value: number; data: Uint8Array } | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (this.lost) throw new BurnError(LOST);
      while (this.frames.length) {
        const f = this.frames.shift()!;
        if (f.length >= 8 && f[0] === DIR_RES && f[1] === op) {
          const v = new DataView(f.buffer, f.byteOffset, f.byteLength);
          const size = v.getUint16(2, true);
          if (size > f.length - 8) continue;
          return { value: v.getUint32(4, true), data: f.subarray(8, 8 + size) };
        }
      }
      const left = deadline - Date.now();
      if (left <= 0) return null;
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, left);
        this.wake = () => {
          clearTimeout(t);
          resolve();
        };
      });
      this.wake = null;
    }
  }

  /**
   * One command: header (direction, command, size, checksum) and payload.
   * @return the reply, or null after the timeout.
   */
  private async command(op: number, payload: Uint8Array, checksum: number, timeoutMs: number) {
    this.frames = [];
    const req = new Uint8Array(8 + payload.length);
    const v = new DataView(req.buffer);
    req[0] = DIR_REQ;
    req[1] = op;
    v.setUint16(2, payload.length, true);
    le32(v, 4, checksum);
    req.set(payload, 8);
    await this.send(req);
    return this.receive(op, timeoutMs);
  }

  /** A command whose reply starts with status, error: throws on either */
  private async check(op: number, payload: Uint8Array, checksum: number, timeoutMs: number, what: string) {
    const res = await this.command(op, payload, checksum, timeoutMs);
    if (!res) throw new BurnError(`no answer to ${what}`);
    if (res.data.length < 2) throw new BurnError(`short answer to ${what}`);
    if (res.data[0] !== 0) throw new BurnError(`${what} failed (status ${res.data[0]}, error ${res.data[1]})`);
    return res;
  }

  private static words(...w: number[]): Uint8Array {
    const b = new Uint8Array(4 * w.length);
    const v = new DataView(b.buffer);
    w.forEach((x, i) => le32(v, 4 * i, x));
    return b;
  }

  private static checksum(data: Uint8Array): number {
    let s = CHECKSUM_MAGIC;
    for (const b of data) s ^= b;
    return s;
  }

  /** Sync with the ROM or the burner: 100 ms tries until the timeout */
  async sync(timeoutMs: number): Promise<boolean> {
    const payload = new Uint8Array(36).fill(0x55);
    payload.set([0x07, 0x07, 0x12, 0x20]);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.command(CMD_SYNC, payload, 0, 100)) {
        // The ROM answers a sync more than once: let the rest go
        await sleep(50);
        this.frames = [];
        return true;
      }
    }
    return false;
  }

  /** Load the burner into RAM and start it, then sync with it */
  async loadBurner(burner: Uint8Array, onProgress?: (done: number, total: number) => void) {
    const blocks = Math.ceil(burner.length / RAM_BLOCK);
    await this.check(CMD_MEM_BEGIN, CskBurner.words(burner.length, blocks, RAM_BLOCK, BURNER_ADDR), 0, 200, "loading the burner");
    for (let i = 0; i < blocks; i++) {
      const data = burner.subarray(i * RAM_BLOCK, Math.min(burner.length, (i + 1) * RAM_BLOCK));
      const payload = new Uint8Array(16 + data.length);
      payload.set(CskBurner.words(data.length, i, 0, 0));
      payload.set(data, 16);
      await this.check(CMD_MEM_DATA, payload, CskBurner.checksum(data), 500, `burner block ${i}`);
      onProgress?.(i + 1, blocks);
    }
    await this.check(CMD_MEM_END, CskBurner.words(OPTION_REBOOT, BURNER_ADDR), 0, 200, "starting the burner");
    await sleep(500);
    if (!(await this.sync(2000))) throw new BurnError("the burner did not answer");
    // As cskburn: the burner's speed, set even when it stays the same
    await this.check(CMD_CHANGE_BAUDRATE, CskBurner.words(BAUD, BAUD), 0, 1000, "setting the speed");
    await sleep(200);
    if (!(await this.sync(2000))) throw new BurnError("lost the burner after setting the speed");
  }

  /** Write the flash at addr, erasing it first (the burner does) */
  async writeFlash(addr: number, data: Uint8Array, onProgress?: (done: number, total: number) => void) {
    if (addr % FLASH_BLOCK) throw new BurnError("the address must be 4 KB aligned");
    const blocks = Math.ceil(data.length / FLASH_BLOCK);
    await this.check(CMD_FLASH_BEGIN, CskBurner.words(data.length, blocks, FLASH_BLOCK, addr), 0, 200, "starting the write");
    for (let i = 0; i < blocks; i++) {
      const block = data.subarray(i * FLASH_BLOCK, Math.min(data.length, (i + 1) * FLASH_BLOCK));
      const payload = new Uint8Array(16 + block.length);
      payload.set(CskBurner.words(block.length, i, 0, 0));
      payload.set(block, 16);
      // Up to 3 tries on a timeout; status 0x0A is the burner's queue full
      let done = false;
      for (let attempt = 0; attempt < 3 && !done; attempt++) {
        const res = await this.command(CMD_FLASH_DATA, payload, CskBurner.checksum(block), 1000);
        if (!res) continue;
        if (res.data.length < 2) throw new BurnError(`short answer to flash block ${i}`);
        if (res.data[0] === 0) done = true;
        else if (res.data[0] === 0x0a) await sleep(250);
        else throw new BurnError(`flash block ${i} failed (status ${res.data[0]}, error ${res.data[1]})`);
      }
      if (!done) throw new BurnError(`no answer writing flash block ${i}`);
      onProgress?.(i + 1, blocks);
    }
    const end = new Uint8Array(4);
    new DataView(end.buffer).setUint32(0, 0xff, true);
    await this.check(CMD_FLASH_END, end, 0, 2000, "finishing the write");
  }

  /** The MD5 of a flash region, as the burner reads it */
  async flashMd5(addr: number, size: number): Promise<Uint8Array> {
    const mb = Math.max(1, Math.ceil(size / (1024 * 1024)));
    const res = await this.check(CMD_SPI_FLASH_MD5, CskBurner.words(addr, size, 0, 0), 0, 1000 * mb, "reading back");
    if (res.data.length < 18) throw new BurnError("short answer reading back");
    return res.data.slice(2, 18);
  }

  /** Read the flash, 64 bytes a command (the CSK6 burner has no faster read) */
  async readFlash(addr: number, size: number, onProgress?: (done: number, total: number) => void) {
    const out = new Uint8Array(size);
    for (let off = 0; off < size; ) {
      const want = Math.min(FLASH_READ_SIZE, size - off);
      // Reading again is harmless: up to 3 tries, letting a late answer go first
      let res = null;
      for (let attempt = 0; attempt < 3 && !res; attempt++) {
        if (attempt) await sleep(100);
        res = await this.command(CMD_READ_FLASH, CskBurner.words(addr + off, want), 0, 1000);
      }
      if (!res) throw new BurnError(`no answer reading at 0x${(addr + off).toString(16)}`);
      if (res.data.length < 2 || res.data[0] !== 0)
        throw new BurnError(`reading at 0x${(addr + off).toString(16)} failed (status ${res.data[0]})`);
      if (res.data.length !== 2 + want) throw new BurnError(`short read at 0x${(addr + off).toString(16)}`);
      out.set(res.data.subarray(2), off);
      off += want;
      if (off % FLASH_BLOCK === 0 || off === size) onProgress?.(off, size);
    }
    return out;
  }

  /** Read, then compare with the MD5 the radio works out itself */
  async readAndVerify(addr: number, size: number, onProgress?: (done: number, total: number) => void) {
    const data = await this.readFlash(addr, size, onProgress);
    const theirs = hex(await this.flashMd5(addr, size));
    const ours = hex(md5(data));
    if (theirs !== ours) throw new BurnError(`the read doesn't match the radio's own md5 (${theirs}, read ${ours}): try again`);
    return data;
  }

  /** Write, then compare the MD5 the radio reads back with ours */
  async writeAndVerify(addr: number, data: Uint8Array, onProgress?: (done: number, total: number) => void) {
    await this.writeFlash(addr, data, onProgress);
    const theirs = hex(await this.flashMd5(addr, data.length));
    const ours = hex(md5(data));
    if (theirs !== ours) throw new BurnError(`the radio read back something else (md5 ${theirs}, expected ${ours})`);
  }
}
