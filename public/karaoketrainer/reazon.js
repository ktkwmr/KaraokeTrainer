// ReazonSpeech k2 v2 (Japanese speech recognition) without sherpa-onnx's own runtime: the same features and the same
// greedy search as sherpa-onnx's offline transducer, around three ONNX models run by ONNX Runtime Web.
// Model: reazon-research/reazonspeech-k2-v2 (Apache-2.0; Reazon Holdings), a character-based RNN-T (Zipformer,
// 159M parameters), converted by k2-fsa (sherpa-onnx-zipformer-ja-reazonspeech-2024-08-01, int8), fetched in the
// build by scripts/fetch-whisper.mjs. Up to about 30 s of 16 kHz audio at a time.
// Pure functions (no DOM, no ONNX Runtime import): whisper.js runs them in its worker, and
// scripts/test/reazon-test.mjs checks them against sherpa-onnx in Node.
//
// Features (kaldi-native-fbank as sherpa-onnx sets it): 16 kHz, 25 ms frames every 10 ms, no snipped edges
// (frames centered, the edges reflected), DC removed, pre-emphasis 0.97, Povey window, 512-point FFT, power
// spectrum, 80 mel bins from 20 Hz to 7600 Hz (Kaldi's mel scale), natural log (floor: float epsilon).
// Decoding: the encoder once, then per encoder frame (40 ms) the joiner with the decoder's output for the last 2
// tokens; the highest token is taken (at most one per frame), blank (0) emits nothing.

export const RATE = 16000;
export const FRAME_SEC = 0.04;      // one encoder frame (4 feature frames)
const SHIFT = 160, WIN = 400, NFFT = 512, BINS = 80, LOW = 20, HIGH = RATE / 2 - 400;
const EPS = 1.1920928955078125e-7;  // float epsilon

