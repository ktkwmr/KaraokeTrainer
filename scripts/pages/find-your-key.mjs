// How to find a key that suits your voice. The table is worked out with the app's own suggestKey() (pitch.js),
// so it always matches what the app shows.
import { suggestKey } from "../../public/karaoketrainer/pitch.js";

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const note = (m) => NAMES[m % 12] + (Math.floor(m / 12) - 1);
const span = (r) => `${note(r[0])}–${note(r[1])}`;
// Examples (MIDI numbers): the notes a singer can sing comfortably, and the melody of a song
const VOICES = [[43, 64], [45, 67], [53, 74], [57, 79]];
const MELODIES = [[48, 65], [50, 69], [57, 74], [60, 77]];

function cell(lang, m, v) {
  const s = suggestKey({ low: m[0], high: m[1] }, { low: v[0], high: v[1] });
  if (!s.fits) throw new Error("find-your-key.mjs: an example does not fit; change VOICES or MELODIES");
  const key = s.semis === 0 ? (lang === "ja" ? "原曲" : "Original") : (s.semis > 0 ? "+" : "−") + Math.abs(s.semis);
  if (!s.octave) return key;
  return lang === "ja" ? `${key}・${s.octave < 0 ? "1オクターブ下" : "1オクターブ上"}` : `${key}, octave ${s.octave < 0 ? "down" : "up"}`;
}
const table = (lang, corner) => `<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">${corner}</th>${MELODIES.map((m) => `<th scope="col">${span(m)}</th>`).join("")}</tr></thead>
    <tbody>
${VOICES.map((v) => `      <tr><th scope="row">${span(v)}</th>${MELODIES.map((m) => `<td>${cell(lang, m, v)}</td>`).join("")}</tr>`).join("\n")}
    </tbody>
  </table>
</div>`;

