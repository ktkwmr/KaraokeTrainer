#!/usr/bin/env node
// Tests of public/karaoketrainer/reazon.js (ReazonSpeech without sherpa-onnx's runtime).
// Without a model: the features (a tone lands in the right mel bins, the frame count) and the greedy search with a
// fake model. With the real model: the 5 test clips of the sherpa-onnx release give exactly sherpa-onnx's text and
// character times (sherpa-onnx 1.12, greedy search, int8; written down 2026-12-06).
// Usage: node scripts/test/reazon-test.mjs [<extracted sherpa-onnx-zipformer-ja-reazonspeech-2024-08-01> <onnxruntime-web/dist>]
//   (the model: https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-zipformer-ja-reazonspeech-2024-08-01.tar.bz2;
//    ONNX Runtime Web: npm i --no-save onnxruntime-web@1.30.0)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../../public/karaoketrainer/reazon.js";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log("ok  " + name); } catch (e) { failed++; console.log("NG  " + name + "\n    " + (e && e.stack || e)); }
}

await test("fbank: frame count (centered frames) and a 1 kHz tone in the right mel bins", () => {
  const n = 16000;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = 0.3 * Math.sin((2 * Math.PI * 1000 * i) / 16000);
  const f = R.fbank(a);
  assert.equal(f.frames, 100);
  const row = f.data.subarray(50 * 80, 51 * 80);
  let best = 0;
  for (let m = 1; m < 80; m++) if (row[m] > row[best]) best = m;
  // The values kaldi-native-fbank gives for this frame (Python kaldi_native_fbank 1.x, the options of reazon.js)
  assert.equal(best, 27);
  const want = { 0: -15.8, 22: -7.4, 25: -2.5, 26: 2.3, 27: 4.9, 28: 4.8, 29: 1.6, 33: -9.4, 79: -15.9 };
  for (const [m, v] of Object.entries(want)) assert.ok(Math.abs(row[m] - v) < 0.06, `bin ${m}: ${row[m]} (kaldi-native-fbank ${v})`);
});

await test("greedy: one token at most per frame, blank skipped, times every 40 ms, decoder fed the last 2 tokens", async () => {
  // Fake: frames say which token wins (0 = blank)
  const plan = [5, 0, 0, 7, 7, 0, 9];
  const seen = [];
  const run = {
    async encoder() { return { out: Float32Array.from(plan), T: plan.length, dim: 1 }; },
    async decoder(ctx) { seen.push(ctx.join(",")); return new Float32Array(1); },
    async joiner(e) { const l = new Float32Array(12).fill(-5); l[e[0]] = 3; return l; },
  };
  const found = await R.greedy({ data: new Float32Array(0), frames: 7 }, run);
  assert.deepEqual(found.map((x) => x.tok), [5, 7, 7, 9]);
  assert.deepEqual(found.map((x) => +x.t.toFixed(2)), [0, 0.12, 0.16, 0.24]);
  assert.deepEqual(seen, ["-1,0", "0,5", "5,7", "7,7", "7,9"]);
  assert.ok(found[0].p > 0.9 && found[0].p < 1);
  const sym = R.parseTokens("<blk> 0\nあ 5\nい 7\n<unk> 9\n");
  const ch = R.toChunks(found, sym, { last: 0.5 });
  assert.deepEqual(ch.map((c) => c.text), ["あ", "い", "い"]);
  assert.ok(Math.abs(ch[0].timestamp[1] - 0.12) < 1e-9 && Math.abs(ch[2].timestamp[1] - 0.24) < 1e-9);
});

await test("greedy: a blank penalty lets a close second token through", async () => {
  // Frame 1: blank 2.0 against token 4 at 1.2 → blank without a penalty, token 4 with 1.0
  const run = {
    async encoder() { return { out: Float32Array.from([0, 1]), T: 2, dim: 1 }; },
    async decoder() { return new Float32Array(1); },
    async joiner(e) { const l = new Float32Array(6).fill(-5); if (e[0] === 1) { l[0] = 2; l[4] = 1.2; } else l[0] = 3; return l; },
  };
  const feats = { data: new Float32Array(0), frames: 2 };
  assert.deepEqual((await R.greedy(feats, run)).map((x) => x.tok), []);
  assert.deepEqual((await R.greedy(feats, run, { blankPenalty: 1 })).map((x) => x.tok), [4]);
});

