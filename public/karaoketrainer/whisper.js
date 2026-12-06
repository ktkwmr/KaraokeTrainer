// Lyrics worker (module worker, started by index.html when you ask for the lyrics).
// Runs Whisper (speech recognition) on the separated vocal with Transformers.js, and sends back each word with its
// start and end. Nothing leaves the device: the model files come from this site (models/whisper-v2/, made by
// scripts/fetch-whisper.mjs) and are kept in Cache Storage (MODEL_CACHE), so later runs need no download.
//
// Libraries: Transformers.js (Hugging Face, Apache-2.0), which brings its own ONNX Runtime Web (MIT), loaded
// from jsDelivr with a pinned version. Models: OpenAI Whisper (MIT), converted to ONNX by the onnx-community.
//
// Only the parts of the song where the melody line (pitch.js) has singing are given to Whisper, at most 28 s at a
// time (lyrics.js speechSegments()): that skips the intro and interludes, and keeps Whisper from making up words
// in silence.
//
// Context across the pieces: each piece is given the end of the text heard before (PROMPT_TOKENS, after
// <|startofprev|>, as Whisper's own "condition on previous text" does), so the words fit what came before. A piece
// Whisper was unsure of, or that ran into a loop, is not passed on.
// How sure Whisper was of each word (p in the chunks): the probability of each token it chose, read by a logits
// processor that runs last (sureList()), mapped to the words by lyrics.js wordProbs().
//
// Messages from the page:
//   { type: "run", left, right: Int16Array (44.1 kHz vocal), line: Float32Array, duration, model: { id, repo, dtype },
//     device: "webgpu" | "wasm", language: "ja" | "en" | null (detect), fallback: "ja" | "en" (the page's language,
//     when detecting fails), fake?: chunks (tests only), debug?: true (send "log" messages), blankPenalty?: number (ReazonSpeech: see reazon.js greedy), noContext?: true (no
//     context across pieces; with ?debug=lyrics&ctx=0) }
// Messages to the page:
//   { type: "progress", stage: "download", loaded, total } | { stage: "init" } | { stage: "transcribe", done, total } (seconds)
//   { type: "done", chunks: [{ text, timestamp: [start, end], p? }] (seconds of the song; p: 0–1), words: true | false (false:
//     only sentence timings were available, spread over the characters), language: "ja" | "en" | …, detected: bool }
//   { type: "log", text } (only with debug: numbers, never the lyrics)
//   { type: "error", code: "nomodel" | "offline" | "download" | "memory" | "gpu" | "run", stage, message }

import { fbank, greedy, parseTokens, toChunks } from "./reazon.js";
import { speechSegments, splitLyrics, keptSteps, wordProbs, voicedShare, dropLoops, LOW_P, HIDE_P } from "./lyrics.js";

// Keep in sync with WHISPER_DIR / WHISPER_CACHE in index.html, KEEP / CDN in sw.js and scripts/fetch-whisper.mjs
const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";
const MODEL_DIR = "models/whisper-v2/";
const MODEL_CACHE = "karaoketrainer-whisper-v2";
// ReazonSpeech (Japanese only, reazon.js) runs on the ONNX Runtime Web the separation uses (separator.js ORT_BASE,
// sw.js ORT: keep the version in sync), already on the device after the song was separated
const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";
const SR = 44100, RATE = 16000;

// Running out of memory in ONNX Runtime Web shows as "Out of memory", "bad_alloc", "Aborted()" or only a number
// (the pointer of the C++ exception), e.g. on an iPhone
const MEM_ERR = /memory|alloc|RangeError|abort|^(Error: )?\d+$/i;
const post = (msg, transfer) => self.postMessage(msg, transfer || []);
let debug = false;
const mem = () => (self.performance && performance.memory ? " heap=" + Math.round(performance.memory.usedJSHeapSize / 1048576) + "MB" : "");
const log = (text) => { if (debug) post({ type: "log", text: text + mem() }); };
const fail = (message, code) => Object.assign(new Error(message), { code });
const base = new URL(MODEL_DIR, self.location.href).href;