// ---------- Features ----------
let tables = null;
function makeTables() {
  const win = new Float64Array(WIN);
  for (let i = 0; i < WIN; i++) win[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85);
  const mel = (f) => 1127 * Math.log(1 + f / 700);
  const ml = mel(LOW), mh = mel(HIGH), d = (mh - ml) / (BINS + 1);
  const half = NFFT / 2, bw = RATE / NFFT;
  // For each mel bin: its first FFT bin and weights
  const banks = [];
  for (let m = 0; m < BINS; m++) {
    const l = ml + m * d, c = ml + (m + 1) * d, r = ml + (m + 2) * d;
    let first = -1;
    const w = [];
    for (let k = 0; k < half; k++) {
      const x = mel(bw * k);
      if (x > l && x < r) {
        if (first < 0) first = k;
        w.push(x <= c ? (x - l) / (c - l) : (r - x) / (r - c));
      } else if (first >= 0) break;
    }
    banks.push({ first, w: Float64Array.from(w) });
  }
  // FFT: bit reversal and twiddles
  const rev = new Uint16Array(NFFT);
  for (let i = 0, bits = Math.log2(NFFT); i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float64Array(NFFT / 2), sin = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / NFFT); sin[i] = -Math.sin((2 * Math.PI * i) / NFFT); }
  return { win, banks, rev, cos, sin };
}
function fft(re, im, t) {
  const n = NFFT;
  for (let i = 0; i < n; i++) { const j = t.rev[i]; if (j > i) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
  for (let size = 2; size <= n; size <<= 1) {
    const h = size >> 1, step = n / size;
    for (let s = 0; s < n; s += size) {
      for (let k = 0; k < h; k++) {
        const wr = t.cos[k * step], wi = t.sin[k * step];
        const a = s + k, b = a + h;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}
// samples: Float32Array of 16 kHz audio in −1…1 → { data: Float32Array (frames × 80), frames }
export function fbank(samples) {
  if (!tables) tables = makeTables();
  const t = tables, n = samples.length;
  const frames = Math.floor((n + SHIFT / 2) / SHIFT);
  const out = new Float32Array(frames * BINS);
  const x = new Float64Array(WIN), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let f = 0; f < frames; f++) {
    const start = f * SHIFT + SHIFT / 2 - WIN / 2;
    let mean = 0;
    for (let i = 0; i < WIN; i++) {
      let s = start + i;
      if (s < 0) s = -s - 1;
      else if (s >= n) s = 2 * n - 1 - s;
      x[i] = s >= 0 && s < n ? samples[s] : 0;
      mean += x[i];
    }
    mean /= WIN;
    for (let i = 0; i < WIN; i++) x[i] -= mean;
    for (let i = WIN - 1; i > 0; i--) x[i] -= 0.97 * x[i - 1];
    x[0] -= 0.97 * x[0];
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) re[i] = x[i] * t.win[i];
    fft(re, im, t);
    for (let m = 0; m < BINS; m++) {
      const b = t.banks[m];
      let e = 0;
      for (let j = 0; j < b.w.length; j++) { const k = b.first + j; e += b.w[j] * (re[k] * re[k] + im[k] * im[k]); }
      out[f * BINS + m] = Math.log(Math.max(e, EPS));
    }
  }
  return { data: out, frames };
}

// ---------- Tokens ----------
// tokens.txt: "symbol id" per line → array of symbols by id
export function parseTokens(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^(.*)\s+(\d+)$/.exec(line);
    if (m) out[Number(m[2])] = m[1];
  }
  return out;
}

// ---------- Greedy search ----------
// run: { encoder(feats, frames) → { out: Float32Array (T × dim), T, dim }, decoder(ctx: [a, b]) → Float32Array (dim),
// joiner(enc: Float32Array, dec: Float32Array) → Float32Array (vocab) } (async; ONNX Runtime in the worker, fakes in
// tests). Returns [{ tok, t: seconds, p: probability of the token }].
// blankPenalty: subtracted from blank's logit before the choice (sherpa-onnx's blank_penalty). The model was trained on
// speech: on singing it can keep choosing blank and drop several words in a row; a penalty makes it emit more.
export async function greedy(feats, run, { context = 2, blank = 0, blankPenalty = 0 } = {}) {
  const enc = await run.encoder(feats.data, feats.frames);
  // Before the first token: −1 (no token) then blank, as icefall and sherpa-onnx start
  const hyp = [...new Array(context - 1).fill(-1), blank];
  let dec = await run.decoder(hyp.slice(-context));
  const out = [];
  for (let t = 0; t < enc.T; t++) {
    const logit = await run.joiner(enc.out.subarray(t * enc.dim, (t + 1) * enc.dim), dec);
    if (blankPenalty) logit[blank] -= blankPenalty;
    let best = 0, max = -Infinity;
    for (let i = 0; i < logit.length; i++) if (logit[i] > max) { max = logit[i]; best = i; }
    if (best === blank) continue;
    let sum = 0;
    for (let i = 0; i < logit.length; i++) sum += Math.exp(logit[i] - max);
    out.push({ tok: best, t: t * FRAME_SEC, p: 1 / sum });
    hyp.push(best);
    dec = await run.decoder(hyp.slice(-context));
  }
  return out;
}

// Tokens → words for the lyrics: one per character (the model's tokens are characters), with its time and probability.
// The end of a character: the start of the next one, at most maxLen later. Symbols such as <unk> are dropped.
export function toChunks(found, symbols, { maxLen = 0.6, last = Infinity } = {}) {
  const out = [];
  for (let i = 0; i < found.length; i++) {
    const sym = symbols[found[i].tok];
    if (!sym || /^<.*>$/.test(sym)) continue;
    const text = sym.replace(/▁/g, " ");
    const s = found[i].t;
    const next = found[i + 1] ? found[i + 1].t : Math.min(last, s + maxLen);
    out.push({ text, timestamp: [s, Math.max(s + FRAME_SEC, Math.min(next, s + maxLen))], p: found[i].p });
  }
  return out;
}
