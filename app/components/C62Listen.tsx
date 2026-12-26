"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ListMusic,
  MessageSquare,
  Network,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
  Radio,
  ScrollText,
  Users,
  Volume2,
  SlidersHorizontal,
  VolumeX,
  Zap,
  ListOrdered,
} from "lucide-react";
import { BluetoothPort, explainBluetoothError, webBluetooth } from "@/lib/c62/bluetoothPort";
import { explainSerialError, webSerial, type SerialPortLike } from "@/lib/c62/cskburn";
import { KeepAlive, RADIO_NAMES } from "@/lib/c62/keepAlive";
import { LINK_RATE, LinkParser, wavFile, type LinkEvent } from "@/lib/c62/pclink";
import { Gfx, SCREEN_H, SCREEN_W, drawScreen, type ScreenData } from "@/lib/c62/radioScreen";
import { rasterizeRgba, type DrawItem } from "@/lib/c62/radioDraw";
import type { FromWorker, ToWorker, TranscribeModel } from "@/lib/c62/transcribe.worker";
import C62Loader from "./C62Loader";
import { cn } from "@/lib/utils";
import { Button } from "@/app/components/ui/button";
import { BTN, BTN_MAIN, BTN_PRIMARY, Badge, Card, INPUT, TD, TH } from "./C62Ui";
import { Separator } from "@/app/components/ui/separator";
import { Switch } from "@/app/components/ui/switch";
import { TooltipProvider } from "@/app/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/app/components/ui/sidebar";
import C62Settings from "./C62Settings";
import C62Keypad from "./C62Keypad";
import C62Talk from "./C62Talk";
import Rt950Screen, { emptyScreenCopy } from "./Rt950Screen";

/* ---------- what is kept ---------- */

type Fields = Record<string, string>;

type Call = {
  id: number;
  mode: string;
  /** mode:talkgroup, or F:frequency for FM */
  tg: string;
  dst?: string;
  dstName?: string;
  src?: string;
  srcName?: string;
  channel?: string;
  freq?: number;
  /** NXDN trunked: followed from this control channel (the channel tuned) */
  via?: string;
  group?: boolean;
  enc?: boolean;
  alarm?: boolean;
  prio?: number;
  start: number;
  last: number;
  end?: number;
  audio: Int16Array[];
  samples: number;
  /** Signal through the call, dBm: sum and count for the average, and the best */
  rssiSum: number;
  rssiN: number;
  rssiMax?: number;
  tgCounted?: boolean;
  /** What was said (Whisper, in the browser), and when in the recording */
  words?: string;
  wordChunks?: { start: number; end: number; text: string }[];
  wordState?: "queued" | "working" | "done";
  /** While the call is on: the words so far, and how much audio they cover */
  wordsLive?: string;
  liveAt?: number;
  /** TETRA: the network's call ID; its transmissions are one call */
  cid?: string;
  /** Everyone who talked in the call, in order */
  talkers: { id: string; name?: string; counted?: boolean }[];
};

type Talkgroup = { key: string; mode: string; id: string; name: string; calls: number; airtime: number; last: number };
type RadioId = { key: string; mode: string; id: string; name: string; calls: number; lastTg: string; last: number };
type Prefs = { muted: string[]; alert: string[]; transcribe: boolean; model: TranscribeModel };
type Transcriber =
  | { state: "off" }
  | { state: "loading"; loaded: number; total: number }
  | { state: "ready"; device: string }
  | { state: "error"; message: string };
const MODEL_SIZES: Record<TranscribeModel, string> = { tiny: "about 40 MB", base: "about 75 MB", small: "about 250 MB" };
type EventKind = "call" | "alarm" | "cell" | "sds" | "mode" | "note";
type FeedEvent = { id: number; t: number; kind: EventKind; text: string; call?: Call };
type Message = { id: number; t: number; src: string; name?: string; dst?: string; text: string };
type CellMove = { t: number; from: string; to: string };
/** One call in the player's recording: where it starts and how long, seconds */
type PlayerPart = { start: number; length: number; call: Call };
type Player = {
  key: string;
  title: string;
  buffer: AudioBuffer;
  parts: PlayerPart[];
  /** Loudest sample of each slice, for the waveform */
  peaks: Float32Array;
  playing: boolean;
  offset: number;
};
const PEAKS = 480;

const MODE_NAMES: Record<string, string> = { F: "FM", D: "DMR", M: "M17", T: "TETRA", N: "NXDN", P: "P25", S: "D-STAR", Y: "YSF", R: "dPMR" };
const ROAM_STATES = ["on the cell", "checking neighbours", "measuring every carrier", "trying cells", "waiting to search again"];
const LOADS = ["unknown", "low", "medium", "high"];
/** A call ends after this long without activity */
const CALL_HANG_MS = 1500;
/** Bluetooth is slow: a status that doesn't change comes every 8 s at worst */
const BLUETOOTH_FRESH_MS = 12000;
/** Audio heard just before a call shows up still belongs to it */
const PREROLL_SAMPLES = LINK_RATE / 2;
/** Audio kept for replay, all calls together: 30 minutes */
const KEEP_SAMPLES = 30 * 60 * LINK_RATE;
const MAX_CALLS = 1000;
const MAX_LOG = 3000;
const MAX_EVENTS = 500;
/** Between two settings sent, so the radio's small line buffer keeps up */
const SETTING_GAP_MS = 40;
/** The radio's settings packet answers a change within this */
const SETTING_WAIT_MS = 4000;
/** Live transcription: the last this many seconds of the call coming in */
const LIVE_WINDOW_S = 20;
/** A mode change shows on the radio's status within this */
const MODE_WAIT_MS = 3000;
/** The radio shows where it moved from for this long */
const MOVED_SHOW_MS = 5000;
const PREFS_KEY = "c62-listen";
/** The DSP's own debug lines, as c62_log.py leaves them out */
const DSP_DEBUG = /^\[\d\d:\d\d:\d\d\.\d{3}\]\s*\[(DBG|INF|WRN)\]/;

const mhz = (hz?: number | string) => (hz ? (Number(hz) / 1e6).toFixed(4) : "");
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour12: false });
const duration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const ago = (ms: number) => (ms < 60000 ? `${Math.round(ms / 1000)}s ago` : `${Math.round(ms / 60000)} min ago`);
const tgLabel = (c: Call) => c.dstName || (c.mode === "F" ? c.channel || `${mhz(c.freq)} MHz` : c.dst ? `TG ${c.dst}` : "unknown");
const srcLabel = (c: Call) => (c.srcName ? `${c.srcName} (${c.src})` : c.src || "");
/** Who talked in the call: the talker, or the first few of them */
const talkersLabel = (c: Call) => {
  const t = c.talkers ?? [];
  if (t.length <= 1) return srcLabel(c);
  const names = t.slice(0, 3).map((x) => x.name || x.id);
  return names.join(", ") + (t.length > 3 ? ` +${t.length - 3}` : "");
};
const callDbm = (c: Call) => (c.rssiN ? Math.round(c.rssiSum / c.rssiN) : null);
/** The signal bar's range, dBm */
const DBM_LOW = -125;
const DBM_HIGH = -65;
const dbmShare = (dbm: number) => Math.max(0, Math.min(1, (dbm - DBM_LOW) / (DBM_HIGH - DBM_LOW)));

/** freq:a:b:name entries separated by | */
const parseList = (s?: string) => (s ? s.split("|").map((e) => e.split(":")) : []);
/** The first entry for each key: the radio can list a carrier twice */
const uniqueBy = (rows: string[][], key: (r: string[]) => string) => {
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(key(r)) && !!seen.add(key(r)));
};

function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return { muted: p.muted ?? [], alert: p.alert ?? [], transcribe: p.transcribe === true, model: p.model ?? "base" };
  } catch {
    return { muted: [], alert: [], transcribe: false, model: "base" };
  }
}

/* ---------- small pieces ---------- */

/** The radio's traffic light: green good, yellow fair, red poor */
const traffic = (v: number, good: number, fair: number) => (v >= good ? "bg-emerald-400" : v >= fair ? "bg-amber-300" : "bg-red-400");

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-mono text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The player's waveform: played in green, the rest grey, the calls' gaps empty */
function Waveform({ peaks, progress }: { peaks: Float32Array; progress: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const w = (c.width = c.clientWidth * devicePixelRatio);
    const h = (c.height = c.clientHeight * devicePixelRatio);
    ctx.clearRect(0, 0, w, h);
    const bar = w / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const v = Math.max(peaks[i], 0.03);
      ctx.fillStyle = i / peaks.length <= progress ? "#34d399" : "rgba(255,255,255,0.22)";
      const bh = v * h * 0.9;
      ctx.fillRect(i * bar, (h - bh) / 2, Math.max(1, bar - devicePixelRatio * 0.5), bh);
    }
  });
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

/**
 * The radio's own screen, as it sends it (screen packets): its pixels, kept
 * here row by row; listeners redraw as rows come
 */
/** The screen canvas: this many times the radio's 160 x 128 */
const SCREEN_SCALE = 6;

type Mirror = {
  /** The last frame as drawing calls, and when it came */
  items: DrawItem[] | null;
  itemsAt: number;
  fb: Uint8ClampedArray;
  width: number;
  height: number;
  at: number;
  /** Rows received since the packets started (again) */
  seen: Uint8Array;
  /** Every row received: the copy is whole */
  whole: boolean;
  listeners: Set<() => void>;
};
/** Without screen packets this long (every row comes every 15 s): drawn here */
const MIRROR_STALE_MS = 20000;
/** The RT-950 Pro's copy not right for this long: asked for again. Over slow Bluetooth a whole one takes 5 s */
const SCREEN_LOST_MS = 10000;

/** The radio's screen: 160 x 128 pixels, scaled up without smoothing */
function RadioScreen({ data, off, mirror }: { data: ScreenData; off: boolean; mirror: Mirror }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement | null>(null);
  /** 160 x 128 pixels, scaled up without smoothing */
  const putPixels = useCallback((ctx: CanvasRenderingContext2D, rgba: Uint8ClampedArray) => {
    if (!small.current) {
      small.current = document.createElement("canvas");
      small.current.width = SCREEN_W;
      small.current.height = SCREEN_H;
    }
    small.current.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(rgba), SCREEN_W, SCREEN_H), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small.current, 0, 0, SCREEN_W * SCREEN_SCALE, SCREEN_H * SCREEN_SCALE);
  }, []);
  /** The radio's own screen: its drawing calls if newer, else its pixels */
  const drawMirror = useCallback(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return false;
    const now = Date.now();
    const pixels = mirror.whole && mirror.width === SCREEN_W && mirror.height === SCREEN_H && now - mirror.at < MIRROR_STALE_MS;
    const items = mirror.items && now - mirror.itemsAt < MIRROR_STALE_MS;
    if (items && (!pixels || mirror.itemsAt >= mirror.at)) {
      putPixels(ctx, rasterizeRgba(mirror.items!));
      return true;
    }
    if (pixels) {
      putPixels(ctx, mirror.fb);
      return true;
    }
    return false;
  }, [mirror, putPixels]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    if (!off && drawMirror()) return;
    const g = new Gfx();
    if (off) g.clear();
    else drawScreen(g, data);
    putPixels(ctx, g.data);
  });
  useEffect(() => {
    const redraw = () => {
      if (!off) drawMirror();
    };
    mirror.listeners.add(redraw);
    return () => {
      mirror.listeners.delete(redraw);
    };
  }, [mirror, off, drawMirror]);
  return (
    <canvas
      ref={ref}
      width={SCREEN_W * SCREEN_SCALE}
      height={SCREEN_H * SCREEN_SCALE}
      aria-label="the radio's screen"
      className="block aspect-[160/128] w-full rounded-sm bg-black"
    />
  );
}

/* ---------- the console ---------- */

type View =
  | "live"
  | "calls"
  | "talkgroups"
  | "radios"
  | "network"
  | "messages"
  | "settings"
  | "log"
  | "firmware"
  | "channels";
const VIEWS: View[] = [
  "live",
  "calls",
  "talkgroups",
  "radios",
  "network",
  "messages",
  "settings",
  "log",
  "firmware",
  "channels",
];
/** The flasher's two pages: the firmware, and the channel list */
const FLASH_VIEWS: View[] = ["firmware", "channels"];

type CallFilter = { mode: string; tg: string; src: string; said: string; minDbm: number; minSec: number; audio: boolean; alarm: boolean; clear: boolean };
const NO_FILTER: CallFilter = { mode: "", tg: "", src: "", said: "", minDbm: DBM_LOW - 5, minSec: 0, audio: false, alarm: false, clear: false };