// ---------- 44.1 kHz stereo 16-bit → 16 kHz mono float (windowed sinc, cut at 7.6 kHz) ----------
const HALF = 16, PHASES = 256;
function to16k(left, right) {
  const ratio = SR / RATE;
  const n = Math.floor(left.length / ratio);
  const out = new Float32Array(n);
  const fc = 7600 / SR;
  // Kernel for each fractional position (PHASES steps), 2·HALF taps
  const table = new Float32Array((PHASES + 1) * 2 * HALF);
  for (let p = 0; p <= PHASES; p++) {
    const frac = p / PHASES;
    let sum = 0;
    for (let j = 0; j < 2 * HALF; j++) {
      const x = j - HALF + 1 - frac;
      const sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * x) / HALF) + 0.08 * Math.cos((2 * Math.PI * x) / HALF);
      const v = Math.abs(x) >= HALF ? 0 : sinc * w;
      table[p * 2 * HALF + j] = v;
      sum += v;
    }
    for (let j = 0; j < 2 * HALF; j++) table[p * 2 * HALF + j] /= sum || 1;
  }
  const stereo = right && right !== left;
  const scale = stereo ? 0.5 / 32768 : 1 / 32768;
  const len = left.length;
  for (let i = 0; i < n; i++) {
    const c = i * ratio, i0 = Math.floor(c);
    const t = Math.round((c - i0) * PHASES) * 2 * HALF;
    let acc = 0;
    for (let j = 0; j < 2 * HALF; j++) {
      const k = i0 - HALF + 1 + j;
      if (k < 0 || k >= len) continue;
      acc += table[t + j] * (stereo ? left[k] + right[k] : left[k]);
    }
    out[i] = acc * scale;
  }
  return out;
}

// Silence where nobody sings: the separated vocal still carries some of the band, and Whisper turns that into
// made-up words. Kept: the frames of the melody line with singing, GATE_PAD around them (consonants such as s / k / t
// have no pitch), with 20 ms fades.
const GATE_PAD = 0.15;
function gate(audio, line) {
  if (!line || !line.length) return;
  const FPS = 100, per = RATE / FPS, pad = Math.round(GATE_PAD * FPS);
  const keep = new Uint8Array(line.length);
  let any = false;
  for (let k = 0; k < line.length; k++) {
    if (isNaN(line[k])) continue;
    any = true;
    for (let j = Math.max(0, k - pad); j <= Math.min(line.length - 1, k + pad); j++) keep[j] = 1;
  }
  if (!any) return;
  // Gain per frame with a 2-frame ramp, then per sample
  const g = new Float32Array(line.length);
  for (let k = 0; k < line.length; k++) g[k] = keep[k];
  for (let pass = 0; pass < 2; pass++) for (let k = 1; k < line.length - 1; k++) if (!keep[k]) g[k] = Math.max(g[k], (g[k - 1] + g[k + 1]) / 2 * 0.5);
  for (let i = 0; i < audio.length; i++) {
    const k = Math.min(line.length - 1, Math.floor(i / per));
    if (g[k] < 1) audio[i] *= g[k];
  }
}

