# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Facets 2APCLAO: islam quilt fact depth drift punch

"""Check the emitted binary geometry as a consumer, including both hit paths."""

import base64
import json
import math
import random
import struct
import sys
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "eternal-snow" / "scripts"))
from facets import make_cut

SHAPES = ("brilliant", "oval", "emerald", "hexagon", "pear", "flower")
CUSTOM = {
    "shape": "custom",
    "planes": [
        [1, 1, 1, 1],
        [1, -1, 1, 1],
        [-1, 1, 1, 1],
        [-1, -1, 1, 1],
        [1, 1, -1, 1],
        [1, -1, -1, 1],
        [-1, 1, -1, 1],
        [-1, -1, -1, 1],
        [0, 0, 1, 0.55],
    ],
}


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def unpack(cut, key, width):
    raw = base64.b64decode(cut[key], validate=True)
    return list(struct.iter_unpack(f"<{width}f", raw))


class FacetTests(unittest.TestCase):
    def test_public_contract(self):
        self.assertEqual(make_cut({}), make_cut({"shape": "brilliant"}))
        for spec in [{"shape": s} for s in SHAPES] + [
            CUSTOM,
            {
                "shape": "flower",
                "symmetry": 8,
                "table": 0.48743607704660585,
                "pavilion": 42.395245496699964,
            },
        ]:
            with self.subTest(spec=spec):
                cut = make_cut(spec)
                self.assertEqual(
                    set(cut), {"title", "hull", "split", "engraved", "tree", "tri", "vertices"}
                )
                self.assertFalse(cut["engraved"])
                self.assertTrue(cut["title"])
                json.dumps(cut, allow_nan=False)
                self.check_geometry(cut)

    def check_geometry(self, cut):
        hull = cut["hull"]
        tree = unpack(cut, "tree", 8)
        tri = unpack(cut, "tri", 12)
        vertices = unpack(cut, "vertices", 6)
        self.assertEqual(len(vertices), 3 * len(tri))
        self.assertEqual(cut["split"], len(tree))
        self.assertEqual(tree[0][7], len(tree))
        points = {v[:3] for v in vertices}
        radius = max(math.hypot(*p) for p in points)
        self.assertTrue(0.94599 < radius <= 0.946)
        for f in hull:
            self.assertAlmostEqual(math.hypot(*f[:3]), 1)
            self.assertAlmostEqual(max(dot(p, f) for p in points), f[3], delta=2e-7)

        edges = Counter()
        for i, row in enumerate(tri):
            vs = vertices[3 * i : 3 * i + 3]
            a, b, c = [v[:3] for v in vs]
            edges.update([(a, b), (b, c), (c, a)])
            u, v = sub(b, a), sub(c, a)
            cross = (
                u[1] * v[2] - u[2] * v[1],
                u[2] * v[0] - u[0] * v[2],
                u[0] * v[1] - u[1] * v[0],
            )
            self.assertGreater(dot(cross, row), 0)
            for j, vert in enumerate(vs):
                self.assertEqual(vert[3:], row[:3])
                self.assertAlmostEqual(dot(vert[:3], row), row[3], delta=2e-7)
                for k in (1, 2):
                    self.assertAlmostEqual(
                        dot(vert[:3] + (1,), row[4 * k :]), int(k == j), delta=2e-5
                    )
        self.assertEqual(len(points) - len(edges) // 2 + len(tri), 2)
        for (a, b), n in edges.items():
            self.assertEqual(n, 1)
            self.assertEqual(edges[b, a], 1)

        order = []

        def check_node(i):
            node = tree[i]
            code, end = int(node[3]), int(node[7])
            start = len(order)
            if code < 0:
                self.assertEqual(check_node(check_node(i + 1)), end)
            else:
                self.assertEqual(i + 1, end)
                self.assertIn(code % 8, range(1, 5))
                order.extend(range(code // 8, code // 8 + code % 8))
            for j in order[start:]:
                for p in vertices[3 * j : 3 * j + 3]:
                    for axis in range(3):
                        self.assertLess(node[axis], p[axis])
                        self.assertGreater(node[axis + 4], p[axis])
            return end

        self.assertEqual(check_node(0), len(tree))
        self.assertEqual(order, list(range(len(tri))))

        # Rays from the origin must exit at the same distance by clipping or
        # intersecting the packed triangles. Test off-axis rays away from seams.
        rng = random.Random(5)
        for _ in range(24):
            d = tuple(rng.uniform(-1, 1) for _ in range(3))
            expected = min(f[3] / dot(d, f) for f in hull if dot(d, f) > 1e-5)
            hits = []
            for f in tri:
                denom = dot(d, f)
                if denom <= 1e-5:
                    continue
                t = f[3] / denom
                p = tuple(t * x for x in d) + (1,)
                u, v = dot(p, f[4:8]), dot(p, f[8:])
                if min(u, v) >= -2e-5 and u + v <= 1.00002:
                    hits.append(t)
            self.assertAlmostEqual(min(hits), expected, delta=2e-6)

    def test_intermediate_proportions(self):
        # Use independent seeds so a change to one shape cannot move the others.
        seeds = {
            "brilliant": "Brilliant E1F573E: fifty-grid-greet-ship-chuck-tutor",
            "oval": "Oval LDBTKU8: spill_chunk_scowl_crop_opal_palm",
            "emerald": "Emerald CSWRCE2: ruin/limb/drama/stall/genre/jolt",
            "hexagon": "Hexagon XAWLWJT: list-coast-taps-erase-ditch-word",
            "pear": "Pear H6IIK8L: ooze_boots_femur_viral_vowel_creme",
            "flower": "Flower 1CC1R5Y: tacky/snore/repel/ladle/daily/kung",
        }
        self.assertEqual(set(seeds), set(SHAPES))
        for shape, seed in seeds.items():
            rng = random.Random(seed)
            with self.subTest(shape=shape):
                spec = dict(shape=shape, table=rng.uniform(.42, .68), pavilion=rng.uniform(37, 47))
                if shape in ("pear", "oval", "emerald"):
                    spec["ratio"] = rng.uniform(1.15, 1.9)
                if shape in ("flower", "brilliant"):
                    spec["symmetry"] = rng.randint(5, 10)
                self.check_geometry(make_cut(spec))

    def test_parameter_limits(self):
        for shape in SHAPES:
            for lo in (True, False):
                spec = {"shape": shape, "table": 0.38 if lo else 0.72, "pavilion": 36 if lo else 48}
                if shape in ("oval", "pear", "emerald"):
                    spec["ratio"] = 1.1 if lo else 2
                for n in range(5, 11) if shape in ("flower", "brilliant") else (None,):
                    if n:
                        spec["symmetry"] = n
                    with self.subTest(spec=spec):
                        cut = make_cut(spec)
                        self.assertLessEqual(len(cut["hull"]), 160)
                        if "ratio" in spec:
                            verts = unpack(cut, "vertices", 6)
                            span = [max(axis) - min(axis) for axis in list(zip(*verts))[:2]]
                            self.assertAlmostEqual(span[1] / span[0], spec["ratio"], places=6)

    def test_rejects_invalid_inputs(self):
        for spec in (
            None,
            [],
            {"shape": "rose"},
            {"shape": []},
            {"size": 1},
            {"ratio": 1.4},
            {"shape": "oval", "ratio": 2.01},
            {"shape": "emerald", "symmetry": 7},
            {"symmetry": 5.0},
            {"symmetry": 11},
            {"table": True},
            {"table": 0.73},
            {"pavilion": "42"},
            {"pavilion": float("nan")},
            {"pavilion": 35},
            {"shape": "custom"},
            dict(CUSTOM, table=0.5),
        ):
            with self.subTest(spec=spec), self.assertRaises(ValueError):
                make_cut(spec)
        planes = CUSTOM["planes"]
        for rows in (
            [],
            planes[:4],
            planes * 20,
            planes + [[1, 1]],
            planes + [[1, 2, 3, 0]],
            planes + [[0, 0, 0, 1]],
            planes + [[0, 0, 1, 1]],
            planes + planes[-1:],
        ):
            with self.subTest(planes=len(rows)), self.assertRaises(ValueError):
                make_cut(dict(CUSTOM, planes=rows))


if __name__ == "__main__":
    unittest.main()
