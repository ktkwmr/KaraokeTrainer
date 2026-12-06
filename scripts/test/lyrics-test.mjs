#!/usr/bin/env node
// Tests of public/karaoketrainer/lyrics.js (no browser, no model): splitting pasted lyrics, the alignment of
// pasted lyrics to recognized words, the snapping to the note starts, and the segments given to Whisper.
// Usage: node scripts/test/lyrics-test.mjs
import assert from "node:assert/strict";
import * as L from "../../public/karaoketrainer/lyrics.js";

let failed = 0;
function test(name, fn) {
  try { fn(); console.log("ok  " + name); } catch (e) { failed++; console.log("NG  " + name + "\n    " + (e && e.stack || e)); }
}
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;

test("normalize: kana, width, case, symbols", () => {
  assert.equal(L.normalize("カタカナ ｶﾀｶﾅ　ＡＢＣ！abc、。"), "かたかなかたかなabcabc");
  assert.equal(L.normalize("Hello, World!"), "helloworld");
});

test("splitLyrics: Japanese per character, small kana joined, lines kept", () => {
  const w = L.splitLyrics("きょうは　いい天気\n\nHello my friend!\n「さあ」");
  assert.deepEqual(w.map((x) => x.t), ["きょ", "う", "は", "い", "い", "天", "気", "Hello", "my", "friend!", "「さ", "あ」"]);
  assert.deepEqual(w.map((x) => x.br), [true, false, false, false, false, false, false, true, false, false, true, false]);
});

// A fake melody line: notes at the given [start, end] seconds
function lineWith(notes, sec = 20) {
  const line = new Float32Array(sec * L.FPS).fill(NaN);
  notes.forEach(([s, e, v], i) => { for (let k = Math.round(s * L.FPS); k < Math.round(e * L.FPS); k++) line[k] = v != null ? v : 60 + (i % 5); });
  return line;
}

test("cleanChunks drops words where nobody sings", () => {
  const line = lineWith([[1, 3]]);
  const c = L.cleanChunks([{ text: "あ", timestamp: [1.2, 1.5] }, { text: "ご視聴ありがとうございました", timestamp: [10, 12] }, { text: " ", timestamp: [1, 2] }], line, 20);
  assert.deepEqual(c.map((x) => x.t), ["あ"]);
});

test("cleanChunks drops a run of words stuck at one time (a recognition loop)", () => {
  const line = lineWith([[1, 6]]);
  const loop = Array.from({ length: 6 }, () => ({ text: "the", timestamp: [3, 3] }));
  const c = L.cleanChunks([{ text: "a", timestamp: [1.2, 1.5] }, { text: "b", timestamp: [2, 2.3] }, { text: "c", timestamp: [2, 2.3] }, ...loop, { text: "d", timestamp: [4, 4.4] }], line, 20);
  assert.deepEqual(c.map((x) => x.t), ["a", "b", "c", "d"]);
});

test("alignLyrics: exact match takes the recognized times", () => {
  const asr = [{ t: "さくら", s: 1, e: 1.6 }, { t: "さいた", s: 2, e: 2.6 }];
  const w = L.alignLyrics("サクラ\n咲いた", asr, [1, 3]);
  assert.deepEqual(w.map((x) => x.t), ["サ", "ク", "ラ", "咲", "い", "た"]);
  assert.ok(near(w[0].s, 1) && near(w[1].s, 1.2) && near(w[2].s, 1.4));
  assert.equal(w[3].br, true);
  // 咲 does not match さ (no reading), but it sits in the place of さ in the alignment
  assert.ok(near(w[3].s, 2), "咲 at " + w[3].s);
  assert.ok(near(w[4].s, 2.2) && near(w[5].s, 2.4));
});

test("alignLyrics: words Whisper missed are placed between their neighbours, in order", () => {
  const asr = [{ t: "あい", s: 1, e: 1.4 }, { t: "えお", s: 3, e: 3.4 }];
  const w = L.alignLyrics("あいうえお", asr, [1, 4]);
  assert.deepEqual(w.map((x) => x.t), ["あ", "い", "う", "え", "お"]);
  assert.ok(w[2].s >= w[1].e - 1e-9 && w[2].e <= w[3].s + 1e-9, JSON.stringify(w));
  for (let i = 1; i < w.length; i++) assert.ok(w[i].s > w[i - 1].s);
});