// ---------- Model files from this site ----------
// manifest.json lists each file (some cut into parts under 25 MiB). Transformers.js asks for the files by URL
// (remoteHost below); this fetch joins the parts, answers its size probes from the manifest, and counts the
// downloaded bytes for the progress bar.
let manifest = null;
async function loadManifest() {
  let res;
  try { res = await fetch(base + "manifest.json", { cache: "no-cache" }); } catch (e) { throw fail(String(e.message || e), navigator.onLine === false ? "offline" : "download"); }
  if (!res.ok) throw fail("HTTP " + res.status + " manifest.json", "nomodel");
  manifest = await res.json();
}
function fileOf(url) {
  if (!manifest || !url.startsWith(base)) return null;
  const rest = url.slice(base.length).split("?")[0];
  for (const m of Object.values(manifest.models)) {
    if (rest.startsWith(m.repo + "/")) return { model: m, name: rest.slice(m.repo.length + 1), info: m.files[rest.slice(m.repo.length + 1)] || null };
  }
  return null;
}
let progress = { loaded: 0, total: 0, last: 0 };
function count(n) {
  progress.loaded += n;
  const now = Date.now();
  if (now - progress.last > 150) { progress.last = now; post({ type: "progress", stage: "download", loaded: progress.loaded, total: progress.total }); }
}
async function getOk(url) {
  let res;
  try { res = await fetch(url, { cache: "no-cache" }); } catch (e) { throw fail(String(e.message || e), navigator.onLine === false ? "offline" : "download"); }
  if (!res.ok) throw fail("HTTP " + res.status + " " + url, "download");
  return res;
}
async function modelFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const hit = fileOf(url);
  if (!hit) return fetch(input, init);
  if (!hit.info) return new Response("", { status: 404 });
  const headers = new Headers(init && init.headers);
  const size = String(hit.info.bytes);
  if (headers.get("Range")) {
    return new Response(new Uint8Array(1), { status: 206, headers: { "content-range": "bytes 0-0/" + size, "content-length": "1", "content-type": "application/octet-stream" } });
  }
  const dir = base + hit.model.repo + "/";
  const parts = hit.info.parts.slice();
  let reader = null;
  const body = new ReadableStream({
    async pull(ctrl) {
      for (;;) {
        if (!reader) {
          if (!parts.length) { ctrl.close(); return; }
          reader = (await getOk(dir + parts.shift())).body.getReader();
        }
        const { done, value } = await reader.read();
        if (done) { reader = null; continue; }
        count(value.length);
        ctrl.enqueue(value);
        return;
      }
    },
    cancel() { if (reader) reader.cancel().catch(() => {}); },
  });
  return new Response(body, { status: 200, headers: { "content-length": size, "content-type": "application/octet-stream" } });
}
// Bytes still to download (files not in the cache yet)
async function toDownload(model) {
  let total = 0;
  let cache = null;
  try { cache = await caches.open(MODEL_CACHE); } catch (e) {}
  for (const [name, f] of Object.entries(model.files)) {
    if (!/^onnx\//.test(name)) continue; // the weights only (index.html: whisperMissing)
    let hit = null;
    try { hit = cache && (await cache.match(base + model.repo + "/" + name)); } catch (e) {}
    if (!hit) total += f.bytes;
  }
  return total;
}

// ---------- Language ----------
// Transformers.js has no language detection: without a language it transcribes as English, which turns a
// Japanese song into made-up English. So the language is found here as Whisper itself does: the encoder hears up to
// DETECT_SEGS sung parts, the decoder is given only the start token, and the language token it scores highest
// (summed over the parts) wins.
const DETECT_SEGS = 3;
async function detectLanguage(T, asr, audio, segs) {
  const cfg = asr.model.generation_config || {};
  const langs = cfg.lang_to_id;
  if (!cfg.is_multilingual || !langs || cfg.decoder_start_token_id == null) return null;
  // The longest sung parts hear the most words
  const pick = segs.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, DETECT_SEGS);
  const score = new Map();
  for (const [s, e] of pick) {
    const piece = audio.subarray(Math.floor(s * RATE), Math.min(audio.length, Math.ceil(e * RATE)));
    const { input_features } = await asr.processor(piece);
    const ids = new T.Tensor("int64", BigInt64Array.from([BigInt(cfg.decoder_start_token_id)]), [1, 1]);
    const out = await asr.model({ input_features, decoder_input_ids: ids });
    const logits = out.logits, vocab = logits.dims[logits.dims.length - 1];
    const row = logits.data.subarray ? logits.data.subarray(logits.data.length - vocab) : Array.from(logits.data).slice(-vocab);
    // Softmax over the language tokens only
    const entries = Object.entries(langs);
    let max = -Infinity;
    for (const [, id] of entries) max = Math.max(max, Number(row[id]));
    let sum = 0;
    const p = entries.map(([tok, id]) => { const v = Math.exp(Number(row[id]) - max); sum += v; return [tok, v]; });
    for (const [tok, v] of p) score.set(tok, (score.get(tok) || 0) + v / sum);
    for (const v of Object.values(out)) { try { if (v && v.dispose) v.dispose(); } catch (e) {} }
  }
  let best = null, bestV = -1;
  for (const [tok, v] of score) if (v > bestV) { bestV = v; best = tok; }
  const m = best && /^<\|(.+)\|>$/.exec(best);
  return m ? m[1] : null;
}

