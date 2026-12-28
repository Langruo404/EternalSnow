# 永雪EternalSnow Personal Gem

## 是否适用

输入 JSON（切工、颜色、灯光、可选信件），输出可离线打开的单文件 HTML。转动宝石或换灯时，浏览器实时计算折射、色散和桌面焦散，无需后端或 API 密钥。

先看[六种切工](eternal-snow/assets/cuts.jpg)，或用浏览器打开 `docs/index.html` 试转「永雪」。生成器支持六类参数化切工和自定义凸多面体。「永雪」使用独立的实时刻纹模型，通用生成器不支持雪花凹刻。许可见 [MITNC-1.1](LICENSE)。

## 按目标部署

以下路径均相对仓库根目录。

**本地试切**　打开 `docs/workshop.html`。若使用[完整资源包](docs/personal-gem.zip)，打开解压目录下的 `workshop.html`。实时预览需要 WebGL 2。

**接入 AI 客户端**　把整个 `eternal-snow/` 放入客户端的技能目录。仅在当前会话制作时，直接读 [SKILL.md](eternal-snow/SKILL.md) 即可。

**生成礼物**　Python 3.9+，仅需标准库。定制时将示例替换为[用户配方](eternal-snow/references/build.md)。断网打开输出，验证拆信、拖动和换灯，交付 HTML 和 JSON。

```sh
python3 eternal-snow/scripts/make.py eternal-snow/assets/demo.json --out out/gem.html
```

**发布网站**　静态托管整个 `docs/`（GitHub Pages 选 `main` 的 `/docs`）。如需将 README 链接改为线上地址，发布前用实际 HTTPS 站点根地址运行下方命令，提交更新后的 README 和 `docs/`。

```sh
python3 tools/pages.py --url https://OWNER.github.io/REPO/
```

子路径部署时，将脚本输出的规则合并到域名根目录的 `robots.txt`。从线上 README 进入试切台，验证换色和导出。含私人信件的 JSON 和 HTML 留在公开目录外。
