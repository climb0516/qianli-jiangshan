// nagomi（PolyForm Noncommercial 1.0.0，msk1039/nagomi）的无界面适配：只用模拟和渲染核心，不带 React 界面、声音和统计。
import { CANVAS_HEIGHT, CANVAS_WIDTH, FIXED_STEP, setCanvasSize } from "@nagomi/config";
import { FishRenderer } from "@nagomi/fish-renderer";
import { School } from "@nagomi/school";
import { clamp, vec } from "@nagomi/math";
import { drive, register } from "./loop";

register("nagomi", canvas => {
  canvas.style.imageRendering = "pixelated";
  // 原版固定 480×270（16:9，其他比例留黑边）；这里按窗口比例铺满，像素总数不变
  const fit = () => { const a = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight), h = Math.sqrt(480 * 270 / a); return [Math.round(h * a), Math.round(h)]; };
  const [w, h] = fit(); setCanvasSize(w, h);
  const school = new School(), renderer = new FishRenderer(canvas);
  renderer.setWeatherPreset("sunny"); school.setRainIntensity(0);
  let time = 0, acc = 0;
  const step = () => { time += FIXED_STEP; school.update(FIXED_STEP, time); };
  for (let i = 0; i < 240; i++) step();
  return drive(canvas, {
    resize() { const [nw, nh] = fit(), ow = CANVAS_WIDTH, oh = CANVAS_HEIGHT; if (nw === ow && nh === oh) return; setCanvasSize(nw, nh); school.resize(nw / ow, nh / oh); renderer.resize(nw, nh, ow, oh); },
    frame(dt) { acc += dt; while (acc >= FIXED_STEP) { step(); acc -= FIXED_STEP; } renderer.draw(school, time, false); },
    tap(u, v) { school.callTo(vec(clamp(u, 0, 1) * CANVAS_WIDTH, clamp(v, 0, 1) * CANVAS_HEIGHT)); },
    gl: () => (renderer as unknown as { renderer: { getContext(): WebGL2RenderingContext } }).renderer.getContext(),
    dispose() { renderer.dispose(); },
  });
});
