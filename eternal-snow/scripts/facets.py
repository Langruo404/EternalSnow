"""Build convex gemstone cuts and pack their GPU buffers using only Python."""

from base64 import b64encode
from math import cos, hypot, isfinite, pi, radians, sin, tan
from struct import Struct

# Name, table fraction, pavilion angle, length/width, rotational order.
_DEFAULTS = {
    "brilliant": ("圆形明亮式", 0.56, 40.8, 1, 8),
    "oval": ("椭圆明亮式", 0.54, 41, 1.40, 8),
    "emerald": ("祖母绿阶梯式", 0.65, 42, 1.45, 0),
    "hexagon": ("六角星", 0.49, 41, 1, 6),
    "pear": ("梨形", 0.52, 41, 1.55, 0),
    "flower": ("花瓣", 0.45, 40, 1, 6),
}


def _number(key, x, lo, hi):
    if type(x) not in (float, int) or not lo <= x <= hi or not isfinite(x):
        raise ValueError(f"{key} 应是 {lo} 至 {hi} 的有限数值")
    return x


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    x, y, z = a
    u, v, w = b
    return y * w - z * v, z * u - x * w, x * v - y * u


def _sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def _plane(a, b, c, d):
    length = hypot(a, b, c)
    if length < 1e-12 or d / length <= 0:
        raise ValueError("平面法线不可为零，距离 d 必须为正，原点须在宝石内部")
    return a / length, b / length, c / length, d / length


def _radial(shape, count, table, slope):
    """Bezel, star and paired halves meet on the same shoulder circle."""
    q = pi / count
    g, crown = 0.025, 0.69
    # A smooth modulation of the support distances keeps the petals convex.
    amplitude = 0.78 / count**2 if shape == "flower" else 0
    main = 1 + amplitude
    tip = 1 - amplitude
    t = table * main
    shoulder = t / cos(q) + (0.34 if amplitude else 0.49) * (tip - t / cos(q))
    star = crown * (shoulder * cos(q) - t) / (shoulder - t * cos(q))
    # The hexagon has only six vertical faces. Extend the sloping halves
    # past the side midpoints to truncate the corners.
    d = 1 / cos(q / 2) if shape == "hexagon" else 1
    wing = crown * (main - shoulder * cos(q)) / (d - shoulder * cos(q / 2))
    lower = 0.52 if amplitude else 0.24
    half = slope * (main - lower * cos(q)) / (d - lower * cos(q / 2))
    yield 0, 0, 1, g + crown * (main - t)
    yield 0, 0, -1, g + slope * (main - 0.021)
    for i in range(4 * count):
        a = i * q / 2
        x, y = sin(a), cos(a)
        if shape != "hexagon":
            yield x, y, 0, 1 + amplitude * cos(count * a)
        elif i % 4 == 0:
            yield x, y, 0, 1
        if i % 4 == 0:
            yield crown * x, crown * y, 1, g + crown * main
            yield slope * x, slope * y, -1, g + slope * main
        elif i % 4 == 2:
            yield star * x, star * y, 1, g + crown * (main - t) + star * t * cos(q)
            if amplitude:
                # A second, shallow pavilion fan rooted just outside the culet.
                k = slope * (cos(q) + 0.38 * (1 - cos(q)))
                yield k * x, k * y, -1, g + slope * main + 0.08 * (k - slope * cos(q))
        else:
            yield wing * x, wing * y, 1, g + wing * d
            yield half * x, half * y, -1, g + half * d


