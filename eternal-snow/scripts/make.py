"""Build one editable recipe into a self-contained, offline gift page."""

import argparse
import base64
import html
import json
import math
import re
import struct
from pathlib import Path

from facets import make_cut

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "assets" / "engine"
LIGHTS = ("studio", "diffuse", "spot", "six", "eight")
BACKGROUNDS = ("velvet", "paper", "suede", "leather", "lightbox", "bench")
HOLDERS = ("loose", "tweezers", "prongs")


def check(params):
    if not isinstance(params, dict):
        raise ValueError("配方需为 JSON 对象")  # noqa: TRY004 - JSON content error
    config = dict(
        title="微光",
        to="",
        message="",
        cut={},
        color=[0.06, 0.06, 0.06],
        light="eight",
        background="velvet",
        holder="loose",
        tilt=[-4, -5, -6],
        **{"from": ""},
    )
    unknown = set(params) - set(config)
    if unknown:
        raise ValueError("未知字段 " + ", ".join(sorted(unknown)))
    config.update(params)
    for name, limit in [("title", 24), ("to", 64), ("from", 64), ("message", 600)]:
        text = config[name]
        if not isinstance(text, str) or len(text) > limit or "\0" in text:
            raise ValueError(f"{name} 需要不超过 {limit} 个字符的文字")
    if config["title"] and (
        not config["title"].strip() or "\n" in config["title"] or "\r" in config["title"]
    ):
        raise ValueError("请给宝石取一个单行名字")
    for key, choices in (("light", LIGHTS), ("background", BACKGROUNDS), ("holder", HOLDERS)):
        if config[key] not in choices:
            raise ValueError(key + " 可选 " + " / ".join(choices))
    for name, lo, hi in [("color", 0, 4), ("tilt", -360, 360)]:
        a = config[name]
        if (
            not isinstance(a, list)
            or len(a) != 3
            or not all(type(x) in (float, int) and lo <= x <= hi for x in a)
        ):
            raise ValueError(f"{name} 需要三个 {lo} 至 {hi} 的数字")
    return config, make_cut(config["cut"])


def uri(kind, data):
    return "data:image/" + kind + ";base64," + base64.b64encode(data).decode("ascii")


def silhouette(mesh, config):
    """Offline fallback for devices without either graphics API."""
    verts = list(struct.iter_unpack("<6f", base64.b64decode(mesh["vertices"])))

    def rotate(a, b, r):
        c, s = math.cos(math.radians(r)), math.sin(math.radians(r))
        return a * c - b * s, a * s + b * c

    def transform(x, y, z):
        rx, ry, rz = config["tilt"]
        x, y = rotate(x, y, rz)
        y, z = rotate(y, z, ry)
        z, x = rotate(z, x, rx)
        return x, y, z

    faces = []
    for start in range(0, len(verts), 3):
        a, b, c = verts[start : start + 3]
        x, y, z = transform(*a[3:])
        if z <= 0:
            continue
        xy = [transform(*v[:3]) for v in (a, b, c)]
        faces.append((x, y, z, " ".join(f"{u * 465:.2f},{-v * 465:.2f}" for u, v, _ in xy)))
    for dx, dy in ((-0.6, 0.5), (-0.9, 0.2), (0.6, 0.3), (-0.42, -0.8), (0.23, 0.94)):
        out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1000 -1000 2000 2000">']
        for x, y, z, pts in faces:
            l = 0.2 + 0.7 * abs(x * dx + y * dy + z * 0.43) + 0.17 * math.cos(14 * x - 18 * y)
            fill = "#" + "".join(
                f"{min(255, int(24 + 243 * l * math.exp(-v * 0.88))):02x}" for v in config["color"]
            )
            out.append(f'<polygon points="{pts}" fill="{fill}" stroke="{fill}" stroke-width="1.5"/>')
        yield uri("svg+xml", ("".join(out) + "</svg>").encode())


def build(params, posters=None):
    config, mesh = check(params)

    def read(name):
        return (ENGINE / name).read_text(encoding="utf-8")

    shaders = {
        p.name: read(p.name)
        for p in sorted(ENGINE.iterdir())
        if p.suffix in {".wgsl", ".vert", ".frag", ".glsl"}
    }
    fields = {
        "shaders": shaders,
        "cut": [mesh],
        "mode": LIGHTS.index(config["light"]),
        "scene": BACKGROUNDS.index(config["background"]),
        "holder": HOLDERS.index(config["holder"]),
        "tilt": config["tilt"],
        "materials": [["gem", config["color"], ""]],
        "posters": list(silhouette(mesh, config)) if posters is None else posters,
    }
    if len(fields["posters"]) != len(LIGHTS):
        raise ValueError("每种灯光都需要对应的预览图")
    stages = ("renderer", "lighting", "display", "webgl", "webgpu", "menu", "control")
    js = "\n".join(read(f + ".js") for f in stages)

    def js_field(m):
        return json.dumps(fields[m[1]], allow_nan=False, separators=(",", ":")).replace("<", r"\u003c")

    js = re.sub(r"@([a-z]+)@", js_field, js)
    css = read("style.css") + "\n" + read("backdrops.css")
    for texture in ("velvet", "paper", "suede", "leather"):
        data = (ENGINE / (texture + ".webp")).read_bytes()
        css = css.replace(f"@{texture}@", base64.b64encode(data).decode("ascii"))
    values = {
        k: html.escape(config[k]).replace("\n", "<br>") for k in ["title", "to", "from", "message"]
    }
    values.update(css=css, code=js, license=(ROOT / "LICENSE").read_text(encoding="utf-8"))
    template = read("page.htm")
    if not config["title"]:
        template = template.replace("<h1>@title@</h1>", "<h1 hidden></h1>")
        values["title"] = "宝石"
    # Single pass so literal @tokens@ in letters survive unchanged.
    return re.sub(r"@([a-z]+)@", lambda m: values[m[1]], template)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", type=Path, help="UTF-8 JSON")
    parser.add_argument("--out", type=Path, required=True, help="output .html")
    parser.add_argument("--force", action="store_true", help="replace existing HTML")
    args = parser.parse_args()
    try:
        if args.out.suffix.lower() != ".html" or args.recipe.resolve() == args.out.resolve():
            raise ValueError("请指定独立的 .html 输出路径")
        data = build(json.loads(args.recipe.read_text(encoding="utf-8-sig")))
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("w" if args.force else "x", encoding="utf-8") as f:
            f.write(data)
        print(f"{args.out}  {len(data.encode()):,} bytes")
    except (OSError, ValueError, OverflowError) as e:
        parser.error(str(e))


if __name__ == "__main__":
    main()
