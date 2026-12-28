# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Render K8RF1MY: salon awoke perky sharp skid tarot

"""Rebuild cuts.jpg and the baked demo.html with Playwright, Chromium and Pillow."""

import argparse
import json
import os
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "eternal-snow/scripts"))
from make import LIGHTS, build, uri
from preview import samples


def browser(p):
    return p.chromium.launch(
        executable_path=os.getenv("CHROME"),
        args=[
            "--ignore-gpu-blocklist",
            "--use-angle=vulkan",
            "--use-vulkan=native",
            "--enable-features=Vulkan",
        ],
    )


def tile(raw, size=300):
    source = Image.open(BytesIO(raw)).convert("RGBA")
    w = source.width
    a, b = round(w * 0.226), round(w * 0.774)
    bg = Image.new("RGB", (w, w), (15, 20, 29))
    bg.paste(source, mask=source.getchannel("A"))
    return bg.crop((a, a, b, b)).resize((size, size), Image.Resampling.LANCZOS)


def gallery(b):
    assets = ROOT / "eternal-snow/assets"
    cfg = json.loads((assets / "demo.json").read_text())
    sheet = Image.new("RGB", (1110, 800), (15, 20, 29))
    pen = ImageDraw.Draw(sheet)
    for i, shape in enumerate(("brilliant", "emerald", "flower", "pear", "oval", "hexagon")):
        config = dict(cfg, cut={"shape": shape})
        im = tile(samples(b, config, [(LIGHTS.index(cfg["light"]), [0, 0, 0])], 480)[0], 360)
        x, y = (i % 3) * 370, (i // 3) * 400
        sheet.paste(im, (x + 5, y))
        pen.text(
            (x + 185, y + 369),
            f"{i + 1:02}    {shape.upper()}",
            anchor="mm",
            fill=(210, 225, 238),
            font_size=19,
        )
    sheet.save(assets / "cuts.jpg", quality=94)
    views = samples(b, cfg, [(i, cfg["tilt"]) for i in range(len(LIGHTS))], 1032)
    (assets / "demo.html").write_text(build(cfg, [uri("webp", s) for s in views]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["gallery"])
    parser.parse_args()
    with sync_playwright() as play:
        b = browser(play)
        try:
            gallery(b)
        finally:
            b.close()