export default function C62Listen() {
  /** What the browser can connect with */
  const [supported, setSupported] = useState<{ cable: boolean; bluetooth: boolean } | null>(null);
  const [opening, setOpening] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("live");
  const mirror = useRef<Mirror>({
    items: null,
    itemsAt: 0,
    fb: new Uint8ClampedArray(0),
    width: 0,
    height: 0,
    at: 0,
    seen: new Uint8Array(0),
    whole: false,
    listeners: new Set(),
  });
  /** The RT-950 Pro's screen */
  const screenCopy = useRef(emptyScreenCopy());
  const screenAsked = useRef(0);
  const [, setFrame] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muteAll, setMuteAll] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>({ muted: [], alert: [], transcribe: false, model: "base" });
  const [transcriber, setTranscriber] = useState<Transcriber>({ state: "off" });
  const [search, setSearch] = useState("");
  const [cf, setCf] = useState<CallFilter>(NO_FILTER);
  /** A mode asked of the radio, until the status shows it */
  const [modeAsked, setModeAsked] = useState<{ mode: string; at: number } | null>(null);
  /** The flasher's pages opened: they stay mounted, a write runs on */
  const [flashSeen, setFlashSeen] = useState<View[]>([]);
  /** Below the page: the channel list's console goes here */
  const [dock, setDock] = useState<HTMLElement | null>(null);
  /** Settings sent to the radio, until its settings packet answers */
  const [pendingSettings, setPendingSettings] = useState<Record<string, string>>({});
  /** Settings changed on the page, not saved yet: kept across views */
  const [settingsDraft, setSettingsDraft] = useState<Record<string, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [logFilter, setLogFilter] = useState("");
  const [logDsp, setLogDsp] = useState(false);
  const [logPaused, setLogPaused] = useState(false);
  // The log follows new lines while it is at the bottom; scrolled up, it stays
  const logBox = useRef<HTMLPreElement>(null);
  const logStick = useRef(true);
  const [logCopied, setLogCopied] = useState(false);
  const [logAtEnd, setLogAtEnd] = useState(true);
  // Debug console (firmware built with C62_PCLINK_DEBUG): typed commands
  const [debugCmd, setDebugCmd] = useState("");
  const debugHistory = useRef<string[]>([]);
  const debugHistoryAt = useRef(0);
  useEffect(() => {
    const box = logBox.current;
    if (box && logStick.current) box.scrollTop = box.scrollHeight;
  });
  const [playing, setPlaying] = useState<string | null>(null);
  /** The recording player: what it plays, where it is */
  const [player, setPlayer] = useState<Player | null>(null);
  const [radioSel, setRadioSel] = useState<string | null>(null);

  // Everything the stream changes lives in refs; a timer redraws
  const port = useRef<SerialPortLike | null>(null);
  /** Which radio it is, and what keeps it sending */
  const keepAlive = useRef<KeepAlive | null>(null);
  const [overBluetooth, setOverBluetooth] = useState(false);
  const reader = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const status = useRef<Fields>({});
  const statusAt = useRef(0);
  const info = useRef<Fields>({});
  const infoAt = useRef(0);
  const settings = useRef<Fields | null>(null);
  const settingsAsked = useRef(0);
  const pendingAt = useRef(0);
  const savingRef = useRef(false);
  const calls = useRef<Call[]>([]);
  const current = useRef<Call | null>(null);
  const talkgroups = useRef(new Map<string, Talkgroup>());
  const radios = useRef(new Map<string, RadioId>());
  const events = useRef<FeedEvent[]>([]);
  const messages = useRef<Message[]>([]);
  const moves = useRef<CellMove[]>([]);
  const log = useRef<string[]>([]);
  const preroll = useRef<Int16Array[]>([]);
  const kept = useRef(0);
  const level = useRef(0);
  const nextId = useRef(1);
  const stats = useRef({ packets: 0, bad: 0, lost: 0, lastSeq: -1 });
  const dropBase = useRef<number | null>(null);
  const prefsRef = useRef(prefs);
  const volumeRef = useRef(volume);
  const muteRef = useRef(muteAll);
  const pausedRef = useRef(logPaused);

  const audio = useRef<{ ctx: AudioContext; gain: GainNode; next: number } | null>(null);
  const replay = useRef<AudioBufferSourceNode | null>(null);
  /** Audio time the player's position 0 lines up with, while it plays */
  const playerZero = useRef(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported({ cable: webSerial() !== null, bluetooth: webBluetooth() !== null });
    setPrefs(loadPrefs());
    // #flash, the one page both had before, opens the firmware
    const hash = window.location.hash.slice(1);
    const fromHash = (hash === "flash" ? "firmware" : hash) as View;
    if (VIEWS.includes(fromHash)) {
      setView(fromHash);
      if (FLASH_VIEWS.includes(fromHash)) setFlashSeen([fromHash]);
    }
    const t = setInterval(() => {
      setFrame((f) => f + 1);
      keepAlive.current?.tick(Date.now());
      // The radio answers a change at once: no answer, the radio's value stands
      if (pendingAt.current && Date.now() - pendingAt.current > SETTING_WAIT_MS) {
        pendingAt.current = 0;
        setPendingSettings({});
      }
    }, 250);
    // The console is the whole page: the page behind it doesn't scroll
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const wasDark = document.documentElement.classList.contains("dark");
    document.documentElement.classList.add("dark");
    return () => {
      clearInterval(t);
      document.body.style.overflow = overflow;
      if (!wasDark) document.documentElement.classList.remove("dark");
    };
  }, []);

  useEffect(() => {
    // The view is in the address, so a link can open the flasher
    history.replaceState(null, "", view === "live" ? window.location.pathname : `#${view}`);
  }, [view]);

  useEffect(() => {
    // The player's progress moves smoothly while it plays
    if (!player?.playing) return;
    const t = setInterval(() => setFrame((f) => f + 1), 100);
    return () => clearInterval(t);
  }, [player?.playing]);
  useEffect(() => {
    prefsRef.current = prefs;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // private mode: kept for this visit only
    }
  }, [prefs]);
  useEffect(() => {
    volumeRef.current = volume;
    if (audio.current) audio.current.gain.gain.value = volume;
  }, [volume]);
  useEffect(() => {
    muteRef.current = muteAll;
  }, [muteAll]);
  useEffect(() => {
    pausedRef.current = logPaused;
  }, [logPaused]);

  const feed = useCallback((kind: EventKind, text: string, t = Date.now(), call?: Call) => {
    events.current.unshift({ id: nextId.current++, t, kind, text, call });
    if (events.current.length > MAX_EVENTS) events.current.length = MAX_EVENTS;
  }, []);

  /**
   * A command to the radio: a line starting with "@" (pclink_c62.h). The
   * newline before it ends whatever the line carried before (opening the
   * port can leave a stray byte), so it isn't taken as part of the command.
   */
  const commandChain = useRef<Promise<boolean>>(Promise.resolve(true));
  const command = useCallback((text: string) => {
    // One at a time: the port's writer is held until a write is done, and a
    // second getWriter() meanwhile throws
    const send = async () => {
      const w = port.current?.writable?.getWriter();
      if (!w) return false;
      try {
        await w.write(new TextEncoder().encode(`\n@${text}\n`));
        return true;
      } catch (e) {
        setError(port.current instanceof BluetoothPort ? explainBluetoothError(e) : explainSerialError(e));
        return false;
      } finally {
        w.releaseLock();
      }
    };
    const next = commandChain.current.then(send, send);
    commandChain.current = next;
    return next;
  }, []);


  /* ----- calls from the status ----- */

  /* ----- what was said: Whisper in a worker, one call at a time ----- */

  const worker = useRef<Worker | null>(null);
  const wordQueue = useRef<number[]>([]);
  const wordBusy = useRef(false);
  const workerReady = useRef(false);

  const pumpWords = useCallback(() => {
    if (wordBusy.current || !workerReady.current || !worker.current) return;
    // The call coming in first: its last 20 s again, every 2 s of new audio
    const on = current.current;
    if (on && !on.enc && on.samples >= LINK_RATE && on.samples - (on.liveAt ?? 0) >= LINK_RATE * 2) {
      const take = Math.min(on.samples, LIVE_WINDOW_S * LINK_RATE);
      const audioData = new Float32Array(take);
      let skip = on.samples - take;
      let at = 0;
      for (const chunk of on.audio) {
        if (skip >= chunk.length) {
          skip -= chunk.length;
          continue;
        }
        for (let i = skip; i < chunk.length && at < take; i++) audioData[at++] = chunk[i] / 32768;
        skip = 0;
      }
      on.liveAt = on.samples;
      wordBusy.current = true;
      const msg: ToWorker = { type: "transcribe", id: on.id, audio: audioData, rate: LINK_RATE, live: true };
      worker.current.postMessage(msg, [audioData.buffer]);
      return;
    }
    // Newest first: the call just heard matters more than an old one
    while (wordQueue.current.length) {
      const id = wordQueue.current.pop()!;
      const c = calls.current.find((x) => x.id === id);
      if (!c || c.samples === 0) continue;
      const audioData = new Float32Array(c.samples);
      let at = 0;
      for (const chunk of c.audio) for (const v of chunk) audioData[at++] = v / 32768;
      c.wordState = "working";
      wordBusy.current = true;
      const msg: ToWorker = { type: "transcribe", id, audio: audioData, rate: LINK_RATE };
      worker.current.postMessage(msg, [audioData.buffer]);
      return;
    }
  }, []);

  /** Queue a finished call: long enough to hold words, and not encrypted */
  const queueWords = useCallback(
    (c: Call) => {
      if (!worker.current || c.wordState || c.enc || c.samples < LINK_RATE * 0.6) return;
      c.wordState = "queued";
      wordQueue.current.push(c.id);
      pumpWords();
    },
    [pumpWords],
  );

  const closeCall = useCallback(
    (c: Call) => {
      c.end = c.last;
      const tg = talkgroups.current.get(c.tg);
      if (tg) tg.airtime += c.end - c.start;
      current.current = null;
      queueWords(c);
    },
    [queueWords],
  );

  useEffect(() => {
    // Transcripts on: start the worker and load the model; off: stop it
    if (!prefs.transcribe) return;
    const w = new Worker(new URL("../../lib/c62/transcribe.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    workerReady.current = false;
    wordBusy.current = false;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === "progress") setTranscriber({ state: "loading", loaded: m.loaded, total: m.total });
      else if (m.type === "ready") {
        workerReady.current = true;
        setTranscriber({ state: "ready", device: m.device });
        // The calls already here, newest last in the queue so they come first
        for (const c of [...calls.current].reverse()) if (c.end !== undefined) queueWords(c);
        pumpWords();
      } else if (m.type === "error") setTranscriber({ state: "error", message: m.message });
      else if (m.type === "result") {
        const c = calls.current.find((x) => x.id === m.id);
        if (c && m.live) {
          // The words so far; the final pass, after the call, replaces them
          if (c.wordState !== "done" && m.text) c.wordsLive = m.text;
        } else if (c) {
          c.words = m.text;
          c.wordChunks = m.chunks;
          c.wordState = "done";
          c.wordsLive = undefined;
        }
        wordBusy.current = false;
        pumpWords();
      }
    };
    const callList = calls.current;
    const load: ToWorker = { type: "load", model: prefs.model };
    w.postMessage(load);
    // The call coming in gets its live passes between the others
    const tick = setInterval(pumpWords, 500);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTranscriber({ state: "loading", loaded: 0, total: 0 });
    return () => {
      clearInterval(tick);
      w.terminate();
      worker.current = null;
      workerReady.current = false;
      wordBusy.current = false;
      wordQueue.current = [];
      // Calls waiting go back to no transcript; done ones keep theirs
      for (const c of callList) if (c.wordState !== "done") c.wordState = undefined;
      setTranscriber({ state: "off" });
    };
  }, [prefs.transcribe, prefs.model, queueWords, pumpWords]);

  const openCall = useCallback((f: Fields, now: number) => {
    const mode = f.m || "?";
    const c: Call = {
      id: nextId.current++,
      mode,
      tg: mode === "F" ? `F:${f.hf ?? f.f}` : `${mode}:${f.dst ?? "?"}`,
      start: now,
      last: now,
      audio: [...preroll.current],
      samples: preroll.current.reduce((s, a) => s + a.length, 0),
      rssiSum: 0,
      rssiN: 0,
      talkers: [],
    };
    preroll.current = [];
    calls.current.unshift(c);
    if (calls.current.length > MAX_CALLS) {
      const gone = calls.current.pop()!;
      kept.current -= gone.samples;
    }
    current.current = c;
    return c;
  }, []);

  const updateCall = useCallback(
    (c: Call, f: Fields, now: number) => {
      c.last = now;
      // A call followed from a trunked control channel is on its traffic channel
      if (f.fol) {
        c.freq = Number(f.fol);
        c.via = f.ch || `${mhz(f.f)} MHz`;
        c.channel = undefined;
      } else if (!c.via) {
        // hf, the RT-950 Pro: heard on another frequency than the channel's
        c.channel = f.hf ? undefined : f.ch;
        const hz = f.hf ?? f.f;
        c.freq = hz ? Number(hz) : undefined;
      }
      if (f.dst && c.tg.endsWith(":?")) c.tg = `${c.mode}:${f.dst}`;
      if (f.dst) c.dst = f.dst;
      if (f.dstn) c.dstName = f.dstn;
      if (f.cid && !c.cid) c.cid = f.cid;
      // The talker now, and the call's list of them
      let talker = f.src ? c.talkers.find((t) => t.id === f.src) : undefined;
      if (f.src && !talker) {
        talker = { id: f.src };
        c.talkers.push(talker);
      }
      // a dmr talker alias (sent by the radio) wins over the list name
      if (talker && (f.ta || f.srcn)) talker.name = f.ta || f.srcn;
      if (f.src) {
        c.src = f.src;
        c.srcName = talker?.name;
      }
      if (f.g) c.group = f.g === "1";
      if (f.enc === "1") c.enc = true;
      if (f.alarm === "1" || f.emg === "1") c.alarm = true;
      if (f.prio && f.prio !== "0") c.prio = Number(f.prio);
      const dbm = f.r ? Number(f.r) : NaN;
      if (Number.isFinite(dbm) && dbm < 0) {
        c.rssiSum += dbm;
        c.rssiN++;
        c.rssiMax = Math.max(c.rssiMax ?? -999, dbm);
      }

      // The talkgroup and radio lists; a talkgroup not decoded yet waits
      if (!c.tg.endsWith(":?")) {
        let tg = talkgroups.current.get(c.tg);
        if (!tg) {
          const id = c.mode === "F" ? mhz(c.freq) : (c.dst ?? "?");
          tg = { key: c.tg, mode: c.mode, id, name: "", calls: 0, airtime: 0, last: now };
          talkgroups.current.set(c.tg, tg);
        }
        if (!c.tgCounted) {
          tg.calls++;
          c.tgCounted = true;
          feed(
            c.alarm ? "alarm" : "call",
            `${tgLabel(c)}${c.src ? ` from ${srcLabel(c)}` : ""}${c.enc ? ", encrypted" : ""}`,
            c.start,
            c,
          );
          const alert = prefsRef.current.alert.includes(c.tg);
          if (alert && typeof Notification !== "undefined" && Notification.permission === "granted")
            new Notification(`${MODE_NAMES[c.mode] ?? c.mode}: ${tgLabel(c)}`, { body: srcLabel(c) || "call started", tag: c.tg });
        }
        tg.name = c.dstName || (c.mode === "F" ? c.channel || "" : tg.name);
        tg.last = now;
      }
      if (talker) {
        const key = `${c.mode}:${talker.id}`;
        let r = radios.current.get(key);
        if (!r) {
          r = { key, mode: c.mode, id: talker.id, name: "", calls: 0, lastTg: "", last: now };
          radios.current.set(key, r);
        }
        if (!talker.counted) {
          r.calls++;
          talker.counted = true;
        }
        r.name = talker.name || r.name;
        r.lastTg = tgLabel(c);
        r.last = now;
      }
    },
    [feed],
  );

  const onStatus = useCallback(
    (f: Fields) => {
      const now = Date.now();
      const prev = status.current;
      status.current = f;
      statusAt.current = now;
      if (dropBase.current === null && f.ad) dropBase.current = Number(f.ad);
      // The mode asked for has come: a later change on the radio isn't a failure
      if (f.m) setModeAsked((asked) => (asked && asked.mode === f.m ? null : asked));
      if (prev.m && f.m && prev.m !== f.m) feed("mode", `${MODE_NAMES[prev.m] ?? prev.m} → ${MODE_NAMES[f.m] ?? f.m}`);
      else if (f.m !== "T" && prev.f && f.f && prev.f !== f.f) feed("note", `tuned to ${f.ch ? `${f.ch}, ` : ""}${mhz(f.f)} MHz`);

      const active = f.rx === "1" || f.call === "1";
      let c = current.current;
      if (active) {
        const mode = f.m || "?";
        const tg = mode === "F" ? `F:${f.hf ?? f.f}` : `${mode}:${f.dst ?? "?"}`;
        const otherTg = c && c.tg !== tg && !(c.tg.endsWith(":?") && c.mode === mode) && !tg.endsWith(":?");
        const otherSrc = c && c.src && f.src && c.src !== f.src;
        // TETRA: one call ID is one call, whoever talks, as the radio keeps it
        const tetra = !!c && mode === "T" && c.mode === "T" && !!f.cid;
        const sameCall = tetra && c!.cid === f.cid;
        const otherCall = tetra && !!c!.cid && c!.cid !== f.cid;
        if (c && (otherTg || (otherSrc && !sameCall) || otherCall || c.mode !== mode)) closeCall(c);
        c = current.current ?? openCall(f, now);
        updateCall(c, f, now);
      } else if (c && now - c.last > CALL_HANG_MS) {
        closeCall(c);
      }
    },
    [closeCall, openCall, updateCall, feed],
  );

  const onInfo = useCallback(
    (f: Fields) => {
      const now = Date.now();
      const prev = info.current;
      const first = Object.keys(prev).length === 0;
      info.current = f;
      infoAt.current = now;
      if (prev.dl && f.dl && prev.dl !== f.dl) {
        const from = prev.dln || `${mhz(prev.dl)} MHz`;
        const to = f.dln || `${mhz(f.dl)} MHz`;
        moves.current.unshift({ t: now, from, to });
        feed("cell", `moved to ${to}, from ${from}`);
      }
      const newSds = f.sdss && f.sds !== undefined && (f.sdss !== prev.sdss || f.sds !== prev.sds || Number(f.sdsa) < Number(prev.sdsa ?? 0));
      if (newSds) {
        const t = now - Number(f.sdsa || 0);
        messages.current.unshift({ id: nextId.current++, t, src: f.sdss, name: f.sdsn, dst: f.sdsd, text: f.sds });
        feed("sds", `${f.sdsn || f.sdss}: ${f.sds}`, t);
      }
      if (!first && prev.flt !== undefined && f.flt !== undefined && prev.flt !== f.flt) feed("note", `filter: ${f.flt}`);
      if (!first && prev.hold !== f.hold) feed("note", f.hold ? `holding ${f.holdn || f.hold}` : "hold released");
      if (f.ctl && !settings.current && now - settingsAsked.current > 3000) {
        settingsAsked.current = now;
        void command("g");
      }
      if (f.radio === "rt950") {
        // Pieces lost: it isn't the frame the radio says it sent
        const c = screenCopy.current;
        const good = c.whole && (f.sc === undefined || Number(f.sc) === c.crc);
        if (!good && now - c.wholeAt > SCREEN_LOST_MS && now - screenAsked.current > SCREEN_LOST_MS) {
          screenAsked.current = now;
          void command("v");
        }
        return;
      }
      // The whole screen, once, rather than waiting for its next round
      const m = mirror.current;
      const mirrored = (m.items && now - m.itemsAt < MIRROR_STALE_MS) || (m.whole && now - m.at < MIRROR_STALE_MS);
      if (f.ctl && !mirrored && now - screenAsked.current > 5000) {
        screenAsked.current = now;
        void command("v");
      }
    },
    [feed, command],
  );

  /* ----- audio ----- */

  const ensureAudio = useCallback(() => {
    if (!audio.current) {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = volumeRef.current;
      gain.connect(ctx.destination);
      audio.current = { ctx, gain, next: 0 };
    }
    void audio.current.ctx.resume();
    return audio.current;
  }, []);

  const play = useCallback((samples: Int16Array, restart: boolean) => {
    const a = audio.current;
    if (!a) return;
    const buf = a.ctx.createBuffer(1, samples.length, LINK_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) ch[i] = samples[i] / 32768;
    const src = a.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(a.gain);
    const now = a.ctx.currentTime;
    // A small buffer against the cable's and the radio's unevenness
    if (restart || a.next < now || a.next > now + 1.5) a.next = now + 0.25;
    src.start(a.next);
    a.next += samples.length / LINK_RATE;
  }, []);

  const keep = useCallback((c: Call, samples: Int16Array) => {
    c.audio.push(samples);
    c.samples += samples.length;
    kept.current += samples.length;
    // Oldest calls' audio goes first
    for (let i = calls.current.length - 1; kept.current > KEEP_SAMPLES && i >= 0; i--) {
      const old = calls.current[i];
      if (old === c || !old.samples) continue;
      kept.current -= old.samples;
      old.audio = [];
      old.samples = 0;
    }
  }, []);

  const onAudio = useCallback(
    (samples: Int16Array, seq: number, restart: boolean) => {
      const s = stats.current;
      s.packets++;
      // A big jump is the radio restarting, not packets lost
      const gap = (seq - s.lastSeq - 1 + 65536) % 65536;
      if (s.lastSeq >= 0 && !restart && gap < 1000) s.lost += gap;
      s.lastSeq = seq;
      let sum = 0;
      for (const v of samples) sum += v * v;
      level.current = Math.min(1, Math.sqrt(sum / samples.length) / 8000);

      const c = current.current;
      if (c) keep(c, samples);
      else {
        preroll.current.push(samples);
        let n = preroll.current.reduce((t, a) => t + a.length, 0);
        while (n > PREROLL_SAMPLES) n -= preroll.current.shift()!.length;
      }
      const muted = muteRef.current || (c && prefsRef.current.muted.includes(c.tg));
      if (!muted) play(samples, restart);
    },
    [keep, play],
  );

  const onEvent = useCallback(
    (e: LinkEvent) => {
      if (e.kind === "info") {
        if (e.fields.radio !== info.current.radio) {
          // Another radio than before: nothing of that one stays
          status.current = {};
          info.current = {};
          settings.current = null;
        }
        keepAlive.current?.info(e.fields, Date.now());
      } else if (e.kind !== "text") keepAlive.current?.packet();
      // Here too: a page in the background has its timers held back
      keepAlive.current?.tick(Date.now());
      if (e.kind === "audio") onAudio(e.samples, e.seq, e.restart);
      else if (e.kind === "status") onStatus(e.fields);
      else if (e.kind === "info") onInfo(e.fields);
      else if (e.kind === "draw") {
        const m = mirror.current;
        m.items = e.items;
        m.itemsAt = Date.now();
        for (const l of m.listeners) l();
      }
      else if (e.kind === "scaled") {
        const c = screenCopy.current;
        c.list = e.list;
        c.whole = e.whole;
        c.crc = e.crc;
        c.at = Date.now();
        if (e.whole) c.wholeAt = c.at;
        for (const l of c.listeners) l();
      }
      else if (e.kind === "screen") {
        const m = mirror.current;
        if (m.width !== e.width || m.height !== e.height) {
          m.width = e.width;
          m.height = e.height;
          m.fb = new Uint8ClampedArray(e.width * e.height * 4);
          m.seen = new Uint8Array(e.height);
          m.whole = false;
        }
        // After a pause (radio off, cable out) the copy is stale: whole again
        // only once every row has come
        if (Date.now() - m.at > MIRROR_STALE_MS) {
          m.seen.fill(0);
          m.whole = false;
        }
        for (const r of e.rows) {
          m.fb.set(r.rgba, r.y * e.width * 4);
          m.seen[r.y] = 1;
        }
        if (!m.whole) m.whole = m.seen.every((v) => v === 1);
        m.at = Date.now();
        for (const l of m.listeners) l();
      }
      else if (e.kind === "settings") {
        settings.current = e.fields;
        // The radio sends its settings after the changes asked: it has
        // answered, taken or not (not before the last one has gone)
        if (!savingRef.current) {
          pendingAt.current = 0;
          setPendingSettings({});
        }
      }
      else if (!pausedRef.current) {
        log.current.push(`${clock(Date.now())}  ${e.line}`);
        if (log.current.length > MAX_LOG) log.current.splice(0, log.current.length - MAX_LOG);
      }
    },
    [onAudio, onStatus, onInfo],
  );

  /* ----- the port ----- */

  const disconnect = useCallback(async () => {
    try {
      await reader.current?.cancel();
    } catch {
      // already gone
    }
    try {
      reader.current?.releaseLock();
      await port.current?.close();
    } catch {
      // already closed
    }
    reader.current = null;
    port.current = null;
    settings.current = null;
    settingsAsked.current = 0;
    savingRef.current = false;
    setSavingSettings(false);
    setPendingSettings({});
    if (current.current) closeCall(current.current);
    setConnected(false);
  }, [closeCall]);

  /**
   * Save changed settings: one command each, a little apart (the radio reads
   * its line every few ms into a small buffer), then ask for the settings,
   * which answer them all.
   */
  const saveSettings = async (changes: Record<string, string>) => {
    setError("");
    savingRef.current = true;
    setSavingSettings(true);
    setPendingSettings(changes);
    setSettingsDraft({});
    let ok = true;
    for (const [key, value] of Object.entries(changes)) {
      if (!(await command(`s ${key} ${value}`))) {
        ok = false;
        break;
      }
      await new Promise((r) => setTimeout(r, SETTING_GAP_MS));
    }
    savingRef.current = false;
    setSavingSettings(false);
    pendingAt.current = Date.now();
    if (!ok || !(await command("g"))) {
      // Not sent: the changes go back to the page, to try again
      pendingAt.current = 0;
      setPendingSettings({});
      setSettingsDraft(changes);
    }
  };

  const askMode = async (mode: string) => {
    setError("");
    if (await command(`m ${mode}`)) setModeAsked({ mode, at: Date.now() });
  };

  const connect = async (how: "cable" | "bluetooth") => {
    const serial = webSerial();
    const bluetooth = webBluetooth();
    setError("");
    let p: SerialPortLike;
    try {
      if (how === "bluetooth") {
        if (!bluetooth) return;
        p = await BluetoothPort.pick(bluetooth);
      } else {
        if (!serial) return;
        p = await serial.requestPort();
      }
      setOpening(true);
      await p.open({ baudRate: 115200 });
    } catch (e) {
      setError(how === "bluetooth" ? explainBluetoothError(e) : explainSerialError(e));
      return;
    } finally {
      setOpening(false);
    }
    if (!p.readable) {
      setError("the port can't be read");
      return;
    }
    ensureAudio();
    port.current = p;
    stats.current = { packets: 0, bad: 0, lost: 0, lastSeq: -1 };
    dropBase.current = null;
    const r = p.readable.getReader();
    reader.current = r;
    // The RT-950 Pro sends all of its screen by itself
    const opened = Date.now();
    Object.assign(screenCopy.current, { list: null, whole: false, crc: -1, at: 0, wholeAt: opened });
    keepAlive.current = new KeepAlive(command, p instanceof BluetoothPort ? () => (p as BluetoothPort).fast() : null, opened);
    setOverBluetooth(p instanceof BluetoothPort);
    setConnected(true);
    const parser = new LinkParser();
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await r.read();
      } catch {
        if (port.current) setError(
            how === "bluetooth"
              ? "lost the radio: it went out of reach, or it or its Bluetooth was turned off."
              : "lost the radio: the cable came out, or the radio was turned off.",
          );
        break;
      }
      if (chunk.done || !chunk.value) break;
      parser.push(chunk.value, onEvent);
      stats.current.bad = parser.badPackets;
    }
    await disconnect();
  };

  useEffect(
    () => () => {
      void disconnect();
    },
    [disconnect],
  );

  /* ----- replay and files ----- */

  const stopSource = () => {
    const src = replay.current;
    replay.current = null;
    try {
      src?.stop();
    } catch {
      // already stopped
    }
  };

  const stopReplay = () => {
    stopSource();
    setPlaying(null);
    setPlayer(null);
  };

  /** Where the player is, seconds */
  const playerPos = (p: Player | null) => {
    if (!p) return 0;
    if (!p.playing || !audio.current) return p.offset;
    return Math.min(p.buffer.duration, audio.current.ctx.currentTime - playerZero.current);
  };

  /** Play the player's recording from a position, seconds */
  const playFrom = (p: Player, at: number) => {
    stopSource();
    const a = ensureAudio();
    const src = a.ctx.createBufferSource();
    src.buffer = p.buffer;
    src.connect(a.gain);
    const from = Math.max(0, Math.min(at, p.buffer.duration - 0.01));
    src.onended = () => {
      // The end of the recording, not a pause or a jump
      if (replay.current !== src) return;
      replay.current = null;
      setPlaying(null);
      setPlayer((cur) => (cur && cur.key === p.key ? { ...cur, playing: false, offset: 0 } : cur));
    };
    src.start(0, from);
    playerZero.current = a.ctx.currentTime - from;
    replay.current = src;
    setPlaying(p.key);
    setPlayer({ ...p, playing: true, offset: from });
  };

  const pausePlayer = () => {
    if (!player?.playing) return;
    const at = playerPos(player);
    stopSource();
    setPlaying(null);
    setPlayer({ ...player, playing: false, offset: at });
  };

  const seekPlayer = (at: number) => {
    if (!player) return;
    if (player.playing) playFrom(player, at);
    else setPlayer({ ...player, offset: Math.max(0, Math.min(at, player.buffer.duration)) });
  };

  /** Play calls one after the other, a short pause between them, in the player */
  const replayCalls = (key: string, list: Call[]) => {
    const withAudio = list.filter((c) => c.samples > 0);
    if (!withAudio.length) return;
    const a = ensureAudio();
    const gap = Math.round(LINK_RATE * 0.4);
    const total = withAudio.reduce((n, c) => n + c.samples, 0) + gap * (withAudio.length - 1);
    const buf = a.ctx.createBuffer(1, total, LINK_RATE);
    const ch = buf.getChannelData(0);
    const parts: PlayerPart[] = [];
    let at = 0;
    for (const c of withAudio) {
      parts.push({ start: at / LINK_RATE, length: c.samples / LINK_RATE, call: c });
      for (const chunk of c.audio) for (const v of chunk) ch[at++] = v / 32768;
      at += gap;
    }
    const one = withAudio.length === 1;
    const sameTg = withAudio.every((c) => c.tg === withAudio[0].tg);
    const sameSrc = withAudio.every((c) => c.src && c.src === withAudio[0].src && c.mode === withAudio[0].mode);
    const title = one
      ? tgLabel(withAudio[0])
      : sameTg
        ? `${tgLabel(withAudio[0])}, ${withAudio.length} calls`
        : sameSrc
          ? `${srcLabel(withAudio[0])}, ${withAudio.length} calls`
          : `${withAudio.length} calls`;
    const peaks = new Float32Array(PEAKS);
    for (let i = 0; i < total; i++) {
      const k = Math.floor((i * PEAKS) / total);
      const v = Math.abs(ch[i]);
      if (v > peaks[k]) peaks[k] = v;
    }
    const top = peaks.reduce((m, v) => Math.max(m, v), 0.05);
    for (let k = 0; k < PEAKS; k++) peaks[k] /= top;
    playFrom({ key, title, buffer: buf, parts, peaks, playing: false, offset: 0 }, 0);
  };

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  /** The C62 until the radio says otherwise */
  const rt950 = keepAlive.current?.model === "rt950";

  const saveCall = (c: Call) => {
    const d = new Date(c.start);
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${d.toTimeString().slice(0, 8).replace(/:/g, "")}`;
    download(wavFile(c.audio), `${rt950 ? "rt950" : "c62"}-${stamp}-${tgLabel(c).replace(/[^\w.-]+/g, "_")}.wav`);
  };

  const toggle = (list: "muted" | "alert", key: string) => {
    if (list === "alert" && typeof Notification !== "undefined" && Notification.permission === "default")
      void Notification.requestPermission();
    setPrefs((p) => ({ ...p, [list]: p[list].includes(key) ? p[list].filter((k) => k !== key) : [...p[list], key] }));
  };

  const openRadio = (key: string) => {
    setRadioSel(key);
    setView("radios");
  };

  /* ----- drawing ----- */

  // Always dark ("dark" here and on the page while open: tooltips and the
  // phone's sidebar are drawn outside this box)
  const shell = (body: ReactNode) => (
    <div data-lenis-prevent className="dark fixed inset-0 z-[100] flex flex-col bg-background text-sm text-foreground">
      <TooltipProvider delayDuration={300}>{body}</TooltipProvider>
    </div>
  );

  if (supported === null) return shell(null);
  if (!supported.cable && !supported.bluetooth)
    return shell(
      <div className="m-auto max-w-md p-6 text-center">
        <p className="text-lg text-foreground">this page needs Web Serial or Web Bluetooth</p>
        <p className="mt-2 text-muted-foreground">Chrome, Edge and Opera have them on a computer. Firefox, Safari and iPhones don&apos;t.</p>
        <Link href="/projects/c62" className="mt-6 inline-block underline underline-offset-2">
          back to Super62
        </Link>
      </div>,
    );

  const now = Date.now();
  const f = status.current;
  const inf = info.current;
  const fresh = connected && now - statusAt.current < (overBluetooth ? BLUETOOTH_FRESH_MS : 3000);
  const live = current.current;
  const rssi = f.r ? Number(f.r) : null;
  const radioDropped = f.ad && dropBase.current !== null ? Math.max(0, Number(f.ad) - dropBase.current) : 0;
  const q = search.trim().toLowerCase();
  const matches = (...s: (string | undefined)[]) => !q || s.some((x) => x?.toLowerCase().includes(q));
  const tetra = f.m === "T";
  const movedRecently = tetra && inf.mv !== undefined && Number(inf.mv) + (now - infoAt.current) < MOVED_SHOW_MS;
  // The info comes once a second: until it catches up with a move, the
  // status's channel on the new carrier names the cell
  const infoCurrent = !tetra || !inf.dl || inf.dl === f.f;
  const cellName = tetra ? (infoCurrent ? inf.dln : "") || f.ch || "" : f.ch || (f.f ? `${mhz(f.f)} MHz` : "");
  const battery = inf.bat ? Number(inf.bat) : null;
  // The radio takes commands: its modes, in the mode key's order
  const ctlModes = fresh && inf.ctl ? [...inf.ctl] : [];
  const transmitting = f.tx === "1";
  const modePending = modeAsked && modeAsked.mode !== f.m && now - modeAsked.at < MODE_WAIT_MS ? modeAsked.mode : null;
  const modeFailed = modeAsked && modeAsked.mode !== f.m && now - modeAsked.at >= MODE_WAIT_MS;

  const playButton = (key: string, list: Call[], label = "play") => (
    <button
      type="button"
      className={BTN}
      onClick={() =>
        playing === key ? pausePlayer() : player?.key === key ? playFrom(player, player.offset) : replayCalls(key, list)
      }
    >
      {playing === key ? <Pause className="size-3" /> : <Play className="size-3" />}
      {playing === key ? "pause" : player?.key === key ? "resume" : label}
    </button>
  );

  const signalCell = (c: Call) => {
    const dbm = callDbm(c);
    if (dbm === null) return <span className="text-muted-foreground/60">—</span>;
    return (
      <span className="inline-flex items-center gap-2" title={c.rssiMax !== undefined ? `best ${c.rssiMax} dBm` : undefined}>
        <span className="h-1.5 w-14 bg-muted">
          <span className={`block h-full ${traffic(dbm, -90, -110)}`} style={{ width: `${Math.round(dbmShare(dbm) * 100)}%` }} />
        </span>
        <span className="font-mono text-xs text-muted-foreground">{dbm} dBm</span>
      </span>
    );
  };

  const callByStart = new Map(calls.current.map((c) => [c.start, c]));

  // What was said; nothing at all when no speech was heard
  const wordsLine = (c: Call) =>
    c.words ? (
      <span className="text-foreground/90">“{c.words}”</span>
    ) : c.wordsLive ? (
      <span className="text-foreground/70">
        “{c.wordsLive}” <span className="ml-1 inline-block size-1.5 animate-pulse rounded-full bg-emerald-400 align-middle" />
      </span>
    ) : null;

  const callRow = (c: Call, showSrc: boolean) => [
    <tr key={c.id} className={`border-t transition-colors hover:bg-muted/50 ${c === live ? "bg-emerald-500/5" : ""}`}>
      <td className={`${TD} font-mono text-xs text-muted-foreground`}>{clock(c.start)}</td>
      <td className={`${TD} font-mono text-xs text-muted-foreground`} title={c.samples ? "length of the recording" : "length of the call"}>
        {duration(c.samples ? (c.samples / LINK_RATE) * 1000 : (c.end ?? c.last) - c.start)}
      </td>
      <td className={TD}>
        <Badge>{MODE_NAMES[c.mode] ?? c.mode}</Badge>
      </td>
      <td className={`${TD} leading-tight`}>
        {c.channel && <div className="truncate text-foreground">{c.channel}</div>}
        {c.via && <div className="truncate text-xs text-muted-foreground">via {c.via}</div>}
        {c.freq ? (
          <div className="font-mono text-xs text-muted-foreground">{(c.freq / 1e6).toFixed(5).replace(/0$/, "")}</div>
        ) : null}
      </td>
      <td className={TD}>
        <button
          type="button"
          className="cursor-pointer text-left text-foreground hover:underline"
          title="only this talkgroup's calls"
          onClick={() => {
            setCf({ ...NO_FILTER, mode: c.mode, tg: c.dst ?? tgLabel(c) });
            setView("calls");
          }}
        >
          {tgLabel(c)}
        </button>
        {c.dst && c.dstName && <span className="ml-2 font-mono text-xs text-muted-foreground">{c.dst}</span>}
      </td>
      {showSrc && (
        <td className={`${TD} text-foreground`}>
          {(c.talkers?.length ?? 0) > 1
            ? c.talkers.slice(0, 4).map((t, i) => (
                <span key={t.id}>
                  {i > 0 && ", "}
                  <button type="button" className="cursor-pointer hover:text-foreground hover:underline" onClick={() => openRadio(`${c.mode}:${t.id}`)}>
                    {t.name || t.id}
                  </button>
                </span>
              ))
            : c.src && (
                <button type="button" className="cursor-pointer hover:text-foreground hover:underline" onClick={() => openRadio(`${c.mode}:${c.src}`)}>
                  {srcLabel(c)}
                </button>
              )}
          {(c.talkers?.length ?? 0) > 4 && <span className="text-muted-foreground"> +{c.talkers.length - 4}</span>}
        </td>
      )}
      <td className={TD}>{signalCell(c)}</td>
      <td className={`${TD} space-x-1`}>
        {c === live && <Badge tone="green">live</Badge>}
        {c.alarm && <Badge tone="red">alarm</Badge>}
        {c.enc && <Badge tone="amber">enc</Badge>}
        {c.prio ? <Badge tone="blue">p{c.prio}</Badge> : null}
      </td>
      <td className={`${TD} whitespace-nowrap text-right`}>
        {c.samples > 0 ? (
          <span className="inline-flex gap-1">
            {playButton(`call:${c.id}`, [c])}
            <button type="button" className={BTN} onClick={() => saveCall(c)} title="save as WAV" aria-label="save as WAV">
              <Download className="size-3" />
            </button>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/60">{c.enc ? "encrypted" : "no audio"}</span>
        )}
      </td>
    </tr>,
    wordsLine(c) ? (
      <tr key={`${c.id}-words`} className={c === live ? "bg-emerald-500/5" : ""}>
        <td />
        <td colSpan={showSrc ? 8 : 7} className="px-3 pt-0 pb-2.5 text-sm leading-relaxed">
          {wordsLine(c)}
        </td>
      </tr>
    ) : null,
  ];

  const callsTable = (list: Call[], showSrc = true) =>
    list.length === 0 ? (
      <p className="py-10 text-center text-muted-foreground/60">no calls yet</p>
    ) : (
      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full min-w-[52rem]">
          <thead>
            <tr>
              <th className={TH}>time</th>
              <th className={TH}>length</th>
              <th className={TH}>mode</th>
              <th className={TH}>channel</th>
              <th className={TH}>talkgroup</th>
              {showSrc && <th className={TH}>from</th>}
              <th className={TH}>signal</th>
              <th className={TH} />
              <th className={TH} />
            </tr>
          </thead>
          <tbody>{list.slice(0, 300).map((c) => callRow(c, showSrc))}</tbody>
        </table>
      </div>
    );

  /* --- the radio's own screen, drawn as the radio draws it --- */
  // The last call heard in this mode, as line 1 of the T, DMR and NXDN screens names it
  const heard = calls.current.find((c) => c.mode === f.m && c.end !== undefined);
  const heardName = !heard
    ? ""
    : f.m === "T"
      ? heard.dst
        ? heard.dstName || `${heard.group !== false ? "G " : ""}${heard.dst}`
        : heard.src || ""
      : f.m === "N"
        ? heard.src
          ? `ID ${heard.src}`
          : "Voice"
        : f.m === "P"
          ? heard.dst
            ? heard.dstName || `${heard.group === false ? "To" : "TG"} ${heard.dst}`
            : "Voice"
        : heard.src
          ? heard.srcName || heard.src
          : heard.dst
            ? `TG ${heard.dstName || heard.dst}`
            : "Voice";
  const radioScreen = rt950 ? (
    <Rt950Screen
      copy={screenCopy.current}
      off={!fresh}
      extras={{ rssi: rssi ?? undefined, squelch: f.m === "F" ? Number(settings.current?.sql ?? 0) : 0 }}
    />
  ) : (
    <RadioScreen
      data={{
        st: f,
        inf,
        set: settings.current,
        stAge: now - statusAt.current,
        infAge: now - infoAt.current,
        now,
        lastHeard: heard && heardName ? { name: heardName, at: heard.end ?? heard.last } : null,
      }}
      off={!fresh}
      mirror={mirror.current}
    />
  );

  const row = (k: string, v: ReactNode): [string, ReactNode] => [k, v];
  const cellFacts: [string, ReactNode][] = tetra
    ? [
        row("cell", inf.dln || "--"),
        row("carrier", inf.dl ? `${mhz(inf.dl)} MHz` : "--"),
        row("area", inf.la ?? "--"),
        row("network", inf.mcc ? `${inf.mcc}-${inf.mnc}` : "--"),
        row("colour code", inf.cc ?? "--"),
        row("load", LOADS[Number(inf.load ?? 0)] ?? "--"),
        row("roaming", ROAM_STATES[Number(inf.roam ?? 0)] ?? "--"),
        ...(inf.fol ? [row("following", `${mhz(inf.fol)} MHz`)] : []),
        ...(inf.aenc === "1" ? [row("air encryption", <span className="text-amber-300">on</span>)] : []),
        row("network time", inf.nt ? `${inf.nt.slice(0, 8)} ${inf.nt.endsWith("L") ? "local" : "UTC"}` : "--"),
        ...(inf.pdln && inf.mv ? [row("moved", `from ${inf.pdln}, ${ago(Number(inf.mv) + (now - infoAt.current))}`)] : []),
      ]
    : f.m === "D"
      ? [
          row("lock", f.lock === "1" ? "locked" : "--"),
          row("colour code", f.cc ?? "--"),
          row("symbol error", inf.se ? `${inf.se}%` : "--"),
          row("bursts", inf.good ? `${inf.good} good, ${inf.bad} bad` : "--"),
        ]
      : f.m === "N"
        ? [
            row("lock", f.lock === "1" ? "locked" : "--"),
            row("RAN", f.ran ?? "--"),
            // Trunked (NEXEDGE): the control channel, or the call followed
            ...(f.cch === "1" || f.fol
              ? [row("trunking", f.fol ? `following on ${mhz(f.fol)} MHz` : "control channel")]
              : []),
            ...(f.loc ? [row("site", f.loc)] : []),
            row("symbol error", inf.se ? `${inf.se}%` : "--"),
            row("frames", inf.good ? `${inf.good} good, ${inf.bad} bad` : "--"),
          ]
        : f.m === "P"
          ? [
              row("lock", f.lock === "1" ? "locked" : "--"),
              row("NAC", f.nac ? f.nac.toUpperCase() : "--"),
              // Trunked: the control channel, or the call followed (on a Phase 2 channel, its slot)
              ...(f.cch === "1" || f.fol
                ? [row("trunking", f.fol ? `following on ${mhz(f.fol)} MHz${f.fts ? `, phase 2 slot ${f.fts}` : ""}` : "control channel")]
                : []),
              ...(f.site ? [row("site", `system ${f.site.split("-")[0].toUpperCase()}, site ${f.site.split("-").slice(1).join("-")}`)] : []),
              ...(f.wacn ? [row("WACN", f.wacn.toUpperCase())] : []),
              row("symbol error", inf.se ? `${inf.se}%` : "--"),
              row("frames", inf.good ? `${inf.good} good, ${inf.bad} bad` : "--"),
            ]
        : [
            row("channel", f.ch || "--"),
            row("frequency", f.f ? `${mhz(f.f)} MHz` : "--"),
            row("squelch", f.rx === "1" ? "open" : "closed"),
          ];

  const eventTone: Record<EventKind, string> = {
    call: "text-emerald-300",
    alarm: "text-red-300",
    cell: "text-sky-300",
    sds: "text-violet-300",
    mode: "text-amber-300",
    note: "text-muted-foreground",
  };

  const nav: { id: View; label: string; icon: ReactNode; count?: number }[] = [
    { id: "live", label: "live", icon: <Activity className="size-4" /> },
    { id: "calls", label: "calls", icon: <ListMusic className="size-4" />, count: calls.current.length },
    { id: "talkgroups", label: "talkgroups", icon: <Users className="size-4" />, count: talkgroups.current.size },
    { id: "radios", label: "radios", icon: <Radio className="size-4" />, count: radios.current.size },
    { id: "network", label: "network", icon: <Network className="size-4" /> },
    { id: "messages", label: "messages", icon: <MessageSquare className="size-4" />, count: messages.current.length },
    {
      id: "settings",
      label: "settings",
      icon: <SlidersHorizontal className="size-4" />,
      count: Object.keys(settingsDraft).length || undefined,
    },
    { id: "log", label: "log", icon: <ScrollText className="size-4" /> },
    { id: "firmware", label: "firmware", icon: <Zap className="size-4" /> },
    { id: "channels", label: "channel list", icon: <ListOrdered className="size-4" /> },
  ];
  // The sidebar's groups: what the radio hears, what is on it, the rest
  const navGroups: { label: string; ids: View[] }[] = [
    { label: "listen", ids: ["live", "calls", "talkgroups", "radios", "network", "messages"] },
    { label: "radio", ids: ["settings", "channels", "firmware"] },
    { label: "more", ids: ["log"] },
  ];

  // A number matches the ID exactly, words match the name
  const idOrName = (query: string, id?: string, ...names: (string | undefined)[]) => {
    const w = query.trim().toLowerCase();
    if (!w) return true;
    if (/^\d+$/.test(w)) return id === w;
    return [id, ...names].some((x) => x?.toLowerCase().includes(w));
  };
  const filtering = JSON.stringify(cf) !== JSON.stringify(NO_FILTER);
  const callModes = [...new Set(calls.current.map((c) => c.mode))];
  const callsShown = calls.current.filter((c) => {
    const dbm = callDbm(c);
    return (
      (!cf.mode || c.mode === cf.mode) &&
      idOrName(cf.tg, c.mode === "F" ? undefined : c.dst, tgLabel(c), c.dstName) &&
      idOrName(cf.src, c.src, c.srcName) &&
      (!cf.said.trim() || (c.words ?? "").toLowerCase().includes(cf.said.trim().toLowerCase())) &&
      (cf.minDbm < DBM_LOW || (dbm !== null && dbm >= cf.minDbm)) &&
      (c.end ?? c.last) - c.start >= cf.minSec * 1000 &&
      (!cf.audio || c.samples > 0) &&
      (!cf.alarm || !!c.alarm) &&
      (!cf.clear || !c.enc)
    );
  });
  const tgs = [...talkgroups.current.values()].filter((t) => matches(t.name, t.id, MODE_NAMES[t.mode])).sort((a, b) => b.last - a.last);
  const rads = [...radios.current.values()].filter((r) => matches(r.name, r.id, r.lastTg)).sort((a, b) => b.last - a.last);
  const selRadio = radioSel ? radios.current.get(radioSel) : undefined;
  const selCalls = selRadio
    ? calls.current.filter((c) => c.mode === selRadio.mode && (c.src === selRadio.id || c.talkers?.some((t) => t.id === selRadio.id)))
    : [];
  const logShown = log.current.filter(
    (l) => (logDsp || !DSP_DEBUG.test(l.slice(10))) && (!logFilter || l.toLowerCase().includes(logFilter.toLowerCase())),
  );
  const neighbours = uniqueBy(parseList(inf.nb), (r) => r.join(":"));
  // strongest first, so each carrier keeps its best reading
  const measured = uniqueBy(
    parseList(inf.ms).sort((a, b) => Number(b[1]) - Number(a[1])),
    (r) => r[0],
  );

  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const playerBar = (p: Player) => {
    const pos = playerPos(p);
    const total = p.buffer.duration;
    let idx = 0;
    for (let i = 0; i < p.parts.length; i++) if (pos >= p.parts[i].start - 0.01) idx = i;
    const part = p.parts[idx];
    const c = part.call;
    const inCall = Math.max(0, Math.min(pos - part.start, part.length));
    return (
      <div className="shrink-0 border-t bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-pointer"
              title="previous call"
              aria-label="previous call"
              onClick={() => seekPlayer(inCall > 2 || idx === 0 ? part.start : p.parts[idx - 1].start)}
            >
              <SkipBack />
            </Button>
            <Button
              size="icon-lg"
              className="cursor-pointer rounded-full"
              aria-label={p.playing ? "pause" : "play"}
              onClick={() => (p.playing ? pausePlayer() : playFrom(p, p.offset >= total - 0.05 ? 0 : p.offset))}
            >
              {p.playing ? <Pause /> : <Play />}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-pointer"
              title="next call"
              aria-label="next call"
              disabled={idx >= p.parts.length - 1}
              onClick={() => seekPlayer(p.parts[idx + 1].start)}
            >
              <SkipForward />
            </Button>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-foreground">{p.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {p.parts.length > 1 && <span className="font-mono">call {idx + 1} of {p.parts.length} · </span>}
              {tgLabel(c)}
              {c.src ? ` from ${talkersLabel(c)}` : ""} · {MODE_NAMES[c.mode] ?? c.mode} · {clock(c.start)} ·{" "}
              <span className="font-mono">
                {mmss(inCall)} / {mmss(part.length)}
              </span>
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" className="cursor-pointer" title="save this call as WAV" aria-label="save this call as WAV" onClick={() => saveCall(c)}>
            <Download />
          </Button>
          <Button variant="ghost" size="icon-sm" className="cursor-pointer" title="close the player" aria-label="close the player" onClick={stopReplay}>
            <X />
          </Button>
        </div>
        {c.words ? (
          <p className="mt-2 text-sm leading-relaxed">
            {c.wordChunks && c.wordChunks.length > 1
              ? c.wordChunks.map((w, i) => (
                  <span
                    key={i}
                    className={inCall >= w.start && inCall < w.end ? "text-foreground" : "text-muted-foreground"}
                  >
                    {w.text}{" "}
                  </span>
                ))
              : <span className="text-foreground/90">{c.words}</span>}
          </p>
        ) : c.wordState === "working" || c.wordState === "queued" ? (
          <p className="mt-2 animate-pulse text-sm text-muted-foreground">transcribing…</p>
        ) : null}
        <div className="mt-2 flex items-center gap-3 font-mono text-xs text-muted-foreground">
          <span className="w-10 text-right">{mmss(pos)}</span>
          <div className="relative h-8 flex-1">
            <Waveform peaks={p.peaks} progress={total ? pos / total : 0} />
            <input
              type="range"
              min={0}
              max={total}
              step={0.05}
              value={pos}
              onChange={(e) => seekPlayer(Number(e.target.value))}
              aria-label="position in the recording"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
          <span className="w-10">{mmss(total)}</span>
        </div>
      </div>
    );
  };

  const goTo = (id: View) => {
    setView(id);
    // The channel list has its console at the bottom: the player closes
    if (id === "channels") stopReplay();
    // The flasher stays mounted once opened: leaving its view mid-write
    // doesn't stop the write
    if (FLASH_VIEWS.includes(id)) setFlashSeen((seen) => (seen.includes(id) ? seen : [...seen, id]));
  };

  return shell(
    <SidebarProvider className="h-full min-h-0">
      {/* sidebar */}
      <Sidebar collapsible="icon">
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-sky-500/15 text-sky-300">
              <Radio className="size-4" />
            </span>
            <span className="leading-tight group-data-[collapsible=icon]:hidden">
              <span className="block text-sm font-semibold">Super62</span>
              <span className="block font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">console</span>
            </span>
          </div>
        </SidebarHeader>
        <SidebarContent>
          {navGroups.map((group) => (
            <SidebarGroup key={group.label} className="py-1">
              <p className="px-2 pt-2 pb-1 font-mono text-[10px] tracking-[0.2em] text-muted-foreground/70 uppercase group-data-[collapsible=icon]:hidden">
                {group.label}
              </p>
              <SidebarGroupContent>
                <SidebarMenu>
                  {nav
                    .filter((n) => group.ids.includes(n.id))
                    .map((n) => (
                      <SidebarMenuItem key={n.id}>
                        <SidebarMenuButton
                          isActive={view === n.id}
                          tooltip={n.label}
                          onClick={() => goTo(n.id)}
                          className="h-9 cursor-pointer text-sm data-[active=true]:bg-sky-500/15 data-[active=true]:text-sky-200"
                        >
                          {n.icon}
                          <span>{n.label}</span>
                        </SidebarMenuButton>
                        {n.count ? (
                          <SidebarMenuBadge className="rounded-full bg-muted px-1.5 font-mono text-[11px]">{n.count}</SidebarMenuBadge>
                        ) : null}
                      </SidebarMenuItem>
                    ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter className="group-data-[collapsible=icon]:hidden">
          <div className="rounded-md border border-sidebar-border p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">link</p>
            <Facts
              rows={[
                row("packets", stats.current.packets),
                row("lost", <span className={stats.current.lost ? "text-amber-300" : ""}>{stats.current.lost}</span>),
                row("damaged", <span className={stats.current.bad ? "text-amber-300" : ""}>{stats.current.bad}</span>),
                row("dropped", <span className={radioDropped ? "text-amber-300" : ""}>{duration((radioDropped / LINK_RATE) * 1000)}</span>),
                row("kept", duration((kept.current / LINK_RATE) * 1000)),
              ]}
            />
          </div>
          <div className="flex items-center justify-between px-1 pt-1 text-xs">
            <Link href="/projects/c62/manual" className="text-sky-300 underline-offset-2 hover:underline">
              user guide ↗
            </Link>
            <Link href="/projects/c62" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-3" />
              Super62
            </Link>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-h-0 overflow-hidden">
        {/* header */}
        <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 md:px-6">
          <SidebarTrigger className="cursor-pointer" />
          <Separator orientation="vertical" className="h-4" />
          <span className="inline-flex items-center gap-2 font-mono text-sm">
            <span
              className={`size-2 rounded-full ${fresh ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400/60" : connected ? "animate-pulse bg-amber-400" : "bg-muted-foreground/50"}`}
            />
            {fresh ? "connected" : connected ? "waiting" : "disconnected"}
          </span>
          {fresh && (
            <div className="flex min-w-0 flex-wrap items-center gap-3 font-mono text-xs">
              {ctlModes.length > 1 ? (
                <div className="inline-flex rounded-lg bg-muted p-1" role="group" aria-label="mode">
                  {ctlModes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={transmitting || !!modePending}
                      aria-pressed={m === f.m}
                      onClick={() => m !== f.m && void askMode(m)}
                      title={transmitting ? "not while transmitting" : `change the radio to ${MODE_NAMES[m] ?? m}`}
                      className={cn(
                        "cursor-pointer rounded-md px-2.5 py-1 font-sans text-xs font-medium transition-colors disabled:cursor-not-allowed",
                        m === f.m ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground",
                        m === modePending && "animate-pulse text-amber-300",
                      )}
                    >
                      {MODE_NAMES[m] ?? m}
                    </button>
                  ))}
                </div>
              ) : (
                <Badge tone="blue">{MODE_NAMES[f.m] ?? f.m}</Badge>
              )}
              {rt950 && <Badge tone="blue">{RADIO_NAMES.rt950}</Badge>}
              <span className="text-sm">{mhz(f.f)} MHz</span>
              {cellName && <span className="truncate font-sans text-sm text-muted-foreground">{cellName}</span>}
              {f.tx === "1" && <Badge tone="red">tx</Badge>}
              {live && <Badge tone={live.alarm ? "red" : "green"}>{tgLabel(live)}</Badge>}
            </div>
          )}
          {connected && !fresh && (
            <span className="text-xs text-amber-300">
              {overBluetooth
                ? "nothing from the radio yet: is it an RT-950 Pro with Super62 on it?"
                : "nothing from the radio yet: is it on, with a build that has the PC link?"}
            </span>
          )}
          {fresh && overBluetooth && (
            <span className="text-xs text-muted-foreground">no sound over Bluetooth: it&apos;s too slow. use the cable to listen.</span>
          )}
          {connected && fresh && f.bc === "1" && (
            <span className="rounded border border-amber-400/60 bg-amber-400/10 px-2 py-1 text-xs font-semibold text-amber-300">
              broadcast fm doesn&apos;t work here: it plays on the radio&apos;s speaker only, nothing comes over the cable
            </span>
          )}
          <div className="ml-auto flex items-center gap-3">
            {battery !== null && <span className="font-mono text-xs text-muted-foreground">{battery}%</span>}
            <Button
              variant="ghost"
              size="icon-sm"
              className="cursor-pointer"
              onClick={() => setMuteAll((m) => !m)}
              title={muteAll ? "unmute" : "mute"}
              aria-label={muteAll ? "unmute" : "mute"}
            >
              {muteAll ? <VolumeX /> : <Volume2 />}
            </Button>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="volume"
              className="w-24 accent-emerald-400"
            />
            {connected ? (
              <Button variant="outline" className={BTN_MAIN} onClick={() => void disconnect()}>
                disconnect
              </Button>
            ) : (
              view !== "channels" && (
                <>
                  {supported.cable && (
                    <Button className={BTN_PRIMARY} disabled={opening} onClick={() => void connect("cable")}>
                      connect with cable
                    </Button>
                  )}
                  {supported.bluetooth && (
                    <Button
                      variant="outline"
                      className={BTN_MAIN}
                      disabled={opening}
                      title="the RT-950 Pro only: the C62 has no Bluetooth"
                      onClick={() => void connect("bluetooth")}
                    >
                      {opening ? "connecting…" : "Bluetooth"}
                    </Button>
                  )}
                </>
              )
            )}
          </div>
        </header>
        {error && <p className="border-b bg-destructive/10 px-4 py-2 text-destructive">{error}</p>}
        {modeFailed && (
          <p className="flex items-center gap-3 border-b bg-amber-500/10 px-4 py-2 text-amber-200">
            the radio didn&apos;t change to {MODE_NAMES[modeAsked.mode] ?? modeAsked.mode}. it doesn&apos;t while transmitting,
            and some cables don&apos;t carry the computer&apos;s side.
            <Button variant="outline" className={BTN} onClick={() => setModeAsked(null)}>
              ok
            </Button>
          </p>
        )}

        {/* main */}
        <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
          {(view === "talkgroups" || view === "radios") && (
            <div className="mb-4 flex items-center gap-3">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="search" className={`${INPUT} w-56`} />
            </div>
          )}
          {view === "calls" && (
            <div className="mb-4 space-y-3 rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <select value={cf.mode} onChange={(e) => setCf({ ...cf, mode: e.target.value })} className={INPUT} aria-label="mode">
                  <option value="">every mode</option>
                  {callModes.map((m) => (
                    <option key={m} value={m}>
                      {MODE_NAMES[m] ?? m}
                    </option>
                  ))}
                </select>
                <input
                  value={cf.tg}
                  onChange={(e) => setCf({ ...cf, tg: e.target.value })}
                  placeholder="talkgroup: ID or name"
                  className={`${INPUT} w-48`}
                />
                <input
                  value={cf.src}
                  onChange={(e) => setCf({ ...cf, src: e.target.value })}
                  placeholder="from: radio ID or name"
                  className={`${INPUT} w-48`}
                />
                {prefs.transcribe && (
                  <input
                    value={cf.said}
                    onChange={(e) => setCf({ ...cf, said: e.target.value })}
                    placeholder="said: words in the call"
                    className={`${INPUT} w-48`}
                  />
                )}
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  signal
                  <input
                    type="range"
                    min={DBM_LOW - 5}
                    max={DBM_HIGH}
                    step={5}
                    value={cf.minDbm}
                    onChange={(e) => setCf({ ...cf, minDbm: Number(e.target.value) })}
                    className="w-28 accent-emerald-400"
                    aria-label="weakest signal shown"
                  />
                  <span className="w-20 font-mono text-foreground">{cf.minDbm < DBM_LOW ? "any" : `≥ ${cf.minDbm} dBm`}</span>
                </label>
                <select value={cf.minSec} onChange={(e) => setCf({ ...cf, minSec: Number(e.target.value) })} className={INPUT} aria-label="shortest call shown">
                  <option value={0}>any length</option>
                  <option value={2}>2 s or longer</option>
                  <option value={5}>5 s or longer</option>
                  <option value={10}>10 s or longer</option>
                  <option value={30}>30 s or longer</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                <label className="flex items-center gap-2">
                  <Switch size="sm" checked={cf.audio} onCheckedChange={(v) => setCf({ ...cf, audio: v })} className="cursor-pointer" />
                  with audio
                </label>
                <label className="flex items-center gap-2">
                  <Switch size="sm" checked={cf.alarm} onCheckedChange={(v) => setCf({ ...cf, alarm: v })} className="cursor-pointer" />
                  alarms only
                </label>
                <label className="flex items-center gap-2">
                  <Switch size="sm" checked={cf.clear} onCheckedChange={(v) => setCf({ ...cf, clear: v })} className="cursor-pointer" />
                  hide encrypted
                </label>
                <span className="flex items-center gap-2 border-l pl-5">
                  <label className="flex items-center gap-2">
                    <Switch
                      size="sm"
                      checked={prefs.transcribe}
                      onCheckedChange={(v) => setPrefs((p) => ({ ...p, transcribe: v }))}
                      className="cursor-pointer"
                    />
                    transcripts
                  </label>
                  <select
                    value={prefs.model}
                    onChange={(e) => setPrefs((p) => ({ ...p, model: e.target.value as TranscribeModel }))}
                    className="h-7 rounded-md border border-input bg-transparent px-2 text-xs text-foreground"
                    aria-label="speech model"
                  >
                    {(Object.keys(MODEL_SIZES) as TranscribeModel[]).map((m) => (
                      <option key={m} value={m}>
                        {m}, {MODEL_SIZES[m]}
                      </option>
                    ))}
                  </select>
                  <span className={transcriber.state === "error" ? "text-destructive" : ""}>
                    {transcriber.state === "off"
                      ? "in your browser; the audio stays here"
                      : transcriber.state === "loading"
                        ? transcriber.total
                          ? `downloading the model, ${Math.round((transcriber.loaded / transcriber.total) * 100)}%`
                          : "loading the model…"
                        : transcriber.state === "ready"
                          ? `ready, on the ${transcriber.device === "webgpu" ? "graphics card" : "processor"}`
                          : `didn't load: ${transcriber.message}`}
                  </span>
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <span className="font-mono text-muted-foreground">
                    {filtering ? `${callsShown.length} of ${calls.current.length}` : `${calls.current.length}`}{" "}
                    {calls.current.length === 1 ? "call" : "calls"}
                  </span>
                  {filtering && (
                    <button type="button" className={BTN} onClick={() => setCf(NO_FILTER)}>
                      clear filters
                    </button>
                  )}
                  {callsShown.some((c) => c.samples > 0) && playButton("calls:shown", callsShown.slice().reverse(), "play these")}
                </span>
              </div>
            </div>
          )}

          {view === "live" && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
              <div className="min-w-0 space-y-4">
                <section
                  className={`rounded-xl border p-6 shadow-sm ${live?.alarm ? "border-red-500/60 bg-red-500/10" : live ? "border-emerald-500/30 bg-card" : "bg-card"}`}
                >
                  {live ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="live">live</Badge>
                        <Badge>{MODE_NAMES[live.mode] ?? live.mode}</Badge>
                        {live.group === false && <Badge>private</Badge>}
                        {live.alarm && <Badge tone="red">alarm</Badge>}
                        {live.enc && <Badge tone="amber">encrypted</Badge>}
                        {live.prio ? <Badge tone="blue">priority {live.prio}</Badge> : null}
                        {prefs.muted.includes(live.tg) && <Badge>muted here</Badge>}
                        <span className="ml-auto font-mono text-muted-foreground">{duration(now - live.start)}</span>
                      </div>
                      <p className="mt-5 text-4xl font-semibold text-foreground sm:text-5xl">{tgLabel(live)}</p>
                      <p className="mt-2 font-mono text-muted-foreground">
                        {live.mode === "F" ? `${mhz(live.freq)} MHz` : live.dst ? `${live.group === false ? "to" : "talkgroup"} ${live.dst}` : ""}
                        {tetra && cellName ? ` · ${cellName}` : ""}
                      </p>
                      {live.src && (
                        <p className="mt-4 text-xl text-foreground">
                          from{" "}
                          <button type="button" className="cursor-pointer hover:underline" onClick={() => openRadio(`${live.mode}:${live.src}`)}>
                            {srcLabel(live)}
                          </button>
                        </p>
                      )}
                      {prefs.transcribe && (live.words || live.wordsLive) && (
                        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-foreground/90">
                          “{live.words || live.wordsLive}”
                          <span className="ml-2 inline-block size-2 animate-pulse rounded-full bg-emerald-400 align-middle" />
                        </p>
                      )}
                      <div className="mt-6 h-1.5 w-full bg-muted">
                        <div className="h-full bg-emerald-400 transition-[width] duration-150" style={{ width: `${Math.round(level.current * 100)}%` }} />
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="font-mono text-xs text-muted-foreground">{connected ? (tetra ? "on the cell" : fresh && f.bc === "1" ? "broadcast fm: radio speaker only" : "listening") : "not connected"}</p>
                      <p className={`mt-3 text-4xl font-semibold ${movedRecently ? "text-emerald-300" : "text-foreground"}`}>
                        {fresh ? cellName || "--" : connected ? "waiting for the radio" : "connect the radio to start"}
                      </p>
                      {connected && fresh && f.bc === "1" && (
                        <div className="mt-4 rounded border border-amber-400/60 bg-amber-400/10 p-3 text-sm text-amber-200">
                          <p className="font-semibold">no audio or text here for broadcast fm</p>
                          <p className="mt-1">
                            the radio plays it on its own speaker and doesn&apos;t send it over the cable, so this page can&apos;t play, record or show it. listen on the radio itself, or switch to a mode this page can follow.
                          </p>
                        </div>
                      )}
                      {movedRecently && inf.pdln && <p className="mt-2 text-lg text-muted-foreground">moved from {inf.pdln}</p>}
                      {!connected && (
                        <p className="mt-3 max-w-xl text-muted-foreground">
                          plug in the programming cable with the radio on (not in burn mode), then press connect. Chrome or Edge, and a
                          Super62 build with the PC link. an RT-950 Pro can also connect over Bluetooth, without sound: turn it on
                          in the radio first (Settings, General). nothing leaves your computer.
                        </p>
                      )}
                      {calls.current[0] && (
                        <p className="mt-3 text-muted-foreground">
                          last: {tgLabel(calls.current[0])}
                          {calls.current[0].src ? ` from ${srcLabel(calls.current[0])}` : ""}, {clock(calls.current[0].start)}
                        </p>
                      )}
                      {prefs.transcribe && calls.current[0] && wordsLine(calls.current[0]) && (
                        <p className="mt-2 max-w-3xl text-lg leading-relaxed">{wordsLine(calls.current[0])}</p>
                      )}
                    </>
                  )}
                </section>

                {fresh && inf.txa !== undefined && (
                  <Card title="talk" description="from the computer's microphone">
                    <C62Talk
                      enabled={fresh && !!f.m && (inf.txa ?? "").includes(f.m)}
                      onAir={f.tx === "1"}
                      send={command}
                      mode={f.m}
                      dmrTo={
                        settings.current?.dtxtg
                          ? `TG ${settings.current.dtxtg === "0" ? "(built in)" : settings.current.dtxtg} from ${settings.current.dtxid === "0" || !settings.current.dtxid ? "the built-in ID" : settings.current.dtxid}`
                          : undefined
                      }
                    />
                  </Card>
                )}
                <Card title="activity">
                  {events.current.length === 0 ? (
                    <p className="text-muted-foreground/60">calls, cell moves, messages and mode changes show up here</p>
                  ) : (
                    <ul className="max-h-[22rem] space-y-1.5 overflow-auto">
                      {events.current.slice(0, 60).map((e) => (
                        <li key={e.id} className="flex gap-3">
                          <span className="font-mono text-xs text-muted-foreground">{clock(e.t)}</span>
                          <span className={`w-12 shrink-0 text-xs font-medium ${eventTone[e.kind]}`}>{e.kind}</span>
                          <span className="min-w-0 text-foreground">
                            {e.call
                              ? `${tgLabel(e.call)}${e.call.src ? ` from ${talkersLabel(e.call)}` : ""}${e.call.enc ? ", encrypted" : ""}`
                              : e.text}
                            {(() => {
                              // Its call: linked, or found by its start (entries made before the link)
                              const c = e.call ?? (e.kind === "call" || e.kind === "alarm" ? callByStart.get(e.t) : undefined);
                              const w = prefs.transcribe && c ? wordsLine(c) : null;
                              return w ? <span className="mt-0.5 block text-sm leading-relaxed">{w}</span> : null;
                            })()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>

              <div className="space-y-4">
                <Card title="on the radio" description="its screen and its keys">
                  {radioScreen}
                  <div className="mt-4">
                    <C62Keypad rt950={rt950} mode={f.m ?? "F"} enabled={fresh && !!inf.ctl} onPress={(k, long) => void command(`k ${k}${long ? " l" : ""}`)} />
                  </div>
                </Card>
                <Card title={tetra ? "cell" : (MODE_NAMES[f.m] ?? "radio")}>
                  <Facts rows={cellFacts} />
                </Card>
                <Card title="signal">
                  <p className="font-mono text-2xl text-foreground">{fresh && rssi !== null ? `${rssi} dBm` : "--"}</p>
                  {tetra && (
                    <div className="mt-3">
                      <Facts
                        rows={[
                          row("phase error", inf.pe ? `${inf.pe}%` : "--"),
                          row("offset", inf.cfo ? `${inf.cfo} Hz` : "--"),
                          row("overruns", inf.ovr ?? "--"),
                          row("resyncs", inf.rsy ?? "--"),
                        ]}
                      />
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          {view === "calls" && (
            <>
              {filtering && callsShown.length === 0 && calls.current.length > 0 ? (
                <p className="py-10 text-center text-muted-foreground/60">no calls match these filters</p>
              ) : (
                callsTable(callsShown)
              )}
              <p className="mt-3 text-xs text-muted-foreground/60">the last 30 minutes of audio are kept in this tab, nowhere else: save what you want to keep.</p>
            </>
          )}

          {view === "talkgroups" &&
            (tgs.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground/60">talkgroups show up here as they&apos;re heard</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem]">
                  <thead>
                    <tr>
                      <th className={TH}>mode</th>
                      <th className={TH}>id</th>
                      <th className={TH}>name</th>
                      <th className={TH}>calls</th>
                      <th className={TH}>airtime</th>
                      <th className={TH}>last heard</th>
                      <th className={TH} />
                    </tr>
                  </thead>
                  <tbody>
                    {tgs.map((t) => {
                      const on = live?.tg === t.key;
                      const tgCalls = calls.current.filter((c) => c.tg === t.key);
                      return (
                        <tr key={t.key} className={`border-t transition-colors hover:bg-muted/50 ${on ? "bg-emerald-500/5" : ""}`}>
                          <td className={TD}>
                            <Badge>{MODE_NAMES[t.mode] ?? t.mode}</Badge>
                          </td>
                          <td className={`${TD} font-mono text-xs text-muted-foreground`}>{t.id}</td>
                          <td className={`${TD} text-foreground`}>
                            {t.name || <span className="text-muted-foreground/60">no name</span>} {on && <Badge tone="green">live</Badge>}
                          </td>
                          <td className={`${TD} font-mono text-xs`}>{t.calls}</td>
                          <td className={`${TD} font-mono text-xs`}>{duration(t.airtime + (on && live ? now - live.start : 0))}</td>
                          <td className={`${TD} font-mono text-xs text-muted-foreground`}>{clock(t.last)}</td>
                          <td className={`${TD} whitespace-nowrap text-right`}>
                            <span className="inline-flex gap-1">
                              {tgCalls.some((c) => c.samples > 0) && playButton(`tg:${t.key}`, [...tgCalls].reverse(), "play all")}
                              <button
                                type="button"
                                className={`${BTN} ${prefs.muted.includes(t.key) ? "border-amber-500/60 text-amber-300" : ""}`}
                                onClick={() => toggle("muted", t.key)}
                                title="don't play it here (the radio still does)"
                              >
                                {prefs.muted.includes(t.key) ? "muted" : "mute"}
                              </button>
                              <button
                                type="button"
                                className={`${BTN} ${prefs.alert.includes(t.key) ? "border-sky-500/60 text-sky-300" : ""}`}
                                onClick={() => toggle("alert", t.key)}
                                title="a notification when a call starts"
                              >
                                {prefs.alert.includes(t.key) ? "alerting" : "alert"}
                              </button>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {view === "radios" &&
            (rads.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground/60">radio IDs show up here as they talk</p>
            ) : (
              <div className="grid gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
                <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={TH}>mode</th>
                        <th className={TH}>radio</th>
                        <th className={TH}>calls</th>
                        <th className={TH}>last heard</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rads.map((r) => (
                        <tr
                          key={r.key}
                          onClick={() => setRadioSel(r.key)}
                          className={`cursor-pointer border-t border-border transition-colors ${radioSel === r.key ? "bg-muted" : "hover:bg-muted/50"}`}
                        >
                          <td className={TD}>
                            <Badge>{MODE_NAMES[r.mode] ?? r.mode}</Badge>
                          </td>
                          <td className={TD}>
                            <span className="text-foreground">{r.name || r.id}</span>
                            {r.name && <span className="ml-2 font-mono text-xs text-muted-foreground">{r.id}</span>}
                          </td>
                          <td className={`${TD} font-mono text-xs`}>{r.calls}</td>
                          <td className={`${TD} font-mono text-xs text-muted-foreground`}>{clock(r.last)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="min-w-0">
                  {selRadio ? (
                    <Card title="radio">
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-2xl font-semibold text-foreground">{selRadio.name || selRadio.id}</p>
                        <Badge>{MODE_NAMES[selRadio.mode] ?? selRadio.mode}</Badge>
                        {selCalls.some((c) => c.samples > 0) && (
                          <span className="ml-auto">{playButton(`radio:${selRadio.key}`, [...selCalls].reverse(), "play all")}</span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        {selRadio.id} · {selRadio.calls} calls · last on {selRadio.lastTg}, {clock(selRadio.last)}
                      </p>
                      <div className="mt-4">{callsTable(selCalls, false)}</div>
                    </Card>
                  ) : (
                    <p className="py-10 text-center text-muted-foreground/60">pick a radio to hear what it said</p>
                  )}
                </div>
              </div>
            ))}

          {view === "network" && (
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title={tetra ? "this cell" : "receiver"}>
                {tetra && (
                  <p className={`mb-4 text-3xl font-semibold ${movedRecently ? "text-emerald-300" : "text-foreground"}`}>{inf.dln || "--"}</p>
                )}
                <Facts rows={cellFacts} />
              </Card>
              {tetra ? (
                <>
                  <Card title="neighbouring cells">
                    {neighbours.length === 0 ? (
                      <p className="text-muted-foreground/60">the cell hasn&apos;t sent its neighbours yet</p>
                    ) : (
                      <table className="w-full">
                        <thead>
                          <tr>
                            <th className={TH}>cell</th>
                            <th className={TH}>carrier</th>
                            <th className={TH}>area</th>
                            <th className={TH}>load</th>
                          </tr>
                        </thead>
                        <tbody>
                          {neighbours.map(([freq, la, load, name], i) => (
                            <tr key={`${freq}:${la}:${i}`} className="border-t transition-colors hover:bg-muted/50">
                              <td className={`${TD} text-foreground`}>{name || <span className="text-muted-foreground/60">not in your list</span>}</td>
                              <td className={`${TD} font-mono text-xs`}>{mhz(freq)}</td>
                              <td className={`${TD} font-mono text-xs`}>{la === "65535" ? "same" : la}</td>
                              <td className={`${TD} font-mono text-xs`}>{LOADS[Number(load)] ?? load}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Card>
                  <Card title={`best signal${inf.msa ? `, measured ${ago(Number(inf.msa) + (now - infoAt.current))}` : ""}`}>
                    {measured.length === 0 ? (
                      <p className="text-muted-foreground/60">no measurement yet: the radio measures the neighbours when the signal gets weak</p>
                    ) : (
                      <ul className="space-y-2">
                        {measured.map(([freq, dbm, name]) => (
                          <li key={freq} className="grid grid-cols-[minmax(0,10rem)_5rem_1fr_4rem] items-center gap-3">
                            <span className="truncate text-foreground">{name || mhz(freq)}</span>
                            <span className="font-mono text-xs text-muted-foreground">{mhz(freq)}</span>
                            <div className="h-2 bg-muted">
                              <div
                                className="h-full bg-sky-400"
                                style={{ width: `${Math.max(0, Math.min(100, ((Number(dbm) + 125) / 60) * 100))}%` }}
                              />
                            </div>
                            <span className="text-right font-mono text-xs">{dbm} dBm</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                  <Card title="cell moves">
                    {moves.current.length === 0 ? (
                      <p className="text-muted-foreground/60">none since you connected</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {moves.current.slice(0, 50).map((m, i) => (
                          <li key={i} className="flex gap-3">
                            <span className="font-mono text-xs text-muted-foreground">{clock(m.t)}</span>
                            <span className="text-muted-foreground">{m.from}</span>
                            <span className="text-muted-foreground/60">→</span>
                            <span className="text-foreground">{m.to}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                  <Card title="tetra test">
                    <Facts
                      rows={[
                        row("signal", rssi !== null ? `${rssi} dBm` : "--"),
                        row("phase error", inf.pe ? `${inf.pe}%` : "--"),
                        row("carrier offset", inf.cfo ? `${inf.cfo} Hz` : "--"),
                        row("overruns", inf.ovr ?? "--"),
                        row("resyncs", inf.rsy ?? "--"),
                        row("decoding", f.dec ? `${Math.round((Number(f.dec) / 255) * 100)}%` : "--"),
                      ]}
                    />
                  </Card>
                </>
              ) : (
                <Card title="on the radio">{radioScreen}</Card>
              )}
            </div>
          )}

          {view === "messages" &&
            (messages.current.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground/60">TETRA text messages (SDS) the radio decodes show up here</p>
            ) : (
              <ul className="max-w-3xl space-y-2">
                {messages.current.map((m) => (
                  <li key={m.id} className="rounded-xl border bg-card p-4 shadow-sm">
                    <p className="font-mono text-xs text-muted-foreground">
                      {clock(m.t)} · from {m.name ? `${m.name} (${m.src})` : m.src}
                      {m.dst ? ` · to ${m.dst}` : ""}
                    </p>
                    <p className="mt-1 leading-relaxed break-words text-foreground">{m.text}</p>
                  </li>
                ))}
              </ul>
            ))}

          {view === "log" && (
            <div className="flex h-full flex-col">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <input value={logFilter} onChange={(e) => setLogFilter(e.target.value)} placeholder="filter" className={`${INPUT} w-56`} />
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Switch size="sm" checked={logDsp} onCheckedChange={(v) => setLogDsp(v)} className="cursor-pointer" />
                  DSP debug lines
                </label>
                <button type="button" className={`${BTN} ml-auto`} onClick={() => setLogPaused((p) => !p)}>
                  {logPaused ? "resume" : "pause"}
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    log.current = [];
                  }}
                >
                  clear
                </button>
                <button
                  type="button"
                  className={BTN}
                  disabled={log.current.length === 0}
                  onClick={() =>
                    download(
                      new Blob([log.current.join("\n") + "\n"], { type: "text/plain" }),
                      `c62-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "")}.log`,
                    )
                  }
                >
                  save
                </button>
                <button
                  type="button"
                  className={BTN}
                  disabled={logShown.length === 0}
                  onClick={() => {
                    void navigator.clipboard.writeText(logShown.join("\n") + "\n").then(() => {
                      setLogCopied(true);
                      setTimeout(() => setLogCopied(false), 1500);
                    });
                  }}
                  title="copy the lines shown (filter applied) to the clipboard"
                >
                  {logCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {logCopied ? "copied" : "copy"}
                </button>
              </div>
              <div className="relative min-h-0 flex-1">
                <pre
                  ref={logBox}
                  onScroll={(e) => {
                    const b = e.currentTarget;
                    const atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 24;
                    logStick.current = atEnd;
                    if (atEnd !== logAtEnd) setLogAtEnd(atEnd);
                  }}
                  className="h-[calc(100vh-15rem)] min-h-[24rem] overflow-auto rounded-lg border bg-black p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground"
                >
                  {logShown.length ? logShown.slice(-800).join("\n") : "the radio's log lines show up here"}
                </pre>
                {!logAtEnd && logShown.length > 0 && (
                  <button
                    type="button"
                    className={`${BTN} absolute right-4 bottom-4 bg-background`}
                    onClick={() => {
                      logStick.current = true;
                      const box = logBox.current;
                      if (box) box.scrollTop = box.scrollHeight;
                      setLogAtEnd(true);
                    }}
                  >
                    ↓ latest
                  </button>
                )}
              </div>
              {fresh && inf.dbg ? (
                <form
                  className="mt-3 flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = debugCmd.trim();
                    if (!text) return;
                    // "@..." is a PC link command as it is, anything else a debug one
                    void command(text.startsWith("@") ? text.slice(1) : `d ${text}`);
                    debugHistory.current = [...debugHistory.current.filter((h) => h !== text), text].slice(-50);
                    debugHistoryAt.current = debugHistory.current.length;
                    setDebugCmd("");
                    logStick.current = true;
                    setLogAtEnd(true);
                  }}
                >
                  <span className="font-mono text-xs text-sky-400">&gt;</span>
                  <input
                    value={debugCmd}
                    onChange={(e) => setDebugCmd(e.target.value)}
                    onKeyDown={(e) => {
                      // Up and down go through the commands sent
                      const h = debugHistory.current;
                      if (e.key === "ArrowUp" && debugHistoryAt.current > 0) {
                        e.preventDefault();
                        debugHistoryAt.current--;
                        setDebugCmd(h[debugHistoryAt.current]);
                      } else if (e.key === "ArrowDown" && debugHistoryAt.current < h.length) {
                        e.preventDefault();
                        debugHistoryAt.current++;
                        setDebugCmd(h[debugHistoryAt.current] ?? "");
                      }
                    }}
                    placeholder='debug command, "help" lists them'
                    spellCheck={false}
                    autoComplete="off"
                    className={`${INPUT} min-w-64 flex-1 font-mono`}
                  />
                  {["help", "s", "t", "cells", "th", "mem"].map((c) => (
                    <button key={c} type="button" className={BTN} onClick={() => void command(`d ${c}`)}>
                      {c}
                    </button>
                  ))}
                </form>
              ) : null}
            </div>
          )}

          {view === "settings" && (
            <C62Settings
              values={settings.current}
              draft={settingsDraft}
              setDraft={setSettingsDraft}
              pending={pendingSettings}
              saving={savingSettings}
              connected={connected}
              onSave={(changes) => void saveSettings(changes)}
              onRefresh={() => {
                settingsAsked.current = Date.now();
                void command("g");
              }}
            />
          )}

          {FLASH_VIEWS.map(
            (page) =>
              (flashSeen.includes(page) || view === page) && (
                <div key={page} className={view === page ? "" : "hidden"}>
                  {connected && (
                    <div className="mb-6 flex flex-wrap items-center gap-3 border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-amber-200">
                      <span>
                        {rt950
                          ? "an RT-950 Pro is connected. these pages are for the C62 only: they can't write its firmware or channels."
                          : "the radio is connected for listening. disconnect it here first: the flasher needs the cable to itself."}
                      </span>
                      <button type="button" className={BTN} onClick={() => void disconnect()}>
                        disconnect
                      </button>
                    </div>
                  )}
                  {page === "firmware" && (
                    <p className="mb-6 max-w-3xl text-muted-foreground">
                      back up the radio and write a new Super62. your channel list and settings stay. the radio has to be in
                      burn mode, so the listening stops while you flash: connect again once the radio is back on. step by step
                      with cskburn is on the{" "}
                      <Link href="/projects/c62/flashing" className="underline underline-offset-2 hover:text-foreground">
                        flashing page
                      </Link>
                      .
                    </p>
                  )}
                  <div>
                    <C62Loader part={page === "firmware" ? "firmware" : "channels"} dock={dock} />
                  </div>
                </div>
              ),
          )}
        </div>
        <div ref={setDock} className={view === "channels" ? "shrink-0" : "hidden"} />
        {player && playerBar(player)}
      </SidebarInset>
    </SidebarProvider>,
  );
}