// ---------- Context and confidence ----------
// The end of the text heard so far, given before the next piece (tokens; Whisper allows up to 223)
const PROMPT_TOKENS = 96;
// The decoder input for a piece: <|startofprev|> text <|startoftranscript|> <|lang|> <|transcribe|>, or null
// (no context, or the model lacks a token: Transformers.js then builds the usual start itself)
function promptIds(asr, language, text) {
  const cfg = asr.model.generation_config || {};
  text = String(text || "").trim();
  if (!text || !cfg.is_multilingual) return null;
  const tk = asr.tokenizer;
  let prev = cfg.prev_sot_token_id;
  if (prev == null) { try { prev = tk._tokenizer.token_to_id("<|startofprev|>"); } catch (e) {} }
  const sot = cfg.decoder_start_token_id;
  const lang = cfg.lang_to_id && cfg.lang_to_id["<|" + language + "|>"];
  const task = cfg.task_to_id && cfg.task_to_id.transcribe;
  if (prev == null || sot == null || lang == null || task == null) return null;
  let ids;
  try { ids = Array.from(tk.encode(" " + text, { add_special_tokens: false }), Number); } catch (e) { return null; }
  if (!ids.length) return null;
  return [Number(prev), ...ids.slice(-PROMPT_TOKENS), Number(sot), Number(lang), Number(task)];
}
// A logits processor list for one call of the pipeline whose last processor notes, at each step, the token greedy
// decoding takes (the highest) and its probability after all the other processors. Transformers.js adds its own
// Whisper processors with push() after this list is made: they go in before the note-taker.
function sureList(steps) {
  const note = (inputIds, logits) => {
    const row = logits[0].data;
    let max = -Infinity, arg = -1;
    for (let i = 0; i < row.length; i++) if (row[i] > max) { max = row[i]; arg = i; }
    let sum = 0;
    if (max > -Infinity) for (let i = 0; i < row.length; i++) { const v = row[i]; if (v > -Infinity) sum += Math.exp(v - max); }
    steps.push({ n: inputIds[0].length, tok: arg, p: sum ? 1 / sum : 0 });
    return logits;
  };
  return {
    processors: [note],
    push(x) { this.processors.splice(this.processors.length - 1, 0, x); },
    extend(xs) { for (const x of xs) this.push(x); },
    [Symbol.iterator]() { return this.processors.values(); },
  };
}
// p for each chunk of one pipeline call (null where it cannot be told)
function chunkProbs(asr, steps, chunks) {
  try {
    const cfg = asr.model.generation_config || {};
    const eos = Number(Array.isArray(cfg.eos_token_id) ? cfg.eos_token_id[0] : cfg.eos_token_id);
    const tsBegin = Number(cfg.no_timestamps_token_id) + 1;
    if (!(eos > 0) || !(tsBegin > 1) || !steps.length) return chunks.map(() => null);
    const kept = keptSteps(steps, eos, tsBegin);
    return wordProbs(kept, eos, (ids) => asr.tokenizer.decode(ids, { skip_special_tokens: true }), chunks.map((c) => c.text));
  } catch (e) {
    console.warn("Word probabilities not available", e);
    return chunks.map(() => null);
  }
}

// The context after a piece: its words added (those where somebody sings and Whisper was not very unsure), unless
// Whisper was unsure of the piece on the whole or it ran into a loop: then the context before is kept
function nextContext(context, added, line) {
  const kept = added.filter((c) => voicedShare(line, c.timestamp[0], c.timestamp[1]) >= 0.1);
  if (!kept.length) return context;
  const looped = dropLoops(kept.map((c) => ({ s: c.timestamp[0] }))).length < kept.length;
  const ps = kept.filter((c) => c.p != null).map((c) => c.p);
  const mean = ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 1;
  if (looped || mean < LOW_P) return context;
  const text = context + kept.filter((c) => !(c.p < HIDE_P)).map((c) => c.text).join("");
  return text.slice(-400);
}

// ---------- Recognition ----------
// Sentence timings only (a model without word timestamps): each sentence spread over its characters / words
function spread(chunks) {
  const out = [];
  for (const c of chunks) {
    const [s, e] = c.timestamp;
    const words = splitLyrics(c.text);
    if (!words.length || !(e > s)) continue;
    const weight = words.map((w) => Math.max(1, Array.from(w.t).length));
    const all = weight.reduce((a, b) => a + b, 0);
    let at = s;
    words.forEach((w, i) => {
      const d = ((e - s) * weight[i]) / all;
      out.push(c.p != null ? { text: w.t, timestamp: [at, at + d], p: c.p } : { text: w.t, timestamp: [at, at + d] });
      at += d;
    });
  }
  return out;
}