def _stepped(shape, table, slope):
    """Each tuple (radius, slope multiplier) begins another polishing tier."""
    if shape == "emerald":
        outline = [
            (1, 0.68),
            (0.68, 1),
            (-0.68, 1),
            (-1, 0.68),
            (-1, -0.68),
            (-0.68, -1),
            (0.68, -1),
            (1, -0.68),
        ]
        crown = [(table, 0.46), (0.52 + 0.48 * table, 0.74), (0.84 + 0.16 * table, 1.15)]
        lower = [(0.074, 0.86), (0.44, 1), (0.80, 1.23)]
    else:
        # Mirror a pointed tip and an elliptical belly along the long axis.
        side = [(0, 1), (0.34, 0.63), (0.64, 0.29), (0.84, 0.015), (0.96, -0.19)]
        side += [(cos(i * pi / 12), -0.34 - 0.66 * sin(i * pi / 12)) for i in range(6)]
        outline = side + [(0, -1)] + [(-x, y) for x, y in side[:0:-1]]
        crown = [(table, 0.58), (0.60 + 0.40 * table, 0.94)]
        lower = [(0.022, 0.96), (0.69, 1.17)]
    edges = []
    for (x, y), (u, v) in zip(outline[-1:] + outline, outline):
        # Scale each support to read 1 on its own girdle edge.
        area = x * v - y * u
        edges.append(((v - y) / area, (x - u) / area))
    for x, y in edges:
        yield x, y, 0, 1
    for sign, tiers in ((1, crown), (-1, lower)):
        height = 0.027
        end = 1
        for start, k in reversed(tiers):
            k *= 1 if sign > 0 else slope
            for x, y in edges:
                yield x * k, y * k, sign, height + k * end
            height += k * (end - start)
            end = start
        yield 0, 0, sign, height


def _design(spec):
    if not isinstance(spec, dict):
        raise ValueError("切工应是 JSON 对象")
    shape = spec.get("shape", "brilliant")
    if not isinstance(shape, str) or (shape not in _DEFAULTS and shape != "custom"):
        raise ValueError("shape 可选 " + ", ".join([*_DEFAULTS, "custom"]))
    keys = {"shape", "planes"} if shape == "custom" else {"shape", "table", "pavilion"}
    if shape in ("pear", "oval", "emerald"):
        keys.add("ratio")
    if shape in ("brilliant", "flower"):
        keys.add("symmetry")
    extra = spec.keys() - keys
    if extra:
        raise ValueError(f"{shape} 不支持参数 {', '.join(sorted(map(str, extra)))}")
    if shape == "custom":
        planes = spec.get("planes")
        if not isinstance(planes, list) or not 4 <= len(planes) <= 160:
            raise ValueError("custom 需要 4 至 160 个 planes")
        hull = []
        for i, row in enumerate(planes):
            key = f"planes[{i}]"
            if not isinstance(row, list) or len(row) != 4:
                raise ValueError(key + " 必须是 [nx, ny, nz, d]")
            hull.append(_plane(*(_number(key, v, -1e6, 1e6) for v in row)))
        return "自定义切工", hull
    title, t, angle, r, n = _DEFAULTS[shape]
    t = _number("table", spec.get("table", t), 0.38, 0.72)
    slope = tan(radians(_number("pavilion", spec.get("pavilion", angle), 36, 48)))
    if "ratio" in keys:
        r = _number("ratio", spec.get("ratio", r), 1.1, 2)
    if "symmetry" in keys:
        n = spec.get("symmetry", n)
        if type(n) is not int or not 5 <= n <= 10:
            raise ValueError("symmetry 应是 5 至 10 的整数")
    raw = _radial(shape, n, t, slope) if n else _stepped(shape, t, slope)
    return title, [_plane(x, y / r, z, d) for x, y, z, d in raw]


def _polygon(plane, hull, extent):
    # Clip a large square on the face against all other half spaces.
    n = plane[:3]
    x = _cross(n, (1, 0, 0) if abs(n[0]) < 0.8 else (0, 1, 0))
    x = tuple(v / hypot(*x) for v in x)
    y = _cross(n, x)
    poly = [
        tuple(d * plane[3] + extent * (u * i + v * j) for d, i, j in zip(n, x, y))
        for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ]
    for other in hull:
        if other is plane:
            continue
        clipped = []
        a = poly[-1]
        da = _dot(a, other) - other[3]
        for b in poly:
            db = _dot(b, other) - other[3]
            if (da > 0) != (db > 0):
                t = da / (da - db)
                clipped.append(tuple(i + (j - i) * t for i, j in zip(a, b)))
            if db <= 0:
                clipped.append(b)
            a, da = b, db
        if not clipped:
            return []
        poly = clipped
    return poly


