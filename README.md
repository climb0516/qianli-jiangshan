# 千里江山 · 传世名画与动态场景

一个纯静态的中国传世名画与中国风动态场景合集。首页是选择页，按「名画长卷」「锦鲤池」「水墨山水」「航拍实景」四大类分组，卡片左上角标明「名画」「动态场景」或「航拍实景」，点哪一幅就进入它的全屏展示。名画铺满窗口，自动缓慢移动；手卷从卷首（右端）往左展开，立轴从上往下看；走到头停几秒，柔和淡出，再回到开头。锦鲤池场景实时渲染，点一下水面会有回应；水墨和航拍场景是循环视频。适合挂在副屏上。

线上地址：https://climb0516.github.io/qianli-jiangshan/

## 用法

- 选择页点卡片进入展示；每幅有独立网址，如 `#qianli`、`#xishan`，刷新后直接进入那一幅
- 展示页画面上不放面板。移动鼠标或按键时浮现极简控件（返回 / 上一幅 / 下一幅 / 轮播 / 全屏），3 秒不动自动隐藏，鼠标指针也一起隐藏
- 键盘：`←` `→` 上一幅 / 下一幅，`Esc` 返回选择页，`空格` 暂停 / 继续，`F` 全屏
- 名画的互动玩法（拖动卷画、小地图、导览、画中小剧场、天气月夜、问答、全屏彩蛋等，见下面几条和 `fun.js`、`guides.js`）由西柚（[jianhongxu-lab](https://github.com/jianhongxu-lab)）贡献
- 看名画时可以自己动手：鼠标拖动、滚轮或手指滑动卷画（松手带惯性，1.5 秒后自动卷动接着走），`↑` `↓` 或右上角「1×」调速（0.25× ~ 8×）
- 小地图：展示页底部（手卷）或右侧（立轴）有一条整卷缩影，亮框是当前看到的位置，点或拖动可跳过去；金色圆点是导览注点
- 导览（`G` 或右上角按钮开关，默认开）：卷到名场面会停几秒，画上浮出光圈，左上角出说明卡片
- 引导：选择页顶部有「不只是看画」玩法说明（可收起），按钮「▶ 先看一折小剧场」直接进《清明上河图》开演；卡片上标出每幅有几折小剧场。第一次看画会出三步新手引导（「✦ 趣味」里可重看）。画上有小剧场的地方挂着跳动的红色「戏」字印，点它开演；小地图上也用「戏」字标出位置；「✦ 趣味」面板最上面是本卷剧目单
- 趣味层（`fun.js`，右上角「✦ 趣味」开关，设置记在本机）：
  - 画中小剧场（默认开）：卷到 11 处名场面时画卷停下，镜头推近，上下出电影黑边，角色像《两小儿辩日》那样你一言我一语地对白，说话的人会在画里晃起来（把人物那一小块画剪下来做动画，框在剧本的 `fig` 里），头顶冒气泡，下方出「某某：」字幕；点画面下一句，`Esc` 跳过，演完画卷接着走。点剧中人物也能随时开演。剧本在 `guides.js` 的 `play` 里
  - 画中人随口一句：卷到人物附近冒出文字对话气泡（纯文字，不需要声音），点一下人物换下一句
  - 天气与夜色：随季节飘雪、落花、萤火、落叶（也可手选雨），19 点后自动变月夜；不时有一行雁群飞过
  - 古琴声（默认开，右上角「声音 · 开/关」一键切换）：浏览器实时合成的五声音阶拨弦，点画面、盖章、答题、过场都有声，另有零星的随机琴音；小剧场的台词有配音（可在「✦ 趣味」里单独关）：提前录好放在 `audio/<画>/<第几折>-<第几句>.mp3`，角色轮流用萌萌的少年音和低沉憨厚的大块头音，旁白用温和女声，念完自动进下一句。每句的嗓子、情绪（兴奋、生气、得意、小声、泄气……）和停顿写在 `tools/acting.py` 的表演稿里；改台词要改表演稿，再跑 `python tools/gen_voice.py`（需要 edge-tts 和 ffmpeg），它会重新录音并把字幕写回 `guides.js`，然后把 `fun.js` 里的 `AUDIO_V` 加一。浏览器要求先点一下页面才能出声
  - 自带 BGM（「✦ 趣味」里）：从自己的手机或电脑选一首歌（或带声音的视频，比如 mp4）当背景音乐，循环播放；选的是视频时左下角小窗放画面，点画面放大缩小，× 只收起画面，人物配音时自动调小，可调音量。歌只在本机播放、不上传，存在浏览器的 IndexedDB 里，下次打开自动带上；网站本身不放任何歌曲
  - 画中问答：每幅看约 24 秒后右下角出一道小题，答对答错都有解说，战绩显示在选择页
  - 轮播过场：自动换画时宣纸晕开，题签报出下一幅
  - 彩蛋：进入全屏有卷轴「开卷」动画；全屏看一阵子「乾隆皇帝驾到」，满屏弹幕并在画上盖一方「乾隆御览之宝」。等不及可以敲 `yulan`，手机上连点三下底部画名
- 导览注点、小剧场、对白、问答都在 `guides.js` 里，坐标是占原图宽高的比例，和档位、窗口大小无关
- 轮播：选择页右上角或展示页右上角打开，每幅放完自动换下一幅，动态场景每个停留 2 分钟（设置记在本机浏览器里）
- URL 参数：`?speed=16` 调速度（窗口每 1000px 高度对应的像素/秒，默认 16）；`?dir=ltr` 让手卷改成从左往右

## 收录画作与授权

全部图像来自 Wikimedia Commons，原作者去世已远超百年，作品属公有领域；按 Commons 的 PD-Art 规则，对平面艺术品的忠实复制不产生新的版权。没有使用故宫「名画记」的影像，也没有用低清图或 AI 放大图。

| id | 画作 | 原图 | 来源 | 授权 |
| --- | --- | --- | --- | --- |
| qianli | 《千里江山图》北宋 · 王希孟，绢本青绿设色，北京故宫博物院藏（手卷） | 39974 × 1600 | [Commons](https://commons.wikimedia.org/wiki/File:Wang_Ximeng._A_Thousand_Li_of_Rivers_and_Mountains._(Complete,_51,3x1191,5_cm)._1113._Palace_museum,_Beijing.jpg) | 公有领域（PD-Art / PD-old-100） |
| qingming | 《清明上河图》（清院本）清 · 陈枚、孙祜、金昆、戴洪、程志道，1736 年，台北故宫博物院藏（手卷） | 56531 × 1700 | [Commons](https://commons.wikimedia.org/wiki/File:Along_the_River_During_the_Qingming_Festival_(Qing_Court_Version).jpg)（由台北故宫展览影像拼接） | 公有领域（PD-Art / PD-old-100） |
| hangong | 《汉宫春晓图》明 · 仇英，台北故宫博物院藏（手卷） | 52680 × 2683 | [Commons](https://commons.wikimedia.org/wiki/File:Spring_Morning_in_the_Han_Palace.jpg) | 公有领域（PD-scan / PD-old-100） |
| xishan | 《溪山行旅图》北宋 · 范宽，台北故宫博物院藏（立轴，含装裱与诗塘） | 11105 × 24176 | [Commons](https://commons.wikimedia.org/wiki/File:%E8%B0%BF%E5%B1%B1%E8%A1%8C%E6%97%85%E5%9B%BE%E8%BD%B4.%E6%BA%AA%E5%B1%B1%E8%A1%8C%E6%97%85%E5%9B%BE.%E5%AE%8B.%E8%8C%83%E5%AE%BD.%E7%BB%A2%E6%9C%AC%E6%B5%85%E8%AE%BE%E8%89%B2.%E5%8F%B0%E5%8C%97%E6%95%85%E5%AE%AB%E5%8D%9A%E7%89%A9%E9%99%A2%E8%97%8F.jpg) | 公有领域（PD-Art / PD-old-100） |
| zaochun | 《早春图》北宋 · 郭熙，1072 年，台北故宫博物院藏（立轴） | 4283 × 6225 | [Commons](https://commons.wikimedia.org/wiki/File:%E6%97%A9%E6%98%A5%E5%9B%BE%E8%BD%B4.%E5%8C%97%E5%AE%8B.%E9%83%AD%E7%86%99%E7%BB%98.%E7%BB%A2%E6%9C%AC%E6%B5%85%E8%AE%BE%E8%89%B2.%E5%AE%8B%E7%A5%9E%E5%AE%97%E7%86%99%E5%AE%81%E4%BA%94%E5%B9%B4.%E5%8F%B0%E5%8C%97%E6%95%85%E5%AE%AB%E5%8D%9A%E7%89%A9%E9%99%A2%E8%97%8F.tif) | 公有领域（PD-Art / PD-old） |
| wanhe | 《万壑松风图》北宋 · 李唐，1124 年，台北故宫博物院藏（立轴） | 2210 × 2947 | [Commons](https://commons.wikimedia.org/wiki/File:Li_Tang_-_Wind_in_Pines_Among_a_Myriad_Valleys.jpg) | 公有领域（PD-Art / PD-old） |

考虑过但没收：张择端原本《清明上河图》（Commons 上最清晰的 38414 × 1800 版来源只写「百度贴吧」，出处不明，可能来自名画记）；《富春山居图》《江山秋色图》《韩熙载夜宴图》《洛神赋图》（Commons 上公有领域全卷高度都不到 1600 像素）。

## 动态场景

| id | 场景 | 来源 | 授权 |
| --- | --- | --- | --- |
| koi | 荷花锦鲤池：俯视荷塘，焦散光纹、卵石池岸、石灯笼、荷叶荷花、随风轻摆的草丛和蕨；八尾锦鲤各是一个品种（红白、大正三色、昭和三色、白写、山吹黄金、橙黄金、浅黄、秋翠） | 本站原创，WebGL2 着色器和 Canvas 代码绘制，无外部素材、无第三方库 | — |
| koipond | 碧水锦鲤：偏写实的池水 | [Himanshu-Sangshetti/koipond](https://github.com/Himanshu-Sangshetti/koipond)，提交 `bb87225` | MIT，[协议全文](scenes/licenses/koipond-LICENSE.txt) |
| nagomi | 像素锦鲤池：像素画风 | [msk1039/nagomi](https://github.com/msk1039/nagomi)，提交 `01e93a4` | **仅限非商用**，PolyForm Noncommercial 1.0.0，[协议全文](scenes/licenses/nagomi-LICENSE.txt)，Required Notice: Copyright 2026 Mayank Kadam (https://github.com/msk1039) |
| shanshui | 水墨十景：竹谷、飞鹤、索桥、云峰、红瀑、秋垒、金江、石桥、月湖、雪寺（视频） | [Leonxlnx/shanshui](https://github.com/Leonxlnx/shanshui)，v3 发布页的官方成片 | MIT，Copyright (c) 2026 Leonxlnx，[协议全文](scenes/licenses/shanshui-LICENSE.txt) |
| midautumn | 中秋水墨：白纸落墨、明月升山、小船点灯、雁行过月（视频） | [syydaniel/midautumn-shanshui](https://github.com/syydaniel/midautumn-shanshui)，提交 `cbbae57` | MIT，Copyright (c) 2026 syydaniel，[协议全文](scenes/licenses/midautumn-shanshui-LICENSE.txt) |

koipond 和 nagomi 只取了渲染核心，去掉了原来的界面、统计和声音，限 30 帧并降低了渲染分辨率；仓库里放的是打包产物，适配代码和打包脚本在 `tools/scenes/`（`build.sh` 会拉取上面固定的上游提交重新打包）。两者都内含 [three.js](https://github.com/mrdoob/three.js)（[MIT](scenes/licenses/three-LICENSE.txt)）。如果要把本站用于商业用途，必须先移除 nagomi。

### 水墨视频场景

两件都是 1920×1080、30 帧、H.264、无声的循环视频，由 `scenes/ink-video.js` 播放（引擎给的画布不用），铺满窗口，比例不同时居中裁切。相对原作的改动：

- 水墨十景（`scenes/shanshui.mp4`）：官方成片 60 帧 60 秒，一帧不丢按 30 帧播放，即放慢一倍，每幅约 12 秒，一轮 2 分钟；石桥那幅水面倒影里两条贴图边缘细线做了插值修补；开头 1.8 秒从片尾的白纸淡入，循环不跳；去掉声音
- 中秋水墨（`scenes/midautumn.mp4`）：原片是 1080×1920 竖屏。这里用作者的 `scene.glsl` 直接按 16:9 渲染（2 倍超采样），两侧的山、云、水面由同一个着色器自然延展，没有黑边；另外按宽屏放宽了暗角，结尾由淡到黑改为淡回开头的白纸；去掉声音，速度不变，一轮 30 秒

### 航拍实景

八段真实拍摄的航拍视频，卡片左上角标「航拍实景」（`paintings.js` 里的 `cat` 字段），同样由 `scenes/ink-video.js` 播放：

| id | 场景 | 来源 | 授权 |
| --- | --- | --- | --- |
| aerial-peak | 峰峦草坡：山峰与金色草坡 | [Coverr](https://coverr.co/videos/overlooking-the-mountains-b1u9fiuohy) | Coverr 免费许可，[说明](scenes/licenses/coverr-LICENSE.txt) |
| aerial-senja | 挪威山湖：挪威 Senja 秋日湖山 | [Coverr](https://coverr.co/videos/mountains-in-senja-lemjdmcahp) | Coverr 免费许可，[说明](scenes/licenses/coverr-LICENSE.txt) |
| aerial-island | 碧海孤岛：热带海岛与浅滩 | [Coverr](https://coverr.co/videos/desert-island-rbifbazz2k) | Coverr 免费许可，[说明](scenes/licenses/coverr-LICENSE.txt) |
| aerial-cliff | 海岸崖壁：葡萄牙 Pinhão 海滩 | [Coverr](https://coverr.co/videos/cliffs-on-praia-do-pinhao-beach-0d18lxyezg) | Coverr 免费许可，[说明](scenes/licenses/coverr-LICENSE.txt) |
| aerial-lake | 碧湖群山：林海、碧湖与远山 | [Mixkit](https://mixkit.co/free-stock-video/turquoise-blue-water-bay-from-above-5008/) | Mixkit 免费许可，[说明](scenes/licenses/mixkit-LICENSE.txt) |
| aerial-snow | 雪山云海：雪林、云海与雪峰 | [Mixkit](https://mixkit.co/free-stock-video/beautiful-landscape-of-snowy-mountains-aerial-3365/) | Mixkit 免费许可，[说明](scenes/licenses/mixkit-LICENSE.txt) |
| aerial-forest | 雾中森林：晨雾里的山林 | [Mixkit](https://mixkit.co/free-stock-video/slow-aerial-tour-through-a-mist-covered-forest-28342/) | Mixkit 免费许可，[说明](scenes/licenses/mixkit-LICENSE.txt) |
| aerial-ice | 冰川浮冰：冰湖上的浮冰 | [Mixkit](https://mixkit.co/free-stock-video/aerial-view-of-arctic-glacier-ice-floes-48402/) | Mixkit 免费许可，[说明](scenes/licenses/mixkit-LICENSE.txt) |

Coverr 和 Mixkit 的素材数据里没有给出拍摄者姓名，所以只标平台和原页面。两家都允许免费下载、修改并用在网站上，不强制署名；都不允许把素材单独出售，或收集成素材库再提供给别人。这些视频不适用本仓库其他内容的授权，要另作他用请到原页面查看许可。

相对原片的改动：统一成 1920×1080、30 帧、H.264，去掉声音；24 / 25 帧的原片用运动补帧转成 30 帧，速度不变；结尾 1.5 秒叠化回开头，循环不跳。`aerial-ice` 的原片只有 1280×720，是放大的，近看会软一些。

### 新增一个场景

1. 写 `scenes/<id>.js`，注册 `window.SCENES['<id>'] = canvas => ({ pause(停), resize(), destroy(), tap(x, y) })`。画布已铺满窗口；`tap` 可省；不支持时返回 `null`；`destroy` 里要停掉循环、移除监听、释放显存
2. 截一张 720×480 的实际画面存成 `scenes/<id>-thumb.jpg`
3. 在 `paintings.js` 加一行 `type: 'scene'`，写上 `group`（所属大类，取文件开头 `GROUPS` 里的 id）、 `script`、`thumb`、`dur`（轮播停留秒数）、`license`，有出处的写 `source`；视频类场景加 `tag: '视频'`；航拍视频再加 `cat: '航拍实景'`，并把文件名登记到 `scenes/ink-video.js`

## 新增一幅名画

1. 下载公有领域原图（Commons 请带 User-Agent、放慢速度）
2. 切瓦片和缩略图：

   ```
   tools/make_tiles.sh <原图> <id>
   ```

   脚本自动判断横幅 / 竖幅：横幅切成宽 1024 的竖条，默认高度档位 1600、800；竖幅切成高 1024 的横条，默认宽度档位 3200、1600。也可以在 id 后面自己写档位。缩略图取景位置用 `THUMB_AT=0~1` 调（沿长边的比例）。CMYK 原图会先转成 sRGB。需要 macOS 自带的 `sips` 和 ImageMagick 7（`magick`）
3. 脚本最后会打印一行清单，粘到 `paintings.js` 里，`group` 已是 `painting`（名画长卷），补上名称、作者朝代、介绍、来源链接和授权，提交推送即可

## 性能设计

- 选择页只加载每幅一张 720×480 的缩略图（约 50–130KB，懒加载）
- 展示页按「窗口高度（手卷）或宽度（立轴）× 设备像素比」挑最小够用的瓦片档位，只加载视口前后各半屏内的瓦片，更远的从 DOM 移除并释放；离开展示页或换画时全部释放，动画循环也停掉
- 平移只改一个容器的 `transform: translate3d`，`requestAnimationFrame` 驱动，位置对齐到设备像素；名画不用 WebGL
- 水墨和航拍视频只在进入时才下载，由浏览器解码；页面隐藏或暂停时停播，离开时移除并释放
- 动态场景的脚本只在进入时才加载；限 30 帧、限制渲染像素数；页面隐藏或暂停时停止循环，离开时销毁画布并释放 WebGL 上下文
- 全部瓦片约 70MB

## 截图

线上页面，1920×1080 窗口，2 倍像素比：

选择页 ![](screenshots/gallery.jpg)

荷花锦鲤池，间隔 5 秒：
![](screenshots/koi-1.jpg)
![](screenshots/koi-2.jpg)

碧水锦鲤：
![](screenshots/koipond.jpg)

像素锦鲤池：
![](screenshots/nagomi.jpg)

清明上河图（清院本），间隔 5 秒：
![](screenshots/qingming-1.jpg)
![](screenshots/qingming-2.jpg)

溪山行旅图（立轴，从上往下），间隔 5 秒：
![](screenshots/xishan-1.jpg)
![](screenshots/xishan-2.jpg)


水墨十景（月湖、石桥）：
![](screenshots/shanshui-1.jpg)
![](screenshots/shanshui-2.jpg)

中秋水墨（开头落墨、雁行过月）：
![](screenshots/midautumn-1.jpg)
![](screenshots/midautumn-2.jpg)
