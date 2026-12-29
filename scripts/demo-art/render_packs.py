"""
Renders the demo product pictures (transparent PNG) with Blender's Python module.

  python render_packs.py <labels folder> <output folder> [slug,slug,…] [size] [samples]

Needs `pip install bpy pillow numpy` and the label artwork made by labels.mjs.
Every picture is a pack with the printed front artwork and, where it makes sense,
a small heap of what is inside.
"""
import json, math, os, random, sys, time
import bpy, bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector, noise

LABELS, OUT = sys.argv[1], sys.argv[2]
ONLY = [s for s in (sys.argv[3] if len(sys.argv) > 3 else "").split(",") if s and s != "all"]
SIZE = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 72
os.makedirs(OUT, exist_ok=True)
PACKS = json.load(open(os.path.join(LABELS, "packs.json")))


def lin(hex_, k=1.0):
    c = [int(hex_[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(min(1, (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) * k) for v in c)


# ------------------------------------------------------------------ materials
def material(name, color, rough=0.5, trans=0.0, ior=1.45, coat=0.0, sss=0.0, bump=0.0, bump_scale=60.0, vary=0.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Transmission Weight"].default_value = trans
    b.inputs["IOR"].default_value = ior
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.06
    b.inputs["Metallic"].default_value = metal
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.05, 0.03, 0.015)
    if bump or vary:
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = bump_scale
        n.inputs["Detail"].default_value = 6
        if bump:
            bn = nt.nodes.new("ShaderNodeBump")
            bn.inputs["Strength"].default_value = bump
            bn.inputs["Distance"].default_value = 0.02
            nt.links.new(n.outputs["Fac"], bn.inputs["Height"])
            nt.links.new(bn.outputs["Normal"], b.inputs["Normal"])
        if vary:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.inputs["A"].default_value = (*[c * (1 - vary) for c in color], 1)
            mix.inputs["B"].default_value = (*[min(1, c * (1 + vary)) for c in color], 1)
            nt.links.new(n.outputs["Fac"], mix.inputs["Factor"])
            nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])
    return m


def printed(path, rough=0.45, coat=0.15, bump=0.0):
    m = material("print", (1, 1, 1), rough, coat=coat, bump=bump, bump_scale=22)
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(path)
    t.extension = "EXTEND"
    nt.links.new(t.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m


# ------------------------------------------------------------------ geometry
def add(name, bm, mats, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for m in mats if isinstance(mats, (list, tuple)) else [mats]:
        me.materials.append(m)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def lathe(name, prof, mat, seg=128, ysc=1.0):
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / seg), ysc * r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)] for r, z in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return add(name, bm, mat)


def wrap_label(r, z0, z1, ratio, mat, ysc=1.0, span=None):
    """A printed label around the front of a round pack; `ratio` = width / height of the artwork."""
    span = min(span or ratio * (z1 - z0) / r, 2 * math.pi)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    n = 96
    cols = []
    for i in range(n + 1):
        a = -math.pi / 2 - span / 2 + span * i / n
        x, y = r * math.cos(a), ysc * r * math.sin(a)
        cols.append((bm.verts.new((x, y, z0)), bm.verts.new((x, y, z1)), i / n))
    for (a0, a1, u0), (b0, b1, u1) in zip(cols, cols[1:]):
        f = bm.faces.new((a0, b0, b1, a1))
        for l, c in zip(f.loops, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))):
            l[uv].uv = c
    return add("label", bm, mat)