def _mesh(planes):
    size = max(f[3] for f in planes)
    hull = [(x, y, z, d / size) for x, y, z, d in planes]
    # A corner is identified by all of its incident planes. Rounding each
    # face separately can split a seam on either side of a decimal midpoint.
    corners = {}
    faces = []
    edges = set()
    for i, plane in enumerate(hull):
        ring = []
        for p in _polygon(plane, hull, 64):
            if hypot(*p) >= 64:
                raise ValueError("planes 未围成有界凸体，或形状过于狭长")
            key = tuple(j for j, f in enumerate(hull) if abs(_dot(p, f) - f[3]) < 1e-9)
            if len(key) < 3:
                raise ValueError("planes 未围成有界凸体")
            ring.append(corners.setdefault(key, p))
        ring = list(dict.fromkeys(ring))
        if len(ring) < 3:
            raise ValueError(f"planes[{i}] 未切出有效刻面，请移除多余平面或减小 d")
        for a, b in zip(ring[-1:] + ring, ring):
            if (a, b) in edges:
                raise ValueError(f"planes[{i}] 与其他平面重合或过近")
            edges.add((a, b))
        faces.append(ring)
    if len(corners) - len(edges) // 2 + len(faces) != 2 or any(
        (b, a) not in edges for a, b in edges
    ):
        raise ValueError("刻面边缘未闭合，请检查重复或过近的平面")
    # Leave room for a final binary32 rounding step in the vertex buffer.
    scale = 0.9459999 / max(hypot(*p) for p in corners.values())
    f3 = Struct("<3f")
    vertices = {p: f3.unpack(f3.pack(*(v * scale for v in p))) for p in corners.values()}
    hull = [[x, y, z, d * scale] for x, y, z, d in hull]
    triangles = []
    for plane, ring in zip(hull, faces):
        a, *rest = [vertices[p] for p in ring]
        for b, c in zip(rest, rest[1:]):
            u, v = _sub(b, a), _sub(c, a)
            area = _dot(plane, _cross(u, v))
            if area < 1e-9 or area < 1e-5 * max(hypot(*u), hypot(*v), hypot(*_sub(b, c))):
                raise ValueError("存在过薄的三角形，请拉开相邻切面或移除多余平面")
            triangles.append(((a, b, c), plane))
    return hull, triangles


def _pack(triangles):
    # Preorder BVH. Internal nodes skip to an absolute escape index on a
    # miss. A leaf's low three bits specify its contiguous triangle count.
    centers = [tuple(sum(xs) / 3 for xs in zip(*xyz)) for xyz, _ in triangles]
    nodes = []
    order = []

    def visit(ids):
        axes = list(zip(*(p for i in ids for p in triangles[i][0])))
        node = [min(v) - 2e-6 for v in axes] + [-1] + [max(v) + 2e-6 for v in axes]
        nodes.append(node)
        if len(ids) <= 4:
            node[3] = 8 * len(order) + len(ids)
            order.extend(ids)
        else:
            spans = [max(v) - min(v) for v in zip(*(centers[i] for i in ids))]
            axis = spans.index(max(spans))
            ids.sort(key=lambda i: centers[i][axis])
            mid = len(ids) // 2
            visit(ids[:mid])
            visit(ids[mid:])
        node.append(len(nodes))

    visit(list(range(len(triangles))))
    node = Struct("<8f")
    tree = b"".join(node.pack(*row) for row in nodes)
    tri, vertices = bytearray(), bytearray()
    row, vertex = Struct("<4f"), Struct("<6f")
    for i in order:
        xyz, plane = triangles[i]
        a, b, c = xyz
        normal = plane[:3]
        tri.extend(row.pack(*plane))
        # The next two rows evaluate the barycentric weights of b and c.
        for u, v in ((_sub(c, a), _sub(b, a)), (_sub(a, b), _sub(c, a))):
            dual = _cross(u, normal)
            denom = _dot(dual, v)
            coeff = tuple(x / denom for x in dual)
            tri.extend(row.pack(*coeff, -_dot(coeff, a)))
        for p in xyz:
            vertices.extend(vertex.pack(*p, *normal))
    return len(nodes), [b64encode(data).decode("ascii") for data in (tree, tri, vertices)]


def make_cut(spec):
    """Return a JSON-compatible cut equipped for both rendering backends."""
    title, planes = _design(spec)
    hull, triangles = _mesh(planes)
    split, (tree, tri, vertices) = _pack(triangles)
    return {
        "title": title,
        "hull": hull,
        "split": split,
        "engraved": False,
        "tree": tree,
        "tri": tri,
        "vertices": vertices,
    }
