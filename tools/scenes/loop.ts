// 第三方场景共用：30 帧循环、暂停、页面隐藏时停、点击换算、彻底释放 WebGL 上下文。
export interface Engine { frame(dt: number): void; resize(): void; tap(u: number, v: number): void; dispose(): void; gl(): WebGLRenderingContext | WebGL2RenderingContext }

export function drive(canvas: HTMLCanvasElement, e: Engine, fps = 30) {
  let raf = 0, timer = 0, last = 0, paused = false, dead = false, frames = 0, cpu = 0;
  const idle = () => dead || paused || document.hidden;
  const tick = (now: number) => {
    raf = 0; if (idle()) return;
    if (last && now - last < 1000 / fps - 5) { raf = requestAnimationFrame(tick); return; }
    const t0 = performance.now(), dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / fps; last = now;
    e.frame(dt); frames++; cpu += performance.now() - t0; next(now);
  };
  const next = (now?: number) => {
    if (idle() || raf || timer) return;
    timer = window.setTimeout(() => { timer = 0; raf = requestAnimationFrame(tick); }, now ? Math.max(0, 1000 / fps - 9 - (performance.now() - now)) : 0);
  };
  const halt = () => { clearTimeout(timer); cancelAnimationFrame(raf); timer = raf = 0; last = 0; };
  const vis = () => document.hidden ? halt() : next();
  document.addEventListener("visibilitychange", vis);
  e.frame(1 / fps); next();
  return {
    pause(v: boolean) { paused = v; v ? halt() : next(); },
    resize() { if (!dead) { e.resize(); e.frame(0); } },
    tap(x: number, y: number) { const r = canvas.getBoundingClientRect(); e.tap((x - r.left) / r.width, (y - r.top) / r.height); },
    stats: () => ({ frames, cpuMsPerFrame: cpu / Math.max(1, frames), pixels: [canvas.width, canvas.height] }),
    destroy() { dead = true; halt(); document.removeEventListener("visibilitychange", vis); const gl = e.gl(); e.dispose(); gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.width = canvas.height = 1; },
  };
}
export function register(id: string, make: (c: HTMLCanvasElement) => unknown) {
  const w = window as unknown as { SCENES?: Record<string, unknown> };
  (w.SCENES ||= {})[id] = (c: HTMLCanvasElement) => { try { return make(c); } catch (err) { console.error(`[${id}]`, err); return null; } };
}
