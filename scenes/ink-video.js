// 水墨视频场景：两个场景共用。引擎给的画布不用（藏起来），在旁边放一个静音循环的 <video>，由浏览器硬件解码。
// shanshui  —— Leonxlnx/shanshui，MIT License，Copyright (c) 2026 Leonxlnx，https://github.com/Leonxlnx/shanshui
// midautumn —— syydaniel/midautumn-shanshui，MIT License，Copyright (c) 2026 syydaniel，https://github.com/syydaniel/midautumn-shanshui
// 协议全文见 scenes/licenses/；视频怎么来的、改了什么见 README「水墨视频场景」。
(() => {
  const FILES = { shanshui: ['scenes/shanshui.mp4', '#e9e2d6'], midautumn: ['scenes/midautumn.mp4', '#e8e2ce'] };
  const make = ([src, paper]) => canvas => {
    const v = document.createElement('video');
    v.muted = v.loop = v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true; v.src = src;
    v.style.cssText = `position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:${paper};pointer-events:none`;
    canvas.style.display = 'none'; canvas.after(v);
    let paused = false, dead = false;
    const sync = () => { if (dead) return; paused || document.hidden ? v.pause() : v.play().catch(() => {}); };
    v.onerror = () => { const s = document.getElementById('nmSub'); if (!dead && s) s.textContent = '视频加载失败，请检查网络后重试'; };
    document.addEventListener('visibilitychange', sync);
    sync();
    return {
      pause(p) { paused = p; sync(); },
      resize() {},
      destroy() { dead = true; document.removeEventListener('visibilitychange', sync); v.pause(); v.removeAttribute('src'); v.load(); v.remove(); },
    };
  };
  window.SCENES ||= {};
  for (const id in FILES) window.SCENES[id] = make(FILES[id]);
})();
