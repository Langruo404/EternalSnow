# SPDX-License-Identifier: LicenseRef-MITNC-1.1
# Rights-Reserved: TDM reserved under EU 2019/790 Art. 4(3), subject to LICENSE
# Gem Optics FLMF7VP: wing taunt lived lash cake vice

"""CPU diagnostic for the convex, polished part of the two gem shaders.

Run python tests/optics.py with NumPy. Area-weighted surface samples, uniform
incident cosine, flat facet normals, unit white illumination. This compares
linear transmitted energy, excluding glints, normal smoothing, the light tent,
caustics and display mapping. It does not execute a graphics API.

Use float32 geometry and double energy accumulation. "hits" and "tir" count
active paths up to bounce 64. "cutoff" compares the shader stop to all 64
bounces. "extra" measures the energy from bounces 65–256 by color recipe.
The angular spread compares the first transmitted red and blue directions.
"""

import json
import os
import sys
from base64 import b64decode
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "eternal-snow"
sys.path.insert(0, str(ROOT / "scripts"))
from facets import make_cut

SAMPLES = 512
DEPTH = 64
CUTOFF = 0.001
BANDS = np.array([1.589, 1.594, 1.602], np.float32)
DEMO = json.loads((ROOT / "assets/demo.json").read_text(encoding="utf-8"))
COLORS = np.array([[0, 0, 0], DEMO["color"], [0.12, 0.66, 1.52]], np.float64)


def shader_contract():
    # Fail if the shaders change the assumptions behind these measurements.
    engine = ROOT / "assets/engine"

    def compact(file):
        return "".join((engine / file).read_text(encoding="utf-8").split())

    assert f"constmaxHits={DEPTH}" in compact("renderer.js")
    for source in (compact("gem.frag") + compact("common.glsl"), compact("optics.wgsl")):
        assert "nd>=.00001&&h>=.000012" in source
        assert "weight*exp(-extinction*path)<.001" in source
        for name, n in zip("rgb", BANDS):
            assert f",{n:.3f},absorb.{name}" in source or f",{n:.3f},u.absorb.{name}" in source


def dot(a, b):
    return np.sum(a * b, axis=-1)


def fresnel(a, b, n):
    return 0.5 * (((a - n * b) / (a + n * b)) ** 2 + ((n * a - b) / (n * a + b)) ** 2)


def launch(cut):
    rng = np.random.default_rng(806)
    triangles = np.frombuffer(b64decode(cut["vertices"]), "<f4").reshape(-1, 3, 6)
    a, b, c = triangles[:, :, :3].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1).astype(float)
    faces = triangles[rng.choice(len(area), SAMPLES, p=area / area.sum())]
    point = np.einsum("ij,ijk->ik", rng.dirichlet([1, 1, 1], SAMPLES), faces[:, :, :3])
    normal = faces[:, 0, 3:]
    tangent = np.cross(normal, rng.normal(size=normal.shape))
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    a = rng.uniform(0.05, 1, SAMPLES)
    incoming = tangent * np.sqrt(1 - a * a)[:, None] - normal * a[:, None]
    return point.astype("f"), normal, incoming.astype("f")


