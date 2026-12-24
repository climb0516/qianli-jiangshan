# 给小剧场台词录音：按 tools/acting.py 的表演稿，用 edge-tts 逐段录、ffmpeg 拼接，输出 audio/<画>/<第几折>-<第几句>.mp3，
# 并把字幕写回 guides.js。需要：pip install edge-tts；系统里有 ffmpeg。用法：python tools/gen_voice.py
import asyncio, os, re, subprocess, sys, tempfile, json
import edge_tts
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..'); sys.path.insert(0, HERE)
from acting import ACT, SUB
VOICE = {  # 嗓子：(语音, 音高偏移 Hz, 语速偏移 %)
 'A': ('zh-CN-YunxiaNeural', 12, 10), 'B': ('zh-CN-YunjianNeural', -18, -8),
 'XY': ('zh-CN-XiaoyiNeural', 0, 0), 'XB': ('zh-CN-liaoning-XiaobeiNeural', 0, 0), 'XX': ('zh-CN-XiaoxiaoNeural', 0, -5),
 'YX': ('zh-CN-YunxiNeural', 0, 0), 'YY': ('zh-CN-YunyangNeural', 0, -5), 'DONKEY': ('zh-CN-YunjianNeural', -40, -20)}
MIX = ['A', 'B', 'XY', 'YX']          # 众人：几个嗓子错开一点叠在一起
EMO = {  # 情绪：(音高 Hz, 语速 %, 音量 %)
 'n': (0, 0, 0), 'ex': (6, 15, 10), 'ang': (3, 20, 20), 'ask': (8, 4, 0), 'smug': (-4, -8, 0), 'lazy': (-6, -15, -5),
 'whisper': (-4, -18, -45), 'sad': (-10, -18, -15), 'sly': (2, -10, 0), 'calm': (0, -6, 0)}
sgn = lambda v, u: f"{'+' if v >= 0 else ''}{v}{u}"
async def tts(text, voice, emo, out, sem):
    v, p0, r0 = VOICE[voice]; p, r, vol = EMO[emo]
    text = text.replace('～', '')
    async with sem:
        for _ in range(3):
            try: await edge_tts.Communicate(text, v, pitch=sgn(p0 + p, 'Hz'), rate=sgn(r0 + r, '%'), volume=sgn(vol, '%')).save(out); return
            except Exception as e: err = e; await asyncio.sleep(1)
    raise err
async def line(id, i, k, segs, tmp, sem):
    parts, jobs = [], []
    for n, s in enumerate(segs):
        if s[0] == 'pause': parts.append(('pause', s[1] / 1000)); continue
        voice, emo, text = s
        if voice == 'MIX':
            fs = [f'{tmp}/{id}-{i}-{k}-{n}-{m}.mp3' for m in range(len(MIX))]
            jobs += [tts(text, vv, emo, f, sem) for vv, f in zip(MIX, fs)]; parts.append(('mix', fs))
        else:
            f = f'{tmp}/{id}-{i}-{k}-{n}.mp3'; jobs.append(tts(text, voice, emo, f, sem)); parts.append(('file', f))
    await asyncio.gather(*jobs)
    args, filt, labels = [], [], []
    for n, (kind, v) in enumerate(parts):
        if kind == 'pause': args += ['-f', 'lavfi', '-t', str(v), '-i', 'anullsrc=r=24000:cl=mono']; labels.append(len(args) // 2 - 1 if False else None)
        elif kind == 'file': args += ['-i', v]
        else:
            for f in v: args += ['-i', f]
    # 按顺序给每段做标签
    idx = 0
    for n, (kind, v) in enumerate(parts):
        if kind == 'mix':
            ins = ''.join(f'[{idx + m}:a]adelay={m * 90}|{m * 90},aresample=24000[m{n}_{m}];' for m in range(len(v)))
            filt.append(ins + ''.join(f'[m{n}_{m}]' for m in range(len(v))) + f'amix=inputs={len(v)}:normalize=0,volume=0.6[s{n}]'); idx += len(v)
        else:
            filt.append(f'[{idx}:a]aresample=24000,aformat=channel_layouts=mono[s{n}]'); idx += 1
    filt.append(''.join(f'[s{n}]' for n in range(len(parts))) + f'concat=n={len(parts)}:v=0:a=1[out]')
    d = os.path.join(ROOT, 'audio', id); os.makedirs(d, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *args, '-filter_complex', ';'.join(filt), '-map', '[out]', '-ac', '1', '-ar', '24000', '-b:a', '48k', f'{d}/{i}-{k}.mp3'], check=True)
async def main():
    sem = asyncio.Semaphore(4)
    with tempfile.TemporaryDirectory() as tmp:
        await asyncio.gather(*(line(id, i, k, segs, tmp, sem) for (id, i), lines in ACT.items() for k, segs in enumerate(lines)))
    # 字幕写回 guides.js
    g = open(os.path.join(ROOT, 'guides.js'), encoding='utf-8').read()
    for (id, i), lines in ACT.items():
        start = g.index(f"PLAY('{id}'"); blk = g.index('{ title:', start)
        for _ in range(i): blk = g.index('{ title:', blk + 1)
        pos = g.index('lines: [', blk)
        for k, segs in enumerate(lines):
            sub = SUB.get((id, i, k)) or ''.join(s[2] for s in segs if s[0] != 'pause')
            m = re.compile(r"\['([^']+)', '((?:[^'\\]|\\.)*)'\]").search(g, pos)
            g = g[:m.start(2)] + sub.replace("'", "\\'") + g[m.end(2):]; pos = m.start(2) + len(sub) + 2
    open(os.path.join(ROOT, 'guides.js'), 'w', encoding='utf-8').write(g)
    print('ok', sum(len(v) for v in ACT.values()))
asyncio.run(main())
