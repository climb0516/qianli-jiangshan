// 趣味层：画中人对白、天气与夜色、雁群、古琴声、轮播过场、画中问答、全屏「开卷」与「乾隆驾到」彩蛋。
// 只在名画上生效（动态场景不加）。设置记在本机 localStorage 的 qj-fun 里，右上角「✦ 趣味」里开关。
// 用到 index.html 主脚本里的全局（运行时才取，不在加载时取）：P G pos viewLen paintLen crossLen maxPos dirSign strip toPx markAt paused toast esc LIST poke
// 也会改主脚本的 glide（平滑滑到某处）、vel、dwell、idleT2
(() => {
const FUN = window.FUN = {};
const S = Object.assign({ play: true, talk: true, weather: 'auto', night: 'auto', sound: true, voice: true, quiz: true }, safeJSON(localStorage.getItem('qj-fun')));
if (!localStorage.getItem('qj-snd2')) { S.sound = true; try { localStorage.setItem('qj-fun', JSON.stringify(S)); localStorage.setItem('qj-snd2', '1'); } catch {} }   // 声音改成默认开：老访客也打开一次
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
const save = () => { try { localStorage.setItem('qj-fun', JSON.stringify(S)); } catch {} };
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const isPaint = () => typeof P !== 'undefined' && !!P && P.type === 'painting';   // fun.js 先于主脚本加载，那时 P 还不存在
const viewerEl = document.getElementById('viewer'), stageEl = document.getElementById('stage');

// ---------- 样式 ----------
document.head.insertAdjacentHTML('beforeend', `<style>
  #fx, #veil { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; display: block; }
  #veil { z-index: 30; opacity: 0; transition: opacity .9s ease; }
  #veil.on { opacity: 1; transition: none; }
  .nightL { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity 2.5s ease; }
  #nightDark { background: linear-gradient(180deg, rgba(24,36,82,.62), rgba(14,20,48,.5)); mix-blend-mode: multiply; }
  #nightMoon { background: radial-gradient(circle at 84% 13%, rgba(255,246,220,.55) 0, rgba(255,240,200,.28) 3.2%, rgba(255,230,180,.08) 12%, transparent 26%); mix-blend-mode: screen; }
  #viewer.night .nightL { opacity: 1; }
  #viewer.scene .nightL, #viewer.scene #fx { display: none; }
  .mark.bubble { transform: translate(-50%, calc(-100% - 16px)); z-index: 3; }
  .mark.bubble.below { transform: translate(-50%, 16px); }
  .mark.bubble span { display: block; max-width: 260px; width: max-content; background: #fbf6ea; color: #2a241c; border: 1.5px solid #3a3026; border-radius: 14px;
    padding: 7px 14px 8px; font: 18px/1.45 "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif; box-shadow: 0 6px 16px rgba(0,0,0,.28); transform-origin: 50% 100%;
    animation: pop .42s cubic-bezier(.2,1.6,.4,1) both; position: relative; }
  .mark.bubble.below span { transform-origin: 50% 0; }
  .mark.bubble span::after { content: ""; position: absolute; left: 50%; bottom: -8px; width: 12px; height: 12px; margin-left: -6px; background: #fbf6ea;
    border-right: 1.5px solid #3a3026; border-bottom: 1.5px solid #3a3026; transform: rotate(45deg); }
  .mark.bubble.below span::after { bottom: auto; top: -8px; transform: rotate(225deg); }
  .mark.bubble.found span { background: #fff3e6; border-color: var(--seal); }
  .mark.bubble.out span { animation: popout .35s ease both; }
  @keyframes pop { from { transform: scale(.2); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  @keyframes popout { to { transform: scale(.6); opacity: 0; } }
  .mark.ripple { width: 10px; height: 10px; }
  .mark.ripple::before, .mark.ripple::after { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(40,32,24,.55); animation: ripple 1.3s ease-out both; }
  .mark.ripple::after { animation-delay: .22s; border-color: rgba(255,250,235,.7); }
  @keyframes ripple { from { transform: scale(.4); opacity: .9; } to { transform: scale(9); opacity: 0; } }
  .mark.qlseal { width: 78px; height: 78px; background: #b0362a; color: #f8eadc; border-radius: 4px; writing-mode: vertical-rl; padding: 6px 4px;
    font: 700 21px/1.05 "Songti SC", "STSong", serif; letter-spacing: 1px; text-align: center; box-shadow: inset 0 0 0 3px rgba(248,234,220,.75), inset 0 0 0 6px #b0362a, inset 0 0 0 7px rgba(248,234,220,.5);
    mix-blend-mode: multiply; animation: qlstamp .55s cubic-bezier(.2,1.5,.4,1) both; z-index: 2; }
  @keyframes qlstamp { 0% { transform: translate(-50%,-50%) scale(3) rotate(-20deg); opacity: 0; } 100% { transform: translate(-50%,-50%) scale(1) rotate(-4deg); opacity: .93; } }
  #danmaku { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 5; }
  #danmaku .dm { position: absolute; left: 100%; white-space: nowrap; font: 600 24px/1.3 "Kaiti SC", "STKaiti", "KaiTi", serif; color: #fff;
    text-shadow: 0 0 3px #000, 0 0 1px #000, 1px 1px 2px rgba(0,0,0,.8); will-change: transform; }
  #danmaku .dm.emp { color: #ffd77a; font-size: 30px; }
  .roller { position: absolute; z-index: 6; pointer-events: none; background: linear-gradient(90deg, #3b2414, #8a5a34 35%, #c48d5a 50%, #8a5a34 65%, #3b2414);
    box-shadow: 0 0 18px rgba(0,0,0,.6); transition: opacity .6s ease; }
  .roller.h { top: -14px; bottom: -14px; width: 26px; margin-left: -13px; border-radius: 6px; }
  .roller.v { left: -14px; right: -14px; height: 26px; margin-top: -13px; border-radius: 6px; background: linear-gradient(180deg, #3b2414, #8a5a34 35%, #c48d5a 50%, #8a5a34 65%, #3b2414); }
  .roller::before, .roller::after { content: ""; position: absolute; background: radial-gradient(circle at 40% 35%, #f3e2b8, #b08a4a 55%, #5c4220); border-radius: 50%; width: 34px; height: 34px; }
  .roller.h::before { top: 0; left: -4px; } .roller.h::after { bottom: 0; left: -4px; }
  .roller.v::before { left: 0; top: -4px; } .roller.v::after { right: 0; top: -4px; }
  #quiz { position: absolute; right: 20px; bottom: 24px; width: min(330px, calc(100vw - 40px)); z-index: 4; color: #efe4c9; background: rgba(20,15,9,.72);
    border: 1px solid rgba(239,228,201,.22); border-top: 3px solid var(--gold); border-radius: 4px; padding: 12px 15px 13px; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    box-shadow: 0 10px 30px rgba(0,0,0,.4); opacity: 0; transform: translateY(10px); transition: opacity .6s ease, transform .6s ease; pointer-events: none; }
  #quiz.show { opacity: 1; transform: none; pointer-events: auto; }
  #quiz h5 { margin: 0 0 6px; font: 600 13px/1.4 -apple-system, "PingFang SC", sans-serif; letter-spacing: .12em; color: #d9b876; display: flex; justify-content: space-between; }
  #quiz p { margin: 0 0 9px; font: 600 16px/1.55 "Songti SC", "STSong", serif; }
  #quiz button { display: block; width: 100%; text-align: left; margin: 5px 0 0; background: rgba(239,228,201,.07); color: #efe4c9; border: 1px solid rgba(239,228,201,.25);
    border-radius: 4px; padding: 7px 10px; font: 14px/1.4 -apple-system, "PingFang SC", sans-serif; cursor: pointer; }
  #quiz button:hover:not(:disabled) { border-color: #d9b876; color: #f4d99c; }
  #quiz button.ok { background: rgba(80,140,90,.45); border-color: #8fc79a; color: #fff; }
  #quiz button.bad { background: rgba(176,54,42,.45); border-color: #e08a7f; color: #fff; }
  #quiz button:disabled { cursor: default; }
  #quiz .ex { margin: 9px 0 0; font-size: 13px; line-height: 1.65; opacity: .85; }
  #funBox { position: absolute; right: 20px; top: 64px; width: 300px; color: #efe4c9; background: rgba(20,15,9,.8); border: 1px solid rgba(239,228,201,.22);
    border-radius: 6px; padding: 12px 14px; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); box-shadow: 0 10px 30px rgba(0,0,0,.4); font-size: 13px; }
  #funBox .r { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px dashed rgba(239,228,201,.15); }
  #funBox .r:last-of-type { border-bottom: none; }
  #funBox .r > span { flex: none; }
  #funBox .chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
  #ctl #funBox button { font-size: 12px; padding: 4px 9px; background: rgba(239,228,201,.06); backdrop-filter: none; }
  #ctl #funBox button.on { border-color: #d9b876; color: #20170c; background: #d9b876; }
  #funBox .bgmInfo { display: flex; align-items: center; gap: 8px; padding: 0 0 6px; font-size: 12px; border-bottom: 1px dashed rgba(239,228,201,.15); }
  #funBox .bgmInfo b { flex: 1; min-width: 0; font-weight: normal; color: #d9b876; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #funBox .bgmInfo input { width: 96px; accent-color: #d9b876; }
  #funBox .bgmTip { margin: 0; padding: 0 0 6px; font-size: 11.5px; line-height: 1.5; opacity: .62; border-bottom: 1px dashed rgba(239,228,201,.15); }
  #bgmWin { position: fixed; left: 16px; bottom: 96px; z-index: 50; width: 240px; border-radius: 10px; overflow: hidden; background: #000;
    border: 1px solid rgba(217,184,118,.55); box-shadow: 0 6px 24px rgba(0,0,0,.5); cursor: zoom-in; transition: width .3s ease; }
  #bgmWin.big { width: min(480px, calc(100vw - 32px)); cursor: zoom-out; }
  #bgmWin video { display: block; width: 100%; }
  #bgmWin .x { position: absolute; top: 4px; right: 4px; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%; background: rgba(0,0,0,.55); color: #fff; font-size: 16px; line-height: 24px; cursor: pointer; }
  @media (max-width: 640px) { #bgmWin { width: 160px; bottom: 120px; left: 10px; } }
  #funBox .egg { margin: 8px 0 0; font-size: 12px; opacity: .6; line-height: 1.6; }
  /* 小剧场：上下黑边、四周压暗、镜头推近 */
  #stage { transition: opacity 1.6s ease, transform 1.5s cubic-bezier(.45,0,.2,1); }
  #theater { position: absolute; inset: 0; pointer-events: none; z-index: 8; }
  #vig { position: absolute; inset: 0; pointer-events: none; z-index: 6; background: radial-gradient(ellipse at 50% 50%, transparent 38%, rgba(8,6,4,.58) 100%); opacity: 0; transition: opacity 1.2s ease; }
  #bubbleLayer { position: absolute; inset: 0; pointer-events: none; z-index: 7; overflow: hidden; }
  #viewer.scene #bubbleLayer { display: none; }
  #theater .lb { position: absolute; left: 0; right: 0; height: 13vh; min-height: 74px; background: #0b0907; display: flex; align-items: center; justify-content: center;
    transition: transform 1s cubic-bezier(.45,0,.2,1); color: #efe4c9; text-align: center; padding: 0 5vw; }
  #theater .lb.t { top: 0; transform: translateY(-101%); flex-direction: column; }
  #theater .lb.b { bottom: 0; transform: translateY(101%); }
  #viewer.theater #theater .lb { transform: none; }
  #viewer.theater #vig { opacity: 1; }
  #theater .lb.t b { font: 600 30px/1.3 "Kaiti SC", "STKaiti", "KaiTi", serif; letter-spacing: .3em; color: #f4d99c; }
  #theater .lb.t small { font-size: 12px; letter-spacing: .3em; opacity: .55; margin-top: 2px; }
  #theater .sub { font: 26px/1.5 "Kaiti SC", "STKaiti", "KaiTi", serif; letter-spacing: .06em; max-width: 1100px; }
  #theater .sub em { font-style: normal; color: #f4d99c; margin-right: .2em; }
  #theater .sub.nar { color: #d9cdb0; font-size: 22px; }
  #theater .nx { position: absolute; right: 22px; bottom: 12px; font-size: 12px; opacity: .45; letter-spacing: .1em; }
  #viewer.theater #ctl, #viewer.theater #tour, #viewer.theater #quiz { opacity: 0 !important; pointer-events: none !important; }
  #viewer.theater #stage.paint { cursor: pointer; }
  .mark.bubble.play { z-index: 4; }
  .mark.bubble.play span { font-size: 19px; border-width: 2px; box-shadow: 0 8px 22px rgba(0,0,0,.4); }
  /* 画中人动起来：把人物那一小块画剪下来叠在原处，脚底不动，只让上身晃 */
  .mark.puppet { position: absolute; overflow: hidden; pointer-events: none; transform: none; transform-origin: 50% 92%; z-index: 1; will-change: transform;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent); -webkit-mask-composite: source-in;
    mask-image: linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent); mask-composite: intersect; }
  .mark.puppet img { position: absolute; max-width: none; }
  .mark.puppet.idle { animation: pbreathe 3.4s ease-in-out infinite; }
  .mark.puppet.talk { animation: pchat .34s ease-in-out infinite alternate; }
  .mark.puppet.nod { animation: pnod .5s ease-in-out 2; }
  .mark.puppet.dbg { outline: 2px solid red; -webkit-mask-image: none; mask-image: none; }
  @keyframes pbreathe { 0%, 100% { transform: none; } 50% { transform: scale(1.01, 1.04); } }
  @keyframes pchat { from { transform: rotate(-2.2deg) scale(1.01, 1.02); } to { transform: translateY(-3%) rotate(2.2deg) scale(1.03, 1.08); } }
  @keyframes pnod { 0%, 100% { transform: none; } 50% { transform: rotate(3deg) scale(1.02, 1.05); } }
  .mark.bubble.play span i { display: block; font: 600 12px/1.2 -apple-system, "PingFang SC", sans-serif; color: #a8803e; letter-spacing: .15em; margin-bottom: 2px; }
  /* 画上的「戏」字印：点我开演 */
  .cue { position: absolute; transform: translate(-50%, calc(-100% - 10px)); pointer-events: auto; cursor: pointer; display: flex; align-items: center; gap: 8px; white-space: nowrap;
    background: rgba(20,15,9,.8); color: #f4e6c4; border: 1px solid rgba(244,217,156,.65); border-radius: 999px; padding: 4px 14px 4px 4px;
    font: 15px/1.2 "Kaiti SC", "STKaiti", "KaiTi", serif; letter-spacing: .05em; box-shadow: 0 6px 18px rgba(0,0,0,.4); animation: bob 1.8s ease-in-out infinite; }
  .cue:hover { border-color: #f4d99c; background: rgba(40,28,14,.9); }
  .cue b { position: relative; flex: none; width: 30px; height: 30px; border-radius: 50%; background: #b0362a; color: #f8eadc; font: 700 16px/30px "Songti SC", "STSong", serif; text-align: center; }
  .cue b::after { content: ""; position: absolute; inset: -3px; border-radius: 50%; border: 2px solid rgba(220,90,70,.9); animation: cuePulse 1.8s ease-out infinite; }
  .cue::after { content: ""; position: absolute; left: 50%; bottom: -6px; margin-left: -5px; border: 5px solid transparent; border-top-color: rgba(244,217,156,.65); border-bottom: 0; }
  .cue small { font: 11px/1 -apple-system, "PingFang SC", sans-serif; opacity: .6; letter-spacing: .1em; }
  @keyframes bob { 50% { transform: translate(-50%, calc(-100% - 17px)); } }
  @keyframes cuePulse { from { transform: scale(1); opacity: 1; } to { transform: scale(1.9); opacity: 0; } }
  #viewer.theater .cue, #viewer.coaching .cue { display: none; }
  #funBox .plays { display: flex; flex-direction: column; gap: 5px; margin: 2px 0 8px; }
  #ctl #funBox .plays button { text-align: left; font: 14px/1.3 "Kaiti SC", "STKaiti", "KaiTi", serif; padding: 6px 10px; border-radius: 4px; }
  #ctl #funBox .plays button em { font-style: normal; color: #d9b876; margin-right: 6px; }
  #funBox h6 { margin: 0 0 6px; font: 600 12px/1.4 -apple-system, "PingFang SC", sans-serif; letter-spacing: .15em; color: #d9b876; }
  #ctl #funBox .again { margin-top: 8px; width: 100%; }
  #ctl #funBtn.new { border-color: #e08a7f; color: #fff; background: rgba(176,54,42,.75); animation: breathe2 2s ease-in-out infinite; }
  @keyframes breathe2 { 50% { box-shadow: 0 0 0 6px rgba(176,54,42,.25); } }
  /* 新手引导 */
  #coach { position: absolute; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; background: rgba(8,6,4,.45); }
  #coach .card2 { width: min(440px, calc(100vw - 32px)); background: #fbf6ea; color: #2a241c; border-radius: 8px; padding: 22px 24px 18px; box-shadow: 0 20px 60px rgba(0,0,0,.5);
    border-top: 4px solid #b0362a; animation: pop .45s cubic-bezier(.2,1.4,.4,1) both; }
  #coach .step { font-size: 12px; letter-spacing: .2em; color: #a8803e; }
  #coach h3 { margin: 4px 0 8px; font: 600 22px/1.4 "Songti SC", "STSong", serif; letter-spacing: .12em; }
  #coach p { margin: 0; font-size: 14px; line-height: 1.8; color: #4a4033; }
  #coach .demo { display: flex; justify-content: center; margin: 14px 0 4px; min-height: 40px; }
  #coach .demo .cue { position: static; transform: none; animation: none; pointer-events: none; }
  #coach .demo .key { display: inline-block; border: 1px solid #cbbd9f; border-radius: 4px; padding: 6px 12px; font-size: 13px; background: #fff; margin: 0 4px; }
  #coach .row2 { display: flex; justify-content: space-between; align-items: center; margin-top: 16px; }
  #coach .dots i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #d8cbb0; margin-right: 6px; }
  #coach .dots i.on { background: #b0362a; }
  #coach button { border: 1px solid #d8cbb0; background: none; border-radius: 999px; padding: 8px 16px; cursor: pointer; font-size: 14px; color: #6b5f4d; }
  #coach button.go { background: #b0362a; border-color: #b0362a; color: #f8eadc; margin-left: 8px; }
  #viewer.coaching .spot { box-shadow: 0 0 0 3px #f4d99c, 0 0 24px 6px rgba(244,217,156,.6) !important; }
  #viewer.coaching #ctl { opacity: 1; }
  #viewer.coaching #ctl > * { pointer-events: none; }
  @media (max-width: 640px) { .cue { font-size: 13px; } .cue small { display: none; } }
  @media (max-width: 640px) { #theater .lb.t b { font-size: 22px; } #theater .sub { font-size: 18px; } #theater .sub.nar { font-size: 16px; } #theater .nx { display: none; } }
  @media (max-width: 640px) { #quiz { left: 10px; right: 10px; width: auto; bottom: auto; top: 104px; } #funBox { right: 10px; left: 10px; width: auto; top: 104px; }
    .mark.bubble span { font-size: 14px; max-width: 180px; } #danmaku .dm { font-size: 18px; } #danmaku .dm.emp { font-size: 22px; } }
</style>`);

// ---------- 结构：天气画布、夜色、弹幕层、过场画布、问答卡、趣味面板 ----------
stageEl.insertAdjacentHTML('afterend', `<canvas id="fx"></canvas><div class="nightL" id="nightDark"></div><div class="nightL" id="nightMoon"></div><div id="vig"></div><div id="bubbleLayer"></div><div id="danmaku"></div>`);
viewerEl.insertAdjacentHTML('beforeend', `<div id="theater"><div class="lb t"><b></b><small></small></div><div class="lb b"><div class="sub"></div><span class="nx">点击画面继续 · Esc 跳过</span></div></div><div id="quiz" class="pt-only" role="dialog" aria-label="画中问答"></div><canvas id="veil"></canvas>`);
const $ = id => document.getElementById(id);
const fx = $('fx'), fctx = fx.getContext('2d'), veil = $('veil'), vctx = veil.getContext('2d');
const tr = document.querySelector('#ctl .tr');
tr.insertAdjacentHTML('afterbegin', `<button id="funBtn" class="pt-only" title="趣味：画中人说话、天气、古琴声、问答">✦ 趣味</button><button id="sndBtn" class="pt-only" title="声音开关"></button>`);
document.getElementById('ctl').insertAdjacentHTML('beforeend', `<div id="funBox" class="pt-only" hidden></div>`);
const funBox = $('funBox');
function renderFun() {
  const tog = (k, label) => `<div class="r"><span>${label}</span><div class="chips"><button data-k="${k}" data-v="1" class="${S[k] ? 'on' : ''}">开</button><button data-k="${k}" data-v="0" class="${S[k] ? '' : 'on'}">关</button></div></div>`;
  const chips = (k, label, opts) => `<div class="r"><span>${label}</span><div class="chips">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}" class="${S[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  const plays = isPaint() && G.play ? playOrder().map(([i], k) => `<button data-play="${i}"><em>第${NUM[k] || k + 1}折</em>${esc(G.play[i].title)}</button>`).join('') : '';
  funBox.innerHTML = (plays ? `<h6>本卷小剧场 · 点一折直接开演</h6><div class="plays">${plays}</div>` : '') + tog('play', '画中小剧场') + tog('talk', '画中人随口一句') + chips('weather', '天气', [['auto', '随季节'], ['snow', '雪'], ['petal', '花'], ['rain', '雨'], ['firefly', '萤'], ['leaf', '叶'], ['none', '无']])
    + chips('night', '夜色', [['auto', '随时辰'], ['day', '白天'], ['night', '月夜']]) + tog('sound', '声音') + tog('voice', '人物配音') + bgmRow() + tog('quiz', '画中问答')
    + `<button class="again" data-coach="1">重看新手引导</button><p class="egg">听说全屏看画久了，会有贵客来访……等不及的话，在键盘上敲 yulan，或者连点三下底部的画名。</p>`;
}
function bgmRow() {
  const playing = bgm.url && !bgmEl.paused;
  const btns = bgm.url
    ? `<button data-bgm="toggle" class="${playing ? 'on' : ''}">${playing ? '❚❚ 暂停' : '▶ 播放'}</button>${bgm.video ? `<button data-bgm="show" class="${bgm.show ? 'on' : ''}">画面</button>` : ''}<button data-bgm="pick">换一首</button><button data-bgm="clear">移除</button>`
    : `<button data-bgm="pick">♪ 选一首</button>`;
  return `<div class="r bgm"><span>自带 BGM</span><div class="chips">${btns}</div></div>`
    + (bgm.url ? `<div class="bgmInfo"><b title="${esc(bgm.name)}">♪ ${esc(bgm.name)}</b><input type="range" min="0" max="100" value="${Math.round(bgm.vol * 100)}" data-bgmvol aria-label="BGM 音量"></div>`
      : `<p class="bgmTip">从你自己的手机或电脑里选一首歌或一段视频，边看画边听。只在这台设备上播放，不会上传；人物配音时会自动调小。</p>`);
}
funBox.addEventListener('input', e => {
  if (!e.target.matches('[data-bgmvol]')) return;
  bgm.vol = e.target.value / 100; localStorage.setItem('qj-bgm-vol', bgm.vol); bgmLevel();
});
funBox.addEventListener('click', e => {
  const bb = e.target.closest('button[data-bgm]');
  if (bb) {
    const a = bb.dataset.bgm;
    if (a === 'pick') bgmPick.click();
    else if (a === 'clear') { bgmSet(null); bgmStore(null); }
    else if (a === 'show') { bgm.show = !bgm.show; localStorage.setItem('qj-bgm-show', bgm.show ? '1' : '0'); bgmWinShow(); }
    else if (bgmEl.paused) { bgm.on = true; localStorage.setItem('qj-bgm-on', '1'); if (!S.sound) { S.sound = true; save(); renderSnd(); } bgmPlay(); }
    else { bgm.on = false; localStorage.setItem('qj-bgm-on', '0'); bgmPause(); }
    renderFun(); return;
  }
  const pb = e.target.closest('button[data-play]'); if (pb) { closeFun(); startPlay(+pb.dataset.play); return; }
  if (e.target.closest('button[data-coach]')) { closeFun(); showCoach(); return; }
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const k = b.dataset.k, v = b.dataset.v; S[k] = (k === 'weather' || k === 'night') ? v : v === '1'; save(); renderFun();
  if (k === 'sound') renderSnd();
  if ((k === 'sound' || k === 'voice') && !S[k]) stopSpeech();
  if (k === 'sound') S.sound ? bgmPlay() : bgmPause();
  if (k === 'sound' && S.sound) { ensureAudio(); pluck(NOTES[5], .3); setTimeout(() => pluck(NOTES[7], .25), 180); }
  if (k === 'weather') resetWeather(); if (k === 'night') applyNight(); if (k === 'talk' && !S.talk) clearBubbles(); if (k === 'quiz' && !S.quiz) hideQuiz();
});
const sndBtn = $('sndBtn');
function renderSnd() { sndBtn.textContent = S.sound ? '声音 · 开' : '声音 · 关'; sndBtn.classList.toggle('on', S.sound); }
sndBtn.addEventListener('click', () => { S.sound = !S.sound; save(); renderSnd(); if (!S.sound) { stopSpeech(); bgmPause(); } else bgmPlay(); if (!funBox.hidden) renderFun(); if (S.sound) arpeggio([5, 7, 9], .14, .26); });
renderSnd();
// 浏览器要求先有一次点击/按键才能出声：第一次交互时把音频打开
const unlock = () => { if (S.sound) { ensureAudio(); unlockVoice(); bgmPlay(); } removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); };
addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);
function closeFun() { funBox.hidden = true; $('funBtn').classList.remove('on'); }
$('funBtn').addEventListener('click', () => { funBox.hidden = !funBox.hidden; $('funBtn').classList.toggle('on', !funBox.hidden);
  if (!funBox.hidden) { renderFun(); $('funBtn').classList.remove('new'); localStorage.setItem('qj-fun-seen', '1'); } });
if (!localStorage.getItem('qj-fun-seen')) $('funBtn').classList.add('new');

// ---------- 古琴声：Karplus-Strong 拨弦合成，五声音阶 ----------
const NOTES = [146.83, 164.81, 185.0, 220.0, 246.94, 293.66, 329.63, 369.99, 440.0, 493.88, 587.33];   // D 宫调：宫商角徵羽 × 两个八度
let ac = null, master = null; const bufs = new Map();
function ensureAudio() {
  if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ac = new C(); master = ac.createGain(); master.gain.value = .8;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; master.connect(lp); lp.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function ksBuf(f) {
  if (bufs.has(f)) return bufs.get(f);
  const sr = ac.sampleRate, n = Math.floor(sr * 3.4), N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N), out = new Float32Array(n);
  for (let i = 0; i < N; i++) ring[i] = (Math.random() * 2 - 1) * (.5 + .5 * Math.sin(Math.PI * i / N));
  const decay = Math.pow(0.08, 1 / (f * 2.6));
  for (let i = 0, k = 0; i < n; i++) { const a = ring[k], b = ring[(k + 1) % N]; out[i] = a; ring[k] = decay * (.5 * a + .5 * b); k = (k + 1) % N; }
  for (let i = 0; i < 64; i++) out[i] *= i / 64;
  const buf = ac.createBuffer(1, n, sr); buf.copyToChannel(out, 0); bufs.set(f, buf); return buf;
}
function pluck(f, vol = .22, delay = 0) {
  if (!S.sound || !ensureAudio()) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = ksBuf(f); g.gain.value = vol; s.connect(g); g.connect(master); s.start(ac.currentTime + delay);
}
function thud(vol = .5) {     // 盖章：一声闷响
  if (!S.sound || !ensureAudio()) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + .18);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.connect(g); g.connect(master); o.start(t); o.stop(t + .3);
}
// ---------- 人物配音：台词提前录好放在 audio/<画>/<第几折>-<第几句>.mp3 ----------
// 录音用 tools/gen_voice.py 生成：角色轮流用「萌萌的少年音」和「低沉憨厚的大块头音」，旁白用温和女声
const AUDIO_V = 2;   // 重新录音后加一，避免浏览器用旧录音
const voiceEl = new Audio(); voiceEl.preload = 'auto';
let voiceDone = null;
voiceEl.addEventListener('ended', () => { const f = voiceDone; voiceDone = null; f?.(); });
voiceEl.addEventListener('error', () => { const f = voiceDone; voiceDone = null; f?.(); });
function stopSpeech() { voiceDone = null; voiceEl.pause(); }
// 手机浏览器要求在点击里先播一次，之后才能自动播：第一次交互时静音播一下解锁
function unlockVoice() { voiceEl.muted = true; voiceEl.src = 'audio/hangong/0-0.mp3'; voiceEl.play().then(() => { if (voiceEl.muted) { voiceEl.pause(); voiceEl.muted = false; } }, () => { voiceEl.muted = false; }); }
function speakLine(i, k, onend) {
  if (!S.sound || !S.voice) return false;
  stopSpeech(); voiceEl.muted = false; voiceEl.src = `audio/${P.id}/${i}-${k}.mp3?v=${AUDIO_V}`; voiceDone = onend;
  voiceEl.play().catch(() => { if (voiceDone === onend) { voiceDone = null; onend(); } });
  return true;
}

// ---------- 自带 BGM：从自己的手机/电脑里选一首歌当背景音乐 ----------
// 歌只在这台设备上播放，不上传；存进本机 IndexedDB，下次打开自动带上。网站本身不放任何歌曲。
// 人物配音时 BGM 自动压低，说完再恢复；「声音」关掉时 BGM 也停。
// 选的是视频（比如 mp4）时，左下角开一个小窗放画面：点画面放大/缩小，× 只收起画面、音乐照放
document.body.insertAdjacentHTML('beforeend', `<div id="bgmWin" hidden><video playsinline loop preload="auto"></video><button class="x" title="收起画面（音乐继续）">×</button></div>`);
const bgmWin = $('bgmWin'), bgmEl = bgmWin.querySelector('video');
const bgm = { name: '', url: '', vol: +(localStorage.getItem('qj-bgm-vol') || .5), on: localStorage.getItem('qj-bgm-on') !== '0', show: localStorage.getItem('qj-bgm-show') !== '0', video: false, duck: false, fade: 0 };
function bgmLevel() {
  const target = bgm.duck ? bgm.vol * .2 : bgm.vol; cancelAnimationFrame(bgm.fade);
  const step = () => { const d = target - bgmEl.volume; if (Math.abs(d) < .01) { bgmEl.volume = target; return; } bgmEl.volume = Math.max(0, Math.min(1, bgmEl.volume + d * .15)); bgm.fade = requestAnimationFrame(step); };
  step();
}
function bgmPlay() { if (!bgm.url || !bgm.on || !S.sound) return; bgmLevel(); bgmEl.play().catch(() => {}); }
function bgmPause() { bgmEl.pause(); }
const bgmDB = () => new Promise((ok, no) => { const r = indexedDB.open('qj-bgm', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function bgmStore(v) {
  try { const db = await bgmDB(); await new Promise((ok, no) => { const t = db.transaction('f', 'readwrite'); v ? t.objectStore('f').put(v, 'cur') : t.objectStore('f').delete('cur'); t.oncomplete = ok; t.onerror = () => no(t.error); }); db.close(); } catch (e) { /* 隐私模式等存不了就只本次有效 */ }
}
function bgmSet(blob, name) {
  if (bgm.url) URL.revokeObjectURL(bgm.url);
  bgm.url = blob ? URL.createObjectURL(blob) : ''; bgm.name = blob ? name : '';
  bgm.video = false; bgmWinShow();
  if (bgm.url) { bgmEl.src = bgm.url; } else { bgmEl.pause(); bgmEl.removeAttribute('src'); bgmEl.load(); }
  if (!funBox.hidden) renderFun();
}
(async () => { try { const db = await bgmDB(); const v = await new Promise(ok => { const r = db.transaction('f').objectStore('f').get('cur'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); db.close(); if (v?.blob) bgmSet(v.blob, v.name); } catch (e) {} })();
const bgmPick = document.createElement('input'); bgmPick.type = 'file'; bgmPick.accept = 'audio/*,video/mp4,.mp3,.m4a,.mp4,.aac,.wav,.ogg,.flac'; bgmPick.hidden = true; document.body.appendChild(bgmPick);
bgmPick.addEventListener('change', () => {
  const f = bgmPick.files[0]; bgmPick.value = ''; if (!f) return;
  bgmSet(f, f.name.replace(/\.[^.]+$/, '')); bgmStore({ blob: f, name: bgm.name });
  bgm.on = true; localStorage.setItem('qj-bgm-on', '1');
  if (!S.sound) { S.sound = true; save(); renderSnd(); }
  bgmPlay(); if (!funBox.hidden) renderFun();
});
voiceEl.addEventListener('playing', () => { if (!voiceEl.muted) { bgm.duck = true; bgmLevel(); } });
for (const ev of ['pause', 'ended', 'error']) voiceEl.addEventListener(ev, () => { if (bgm.duck) { bgm.duck = false; bgmLevel(); } });
function bgmWinShow() { bgmWin.hidden = !(bgm.url && bgm.video && bgm.show && !bgmEl.paused); }
bgmEl.addEventListener('loadedmetadata', () => { bgm.video = bgmEl.videoWidth > 0; bgmWinShow(); if (!funBox.hidden) renderFun(); });
bgmEl.addEventListener('play', () => { bgmWinShow(); if (!funBox.hidden) renderFun(); });
bgmEl.addEventListener('pause', () => { bgmWinShow(); if (!funBox.hidden) renderFun(); });
bgmWin.addEventListener('pointerdown', e => e.stopPropagation());
bgmWin.addEventListener('click', e => {
  if (e.target.closest('.x')) { bgm.show = false; localStorage.setItem('qj-bgm-show', '0'); bgmWinShow(); if (!funBox.hidden) renderFun(); return; }
  bgmWin.classList.toggle('big');
});

// 剧中人每说一句，气泡冒出来时轻轻「叮」一声：像风铃，正弦基音加两个不协和的泛音，余音长、音量小；说话过程中不出声
function chime(f, vol = .09) {
  if (!S.sound || !ensureAudio()) return;
  const t = ac.currentTime, out = ac.createGain(); out.gain.value = vol; out.connect(master);
  [[1, 1, 2.2], [2.76, .35, 1.1], [5.4, .12, .6]].forEach(([m, a, d]) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f * m;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .05);
  });
}
const arpeggio = (ids, gap = .16, vol = .22) => ids.forEach((i, k) => pluck(NOTES[i], vol, k * gap));

// ---------- 画中人对白 ----------
let talkSt = [], nextSay = 0;
const bubbles = new Set();
function bubble(x, y, text, ms = 4800, cls = '') {
  const el = document.createElement('div'); el.className = 'mark bubble ' + cls + (y < 0.24 ? ' below' : '');
  el.innerHTML = `<span>${esc(text)}</span>`; addBubble(el, x, y);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); bubbles.delete(el); }, 380); }, ms);
}
const layer = $('bubbleLayer');
// 气泡不放在画卷里，而是放在压暗层和夜色之上的独立图层，每帧按画卷位置和镜头缩放对位，保证始终醒目
function addBubble(el, x, y) { el._x = x; el._y = y; layer.appendChild(el); bubbles.add(el); placeBubbles(); }
function placeBubbles() {
  if ((!bubbles.size && !cues.size) || !isPaint()) return;
  const cs = getComputedStyle(stageEl), tf = cs.transform, H = P.orient === 'h';
  let m = null;
  if (tf && tf !== 'none') {   // 计算出来的 transform 不含 transform-origin，要自己补上：先移到原点，缩放，再移回去
    const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
    m = new DOMMatrix().translate(ox, oy).multiply(new DOMMatrix(tf)).translate(-ox, -oy);
  }
  for (const el of [...bubbles, ...cues.values()]) {
    const p = toPx(el._x, el._y); let x = H ? p.a - pos : p.c, y = H ? p.c : p.a - pos;
    if (m) ({ x, y } = m.transformPoint(new DOMPoint(x, y)));
    const hw = (el.offsetWidth || 0) / 2 + 8; if (hw > 8) x = Math.max(hw, Math.min(innerWidth - hw, x));   // 别让气泡和「戏」字印出屏
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
}
function clearBubbles() { for (const b of bubbles) b.remove(); bubbles.clear(); }
function say(i) {
  const sp = G.talk[i], st = talkSt[i]; const line = sp[2][st.line++ % sp[2].length];
  bubble(sp[0], sp[1], line, 6000); pluck(pick(NOTES.slice(5)), .12);
}
function talkTick(now) {
  if (!S.talk || !G.talk || now < nextSay || play) return;
  let live = 0; for (const b of bubbles) if (!b.classList.contains('out')) live++;
  if (live >= 3) return;
  // 画面里的人物轮流说话：每人说完歇 10 秒再说下一句，挑歇得最久的那个
  let best = -1, bestT = Infinity;
  G.talk.forEach((sp, i) => {
    const st = talkSt[i] || (talkSt[i] = { at: 0, line: 0 });
    const rel = (toPx(sp[0], sp[1]).a - pos) / viewLen;
    if (rel > 0.12 && rel < 0.88 && now - st.at > 10000 && st.at < bestT) { bestT = st.at; best = i; }
  });
  if (best < 0) return;
  talkSt[best].at = now; nextSay = now + 2600; say(best);
}

// ---------- 点画：点到人物就让他说话；点别处泛起墨晕，弹一个音 ----------
FUN.tap = (x, y) => {
  if (!isPaint()) return;
  if (play) return nextLine();
  const H = P.orient === 'h', a = pos + (H ? x : y), c = H ? y : x;
  if (S.play && G.play) {
    const hit = G.play.findIndex(pl => Object.values(pl.cast).some(([cx, cy]) => { const p = toPx(cx, cy); return Math.hypot(p.a - a, p.c - c) < crossLen * 0.07; }));
    if (hit >= 0) return startPlay(hit);
  }
  if (S.talk && G.talk) {
    let best = -1, bd = crossLen * 0.1;
    G.talk.forEach((sp, i) => { const p = toPx(sp[0], sp[1]), d = Math.hypot(p.a - a, p.c - c); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) { talkSt[best] ||= { at: 0, line: 0 }; talkSt[best].at = performance.now(); say(best); return; }
  }
  const m = document.createElement('div'); m.className = 'mark ripple'; strip.appendChild(m);
  m.style.left = (H ? a : c) + 'px'; m.style.top = (H ? c : a) + 'px'; setTimeout(() => m.remove(), 1700);
  const k = Math.round((1 - c / crossLen) * (NOTES.length - 1)); pluck(NOTES[Math.max(0, Math.min(NOTES.length - 1, k))], .26);
};


// ---------- 画中小剧场 ----------
const theater = $('theater'), ttl = theater.querySelector('.lb.t b'), ttlSub = theater.querySelector('.lb.t small'), sub = theater.querySelector('.sub');
const NUM = '一二三四五六七八九十';
let play = null, played = new Set();
const castBox = pl => {   // 角色站位的包围盒（像素，a 沿卷动方向，c 沿另一边）
  const ps = Object.values(pl.cast).map(([x, y]) => toPx(x, y));
  const a0 = Math.min(...ps.map(p => p.a)), a1 = Math.max(...ps.map(p => p.a)), c0 = Math.min(...ps.map(p => p.c)), c1 = Math.max(...ps.map(p => p.c));
  return { a0, a1, c0, c1, a: (a0 + a1) / 2, c: (c0 + c1) / 2 };
};
const playOrder = () => G.play.map((p, k) => [k, castBox(p).a]).sort((x, y) => P.orient === 'h' && dirSign < 0 ? y[1] - x[1] : x[1] - y[1]);
FUN.busy = () => !!play || coachOpen;
// 主脚本自动卷动时报告画面中线从 c0 移到 c1：剧场的中心被越过就开演
FUN.cross = (c0, c1) => {
  if (!S.play || !G.play || play) return;
  G.play.forEach((pl, i) => { if (played.has(i)) return; const a = castBox(pl).a; if ((a - c0) * (a - c1) < 0) startPlay(i); });
};
// 让剧中人动起来：从已经加载的瓦片里剪出人物那一小块，叠在原位做动画
// 剧本里 fig: { 角色: [x0, y0, x1, y1] } 是人物在原图上的框（比例坐标）；没有框的角色（山、水、旁白）不动
function makePuppet(box) {
  const p0 = toPx(box[0], box[1]), p1 = toPx(box[2], box[3]), H = P.orient === 'h';
  let L = Math.min(H ? p0.a : p0.c, H ? p1.a : p1.c), T = Math.min(H ? p0.c : p0.a, H ? p1.c : p1.a);
  let w = Math.abs((H ? p1.a - p0.a : p1.c - p0.c)), h = Math.abs((H ? p1.c - p0.c : p1.a - p0.a));
  const px = w * .18, py = h * .1; L -= px; T -= py; w += px * 2; h += py * 2;   // 四周留点边，给羽化用
  const el = document.createElement('div'); el.className = 'mark puppet idle';
  Object.assign(el.style, { left: L + 'px', top: T + 'px', width: w + 'px', height: h + 'px', animationDelay: -Math.random() * 3 + 's' });
  let n = 0;
  for (const img of strip.querySelectorAll(':scope > img')) {
    const il = img.offsetLeft, it = img.offsetTop, iw = img.offsetWidth, ih = img.offsetHeight;
    if (!iw || il > L + w || il + iw < L || it > T + h || it + ih < T) continue;
    const c = new Image(); c.src = img.src; Object.assign(c.style, { left: il - L + 'px', top: it - T + 'px', width: iw + 'px', height: ih + 'px' }); el.appendChild(c); n++;
  }
  if (!n) return null;
  if (FUN.debugPuppet) el.classList.add('dbg');
  strip.appendChild(el); return el;
}
function ensurePuppets(run) {
  if (run.pups) return;
  run.pups = {};
  for (const [name, box] of Object.entries(run.pl.fig || {})) { const el = makePuppet(box); if (el) run.pups[name] = el; }
}
function puppetSpeak(run, who) {
  ensurePuppets(run);
  for (const [name, el] of Object.entries(run.pups)) { el.classList.remove('talk', 'nod'); el.classList.add('idle'); if (name === who) { el.classList.remove('idle'); el.classList.add('talk'); } }
}
function puppetQuiet(run, who) { const el = run.pups?.[who]; if (el) { el.classList.remove('talk'); el.classList.add('nod'); } }
function clearPuppets(run) { if (run?.pups) for (const el of Object.values(run.pups)) el.remove(); }

function startPlay(i) {
  if (play || !isPaint()) return;
  const pl = G.play[i], box = castBox(pl), run = { i, pl, k: -1, timer: 0, typing: 0, bub: null, box };
  play = run; played.add(i); clearBubbles(); clearCues();
  const order = playOrder().findIndex(([k]) => k === i);
  ttl.textContent = `第${NUM[order] || order + 1}折 · ${pl.title}`; ttlSub.textContent = P.title; sub.textContent = ''; sub.className = 'sub';
  viewerEl.classList.add('theater'); poke();
  glide = Math.max(0, Math.min(maxPos, box.a - viewLen / 2)); vel = 0;
  arpeggio([0, 3, 5, 7], .16, .22);
  run.timer = setTimeout(() => {
    if (play !== run) return;
    // 镜头推近：让所有角色都留在画面里，最多放大 1.45 倍
    if (glide != null) { pos = glide; glide = null; }
    const spanA = box.a1 - box.a0 + 360, spanC = box.c1 - box.c0 + 300, z = Math.max(1, Math.min(1.45, viewLen * .86 / spanA, crossLen * .62 / spanC));
    const H = P.orient === 'h', sa = box.a - pos, sx = H ? sa : box.c, sy = H ? box.c : sa;
    stageEl.style.transformOrigin = `${sx}px ${sy}px`; stageEl.style.transform = `scale(${z})`;
    run.timer = setTimeout(() => nextLine(), 1300);
  }, 1100);
}
function nextLine() {
  const run = play; if (!run) return;
  if (run.typing) { clearInterval(run.typing); run.typing = 0; run.fill(); puppetQuiet(run, run.pl.lines[run.k][0]); return; }   // 正在打字：先一次显示完
  clearTimeout(run.timer);
  if (run.bub) { const b = run.bub; b.classList.add('out'); setTimeout(() => { b.remove(); bubbles.delete(b); }, 380); run.bub = null; }
  run.k++;
  if (run.k >= run.pl.lines.length) return endPlay();
  const [who, text] = run.pl.lines[run.k], pos2 = run.pl.cast[who];
  const nar = !pos2, label = who === '旁白' ? '' : `<em>${esc(who)}：</em>`;
  sub.className = 'sub' + (nar ? ' nar' : ''); sub.innerHTML = label + '<span></span>'; const sp = sub.querySelector('span');
  let bodyEl = null;
  if (pos2) {
    const el = document.createElement('div'); el.className = 'mark bubble play' + (pos2[1] < 0.3 ? ' below' : '');
    el.innerHTML = `<span><i>${esc(who)}</i><b style="font-weight:400"></b></span>`; addBubble(el, pos2[0], pos2[1]); run.bub = el; bodyEl = el.querySelector('b');
  }
  // 每句台词开头只轻轻拨两个音（不再逐字出声）：每个角色一个音区，低音、慢，听着舒缓
  // 说话时每隔至少 0.32 秒「嘟」一声，在本角色的音区里缓缓走；旁白不出声
  const names = Object.keys(run.pl.cast);
  const k = run.k, spoken = speakLine(run.i, k, () => {   // 念完再停一下进下一句
    if (play === run && run.k === k) { clearTimeout(run.timer); run.timer = setTimeout(nextLine, 900); }
  });
  if (!spoken && who !== '旁白') chime(NOTES[[7, 6, 8, 5, 9][Math.max(0, names.indexOf(who)) % 5]]);
  puppetSpeak(run, who);
  let n = 0; const chars = [...text];
  run.fill = () => { sp.textContent = text; if (bodyEl) bodyEl.textContent = text; };
  run.typing = setInterval(() => { n++; const t = chars.slice(0, n).join('');
    sp.textContent = t; if (bodyEl) bodyEl.textContent = t;
    if (n >= chars.length) { clearInterval(run.typing); run.typing = 0; puppetQuiet(run, who); } }, 75);
  run.timer = setTimeout(nextLine, (spoken ? 6000 : 1500) + chars.length * 75 + chars.length * 90);   // 配音时这是兜底：正常靠念完触发
}
function endPlay(instant) {
  const run = play; if (!run) return;
  clearTimeout(run.timer); clearInterval(run.typing); play = null; stopSpeech();
  if (run.bub) { run.bub.remove(); bubbles.delete(run.bub); }
  clearPuppets(run);
  stageEl.style.transform = ''; viewerEl.classList.remove('theater');
  if (instant) { stageEl.style.transformOrigin = ''; }
  dwell = 0; idleT2 = 0;
  if (!instant) { arpeggio([7, 5, 3, 0], .14, .16); if (!localStorage.getItem('qj-coach')) setTimeout(showCoach, 1200); }
}
// ---------- 画上的「戏」字印：标出画面里有小剧场的地方，点它开演 ----------
const cues = new Map();
function clearCues() { for (const c of cues.values()) c.remove(); cues.clear(); }
function cueTick() {
  if (!S.play || !G.play || play) return clearCues();
  const order = playOrder().map(([k]) => k);
  G.play.forEach((pl, i) => {
    const b = castBox(pl), rel = (b.a - pos) / viewLen, inView = rel > 0.08 && rel < 0.92;
    let el = cues.get(i);
    if (!inView) { if (el) { el.remove(); cues.delete(i); } return; }
    if (el) return;
    el = document.createElement('div'); el.className = 'cue';
    const k = order.indexOf(i);
    el.innerHTML = `<b>戏</b><span>点我开演 · 第${NUM[k] || k + 1}折「${esc(pl.title)}」</span>`;
    const top = Object.values(pl.cast).reduce((m, v) => v[1] < m[1] ? v : m);
    el._x = Object.values(pl.cast).reduce((t, v) => t + v[0], 0) / Object.keys(pl.cast).length; el._y = Math.max(0.1, top[1] - 0.11);
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => { e.stopPropagation(); startPlay(i); });
    layer.appendChild(el); cues.set(i, el);
  });
}
FUN.play = i => startPlay(i);
FUN.next = () => coachOpen ? null : nextLine();
FUN.rewind = () => { played = new Set(); };   // 画卷回到开头，小剧场可以再演一遍
FUN.skip = () => coachOpen ? closeCoach() : endPlay();

// ---------- 天气与夜色 ----------
let W = 0, H = 0, dpr = 1, parts = [], wNow = null;
function sizeFx() {
  dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight;
  for (const c of [fx, veil]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  resetWeather();
}
addEventListener('resize', sizeFx);
const isNight = () => S.night === 'night' || (S.night === 'auto' && (() => { const h = new Date().getHours(); return h >= 19 || h < 6; })());
function weatherKind() {
  if (S.weather !== 'auto') return S.weather;
  const m = new Date().getMonth() + 1;
  if (m === 12 || m <= 2) return 'snow'; if (m <= 5) return 'petal'; if (m <= 8) return isNight() ? 'firefly' : 'none'; return 'leaf';
}
function applyNight() { viewerEl.classList.toggle('night', isPaint() && isNight()); }
function resetWeather() { wNow = null; parts = []; }
function spawn(k, init) {
  const p = { x: rnd(-40, W + 40), y: init ? rnd(-H * .1, H) : rnd(-60, -10), ph: rnd(0, 6.28) };
  if (k === 'snow') Object.assign(p, { r: rnd(1, 3.4), vy: rnd(18, 52), vx: rnd(-8, 4) });
  else if (k === 'petal') Object.assign(p, { r: rnd(3.5, 6.5), vy: rnd(22, 46), vx: rnd(-34, -12), rot: rnd(0, 6.28), vr: rnd(-2, 2), hue: rnd(335, 360) });
  else if (k === 'leaf') Object.assign(p, { r: rnd(5, 9), vy: rnd(28, 55), vx: rnd(-30, 10), rot: rnd(0, 6.28), vr: rnd(-3, 3), hue: rnd(18, 42) });
  else if (k === 'rain') Object.assign(p, { vy: rnd(620, 860), vx: -120, len: rnd(10, 20) });
  else if (k === 'firefly') Object.assign(p, { y: rnd(H * .35, H * .95), vx: rnd(-14, 14), vy: rnd(-10, 10) });
  return p;
}
const COUNT = { snow: 110, petal: 42, leaf: 26, rain: 150, firefly: 34, none: 0 };
function weather(dt, t) {
  const k = weatherKind();
  if (k !== wNow) { wNow = k; const n = Math.round(COUNT[k] * Math.min(1.6, Math.max(.4, W * H / (1440 * 900)))); parts = Array.from({ length: n }, () => spawn(k, true)); }
  const c = fctx;
  for (const p of parts) {
    if (k === 'firefly') {
      p.vx += rnd(-30, 30) * dt; p.vy += rnd(-30, 30) * dt; p.vx *= .98; p.vy *= .98; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.x < -20) p.x = W + 20; if (p.x > W + 20) p.x = -20; if (p.y < H * .25) p.vy += 8 * dt * 10; if (p.y > H) p.vy -= 8 * dt * 10;
      const a = .45 + .55 * Math.max(0, Math.sin(t * 1.7 + p.ph));
      c.fillStyle = `rgba(210,255,120,${.13 * a})`; c.beginPath(); c.arc(p.x, p.y, 9, 0, 6.29); c.fill();
      c.fillStyle = `rgba(240,255,170,${.95 * a})`; c.beginPath(); c.arc(p.x, p.y, 1.8, 0, 6.29); c.fill();
      continue;
    }
    p.x += (p.vx + (k === 'rain' ? 0 : Math.sin(t * .9 + p.ph) * (k === 'snow' ? 10 : 26))) * dt; p.y += p.vy * dt;
    if (p.y > H + 30 || p.x < -60 || p.x > W + 60) Object.assign(p, spawn(k, false));
    if (k === 'snow') { c.fillStyle = 'rgba(255,255,255,.86)'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.29); c.fill(); }
    else if (k === 'rain') { c.strokeStyle = 'rgba(215,225,240,.38)'; c.lineWidth = 1; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + p.vx / p.vy * p.len, p.y + p.len); c.stroke(); }
    else {
      p.rot += p.vr * dt; const flip = Math.cos(t * 2.2 + p.ph);
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.scale(1, .35 + .65 * Math.abs(flip));
      c.fillStyle = k === 'petal' ? `hsla(${p.hue},75%,88%,.92)` : `hsla(${p.hue},62%,${flip > 0 ? 46 : 38}%,.9)`;
      c.beginPath(); c.ellipse(0, 0, p.r, p.r * (k === 'petal' ? .62 : .45), 0, 0, 6.29); c.fill(); c.restore();
    }
  }
}

// ---------- 雁群：每隔一阵从天上飞过 ----------
let flock = null, nextFlock = 0;
function geese(dt, t) {
  if (!flock) { if (t < nextFlock) return;
    const n = 5 + Math.floor(Math.random() * 5), y0 = rnd(.07, .26) * H, ltr = Math.random() < .3, s = rnd(.8, 1.25);
    flock = { x: ltr ? -60 : W + 60, y: y0, v: (ltr ? 1 : -1) * rnd(62, 90), s, birds: Array.from({ length: n }, (_, i) => { const r = Math.ceil(i / 2), sd = i % 2 ? 1 : -1;
      return { dx: (ltr ? -1 : 1) * r * 24 * s, dy: sd * r * 13 * s + rnd(-3, 3), ph: rnd(0, 6.28) }; }) };
    if (S.sound) arpeggio([3, 5], .5, .08);
  }
  const f = flock; f.x += f.v * dt; f.y += Math.sin(t * .5) * 4 * dt;
  const c = fctx; c.strokeStyle = 'rgba(28,22,16,.82)'; c.lineCap = 'round';
  for (const b of f.birds) {
    const x = f.x + b.dx, y = f.y + b.dy, w = 9 * f.s, a = Math.sin(t * 6.5 + b.ph) * .55, dir = Math.sign(f.v);
    c.lineWidth = 1.7 * f.s; c.beginPath();
    c.moveTo(x - w, y - Math.sin(a) * w * .9 - 1); c.quadraticCurveTo(x - w * .4, y - Math.sin(a) * w * .3 - 2, x, y);
    c.quadraticCurveTo(x + w * .4, y - Math.sin(a) * w * .3 - 2, x + w, y - Math.sin(a) * w * .9 - 1); c.stroke();
    c.lineWidth = 2.4 * f.s; c.beginPath(); c.moveTo(x - dir * 2.5 * f.s, y + .5); c.lineTo(x + dir * 3.5 * f.s, y); c.stroke();
  }
  const lastX = f.x + Math.max(...f.birds.map(b => Math.abs(b.dx))) * -Math.sign(f.v);
  if ((f.v < 0 && lastX < -80) || (f.v > 0 && lastX > W + 80)) { flock = null; nextFlock = t + rnd(35, 75); }
}

// ---------- 画中问答 ----------
const quizEl = $('quiz'); let quizT = 0, quizShown = false, quizTimer = 0; const asked = new Set();
const qStats = () => safeJSON(localStorage.getItem('qj-quiz'));
function hideQuiz() { quizEl.classList.remove('show'); clearTimeout(quizTimer); }
function showQuiz() {
  const pool = G.quiz.map((q, i) => i).filter(i => !asked.has(P.id + i)); if (!pool.length) return;
  const i = pick(pool), [qq, opts, ok, ex] = G.quiz[i]; asked.add(P.id + i); quizShown = true;
  quizEl.innerHTML = `<h5><span>画中问答</span><span>${esc(P.title)}</span></h5><p>${esc(qq)}</p>${opts.map((o, k) => `<button data-k="${k}">${'甲乙丙丁'[k]}　${esc(o)}</button>`).join('')}<div class="ex" hidden></div>`;
  quizEl.classList.add('show'); pluck(NOTES[8], .15);
  const reveal = (picked) => {
    quizEl.querySelectorAll('button').forEach((b, k) => { b.disabled = true; if (k === ok) b.classList.add('ok'); else if (k === picked) b.classList.add('bad'); });
    const exEl = quizEl.querySelector('.ex'); exEl.hidden = false;
    exEl.textContent = (picked == null ? '时间到。' : picked === ok ? '答对了！' : '差一点。') + ex;
    if (picked != null) { const st = qStats(); st.total = (st.total || 0) + 1; if (picked === ok) st.right = (st.right || 0) + 1; localStorage.setItem('qj-quiz', JSON.stringify(st)); }
    if (picked === ok) arpeggio([5, 7, 9, 10], .1, .22); else if (picked != null) thud(.3);
    clearTimeout(quizTimer); quizTimer = setTimeout(hideQuiz, 9000);
  };
  quizEl.querySelectorAll('button').forEach(b => b.onclick = e => { e.stopPropagation(); reveal(+b.dataset.k); });
  clearTimeout(quizTimer); quizTimer = setTimeout(() => reveal(null), 20000);
}
function quizTick(dt) {
  if (!S.quiz || !G.quiz || quizShown || paused || play) return;
  quizT += dt; if (quizT > 24) showQuiz();
}

// ---------- 轮播过场：宣纸晕开，题签报下一幅，再淡出 ----------
let veilRun = 0;
function noisyBlob(c, x, y, r, ph) {
  c.beginPath();
  for (let j = 0; j <= 48; j++) { const th = j / 48 * Math.PI * 2, rr = r * (1 + .09 * Math.sin(3 * th + ph) + .05 * Math.sin(7 * th + ph * 1.7) + .03 * Math.sin(13 * th + ph * 2.3));
    j ? c.lineTo(x + Math.cos(th) * rr, y + Math.sin(th) * rr) : c.moveTo(x + Math.cos(th) * rr, y + Math.sin(th) * rr); }
  c.closePath();
}
function drawCard(next, idx, total) {
  const c = vctx; c.fillStyle = '#efe6d2'; c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * .7); g.addColorStop(0, 'rgba(255,252,240,.6)'); g.addColorStop(1, 'rgba(160,130,80,.25)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(120,95,60,.07)'; c.lineWidth = 1;
  for (let i = 0; i < 160; i++) { const x = Math.random() * W, y = Math.random() * H, l = rnd(10, 60), a = rnd(0, 6.28); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  const fs = Math.min(64, W / (next.title.length + 2)); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#8c7f69'; c.font = `15px -apple-system, "PingFang SC", sans-serif`; c.fillText(`轮播 · 下一幅 · ${idx} / ${total}`, W / 2, H / 2 - fs - 26);
  c.fillStyle = '#2a241c'; c.font = `600 ${fs}px "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif`; c.fillText(next.title, W / 2, H / 2);
  c.fillStyle = '#a8803e'; c.font = `18px "Songti SC", "STSong", serif`; c.fillText(next.artist, W / 2, H / 2 + fs * .5 + 26);
  const tw = c.measureText ? Math.min(W * .8, fs * next.title.length) : 300, sx = W / 2 + tw / 2 + 26, sy = H / 2 - fs * .55;
  c.save(); c.translate(sx, sy); c.rotate(-.06); c.fillStyle = 'rgba(176,54,42,.9)'; c.fillRect(-20, -20, 40, 40);
  c.fillStyle = '#f8eadc'; c.font = `700 15px "Songti SC", "STSong", serif`; c.fillText('观', 0, -7); c.fillText('画', 0, 10); c.restore();
}
FUN.veil = (next, done) => {
  const run = ++veilRun, t0 = performance.now(), c = vctx, LIST_ = LIST, idx = LIST_.indexOf(next) + 1;
  const blobs = Array.from({ length: 9 }, () => ({ x: rnd(0, W), y: rnd(0, H), R: Math.hypot(W, H) * rnd(.35, .7), ph: rnd(0, 6.28), d: rnd(0, .35) }));
  veil.classList.add('on'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  if (S.sound) arpeggio([7, 6, 5, 3], .22, .18);
  const stepV = () => {
    if (run !== veilRun) return;
    const t = (performance.now() - t0) / 1200;
    if (t < 1) {
      c.clearRect(0, 0, W, H);
      for (const b of blobs) { const k = Math.max(0, Math.min(1, (t - b.d) / (1 - b.d))), e = 1 - Math.pow(1 - k, 3); if (!e) continue;
        noisyBlob(c, b.x, b.y, b.R * e, b.ph); c.fillStyle = 'rgba(239,230,210,.94)'; c.fill(); c.lineWidth = 7; c.strokeStyle = 'rgba(150,120,80,.14)'; c.stroke(); }
      requestAnimationFrame(stepV); return;
    }
    drawCard(next, idx, LIST_.length || '');
    done();
    setTimeout(() => { if (run === veilRun) veil.classList.remove('on'); }, 1900);
  };
  requestAnimationFrame(stepV);
};
function cancelVeil() { veilRun++; veil.classList.remove('on'); }

// ---------- 全屏彩蛋：卷轴「开卷」，以及「乾隆驾到」 ----------
let rollAnim = 0;
function openScroll() {
  if (!isPaint()) return;
  const H_ = P.orient === 'h', rs = [0, 1].map(() => { const r = document.createElement('div'); r.className = 'roller ' + (H_ ? 'h' : 'v'); viewerEl.appendChild(r); return r; });
  const t0 = performance.now(), run = ++rollAnim; arpeggio([0, 2, 3, 5, 7, 8], .13, .2);
  const stepR = () => {
    if (run !== rollAnim) { rs.forEach(r => r.remove()); stageEl.style.clipPath = ''; return; }
    const k = Math.min(1, (performance.now() - t0) / 1900), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, ins = 50 * (1 - e);
    stageEl.style.clipPath = H_ ? `inset(0 ${ins}% 0 ${ins}%)` : `inset(${ins}% 0 ${ins}% 0)`;
    rs[0].style[H_ ? 'left' : 'top'] = ins + '%'; rs[1].style[H_ ? 'left' : 'top'] = (100 - ins) + '%';
    if (k < 1) return requestAnimationFrame(stepR);
    stageEl.style.clipPath = ''; rs.forEach(r => { r.style.opacity = 0; setTimeout(() => r.remove(), 700); });
    toast('开卷', '全屏观画 · 说不定会有贵客来访', 2400);
  };
  requestAnimationFrame(stepR);
}
const QL_EMP = ['朕来了！', '好！', '不错，盖个章。', '这儿空着，朕来写两句。', '朕的章呢？拿来！', '这画朕看过，是真的。', '妙啊妙啊。', '这卷朕超喜欢。', '右下角再来一个章。', '嗯……朕总觉得还缺点什么。', '好画就得配好章。'];
const QL_FAN = ['前方高能', '乾隆又来了', '别盖了别盖了', '画：救命', '弹幕之王驾到', '盖章狂魔名不虚传', '哈哈哈哈哈', '皇上，这画已经满了', '打卡', '朕也来打卡'];
let qlTimer = 0; const lanes = new Array(8).fill(0);
function laneFree() { let best = 0; lanes.forEach((t, i) => { if (t < lanes[best]) best = i; }); lanes[best] = performance.now() + rnd(0, 400); return best; }   // 弹幕分行：挑最久没用的一行，免得叠字
function scheduleQL(first) { clearTimeout(qlTimer); if (!document.fullscreenElement) return; qlTimer = setTimeout(() => { qianlong(); scheduleQL(); }, first ? rnd(40, 75) * 1000 : rnd(100, 160) * 1000); }
function qianlong() {
  if (!isPaint()) return;
  toast('乾隆皇帝驾到', '朕也来看看这幅画', 2600); thud(.5);
  const box = $('danmaku'), lines = [...QL_EMP.sort(() => Math.random() - .5).slice(0, 6).map(t => ['emp', '【乾隆】' + t]), ...QL_FAN.sort(() => Math.random() - .5).slice(0, 8).map(t => ['', t])].sort(() => Math.random() - .5);
  lines.forEach(([cls, text], i) => setTimeout(() => {
    const d = document.createElement('div'); d.className = 'dm ' + cls; d.textContent = text; d.style.top = (6 + laneFree() * 6.5) + '%'; box.appendChild(d);
    const w = d.offsetWidth, dur = rnd(7, 10.5) * 1000;
    d.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-(innerWidth + w + 40)}px)` }], { duration: dur, easing: 'linear' }).onfinish = () => d.remove();
  }, 600 + i * rnd(380, 620)));
  setTimeout(() => {
    if (!isPaint()) return;
    const H_ = P.orient === 'h', a = pos + viewLen * rnd(.3, .7), cc = crossLen * rnd(.22, .72);
    const x = H_ ? a / paintLen : cc / crossLen, y = H_ ? cc / crossLen : a / paintLen;
    const s = document.createElement('div'); s.className = 'mark qlseal'; s.textContent = '乾隆御覽之寶'; strip.appendChild(s); markAt(s, x, y); thud(.7);
    const n = (+localStorage.getItem('qj-ql') || 0) + 1; localStorage.setItem('qj-ql', n);
  }, 2600);
}
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) { openScroll(); scheduleQL(true); } else { clearTimeout(qlTimer); rollAnim++; } });
let taps = [];
document.getElementById('nmTitle').addEventListener('click', () => { const t = performance.now(); taps = [...taps.filter(x => t - x < 900), t]; if (taps.length >= 3) { taps = []; qianlong(); } });   // 手机上：连点三下画名
let typed = '';
addEventListener('keydown', e => {
  if (viewerEl.hidden || e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-5); if (typed === 'yulan') { typed = ''; qianlong(); }
});

// ---------- 新手引导：第一次看画时出三步说明 ----------
let coachOpen = false;
const COACH = [
  ['拖一拖，画卷跟着走', '鼠标拖动、滚轮或手指滑动都能卷画；底部的小地图点哪去哪。松手后画卷会自己慢慢接着走。', '<span class="key">拖动</span><span class="key">滚轮</span><span class="key">↑ ↓ 调速</span>', '#mini'],
  ['看到「戏」字，点它开演', '画上跳动的红色「戏」字印标着画中小剧场。点它，或者等画卷卷到那里，画中人就会你一言我一语地演起来。', '<div class="cue"><b>戏</b><span>点我开演 · 「桥上抬杠」</span></div>', null],
  ['右上角「✦ 趣味」', '这里列着本卷全部剧目，点一折直接开演；还能开关天气、月夜和古琴声。听说全屏看久了，会有贵客来访……', '', '#funBtn'],
];
function showCoach() {
  if (!isPaint() || coachOpen) return;
  if (play) return;
  coachOpen = true; viewerEl.classList.add('coaching'); localStorage.setItem('qj-coach', '1');
  const box = document.createElement('div'); box.id = 'coach'; viewerEl.appendChild(box);
  let k = 0;
  const draw = () => {
    document.querySelectorAll('.spot').forEach(e => e.classList.remove('spot'));
    const [h, t, demo, sel] = COACH[k]; if (sel) $(sel.slice(1))?.classList.add('spot');
    box.innerHTML = `<div class="card2"><div class="step">新手引导 · ${k + 1} / ${COACH.length}</div><h3>${h}</h3><p>${t}</p><div class="demo">${demo}</div>
      <div class="row2"><span class="dots">${COACH.map((_, j) => `<i class="${j === k ? 'on' : ''}"></i>`).join('')}</span>
      <span><button data-c="skip">跳过</button><button class="go" data-c="next">${k === COACH.length - 1 ? '开始看画' : '下一步'}</button></span></div></div>`;
  };
  box.addEventListener('pointerdown', e => e.stopPropagation());
  box.addEventListener('click', e => {
    const c = e.target.closest('button')?.dataset.c; if (!c) return;
    if (c === 'next' && k < COACH.length - 1) { k++; draw(); } else closeCoach();
  });
  FUN.closeCoach = closeCoach;
  draw();
}
function closeCoach() {
  if (!coachOpen) return; coachOpen = false; $('coach')?.remove(); viewerEl.classList.remove('coaching');
  document.querySelectorAll('.spot').forEach(e => e.classList.remove('spot')); idleT2 = 0;
}

// ---------- 主循环 ----------
let lastT = 0, ambientAt = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000, dt = Math.min(.1, lastT ? t - lastT : 0); lastT = t;
  if (viewerEl.hidden || !isPaint()) { if (W) fctx.clearRect(0, 0, fx.width, fx.height); return; }
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.clearRect(0, 0, W, H);
  weather(dt, t); geese(dt, t);
  talkTick(now); quizTick(dt); cueTick(); placeBubbles();
  if (S.sound && !paused && t > ambientAt) { ambientAt = t + rnd(6, 12); const i = Math.floor(rnd(0, 6)); pluck(NOTES[i], .1); if (Math.random() < .5) pluck(NOTES[i + 2 + Math.floor(rnd(0, 3))], .08, rnd(.4, .9)); }
}

// ---------- 和主脚本的接口 ----------
FUN.start = () => {
  endPlay(true); closeCoach(); played = new Set(); clearBubbles(); clearCues(); closeFun();
  applyNight();   // 进画就按当前时辰套上夜色，不用等每分钟一次的检查；切到场景时也立刻摘掉
  const ap = sessionStorage.getItem('qj-autoplay'), me = P;
  if (ap && isPaint() && ap.startsWith(P.id + ':')) { sessionStorage.removeItem('qj-autoplay'); setTimeout(() => { if (P === me) startPlay(+ap.split(':')[1]); }, 2600); }
  else if (isPaint() && !localStorage.getItem('qj-coach')) setTimeout(() => { if (P === me && !play) showCoach(); }, 2800);
  talkSt = []; nextSay = performance.now() + 2200;
  nextFlock = Math.min(nextFlock || 0, performance.now() / 1000 + rnd(10, 20));
  if (document.fullscreenElement) scheduleQL(true);
};
FUN.stop = () => { endPlay(true); closeCoach(); clearCues(); hideQuiz(); cancelVeil(); viewerEl.classList.remove('night'); funBox.hidden = true; $('funBtn').classList.remove('on'); };
FUN.stats = () => { const q = qStats(), n = +localStorage.getItem('qj-ql') || 0;
  return (q.total ? ` · 问答答对 <b>${q.right || 0}</b>/${q.total}` : '') + (n ? ` · 乾隆来过 <b>${n}</b> 次` : ''); };
FUN.settings = S;
sizeFx(); renderFun(); requestAnimationFrame(loop);
setInterval(applyNight, 60000);
})();
