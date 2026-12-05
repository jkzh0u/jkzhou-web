"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { cn } from "@/lib/utils";

// Talking through the radio from the computer (Super62 pclink_c62.h: "@p",
// "@a"): hold the button or the space bar, and the computer's microphone
// is sent to the radio, 8 kHz IMA ADPCM, 20 ms a line. The radio keys up as
// for its own PTT and drops by itself half a second after the audio stops.

const RATE = 8000;
const BLOCK = 160; // 20 ms
const IN_RATE = 48000;
const DECIM = IN_RATE / RATE;

/* Low-pass for 48 -> 8 kHz: windowed sinc, cut-off 3.4 kHz */
const TAPS = (() => {
  const n = 63;
  const fc = 3400 / IN_RATE;
  const t: number[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const m = i - (n - 1) / 2;
    const s = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1));
    t.push(s * w);
    sum += s * w;
  }
  return t.map((v) => v / sum);
})();

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060,
  1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const INDEX_STEP = [-1, -1, -1, -1, 2, 4, 6, 8];

/** One 20 ms block as the radio reads it: predictor, step index, nibbles */
function encodeBlock(samples: Int16Array, st: { pred: number; index: number }) {
  const out = new Uint8Array(3 + samples.length / 2);
  out[0] = st.pred & 255;
  out[1] = (st.pred >> 8) & 255;
  out[2] = st.index;
  for (let i = 0; i < samples.length; i++) {
    const step = STEPS[st.index];
    let diff = samples[i] - st.pred;
    let code = 0;
    if (diff < 0) {
      code = 8;
      diff = -diff;
    }
    let delta = step >> 3;
    if (diff >= step) {
      code |= 4;
      diff -= step;
      delta += step;
    }
    if (diff >= step >> 1) {
      code |= 2;
      diff -= step >> 1;
      delta += step >> 1;
    }
    if (diff >= step >> 2) {
      code |= 1;
      delta += step >> 2;
    }
    st.pred += code & 8 ? -delta : delta;
    st.pred = Math.max(-32768, Math.min(32767, st.pred));
    st.index = Math.max(0, Math.min(88, st.index + INDEX_STEP[code & 7]));
    out[3 + (i >> 1)] |= code << ((i & 1) * 4);
  }
  return out;
}

const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/* The worklet: each 128-sample quantum of the microphone, to the page */
const WORKLET = `class C62Tap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
}
registerProcessor("c62-tap", C62Tap);`;

