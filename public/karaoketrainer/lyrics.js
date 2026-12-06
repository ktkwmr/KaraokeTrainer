// Lyrics on the timeline: turning Whisper's word timestamps (whisper.js) into words to show under the melody,
// moving pasted lyrics onto those timings, and snapping word starts to the note starts of the melody line.
// Pure functions (no DOM): the page imports this module, and scripts/test/lyrics-test.mjs tests it in Node.
//
// A word: { t: text shown, s: start (s), e: end (s), br: true when it starts a new line }
// All times are in the song's own time (as everywhere in the page), whatever the tempo.
// The melody line: one value per 10 ms (FPS), the note bar's pitch, NaN where nobody sings (pitch.js).

export const FPS = 100;
// A word start moves to the nearest note start within this distance (seconds)
export const SNAP_TOL = 0.15;
export const MIN_WORD = 0.06;   // shortest word (seconds)
export const MIN_STEP = 0.03;   // two words never start closer than this (seconds)
export const LINE_GAP = 0.8;    // recognized words: a pause this long starts a new line
export const LINE_CHARS = 24;   // … and a line this long breaks at the next short pause
const MAX_GUESS = 0.35;         // a pasted character with no match gets at most this long (seconds)
const MAX_CELLS = 40e6;         // alignment table limit (characters of the lyrics × characters recognized)

// ---------- Normalizing text for matching ----------
// Full-width / half-width unified (NFKC), katakana → hiragana, lower case, only letters and numbers
const KEEP = /[\p{L}\p{N}]/u;
export function normChar(ch) {
  let c = ch.normalize("NFKC").toLowerCase();
  let out = "";
  for (const x of c) {
    const code = x.codePointAt(0);
    const h = code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : x;
    if (KEEP.test(h)) out += h;
  }
  return out;
}
export function normalize(text) {
  let out = "";
  for (const ch of String(text || "")) out += normChar(ch);
  return out;
}

// ---------- Pasted lyrics → words ----------
// Latin words (and numbers) are one word each; Japanese / Chinese characters one each, with small kana,
// the long vowel mark and punctuation joined to the character before them. Line breaks are kept.
const LATIN = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}'’]/u;
const ATTACH = /[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰ-ㇿーｧ-ｯｰ゛゜]/u;
export function splitLyrics(text) {
  const words = [];
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let first = true;
    let cur = null; // the word being built
    let latin = false;
    const push = () => { if (cur && cur.t) { cur.br = first; first = false; words.push(cur); } cur = null; };
    for (const ch of line) {
      if (/\s/u.test(ch)) { push(); continue; }
      const n = normChar(ch);
      if (LATIN.test(ch) && n) {
        if (!cur || !latin) { push(); cur = { t: "" }; latin = true; }
        cur.t += ch;
        continue;
      }
      if (ATTACH.test(ch) || !n) {
        // Joined to the word before (punctuation, small kana); at the start of a line, to the next one
        if (cur) cur.t += ch;
        else if (words.length && !first) words[words.length - 1].t += ch;
        else { cur = { t: ch }; latin = false; }
        continue;
      }
      // A character of its own (kana, kanji, hangul…)
      if (cur && !latin && !normalize(cur.t)) { cur.t += ch; continue; } // a line that began with punctuation
      push();
      cur = { t: ch };
      latin = false;
    }
    push();
  }
  return words;
}