test("alignLyrics: extra recognized words (made-up text) are skipped", () => {
  const asr = [{ t: "ああ", s: 0.5, e: 0.9 }, { t: "かきく", s: 1, e: 1.6 }];
  const w = L.alignLyrics("かきく", asr, [0, 2]);
  assert.ok(near(w[0].s, 1) && near(w[2].s, 1.4));
});

test("alignLyrics: English words", () => {
  const asr = [{ t: " Hello", s: 1, e: 1.5 }, { t: " world", s: 1.6, e: 2.2 }];
  const w = L.alignLyrics("Hello, world!", asr, [1, 3]);
  assert.deepEqual(w.map((x) => x.t), ["Hello,", "world!"]);
  assert.ok(near(w[0].s, 1) && near(w[1].s, 1.6) && near(w[1].e, 2.2));
});

test("alignLyrics: nothing recognized spreads the lyrics over the singing", () => {
  const w = L.alignLyrics("あいう", [], [2, 5]);
  assert.ok(near(w[0].s, 2) && near(w[1].s, 3) && near(w[2].s, 4));
});

test("snapToPitch: starts move to the nearest note start within the tolerance", () => {
  const line = lineWith([[1.0, 1.4], [1.4, 1.8], [2.5, 3.5]]);
  const words = [{ t: "a", s: 0.92, e: 1.3 }, { t: "b", s: 1.5, e: 1.7 }, { t: "c", s: 2.1, e: 2.3 }];
  const w = L.snapToPitch(words, line);
  assert.ok(near(w[0].s, 1.0), "a " + w[0].s);
  assert.ok(near(w[1].s, 1.4), "b " + w[1].s);
  assert.ok(near(w[2].s, 2.1), "c stays (0.4 s away) " + w[2].s);
  // c is the last word before nothing: held to the end of its note? It is in a rest, so not extended
  assert.ok(w[2].e <= 2.4);
  // b is before a pause: held to the end of its note (1.8)
  assert.ok(near(w[1].e, 1.8), "b end " + w[1].e);
});

test("snapToPitch: several words on one note keep their order (melisma)", () => {
  const line = lineWith([[1.0, 3.0]]);
  const words = [{ t: "あ", s: 1.02, e: 1.5 }, { t: "あ", s: 1.05, e: 2 }, { t: "あ", s: 2.0, e: 2.5 }];
  const w = L.snapToPitch(words, line);
  assert.ok(near(w[0].s, 1.0));
  assert.ok(w[1].s >= w[0].s + L.MIN_STEP - 1e-9);
  assert.ok(near(w[2].s, 2.0));
  assert.ok(near(w[2].e, 3.0), "the last word is held to the end of the note: " + w[2].e);
  for (let i = 0; i + 1 < w.length; i++) assert.ok(w[i].e <= w[i + 1].s + 1e-9);
});

test("snapToPitch: one word over several notes", () => {
  const line = lineWith([[1.0, 1.3], [1.3, 1.6], [1.6, 2.0]]);
  const w = L.snapToPitch([{ t: "ah", s: 1.05, e: 1.5 }], line);
  assert.ok(near(w[0].s, 1.0));
  assert.ok(near(w[0].e, 2.0), "held to the end of the sung stretch: " + w[0].e);
});

test("speechSegments: skips silence, at most 28 s", () => {
  const line = lineWith([[2, 10], [11, 20], [40, 45]], 60);
  const segs = L.speechSegments(line, 60);
  for (const [s, e] of segs) assert.ok(e - s <= 28 + 1e-9);
  assert.ok(segs[0][0] >= 1.5 && segs[0][0] <= 2);
  assert.ok(!segs.some(([s, e]) => s > 21 && e < 39), "no segment in the silence");
  assert.ok(segs.some(([s, e]) => s <= 40 && e >= 45));
  const long = L.speechSegments(lineWith([[0, 70]], 80), 80);
  assert.ok(long.length >= 3);
});