async function run(msg) {
  let stage = "download";
  debug = !!msg.debug;
  try {
    const segs = speechSegments(msg.line, msg.duration);
    const total = segs.reduce((a, [s, e]) => a + (e - s), 0);
    log("segments=" + segs.length + " sung=" + total.toFixed(1) + "s longest=" + Math.max(0, ...segs.map(([s, e]) => e - s)).toFixed(1) + "s context=" + (msg.noContext ? "off" : "on"));
    if (msg.fake) {
      // Tests: the chunks given, after the same progress messages
      log("test run: " + msg.fake.length + " chunks given");
      for (let i = 0, done = 0; i < segs.length; i++) { done += segs[i][1] - segs[i][0]; post({ type: "progress", stage: "transcribe", done, total }); await new Promise((r) => setTimeout(r, 20)); }
      post({ type: "done", chunks: msg.fake, words: true, language: msg.language || msg.fallback || "ja", detected: !msg.language });
      return;
    }
    await loadManifest();
    const model = manifest.models[msg.model.id];
    if (!model) throw fail("model " + msg.model.id + " is not on this site", "nomodel");
    progress = { loaded: 0, total: await toDownload(model), last: 0 };
    if (progress.total) post({ type: "progress", stage: "download", loaded: 0, total: progress.total });
    if (model.engine === "reazon") { await runReazon(msg, model, segs, total, (st) => { stage = st; }); return; }
    stage = "lib";
    log("model " + msg.model.id + " repo=" + model.repo + " dtype=" + JSON.stringify(model.dtype) + " toDownload=" + Math.round(progress.total / 1048576) + "MB");
    const T = await import(TF_URL);
    log("Transformers.js loaded");
    T.env.allowLocalModels = false;
    T.env.allowRemoteModels = true;
    T.env.remoteHost = base;
    T.env.remotePathTemplate = "{model}/";
    T.env.useBrowserCache = true;
    T.env.cacheKey = MODEL_CACHE;
    T.env.fetch = modelFetch;
    stage = "download";
    let asr;
    try {
      asr = await T.pipeline("automatic-speech-recognition", model.repo, { device: msg.device, dtype: model.dtype });
    } catch (err) {
      const text = String((err && err.message) || err);
      if (err && err.code) throw err;
      throw fail(text, MEM_ERR.test(text) ? "memory" : msg.device === "webgpu" ? "gpu" : navigator.onLine === false && progress.total ? "offline" : "run");
    }
    if (progress.total) post({ type: "progress", stage: "download", loaded: progress.total, total: progress.total });
    log("pipeline ready (" + msg.device + ")");
    stage = "init";
    post({ type: "progress", stage: "init" });
    const audio = to16k(msg.left, msg.right);
    gate(audio, msg.line);
    log("audio 16k: " + audio.length + " samples");
    stage = "transcribe";
    post({ type: "progress", stage: "transcribe", done: 0, total });
    // The language: chosen in the settings, or found from the singing (the page's language if that fails)
    let language = msg.language || null, detected = false;
    if (!language) {
      stage = "detect";
      post({ type: "progress", stage: "detect" });
      try { language = await detectLanguage(T, asr, audio, segs); detected = !!language; } catch (err) { console.warn("Language detection failed", err); }
      if (!language) language = msg.fallback || "ja";
      log("language " + language + (detected ? " (detected)" : " (fallback)"));
      stage = "transcribe";
    }
    post({ type: "progress", stage: "transcribe", done: 0, total, language, detected });
    const chunks = [];
    let words = true, done = 0, lastEnd = -Infinity;
    let context = "", useContext = !msg.noContext, si = 0;
    for (const [s, e] of segs) {
      si++;
      const t0 = Date.now();
      const piece = audio.subarray(Math.floor(s * RATE), Math.min(audio.length, Math.ceil(e * RATE)));
      const opts = { task: "transcribe", language };
      let out, steps = [];
      if (words) {
        // With the text heard before (word timestamps only: Transformers.js strips the context from the words
        // there, not from sentence timestamps)
        const prompt = useContext ? promptIds(asr, language, context) : null;
        log("piece " + si + "/" + segs.length + " start " + s.toFixed(1) + "–" + e.toFixed(1) + "s (" + (e - s).toFixed(1) + "s) prompt=" + (prompt ? prompt.length - 4 : 0) + " tokens");
        const call = (ids) => { steps = []; return asr(piece, { ...opts, return_timestamps: "word", logits_processor: sureList(steps), ...(ids ? { decoder_input_ids: ids } : {}) }); };
        try {
          try {
            out = await call(prompt);
          } catch (err) {
            if (!prompt || /attention|alignment_heads|token_timestamps/i.test(String((err && err.message) || err))) throw err;
            // Something about the context failed: without it from here on
            console.warn("Recognition with the text before failed, going on without it", err);
            log("piece " + si + " failed with the context, again without: " + String((err && err.message) || err).slice(0, 200));
            useContext = false;
            out = await call(null);
          }
        } catch (err) {
          // A model exported without cross attentions has no word timestamps: sentences from here on
          if (!/attention|alignment_heads|token_timestamps/i.test(String((err && err.message) || err))) throw err;
          console.warn("No word timestamps, using sentence timestamps", err);
          words = false;
        }
      }
      if (!words) { steps = []; out = await asr(piece, { ...opts, return_timestamps: true, logits_processor: sureList(steps) }); }
      let got = (out && out.chunks) || [];
      log("piece " + si + " decoded: chunks=" + got.length + " steps=" + steps.length + " passes=" + steps.filter((st, i) => i === 0 || st.n <= steps[i - 1].n).length + " in " + ((Date.now() - t0) / 1000).toFixed(1) + "s");
      const probs = chunkProbs(asr, steps, got);
      got = got.map((c, i) => (probs[i] != null ? { ...c, p: probs[i] } : c));
      if (!words) got = spread(got);
      const added = [];
      for (const c of got) {
        const ts = c.timestamp || [];
        const a = (ts[0] != null ? ts[0] : 0) + s;
        const b = ts[1] != null ? ts[1] + s : a + 0.3;
        // The pieces overlap a little (padding): a word already taken from the piece before is skipped
        if ((a + b) / 2 < lastEnd) continue;
        const ch = { text: c.text, timestamp: [a, Math.min(b, e)] };
        if (c.p != null) ch.p = c.p;
        chunks.push(ch);
        added.push(ch);
      }
      if (chunks.length) lastEnd = chunks[chunks.length - 1].timestamp[1];
      context = nextContext(context, added, msg.line);
      { const ps = added.filter((c) => c.p != null).map((c) => c.p); log("piece " + si + " kept: words=" + added.length + " meanP=" + (ps.length ? (ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(2) : "-") + " context=" + context.length + " chars"); }
      done += e - s;
      post({ type: "progress", stage: "transcribe", done, total });
    }
    try { await asr.dispose(); } catch (e) {}
    post({ type: "done", chunks, words, language, detected });
  } catch (err) {
    const text = String((err && err.message) || err);
    log("error at " + stage + ": " + text.slice(0, 300) + " " + String((err && err.stack) || "").slice(0, 400));
    post({ type: "error", code: err.code || (MEM_ERR.test(text) ? "memory" : "run"), stage, message: text });
  }
}

// ---------- ReazonSpeech (Japanese only) ----------
// The model's files from this site through modelFetch (parts joined, download counted), kept in MODEL_CACHE
async function modelBytes(model, name) {
  const url = base + model.repo + "/" + name;
  let cache = null;
  try { cache = await caches.open(MODEL_CACHE); } catch (e) {}
  let res = null;
  try { res = cache && (await cache.match(url)); } catch (e) {}
  if (res) return new Uint8Array(await res.arrayBuffer());
  res = await modelFetch(url);
  if (!res.ok) throw fail("HTTP " + res.status + " " + name, "download");
  const buf = await res.arrayBuffer();
  if (cache && /^onnx\//.test(name)) { try { await cache.put(url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })); } catch (e) { console.warn("Not cached", name, e); } }
  return new Uint8Array(buf);
}
async function runReazon(msg, model, segs, total, setStage) {
  setStage("download");
  const sym = parseTokens(new TextDecoder().decode(await modelBytes(model, "tokens.txt")));
  const files = {};
  for (const part of ["encoder", "decoder", "joiner"]) files[part] = await modelBytes(model, "onnx/" + part + ".int8.onnx");
  if (progress.total) post({ type: "progress", stage: "download", loaded: progress.total, total: progress.total });
  setStage("lib");
  const ort = await import(ORT_BASE + "ort.wasm.min.mjs");
  ort.env.wasm.wasmPaths = ORT_BASE;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  log("ONNX Runtime loaded, threads=" + ort.env.wasm.numThreads);
  setStage("init");
  post({ type: "progress", stage: "init" });
  let enc, dec, joi;
  try {
    enc = await ort.InferenceSession.create(files.encoder);
    files.encoder = null;
    dec = await ort.InferenceSession.create(files.decoder);
    joi = await ort.InferenceSession.create(files.joiner);
  } catch (err) {
    const text = String((err && err.message) || err);
    throw fail(text, MEM_ERR.test(text) ? "memory" : "run");
  }
  log("sessions ready");
  const run = {
    async encoder(data, frames) {
      const o = await enc.run({ x: new ort.Tensor("float32", data, [1, frames, 80]), x_lens: new ort.Tensor("int64", BigInt64Array.from([BigInt(frames)]), [1]) });
      const e = o.encoder_out;
      return { out: e.data, T: Number(o.encoder_out_lens.data[0]), dim: e.dims[2] };
    },
    async decoder(ctx) { return (await dec.run({ y: new ort.Tensor("int64", BigInt64Array.from(ctx.map(BigInt)), [1, ctx.length]) })).decoder_out.data; },
    async joiner(e, d) { return (await joi.run({ encoder_out: new ort.Tensor("float32", e, [1, e.length]), decoder_out: new ort.Tensor("float32", d, [1, d.length]) })).logit.data; },
  };
  // Trial (2026-12-06): ?blank=<n> on the page, against words dropped in a row on singing
  const blankPenalty = Math.max(0, Math.min(10, Number(msg.blankPenalty) || 0));
  log("blank penalty: " + blankPenalty);
  const audio = to16k(msg.left, msg.right);
  gate(audio, msg.line);
  log("audio 16k: " + audio.length + " samples");
  setStage("transcribe");
  post({ type: "progress", stage: "transcribe", done: 0, total, language: "ja", detected: false });
  const chunks = [];
  let done = 0, si = 0;
  for (const [s, e] of segs) {
    si++;
    const t0 = Date.now();
    log("piece " + si + "/" + segs.length + " start " + s.toFixed(1) + "–" + e.toFixed(1) + "s (" + (e - s).toFixed(1) + "s)");
    const piece = audio.subarray(Math.floor(s * RATE), Math.min(audio.length, Math.ceil(e * RATE)));
    const found = await greedy(fbank(piece), run, { blankPenalty });
    const got = toChunks(found, sym, { last: e - s });
    // The pieces overlap a little (padding): a character already taken from the piece before is skipped
    const lastEnd = chunks.length ? chunks[chunks.length - 1].timestamp[1] : -Infinity;
    for (const c of got) {
      const a = c.timestamp[0] + s, b = Math.min(c.timestamp[1] + s, e);
      if ((a + b) / 2 < lastEnd) continue;
      chunks.push({ text: c.text, timestamp: [a, b], p: c.p });
    }
    const ps = got.map((c) => c.p);
    log("piece " + si + " done: chars=" + got.length + " meanP=" + (ps.length ? (ps.reduce((x, y) => x + y, 0) / ps.length).toFixed(2) : "-") + " in " + ((Date.now() - t0) / 1000).toFixed(1) + "s");
    done += e - s;
    post({ type: "progress", stage: "transcribe", done, total });
  }
  for (const sess of [enc, dec, joi]) { try { await sess.release(); } catch (e) {} }
  post({ type: "done", chunks, words: true, language: "ja", detected: false });
}

self.onmessage = (e) => {
  if (e.data && e.data.type === "run") run(e.data);
};
