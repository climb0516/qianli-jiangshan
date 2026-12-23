// 把 guides.js 里小剧场的台词导出成 JSON，给 gen_voice.py 录音用：node tools/voice_lines.js > /tmp/qjtools/lines.json
global.window = {}; require('../guides.js'); const out = [];
for (const id in window.GUIDES) (window.GUIDES[id].play || []).forEach((pl, i) => { const names = Object.keys(pl.cast);
  pl.lines.forEach(([who, text], k) => { const say = text.replace(/（[^）]*）/g, '').trim(); if (!say || /^[…。！？，\s]+$/.test(say)) return;
    out.push({ id, i, k, who, idx: names.indexOf(who), say }); }); });
process.stdout.write(JSON.stringify(out));