const [dir, ortDir] = process.argv.slice(2);
if (dir && ortDir) {
  const WANT = [
    ["気象庁は雪や路面の凍結による交通への影響暴風雪や高波に警戒するとともに雪崩や屋根からの落雪にも十分注意するよう呼びかけています", [0, 0.48, 0.72, 0.88, 1.24, 1.44, 1.8, 2]],
    ["はやくおじいさんにあのおとこのはなしをきかせたかったのです", [0, 0.4, 0.56, 0.84, 1.04, 1.16, 1.4, 1.52]],
    ["ヤンバルクイナとの出会いは十八歳の時だった", [0.04, 0.6, 0.8, 0.96, 1.16, 1.36, 1.48, 1.72]],
    ["H二Aは打ち上げの成功率は高い一方一回の打ち上げ費用がおよそ百億円と高額であることが課題となっていました", [0, 0.6, 0.8, 1.04, 1.32, 1.44, 1.6, 1.72]],
    ["持ち主とはぐれた傘が風で舞い看板もなぎ倒されてしまったようです", [0, 1.28, 1.48, 1.76, 2.08, 2.32, 2.48, 2.6]],
  ];
  const ort = await import(ortDir.replace(/\/?$/, "/") + "ort.wasm.min.mjs");
  ort.env.wasm.numThreads = 1; // Node: no worker threads for ONNX Runtime Web
  const load = (f) => ort.InferenceSession.create(readFileSync(dir + "/" + f));
  const [enc, dec, joi] = await Promise.all(["encoder", "decoder", "joiner"].map((p) => load(p + "-epoch-99-avg-1.int8.onnx")));
  const run = {
    async encoder(data, frames) {
      const o = await enc.run({ x: new ort.Tensor("float32", data, [1, frames, 80]), x_lens: new ort.Tensor("int64", BigInt64Array.from([BigInt(frames)]), [1]) });
      return { out: o.encoder_out.data, T: Number(o.encoder_out_lens.data[0]), dim: o.encoder_out.dims[2] };
    },
    async decoder(ctx) { return (await dec.run({ y: new ort.Tensor("int64", BigInt64Array.from(ctx.map(BigInt)), [1, 2]) })).decoder_out.data; },
    async joiner(e, d) { return (await joi.run({ encoder_out: new ort.Tensor("float32", e, [1, e.length]), decoder_out: new ort.Tensor("float32", d, [1, d.length]) })).logit.data; },
  };
  const sym = R.parseTokens(readFileSync(dir + "/tokens.txt", "utf8"));
  for (let i = 1; i <= 5; i++) {
    await test(`real model: test_wavs/${i}.wav as sherpa-onnx`, async () => {
      const buf = readFileSync(`${dir}/test_wavs/${i}.wav`);
      // 16-bit mono 16 kHz: the "data" chunk
      const at = buf.indexOf("data") + 8;
      const pcm = new Int16Array(buf.buffer.slice(buf.byteOffset + at, buf.byteOffset + at + ((buf.length - at) & ~1)));
      const found = await R.greedy(R.fbank(Float32Array.from(pcm, (v) => v / 32768)), run);
      const ch = R.toChunks(found, sym);
      assert.equal(ch.map((c) => c.text).join(""), WANT[i - 1][0]);
      assert.deepEqual(ch.slice(0, 8).map((c) => Math.round(c.timestamp[0] * 100) / 100), WANT[i - 1][1]);
    });
  }
} else {
  console.log("(the real model was not given: only the tests without it)");
}

if (failed) { console.log(failed + " failed"); process.exit(1); }
console.log("all passed");
