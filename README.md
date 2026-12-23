# 千里江山图 · 长卷

一个纯静态网页：把北宋王希孟《千里江山图》的真迹扫描图铺满整个浏览器窗口，按传统手卷的看法，从卷首（右端）开始缓慢向左展卷。走到卷尾后停几秒，柔和淡出，再回到卷首淡入，一直循环。适合挂在副屏上。

线上地址：https://climb0516.github.io/qianli-jiangshan/

## 用法

- 打开即播放，不用点击
- 右下角有隐藏热区，鼠标移过去会出现一个小圆点，点开是来源说明（也可以按 `I`）
- `空格` 暂停 / 继续，`←` `→` 快退 / 快进半屏，`F` 全屏
- URL 参数：
  - `?speed=16`：速度，单位是窗口每 1000px 高度对应的像素/秒（默认 16，1080p 窗口走完全卷约 25 分钟）
  - `?dir=ltr`：改成从左往右移动
  - `?p=qingming`：切到《清明上河图》（如已加入）

## 图像来源与授权

| 画作 | 来源 | 授权 |
| --- | --- | --- |
| 王希孟《千里江山图》（北宋，绢本设色，51.3 × 1191.5 cm，北京故宫博物院藏） | [Wikimedia Commons：Wang Ximeng. A Thousand Li of Rivers and Mountains (Complete)](https://commons.wikimedia.org/wiki/File:Wang_Ximeng._A_Thousand_Li_of_Rivers_and_Mountains._(Complete,_51,3x1191,5_cm)._1113._Palace_museum,_Beijing.jpg)，原图 39974 × 1600 | 公有领域（PD-Art / PD-old-100）。原作者 1119 年前后去世，作品早已进入公有领域；按 Commons 的 PD-Art 规则，对平面艺术品的忠实复制不产生新的版权。该文件是 Commons 的特色图片 |

本项目没有使用故宫「名画记」网站的影像。

## 性能设计

- 原图预先切成竖条瓦片（宽 1024px，右侧多 2px 用来盖住拼缝），分 1600px 和 800px 两档高度。页面按「窗口高度 × 设备像素比」挑选够用的最小一档
- 只加载视口左右各半屏范围内的瓦片，滚出更远的瓦片会从 DOM 移除并释放图片
- 平移只改一个容器的 `transform: translate3d`，用 `requestAnimationFrame` 驱动，位置对齐到设备像素；不用 WebGL / 3D
- 页面隐藏时 rAF 会自动暂停

## 重新切图

```
TILE_W=1024 tools/make_tiles.sh <原图.jpg> tiles/<id> 1600 800
```

需要 ImageMagick 7（`magick`）。切好后在 `index.html` 的 `PAINTINGS` 里登记宽高和档位。

## 截图

线上页面在 1920×1080（2 倍像素比）窗口里间隔 6 秒的两张截图，画面向右移动了约 110px（视口沿手卷向左推进）：

![](screenshots/live-1.jpg)
![](screenshots/live-2.jpg)