// ---------- Whisper's chunks ----------
// chunks: [{ text, timestamp: [start, end], p? }] in seconds of the song. Words where the melody line has (almost)
// nobody singing are dropped: Whisper writes made-up text into silence ("thank you for watching" and the like).
// p: how sure Whisper was of the word (0–1, whisper.js wordProbs()); missing in lyrics recognized before 2026-12-06.
// Recognized words to show (wordsFromAsr()): below HIDE_P left out, below LOW_P shown faint (word.low). Only for
// the recognized text: pasted lyrics are shown as pasted. Rough values: no real model can run here to tune them.
export const LOW_P = 0.45;
export const HIDE_P = 0.15;
export function voicedShare(line, s, e, pad = 0.3) {
  if (!line || !line.length) return 1;
  const k0 = Math.max(0, Math.floor((s - pad) * FPS)), k1 = Math.min(line.length, Math.ceil((e + pad) * FPS));
  if (k1 <= k0) return 0;
  let n = 0;
  for (let k = k0; k < k1; k++) if (!isNaN(line[k])) n++;
  return n / (k1 - k0);
}
export function cleanChunks(chunks, line, duration) {
  const out = [];
  for (const c of chunks || []) {
    const text = String(c.text || "").trim();
    if (!text) continue;
    let [s, e] = c.timestamp || [];
    if (!(s >= 0)) continue;
    if (!(e > s)) e = s + 0.3;
    if (duration) { s = Math.min(s, duration); e = Math.min(e, duration); }
    if (e <= s) continue;
    if (line && voicedShare(line, s, e) < 0.1) continue;
    const w = { t: text, s, e };
    if (c.p >= 0 && c.p <= 1) w.p = Math.round(c.p * 1000) / 1000;
    out.push(w);
  }
  out.sort((a, b) => a.s - b.s);
  return dropLoops(out);
}

// When Whisper loses its place it repeats a word many times, all at (nearly) the same time: drop runs of
// LOOP_RUN or more words that start within 0.01 s of each other
export const LOOP_RUN = 4;
export function dropLoops(words) {
  const out = [];
  for (let i = 0; i < words.length; ) {
    let j = i + 1;
    while (j < words.length && words[j].s - words[i].s <= 0.01) j++;
    if (j - i < LOOP_RUN) for (let k = i; k < j; k++) out.push(words[k]);
    i = j;
  }
  return out;
}

// Recognized words to show as they are (no pasted lyrics): new lines at pauses. Words Whisper was very unsure of
// are left out, unsure ones marked low (shown faint)
export function wordsFromAsr(asr) {
  const words = [];
  let chars = 0;
  for (let i = 0; i < asr.length; i++) {
    const a = asr[i];
    if (a.p < HIDE_P) continue;
    const prev = words[words.length - 1];
    const gap = prev ? a.s - prev.e : Infinity;
    const br = !prev || gap >= LINE_GAP || (chars >= LINE_CHARS && gap >= 0.25) || chars >= LINE_CHARS + 8;
    if (br) chars = 0;
    chars += normalize(a.t).length || 1;
    const w = { t: a.t, s: a.s, e: Math.max(a.e, a.s + MIN_WORD), br };
    if (a.p < LOW_P) w.low = true;
    words.push(w);
  }
  return fixOrder(words);
}
// How many recognized words wordsFromAsr() leaves out or shows faint
export function unsureCount(asr) {
  let hidden = 0, low = 0;
  for (const a of asr || []) { if (a.p < HIDE_P) hidden++; else if (a.p < LOW_P) low++; }
  return { hidden, low };
}

// ---------- How sure Whisper was of each word (used by whisper.js) ----------
// steps: what the decoder chose at each step, in order, over all of Transformers.js's passes for one piece of
// audio: { n: tokens before this one (the prompt included), tok, p: its probability }. Transformers.js decodes
// 30 s at a time and, when a pass ends inside a sentence, throws away the tokens after the last pair of
// timestamps and decodes them again in the next pass (WhisperForConditionalGeneration._generate_with_seek);
// the same is done here, so the result lines up with the tokens of the words it returns.
// A new pass starts where n goes back. eos: the end token; tsBegin: the first timestamp token.
export function keptSteps(steps, eos, tsBegin) {
  const passes = [];
  let cur = null;
  for (const st of steps) {
    if (!cur || st.n <= cur[cur.length - 1].n) passes.push((cur = []));
    cur.push(st);
  }
  const out = [];
  for (const pass of passes) {
    const gen = pass.slice();
    if (gen.length && gen[gen.length - 1].tok === eos) gen.pop();
    if (!gen.length) break;
    const isTs = gen.map((g) => g.tok >= tsBegin);
    const single = gen.length >= 2 && isTs[gen.length - 1] && !isTs[gen.length - 2];
    let last = -1;
    for (let i = 0; i + 1 < gen.length; i++) if (isTs[i] && isTs[i + 1]) last = i + 1;
    const keep = last >= 0 && !single ? last : gen.length;
    out.push(...gen.slice(0, keep));
  }
  return out;
}
// The probability of each word: the text tokens (below eos) are decoded one more at a time to see which characters
// each brings (a token can carry half a character: its probability waits for the token that completes it, the
// lower one counts), then each word is found in the decoded text in order and gets the mean over its characters.
// decode(ids) → text; texts: the words' texts in order. Returns p (0–1) or null (word not found) for each.
export function wordProbs(kept, eos, decode, texts) {
  const toks = kept.filter((k) => k.tok < eos);
  const charP = [];
  let full = "", pending = 1;
  for (let i = 0; i < toks.length; i++) {
    pending = Math.min(pending, toks[i].p);
    const text = decode(toks.slice(0, i + 1).map((k) => k.tok)).replace(/\uFFFD+$/, "");
    if (text.length <= full.length) continue;
    for (let j = full.length; j < text.length; j++) charP[j] = pending;
    full = text;
    pending = 1;
  }
  const out = [];
  let at = 0;
  for (const raw of texts) {
    const w = String(raw || "").trim();
    const i = w ? full.indexOf(w, at) : -1;
    // Not found, or found far ahead (a word of its own was missed): unknown
    if (i < 0 || i - at > 8) { out.push(null); continue; }
    let sum = 0;
    for (let j = i; j < i + w.length; j++) sum += charP[j];
    out.push(sum / w.length);
    at = i + w.length;
  }
  return out;
}

