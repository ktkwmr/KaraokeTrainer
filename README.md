# Karaoke Trainer

A free karaoke practice app in the browser: load a song file you have, AI separates the vocals, and while you sing, your pitch is drawn over the original melody so you can see where you went flat or sharp. It can also suggest a key for your vocal range.

ブラウザで使える無料のカラオケ練習アプリ。手持ちの曲のファイルを読み込むと AI がボーカルを分離し、歌うと原曲のメロディの線に自分の音程が重ねて描かれるので、どこで高すぎたか・低すぎたかが目でわかります。自分の音域に合うキーも提案します。

- App / アプリ: https://ktkwmr.com/karaoketrainer/ （日本語: https://ktkwmr.com/karaoketrainer/ja/ ）
- Guide / 使い方: https://ktkwmr.com/karaoketrainer/guide/ ・ FAQ: https://ktkwmr.com/karaoketrainer/faq/

## Features / 機能

- **Load a song file** (MP3, WAV, M4A, FLAC, Ogg…, up to 10 minutes), or a video file (MP4, MOV, WebM…: only its sound is used). No URLs or YouTube: only files on your device. / **曲のファイルを読み込む**（10分まで。動画のファイルも可で、音声だけを使う）。URL や YouTube からの取り込みはなし。
- **Vocal separation** with Spleeter 2stems (vocals / accompaniment) in the browser, then the melody of the vocals (pitchy, every 10 ms) as karaoke-style **note bars** (each note on the nearest semitone, with the song's tuning). / ブラウザの中で **ボーカルを分離**し、ボーカルのメロディを **音のバー**（カラオケのように一番近い半音に寄せる）にする。
- **Mixer**: vocal 0–100% (0% = karaoke, in between = a quiet guide), accompaniment, mute for each, key −6…+6 semitones (the bars move with it), tempo slider 50–150% (1% steps, − / + 5%; same key), double-tap a slider for 100%. / **ボーカル音量**（0%＝カラオケ）・伴奏・キー変更（バーも連動）・テンポ（50〜150%、キーはそのまま）・スライダーのダブルタップで 100%。
- **The roll** zooms in time with a pinch (touch, trackpad, Ctrl + wheel) and scrolls in time and pitch (two-finger scroll; on touch, a one-finger drag); a thin line on every beat (quarter note, found in the accompaniment) and an intro countdown; songs without a steady beat get time lines instead. / **ロール** はピンチで時間方向に拡大・縮小、2本指のスクロールやドラッグで前後・上下へ。拍（4分音符、伴奏から検出）ごとの縦線と歌い出しまでの秒数（拍が見つからない曲は時間の目盛り）。
- **Sing and see your pitch** over the bars: green / yellow / red by how far from the note (±70 / ±140 cents by default, three settings; up to 0.1 s early or late is judged against that note); a note's bar fills in green when the median of your pitch over it is in the green range (so vibrato does not count against you). Singing an octave lower or higher counts as on pitch; the octave is found automatically. / **歌うと音程を重ねて表示**（音ごとに音程の中央値で判定し、合っているとバーが緑に。ビブラートは外れにならない）。オクターブ違いは正解。
- **After singing** (no results area): your line stays over the melody (no score or percentage: the melody line is made by AI from the separated vocals, so 100% would not always mean right), listen again with a “My voice” slider next to Vocal and Accompaniment (the vocal and accompaniment keep the settings used for singing), the last take kept and opened with the song, “Delete the recording” next to Sing, “Save (MP3)” right under Tempo: the whole song as you hear it, your voice muted or not (192 kbps, lamejs; a dialog and an ID3 comment say it is for personal use only). / **歌ったあと**（答え合わせのエリアは無し）：自分の線を残したまま（一致率・ズレた区間の一覧は出さない。分離とメロディの線の精度があるため）、自分の声つきで聴き直し、録音を削除、保存（MP3）。
- **Lyrics (optional)**: “Recognize the lyrics (AI)” runs Whisper (Transformers.js), or ReazonSpeech for Japanese on phones, on the separated vocal in the browser and shows the words in a lane under the notes, timed to the singing (word starts snap to the note starts), with the current / next line in large type. “Paste the lyrics” fits the correct lyrics to the recognized timing (character alignment). Fix a word's text (tap) or timing (drag its edge), with undo. Kept per song on the device only: no export or sharing. / **歌詞（任意）**：分離したボーカルをブラウザ内の Whisper（スマホの日本語は ReazonSpeech）で認識し、音のバーの下に歌に合わせて表示（語の頭は音の始まりに吸着）。正しい歌詞を貼り付けると認識のタイミングに合わせて並べる。語の修正（タップ）・タイミングの調整（端のドラッグ）・元に戻す。端末内だけに保存し、書き出し・共有はなし。
- **My vocal range (optional)**: measure the lowest / highest note (and falsetto), then each song suggests a key. / **マイ音域（任意）** と曲ごとのおすすめキー。
- **Delay correction** for the device and headphones, in the song panel above My vocal range: “Measure the delay” first (beeps), then a slider to fine-tune by hand (the take's line moves with it). Settings: microphone options, judging strictness. / 遅延の補正は端末とヘッドホンのものなので「マイ音域」の上に（まず「遅延を測る」、その下に手動のスライダー。録音の線も一緒に動く）。設定はマイクと判定の厳しさ。
- Songs are kept in IndexedDB (key: SHA-256 of the file), so they open at once and offline. PWA. English / Japanese. / 曲は IndexedDB に保存（次回はすぐに・オフラインでも）。PWA。日英。

### How it works / 仕組み

- `separator.js` (worker): ONNX Runtime Web (WebGPU or WebAssembly) runs `vocals.onnx` and `accompaniment.onnx` (Spleeter 2stems converted to ONNX by sherpa-onnx). `dsp.js` does the STFT / masks / inverse STFT around the model as sherpa-onnx does (44.1 kHz, FFT 4096, hop 1024, input `[2, splits, 512, 1536]`: up to 16 kHz, as Spleeter's own `2stems-16kHz` configuration with the same weights; `fetch-model.mjs` frees the frequency axis declared as 1024 in the ONNX files), one 11.9 s split at a time. Then `pitch.js` finds the melody (pitchy, McLeod Pitch Method), and `beats.js` the beats of the accompaniment (copied from Loop Trainer, same author: spectral flux → tempo by autocorrelation → beats by dynamic programming).
- `mixer.js` (AudioWorklet): plays the tracks and receives the microphone in the same node, tagging each microphone block with the song position, so only the device latency (calibration) is left to correct.
- `whisper.js` (worker, only when asked): Transformers.js runs Whisper (large-v3-turbo with WebGPU, small or base on the CPU; served by this site from `models/whisper-v2/`, fetched by `scripts/fetch-whisper.mjs`) on the vocal at 16 kHz, only over the parts where the melody line has singing (≤ 28 s at a time), with word timestamps. Each part is given the end of the text recognized before (Whisper's “previous text” context), and the probability of each word is kept: unsure words are shown faint, the least sure left out. ReazonSpeech (`reazon.js`, Japanese only, Apache-2.0; tested against sherpa-onnx by `scripts/test/reazon-test.mjs`) computes the same features and greedy search as sherpa-onnx with ONNX Runtime Web: the default on phones for Japanese, where Whisper Small got sung Japanese badly wrong. `lyrics.js` (pure functions, tested by `scripts/test/lyrics-test.mjs`): drops words where nobody sings, aligns pasted lyrics to the recognized characters (normalized: kana / width / case / symbols; edit-distance alignment, gaps filled from the neighbours), and snaps word starts to the nearest note start within ±150 ms (`SNAP_TOL`).
- `keyshift.js` (worker): phase vocoder key and tempo change, from Band Stem Mixer (same author; the tempo is added here). The page keeps every position in the song's own time; `mixer.js` reads the stretched tracks at position / tempo.

## Privacy / プライバシー

Your song and your voice are processed only in your browser and never uploaded. The microphone is used only while singing or measuring. The browser downloads the AI model from this site and ONNX Runtime Web from jsDelivr (the lyrics model, Whisper or ReazonSpeech, from this site and, for Whisper, Transformers.js from jsDelivr when you use “Recognize the lyrics”; the lamejs MP3 encoder when you save your singing with the song). Saved in the browser: the models, the songs you loaded, their lyrics if you recognized or pasted them (never sent or shared), recordings you chose to keep, your range, and settings. Cloudflare Web Analytics (no cookies) counts page views. No ads, no accounts.

Only if you choose “Accept all” in the cookie banner, Google Analytics (through Cloudflare Zaraz, sent from Cloudflare's servers with a shortened IP address) records how the app is used: pages viewed and for how long, buttons tapped and settings changed, playing time, the kind and length of the songs opened and how the separation went, and how long you sang in which key and tempo. File names, the music itself, and your voice are never sent. Change your choice from “Cookie settings” at the bottom of the page. See [docs/analytics.md](docs/analytics.md).

曲と声はブラウザの中だけで処理し、アップロードしません。マイクは歌うとき・測るときだけ使います。ブラウザは AI モデルをこのサイトから、ONNX Runtime Web を jsDelivr から（「歌詞を認識」を使うときは歌詞のモデル Whisper か ReazonSpeech をこのサイトから・Whisper のときは Transformers.js を jsDelivr から、歌を曲と一緒に MP3 で保存するときは lamejs も）ダウンロードします。ブラウザに保存するのは、モデル・読み込んだ曲・認識または貼り付けた歌詞（送信・共有はしない）・残した録音・音域・設定です。アクセス数は Cloudflare Web Analytics（Cookie なし）で数えます。広告・アカウントなし。

Cookie のバナーで「すべて同意」を選んだ場合に限り、Google アナリティクス（Cloudflare Zaraz 経由。Cloudflare のサーバーから IP アドレスの末尾を削って送信）でアプリの使われ方（見たページと時間、押したボタンと変えた設定、再生した時間、開いた曲の種類と長さ・分離の結果、歌った時間とキー・テンポ）を記録します。ファイル名・曲そのもの・あなたの声は送りません。選択はページ下の「Cookie の設定」から変えられます。

Full policy / 詳しくは: https://ktkwmr.com/karaoketrainer/privacy/

## Project structure / 構成

```
public/
  _headers  404.html
  karaoketrainer/
    index.html            # the app (HTML/CSS/JS, English and Japanese text in I18N) / アプリ本体
    separator.js dsp.js pitch.js beats.js mixer.js keyshift.js whisper.js  # workers and the AudioWorklet
    lyrics.js                                          # lyrics: alignment and snapping to the notes (pure functions)
    vendor/pitchy.js vendor/fft.js                     # pitch detection (MIT, copied from npm)
    sw.js manifest.json icons/ og-image.png THIRD_PARTY_LICENSES.md
    models/spleeter-2stems-v2/   # fetched in the build (scripts/fetch-model.mjs), not in Git
    models/whisper-v2/           # the lyrics models, fetched in the build (scripts/fetch-whisper.mjs), not in Git
    ja/index.html                # generated / 生成
    guide/ faq/ about/ privacy/ ja/… sitemap.xml   # generated / 生成
    images/guide/                # screenshots (scripts/render-guide-images.mjs)
scripts/
  fetch-model.mjs fetch-whisper.mjs build-ja.mjs build-pages.mjs pages/ update-third-party-licenses.mjs
  render-icons.mjs render-og-image.mjs og-image.html render-guide-images.mjs build-preview.mjs
  test/   # fake model, test audio, local server, end-to-end test
```

## Development / 開発

Node.js 22+. Do not open `index.html` as a `file://` page (the Service Worker and workers need a server). If you see an old version, reload (or restart the home-screen app).
`file://` では開かないでください。古い画面が出るときは再読み込みしてください。

```bash
npx wrangler dev
```

Then open http://localhost:8787/karaoketrainer/ . The build command downloads the model once (about 75 MB) into `public/karaoketrainer/models/`.
（Windows の PowerShell では `npx.cmd wrangler dev`）

If `wrangler dev` stops with `spawn UNKNOWN` on Windows (its local server `workerd.exe` could not start, for example blocked by Windows security), use the small Node server instead. It serves `public/` with the headers in `public/_headers`:
Windows で `wrangler dev` が `spawn UNKNOWN` で止まるとき（ローカルサーバーの `workerd.exe` が起動できない。Windows のセキュリティに止められた場合など）は、Node だけのサーバーを使います。

```bash
node scripts/fetch-model.mjs && node scripts/test/serve.mjs 8788
```

Then open http://localhost:8788/karaoketrainer/ .

Tests without the real model / 本物のモデルなしでの確認:

```bash
pip install onnx numpy && python3 scripts/test/make-fake-model.py /tmp/fake && node scripts/fetch-model.mjs --from /tmp/fake --force
```

```bash
node scripts/test/make-test-song.mjs /tmp/audio && node scripts/test/serve.mjs 8788
```

```bash
npm i --no-save onnxruntime-web@1.30.0 playwright && node scripts/test/e2e.mjs http://localhost:8788 /tmp/audio node_modules/onnxruntime-web/dist
```

Afterwards run `node scripts/fetch-model.mjs --force` to put the real model back. / 終わったら本物のモデルに戻す。

The E2E test checks the lyrics with recognized words given to the worker (`localStorage` `karaoketrainer-test-asr`), not with Whisper itself. The alignment and snapping have their own test / 歌詞の整列と吸着のテスト:

```bash
node scripts/test/lyrics-test.mjs
```

The Whisper models (`scripts/fetch-whisper.mjs`, about 2.8 GB for all three: `turbo` = Large v3 Turbo for WebGPU (fp16), `turbocpu` = the same model quantized (q8) for the CPU, `small` = Small (q8); in the build too) are fetched from Hugging Face, and ReazonSpeech (`reazon`, int8, about 160 MB) from the sherpa-onnx release on GitHub (an archive of about 700 MB, unpacked with `tar`). To fetch fewer: `node scripts/fetch-whisper.mjs --only small` (or the environment variable `WHISPER_MODELS=small,turbocpu`). Hugging Face requests are tried up to 4 times. A model that cannot be fetched is left out with a warning; the app then offers only the others. If none can be fetched, the build stops in Workers Builds (`WORKERS_CI`), so a deploy without recognition does not go out; locally the app goes without (lyrics can still be pasted). / Whisper のモデルは Hugging Face から取得（3 つで約 2.8 GB）。取得できなかったモデルは警告だけで外れる。

## Deploy / デプロイ

Cloudflare Workers static assets (Workers Builds): a push to `main` deploys. The Worker only has the route `ktkwmr.com/karaoketrainer*`; the domain root is `ktkwmr/ktkwmr.com`.
`main` に push すると Cloudflare Workers Builds がデプロイします。

## Generated files / 生成ファイル

Do not edit by hand / 手で編集しないもの: `public/karaoketrainer/ja/index.html` (`scripts/build-ja.mjs`), the guide / info pages and `sitemap.xml` (`scripts/build-pages.mjs`). Both have `--check`. GitHub Actions regenerate them on `main`, and add new CDN libraries to `THIRD_PARTY_LICENSES.md`.

## License / ライセンス

MIT © 2026 ktkwmr. Third-party software and the AI models (Spleeter, MIT; sherpa-onnx, Apache-2.0; ONNX Runtime Web, MIT; Whisper, MIT; ReazonSpeech k2 v2, Apache-2.0; Transformers.js, Apache-2.0; pitchy, MIT; fft.js, MIT): see `public/karaoketrainer/THIRD_PARTY_LICENSES.md`.
