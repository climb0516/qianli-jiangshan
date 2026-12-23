// koipond（MIT，Himanshu-Sangshetti/koipond）的无界面适配：只用渲染核心，不带 React 和演示页面板。
import { createStage } from "@koipond/stage";
import { createFish3D } from "@koipond/fish3d";
import { createProps3D } from "@koipond/props3d";
import { drawTop, drawUnder, stonesFor } from "@koipond/draw";
import { Pond } from "@koipond/sim";
import { drive, register } from "./loop";

const MAX_PIXELS = 1.4e6;                       // 渲染分辨率上限（原版在 2 倍屏上约 5.7e6）
const LOOK = { mode: "color", palette: ["#000", "#000", "#000", "#000"], deep: "#062a33", shallow: "#175a56", tint: "#f2fbf8", pixel: 1, caustics: 0.85, waves: 0.9, bright: 1.14 } as never;   // 原版 LOOKS.natural，光纹和亮度略提

register("koipond", canvas => {
  const stage = createStage(canvas), fish = createFish3D(stage.renderer), props = createProps3D(stage.renderer);
  const under = document.createElement("canvas"), top = document.createElement("canvas"), uctx = under.getContext("2d")!, tctx = top.getContext("2d")!;
  let pond: Pond | null = null, W = 1, H = 1, acc = 0;
  const resize = () => {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), k = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h)));
    W = Math.round(w * k); H = Math.round(h * k); stage.setSize(W, H);
    const s = Math.min(1, Math.sqrt(7e5 / (w * h)));   // 池底阴影和水面小物的 2D 图层每帧都要上传，缩小一些
    const pw = Math.round(w * s), ph = Math.round(h * s); under.width = top.width = pw; under.height = top.height = ph;
    if (!pond) { pond = new Pond({ width: pw, height: ph, fish: 12, fishSize: 0.19, pads: 6, petals: 12, minnows: 4, seed: 7 }); pond.rain = 0.25; }
    else pond.resize(pw, ph);
    pond.border = Math.min(pw, ph) * 0.06; pond.style = "natural";
  };
  resize();
  for (let i = 0; i < 240; i++) pond!.step(1 / 60);
  return drive(canvas, {
    resize,
    frame(dt) {
      const p = pond!; acc += dt; while (acc >= 1 / 60) { p.step(1 / 60); acc -= 1 / 60; }
      drawUnder(uctx, p, 0.8, false); props.render(p, W, H, stonesFor(p).stones); drawTop(tctx, p, true); fish.render(p, W, H);
      stage.render({ under, top, pond: p, look: LOOK, dpr: 1, fish: fish.texture, props: props.texture });
    },
    tap(u, v) { const p = pond!; p.ripple(u * p.w, v * p.h, "tap"); p.feed(u * p.w, v * p.h); },
    gl: () => stage.renderer.getContext(),
    dispose() { fish.dispose(); props.dispose(); stage.dispose(); under.width = top.width = 0; },
  });
});