// ---------- Pasted lyrics aligned to the recognized ones ----------
// Both are turned into normalized characters; an edit-distance alignment (Needleman–Wunsch) pairs them, the
// paired characters take the recognized times, and the others are placed between their neighbours.
function asrChars(asr) {
  const out = [];
  for (const a of asr) {
    const n = Array.from(normalize(a.t));
    if (!n.length) continue;
    const d = (a.e - a.s) / n.length;
    n.forEach((c, i) => out.push({ c, s: a.s + i * d, e: a.s + (i + 1) * d }));
  }
  return out;
}
// Pairs: for each character of p, the index in q it is matched to (or −1)
export function alignChars(p, q) {
  const n = p.length, m = q.length;
  const pair = new Int32Array(n).fill(-1);
  if (!n || !m) return pair;
  if (n * m > MAX_CELLS) {
    // Too long to align: spread proportionally
    for (let i = 0; i < n; i++) pair[i] = Math.min(m - 1, Math.floor((i * m) / n));
    return pair;
  }
  // dir: 0 diagonal, 1 up (p char unmatched), 2 left (q char unmatched)
  const dir = new Uint8Array((n + 1) * (m + 1));
  let prev = new Int32Array(m + 1), row = new Int32Array(m + 1);
  for (let j = 0; j <= m; j++) { prev[j] = j; dir[j] = 2; }
  for (let i = 1; i <= n; i++) {
    row[0] = i;
    dir[i * (m + 1)] = 1;
    const pc = p[i - 1];
    for (let j = 1; j <= m; j++) {
      const diag = prev[j - 1] + (pc === q[j - 1] ? 0 : 1);
      const up = prev[j] + 1, left = row[j - 1] + 1;
      let best = diag, d = 0;
      if (up < best) { best = up; d = 1; }
      if (left < best) { best = left; d = 2; }
      row[j] = best;
      dir[i * (m + 1) + j] = d;
    }
    [prev, row] = [row, prev];
  }
  let i = n, j = m;
  while (i > 0 && j > 0) {
    const d = dir[i * (m + 1) + j];
    if (d === 0) { pair[i - 1] = j - 1; i--; j--; }
    else if (d === 1) i--;
    else j--;
  }
  return pair;
}