def evaluate(spec):
    cut = make_cut(spec)
    hull = np.asarray(cut["hull"], np.float32)
    normals, offsets = hull[:, :3], hull[:, 3]
    p, normal, incoming = [np.repeat(v, 3, axis=0) for v in launch(cut)]
    n = np.tile(BANDS, SAMPLES)
    extinction = np.tile(COLORS, SAMPLES).T
    a = -dot(incoming, normal)
    b = np.sqrt(1 - (1 - a * a) / (n * n))
    d = incoming / n[:, None] + normal * (a / n - b)[:, None]
    np.testing.assert_allclose(
        np.linalg.norm(np.cross(normal, d), axis=1) * n, np.sqrt(1 - a.astype(float) ** 2), atol=2e-5
    )
    angles = np.arccos(b.astype(float)).reshape(-1, 3)
    assert np.all(np.diff(angles, axis=1) < 0)
    first_exit = np.zeros_like(d)

    entry = 1 - fresnel(a, b, n).astype(float)
    weight = entry.copy()
    path = np.zeros_like(weight)
    full = np.zeros_like(extinction)
    fast = np.zeros_like(extinction)
    active = np.ones_like(extinction, bool)
    tir = hits = misses = outside = self_hits = 0

    # Advance one set of geometric paths. Mask the accumulated flux for the
    # early stop, fixed-depth and extended runs, avoiding divergent samples.
    for step in range(4 * DEPTH):
        nd = d @ normals.T
        h = (offsets - p @ normals.T) / np.maximum(nd, 1e-5)
        h[(nd < 1e-5) | (h < 1.2e-5)] = np.inf
        face = np.argmin(h, axis=1)
        t = h[np.arange(len(h)), face]
        live = active.any(axis=1)
        bad = t >= 10
        misses += np.count_nonzero(live & bad)
        t[bad] = 0
        p += t[:, None] * d
        path += t
        outside += np.count_nonzero(live & ((p @ normals.T - offsets).max(axis=1) > 2e-6))
        self_hits += np.count_nonzero(live & (normals[face] == normal).all(axis=1))
        normal = normals[face]
        co = dot(normal, d)
        z = 1 - n * n * (1 - co * co)
        if step < DEPTH:
            tir += int(np.count_nonzero(live & (z <= 0)))
            hits += int(np.count_nonzero(live))
        fr = np.ones_like(weight)
        out = (z > 0) & ~bad
        fr[out] = fresnel(np.sqrt(z[out]), co[out], n[out])
        first = out & ~first_exit.any(axis=1)
        first_exit[first] = (
            d[first] * n[first, None]
            + normal[first] * (np.sqrt(z[first]) - n[first] * co[first])[:, None]
        )
        assert np.all((fr >= 0) & (fr <= 1))
        attenuation = np.exp(-extinction * path[:, None])
        contribution = (weight * (1 - fr))[:, None] * attenuation
        full += contribution
        if step < DEPTH:
            fast += active * contribution
        weight *= fr
        active &= weight[:, None] * attenuation >= CUTOFF
        d -= 2 * co[:, None] * normal
        if step + 1 == DEPTH:
            fixed = full.copy()
            tail = weight.copy()

    error = fixed - fast
    extra = full - fixed
    np.testing.assert_allclose(full[:, 0] + weight, entry, atol=1e-10)
    assert np.all(full[:, 1:] <= full[:, :1] + 1e-10)
    assert 0 < tir < hits and np.all((error >= 0) & (error <= CUTOFF))
    assert np.all((extra >= 0) & (extra <= tail[:, None] + 1e-10))
    red, blue = first_exit[0::3], first_exit[2::3]
    both = red.any(axis=1) & blue.any(axis=1)
    spread = np.degrees(np.arctan2(np.linalg.norm(np.cross(red, blue), axis=1), dot(red, blue)))
    assert np.median(spread[both]) > 0
    return {
        "rays": len(n),
        "exit_pairs": int(both.sum()),
        "exit_deg_p50": round(float(np.median(spread[both])), 4),
        "tir": tir,
        "hits": hits,
        "misses": int(misses),
        "outside": int(outside),
        "self_hits": int(self_hits),
        "mean_exit_rgb": fast.reshape(SAMPLES, 3, -1).mean(axis=0).T.round(4).tolist(),
        "cutoff_max": float(error.max()),
        "cutoff_mean": float(error.mean()),
        "extra_mean": extra.mean(axis=0).tolist(),
        "extra_max": extra.max(axis=0).tolist(),
        "extra_over_1pct": (extra > 0.01).sum(axis=0).tolist(),
        "clear_tail_256_max": float(weight.max()),
    }


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable checks")
    shader_contract()
    specs = {s: {"shape": s} for s in ("brilliant", "oval", "emerald", "hexagon", "pear", "flower")}
    specs["demo"] = DEMO["cut"]
    results = {name: evaluate(spec) for name, spec in specs.items()}
    print(json.dumps({"extinction_rgb": COLORS.tolist(), "cases": results}))
    for name, row in results.items():
        assert row["misses"] == row["outside"] == row["self_hits"] == 0, name
