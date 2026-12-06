#!/usr/bin/env node
// Puts the Whisper speech recognition models (for the lyrics, whisper.js) into
// public/karaoketrainer/models/whisper-v2/, so this site serves them itself (no outside CDN).
//
// Models: OpenAI Whisper (code and weights under the MIT License), converted to ONNX for Transformers.js by
// the onnx-community on Hugging Face. The "_timestamped" exports also output the cross attentions that word
// timestamps need. Only the files Transformers.js reads are taken (the JSON files at the top, and the encoder /
// decoder in the dtype chosen below), pinned to the revision found at build time (written to manifest.json).
//
// Cloudflare Workers static assets take files up to 25 MiB, so larger files are cut into parts of PART_BYTES.
// manifest.json lists, for each model: the repo, the revision, the dtype of each part of the model, and each file
// with its size and parts. whisper.js joins the parts again (and keeps the files in Cache Storage).
//
// Runs in the build (build.command in wrangler.jsonc) and does nothing when the files are already there. A model
// that cannot be fetched is left out with a warning, and the build goes on: the app then offers only the models
// in manifest.json (none: the lyrics button says the recognition is not available). The files are not committed
// (.gitignore: models/).
//
// Usage: node scripts/fetch-whisper.mjs [--only small,turbocpu] [--from <dir>] [--force] [--check] [--strict]
//   --only    fetch only these models (ids below); also the environment variable WHISPER_MODELS
//   --from    use local copies instead of downloading: <dir>/<id>/ holds the repo's files (the tests use this)
//   --force   replace files that are already there
//   --check   do not write; exit 1 if manifest.json is missing or a part is missing or larger than 25 MiB
//   --strict  exit 1 when a model cannot be fetched
//
// ReazonSpeech (2026-12-06, Japanese only, for phones: Small got sung Japanese badly wrong): reazon-research's
// reazonspeech-k2-v2 (Apache-2.0, Reazon Holdings), converted to ONNX by k2-fsa and released with sherpa-onnx as a
// .tar.bz2 on GitHub. Its int8 encoder / decoder / joiner go to onnx/ and tokens.txt beside them; reazon.js runs them.
// --from: <dir>/reazon/ holds the extracted files.
//
// If you change a model or a dtype, change the folder to whisper-v3 here, in whisper.js (MODEL_DIR, MODEL_CACHE),
// index.html (WHISPER_DIR) and sw.js (KEEP), so browsers that kept the old files download the new ones.

import { execFileSync } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../public/karaoketrainer/models/whisper-v2/", import.meta.url));
const HF = "https://huggingface.co/";
const LIMIT = 25 * 1024 * 1024;
const PART_BYTES = 20 * 1024 * 1024;
// Transformers.js file name suffix of each dtype
const SUFFIX = { fp32: "", fp16: "_fp16", q8: "_quantized", q4: "_q4", q4f16: "_q4f16" };
// The models offered in the app, largest first. dtype: preferred dtypes of each part, the first one the repo has is
// used. gpu: only offered with WebGPU (too slow on the CPU).
// v2 (2026-12-06, the recognition was too poor): Large v3 Turbo with a 16-bit decoder instead of 4-bit on WebGPU,
// Large v3 Turbo in 8 bits on the CPU (slow, but far more accurate than Small on sung Japanese), and Small for
// phones; Base is gone.
const MODELS = [
  { id: "turbo", repos: ["onnx-community/whisper-large-v3-turbo_timestamped"], gpu: true,
    dtype: { encoder_model: ["fp16"], decoder_model_merged: ["fp16", "q4f16", "q4"] } },
  { id: "turbocpu", repos: ["onnx-community/whisper-large-v3-turbo_timestamped"], gpu: false,
    dtype: { encoder_model: ["q8", "q4"], decoder_model_merged: ["q8", "q4"] } },
  { id: "small", repos: ["onnx-community/whisper-small_timestamped"], gpu: false,
    dtype: { encoder_model: ["q8", "fp32"], decoder_model_merged: ["q8", "fp32"] } },
  // Japanese only (reazon.js, not Transformers.js): files of the archive → names on this site
  { id: "reazon", engine: "reazon", repos: ["reazonspeech-k2-v2"], gpu: false,
    archive: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-zipformer-ja-reazonspeech-2024-08-01.tar.bz2",
    files: { "onnx/encoder.int8.onnx": "encoder-epoch-99-avg-1.int8.onnx", "onnx/decoder.int8.onnx": "decoder-epoch-99-avg-1.int8.onnx",
      "onnx/joiner.int8.onnx": "joiner-epoch-99-avg-1.int8.onnx", "tokens.txt": "tokens.txt" } },
];
// JSON files Transformers.js reads for a Whisper model (4.x: config, generation config, preprocessor / processor
// config, tokenizer). Not vocab.json, merges.txt, normalizer.json…: never asked for, so never cached, and the app
// counted them as still to download every time (2026-12-06)
const CONFIGS = /^(config|generation_config|preprocessor_config|processor_config|tokenizer|tokenizer_config)\.json$/;

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const FORCE = args.includes("--force");
const CHECK = args.includes("--check");
const STRICT = args.includes("--strict");
const FROM = opt("--from");
const ONLY = (opt("--only") || process.env.WHISPER_MODELS || "").split(",").map((s) => s.trim()).filter(Boolean);
const partBytes = Number(opt("--part-bytes")) || PART_BYTES;
const wanted = MODELS.filter((m) => !ONLY.length || ONLY.includes(m.id));

