"""Optional offline WebGL proof sheet and five baked home views. Needs Playwright."""

import argparse
import base64
import json
import os
from pathlib import Path

from make import LIGHTS, build, check, uri


def samples(browser, params, views, n=400):
    page = browser.new_page()
    try:
        # Offscreen draws should never start a second, interactive renderer.
        source = build(dict(params, message="preview"))
        marker = "\n})();"
        if source.count(marker) != 1:
            raise RuntimeError("Unexpected renderer entry point")
        page.set_content(source.replace(marker, "\nwindow.test={createGL,front,turn};})();"))
        images = page.evaluate(
            """async ([views,n])=>{
          const {createGL,front,turn}=window.test, canvas=document.createElement('canvas');
          const gl=await createGL(canvas,()=>{});
          const result=[];
          for(const [mode,angles] of views){
            const pose=turn(front,...angles);
            for(let sample=0;sample<5;sample++)
              await gl.draw({pose,mode,size:n,view:2*n,refine:true,sample,
                save:sample===4?c=>result.push(c.toDataURL('image/webp',.96)):null});
          }
          return result;
        }""",
            [views, n],
        )
        if not all(s.startswith("data:image/webp;base64,") for s in images):
            raise RuntimeError("No WebP support")
        return [base64.b64decode(s.split(",")[1]) for s in images]
    finally:
        page.close()


def opening(browser, cfg):
    """Include the CSS surface, material fill and the fitted grip in the Home tile."""
    page = browser.new_page(
        viewport={"width": 900, "height": 800}, offline=True, reduced_motion="reduce"
    )
    try:
        source = build(dict(cfg, to="", message="", **{"from": ""}))
        page.set_content(source.replace(
            "\n})();",
            "\nwindow.settled=()=>unavailable || (device && !loading && !busy && !dirty);})();",
        ))
        page.wait_for_function("window.settled()")
        if not page.is_visible("canvas"):
            raise RuntimeError("Cannot check the configured display without a working GPU backend")
        box = page.locator("#stone").bounding_box()
        margin = box["width"] * .048
        clip = dict(x=box["x"]-margin, y=box["y"]-margin,
                    width=box["width"]+2*margin, height=box["height"]+2*margin)
        return uri("png", page.screenshot(clip=clip, style="header,footer,#tools{visibility:hidden}"))
    finally:
        page.close()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("recipe", type=Path)
    p.add_argument("--sheet", type=Path, help="new .jpg proof sheet")
    p.add_argument("--bake", type=Path, help="new .html with five baked home views")
    p.add_argument("--vulkan", action="store_true", help="use native Vulkan via ANGLE on Linux")
    opt = p.parse_args()
    if not (opt.sheet or opt.bake):
        p.error("specify --sheet or --bake")
    for dest, suffix in [(opt.sheet, ".jpg"), (opt.bake, ".html")]:
        if dest:
            if dest.suffix.lower() != suffix or dest.exists():
                p.error(f"choose a new {suffix} file")
            dest.parent.mkdir(parents=True, exist_ok=True)
    cfg, _ = check(json.loads(opt.recipe.read_text(encoding="utf-8-sig")))
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        p.error("Optional preview needs Playwright and Chromium. make.py works without them.")
    with sync_playwright() as play:
        flags = (
            [
                "--ignore-gpu-blocklist",
                "--use-angle=vulkan",
                "--use-vulkan=native",
                "--enable-features=Vulkan",
            ]
            if opt.vulkan
            else ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        )
        b = play.chromium.launch(executable_path=os.getenv("CHROME"), args=flags)
        if opt.sheet:
            poses = [(0, [i, 0, 0]) for i in (0, 9, 25)]
            images = [uri("webp", d) for d in samples(b, cfg, poses)]
            images.append(opening(b, cfg))
            sheet = b.new_page(viewport={"width": 1280, "height": 360})
            tags = "".join(
                '<figure><img src="'
                + d
                + '"><figcaption>'
                + title
                + "</figcaption></figure>"
                for d, title in zip(images, ["0°", "9°", "25°", "Home"])
            )
            sheet.set_content(
                """<style>body{margin:0;background:#0f141d;color:#bed3e7;display:flex}
figure{width:320px;margin:0;text-align:center;overflow:hidden}
img{display:block;width:592px;margin:-136px}figure:last-child img{width:320px;height:320px;margin:0}</style>"""
                + tags
            )
            sheet.evaluate("Promise.all(Array.from(document.images,i=>i.decode()))")
            with opt.sheet.open("xb") as f:
                f.write(sheet.screenshot(type="jpeg", quality=95))
            print(opt.sheet)
        if opt.bake:
            images = samples(b, cfg, [(i, cfg["tilt"]) for i in range(len(LIGHTS))], 1032)
            with opt.bake.open("x", encoding="utf-8") as f:
                f.write(build(cfg, [uri("webp", s) for s in images]))
            print(opt.bake)
        b.close()


if __name__ == "__main__":
    main()