// text: the pasted lyrics; asr: cleanChunks() output; voiced: [start, end] of the singing (when nothing was
// recognized, the lyrics are spread over it)
export function alignLyrics(text, asr, voiced) {
  const words = splitLyrics(text);
  if (!words.length) return [];
  // Characters of the lyrics, with the word each belongs to
  const pc = [], owner = [];
  words.forEach((w, wi) => {
    const n = Array.from(normalize(w.t));
    w.n = n.length;
    n.forEach((c) => { pc.push(c); owner.push(wi); });
  });
  const qa = asrChars(asr || []);
  const pair = alignChars(pc, qa.map((x) => x.c));
  const cs = new Float64Array(pc.length).fill(NaN), ce = new Float64Array(pc.length).fill(NaN);
  for (let i = 0; i < pc.length; i++) if (pair[i] >= 0) { cs[i] = qa[pair[i]].s; ce[i] = qa[pair[i]].e; }
  fillGaps(cs, ce, voiced);
  // Word times from its characters; a word with no letters (only symbols) sits right after the one before
  let ci = 0;
  const out = [];
  for (const w of words) {
    let s, e;
    if (w.n) { s = cs[ci]; e = ce[ci + w.n - 1]; ci += w.n; }
    else { const p = out[out.length - 1]; s = p ? p.e : voiced ? voiced[0] : 0; e = s + MIN_WORD; }
    out.push({ t: w.t, s, e, br: !!w.br });
  }
  return fixOrder(out);
}
// Characters without a time: placed between the matched ones around them (at most MAX_GUESS each, next to
// the matched character before them), before the first and after the last
function fillGaps(cs, ce, voiced) {
  const n = cs.length;
  const known = [];
  for (let i = 0; i < n; i++) if (!isNaN(cs[i])) known.push(i);
  if (!known.length) {
    const [a, b] = voiced && voiced[1] > voiced[0] ? voiced : [0, n * 0.3];
    const d = (b - a) / n;
    for (let i = 0; i < n; i++) { cs[i] = a + i * d; ce[i] = a + (i + 1) * d; }
    return;
  }
  // Before the first match: packed in front of it
  const f = known[0];
  for (let i = f - 1; i >= 0; i--) { ce[i] = cs[i + 1]; cs[i] = Math.max(0, ce[i] - MAX_GUESS * 0.7); }
  // Between two matches
  for (let k = 0; k + 1 < known.length; k++) {
    const a = known[k], b = known[k + 1];
    const cnt = b - a - 1;
    if (!cnt) continue;
    const t0 = ce[a], t1 = cs[b];
    const d = Math.min(MAX_GUESS, Math.max(0, t1 - t0) / cnt);
    for (let i = 1; i <= cnt; i++) { cs[a + i] = t0 + (i - 1) * d; ce[a + i] = t0 + i * d; }
  }
  // After the last match
  const l = known[known.length - 1];
  for (let i = l + 1; i < n; i++) { cs[i] = ce[i - 1]; ce[i] = cs[i] + MAX_GUESS * 0.7; }
}

// Starts in order, each word at least MIN_WORD long, no word running into the next
export function fixOrder(words) {
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (i > 0 && w.s < words[i - 1].s + MIN_STEP) w.s = words[i - 1].s + MIN_STEP;
    if (!(w.e >= w.s + MIN_WORD)) w.e = w.s + MIN_WORD;
  }
  for (let i = 0; i + 1 < words.length; i++) if (words[i].e > words[i + 1].s) words[i].e = Math.max(words[i].s + MIN_STEP * 0.5, words[i + 1].s);
  return words;
}

