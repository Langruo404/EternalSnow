<!-- AI agent 请先读仓库根目录的 agent_readme.md，内有仓库说明和部署步骤。 -->

<a href="https://langruo404.github.io/EternalSnow/index.html">
  <picture>
    <source media="(max-width: 560px) and (prefers-reduced-motion: reduce)" srcset="media/social.jpg">
    <source media="(prefers-reduced-motion: reduce)" srcset="media/cover.jpg">
    <source media="(max-width: 560px)" srcset="media/ever-mobile.webp">
    <img src="media/ever.webp" alt="Personal Gem · 永雪 EternalSnow，点开转一转这颗宝石" width="100%">
  </picture>
</a>

<picture>
  <source media="(max-width: 640px)" srcset="media/studio-mobile.png">
  <img src="media/studio.png" alt="一个开放的宝石工作室，和 AI 还有其他同伴一起，亲手雕刻并欣赏属于自己的宝石。" width="100%">
</picture>

## 永雪EternalSnow Personal Gem
包括 [引导skill](eternal-snow/SKILL.md)，[webui](https://langruo404.github.io/EternalSnow/workshop.html) 和 [图形渲染加速算法包](eternal-snow/assets/engine/)，帮助处理繁杂的部署和计算细节，辅助 user 专注于艺术呈现和宝石设计。

<p align="center">
<a href="https://langruo404.github.io/EternalSnow/personal-gem.zip">下载以上完整资源包</a>
</p>

## 界面和渲染性能展示


[![黑色丝绒上的永雪，正面能看到六角雪花](media/snow-face.webp)](https://langruo404.github.io/EternalSnow/index.html)

（点击图片可以直接在线查看）

<p align="center">
  <a href="https://langruo404.github.io/EternalSnow/spring.html#gem"><img width="32%" src="media/spring.jpg" alt="等春天，淡粉紫的五重花形"></a>
  <a href="https://langruo404.github.io/EternalSnow/tide.html#gem"><img width="32%" src="media/tide.jpg" alt="潮汐，无色的七重花形"></a>
  <a href="https://langruo404.github.io/EternalSnow/lantern.html#gem"><img width="32%" src="media/lantern.jpg" alt="冬灯，切掉三个尖角的三角形"></a>
</p>

### 多种背景

[![从侧面看永雪，蓝色的光落在宝石纸上](media/snow-paper.webp)](https://langruo404.github.io/EternalSnow/index.html#paper)

预设包括以下几种常用的珠宝展示背景。

[![同一角度和光照下的永雪，依次放在黑色丝绒、白色宝石纸、鸽灰麂皮绒、象牙色细纹皮、磨砂玻璃透光台和虚化鉴赏台上](media/snow-backgrounds.webp)](https://langruo404.github.io/EternalSnow/index.html#surfaces)

背景打光强度可单独调节。

[![调亮白色宝石纸的背景补光](media/snow-fill.webp)](https://langruo404.github.io/EternalSnow/index.html#fill)

### 夹持和镶嵌效果

[![珠宝镊子夹住永雪的腰棱](media/snow-tweezers.webp)](https://langruo404.github.io/EternalSnow/index.html#tweezers)

[![金色四爪镶座上的永雪](media/snow-mount.webp)](https://langruo404.github.io/EternalSnow/index.html#prongs)

### 专业级珠宝布光 · 六灯 / 八灯

[![八灯布光，可以调节方位、角宽、灯强和环境光](media/snow-lights.webp)](https://langruo404.github.io/EternalSnow/index.html#lights)

### 帧率调节和自动测速

[![帧率上限与测速](media/snow-fps.webp)](https://langruo404.github.io/EternalSnow/index.html#fps)

[转一转「永雪」](https://langruo404.github.io/EternalSnow/index.html#spin) · [试试完整的展示页面](https://langruo404.github.io/EternalSnow/index.html#gem)

## 怎样做一颗属于自己的宝石？

<p align="center">
  <a href="https://langruo404.github.io/EternalSnow/spring.html#gem"><img width="32%" src="media/spring.jpg" alt="等春天，淡粉紫的五重花形"></a>
  <a href="https://langruo404.github.io/EternalSnow/tide.html#gem"><img width="32%" src="media/tide.jpg" alt="潮汐，无色的七重花形"></a>
  <a href="https://langruo404.github.io/EternalSnow/lantern.html#gem"><img width="32%" src="media/lantern.jpg" alt="冬灯，切掉三个尖角的三角形"></a>
</p>

用 Codex 或者任意带有 agentic harness （包括chatgpt 聊天端，gemini web 和deepseek） 打开该仓库链接，或者下载 [eternal-snow](eternal-snow/) **整个文件夹** （包含渲染和网页资产）后用本地客户端打开。skill 会给 ai 提供初始的沟通入口和交流引导，正常聊天跟着做即可。

搓出来的数据可以自选导出 `.json`，供二次更改。

实例定制切工：

[等春天](examples/spring.json) | [潮汐](eternal-snow/assets/demo.json) | [冬灯](examples/lantern.json) | [等春天 × 冬灯](https://langruo404.github.io/EternalSnow/rose.html#gem)<br>
[六种切工对照](eternal-snow/assets/cuts.jpg)

### 物理模拟和渲染加速

<a href="https://langruo404.github.io/EternalSnow/workshop.html#spectrum">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="media/optics.jpg">
    <img src="media/optics.webp" alt="同一颗潮汐转动时的刻面、射灯下的宝石和落在桌面上的彩色光斑" width="100%">
  </picture>
</a>

**光路模型**　光栅化确定入射点，宝石内部按 R、G、B 三个波段独立求交，折射率分别为 1.589、1.594、1.602。各次界面相交按 Fresnel 系数分配反射与透射能量，沿光程累积吸收。单波段剩余权重低于 10⁻³ 或达到 64 次内部求交时终止追踪。

**采样与调度**　[桌面焦散](https://langruo404.github.io/EternalSnow/workshop.html#spectrum)采用正向光线追踪，光照贴图固定为 448 × 448。交互期间每帧追踪 24,576 条光线。输入停止 145 ms 后，以 393,216 条光线重建一次焦散贴图，供宝石的 5 次抖动采样复用。累积完成后停止绘制。

#### 预烘焙性能对照

「潮汐」同一配方，RTX 4060 Laptop，Chromium 153，WebGL 2，1280 × 800，DPR 1，60 Hz。每组独立运行 3 次，取中位数。

| 指标 | 实时渲染 | 预烘焙首图 |
| --- | ---: | ---: |
| 打开信封至首图显示 | 201 ms | 21 ms |
| 首次拖动至 GPU 绘制完成 | 8 ms | 48 ms |
| 持续旋转帧率（448 × 448） | 60 FPS | 60 FPS |
| 单文件体积 | 0.60 MB | 4.26 MB |

预烘焙将首图延迟降低 89.6%，将实时渲染器初始化推迟至首次交互，首次拖动延迟增加 40 ms。[测试脚本](tests/bench.py)

#### 光路分歧与数值验证

五重花形切工，512 × 512 采样网格。固定相机与材质，水平相邻两个采样点的内部求交次数分别为 **(5, 5, 5)** 和 **(53, 43, 5)**。红、绿两路分别多发生 48 次和 38 次全反射。相邻像素直接复用完整光路会丢失该处的色散差异。

[![从白圈处追踪红绿蓝三路光，分别碰到内壁 5 次](media/ray-0.jpg)](https://langruo404.github.io/EternalSnow/workshop.html#ray)
[![向右挪一个像素，红绿蓝三路光分别碰到内壁 53、43、5 次](media/ray-1.jpg)](https://langruo404.github.io/EternalSnow/workshop.html#next)

[采样点 (351, 210)](https://langruo404.github.io/EternalSnow/workshop.html#ray) · [采样点 (352, 210)](https://langruo404.github.io/EternalSnow/workshop.html#next)

[CPU 光路验证](tests/optics.py)覆盖 7 种几何、10,752 条分波段路径。前 64 步累计 97,043 次内部求交，其中 61,834 次全反射。未检出漏交、越界或连续命中同一刻面。[展示回归测试](tests/display.py)覆盖 630 种切工、布光、背景与夹持组合。

[切工参数](eternal-snow/references/cuts.md) · [颜色和灯光](eternal-snow/references/build.md)

## Contributions

| 作者 | 贡献 |
| --- | --- |
| 朗若 | 「永雪」原作、雪花切工与刻纹建模、初版光路模拟 |
| kirisawa_subaru | 渲染优化、交互与展示环境、网页试切台、Skill 与测试 |

[海报](media/README.md) · [MITNC-1.1](LICENSE)
