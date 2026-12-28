// How to use the app. Screenshots: node scripts/render-guide-images.mjs
import { MODEL_MB, ENGINE_MB, MAX_MIN, KEEP_SONGS, STRICT } from "./app.mjs";
import { img } from "./shots.mjs";

const FIRST_MB = MODEL_MB + ENGINE_MB.cpu;
const [G, Y] = STRICT.normal;
const strictRows = (names) =>
  ["easy", "normal", "strict"].map((k) => `<tr><th scope="row">${names[k]}</th><td>±${STRICT[k][0]}</td><td>±${STRICT[k][1]}</td></tr>`).join("\n      ");

export default {
  slug: "guide",
  modified: "2026-12-28",
  en: {
    title: "How to Use Karaoke Trainer: Sing Along and See Your Pitch Over the Melody",
    heading: "How to use Karaoke Trainer",
    nav: "How to use (guide)",
    description:
      "Step-by-step guide to Karaoke Trainer: load a song file, turn the vocals down, sing and see your pitch over the original melody, listen back to your recording, change the key, and find a key for your vocal range.",
    body: () => `
<p class="lead">Karaoke Trainer shows the original singer's melody as note bars, as on a karaoke machine, and draws your pitch over them while you sing, so you can see where you went flat or sharp. This guide walks through each part of the screen.</p>

<nav class="toc" aria-label="Contents"><b>Contents</b><ol>
  <li><a href="#quick">Start in three steps</a></li>
  <li><a href="#song">Loading a song</a></li>
  <li><a href="#roll">Reading the melody line</a></li>
  <li><a href="#sing">Singing</a></li>
  <li><a href="#results">Looking back</a></li>
  <li><a href="#practice">Vocal volume and key</a></li>
  <li><a href="#delay">Delay correction (device and headphones)</a></li>
  <li><a href="#range">Finding your key (optional)</a></li>
  <li><a href="#settings">Settings: how strict, microphone</a></li>
  <li><a href="#phone">On a phone or tablet</a></li>
  <li><a href="#data">What is kept on your device</a></li>
</ol></nav>

<h2 id="quick">Start in three steps</h2>
<ol>
  <li><b>Load a song.</b> Tap “Choose a song file” and pick a song you have (MP3, WAV, M4A, FLAC…, or a video such as MP4). Wait until the bar is full.</li>
  <li><b>Put on headphones and press “Sing”.</b> The song starts and your pitch is drawn over the grey melody bars.</li>
  <li><b>Press “Stop singing”.</b> Look at your line over the melody, and listen to your recording with the song.</li>
</ol>
<p>No song at hand? Press <b>“Try the demo song”</b>: a short song made for this app, which needs no download.</p>

<h2 id="song">Loading a song</h2>
<p>Choose a file, or drop it on the box. Any audio format your browser can play works (MP3, WAV, M4A (AAC), FLAC, Ogg…), up to ${MAX_MIN} minutes. A video file (MP4, MOV, WebM…) works too: only its sound is used, and the picture is not shown or kept. The app then:</p>
<ol>
  <li><b>separates the vocals</b> from the accompaniment with an AI model (Spleeter), and</li>
  <li><b>finds the melody</b> of the separated vocals: the pitch every 10 milliseconds.</li>
</ol>
<p>The bar shows how far it is and about how long is left. On a recent computer a 4-minute song is usually ready in a minute or two; a phone takes longer. Keep the screen on until it finishes.</p>
<p><b>The first time</b>, the browser downloads the AI model (about ${MODEL_MB} MB) and the engine that runs it (about ${ENGINE_MB.cpu} MB, or ${ENGINE_MB.gpu} MB when the GPU is used): about ${FIRST_MB} MB in all, only once. On a phone or tablet the app asks before it starts, so you can wait for Wi-Fi.</p>
<p>Every song you load is kept on this device (the last ${KEEP_SONGS}). Under <b>“Recent songs”</b>, tap one and it opens at once, with no separation. Choosing the same file again also opens the saved copy.</p>
<div class="note"><p>The app only opens files on your device. It does not take songs from YouTube or streaming services. Use songs you bought or recorded, for your own practice.</p></div>

<h2 id="roll">Reading the melody line</h2>
<figure class="shot">
  ${img("en", "sing", "The practice screen while singing: a piano keyboard on the left with note names, the grey note bars of the demo song, and the singer's line drawn over them: green where it is on pitch, with the bar filled in green, and yellow where it is lower than the note. A black vertical line marks now, and the note being sung shows at the top right.")}
  <figcaption>The demo song while singing. Tap the image to enlarge it.</figcaption>
</figure>
<ul>
  <li><b>Across</b> is time. The black vertical line is <b>now</b>; the song scrolls to the left, so you see the next notes coming.</li>
  <li><b>Up and down</b> is pitch, like a piano keyboard turned on its side (the note names are on the left; C4 is middle C).</li>
  <li><b>The grey bars</b> are the original singer's melody, one bar per note, each on the row of its note. A note you sing on pitch fills with green: each note is judged by the middle (median) of your pitch over it, so vibrato or a short slide into the note does not make it wrong, while a note sung too high or too low does.</li>
  <li><b>Your line</b> is coloured by how close you are to the note: <b>green</b> within ±${G} cents, <b>yellow</b> within ±${Y} cents, <b>red</b> further off. 100 cents is one semitone. The line is coloured moment by moment, so a wide vibrato can show yellow at its peaks while the note's bar is green.</li>
  <li>The note you are singing now, and how far it is from the melody, show at the top right.</li>
</ul>
<ul>
  <li><b>Zoom</b> – pinch the line (on a phone, or on a laptop's trackpad) to see more or fewer seconds at once; with a mouse, Ctrl + wheel. Only the time is zoomed.</li>
  <li><b>Look around</b> – on a computer, scroll with two fingers on the trackpad: sideways moves in time, up and down moves to higher or lower notes (with a mouse, the wheel moves up and down and Shift + wheel moves in time). On a phone, drag the line with one finger: sideways moves in time, up and down moves to higher or lower notes. To scroll the page, swipe outside the line.</li>
  <li>While the song plays, the line follows it again when the playing position comes back to its place, or when you press ▶. Tap the line to jump to that point of the song.</li>
  <li>The thin vertical lines are the <b>beats</b> (quarter notes), found in the accompaniment, so you can see where each note starts against the beat and that the song is playing even in the intro. For a song without a steady beat (free tempo, no drums or rhythm part), lines every few seconds with the time are shown instead. Before the singing starts, the time until it does is shown (“Singing starts in 12 s”).</li>
</ul>

<h2 id="sing">Singing</h2>
<ol>
  <li><b>Put on headphones.</b> With a speaker, the microphone hears the song too, and the original singer's voice gets mixed into your line. Wired headphones are best; Bluetooth headphones add a delay (see <a href="#delay">Delay correction</a>).</li>
  <li><b>Press “Sing”.</b> The first time, the browser asks to use the microphone: allow it. The song starts from where it is.</li>
  <li><b>Sing along.</b> Your line appears as you sing.</li>
  <li><b>Press “Stop singing”</b> (or pause, or let the song end) to see how you sang.</li>
</ol>
<p><b>Octaves:</b> many people sing a song an octave lower or higher than the original singer (a man singing a song by a woman, for example). That counts as on pitch. The app finds your octave in the first seconds you sing and draws your line next to the melody; the octave is only where your line is drawn, not part of the judging.</p>

<h2 id="results">Looking back</h2>
<figure class="shot">
  ${img("en", "results", "After singing: the Vocal, Accompaniment and My voice sliders with their mute buttons, Key, Tempo, and under them “Save (MP3)” with a note that the MP3 is for personal use only.")}
  <figcaption>After singing the demo song (a take of the demo song is not kept on this device).</figcaption>
</figure>
<ul>
  <li><b>Your line stays</b> over the melody, with the bars you sang on pitch filled in green, so you can scroll back and see where you went flat or sharp. To sing a part again, scroll or seek there and press “Sing”.</li>
  <li><b>Listen again</b> – after you sing (until you sing again or change the song), ▶ plays your recording with the song, and a “My voice” slider appears under “Vocal” and “Accompaniment”, so you can set each volume and mute each one. The vocal and accompaniment stay as you set them for singing: if you sang with the vocal muted, you hear your voice in its place; turn it on to hear both. The same buttons are used the next time you sing.</li>
  <li><b>Your last take is kept</b> on this device with the song, by itself, and opens with the song next time: your line and your voice are there right away. Only the last take of each song is kept: singing again replaces it. <b>“Delete the recording”</b> at the right end of the “Sing” row deletes it (the song stays).</li>
  <li><b>Save (MP3)</b> (under “Tempo”, shown after you sing) saves the mix you hear as one MP3 file (192 kbps): the vocal, the accompaniment and your voice at their volumes and mutes, in the key and tempo you hear. It covers the whole song. Mute “My voice” to save just the song in your key and tempo.</li>
</ul>
<p>The app shows no score or percentage. The melody line is made by AI from the separated vocals, so it can be wrong in places, and a number made from it and your singing would not be a fair answer. Use your line and your own ears instead.</p>
<div class="note"><p><b>The MP3 is for your personal use only.</b> It contains the song, and the rights to the song belong to its rights holders. Use it to listen back to your own practice, and do not upload it to video or social media sites, send it to others, or distribute it. The app asks you to confirm this each time, and writes it into the file's tag (comment).</p></div>

<h2 id="practice">Vocal volume, key and tempo</h2>
<ul>
  <li><b>Vocal</b> – 0% is karaoke (the accompaniment only), 100% is the original. In between, the singer becomes a quiet guide: useful while you are learning a song, then turn it down to 0%.</li>
  <li><b>Accompaniment</b> – the volume of everything else.</li>
  <li><b>Mute</b> – the speaker button next to each slider turns that part off and on again without losing its volume. Double-tap (or double-click) a slider to set it back to 100%.</li>
  <li><b>Key</b> – − / + moves the whole song down or up a semitone at a time, up to 6, without changing the tempo. The grey bars move with it. After you sing, your recorded voice moves with it too, so you can hear a take in another key (a change of more than 2 or 3 semitones may make your voice sound a little processed). It takes a few seconds to prepare.</li>
  <li><b>Tempo</b> – the slider makes the song slower or faster from 50% to 150% in 1% steps, and − / + by 5%, without changing the key; double-tap the slider for 100%. It is prepared a moment after you stop moving it (the progress is shown under it, as for the key). Learn a fast passage at 80%, then bring it back to 100%. The bars and the beat lines stay with the song. It cannot be changed while you sing. On the results, your recorded voice follows the tempo too (after a few seconds to prepare), so you can listen to a take sung at 80% at 100%, and “Save (MP3)” saves it at the tempo you hear.</li>
</ul>

<h2 id="delay">Delay correction (device and headphones)</h2>
<p>Every device takes a moment to play the song and to hear the microphone, and Bluetooth headphones much more. The app subtracts this delay so that your line sits on the melody. It depends on your device and headphones, not on the song, so it is in the song panel, above “My vocal range”, and is kept for every song.</p>
<ol>
  <li><b>Press “Measure the delay”</b> with the headphones you sing with, and say “ta” in time with each of the 8 beeps. Measure again when you change headphones.</li>
  <li><b>Fine-tune by hand if needed.</b> If, after singing, your line sits to the right of the grey bars even though you sang in time (your voice sounds behind the accompaniment), move the slider under the button to a larger value; if to the left, smaller. The take on screen (your line, the green bars, what you hear, and the saved files) moves with it, and your next takes use the new value too.</li>
</ol>

<h2 id="range">Finding your key (optional)</h2>
<p>If a song feels too high or too low, measure your vocal range once (“Measure my range” in the song panel, or ⚙ → “My vocal range”). You do not need it to practice.</p>
<ol>
  <li>Sing the <b>lowest</b> note you can sing comfortably on “ah” and hold it for 4 seconds.</li>
  <li>Then the <b>highest</b> note in your normal voice (not falsetto).</li>
  <li>Optionally, the highest note in <b>falsetto</b>.</li>
</ol>
<p>The range is shown on a keyboard and saved on this device. From then on, each song shows a suggestion next to the key, such as “Suggested for you: −3”. Tap it to use that key. The app compares the melody's range (its low and high notes, leaving out the lowest and highest 5% of the time so a stray note does not count) with your range, and picks the change that fits best; sometimes the best fit is the original key sung an octave lower or higher. For how to choose a key in general, with examples, see <a href="/karaoketrainer/find-your-key/">How to find a key that suits your voice</a>.</p>

<h2 id="settings">Settings: how strict, microphone</h2>
<p>⚙ → <b>Settings</b>.</p>
<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">How strict</th><th scope="col">Green (cents)</th><th scope="col">Yellow (cents)</th></tr></thead>
    <tbody>
      ${strictRows({ easy: "Easy", normal: "Normal (default)", strict: "Strict" })}
    </tbody>
  </table>
</div>
<p><b>Microphone:</b> noise suppression, echo cancellation, and automatic gain are off by default, because they can cut or change parts of the voice and make the pitch harder to follow. Turn on echo cancellation only if you must use a speaker.</p>

<h2 id="phone">On a phone or tablet</h2>
<p>Everything works on a phone, in one column: after a song is loaded, the screen scrolls to the melody line. Loading a new song takes longer than on a computer; keep the screen on until it is ready. On iPhone and iPad, the sound plays even with the silent switch on. The app can be added to the home screen.</p>

<h2 id="data">What is kept on your device</h2>
<p>The AI model, the songs you loaded (the separated vocals and accompaniment and the melody line), your last take of each song, your vocal range if you measured it, and your settings. Nothing is uploaded. Delete them with ⚙ → “Delete saved songs”, ⚙ → “Delete the AI model”, and “Delete” in “My vocal range”. See the <a href="/privacy/#karaoketrainer">privacy policy</a>.</p>
`,
  },
  ja: {
    title: "Karaoke Trainer の使い方：歌って、原曲のメロディと自分の音程を見比べる",
    heading: "Karaoke Trainer の使い方",
    nav: "使い方ガイド",
    description:
      "Karaoke Trainer の使い方。曲のファイルを読み込み、ボーカルを小さくして、歌うと原曲のメロディに自分の音程が重なって表示されます。答え合わせ（自分の線と録音の聴き直し）、キー変更、音域からおすすめキーを出す方法まで。",
    body: () => `
<p class="lead">Karaoke Trainer は、原曲の歌手のメロディをカラオケのような音のバーで表示し、歌っている間あなたの音程をその上に描きます。どこで高すぎたか、低すぎたかが目でわかります。このガイドでは、画面の各部分を順に説明します。</p>

<nav class="toc" aria-label="目次"><b>目次</b><ol>
  <li><a href="#quick">3ステップで始める</a></li>
  <li><a href="#song">曲を読み込む</a></li>
  <li><a href="#roll">メロディの線の見方</a></li>
  <li><a href="#sing">歌う</a></li>
  <li><a href="#results">答え合わせ</a></li>
  <li><a href="#practice">ボーカルの音量とキー</a></li>
  <li><a href="#delay">遅延の補正（端末とヘッドホン）</a></li>
  <li><a href="#range">自分に合うキーを探す（任意）</a></li>
  <li><a href="#settings">設定：判定の厳しさ・マイク</a></li>
  <li><a href="#phone">スマホ・タブレットで使う</a></li>
  <li><a href="#data">端末に保存されるもの</a></li>
</ol></nav>

<h2 id="quick">3ステップで始める</h2>
<ol>
  <li><b>曲を読み込む。</b>「曲のファイルを選ぶ」を押して、手持ちの曲（MP3、WAV、M4A、FLAC など。MP4 などの動画も可）を選びます。バーがいっぱいになるまで待ちます。</li>
  <li><b>ヘッドホンをつけて「歌う」を押す。</b>曲が始まり、グレーのメロディのバーの上にあなたの音程が描かれます。</li>
  <li><b>「歌うのをやめる」を押す。</b>メロディに重なった自分の線を見て、録音を曲と一緒に聴き直します。</li>
</ol>
<p>手元に曲がなければ、<b>「デモ曲で試す」</b>を押してください。このアプリのために作った短い曲で、ダウンロードも不要です。</p>

<h2 id="song">曲を読み込む</h2>
<p>ファイルを選ぶか、枠にドロップします。ブラウザで再生できる形式（MP3、WAV、M4A（AAC）、FLAC、Ogg など）なら使え、${MAX_MIN}分までです。動画のファイル（MP4、MOV、WebM など）も使えます。使うのは音声だけで、映像は表示も保存もしません。読み込むと、アプリは次のことをします。</p>
<ol>
  <li>AI モデル（Spleeter）で、<b>ボーカルと伴奏を分離</b>する</li>
  <li>分離したボーカルから<b>メロディを取り出す</b>（10ミリ秒ごとの音程）</li>
</ol>
<p>バーに進み具合と残り時間の目安が出ます。最近のパソコンなら4分の曲でたいてい1〜2分、スマホではもっとかかります。終わるまで画面をつけたままにしてください。</p>
<p><b>初回</b>は、ブラウザが AI モデル（約${MODEL_MB}MB）と、それを動かすエンジン（約${ENGINE_MB.cpu}MB、GPU を使う場合は約${ENGINE_MB.gpu}MB）、合わせて約${FIRST_MB}MBを一度だけダウンロードします。スマホやタブレットでは始める前に確認するので、Wi-Fi になるまで待つこともできます。</p>
<p>読み込んだ曲はこの端末に保存されます（最近の${KEEP_SONGS}曲まで）。<b>「最近の曲」</b>からタップすると、分離なしですぐに開けます。同じファイルをもう一度選んだときも、保存したものを開きます。</p>
<div class="note"><p>このアプリが開けるのは端末にあるファイルだけです。YouTube やストリーミングサービスから曲を取り込む機能はありません。購入した曲や自分で録音した曲を、自分の練習に使ってください。</p></div>

<h2 id="roll">メロディの線の見方</h2>
<figure class="shot">
  ${img("ja", "sing", "歌っているときの練習画面。左に音名つきの鍵盤、デモ曲のグレーのメロディのバー、その上に歌った線が、合っているところは緑（バーも緑に塗られる）、バーの音より低いところは黄で描かれている。黒い縦線が現在の位置で、右上に歌っている音が出ている。")}
  <figcaption>デモ曲を歌っているところ。画像をタップすると拡大します。</figcaption>
</figure>
<ul>
  <li><b>横</b>は時間です。黒い縦線が<b>いま</b>で、曲は左へ流れていくので、次の音が右から近づいてきます。</li>
  <li><b>縦</b>は音の高さで、ピアノの鍵盤を横に倒した形です（左に音名。C4 が真ん中のド）。</li>
  <li><b>グレーのバー</b>が原曲の歌手のメロディです。1つの音に1本で、その音の段に置かれます。音程が合っていると、バーが緑に塗られます。音ごとに、その間のあなたの音程の真ん中（中央値）で判定するので、ビブラートや音の入りのしゃくりでは外れにならず、音全体が高すぎたり低すぎたりすると外れになります。</li>
  <li><b>あなたの線</b>は、バーの音との近さで色が変わります。<b>緑</b>は±${G}セント以内、<b>黄</b>は±${Y}セント以内、<b>赤</b>はそれより外れ。100セントが半音です。線は瞬間ごとの色なので、深いビブラートでは揺れの山が黄になっても、その音のバーは緑になることがあります。</li>
  <li>いま歌っている音と、メロディとのズレが右上に出ます。</li>
</ul>
<ul>
  <li><b>拡大・縮小</b> ― 線をピンチすると（スマホや、ノートパソコンのトラックパッドで）、一度に見える秒数が変わります。マウスでは Ctrl＋ホイール。時間の方向だけが伸び縮みします。</li>
  <li><b>前後・上下を見る</b> ― パソコンではトラックパッドの2本指のスクロールで、横に動かすと時間、縦に動かすと音の高さの方向に動きます（マウスはホイールで上下、Shift＋ホイールで時間）。スマホでは線を1本指でドラッグします。横に動かすと時間、縦に動かすと音の高さの方向に動きます。ページをスクロールするときは線の外をスワイプします。</li>
  <li>再生中は、再生位置が元の場所まで来るか ▶ を押すと、また曲について動きます。線をタップすると、曲のその位置に移ります。</li>
  <li>細い縦線は伴奏から見つけた<b>拍</b>（4分音符）です。音が拍のどこで始まるかがわかり、前奏でも再生中かどうかがわかります。テンポが自由に揺れる曲や、ドラムなどのリズムがない曲では、代わりに数秒ごとの縦線と時刻が出ます。歌い出しの前には、歌い出しまでの秒数（「歌い出しまで 12秒」）が出ます。</li>
</ul>

<h2 id="sing">歌う</h2>
<ol>
  <li><b>ヘッドホンをつけます。</b>スピーカーだとマイクが曲の音も拾い、原曲の歌手の声があなたの線に混ざります。有線のヘッドホンがおすすめです。Bluetooth のヘッドホンでは遅れが出ます（<a href="#delay">遅延の補正</a>で合わせられます）。</li>
  <li><b>「歌う」を押します。</b>初回はブラウザがマイクの使用を確認するので、許可してください。曲がいまの位置から始まります。</li>
  <li><b>一緒に歌います。</b>歌うとあなたの線が描かれます。</li>
  <li><b>「歌うのをやめる」を押す</b>（一時停止する、曲が終わる、でも同じ）と、線と録音が残って答え合わせができます。</li>
</ol>
<p><b>オクターブについて：</b>原曲の歌手より1オクターブ低く（または高く）歌うことはよくあります（男性が女性の曲を歌う場合など）。これは正解として判定します。歌いはじめの数秒であなたのオクターブを判定し、メロディの隣に線を描きます。オクターブは線を描く高さを決めるだけで、判定には関係しません。</p>

<h2 id="results">答え合わせ</h2>
<figure class="shot">
  ${img("ja", "results", "歌ったあとの画面。ボーカル・伴奏・自分の声のスライダーとミュートのボタン、キー、テンポ、その下に「保存（MP3）」のボタンと、MP3 は個人の練習用だけという注意書き。")}
  <figcaption>デモ曲を歌ったあと（デモ曲の録音は端末に残りません）。</figcaption>
</figure>
<ul>
  <li><b>自分の線が残ります</b>。メロディに重なったまま、音程が合っていたバーは緑に塗られているので、戻って見れば、どこで高すぎたか・低すぎたかがわかります。歌い直すときは、そこまでスクロールかシークして「歌う」を押します。</li>
  <li><b>聴き直す</b> ― 歌ったあと（もう一度歌うか曲を替えるまで）は、▶ で録音した自分の声が曲と一緒に流れ、「ボーカル」「伴奏」の下に「自分の声」のスライダーが出て、それぞれの音量とミュートを別々に変えられます。ボーカル・伴奏は歌ったときの設定のままです。ボーカルをミュートして歌ったなら自分の声がその代わりに聞こえ、オンにすると重ねて聴けます。ここで変えた設定は次に歌うときにもそのまま使います。</li>
  <li><b>直前の録音は自動で残ります</b>（曲と一緒にこの端末に保存）。次にその曲を開くと一緒に開き、線を見たり聴き直したりできます。残るのは各曲の直前の1回分だけで、もう一度歌うと置き換わります。「歌う」の列の右端の<b>「録音を削除」</b>で消せます（曲は残ります）。</li>
  <li><b>保存（MP3）</b>（「テンポ」の下。歌ったあとに出ます）で、聞こえているとおりのミックス（ボーカル・伴奏・自分の声の音量とミュート、キーとテンポのとおり）を 1 つの MP3 ファイル（192 kbps）にします。保存するのは曲の全体です。「自分の声」をミュートすれば、選んだキー・テンポの曲だけを保存できます。</li>
</ul>
<p>点数や一致率は出しません。メロディの線は分離したボーカルから AI で作っているので、ところどころ間違うことがあり、それとあなたの歌を比べた数字は正しい答えになるとは限らないためです。自分の線と自分の耳で確かめてください。</p>
<div class="note"><p><b>MP3 は個人の練習用にだけ使ってください。</b>曲が入っていて、曲の権利は権利者にあります。自分の練習を聴き返すためだけに使い、動画サイトや SNS への投稿、ほかの人に送ること、配布はしないでください。保存のたびに確認が出て、ファイルのタグ（コメント）にも書き込まれます。</p></div>

<h2 id="practice">ボーカルの音量・キー・テンポ</h2>
<ul>
  <li><b>ボーカル</b> ― 0%でカラオケ（伴奏だけ）、100%で原曲どおり。間にすると歌手の声が小さなガイドになります。覚えるまではガイドを残し、慣れたら0%に。</li>
  <li><b>伴奏</b> ― ボーカル以外の音量。</li>
  <li><b>ミュート</b> ― 各スライダーの横のスピーカーのボタンで、音量を変えずにそのパートを消したり戻したりできます。スライダーをダブルタップ（ダブルクリック）すると 100% に戻ります。</li>
  <li><b>キー</b> ― − / ＋ で、テンポを変えずに曲全体を半音ずつ、最大6半音まで上げ下げします。グレーのバーも一緒に動きます。歌ったあとは録音した自分の声も一緒に変わるので、別のキーで聴き直せます（2〜3 半音より大きく変えると、声が少し加工された感じになることがあります）。準備に数秒かかります。</li>
  <li><b>テンポ</b> ― スライダーで 1% ずつ、− / ＋ で 5% ずつ、キーを変えずに曲を 50%〜150% の間で遅く・速くします。スライダーをダブルタップすると 100% に戻ります。動かし終えて少しすると準備が始まり、その下に進み具合が出ます（キーを変えたときも同じ場所に出ます）。速いところは 80% で覚えてから 100% に戻す、という使い方ができます。バーと拍の線も曲と一緒に動きます。歌っている間は変えられません。答え合わせでは録音した自分の声もテンポに合わせて変わるので（準備に数秒かかります）、80% で歌った録音を 100% で聴き直すこともできます。「保存（MP3）」も聞こえているテンポで保存します。</li>
</ul>

<h2 id="delay">遅延の補正（端末とヘッドホン）</h2>
<p>どの端末でも、曲を鳴らすのとマイクで聞くのに少し時間がかかり、Bluetooth のヘッドホンではずっと長くなります。アプリはこの遅れを差し引いて、線をメロディに重ねます。遅れは曲ではなく端末とヘッドホンで決まるので、曲の欄の「マイ音域」の上にあり、どの曲でも同じ値を使います。</p>
<ol>
  <li><b>「遅延を測る」を押します。</b>歌うときのヘッドホンをつけて、8回鳴る「ピッ」に合わせて「タッ」と声を出します。ヘッドホンを替えたら測り直してください。</li>
  <li><b>必要なら手で微調整します。</b>合わせて歌ったのに、歌ったあとの線がグレーのバーより右にある（声が伴奏より遅れて聞こえる）ときは、ボタンの下のスライダーを大きく、左にあるときは小さくします。画面の録音（線・緑のバー・聞こえる音・保存するファイル）が一緒に動き、次に歌うときもこの値を使います。</li>
</ol>

<h2 id="range">自分に合うキーを探す（任意）</h2>
<p>高すぎる・低すぎると感じる曲があれば、一度だけ音域を測っておきましょう（曲の欄の「音域を測って…」か、⚙ →「マイ音域」）。練習に必須ではありません。</p>
<ol>
  <li>楽に出せる<b>一番低い声</b>を「あー」で4秒伸ばします。</li>
  <li>次に、地声（裏声ではない声）で出せる<b>一番高い声</b>。</li>
  <li>任意で、<b>裏声</b>の一番高い声。</li>
</ol>
<p>音域は鍵盤の上に表示され、この端末に保存されます。以後、曲ごとにキーの横に「あなたへのおすすめ：−3」のような表示が出て、タップするとそのキーになります。メロディの音域（一瞬だけの外れた音を数えないよう、一番低い5%と一番高い5%の時間を除いた低い音と高い音）とあなたの音域を比べ、一番よく収まる移調量を選びます。原曲キーのまま1オクターブ下（上）で歌うのが一番合う、という結果になることもあります。キーの決め方の考え方と例は、<a href="/karaoketrainer/ja/find-your-key/">歌いやすいキーの見つけ方</a>にまとめています。</p>

<h2 id="settings">設定：判定の厳しさ・マイク</h2>
<p>⚙ →<b>「設定」</b>です。</p>
<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">判定の厳しさ</th><th scope="col">緑（セント）</th><th scope="col">黄（セント）</th></tr></thead>
    <tbody>
      ${strictRows({ easy: "やさしい", normal: "ふつう（最初の設定）", strict: "きびしい" })}
    </tbody>
  </table>
</div>
<p><b>マイク：</b>ノイズ抑制・エコーキャンセル・自動音量調整は、最初はオフです。声の一部を消したり変えたりして、音程を追いにくくすることがあるためです。どうしてもスピーカーを使うときだけ、エコーキャンセルをオンにしてください。</p>

<h2 id="phone">スマホ・タブレットで使う</h2>
<p>スマホでもすべての機能が1列の画面で使えます。曲を読み込むと、メロディの線のところまで画面が動きます。新しい曲の読み込みはパソコンより時間がかかるので、終わるまで画面をつけたままにしてください。iPhone・iPad では、消音スイッチがオンでも音が出ます。ホーム画面に追加することもできます。</p>

<h2 id="data">端末に保存されるもの</h2>
<p>AI モデル、読み込んだ曲（分離したボーカルと伴奏、メロディの線）、各曲の直前の録音、測った場合はマイ音域、設定です。どれもアップロードしません。⚙ →「保存した曲を削除」、⚙ →「AIモデルを削除」、「マイ音域」の「削除」で消せます。<a href="/ja/privacy/#karaoketrainer">プライバシーポリシー</a>もご覧ください。</p>
`,
  },
};