// ---------- Snapping to the melody ----------
// Note starts of the melody line: where a note bar begins. strong: after a rest (a new phrase or a new breath)
export function onsetsOf(line) {
  const out = [];
  if (!line) return out;
  for (let k = 0; k < line.length; k++) {
    const v = line[k];
    if (isNaN(v)) continue;
    const p = k > 0 ? line[k - 1] : NaN;
    if (isNaN(p) || p !== v) out.push({ t: k / FPS, strong: isNaN(p) });
  }
  return out;
}
// End (seconds) of the sung stretch around time t (no rest), or NaN when t is in a rest
function runEnd(line, t) {
  let k = Math.round(t * FPS);
  if (k < 0 || k >= line.length || isNaN(line[k])) return NaN;
  while (k < line.length && !isNaN(line[k])) k++;
  return k / FPS;
}
// Each word start moves to the nearest note start within tol that no earlier word took (a note start after a
// rest counts a little nearer). Several words on one note (a long held note, melisma) keep their own times;
// one word over several notes needs nothing. Ends move with the starts; a word before a pause is held to the
// end of its note.
export function snapToPitch(words, line, tol = SNAP_TOL) {
  const onsets = onsetsOf(line);
  if (!onsets.length || !words.length) return words.map((w) => ({ ...w }));
  const used = new Uint8Array(onsets.length);
  const out = words.map((w) => ({ ...w }));
  const shift = new Float64Array(out.length);
  let j = 0, lastS = -Infinity;
  for (let i = 0; i < out.length; i++) {
    const s = out[i].s;
    while (j < onsets.length && onsets[j].t < s - tol) j++;
    let best = -1, bestD = Infinity;
    for (let k = j; k < onsets.length && onsets[k].t <= s + tol; k++) {
      if (used[k] || onsets[k].t < lastS + MIN_STEP) continue;
      const d = Math.abs(onsets[k].t - s) - (onsets[k].strong ? 0.03 : 0);
      if (d < bestD) { bestD = d; best = k; }
    }
    if (best >= 0) {
      used[best] = 1;
      shift[i] = onsets[best].t - s;
      out[i].s = onsets[best].t;
    } else if (s < lastS + MIN_STEP) {
      shift[i] = lastS + MIN_STEP - s;
      out[i].s = lastS + MIN_STEP;
    }
    lastS = out[i].s;
  }
  for (let i = 0; i < out.length; i++) {
    const w = out[i], next = out[i + 1];
    let e = words[i].e + shift[i];
    if (!next || next.s - e > 0.25) {
      const re = runEnd(line, Math.max(w.s, e - 0.02));
      if (re > e) e = Math.min(re, e + 2);
    }
    if (next) e = Math.min(e, next.s);
    w.e = Math.max(e, w.s + Math.min(MIN_WORD, next ? next.s - w.s : MIN_WORD));
  }
  return out;
}

// First and last sung moment of the line (seconds)
export function voicedSpan(line) {
  if (!line) return null;
  let a = -1, b = -1;
  for (let k = 0; k < line.length; k++) if (!isNaN(line[k])) { if (a < 0) a = k; b = k; }
  return a < 0 ? null : [a / FPS, (b + 1) / FPS];
}

// ---------- Where to run Whisper ----------
// Stretches of the song with singing (from the melody line), merged across short rests, each at most maxLen
// seconds (Whisper reads 30 s at a time), cut at the longest rest near the limit. Silence is skipped, which saves
// time and keeps Whisper from making up text there.
export function speechSegments(line, duration, maxLen = 28, pad = 0.4, join = 2) {
  const runs = [];
  if (line) {
    let a = -1;
    for (let k = 0; k <= line.length; k++) {
      const v = k < line.length && !isNaN(line[k]);
      if (v && a < 0) a = k;
      if (!v && a >= 0) { runs.push([a / FPS, k / FPS]); a = -1; }
    }
  }
  if (!runs.length) {
    // No melody line: the whole song in maxLen pieces
    const out = [];
    for (let t = 0; t < duration; t += maxLen) out.push([t, Math.min(duration, t + maxLen)]);
    return out;
  }
  const out = [];
  let cur = null;
  for (const r of runs) {
    if (cur && r[0] - cur.end <= join && r[1] - cur.start <= maxLen - 2 * pad) { cur.end = r[1]; cur.runs.push(r); continue; }
    if (cur) out.push(cur);
    cur = { start: r[0], end: r[1], runs: [r] };
  }
  if (cur) out.push(cur);
  // A single sung run longer than the limit: cut into pieces
  const segs = [];
  for (const c of out) {
    let s = c.start;
    while (c.end - s > maxLen - 2 * pad) { segs.push([s, s + maxLen - 2 * pad]); s += maxLen - 2 * pad; }
    segs.push([s, c.end]);
  }
  return segs.map(([s, e]) => [Math.max(0, s - pad), Math.min(duration, e + pad)]);
}

// ---------- Lines for the big display ----------
export function linesOf(words) {
  const lines = [];
  words.forEach((w, i) => {
    if (w.br || !lines.length) lines.push({ from: i, to: i });
    else lines[lines.length - 1].to = i;
  });
  return lines;
}
// Index of the word sung at time t (the last one started), −1 before the first
export function wordAt(words, t) {
  let lo = 0, hi = words.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (words[m].s <= t) lo = m + 1; else hi = m; }
  return lo - 1;
}