def pouch(art, tone, seed, W=1.0, H=1.4, D=0.46):
    rnd = random.Random(seed)
    off = Vector((rnd.random() * 40, rnd.random() * 40, rnd.random() * 40))
    nu, nv = 90, 126
    front = printed(art, rough=0.4, coat=0.22)
    back = material("back", lin(tone["bg"]), 0.45)

    def f(v):
        if v >= 0.905:
            return 0.0
        if v < 0.2:
            return 0.78 + 0.22 * math.sin(v / 0.2 * math.pi / 2)
        return max(0.0, math.cos((v - 0.2) / 0.705 * math.pi / 2)) ** 0.8

    def point(u, v, side):
        fv = f(v)
        g = max(0.0, 1 - abs(u) ** 2.5) ** 0.62
        x = W / 2 * u * (1 - 0.055 * fv * (1 - v * 0.3))
        z = H * v + 0.03 * (abs(u) ** 3) * max(0, 1 - v / 0.14)
        t = D / 2 * fv * g
        edge = math.exp(-(1 - abs(u)) / 0.1)
        top = math.exp(-abs(v - 0.88) / 0.09)
        p = Vector((x * 3, z * 2.2, side)) + off
        t += fv * g * 0.018 * noise.noise(p)
        t += 0.02 * edge * noise.noise(Vector((u * 2, v * 17, side * 3)) + off) * min(1, fv + 0.25)
        t += 0.013 * top * noise.noise(Vector((u * 9, v * 3, side * 5)) + off)
        if v > 0.905:
            t += 0.0022 * math.sin(v * H * 260)
        return Vector((x, side * max(0.002, t + 0.003), z))

    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new()
    grids = {}
    for side in (-1, 1):
        grids[side] = [[bm.verts.new(point(-1 + 2 * i / nu, j / nv, side)) for i in range(nu + 1)] for j in range(nv + 1)]
        g = grids[side]
        for j in range(nv):
            for i in range(nu):
                quad = (g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])
                fc = bm.faces.new(quad if side < 0 else quad[::-1])
                fc.material_index = 0 if side < 0 else 1
                if side < 0:
                    for l, (a, b) in zip(fc.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                        l[uvl].uv = (a / nu, b / nv)
    a, b = grids[-1], grids[1]
    for i in range(nu):
        bm.faces.new((a[0][i + 1], a[0][i], b[0][i], b[0][i + 1])).material_index = 1
    for j in range(nv):
        bm.faces.new((a[j][0], a[j + 1][0], b[j + 1][0], b[j][0])).material_index = 0
        bm.faces.new((a[j + 1][nu], a[j][nu], b[j][nu], b[j + 1][nu])).material_index = 0
    o = add("pouch", bm, [front, back])
    o.rotation_euler = (math.radians(-3.5), 0, math.radians(7))
    return o


def rounded(points, r=0.02, n=4):
    """Softens the corners of a lathe profile."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        va, vc = Vector(a) - Vector(b), Vector(c) - Vector(b)
        k = min(r, va.length / 2.1, vc.length / 2.1)
        if k < 1e-4:
            out.append(b)
            continue
        p0, p2 = Vector(b) + va.normalized() * k, Vector(b) + vc.normalized() * k
        for i in range(n + 1):
            t = i / n
            out.append(tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * Vector(b) + t * t * p2))
    out.append(points[-1])
    return out


def box(name, sx, sy, sz, mats, faces=None, bevel=0.012):
    """Box standing on the ground. faces: material index for (front, right, other)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    x, y = sx / 2, sy / 2
    v = [bm.verts.new(p) for p in ((-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, sz), (x, -y, sz), (x, y, sz), (-x, y, sz))]
    for ids, mi in (((0, 1, 5, 4), 0), ((1, 2, 6, 5), 1), ((2, 3, 7, 6), 2), ((3, 0, 4, 7), 1), ((4, 5, 6, 7), 2), ((3, 2, 1, 0), 2)):
        f = bm.faces.new([v[i] for i in ids])
        f.material_index = min(mi, (len(mats) if isinstance(mats, (list, tuple)) else 1) - 1)
        for l, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            l[uv].uv = c
    o = add(name, bm, mats, smooth=False)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = "NONE"
    return o


# ------------------------------------------------------------------ what's inside
def blob(kind, rnd):
    """Mesh for one grain / nut / leaf."""
    bm = bmesh.new()
    sub = 3 if kind in ("almond", "cashew", "date", "raisin", "makhana", "chana", "bean", "coffee", "peanut", "pod") else 2
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    s = {
        "rice": (0.011, 0.011, 0.031), "longrice": (0.0095, 0.0095, 0.047), "millet": (0.0125, 0.0125, 0.0115),
        "round": (0.022, 0.022, 0.026), "split": (0.029, 0.029, 0.014), "chana": (0.043, 0.041, 0.047), "bean": (0.03, 0.036, 0.062),
        "cumin": (0.0075, 0.0075, 0.033), "pod": (0.024, 0.024, 0.056), "peanut": (0.03, 0.03, 0.045), "sesame": (0.006, 0.0095, 0.0165),
        "mustard": (0.0115, 0.0115, 0.0115), "sugar": (0.009, 0.009, 0.009), "almond": (0.036, 0.02, 0.062), "cashew": (0.03, 0.026, 0.066),
        "raisin": (0.032, 0.028, 0.045), "date": (0.056, 0.052, 0.105), "pepita": (0.023, 0.0095, 0.043), "flake": (0.034, 0.03, 0.0065),
        "makhana": (0.062, 0.058, 0.055), "tea": (0.0055, 0.008, 0.038), "coffee": (0.031, 0.021, 0.042), "crumb": (0.013, 0.011, 0.012),
        "puff": (0.03, 0.03, 0.028),
    }[kind]
    seed = Vector((rnd.random() * 30, rnd.random() * 30, rnd.random() * 30))
    for v in bm.verts:
        p = v.co.copy()
        k = 1.0
        if kind == "almond":
            k = 1 - 0.32 * max(0, p.z) ** 1.6
            p = Vector((p.x * k, p.y * k, p.z))
        elif kind == "pepita":
            k = 1 - 0.5 * max(0, p.z) ** 1.5
            p = Vector((p.x * k, p.y * k, p.z))
        elif kind == "sesame":
            k = 1 - 0.55 * max(0, p.z)
            p = Vector((p.x * k, p.y * k, p.z))
        elif kind == "pod":
            a = math.atan2(p.y, p.x)
            k = (1 + 0.1 * math.cos(3 * a)) * (1 - 0.35 * abs(p.z) ** 2)
            p = Vector((p.x * k, p.y * k, p.z))
        elif kind == "chana":
            k = 1 + 0.07 * noise.noise(p * 1.6 + seed) + 0.03 * noise.noise(p * 5 + seed)
            p = p * k + Vector((0, -0.18 * max(0, p.z) ** 5, 0.16 * max(0, p.z) ** 6))
        elif kind in ("raisin", "date"):
            k = 1 + (0.2 if kind == "raisin" else 0.1) * noise.noise(Vector((p.x * 3.6, p.y * 3.6, p.z * 1.4)) + seed)
            p = p * k
        elif kind in ("makhana", "puff"):
            k = 1 + 0.2 * noise.noise(p * 1.7 + seed) + 0.1 * noise.noise(p * 4.5 + seed)
            p = p * k
        elif kind == "flake":
            p = p + Vector((0, 0, 2.2 * noise.noise(Vector((p.x * 1.1, p.y * 1.1, 0)) + seed)))
            k = 1 + 0.16 * noise.noise(Vector((p.x * 1.8, p.y * 1.8, 4)) + seed)
            p = Vector((p.x * k, p.y * k, p.z))
        elif kind == "split":
            p = Vector((p.x, p.y, p.z if p.z > 0 else p.z * 0.25))
        elif kind == "coffee":
            y = p.y if p.y > 0 else p.y * 0.35
            if p.y < 0 and abs(p.x) < 0.22:
                y += 0.3
            p = Vector((p.x, y, p.z))
        elif kind == "crumb":
            p = p * (1 + 0.35 * noise.noise(p * 2 + seed))
        q = Vector((p.x * s[0], p.y * s[1], p.z * s[2]))
        if kind in ("cashew", "bean"):  # bend into a crescent
            bend = 0.55 if kind == "cashew" else 0.26
            q.x += bend * (q.z**2) / s[2] - bend * s[2] * 0.4
            if kind == "cashew":
                q.x *= 1.0
        if kind == "tea":
            a = q.z * 60
            q = Vector((q.x * math.cos(a) - q.y * math.sin(a), q.x * math.sin(a) + q.y * math.cos(a), q.z))
        v.co = q
    me = bpy.data.meshes.new(kind)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return me


COUNT = {"rice": 1700, "longrice": 1300, "millet": 2600, "round": 760, "split": 620, "chana": 190, "bean": 170, "cumin": 2000, "pod": 170, "peanut": 260,
         "sesame": 3600, "mustard": 2600, "sugar": 1400, "almond": 120, "cashew": 105, "raisin": 210, "date": 26, "pepita": 420, "flake": 520,
         "makhana": 46, "tea": 2300, "coffee": 210, "crumb": 700, "puff": 160}


def mound(cx, cy, R, h, mat, rough=0.0, seed=1, power=1.35):
    """A soft heap (powder, or the filling under a layer of grains)."""
    off = Vector((seed * 3.1, seed * 1.7, 0))
    bm = bmesh.new()
    n, m = 96, 44
    rings = []
    for j in range(m + 1):
        t = j / m
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            r = R * t * (1 + 0.07 * noise.noise(Vector((math.cos(a) * 1.6, math.sin(a) * 1.6, seed))))
            z = h * (1 - t**power) if t < 1 else 0
            x, y = cx + r * math.cos(a), cy + r * math.sin(a)
            d = noise.noise(Vector((x * 7, y * 7, 0)) + off) * 0.03 + noise.noise(Vector((x * 22, y * 22, 3)) + off) * (0.008 + rough)
            ring.append(bm.verts.new((x, y, max(0.0, z + d * min(1, (1 - t) * 5) * (0.4 + z / h)))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return add("mound", bm, mat)


def scatter(kind, colors, cx, cy, R, h, rnd, n=None, gloss=0.45, power=1.35):
    mats = [material(f"{kind}{i}", lin(c), gloss, vary=0.16, bump=0.12, bump_scale=30, coat=0.12 if kind in ("bean", "round", "date", "raisin", "coffee") else 0) for i, c in enumerate(colors)]
    meshes = []
    for m in mats:
        for _ in range(2 if kind in ("raisin", "date", "makhana", "flake", "chana", "crumb", "puff") else 1):
            me = blob(kind, rnd)
            me.materials.append(m)
            meshes.append(me)
    n = n or COUNT[kind]
    dims = [max(v.co[i] for v in meshes[0].vertices) for i in range(3)]
    lift = min(dims)
    flat = kind in ("flake", "split", "pepita", "almond")
    col = bpy.context.scene.collection.objects
    for i in range(n):
        stray = rnd.random() < 0.07
        t = math.sqrt(rnd.random()) if not stray else 1 + rnd.random() * 0.42
        a = rnd.random() * 2 * math.pi
        x, y = cx + R * t * math.cos(a), cy + R * t * math.sin(a)
        z = h * (1 - min(1, t) ** power) + lift * (0.55 + 0.5 * rnd.random())
        slope = math.atan2(h * power * min(1, t) ** (power - 1), R) if t < 1 else 0
        o = bpy.data.objects.new(kind, rnd.choice(meshes))
        spin = Euler((0, 0, rnd.random() * 6.283)).to_matrix()
        if flat and kind in ("flake", "split"):
            local = Euler((rnd.gauss(0, 0.3), rnd.gauss(0, 0.3), 0)).to_matrix() @ spin
        else:  # lying down, long side along the slope
            local = Euler((math.pi / 2 + rnd.gauss(0, 0.25), 0, 0)).to_matrix()
            local = spin @ local @ Euler((0, 0, rnd.random() * 6.283 if not flat else rnd.choice((math.pi / 2, -math.pi / 2)) + rnd.gauss(0, 0.3))).to_matrix()
        tilt = Matrix.Rotation(slope, 3, Vector((-math.sin(a), math.cos(a), 0)))
        k = 0.88 + 0.24 * rnd.random()
        o.matrix_world = Matrix.Translation((x, y, z)) @ (tilt @ local).to_4x4() @ Matrix.Scale(k, 4)
        col.link(o)


def heap(spec, rnd, cx=0.76, cy=-0.3):
    kind, colors = spec[0], spec[1:]
    R, h = 0.34, 0.17
    if kind == "powder":
        mound(cx, cy, R, h * 1.12, material("powder", lin(colors[0]), 1.0, vary=0.12, bump=0.35, bump_scale=120), 0.002, rnd.randint(1, 90), 1.2)
    elif kind == "compost":
        mound(cx, cy, R, h, material("soil", lin(colors[0]), 1.0, vary=0.4, bump=0.9, bump_scale=60), 0.02, rnd.randint(1, 90))
        scatter("crumb", colors, cx, cy, R, h, rnd, gloss=0.95)
    elif kind == "sugar":
        mound(cx, cy, R, h, material("sugar", lin(colors[0]), 0.6, vary=0.15, bump=0.9, bump_scale=160), 0.004, 5, 1.2)
        scatter("sugar", colors, cx, cy, R, h, rnd, gloss=0.18, power=1.2)
    elif kind == "stick":
        ms = [material(f"bark{i}", lin(c), 0.75, vary=0.25, bump=0.5, bump_scale=26) for i, c in enumerate(colors)]
        for i in range(7):
            bm = bmesh.new()
            r, L = 0.036 + rnd.random() * 0.012, 0.52
            pts = []
            for k in range(41):
                a = k / 40 * math.pi * 3.4
                rr = r * (1 - 0.62 * k / 40)
                pts.append((rr * math.cos(a), rr * math.sin(a)))
            rows = [[bm.verts.new((x, y, z)) for x, y in pts] for z in (-L / 2, L / 2)]
            for k in range(40):
                bm.faces.new((rows[0][k], rows[0][k + 1], rows[1][k + 1], rows[1][k]))
            o = add("quill", bm, rnd.choice(ms))
            sol = o.modifiers.new("s", "SOLIDIFY")
            sol.thickness = 0.004
            layer = 0 if i < 4 else (1 if i < 6 else 2)
            o.location = (cx + (i % 4 - 1.5) * 0.082 * (1 if layer == 0 else 0.9) + layer * 0.03, cy + 0.02 * i, r + layer * 0.07)
            o.rotation_euler = (math.pi / 2, rnd.random() * 6, math.radians(-38 + rnd.gauss(0, 7)))
    elif kind == "block":
        ms = [material(f"block{i}", lin(c), 0.6, vary=0.3, bump=0.5, bump_scale=14, sss=0.1) for i, c in enumerate(colors)]
        for x, y, z, k in ((0, 0, 0, 1), (0.19, 0.05, 0, 0.9), (-0.16, 0.08, 0, 0.8), (0.07, 0.03, 0.17, 0.85), (0.13, -0.17, 0, 0.62), (-0.11, -0.15, 0, 0.5)):
            s = 0.17 * k
            o = box("b", s, s * 0.95, s * 0.86, rnd.choice(ms), bevel=0.016)
            o.location = (cx + x, cy + y, z * 0.92)
            o.rotation_euler = (0, 0, rnd.random() * 1.6)
    elif kind == "cookie":
        m = material("cookie", lin(colors[0]), 0.95, vary=0.22, bump=0.8, bump_scale=24)
        def cookie(x, y, z, rot):
            o = lathe("cookie", rounded([(0, 0), (0.165, 0), (0.175, 0.026), (0.155, 0.05), (0, 0.056)], 0.016), m, 72)
            for v in o.data.vertices:
                v.co.z += 0.006 * noise.noise(Vector((v.co.x * 14 + x * 9, v.co.y * 14, 1)))
                v.co *= 1 + 0.03 * noise.noise(Vector((v.co.x * 7 + x * 5, v.co.y * 7, 2)))
            o.location, o.rotation_euler = (x, y, z), rot
        for i in range(4):
            cookie(cx + 0.02 * (i % 2), cy + 0.01 * i, 0.056 * i, (0, 0, i))
        cookie(cx + 0.24, cy - 0.12, 0.012, (math.radians(-6), math.radians(18), 0.4))
    elif kind == "cone":
        m = material("dhoop", lin(colors[0]), 0.95, vary=0.2, bump=0.5, bump_scale=40)
        for i, (x, y) in enumerate(((0, 0), (0.14, 0.08), (-0.13, 0.1), (0.07, -0.14), (-0.09, -0.11), (0.24, -0.06))):
            o = lathe("cone", rounded([(0, 0), (0.058, 0), (0.056, 0.02), (0.008, 0.16), (0, 0.164)], 0.008), m, 48)
            o.location = (cx + x, cy + y, 0)
            if i == 5:
                o.rotation_euler, o.location = (0, math.radians(108), 0.5), (cx + 0.3, cy - 0.1, 0.055)
    elif kind == "seedmix":
        for k, c in zip(("round", "pepita", "mustard", "almond"), colors):
            scatter("split" if k == "almond" else k, [c], cx, cy, R * 0.95, 0.05, rnd, n={"round": 130, "pepita": 120, "mustard": 380, "almond": 110}[k])
    elif kind == "muesli":
        mound(cx, cy, R * 0.96, h * 0.8, material("m", lin(colors[0]), 0.9, vary=0.2, bump=0.6), 0.01)
        scatter("flake", [colors[0], "#D9B87E"], cx, cy, R, h * 0.85, rnd, n=260, gloss=0.8)
        scatter("puff", ["#F0E3C6"], cx, cy, R, h * 0.95, rnd, n=120, gloss=0.8)
        scatter("almond", [colors[1]], cx, cy, R * 0.8, h * 1.05, rnd, n=12)
        scatter("raisin", [colors[2]], cx, cy, R * 0.9, h, rnd, n=22)
    else:
        big = kind in ("date", "makhana", "cashew", "almond")
        mound(cx, cy, R * 0.95, h * (0.72 if big else 0.92), material("under", lin(colors[-1], 0.82), 0.9, vary=0.2, bump=0.6, bump_scale=40), 0.004, rnd.randint(1, 90))
        scatter(kind, colors, cx, cy, R, h, rnd, gloss={"makhana": 0.9, "flake": 0.85, "tea": 0.7, "cumin": 0.75, "round": 0.4, "bean": 0.22}.get(kind, 0.5))


# ------------------------------------------------------------------ containers
def build(slug, p):
    rnd = random.Random(slug)
    tone, art = p["tone"], os.path.join(LABELS, f"{slug}.png")
    kind = p["type"]
    lid = material("lid", lin(p.get("cap") or tone["deep"]), 0.35, coat=0.25)
    hx, hy = 0.76, -0.3
    if kind == "pouch":
        pouch(art, tone, len(slug) * 7 + ord(slug[0]))
    elif kind == "jar":
        if p.get("liquid"):
            body = material("honey", lin(p["liquid"], 1.35), 0.04, trans=0.92, ior=1.47)
        else:
            body = material("fill", lin(p.get("fill", p["accent"])), 0.6, coat=1.0, vary=0.28 if p.get("heap") else 0.05, bump=0.6 if p.get("heap") else 0.05, bump_scale=34, sss=0.1 if not p.get("heap") else 0)
        lathe("jar", rounded([(0, 0.0), (0.45, 0.0), (0.49, 0.03), (0.5, 0.09), (0.5, 0.94), (0.47, 1.04), (0.4, 1.1), (0.39, 1.16), (0, 1.16)], 0.035), body)
        lathe("lid", rounded([(0, 1.36), (0.435, 1.36), (0.45, 1.34), (0.45, 1.13), (0.43, 1.12)], 0.012), lid)
        wrap_label(0.504, 0.15, 0.85, 2400 / 640, printed(art, 0.55, 0.05))
        hx, hy = 0.88, -0.32
    elif kind == "bottle":
        clear = p.get("clear")
        body = material("oil", lin(p["liquid"], 1.25), 0.04, trans=0.55 if clear else 0.95, ior=1.45, coat=1.0 if clear else 0)
        lathe("bottle", rounded([(0, 0), (0.34, 0), (0.37, 0.03), (0.375, 0.1), (0.375, 1.18), (0.35, 1.32), (0.22, 1.5), (0.135, 1.6), (0.125, 1.74), (0, 1.74)], 0.05), body)
        lathe("collar", rounded([(0.128, 1.62), (0.15, 1.63), (0.15, 1.66), (0.128, 1.67)], 0.006), lid)
        lathe("cap", rounded([(0, 1.9), (0.145, 1.9), (0.152, 1.89), (0.152, 1.68), (0.13, 1.675)], 0.01), lid)
        wrap_label(0.379, 0.17, 1.02, 1800 / 900, printed(art, 0.5, 0.08))
        hx, hy = 0.72, -0.3
    elif kind == "vial":
        clear = p.get("clear")
        body = material("vial", lin(p["liquid"], 1.2), 0.04, trans=0.55 if clear else 0.95, ior=1.45, coat=1.0 if clear else 0)
        cap = material("cap", lin(p["cap"]), 0.35, coat=0.3)
        lathe("vial", rounded([(0, 0), (0.29, 0), (0.31, 0.02), (0.315, 0.08), (0.315, 0.86), (0.29, 0.95), (0.16, 1.02), (0.13, 1.05), (0.13, 1.1), (0, 1.1)], 0.035), body)
        lathe("cap", rounded([(0, 1.42), (0.16, 1.42), (0.17, 1.41), (0.17, 1.07), (0.14, 1.065)], 0.012), cap)
        wrap_label(0.319, 0.12, 0.76, 1500 / 860, printed(art, 0.5, 0.08))
    elif kind == "pump":
        body = material("hdpe", lin(p["body"]), 0.34, coat=0.15, sss=0.08)
        cap = material("cap", lin(p["cap"]), 0.35, coat=0.25)
        lathe("bottle", rounded([(0, 0), (0.35, 0), (0.385, 0.03), (0.39, 0.1), (0.39, 1.1), (0.36, 1.21), (0.17, 1.27), (0.15, 1.3), (0, 1.3)], 0.045), body)
        lathe("collar", rounded([(0, 1.44), (0.165, 1.44), (0.175, 1.43), (0.175, 1.3), (0.15, 1.29)], 0.01), cap)
        lathe("stem", [(0.045, 1.42), (0.045, 1.6)], cap, 48)
        lathe("head", rounded([(0, 1.71), (0.1, 1.71), (0.115, 1.69), (0.115, 1.6), (0, 1.6)], 0.012), cap)
        n = box("nozzle", 0.36, 0.085, 0.06, cap, bevel=0.018)
        n.location = (-0.2, 0, 1.625)
        n.rotation_euler = (0, math.radians(-4), 0)
        wrap_label(0.394, 0.13, 1.0, 1700 / 1000, printed(art, 0.5, 0.1))
    elif kind == "jug":
        body = material("hdpe", lin(p["body"]), 0.36, coat=0.12, sss=0.08)
        cap = material("cap", lin(p["cap"]), 0.35, coat=0.25)
        lathe("jug", rounded([(0, 0), (0.45, 0), (0.49, 0.03), (0.5, 0.1), (0.5, 1.06), (0.47, 1.2), (0.3, 1.33), (0.17, 1.38), (0.15, 1.42), (0, 1.42)], 0.05), body, ysc=0.6)
        lathe("cap", rounded([(0, 1.66), (0.165, 1.66), (0.18, 1.64), (0.185, 1.41), (0.16, 1.4)], 0.014), cap)
        wrap_label(0.505, 0.13, 1.02, 1.15, printed(art, 0.5, 0.1), ysc=0.6, span=2.42)
    elif kind == "tub":
        body = material("tub", lin(p["body"]), 0.35, coat=0.3, sss=0.1)
        cap = material("cap", lin(p["cap"]), 0.35, coat=0.3)
        lathe("tub", rounded([(0, 0), (0.54, 0), (0.57, 0.03), (0.575, 0.08), (0.575, 0.54), (0, 0.54)], 0.04), body)
        lathe("lid", rounded([(0, 0.8), (0.575, 0.8), (0.595, 0.785), (0.595, 0.545), (0.57, 0.54)], 0.018), cap)
        wrap_label(0.579, 0.07, 0.5, 2400 / 520, printed(art, 0.5, 0.1))
    elif kind == "tin":
        body = material("tin", lin(tone["bg"]), 0.35, coat=0.2)
        lathe("tin", rounded([(0, 0), (0.44, 0), (0.45, 0.012), (0.45, 1.16), (0, 1.16)], 0.012), body)
        lathe("lid", rounded([(0, 1.34), (0.44, 1.34), (0.462, 1.325), (0.462, 1.12), (0.452, 1.115)], 0.016), lid)
        wrap_label(0.4515, 0.02, 1.13, 2200 / 1150, printed(art, 0.36, 0.25))
        hx, hy = 0.84, -0.32
    elif kind in ("carton", "soap"):
        front, side = printed(art, 0.5, 0.1), printed(os.path.join(LABELS, f"{slug}-side.png"), 0.5, 0.1)
        top = material("top", lin(tone["bg"]), 0.5, coat=0.1)
        if kind == "carton":
            o = box("carton", 0.98, 0.42, 1.32, [front, side, top], bevel=0.009)
            o.rotation_euler = (0, 0, math.radians(-17))
            hx, hy = 0.92, -0.3
        else:
            top2 = material("side", lin(tone["bg"]), 0.5, coat=0.1)
            o = box("soapbox", 1.12, 0.36, 0.74, [front, top2, top], bevel=0.009)
            o.rotation_euler = (0, 0, math.radians(-13))
            bar = box("bar", 0.62, 0.4, 0.2, material("soap", lin(p["bar"]), 0.42, vary=0.16, bump=0.12, bump_scale=36, sss=0.2), bevel=0.075)
            bar.location, bar.rotation_euler = (0.78, -0.42, 0), (0, 0, math.radians(21))
            for m in bar.modifiers:
                m.segments = 8
            bar.data.polygons.foreach_set("use_smooth", [True] * len(bar.data.polygons))
    if p.get("heap"):
        heap(p["heap"], rnd, hx, hy)


# ------------------------------------------------------------------ studio
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 10
sc.cycles.transmission_bounces = 10
sc.render.threads_mode = "FIXED"
sc.render.threads = int(os.environ.get("THREADS", "3"))
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.film_transparent = True
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGBA"
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"

world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.66

cam = bpy.data.cameras.new("cam")
cam_o = bpy.data.objects.new("cam", cam)
sc.collection.objects.link(cam_o)
sc.camera = cam_o
cam_o.location = (0.35, -8.6, 2.75)

sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 1.35
sun.angle = math.radians(5)
sun_o = bpy.data.objects.new("sun", sun)
sun_o.rotation_euler = (math.radians(37), 0, math.radians(-34))
sc.collection.objects.link(sun_o)

strip = bpy.data.lights.new("strip", "AREA")
strip.shape, strip.size, strip.size_y, strip.energy = "RECTANGLE", 0.8, 4.0, 45
strip_o = bpy.data.objects.new("strip", strip)
strip_o.location = (3.2, -3.0, 2.2)
strip_o.rotation_euler = (Vector((0, 0, 0.7)) - strip_o.location).to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(strip_o)

bpy.ops.mesh.primitive_plane_add(size=30)
ground = bpy.context.object
ground.is_shadow_catcher = True
KEEP = {o.name for o in sc.objects}


def frame(fill=0.86):
    """Points and zooms the camera so the pack fills the picture the same way every time."""
    things = [o for o in sc.objects if o.name not in KEEP]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in things for c in o.bound_box]
    centre = Vector(((min(p.x for p in pts) + max(p.x for p in pts)) / 2, 0, (min(p.z for p in pts) + max(p.z for p in pts)) / 2))
    cam_o.location = (centre.x + 0.1, -8.6, 2.75)
    cam_o.rotation_euler = (centre - cam_o.location).to_track_quat("-Z", "Y").to_euler()
    cam.lens, cam.shift_x, cam.shift_y = 85, 0, 0
    bpy.context.view_layer.update()
    ndc = [world_to_camera_view(sc, cam_o, p) for p in pts]
    x0, x1, y0, y1 = min(p.x for p in ndc), max(p.x for p in ndc), min(p.y for p in ndc), max(p.y for p in ndc)
    k = fill / max(x1 - x0, y1 - y0)
    cam.lens = 85 * k
    cam.shift_x, cam.shift_y = ((x0 + x1) / 2 - 0.5) * k + 0.012, ((y0 + y1) / 2 - 0.5) * k


todo = [s for s in PACKS if not ONLY or s in ONLY]
for i, slug in enumerate(todo):
    target = os.path.join(OUT, f"{slug}.png")
    if os.path.exists(target) and not ONLY:
        continue
    t = time.time()
    for o in [o for o in sc.objects if o.name not in KEEP]:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    try:
        build(slug, PACKS[slug])
        frame()
        sc.render.filepath = target
        bpy.ops.render.render(write_still=True)
        print(f"DONE {i + 1}/{len(todo)} {slug} {time.time() - t:.0f}s", flush=True)
    except Exception as e:
        print(f"FAILED {slug}: {e!r}", flush=True)