async function current() {
  try {
    const m = JSON.parse(await readFile(join(OUT, "manifest.json"), "utf8"));
    for (const [id, model] of Object.entries(m.models)) {
      for (const [name, f] of Object.entries(model.files)) {
        let total = 0;
        for (const p of f.parts) {
          const s = await stat(join(OUT, model.repo, p));
          if (s.size > LIMIT) return { ok: false, why: `${id}/${p} is larger than 25 MiB` };
          total += s.size;
        }
        if (total !== f.bytes) return { ok: false, why: `${id}/${name}: the parts add up to ${total} bytes, manifest says ${f.bytes}` };
      }
    }
    return { ok: true, manifest: m };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
}

// Writes a stream of bytes into parts of at most partBytes: name, name.000, name.001… (one part keeps the name)
async function writeParts(dir, name, chunks, size) {
  const split = size > LIMIT;
  const parts = [];
  let out = null, inPart = 0, total = 0;
  const open = async () => {
    const p = split ? `${name}.${String(parts.length).padStart(3, "0")}` : name;
    await mkdir(dirname(join(dir, p)), { recursive: true });
    out = createWriteStream(join(dir, p));
    parts.push(p);
    inPart = 0;
  };
  const close = () => new Promise((res, rej) => { if (!out) return res(); out.end((e) => (e ? rej(e) : res())); out = null; });
  const write = (buf) => new Promise((res, rej) => { out.write(buf, (e) => (e ? rej(e) : res())); });
  for await (const chunk of chunks) {
    let buf = Buffer.from(chunk);
    while (buf.length) {
      if (!out || (split && inPart >= partBytes)) { await close(); await open(); }
      const take = split ? Math.min(buf.length, partBytes - inPart) : buf.length;
      await write(buf.subarray(0, take));
      inPart += take;
      total += take;
      buf = buf.subarray(take);
    }
  }
  if (!out && !parts.length) await open(); // an empty file
  await close();
  return { bytes: total, parts };
}

// Hugging Face sometimes answers 429 / 5xx or drops the connection: a few tries, waiting longer each time
async function hfFetch(url) {
  let last;
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, 3000 * 2 ** (i - 1)));
    try {
      const res = await fetch(url);
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
      last = new Error(`HTTP ${res.status}`);
      console.warn(`${url}: HTTP ${res.status}, trying again`);
    } catch (e) {
      last = e;
      console.warn(`${url}: ${e.message || e}, trying again`);
    }
  }
  throw last;
}
async function hfInfo(repo) {
  const res = await hfFetch(`${HF}api/models/${repo}?blobs=true`);
  if (!res.ok) throw new Error(`${repo}: HTTP ${res.status}`);
  const j = await res.json();
  return { revision: j.sha, files: new Map(j.siblings.map((s) => [s.rfilename, s.size])) };
}
async function localInfo(dir) {
  const files = new Map();
  const walk = async (d) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else files.set(relative(dir, p).split("\\").join("/"), (await stat(p)).size);
    }
  };
  await walk(dir);
  return { revision: "local", files };
}

// Files of the model to take, and the dtype chosen for each part
function pick(model, files) {
  const take = [...files.keys()].filter((f) => CONFIGS.test(f));
  const dtype = {};
  for (const [part, prefs] of Object.entries(model.dtype)) {
    const d = prefs.find((p) => files.has(`onnx/${part}${SUFFIX[p]}.onnx`));
    if (!d) throw new Error(`no onnx/${part} in any of ${prefs.join(", ")}`);
    dtype[part] = d;
    const base = `onnx/${part}${SUFFIX[d]}.onnx`;
    for (const f of files.keys()) if (f === base || f.startsWith(base + "_data")) take.push(f);
  }
  if (!take.includes("config.json") || !take.includes("tokenizer.json")) throw new Error("config.json / tokenizer.json missing");
  return { take, dtype };
}