export default function C62Talk({
  enabled,
  onAir,
  send,
  mode,
  dmrTo,
}: {
  /** The radio's mode letter (F, D...) */
  mode?: string;
  /** DMR: who the call goes to, as the radio's settings say */
  dmrTo?: string;
  /** The radio takes the computer's audio in this mode */
  enabled: boolean;
  /** The radio says it is transmitting */
  onAir: boolean;
  send: (cmd: string) => Promise<boolean>;
}) {
  const [talking, setTalking] = useState(false);
  const [micError, setMicError] = useState("");
  const [level, setLevel] = useState(0);
  const [gain, setGain] = useState(1);

  const ctx = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const talkingRef = useRef(false);
  const gainRef = useRef(1);
  const fir = useRef({ hist: new Float32Array(TAPS.length), pos: 0, phase: 0 });
  const block = useRef({ buf: new Int16Array(BLOCK), n: 0 });
  const adpcm = useRef({ pred: 0, index: 0 });
  const peak = useRef(0);

  useEffect(() => {
    gainRef.current = gain;
  }, [gain]);

  /** The microphone, started on the first press (the browser asks once) */
  const startMic = async () => {
    if (ctx.current) return true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const c = new AudioContext({ sampleRate: IN_RATE });
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      await c.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(c, "c62-tap");
      const silent = c.createGain();
      silent.gain.value = 0;
      c.createMediaStreamSource(s).connect(node).connect(silent).connect(c.destination);
      node.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data);
      ctx.current = c;
      stream.current = s;
      setMicError("");
      return true;
    } catch (e) {
      setMicError(e instanceof Error && e.name === "NotAllowedError" ? "the browser wasn't allowed to use the microphone" : String(e));
      return false;
    }
  };

  /** 48 kHz in: filtered, every 6th kept, 20 ms blocks out */
  const onSamples = (data: Float32Array) => {
    const f = fir.current;
    const g = gainRef.current;
    for (const x of data) {
      f.hist[f.pos] = x;
      f.pos = (f.pos + 1) % TAPS.length;
      if (++f.phase < DECIM) continue;
      f.phase = 0;
      let y = 0;
      for (let k = 0; k < TAPS.length; k++) y += TAPS[k] * f.hist[(f.pos + k) % TAPS.length];
      y *= g;
      peak.current = Math.max(peak.current, Math.abs(y));
      const b = block.current;
      b.buf[b.n++] = Math.max(-32768, Math.min(32767, Math.round(y * 32767)));
      if (b.n === BLOCK) {
        b.n = 0;
        if (talkingRef.current) void send(`a ${toBase64(encodeBlock(b.buf, adpcm.current))}`);
      }
    }
  };

  // The meter, a few times a second
  useEffect(() => {
    const t = setInterval(() => {
      setLevel(peak.current);
      peak.current = 0;
    }, 100);
    return () => clearInterval(t);
  }, []);

  const press = async () => {
    if (!enabled || talkingRef.current) return;
    if (!(await startMic())) return;
    adpcm.current = { pred: 0, index: 0 };
    talkingRef.current = true;
    setTalking(true);
    await send("p 1");
  };

  const release = async () => {
    if (!talkingRef.current) return;
    talkingRef.current = false;
    setTalking(false);
    await send("p 0");
  };

  // The space bar, outside text fields; letting go anywhere ends it
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !typing(e) && enabled) {
        e.preventDefault();
        void press();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && talkingRef.current) {
        e.preventDefault();
        void release();
      }
    };
    const away = () => void release();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  });

  // The microphone off when the card goes
  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
      void ctx.current?.close();
    },
    [],
  );

  const db = level > 0 ? 20 * Math.log10(level) : -60;
  const bar = Math.max(0, Math.min(1, (db + 50) / 50));

  return (
    <div className="space-y-3">
      {(talking || onAir) && (
        <p className={cn("rounded-md px-3 py-1.5 text-center text-sm font-semibold", onAir ? "bg-red-600 text-white" : "bg-amber-500/20 text-amber-200")}>
          {onAir ? "ON AIR" : "keying up…"}
        </p>
      )}
      <button
        type="button"
        disabled={!enabled}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          void press();
        }}
        onPointerUp={() => void release()}
        onPointerCancel={() => void release()}
        className={cn(
          "flex h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border text-base font-semibold transition-colors select-none disabled:cursor-not-allowed disabled:opacity-40",
          talking ? "border-red-500 bg-red-600 text-white" : "border-red-600/50 bg-red-500/10 text-red-200 hover:bg-red-500/20",
        )}
      >
        <Mic className="size-5" />
        {talking ? "talking: let go to stop" : "hold to talk (or the space bar)"}
      </button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="w-8">mic</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", db > -6 ? "bg-red-400" : db > -18 ? "bg-amber-300" : "bg-emerald-400")} style={{ width: `${bar * 100}%` }} />
        </div>
      </div>
      <label className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="w-8">level</span>
        <input type="range" min={0.2} max={3} step={0.1} value={gain} onChange={(e) => setGain(Number(e.target.value))} className="flex-1 accent-emerald-400" />
        <span className="w-10 text-right font-mono">×{gain.toFixed(1)}</span>
      </label>
      {micError && <p className="text-xs text-destructive">{micError}</p>}
      <p className="text-xs text-muted-foreground">
        {enabled
          ? `${mode === "D" ? `DMR${dmrTo ? `, ${dmrTo}` : ""}, encoded on the radio` : "FM"}, on the channel the radio is on. it stops by itself half a second after the computer stops sending. only transmit where your licence allows.`
          : "the radio sends the computer's microphone in FM, and in DMR with a build that has DMR voice."}
      </p>
    </div>
  );
}