test("wordsFromAsr: lines at pauses, wordAt", () => {
  const w = L.wordsFromAsr([{ t: "a", s: 1, e: 1.2 }, { t: "b", s: 1.3, e: 1.5 }, { t: "c", s: 3, e: 3.3 }]);
  assert.deepEqual(w.map((x) => x.br), [true, false, true]);
  assert.equal(L.linesOf(w).length, 2);
  assert.equal(L.wordAt(w, 0.5), -1);
  assert.equal(L.wordAt(w, 1.35), 1);
  assert.equal(L.wordAt(w, 9), 2);
});

test("cleanChunks keeps how sure Whisper was; wordsFromAsr leaves out very unsure words and marks unsure ones", () => {
  const line = lineWith([[1, 6]]);
  const asr = L.cleanChunks([
    { text: "a", timestamp: [1, 1.3], p: 0.9 }, { text: "b", timestamp: [1.4, 1.7], p: 0.3 },
    { text: "c", timestamp: [2, 2.3], p: 0.05 }, { text: "d", timestamp: [2.5, 2.8] },
  ], line, 20);
  assert.deepEqual(asr.map((x) => x.p), [0.9, 0.3, 0.05, undefined]);
  const w = L.wordsFromAsr(asr);
  assert.deepEqual(w.map((x) => x.t), ["a", "b", "d"]);
  assert.deepEqual(w.map((x) => !!x.low), [false, true, false]);
  assert.deepEqual(L.unsureCount(asr), { hidden: 1, low: 1 });
});

// Whisper's tokens are bytes of UTF-8 (a Japanese character can be cut over two tokens)
const enc = new TextEncoder();
function fakeTokens(pieces) {
  const bytes = pieces.map((x) => (typeof x === "string" ? enc.encode(x) : Uint8Array.from(x)));
  const decode = (ids) => new TextDecoder().decode(Uint8Array.from(ids.flatMap((i) => Array.from(bytes[i - 1]))));
  return decode;
}

test("keptSteps: the end token dropped, tokens after the last timestamp pair of a pass redone in the next", () => {
  const EOS = 100, TS = 200;
  const st = (n, tok, p = 1) => ({ n, tok, p });
  // Pass 1 ends inside a sentence: 3, 4 are dropped; pass 2 decodes them again and ends
  const steps = [st(3, TS), st(4, 1), st(5, 2), st(6, TS + 50), st(7, TS + 50), st(8, 3), st(9, 4),
    st(3, TS), st(4, 3, 0.5), st(5, 4), st(6, TS + 20), st(7, EOS)];
  assert.deepEqual(L.keptSteps(steps, EOS, TS).map((x) => x.tok), [TS, 1, 2, TS + 50, TS, 3, 4, TS + 20]);
  assert.equal(L.keptSteps(steps, EOS, TS)[5].p, 0.5);
  // A single pass that ends with one timestamp is kept whole
  assert.deepEqual(L.keptSteps([st(3, TS), st(4, 1), st(5, TS + 9), st(6, EOS)], EOS, TS).map((x) => x.tok), [TS, 1, TS + 9]);
});

test("wordProbs: a character cut over two tokens takes the lower one; words found in order", () => {
  const ha = Array.from(enc.encode("春"));
  const decode = fakeTokens([ha.slice(0, 2), ha.slice(2), "の", "小", "川"]);
  const kept = [{ tok: 1, p: 0.9 }, { tok: 2, p: 0.4 }, { tok: 3, p: 0.8 }, { tok: 4, p: 0.6 }, { tok: 5, p: 1 }, { tok: 150, p: 0.1 }];
  const p = L.wordProbs(kept, 100, decode, ["春", "の", "小川", "海"]);
  assert.ok(near(p[0], 0.4) && near(p[1], 0.8) && near(p[2], 0.8), JSON.stringify(p));
  assert.equal(p[3], null);
  const en = fakeTokens([" hello", " wor", "ld"]);
  const q = L.wordProbs([{ tok: 1, p: 0.9 }, { tok: 2, p: 0.2 }, { tok: 3, p: 0.6 }], 100, en, [" hello", " world"]);
  assert.ok(near(q[0], 0.9) && q[1] > 0.2 && q[1] < 0.6, JSON.stringify(q));
});

if (failed) { console.log(failed + " failed"); process.exit(1); }
console.log("all passed");
