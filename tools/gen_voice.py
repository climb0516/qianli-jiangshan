# 给小剧场台词录音：先 node tools/voice_lines.js > /tmp/qjtools/lines.json，再用装了 edge-tts 的 python 跑本脚本，输出到 audio/<画>/<第几折>-<第几句>.mp3
import json, asyncio, os, edge_tts
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'audio')
A  = ('zh-CN-YunxiaNeural', '+12Hz', '+10%')    # 像猪猪侠：萌、亮、快
B  = ('zh-CN-YunjianNeural', '-18Hz', '-8%')    # 像熊大：低、厚、慢
A2 = ('zh-CN-YunxiaNeural', '+4Hz', '+4%')
B2 = ('zh-CN-YunjianNeural', '-8Hz', '-4%')
NAR = ('zh-CN-XiaoxiaoNeural', '+0Hz', '-5%')
def pick(o):
    if o['who'] == '旁白': return NAR
    if o['who'] == '驴': return ('zh-CN-YunjianNeural', '-30Hz', '-15%')
    if o['idx'] < 0: return A
    return [A, B, A2, B2][o['idx'] % 4]
async def one(o, sem):
    async with sem:
        v, p, r = pick(o); d = f"{R}/{o['id']}"; os.makedirs(d, exist_ok=True)
        f = f"{d}/{o['i']}-{o['k']}.mp3"
        for t in range(3):
            try: await edge_tts.Communicate(o['say'], v, pitch=p, rate=r).save(f); return
            except Exception as e: err = e; await asyncio.sleep(1)
        print('FAIL', f, err)
async def main():
    L = json.load(open('/tmp/qjtools/lines.json')); sem = asyncio.Semaphore(4)
    await asyncio.gather(*(one(o, sem) for o in L)); print('ok', len(L))
asyncio.run(main())