export default {
  slug: "find-your-key",
  published: "2026-12-28",
  modified: "2026-12-28",
  en: {
    title: "How to Find the Right Key for Your Voice: Range, Semitones, and Octaves",
    heading: "How to find a key that suits your voice",
    nav: "Finding your key",
    description:
      "How to choose a key you can sing comfortably: measure your range, compare it with the melody, work out how many semitones to move, and decide when to sing an octave lower. With a table of examples.",
    body: () => `
<p class="lead">If the chorus hurts or the verse disappears, the song may just be in the wrong key for you. Finding a better one takes three things: the notes you can sing comfortably, the notes the melody uses, and the difference between them.</p>

<nav class="toc" aria-label="Contents"><b>Contents</b><ol>
  <li><a href="#range">Find your comfortable range</a></li>
  <li><a href="#melody">Find the range of the melody</a></li>
  <li><a href="#shift">Work out the change</a></li>
  <li><a href="#octave">When to sing an octave lower or higher</a></li>
  <li><a href="#check">Check it by singing</a></li>
  <li><a href="#app">How Karaoke Trainer chooses</a></li>
</ol></nav>

<h2 id="range">1. Find your comfortable range</h2>
<p>What matters is not the highest note you can reach once, but the highest note you can hold without strain, in your normal voice. Do the same at the bottom: the lowest note that still has a clear pitch.</p>
<ul>
  <li><b>With a piano or a keyboard app:</b> start around the middle, sing “ah” on each note going up a semitone at a time, and stop at the last one you can hold for about four seconds. Then go down the same way.</li>
  <li><b>With Karaoke Trainer:</b> press “Measure my vocal range” and hold your lowest and highest notes. It shows them as note names and keeps them on your device.</li>
</ul>
<p>Warm up first. A range measured with a cold voice comes out narrower, and keys chosen from it come out too low.</p>

<h2 id="melody">2. Find the range of the melody</h2>
<p>Look for the highest and the lowest note of the tune. The highest is usually in the chorus, the lowest in the verse. A note you only touch for a moment matters less than one you hold, so judge by the high notes that are long or that come back often.</p>

<h2 id="shift">3. Work out the change</h2>
<p>Count the semitones between the top of the melody and the top of your range. If the melody goes up to A4 and you are comfortable up to G4, that is two semitones, so the key is −2. Then check the bottom: moving the song down moves its low notes down too. If they fall below your range, take a smaller change.</p>
<p>The table shows what Karaoke Trainer suggests for a few ranges. C4 is middle C.</p>
${table("en", "Your range \\ Melody")}
<p>The number is how many semitones to move the song. Many karaoke machines also change the key a semitone at a time, so you can use the same number there, as long as the machine starts from the original key.</p>

<h2 id="octave">When to sing an octave lower or higher</h2>
<p>If the change you need is more than about five or six semitones, moving the key is no longer the best answer: the backing starts to sound unnatural, and an octave is only twelve semitones away. Singing an octave lower (or higher) in the original key, or close to it, often fits better. In the table, the voice with the range A2–G4 sings a C4–F5 melody in the original key, one octave down.</p>

<h2 id="check">4. Check it by singing</h2>
<ol>
  <li>Sing the highest part first, not the beginning of the song.</li>
  <li>Sing it three times in a row. A key that is fine once but tight the third time is still too high for a whole song.</li>
  <li>Sing the lowest part of the verse. If the words get lost, go up a semitone.</li>
  <li>Try one semitone either side before you decide. The best key is often next to the calculated one.</li>
</ol>
<p>Stop if your throat hurts. A high note that hurts is a reason to lower the key, not to push harder.</p>
<p>Playing the guitar yourself? Move the chords by the same number with <a href="/chordtransposer/">Chord Transposer</a>, and use the <a href="/chordtransposer/capo-chart/">capo chart</a> to keep easy shapes.</p>

<h2 id="app">How Karaoke Trainer chooses</h2>
<p>The app does the steps above for each song you load.</p>
<ul>
  <li>It finds the melody in the separated vocals and leaves out the lowest and the highest 5% of the singing time, so one stray note does not decide the key.</li>
  <li>It tries every change from −6 to +6, in the original octave and one octave lower and higher.</li>
  <li>It first looks for keys where the whole melody fits your range. Among those, it prefers a small change and a melody near the middle of your range.</li>
  <li>If no key fits, it picks the one that sticks out least and adds “the melody is wider than your range”.</li>
</ul>
<p>It uses your normal voice, not falsetto. If you sing the top notes of a song in falsetto, you can stay in a higher key than the app suggests. It also cannot know which notes feel tiring to you, so treat the number as a place to start. The steps on the screen are in the <a href="/karaoketrainer/guide/#range">guide</a>.</p>
`,
  },
  ja: {
    title: "歌いやすいキーの見つけ方：音域の測り方と、半音いくつ動かすかの決め方",
    heading: "歌いやすいキーの見つけ方",
    nav: "歌いやすいキーの見つけ方",
    description:
      "自分の声に合うキーの決め方。楽に出せる音域を測り、メロディの音域と比べて、半音いくつ動かすかを決めます。1オクターブ下で歌う目安、音域ごとの早見表、歌って確かめる手順まで。",
    body: () => `
<p class="lead">サビで声が苦しい、A メロが低くて聞こえない。そんなときは、曲のキーが自分の声に合っていないのかもしれません。合うキーは、「自分が楽に出せる音」「メロディで使う音」「その差」の 3 つで決められます。</p>

<nav class="toc" aria-label="目次"><b>目次</b><ol>
  <li><a href="#range">楽に出せる音域を知る</a></li>
  <li><a href="#melody">メロディの音域を知る</a></li>
  <li><a href="#shift">いくつ動かすかを決める</a></li>
  <li><a href="#octave">1オクターブ下（上）で歌う目安</a></li>
  <li><a href="#check">歌って確かめる</a></li>
  <li><a href="#app">Karaoke Trainer の決め方</a></li>
</ol></nav>

<h2 id="range">1. 楽に出せる音域を知る</h2>
<p>大事なのは、一度だけ届く最高音ではなく、地声で無理なく伸ばせるいちばん高い音です。低いほうも、音程がはっきりわかるいちばん低い音を選びます。</p>
<ul>
  <li><b>ピアノや鍵盤アプリで：</b>真ん中あたりから半音ずつ上げながら「あー」と歌い、4 秒ほど伸ばせる最後の音を控えます。低いほうも同じように下げていきます。</li>
  <li><b>Karaoke Trainer で：</b>「音域を測る」を押し、いちばん低い音と高い音を伸ばします。音名で表示され、端末に保存されます。</li>
</ul>
<p>測る前に少し声を出しておきましょう。声が温まっていないと音域が狭く出て、必要以上に低いキーを選んでしまいます。</p>
<p>カラオケでよく見る「mid2G」「hiA」のような書き方とは、次のように対応します。</p>
<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">このページ</th><th scope="col">G2</th><th scope="col">C3</th><th scope="col">C4（真ん中のド）</th><th scope="col">G4</th><th scope="col">A4</th><th scope="col">C5</th></tr></thead>
    <tbody><tr><th scope="row">カラオケの表記</th><td>lowG</td><td>mid1C</td><td>mid2C</td><td>mid2G</td><td>hiA</td><td>hiC</td></tr></tbody>
  </table>
</div>

<h2 id="melody">2. メロディの音域を知る</h2>
<p>曲のいちばん高い音と低い音を探します。高い音はサビ、低い音は A メロにあることが多いです。一瞬だけ触れる音よりも、長く伸ばす音や何度も出てくる音のほうが負担になるので、そちらを基準にします。</p>

<h2 id="shift">3. いくつ動かすかを決める</h2>
<p>メロディのいちばん高い音と、自分のいちばん高い音の差を半音で数えます。メロディが A4（hiA）まであり、自分が楽に出せるのが G4（mid2G）までなら、差は半音 2 つなので、キーは −2 です。次に低いほうを確かめます。キーを下げると低い音も一緒に下がるので、自分の音域より低くなるようなら、下げる幅を小さくします。</p>
<p>音域の例ごとに、Karaoke Trainer がすすめるキーを表にしました。</p>
${table("ja", "自分の音域 ＼ メロディ")}
<p>数字は、曲を半音いくつ動かすかです。カラオケの機種の多くもキーを半音ずつ変えるので、同じ数字が使えます。ただし、最初から原曲と違うキーで入っている曲もあるので、原曲のキーに戻してから動かしてください。</p>

<h2 id="octave">1オクターブ下（上）で歌う目安</h2>
<p>半音 5〜6 個より大きく動かしたくなったら、キー変更だけで合わせるのは得策ではありません。伴奏の響きが不自然になってきますし、1 オクターブは半音 12 個なので、原曲に近いキーのまま 1 オクターブ下（または上）で歌うほうが合うことがよくあります。上の表でも、音域が A2–G4 の人が C4–F5 のメロディを歌うときは、原曲のキーで 1 オクターブ下です。</p>

<h2 id="check">4. 歌って確かめる</h2>
<ol>
  <li>歌い出しではなく、いちばん高いところから歌ってみます。</li>
  <li>同じところを 3 回続けて歌います。1 回目は楽でも 3 回目に苦しくなるなら、1 曲を通して歌うにはまだ高いキーです。</li>
  <li>A メロの低いところを歌います。歌詞が聞き取れないほど小さくなるなら、半音上げます。</li>
  <li>決める前に、半音上と半音下も試します。計算で出たキーの隣がいちばん歌いやすいこともよくあります。</li>
</ol>
<p>のどが痛いときはやめましょう。痛くなる高さは、がんばる理由ではなく、キーを下げる理由です。</p>
<p>ギターで弾き語りをするなら、<a href="/chordtransposer/ja/">Chord Transposer</a> でコードも同じ数だけ動かします。押さえやすいフォームのまま弾きたいときは、<a href="/chordtransposer/ja/capo-chart/">カポ位置の早見表</a>が使えます。</p>

<h2 id="app">Karaoke Trainer の決め方</h2>
<p>アプリは、読み込んだ曲ごとに上の手順を自動で行います。</p>
<ul>
  <li>分離したボーカルからメロディを取り出し、歌っている時間のうち、いちばん低い 5% と高い 5% を除きます。一瞬だけ外れた音でキーが決まらないようにするためです。</li>
  <li>−6 から +6 までのすべてのキーを、原曲の高さ・1 オクターブ下・1 オクターブ上のそれぞれで比べます。</li>
  <li>まず、メロディ全体が自分の音域に収まるキーを探します。その中から、変更が小さく、メロディが音域の真ん中に近いものを選びます。</li>
  <li>どのキーでも収まらないときは、はみ出しがいちばん小さいキーを選び、メロディが音域より広いことを表示します。</li>
</ul>
<p>計算に使うのは地声の音域で、裏声は入れません。高いところを裏声で歌うなら、おすすめより高いキーでも歌えます。どの音で疲れやすいかまではアプリにはわからないので、出てきた数字は出発点と考えてください。画面での手順は<a href="/karaoketrainer/ja/guide/#range">使い方ガイド</a>にあります。</p>
`,
  },
};