// A model released as an archive (ReazonSpeech): downloaded once, unpacked with tar (Node has no bzip2; the build
// image's tar does), the listed files copied in
async function fetchArchive(model) {
  let src = FROM ? join(FROM, model.id) : null, tmp = null;
  try {
    if (!src) {
      tmp = await mkdtemp(join(tmpdir(), "reazon-"));
      const res = await hfFetch(model.archive);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const archive = join(tmp, "model.tar.bz2");
      await pipeline(Readable.fromWeb(res.body), createWriteStream(archive)); // about 700 MB: not in memory
      execFileSync("tar", ["-xjf", archive, "-C", tmp], { stdio: "inherit" });
      await rm(archive);
      const info = await localInfo(tmp);
      src = join(tmp, dirname([...info.files.keys()].find((f) => f.endsWith("/tokens.txt") || f === "tokens.txt")));
    }
    const repo = model.repos[0];
    const entry = { repo, revision: model.archive.split("/").pop(), engine: model.engine, gpu: model.gpu, dtype: "int8", bytes: 0, files: {} };
    for (const [name, from] of Object.entries(model.files)) {
      const size = (await stat(join(src, from))).size;
      const r = await writeParts(join(OUT, repo), name, createReadStream(join(src, from)), size);
      entry.files[name] = r;
      entry.bytes += r.bytes;
    }
    console.log(`${model.id}: ${entry.revision} ${(entry.bytes / 1048576).toFixed(0)} MB`);
    return entry;
  } catch (e) {
    console.warn(`${model.id}: ${model.archive} could not be fetched: ${e.message || e}`);
    throw e;
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

async function fetchModel(model) {
  if (model.archive) return fetchArchive(model);
  let lastErr;
  for (const repo of model.repos) {
    try {
      const src = FROM ? join(FROM, model.id) : null;
      const info = src ? await localInfo(src) : await hfInfo(repo);
      const { take, dtype } = pick(model, info.files);
      const dir = join(OUT, repo);
      const entry = { repo, revision: info.revision, gpu: model.gpu, dtype, bytes: 0, files: {} };
      for (const f of take) {
        const size = info.files.get(f);
        let chunks;
        if (src) {
          chunks = createReadStream(join(src, f));
        } else {
          const res = await hfFetch(`${HF}${repo}/resolve/${info.revision}/${f}`);
          if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
          chunks = res.body;
        }
        const r = await writeParts(dir, f, chunks, size);
        if (size != null && r.bytes !== size) throw new Error(`${f}: got ${r.bytes} bytes, expected ${size}`);
        entry.files[f] = r;
        entry.bytes += r.bytes;
      }
      console.log(`${model.id}: ${repo}@${String(info.revision).slice(0, 8)} ${JSON.stringify(dtype)} ${(entry.bytes / 1048576).toFixed(0)} MB`);
      return entry;
    } catch (e) {
      lastErr = e;
      console.warn(`${model.id}: ${repo} could not be fetched: ${e.message || e}`);
    }
  }
  throw lastErr;
}

const state = await current();
if (CHECK) {
  if (!state.ok) { console.error("Whisper files are missing or invalid: " + state.why + "\nRun: node scripts/fetch-whisper.mjs"); process.exit(1); }
  console.log("Whisper files are in place: " + Object.keys(state.manifest.models).join(", "));
  process.exit(0);
}
if (state.ok && !FORCE && wanted.every((m) => state.manifest.models[m.id])) {
  console.log("Whisper files are already in place (" + OUT + ").");
  process.exit(0);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const manifest = { source: FROM ? "local files" : HF, models: {} };
let missing = 0;
for (const model of wanted) {
  try {
    manifest.models[model.id] = await fetchModel(model);
  } catch (e) {
    missing++;
    // Its files are left out (another model may share the repo folder, e.g. turbo / turbocpu)
    if (!Object.values(manifest.models).some((m) => model.repos.includes(m.repo))) await rm(join(OUT, model.repos[0]), { recursive: true, force: true }).catch(() => {});
  }
}
await writeFile(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Wrote " + OUT + " (" + Object.keys(manifest.models).join(", ") + ")");
if (missing && STRICT) process.exit(1);
// No model at all in Workers Builds (WORKERS_CI): stop the build, so a deploy without lyrics recognition does not
// replace one that has it (locally, the app just goes without)
if (!Object.keys(manifest.models).length && process.env.WORKERS_CI) { console.error("No Whisper model could be fetched: stopping the build."); process.exit(1); }
