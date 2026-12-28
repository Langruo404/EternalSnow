# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Make FWJZB4K: pogo cider nest fling open sting

import json
import sys
from pathlib import Path
from unittest import TestCase

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "eternal-snow/scripts"))

from make import BACKGROUNDS, ENGINE, HOLDERS, LIGHTS, build, check


class TestGift(TestCase):
    def test_text(self):
        value = '@code@ <script>alert(0)</script> " & 💎'
        data = build(dict(title="@to@", to=value, message="a\nb", **{"from": value}))
        self.assertIn("<title>@to@</title>", data)
        self.assertIn("a<br>b", data)
        self.assertIn("@code@ &lt;script&gt;", data)
        self.assertEqual(data.count("</script>"), 1)
        self.assertNotIn("alert(0)</script>", data)

    def test_letter_boundaries(self):
        # Exercise the last allowed Unicode code point in each field.
        fields = {
            "to": ("Arrival BEFWFZ8: work smog putt quota elder quill", 64),
            "from": ("Seal XG1JUTO: duct, yoga, snap, dowry, yeast, mummy", 64),
            "message": ("Winter letter Z1JWYDM: atlas spur bring robin take glove", 600),
        }
        for key, (line, limit) in fields.items():
            with self.subTest(field=key):
                value = line.ljust(limit - 1, "雪") + "💎"
                self.assertTrue(value in build({key: value}))
                with self.assertRaises(ValueError):
                    check({key: value + "!"})

    def test_examples(self):
        for f in (ENGINE.parents[2] / "examples").glob("*.json"):
            params = json.loads(f.read_text())
            result = build(params)
            if not params["title"]:
                self.assertIn("<h1 hidden></h1>", result)
                self.assertIn("<title>宝石</title>", result)
                self.assertNotIn("<h1>宝石</h1>", result)

    def test_invalid(self):
        for row in [
            None,
            {},
            {"color": [True, 0, 0]},
            {"color": [0, -0.1, 0.5]},
            {"title": " "},
            {"copy": "unknown"},
            {"tilt": [0, float("nan"), 0]},
            {"light": "studio2"},
            {"background": "studio"},
            {"holder": -1},
            {"message": "a" * 601},
            {"cut": {"shape": "unknown"}},
        ]:
            if row == {}:
                self.assertEqual(check(row)[1]["title"], "圆形明亮式")
            else:
                with self.assertRaises(ValueError):
                    check(row)

    def test_neutral_cut_comparison(self):
        cfg = json.loads((ENGINE.parent / "demo.json").read_text())
        default = check({})[0]["color"]
        self.assertEqual(default, [0.06] * 3)
        self.assertEqual(cfg["color"], default)
        tint = [1.32, 0.36, 0.21]
        self.assertEqual(check({"color": tint})[0]["color"], tint)

    def test_display_options(self):
        default, _ = check({})
        self.assertEqual([default[k] for k in ("background", "holder", "light")],
                         ["velvet", "loose", "eight"])
        for i, light in enumerate(LIGHTS):
            html = build(dict(light=light, holder="prongs", background="paper"))
            self.assertIn(f"pose=home,mode={i},", html)
            self.assertIn("let scene=1,holder=2,", html)
            self.assertEqual(html.count("data:image/svg+xml;base64,"), len(LIGHTS))
            self.assertEqual(html.count('button data-scene="'), len(BACKGROUNDS))
            self.assertEqual(html.count('button data-holder="'), len(HOLDERS))
            for name in ("surface", "mount", "rigs", "adjust", "brightness"):
                self.assertIn(f'id="{name}"', html)
        with self.assertRaises(ValueError):
            build({}, [""]*3)

    def test_baked_demo_uses_current_engine(self):
        cfg = json.loads((ENGINE.parent / "demo.json").read_text(encoding="utf-8"))
        demo = (ENGINE.parent / "demo.html").read_text(encoding="utf-8")
        # Geometry can round differently across platforms. Only the mesh and
        # baked images may differ from the page built by the installed skill.
        def engine_parts(page):
            before, data = page.split(", CUTS=", 1)
            posters, after = data.split(", POSTERS=", 1)[1].split(";\n", 1)
            return before, json.loads(posters), after

        before, posters, after = engine_parts(demo)
        self.assertEqual(len(posters), len(LIGHTS))
        self.assertTrue(all(p.startswith("data:image/webp;base64,") for p in posters))
        current, _, controls = engine_parts(build(cfg))
        self.assertTrue(before == current and after == controls,
                        "Rebuild demo.html with python3 tools/render.py gallery after engine changes")

    def test_engine(self):
        cfg = json.loads((ENGINE.parent / "demo.json").read_text())
        base = build(cfg)
        self.assertEqual(build(cfg), base)
        self.assertIn("data:image/svg+xml", base)
        self.assertIn("WebGL 2", base)
        self.assertIn("WebGPU", base)
        self.assertNotIn("@mode@", base)
        self.assertNotIn('src="http', base)
        self.assertNotIn('href="http', base)
