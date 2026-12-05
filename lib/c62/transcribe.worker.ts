// Speech to text for the listening console, in the browser: Whisper through
// transformers.js, in this worker so the page and the live audio keep going.
// The model is downloaded from Hugging Face once and kept by the browser;
// the audio never leaves the computer.

import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

export type TranscribeModel = "tiny" | "base" | "small";

export type ToWorker =
  | { type: "load"; model: TranscribeModel }
  | { type: "transcribe"; id: number; audio: Float32Array; rate: number; live?: boolean };

export type FromWorker =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready"; device: "webgpu" | "wasm" }
  | { type: "error"; message: string }
  | { type: "result"; id: number; live: boolean; text: string; chunks: { start: number; end: number; text: string }[] };

const MODELS: Record<TranscribeModel, string> = {
  tiny: "onnx-community/whisper-tiny.en",
  base: "onnx-community/whisper-base.en",
  small: "onnx-community/whisper-small.en",
};

/* What Whisper writes for noise or silence, not speech */
const NOT_SPEECH = new Set(["", "you", "thank you", "thanks for watching", "bye", ".", "[blank_audio]", "(silence)"]);

env.allowLocalModels = false;

let asr: AutomaticSpeechRecognitionPipeline | null = null;
let loadedModel: TranscribeModel | null = null;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

async function load(model: TranscribeModel) {
  if (asr && loadedModel === model) {
    post({ type: "ready", device: "webgpu" in navigator ? "webgpu" : "wasm" });
    return;
  }
  asr = null;
  const files = new Map<string, { loaded: number; total: number }>();
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== "progress" || !p.file) return;
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    post({ type: "progress", loaded, total });
  };
  // The graphics card where the browser offers it, else the processor
  const gpu = "gpu" in navigator && (await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
  const device = gpu ? "webgpu" : "wasm";
  // pipeline()'s own typing is too large for TypeScript to resolve here
  const makePipeline = pipeline as unknown as (task: string, model: string, options: object) => Promise<unknown>;
  asr = (await makePipeline("automatic-speech-recognition", MODELS[model], {
    device,
    dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
    progress_callback,
  })) as AutomaticSpeechRecognitionPipeline;
  loadedModel = model;
  // One run on a second of silence: the first run sets everything up and is
  // slow; a call coming in shouldn't wait for it
  await asr(new Float32Array(16000)).catch(() => undefined);
  post({ type: "ready", device });
}

/** Whisper takes 16 kHz: the radio's 8 kHz, every other sample between */
function to16k(audio: Float32Array, rate: number) {
  if (rate === 16000) return audio;
  const ratio = 16000 / rate;
  const out = new Float32Array(Math.floor(audio.length * ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i / ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, audio.length - 1);
    out[i] = audio[i0] + (audio[i1] - audio[i0]) * (x - i0);
  }
  return out;
}

async function transcribe(id: number, audio: Float32Array, rate: number, live: boolean) {
  if (!asr) throw new Error("the model isn't loaded");
  const out = (await asr(to16k(audio, rate), {
    return_timestamps: true,
    chunk_length_s: 30,
    stride_length_s: 5,
  })) as { text: string; chunks?: { timestamp: [number, number | null]; text: string }[] };
  // Captioning marks, not words: ">>" for a new speaker, [INAUDIBLE],
  // [MUSIC], (static), music notes
  const clean = (t: string) =>
    t
      .replace(/>>+/g, " ")
      .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const text = clean(out.text ?? "");
  const speech = !NOT_SPEECH.has(text.toLowerCase().replace(/[.!?,\-\s]+$/, ""));
  post({
    type: "result",
    id,
    live,
    text: speech ? text : "",
    chunks: speech
      ? (out.chunks ?? [])
          .map((c) => ({ start: c.timestamp[0] ?? 0, end: c.timestamp[1] ?? audio.length / rate, text: clean(c.text) }))
          .filter((c) => c.text)
      : [],
  });
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    if (m.type === "load") await load(m.model);
    else if (m.type === "transcribe") await transcribe(m.id, m.audio, m.rate, m.live === true);
  } catch (err) {
    post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    if (m.type === "transcribe") post({ type: "result", id: m.id, live: m.live === true, text: "", chunks: [] });
  }
};
