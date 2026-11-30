"""Suki Office - interior 3D prosedural (Blender 5.3, hanya bpy + modul standar).

Jalankan:  blender --background --python suki_office_3d.py
Hasil   :  suki_office.blend + preview.png (1280x720) di folder yang sama dengan script.
Opsional:  SUKI_FAST=1 -> render uji cepat (resolusi 50%, sampel rendah) ke preview_fast.png
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix

random.seed(7)
try:
    OUT = os.path.dirname(os.path.abspath(__file__))
except NameError:
    OUT = os.getcwd()
OUT = os.environ.get("SUKI_OUT", OUT)
FAST = os.environ.get("SUKI_FAST") == "1"

# ---------------------------------------------------------------- palet (HEX persis)
CREAM, TEAL, PINK, CORAL = "#F1E6CF", "#2A9D8F", "#F4A7B9", "#E2725B"
GOLD, WOOD, WHITE, LEAF = "#C9A227", "#C8A87E", "#FBF7EE", "#4E7A3A"
WARM = "#FFE3B3"

# ---------------------------------------------------------------- pengaturan scene
ROOM_X, ROOM_Y, ROOM_H, WALL_T = 4.0, 3.0, 3.2, 0.15
CAM_LOC, CAM_TGT, CAM_LENS = (5.5, -6.5, 3.4), (-0.3, 0.2, 0.45), 28.0
CEILING_ON_CAMERA = False   # kamera (z 3,4) ada di atas plafon (3,2): plafon = cutaway, tetap memblok cahaya
SUN_ENERGY, SUN_DIR = 3.0, (0.36, -0.46, -0.81)
AREA_W = 400.0          # 3 area light: 400 + 240 + 400 W ~ 1040 W total (setara skala ruangan 8x6 m)
EXPOSURE = -0.3
LOOK = "AgX - Punchy"
WORLD_STRENGTH = 0.45
# override untuk iterasi cepat (opsional)
_env = os.environ.get
SUN_ENERGY = float(_env("SUKI_SUN", SUN_ENERGY)); AREA_W = float(_env("SUKI_AREA", AREA_W))
EXPOSURE = float(_env("SUKI_EXPO", EXPOSURE)); LOOK = _env("SUKI_LOOK", LOOK)
WORLD_STRENGTH = float(_env("SUKI_WORLD", WORLD_STRENGTH))


# ================================================================ util warna & scene
def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(h, k=1.0):
    h = h.lstrip("#")
    return tuple(min(1.0, _lin(int(h[i:i + 2], 16) / 255) * k) for i in (0, 2, 4)) + (1.0,)


def rgb(h, k=1.0):
    return rgba(h, k)[:3]


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
                 bpy.data.curves, bpy.data.images, bpy.data.worlds):
        for d in list(coll):
            coll.remove(d)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


_COLL, _CUR = {}, [None]


def zone(name):
    """Aktifkan Collection per zona (dibuat bila belum ada)."""
    if name not in _COLL:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
        _COLL[name] = c
    _CUR[0] = _COLL[name]


def _link(ob, parent=None):
    _CUR[0].objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


# ================================================================ material
_M = {}


def _principled(m):
    if m.node_tree is None:
        m.use_nodes = True
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def mat(name, hex_, rough=0.65, metal=0.0, emit=0.0, alpha=1.0, sheen=0.0, coat=0.0, k=1.0):
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    p = _principled(m)
    c = rgba(hex_, k)
    p.inputs["Base Color"].default_value = c
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = c
        p.inputs["Emission Strength"].default_value = emit
    if alpha < 1.0:
        p.inputs["Alpha"].default_value = alpha
    if sheen:
        p.inputs["Sheen Weight"].default_value = sheen
    if coat:
        p.inputs["Coat Weight"].default_value = coat
        p.inputs["Coat Roughness"].default_value = 0.15
    m.diffuse_color = c
    _M[name] = m
    return m


def emit_mat(name, hex_, strength):
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    _principled(m)
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = rgba(hex_)
    e.inputs["Strength"].default_value = strength
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], o.inputs["Surface"])
    m.diffuse_color = rgba(hex_)
    _M[name] = m
    return m


def wood_mat(name, hex_, uv=False, attr=None, scale=7.0, rough=0.55, coat=0.0):
    """Kayu prosedural: serat (Wave + distorsi) x warna dasar (atau atribut per-plank) + bump halus."""
    if name in _M:
        return _M[name]
    m = bpy.data.materials.new(name)
    p = _principled(m)
    N, Lk = m.node_tree.nodes, m.node_tree.links
    tc = N.new("ShaderNodeTexCoord")
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.25, 1.0, 1.0)
    Lk.new(tc.outputs["UV" if uv else "Object"], mp.inputs["Vector"])
    wave = N.new("ShaderNodeTexWave")
    wave.wave_type, wave.bands_direction = "BANDS", "Y"
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = 7.0
    wave.inputs["Detail"].default_value = 3.0
    wave.inputs["Detail Scale"].default_value = 1.2
    Lk.new(mp.outputs["Vector"], wave.inputs["Vector"])
    rng = N.new("ShaderNodeMapRange")
    rng.inputs["To Min"].default_value, rng.inputs["To Max"].default_value = 0.80, 1.06
    Lk.new(wave.outputs["Fac"], rng.inputs["Value"])
    if attr:
        src = N.new("ShaderNodeAttribute")
        src.attribute_name = attr
        col = src.outputs["Color"]
    else:
        src = N.new("ShaderNodeRGB")
        src.outputs[0].default_value = rgba(hex_)
        col = src.outputs[0]
    mul = N.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    Lk.new(col, mul.inputs[0])
    Lk.new(rng.outputs["Result"], mul.inputs[1])
    Lk.new(mul.outputs["Vector"], p.inputs["Base Color"])
    bump = N.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.002
    Lk.new(wave.outputs["Fac"], bump.inputs["Height"])
    Lk.new(bump.outputs["Normal"], p.inputs["Normal"])
    p.inputs["Roughness"].default_value = rough
    if coat:
        p.inputs["Coat Weight"].default_value = coat
        p.inputs["Coat Roughness"].default_value = 0.2
    m.diffuse_color = rgba(hex_)
    _M[name] = m
    return m


# ================================================================ helper geometri
def mesh_obj(name, verts, faces, m, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, smooth=False, sharp=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    for mm in (m if isinstance(m, (list, tuple)) else [m]):
        me.materials.append(mm)
    if smooth:
        me.shade_smooth()
        if sharp:
            me.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    ob.location, ob.rotation_euler = loc, rot
    return _link(ob, parent)


def _bm_obj(name, bm, m, loc, rot, parent, smooth, sharp):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    if smooth:
        me.shade_smooth()
        if sharp:
            me.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    ob.location, ob.rotation_euler = loc, rot
    return _link(ob, parent)


def bevel(ob, w, seg=2):
    md = ob.modifiers.new("Bevel", "BEVEL")
    md.width, md.segments, md.limit_method, md.harden_normals = w, seg, "ANGLE", True
    return ob


def box(name, size, loc, m, bev=0.0, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    ob = _bm_obj(name, bm, m, loc, rot, parent, smooth=bev > 0, sharp=30)
    if bev > 0:
        bevel(ob, min(bev, 0.45 * min(size)))
    return ob


def boxmm(name, x0, x1, y0, y1, z0, z1, m, bev=0.0, parent=None):
    return box(name, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m, bev, parent=parent)


def cyl(name, r, h, loc, m, rot=(0, 0, 0), parent=None, seg=32, r2=None, caps=True, bev=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r,
                          radius2=(r if r2 is None else r2), depth=h)
    ob = _bm_obj(name, bm, m, loc, rot, parent, smooth=True, sharp=40)
    if bev > 0:
        bevel(ob, bev)
    return ob


def sphere(name, r, loc, m, scale=(1, 1, 1), parent=None, seg=24, rings=12, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    return _bm_obj(name, bm, m, loc, rot, parent, smooth=True, sharp=None)


def torus_geom(R, r, s1=48, s2=16):
    V, F = [], []
    for i in range(s1):
        a = 2 * math.pi * i / s1
        for j in range(s2):
            b = 2 * math.pi * j / s2
            V.append(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
    for i in range(s1):
        for j in range(s2):
            i2, j2 = (i + 1) % s1, (j + 1) % s2
            F.append((i * s2 + j, i2 * s2 + j, i2 * s2 + j2, i * s2 + j2))
    return V, F


def torus(name, R, r, loc, m, rot=(0, 0, 0), parent=None, s1=48, s2=16):
    V, F = torus_geom(R, r, s1, s2)
    return mesh_obj(name, V, F, m, loc, rot, parent, smooth=True)


def tube_geom(p1, p2, r, seg=10, r2=None):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    M = Matrix.Translation(p1) @ q.to_matrix().to_4x4()
    V = []
    for z, rr in ((0.0, r), (d.length, r if r2 is None else r2)):
        for i in range(seg):
            a = 2 * math.pi * i / seg
            V.append(tuple(M @ Vector((rr * math.cos(a), rr * math.sin(a), z))))
    F = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]
    F += [tuple(range(seg - 1, -1, -1)), tuple(range(seg, 2 * seg))]
    return V, F


def rod(name, p1, p2, r, m, parent=None, seg=12):
    V, F = tube_geom(p1, p2, r, seg)
    return mesh_obj(name, V, F, m, parent=parent, smooth=True, sharp=40)


def sphere_geom(c, r, seg=14, rings=9, scale=(1, 1, 1)):
    V = [(c[0], c[1], c[2] - r * scale[2])]
    for i in range(1, rings):
        th = math.pi * i / rings - math.pi / 2
        z, rr = math.sin(th) * r, math.cos(th) * r
        for j in range(seg):
            a = 2 * math.pi * j / seg
            V.append((c[0] + rr * math.cos(a) * scale[0], c[1] + rr * math.sin(a) * scale[1], c[2] + z * scale[2]))
    V.append((c[0], c[1], c[2] + r * scale[2]))
    top, F = len(V) - 1, []
    F += [(0, 1 + (j + 1) % seg, 1 + j) for j in range(seg)]
    for i in range(rings - 2):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            F.append((a, b, b + seg, a + seg))
    base = 1 + (rings - 2) * seg
    F += [(base + j, base + (j + 1) % seg, top) for j in range(seg)]
    return V, F


def leaf_geom(L, W, nu=8, nv=3, droop=0.3, fold=0.18, base=0.0, slits=()):
    """Daun = bidang melengkung: pangkal di origin, memanjang ke +Y, lengkung turun (droop) & lipatan tengah."""
    V, F, cols = [], [], 2 * nv + 1
    for i in range(nu + 1):
        u = i / nu
        w = 0.5 * W * max(0.0, math.sin(math.pi * (base + (1 - base) * u))) ** 0.75 + 1e-4
        for j in range(-nv, nv + 1):
            v = j / nv
            V.append((v * w, u * L, -droop * L * u * u + fold * w * abs(v)))
    for i in range(nu):
        for j in range(cols - 1):
            if i in slits and abs((j + 0.5 - nv) / nv) > 0.5:
                continue
            a = i * cols + j
            F.append((a, a + 1, a + 1 + cols, a + cols))
    return V, F


def orient(P, azim, pitch, roll=0.0):
    """Matriks: sumbu +Y lokal mengarah ke azimut `azim` (dari +X) dan naik `pitch`."""
    return (Matrix.Translation(Vector(P)) @ Matrix.Rotation(azim - math.pi / 2, 4, "Z")
            @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Y"))


class MB:
    """Pengumpul geometri -> satu objek (hemat objek untuk daun, figur, dll)."""

    def __init__(s):
        s.V, s.F, s.I = [], [], []

    def add(s, V, F, mi=0, M=None):
        o = len(s.V)
        s.V.extend(tuple(v) if M is None else tuple(M @ Vector(v)) for v in V)
        s.F.extend(tuple(o + i for i in f) for f in F)
        s.I.extend([mi] * len(F))

    def tube(s, p1, p2, r, mi=0, M=None, seg=10, r2=None):
        s.add(*tube_geom(p1, p2, r, seg, r2), mi, M)

    def sphere(s, c, r, mi=0, M=None, scale=(1, 1, 1), seg=14, rings=9):
        s.add(*sphere_geom(c, r, seg, rings, scale), mi, M)

    def capsule(s, p1, p2, r, mi=0, M=None, seg=14):
        s.tube(p1, p2, r, mi, M, seg)
        s.sphere(p1, r, mi, M, seg=seg, rings=8)
        s.sphere(p2, r, mi, M, seg=seg, rings=8)

    def build(s, name, mats, loc=(0, 0, 0), parent=None):
        ob = mesh_obj(name, s.V, s.F, mats, loc, parent=parent, smooth=True)
        if len(mats) > 1:
            ob.data.polygons.foreach_set("material_index", s.I)
        return ob


def empty(name, loc, rot=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.location, ob.rotation_euler, ob.empty_display_size = loc, rot, 0.2
    return _link(ob, parent)


def yaw_to(face_dir):
    """Rotasi Z agar +Y lokal menghadap arah `face_dir` (x, y)."""
    return math.atan2(-face_dir[0], face_dir[1])


def text(name, body, loc, rot, size, m, extrude=0.004, parent=None):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.size, cu.extrude = body, size, extrude
    cu.align_x, cu.align_y, cu.space_character = "CENTER", "CENTER", 1.08
    cu.materials.append(m)
    ob = bpy.data.objects.new(name, cu)
    ob.location, ob.rotation_euler = loc, rot
    return _link(ob, parent)


def bar_xz(name, p1, p2, thick, y, depth, m, parent=None):
    """Batang tipis di bidang XZ (dinding belakang) dari p1 ke p2 (x, z)."""
    dx, dz = p2[0] - p1[0], p2[1] - p1[1]
    ln = math.hypot(dx, dz)
    return box(name, (ln + thick * 0.7, depth, thick), ((p1[0] + p2[0]) / 2, y, (p1[1] + p2[1]) / 2), m,
               rot=(0, -math.atan2(dz, dx), 0), parent=parent)


# ================================================================ material scene
def build_materials():
    M = {}
    M["wall"] = mat("Wall_Cream", CREAM, rough=0.85)
    M["white"] = mat("Warm_White", WHITE, rough=0.6)
    M["teal"] = mat("Teal", TEAL, rough=0.6)
    M["teal_fab"] = mat("Teal_Fabric", TEAL, rough=0.85, sheen=0.4)
    M["pink"] = mat("Pink_Muda", PINK, rough=0.7, sheen=0.2)
    M["coral"] = mat("Pink_Koral", CORAL, rough=0.55)
    M["gold"] = mat("Gold", GOLD, rough=0.35, metal=0.9)
    M["cream"] = mat("Cream_Paper", CREAM, rough=0.8)
    M["cream_fab"] = mat("Cream_Fabric", CREAM, rough=0.9, sheen=0.5)
    M["wood"] = wood_mat("Wood_Furniture", WOOD, coat=0.15)
    M["wood_dark"] = wood_mat("Wood_Ceiling", WOOD, scale=5.0, rough=0.7)
    M["floor"] = wood_mat("Wood_Floor_Herringbone", WOOD, uv=True, attr="plank", scale=8.0, coat=0.25)
    M["gap"] = mat("Floor_Gap", "#5A4632", rough=0.9)
    M["leaf"] = mat("Leaf_Green", LEAF, rough=0.45, sheen=0.15)
    M["leaf2"] = mat("Leaf_Green_Dark", LEAF, rough=0.45, k=0.62)
    M["stem"] = mat("Leaf_Stem", LEAF, rough=0.6, k=0.8)
    M["soil"] = mat("Soil", "#3E2C20", rough=0.95)
    M["dark"] = mat("Charcoal", "#2E2F33", rough=0.45)
    M["glass"] = mat("Glass_Sheer", "#DDEFF0", rough=0.05, alpha=0.18)
    M["sky"] = emit_mat("Sky_Window", "#EEF5F2", 4.0)
    M["bulb"] = emit_mat("Bulb_Warm", WARM, 22.0)
    M["ring"] = emit_mat("RingLight", "#FFF4E2", 9.0)
    M["screen_bg"] = emit_mat("Screen_BG", "#22343C", 1.2)
    M["scr_teal"] = emit_mat("Screen_Teal", TEAL, 3.0)
    M["scr_pink"] = emit_mat("Screen_Pink", PINK, 2.6)
    M["scr_coral"] = emit_mat("Screen_Coral", CORAL, 2.6)
    M["scr_gold"] = emit_mat("Screen_Gold", GOLD, 2.6)
    M["scr_cream"] = emit_mat("Screen_Cream", CREAM, 2.0)
    return M


# ================================================================ zona: ruangan
def build_room(M):
    zone("01_Room")
    X, Y, H, T = ROOM_X, ROOM_Y, ROOM_H, WALL_T
    # alas & lantai herringbone
    boxmm("Floor_Slab", -X - T, X, -Y, Y + T, -0.30, -0.02, M["white"])
    boxmm("Floor_Underlay", -X, X, -Y, Y, -0.02, -0.002, M["gap"])
    build_floor_herringbone(M)
    # dinding kiri (x=-4) & dinding belakang (y=3) dengan lubang jendela
    boxmm("Wall_Left", -X - T, -X, -Y, Y + T, 0, H, M["wall"])
    wx0, wx1, wz0, wz1 = 0.9, 2.9, 0.85, 2.65
    boxmm("Wall_Back_A", -X, wx0, Y, Y + T, 0, H, M["wall"])
    boxmm("Wall_Back_B", wx1, X, Y, Y + T, 0, H, M["wall"])
    boxmm("Wall_Back_Below", wx0, wx1, Y, Y + T, 0, wz0, M["wall"])
    boxmm("Wall_Back_Above", wx0, wx1, Y, Y + T, wz1, H, M["wall"])
    # plint
    boxmm("Baseboard_Back", -X, X, Y - 0.015, Y, 0, 0.09, M["white"])
    boxmm("Baseboard_Left", -X, -X + 0.015, -Y, Y, 0, 0.09, M["white"])
    # jendela: kusen putih hangat, kaca tipis, langit lembut di luar
    fy0, fy1 = Y + 0.02, Y + 0.10
    boxmm("Window_Frame_L", wx0, wx0 + 0.06, fy0, fy1, wz0, wz1, M["white"])
    boxmm("Window_Frame_R", wx1 - 0.06, wx1, fy0, fy1, wz0, wz1, M["white"])
    boxmm("Window_Frame_T", wx0, wx1, fy0, fy1, wz1 - 0.06, wz1, M["white"])
    boxmm("Window_Frame_B", wx0, wx1, fy0, fy1, wz0, wz0 + 0.06, M["white"])
    boxmm("Window_Mullion", (wx0 + wx1) / 2 - 0.025, (wx0 + wx1) / 2 + 0.025, fy0, fy1, wz0, wz1, M["white"])
    boxmm("Window_Transom", wx0, wx1, fy0, fy1, 1.93, 1.98, M["white"])
    boxmm("Window_Sill", wx0 - 0.08, wx1 + 0.08, Y - 0.10, Y + 0.02, wz0 - 0.04, wz0, M["white"], bev=0.01)
    g = boxmm("Window_Glass", wx0, wx1, Y + 0.06, Y + 0.065, wz0, wz1, M["glass"])
    g.visible_shadow = False
    sky = boxmm("Window_Sky_Backdrop", -0.4, 3.5, Y + 1.0, Y + 1.02, 0.2, 3.0, M["sky"])
    sky.visible_shadow = False
    # plafon kayu + skylight (bingkai emas + kaca semi-transparan)
    sx0, sx1, sy0, sy1, cz = -1.9, -0.1, -0.6, 0.7, H
    parts = [boxmm("Ceiling_W", -X - T, sx0, -Y, Y + T, cz, cz + 0.12, M["wood_dark"]),
             boxmm("Ceiling_E", sx1, X, -Y, Y + T, cz, cz + 0.12, M["wood_dark"]),
             boxmm("Ceiling_S", sx0, sx1, -Y, sy0, cz, cz + 0.12, M["wood_dark"]),
             boxmm("Ceiling_N", sx0, sx1, sy1, Y + T, cz, cz + 0.12, M["wood_dark"])]
    f = 0.06
    parts += [boxmm("Skylight_Frame_W", sx0, sx0 + f, sy0, sy1, cz - 0.02, cz + 0.14, M["gold"]),
              boxmm("Skylight_Frame_E", sx1 - f, sx1, sy0, sy1, cz - 0.02, cz + 0.14, M["gold"]),
              boxmm("Skylight_Frame_S", sx0, sx1, sy0, sy0 + f, cz - 0.02, cz + 0.14, M["gold"]),
              boxmm("Skylight_Frame_N", sx0, sx1, sy1 - f, sy1, cz - 0.02, cz + 0.14, M["gold"]),
              boxmm("Skylight_Mullion_X", (sx0 + sx1) / 2 - 0.02, (sx0 + sx1) / 2 + 0.02, sy0, sy1, cz + 0.04, cz + 0.12, M["gold"]),
              boxmm("Skylight_Mullion_Y", sx0, sx1, (sy0 + sy1) / 2 - 0.02, (sy0 + sy1) / 2 + 0.02, cz + 0.04, cz + 0.12, M["gold"])]
    glass = boxmm("Skylight_Glass", sx0, sx1, sy0, sy1, cz + 0.10, cz + 0.105, M["glass"])
    glass.visible_shadow = False
    for o in parts + [glass]:
        o.visible_camera = CEILING_ON_CAMERA


def _clip(P, X0, X1, Y0, Y1):
    def clip(P, inside, inter):
        out = []
        for i in range(len(P)):
            a, b = P[i - 1], P[i]
            if inside(b):
                if not inside(a):
                    out.append(inter(a, b))
                out.append(b)
            elif inside(a):
                out.append(inter(a, b))
        return out

    def ix(xc):
        return lambda a, b: (xc, a[1] + (b[1] - a[1]) * (xc - a[0]) / (b[0] - a[0]))

    def iy(yc):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (yc - a[1]) / (b[1] - a[1]), yc)

    for inside, inter in ((lambda p: p[0] >= X0, ix(X0)), (lambda p: p[0] <= X1, ix(X1)),
                          (lambda p: p[1] >= Y0, iy(Y0)), (lambda p: p[1] <= Y1, iy(Y1))):
        P = clip(P, inside, inter)
        if not P:
            return P
    return P


def build_floor_herringbone(M):
    """Strip plank tipis (0,6 x 0,12 m) diputar +45/-45 bergantian; warna tiap plank +-10%."""
    L, W, G = 0.60, 0.12, 0.0045
    X0, X1, Y0, Y1 = -ROOM_X, ROOM_X, -ROOM_Y, ROOM_Y
    c = s = math.sqrt(0.5)
    to_w = lambda u, v: (c * u - s * v, s * u + c * v)
    to_l = lambda x, y: (c * x + s * y, -s * x + c * y)
    cs = [to_l(x, y) for x in (X0, X1) for y in (Y0, Y1)]
    umin, umax = min(p[0] for p in cs), max(p[0] for p in cs)
    vmin, vmax = min(p[1] for p in cs), max(p[1] for p in cs)
    m0, m1 = math.floor((umin - vmax - L) / (2 * L)) - 1, math.ceil((umax - vmin + L) / (2 * L)) + 1
    k0, k1 = math.floor((umin + vmin - 3 * L) / (2 * W)) - 1, math.ceil((umax + vmax + 3 * L) / (2 * W)) + 1
    V, F, UV, COL = [], [], [], []
    base = rgb(WOOD)
    for m in range(m0, m1 + 1):
        for k in range(k0, k1 + 1):
            ox, oy = k * W + m * L, k * W - m * L
            for horiz, (u0, v0, u1, v1) in ((True, (ox, oy, ox + L, oy + W)),
                                            (False, (ox, oy + W, ox + W, oy + W + L))):
                u0g, v0g, u1g, v1g = u0 + G / 2, v0 + G / 2, u1 - G / 2, v1 - G / 2
                poly = _clip([to_w(u0g, v0g), to_w(u1g, v0g), to_w(u1g, v1g), to_w(u0g, v1g)], X0, X1, Y0, Y1)
                if len(poly) < 3:
                    continue
                area = 0.5 * sum(poly[i - 1][0] * poly[i][1] - poly[i][0] * poly[i - 1][1] for i in range(len(poly)))
                if abs(area) < 2e-4:
                    continue
                f = random.uniform(0.9, 1.1)
                h = random.uniform(-0.035, 0.035)
                col = (base[0] * f * (1 + h), base[1] * f, base[2] * f * (1 - h), 1.0)
                ou, ov = random.uniform(0, 20), random.uniform(0, 20)
                idx = []
                for (x, y) in poly:
                    lu, lv = to_l(x, y)
                    UV.append((lu - u0 + ou, lv - v0 + ov) if horiz else (lv - v0 + ou, lu - u0 + ov))
                    COL.append(col)
                    idx.append(len(V))
                    V.append((x, y, 0.0))
                F.append(idx)
    ob = mesh_obj("Floor_Herringbone", V, F, M["floor"])
    me = ob.data
    uvl = me.uv_layers.new(name="UVMap")
    flat_uv = [c for uv in UV for c in uv]
    uvl.data.foreach_set("uv", flat_uv)
    ca = me.color_attributes.new(name="plank", type="FLOAT_COLOR", domain="CORNER")
    ca.data.foreach_set("color", [c for col in COL for c in col])
    print("Herringbone planks:", len(F))
    return ob


# ================================================================ zona: papan checklist
def build_checklist(M):
    zone("03_Checklist")
    y = ROOM_Y - 0.025
    cx, w, z0, z1 = -1.3, 2.3, 1.1, 2.6
    root = empty("Checklist_Board", (cx, y, (z0 + z1) / 2))
    h = z1 - z0
    box("Board_Teal", (w, 0.04, h), (0, 0.005, 0), M["teal"], bev=0.015, parent=root)
    fr = 0.05
    box("Board_Frame_T", (w + fr * 2, 0.06, fr), (0, -0.005, h / 2 + fr / 2), M["gold"], bev=0.01, parent=root)
    box("Board_Frame_B", (w + fr * 2, 0.06, fr), (0, -0.005, -h / 2 - fr / 2), M["gold"], bev=0.01, parent=root)
    box("Board_Frame_L", (fr, 0.06, h), (-w / 2 - fr / 2, -0.005, 0), M["gold"], bev=0.01, parent=root)
    box("Board_Frame_R", (fr, 0.06, h), (w / 2 + fr / 2, -0.005, 0), M["gold"], bev=0.01, parent=root)
    pw, ph = 1.9, 1.3
    py = -0.018
    box("Paper_Cream", (pw, 0.006, ph), (-0.05, py, 0), M["cream"], parent=root)
    fy = py - 0.003  # permukaan depan kertas
    text("Checklist_Title", "CHECKLIST", (-0.05, fy - 0.0035, 0.5), (math.pi / 2, 0, 0), 0.15, M["teal"], 0.003, root)
    box("Title_Underline", (1.15, 0.004, 0.018), (-0.05, fy - 0.002, 0.405), M["coral"], parent=root)
    rows = [0.25, 0.06, -0.13, -0.32, -0.51]
    for i, rz in enumerate(rows):
        bx = -0.85
        box(f"Checkbox_{i+1}", (0.11, 0.012, 0.11), (bx, fy - 0.0055, rz), M["pink"], bev=0.01, parent=root)
        cy_ = fy - 0.0115 - 0.004  # tepat di depan kotak centang
        if i < 4:  # 4 dicentang, 1 belum
            bar_xz(f"Check_{i+1}_a", (bx - 0.035, rz + 0.005), (bx - 0.008, rz - 0.028), 0.018, cy_, 0.008, M["gold"], root)
            bar_xz(f"Check_{i+1}_b", (bx - 0.008, rz - 0.028), (bx + 0.05, rz + 0.05), 0.018, cy_, 0.008, M["gold"], root)
        ln = random.uniform(0.75, 1.15)
        box(f"Text_Line_{i+1}", (ln, 0.003, 0.03), (-0.72 + ln / 2, fy - 0.002, rz + 0.012), M["teal"], parent=root)
        ln2 = ln * random.uniform(0.35, 0.6)
        box(f"Text_Line_{i+1}_b", (ln2, 0.003, 0.018), (-0.72 + ln2 / 2, fy - 0.002, rz - 0.032), M["coral"] if i % 2 else M["pink"], parent=root)
    for j, (sx, sz, mm) in enumerate(((0.62, 0.2, M["pink"]), (0.66, -0.22, M["coral"]), (0.56, -0.46, M["pink"]))):
        box(f"Sticky_Note_{j+1}", (0.2, 0.004, 0.2), (sx, fy - 0.003, sz), mm,
            rot=(0, math.radians(random.uniform(-7, 7)), 0), parent=root)
    for j, (px, pz) in enumerate(((-0.95, 0.6), (0.85, 0.6), (-0.95, -0.6), (0.85, -0.6))):
        sphere(f"Pin_{j+1}", 0.018, (px, fy - 0.012, pz), M["coral"], parent=root, seg=12, rings=8)


# ================================================================ zona: meja kerja utama
def office_chair(name, loc, face, seat_m, M):
    root = empty(name, loc, (0, 0, yaw_to(face)))
    for i in range(5):
        a = 2 * math.pi * i / 5
        d = (-math.sin(a), math.cos(a))
        box(f"{name}_Star_{i}", (0.045, 0.3, 0.03), (d[0] * 0.15, d[1] * 0.15, 0.075), M["dark"], rot=(0, 0, a), parent=root)
        sphere(f"{name}_Wheel_{i}", 0.03, (d[0] * 0.29, d[1] * 0.29, 0.03), M["dark"], parent=root, seg=12, rings=8)
    cyl(f"{name}_Gas", 0.025, 0.34, (0, 0, 0.26), M["gold"], parent=root, seg=16)
    box(f"{name}_Seat", (0.5, 0.48, 0.08), (0, 0, 0.47), seat_m, bev=0.03, parent=root)
    box(f"{name}_BackBar", (0.05, 0.03, 0.34), (0, -0.25, 0.6), M["dark"], parent=root)
    box(f"{name}_Back", (0.46, 0.06, 0.46), (0, -0.27, 0.86), seat_m, bev=0.03, rot=(math.radians(-8), 0, 0), parent=root)
    return root


def monitor(name, loc, rot_z, chart, M, parent):
    root = empty(name, loc, (0, 0, rot_z), parent)
    box(f"{name}_Base", (0.24, 0.17, 0.015), (0, 0.04, 0.0075), M["dark"], bev=0.006, parent=root)
    box(f"{name}_Neck", (0.04, 0.03, 0.25), (0, 0.05, 0.13), M["dark"], bev=0.008, parent=root)
    sw, sh, sz = 0.64, 0.38, 0.38
    box(f"{name}_Housing", (sw, 0.03, sh), (0, 0.03, sz), M["dark"], bev=0.008, parent=root)
    y = 0.015 - 0.0012
    box(f"{name}_Display", (sw - 0.03, 0.002, sh - 0.03), (0, y, sz), M["screen_bg"], parent=root)
    y -= 0.0022
    if chart == "bar":
        hs = [0.12, 0.2, 0.15, 0.26, 0.21, 0.29]
        cols = [M["scr_teal"], M["scr_pink"], M["scr_coral"], M["scr_teal"], M["scr_gold"], M["scr_pink"]]
        for i, (hh, mm) in enumerate(zip(hs, cols)):
            box(f"{name}_Bar_{i}", (0.055, 0.002, hh), (-0.22 + i * 0.085, y, sz - 0.14 + hh / 2), mm, parent=root)
        box(f"{name}_Axis", (0.54, 0.002, 0.006), (0.0, y - 0.001, sz - 0.142), M["scr_cream"], parent=root)
        box(f"{name}_Title", (0.2, 0.002, 0.02), (-0.16, y, sz + 0.15), M["scr_cream"], parent=root)
    else:  # diagram lingkaran (donat) + legenda
        cx, cz, r, ri = -0.1, sz - 0.005, 0.13, 0.06
        fracs = [(0.45, M["scr_teal"]), (0.3, M["scr_pink"]), (0.25, M["scr_coral"])]
        a0 = math.pi / 2
        for i, (fr, mm) in enumerate(fracs):
            a1 = a0 - fr * 2 * math.pi
            n = max(4, int(48 * fr))
            V, F = [], []
            for j in range(n + 1):
                a = a0 + (a1 - a0) * j / n
                V += [(cx + ri * math.cos(a), y, cz + ri * math.sin(a)), (cx + r * math.cos(a), y, cz + r * math.sin(a))]
            for j in range(n):
                F.append((2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2))
            mesh_obj(f"{name}_Pie_{i}", V, F, mm, parent=root)
            a0 = a1 - 0.03
        for i, mm in enumerate((M["scr_teal"], M["scr_pink"], M["scr_coral"])):
            box(f"{name}_Legend_{i}", (0.03, 0.002, 0.03), (0.12, y, sz + 0.07 - i * 0.07), mm, parent=root)
            box(f"{name}_LegendTxt_{i}", (0.1, 0.002, 0.012), (0.2, y, sz + 0.07 - i * 0.07), M["scr_cream"], parent=root)
    return root


def book(name, size, loc, rz, cover_m, M, parent=None):
    root = empty(name, loc, (0, 0, rz), parent)
    box(f"{name}_Cover", size, (0, 0, size[2] / 2), cover_m, bev=0.004, parent=root)
    box(f"{name}_Pages", (size[0] - 0.012, size[1] - 0.006, size[2] - 0.008), (0.004, 0, size[2] / 2), M["white"], parent=root)
    return root


def build_desk(M):
    zone("04_Workdesk")
    cx, cy, top = -1.0, 0.95, 0.75
    root = empty("Workdesk", (cx, cy, 0))
    box("Desk_Top", (2.0, 0.8, 0.045), (0, 0, top - 0.0225), M["wood"], bev=0.015, parent=root)
    for i, (lx, ly) in enumerate(((-0.94, -0.34), (0.94, -0.34), (-0.94, 0.34), (0.94, 0.34))):
        box(f"Desk_Leg_{i}", (0.04, 0.04, top - 0.045), (lx, ly, (top - 0.045) / 2), M["gold"], bev=0.008, parent=root)
    box("Desk_Drawers", (0.42, 0.6, 0.58), (0.65, 0.05, 0.36), M["pink"], bev=0.015, parent=root)
    for i, dz in enumerate((0.52, 0.34, 0.16)):
        box(f"Drawer_Handle_{i}", (0.14, 0.015, 0.015), (0.65, -0.26, dz), M["gold"], bev=0.004, parent=root)
    monitor("Monitor_Left", (-0.4, 0.2, top), math.radians(10), "bar", M, root)
    monitor("Monitor_Right", (0.32, 0.2, top), math.radians(-8), "pie", M, root)
    box("Keyboard", (0.44, 0.14, 0.018), (-0.05, -0.17, top + 0.009), M["white"], bev=0.006, parent=root)
    box("Mouse", (0.06, 0.1, 0.03), (0.3, -0.17, top + 0.015), M["white"], bev=0.012, parent=root)
    cyl("Mug", 0.04, 0.1, (0.55, -0.12, top + 0.05), M["coral"], parent=root)
    torus("Mug_Handle", 0.028, 0.008, (0.595, -0.12, top + 0.05), M["coral"], rot=(math.pi / 2, 0, 0), parent=root, s1=20, s2=8)
    # 3-4 buku dengan variasi ukuran & rotasi
    zb = top
    for i, (mm, sz) in enumerate(((M["teal"], (0.24, 0.17, 0.035)), (M["pink"], (0.22, 0.16, 0.03)), (M["cream_fab"], (0.2, 0.15, 0.028)))):
        book(f"Book_Stack_{i+1}", sz, (-0.82, 0.02, zb), math.radians(random.uniform(-12, 12)), mm, M, root)
        zb += sz[2]
    book("Book_Single", (0.23, 0.16, 0.03), (0.75, 0.22, top), math.radians(24), M["coral"], M, root)
    office_chair("Office_Chair", (cx, 0.15, 0), (0, 1), M["teal"], M)


# ================================================================ zona: rak printer 3D (dinding kiri)
def printer3d(name, loc, accent, M, parent):
    root = empty(name, loc, parent=parent)
    w, d, h, b = 0.42, 0.42, 0.5, 0.025
    box(f"{name}_Base", (w, d, 0.06), (0, 0, 0.03), M["dark"], bev=0.008, parent=root)
    for i, (px, py) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        box(f"{name}_Post_{i}", (b, b, h), (px * (w - b) / 2, py * (d - b) / 2, h / 2), M["dark"], bev=0.004, parent=root)
    for i, zz in enumerate((0.06 + b / 2, h - b / 2)):
        box(f"{name}_RailX_a{i}", (w, b, b), (0, -(d - b) / 2, zz), M["dark"], parent=root)
        box(f"{name}_RailX_b{i}", (w, b, b), (0, (d - b) / 2, zz), M["dark"], parent=root)
        box(f"{name}_RailY_a{i}", (b, d, b), (-(w - b) / 2, 0, zz), M["dark"], parent=root)
        box(f"{name}_RailY_b{i}", (b, d, b), ((w - b) / 2, 0, zz), M["dark"], parent=root)
    box(f"{name}_Bed", (0.34, 0.34, 0.012), (0, 0, 0.15), M["gold"], bev=0.004, parent=root)
    box(f"{name}_Gantry", (0.03, d - 0.04, 0.03), (0.02, 0, 0.34), M["dark"], parent=root)
    box(f"{name}_Extruder", (0.07, 0.07, 0.08), (0.02, 0.06, 0.32), accent, bev=0.01, parent=root)
    cyl(f"{name}_Nozzle", 0.008, 0.03, (0.02, 0.06, 0.27), M["gold"], r2=0.003, parent=root, seg=10)
    cyl(f"{name}_Print", 0.045, 0.09, (0.02, 0.06, 0.201), M["coral"] if accent != M["coral"] else M["teal"], r2=0.03, parent=root)
    box(f"{name}_Display", (0.004, 0.09, 0.04), (w / 2 + 0.002, -0.1, 0.03), M["scr_teal"], parent=root)


def build_printer_shelf(M):
    zone("05_PrinterShelf")
    x0, x1, y0, y1 = -ROOM_X + 0.02, -ROOM_X + 0.57, -1.4, 1.4
    xc = (x0 + x1) / 2
    for i, yy in enumerate((y0, 0.0, y1)):
        boxmm(f"Shelf_Side_{i}", x0, x1, yy - 0.015, yy + 0.015, 0, 2.0, M["wood"], bev=0.008)
    for i, zz in enumerate((0.05, 0.78, 1.48, 1.98)):
        boxmm(f"Shelf_Board_{i}", x0, x1, y0 + 0.015, y1 - 0.015, zz - 0.015, zz + 0.015, M["wood"], bev=0.006)
    printer3d("Printer3D_A", (xc, 0.7, 0.795), M["teal"], M, None)
    printer3d("Printer3D_B", (xc, -0.7, 0.795), M["coral"], M, None)
    # gulungan filament (torus) di tiang, 2 tiang x 3 = 6 warna
    cols = [M["teal"], M["pink"], M["coral"], mat("Filament_Gold", GOLD, rough=0.4), M["leaf"], M["white"]]
    rz = 1.495 + 0.15
    k = 0
    for bay, (ya, yb) in enumerate(((0.04, 1.36), (-1.36, -0.04))):
        rod(f"Spool_Rod_{bay}", (xc, ya, rz), (xc, yb, rz), 0.012, M["gold"])
        box(f"Spool_Rod_Post_{bay}_a", (0.03, 0.03, 0.15), (xc, ya + 0.02, rz - 0.075), M["gold"])
        box(f"Spool_Rod_Post_{bay}_b", (0.03, 0.03, 0.15), (xc, yb - 0.02, rz - 0.075), M["gold"])
        for s in range(3):
            yc = ya + (yb - ya) * (s + 0.5) / 3
            torus(f"Filament_Spool_{k+1}", 0.085, 0.048, (xc, yc, rz), cols[k], rot=(math.pi / 2, 0, 0), s1=40, s2=14)
            for side in (-1, 1):
                cyl(f"Spool_Flange_{k+1}_{side}", 0.14, 0.008, (xc, yc + side * 0.056, rz), M["dark"],
                    rot=(math.pi / 2, 0, 0), seg=32)
            k += 1
    # kotak simpan di rak bawah & barang cetak di atas
    for i, (yy, mm, hh) in enumerate(((-1.0, M["teal"], 0.3), (-0.42, M["pink"], 0.26), (0.45, M["cream_fab"], 0.3), (1.0, M["coral"], 0.24))):
        box(f"Storage_Box_{i+1}", (0.42, 0.4, hh), (xc, yy, 0.065 + hh / 2), mm, bev=0.015)
    cyl("Print_Vase_Top", 0.06, 0.18, (xc, -0.9, 1.995 + 0.09), M["teal"], r2=0.04)
    box("Print_Cube_Top", (0.1, 0.1, 0.1), (xc, -0.55, 1.995 + 0.05), M["coral"], bev=0.01, rot=(0, 0, 0.4))
    sphere("Print_Ball_Top", 0.06, (xc, 0.55, 1.995 + 0.06), M["pink"])
    text("Sign_SukiOffice", "SUKI OFFICE", (-ROOM_X + 0.012, 0.0, 2.42), (math.pi / 2, 0, math.pi / 2), 0.26, M["gold"], 0.008)


# ================================================================ kursi & meja bundar
def dining_chair(name, loc, face, cushion_m, M):
    root = empty(name, loc, (0, 0, yaw_to(face)))
    box(f"{name}_Seat", (0.44, 0.42, 0.045), (0, 0, 0.44), M["wood"], bev=0.012, parent=root)
    box(f"{name}_Cushion", (0.41, 0.39, 0.045), (0, 0.005, 0.483), cushion_m, bev=0.018, parent=root)
    for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        rod(f"{name}_Leg_{i}", (sx * 0.18, sy * 0.17, 0.42), (sx * 0.2, sy * 0.2, 0.0), 0.017, M["wood"], parent=root)
    for i, sx in enumerate((-1, 1)):
        rod(f"{name}_BackPost_{i}", (sx * 0.17, -0.19, 0.44), (sx * 0.18, -0.235, 0.88), 0.016, M["wood"], parent=root)
    box(f"{name}_Backrest", (0.42, 0.035, 0.17), (0, -0.226, 0.79), cushion_m, bev=0.015, rot=(math.radians(-9), 0, 0), parent=root)
    return root


def build_round_table(M):
    zone("06_RoundTable")
    cx, cy = 2.0, -0.4
    cyl("Rug_Teal_Border", 1.62, 0.01, (cx, cy, 0.005), M["teal_fab"], seg=96)
    cyl("Rug_Cream", 1.52, 0.012, (cx, cy, 0.007), M["cream_fab"], seg=96)
    cyl("RoundTable_Top", 0.62, 0.04, (cx, cy, 0.73), M["wood"], seg=64, bev=0.012)
    cyl("RoundTable_Column", 0.045, 0.68, (cx, cy, 0.37), M["gold"], seg=20)
    cyl("RoundTable_Base", 0.3, 0.03, (cx, cy, 0.028), M["gold"], seg=48, bev=0.008)
    for i, a in enumerate((45, 135, 225, 315)):
        ar = math.radians(a)
        px, py = cx + 0.95 * math.cos(ar), cy + 0.95 * math.sin(ar)
        dining_chair(f"RoundTable_Chair_{i+1}", (px, py, 0.013), (cx - px, cy - py), M["pink"] if i % 2 == 0 else M["teal_fab"], M)
    # tanaman pot di tengah meja
    top = 0.75
    cyl("TablePlant_Pot", 0.075, 0.12, (cx, cy, top + 0.06), M["white"], r2=0.09, seg=32, bev=0.006)
    cyl("TablePlant_Soil", 0.082, 0.01, (cx, cy, top + 0.112), M["soil"], seg=24)
    mb = MB()
    for i in range(11):
        az = i * 2.4 + random.uniform(-0.2, 0.2)
        V, F = leaf_geom(random.uniform(0.15, 0.22), random.uniform(0.06, 0.08), 7, 2, droop=0.45, fold=0.25)
        mb.add(V, F, i % 2, orient((cx + 0.02 * math.cos(az), cy + 0.02 * math.sin(az), top + 0.11), az, math.radians(random.uniform(45, 72))))
    mb.build("TablePlant_Leaves", [M["leaf"], M["leaf2"]])
    # laptop + 2 mug
    lr = empty("Laptop", (cx - 0.27, cy + 0.27, top), (0, 0, yaw_to((1.0, -1.0))))
    box("Laptop_Base", (0.32, 0.22, 0.014), (0, 0, 0.007), M["white"], bev=0.004, parent=lr)
    scr = empty("Laptop_Hinge", (0, 0.11, 0.014), (math.radians(-15), 0, 0), lr)
    box("Laptop_Lid", (0.32, 0.01, 0.21), (0, 0.0, 0.105), M["white"], bev=0.004, parent=scr)
    box("Laptop_Screen", (0.29, 0.002, 0.18), (0, -0.0062, 0.105), M["scr_cream"], parent=scr)
    for i, (dx, dy, mm) in enumerate(((0.28, -0.12, M["teal"]), (-0.05, -0.33, M["coral"]))):
        cyl(f"Table_Mug_{i+1}", 0.038, 0.095, (cx + dx, cy + dy, top + 0.0475), mm)


# ================================================================ zona: meja depan (kreator)
def build_front_desk(M):
    zone("07_FrontDesk")
    cx, cy, top = -2.4, -1.9, 0.75
    box("FrontDesk_Top", (1.5, 0.65, 0.045), (cx, cy, top - 0.0225), M["wood"], bev=0.015)
    for i, (lx, ly) in enumerate(((-0.7, -0.29), (0.7, -0.29), (-0.7, 0.29), (0.7, 0.29))):
        box(f"FrontDesk_Leg_{i}", (0.04, 0.04, top - 0.045), (cx + lx, cy + ly, (top - 0.045) / 2), M["gold"], bev=0.008)
    office_chair("Creator_Chair", (cx, -1.25, 0), (0, -1), M["pink"], M)
    # ring light (torus emissive) di stand
    ry = cy - 0.22
    cyl("RingLight_Base", 0.07, 0.015, (cx, ry, top + 0.0075), M["dark"], seg=24)
    cyl("RingLight_Pole", 0.01, 0.36, (cx, ry, top + 0.195), M["dark"], seg=10)
    torus("RingLight_Ring", 0.2, 0.022, (cx, ry, top + 0.575), M["ring"], rot=(math.pi / 2, 0, 0), s1=56, s2=12)
    torus("RingLight_Housing", 0.2, 0.026, (cx, ry - 0.012, top + 0.575), M["white"], rot=(math.pi / 2, 0, 0), s1=56, s2=12)
    # kamera di tripod: 3 kaki silinder miring
    apex = Vector((cx, cy - 0.12, top + 0.38))
    for i, a in enumerate((90, 210, 330)):
        ar = math.radians(a)
        foot = Vector((cx + 0.13 * math.cos(ar), cy - 0.12 + 0.13 * math.sin(ar), top))
        rod(f"Tripod_Leg_{i+1}", apex, foot, 0.008, M["dark"], seg=8)
    rod("Tripod_Column", apex, apex + Vector((0, 0, 0.1)), 0.012, M["dark"], seg=10)
    cam = empty("Camera_Body_Root", apex + Vector((0, 0, 0.15)))
    box("Camera_Body", (0.14, 0.07, 0.09), (0, 0, 0), M["dark"], bev=0.01, parent=cam)
    cyl("Camera_Lens", 0.035, 0.07, (0, 0.07, 0), M["dark"], rot=(math.pi / 2, 0, 0), parent=cam, seg=24)
    torus("Camera_Lens_Ring", 0.035, 0.006, (0, 0.105, 0), M["gold"], rot=(math.pi / 2, 0, 0), parent=cam, s1=24, s2=8)
    box("Camera_Top_Dial", (0.03, 0.03, 0.015), (0.04, 0, 0.052), M["coral"], bev=0.004, parent=cam)
    # mic kecil di stand
    mx, my = cx + 0.45, cy + 0.12
    cyl("Mic_Base", 0.055, 0.014, (mx, my, top + 0.007), M["gold"], seg=24, bev=0.004)
    rod("Mic_Stem", (mx, my, top), (mx, my + 0.02, top + 0.2), 0.007, M["gold"], seg=8)
    mic = empty("Mic", (mx, my + 0.025, top + 0.24), (math.radians(-30), 0, 0))
    cyl("Mic_Body", 0.022, 0.1, (0, 0, 0), M["coral"], parent=mic, seg=20)
    sphere("Mic_Grille", 0.027, (0, 0, 0.06), M["dark"], parent=mic, seg=16, rings=10)
    # sedikit properti meja
    book("FrontDesk_Notebook", (0.21, 0.15, 0.018), (cx - 0.5, cy + 0.12, top), math.radians(-18), M["teal"], M)
    cyl("FrontDesk_Cup", 0.035, 0.09, (cx - 0.55, cy - 0.15, top + 0.045), M["pink"])


# ================================================================ dekorasi: lampu, tirai, tanaman
def pendant(name, x, y, zb, M):
    root = empty(name, (x, y, zb))
    shade = cyl(f"{name}_Shade", 0.21, 0.25, (0, 0, 0.125), M["cream"], parent=root, seg=48, r2=0.055, caps=False)
    sol = shade.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness, sol.offset = 0.008, -1.0
    cyl(f"{name}_Cap", 0.06, 0.05, (0, 0, 0.265), M["gold"], parent=root, seg=24)
    torus(f"{name}_Rim", 0.21, 0.008, (0, 0, 0.0), M["gold"], parent=root, s1=48, s2=8)
    b = sphere(f"{name}_Bulb", 0.055, (0, 0, 0.055), M["bulb"], parent=root)
    b.visible_shadow = False
    top = ROOM_H - zb
    cyl(f"{name}_Cord", 0.005, top - 0.29, (0, 0, 0.29 + (top - 0.29) / 2), M["dark"], parent=root, seg=8)
    cyl(f"{name}_Canopy", 0.06, 0.03, (0, 0, top - 0.015), M["gold"], parent=root, seg=24)
    lt = bpy.data.lights.new(f"{name}_Light", "POINT")
    lt.energy, lt.shadow_soft_size, lt.color = 45.0, 0.045, rgb(WARM)
    lo = bpy.data.objects.new(f"{name}_Light", lt)
    lo.location = (0, 0, 0.05)
    _link(lo, root)


def curtain(name, x0, x1, z0, z1, y, m, folds=6, amp=0.035):
    nx, nz, V, F = folds * 8, 14, [], []
    for i in range(nz + 1):
        t = i / nz
        z = z0 + (z1 - z0) * t
        a = amp * (1.0 + 0.5 * (1 - t))
        for j in range(nx + 1):
            s = j / nx
            V.append((x0 + (x1 - x0) * s, y - a * (0.5 + 0.5 * math.sin(2 * math.pi * folds * s)), z))
    for i in range(nz):
        for j in range(nx):
            a = i * (nx + 1) + j
            F.append((a, a + 1, a + nx + 2, a + nx + 1))
    ob = mesh_obj(name, V, F, m, smooth=True)
    sol = ob.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.008
    return ob


def plant_pot(name, loc, r, h, m, M, r_top=None):
    cyl(f"{name}_Pot", r, h, (loc[0], loc[1], h / 2), m, r2=r_top or r * 1.12, seg=40, bev=0.01)
    torus(f"{name}_Pot_Rim", (r_top or r * 1.12), 0.012, (loc[0], loc[1], h), M["gold"], s1=40, s2=8)
    cyl(f"{name}_Soil", (r_top or r * 1.12) - 0.01, 0.012, (loc[0], loc[1], h - 0.02), M["soil"], seg=32)
    return h - 0.02


def _fit(c, az, reach, bounds):
    """Pendekkan jangkauan agar daun tidak menembus dinding/tirai."""
    x0, x1, y0, y1 = bounds
    dx, dy = math.cos(az), math.sin(az)
    t = reach
    if dx > 1e-6: t = min(t, (x1 - c[0]) / dx)
    if dx < -1e-6: t = min(t, (x0 - c[0]) / dx)
    if dy > 1e-6: t = min(t, (y1 - c[1]) / dy)
    if dy < -1e-6: t = min(t, (y0 - c[1]) / dy)
    return max(0.15, t)


def monstera(name, pos, bounds, M):
    zt = plant_pot(name, pos, 0.2, 0.38, M["white"], M)
    mb = MB()
    n = 11
    for i in range(n):
        az = i * math.radians(137.5) + random.uniform(-0.25, 0.25)
        hgt = zt + random.uniform(0.25, 0.8)
        rr = random.uniform(0.1, 0.26)
        L = random.uniform(0.42, 0.56)
        pitch = math.radians(random.uniform(10, 38))
        need = rr + L * math.cos(pitch) + 0.08
        avail = _fit(pos, az, need, bounds)
        if avail < need * 0.6:
            az += math.pi
            avail = _fit(pos, az, need, bounds)
        s = min(1.0, avail / need)
        rr, L = rr * s, L * s
        B = (pos[0] + rr * math.cos(az), pos[1] + rr * math.sin(az), hgt)
        mid = (pos[0] + rr * 0.4 * math.cos(az), pos[1] + rr * 0.4 * math.sin(az), zt + (hgt - zt) * 0.7)
        mb.tube((pos[0], pos[1], zt), mid, 0.009, 2, seg=6)
        mb.tube(mid, B, 0.008, 2, seg=6)
        V, F = leaf_geom(L, L * 1.05, nu=12, nv=5, droop=0.3, fold=0.1, base=0.16, slits=(3, 6, 9))
        mb.add(V, F, i % 2, orient(B, az, pitch, random.uniform(-0.25, 0.25)))
    mb.build(f"{name}_Leaves", [M["leaf"], M["leaf2"], M["stem"]])


def palm(name, pos, bounds, M):
    zt = plant_pot(name, pos, 0.19, 0.34, M["teal"], M)
    mb = MB()
    stems = [(0.03, 0.02, 0.85), (-0.05, 0.03, 1.05), (0.02, -0.05, 0.7)]
    for si, (ox, oy, hh) in enumerate(stems):
        top = Vector((pos[0] + ox * 3, pos[1] + oy * 3, zt + hh))
        mb.tube((pos[0] + ox, pos[1] + oy, zt), top, 0.014, 2, seg=8, r2=0.01)
        for fi in range(4):
            az = random.uniform(0, 2 * math.pi)
            want = random.uniform(0.55, 0.75)
            hr = _fit(top, az, want + 0.1, bounds) - 0.1
            if hr < 0.3:  # terlalu dekat dinding -> arahkan menjauh
                az += math.pi
                hr = _fit(top, az, want + 0.1, bounds) - 0.1
            e0 = math.radians(random.uniform(25, 50))
            Lf = max(0.2, hr) / math.cos(e0)
            pts = []
            for t in [j / 14 for j in range(15)]:
                d, z = t * Lf * math.cos(e0), Lf * (math.sin(e0) * t - 0.6 * t * t)
                pts.append(Vector((top.x + d * math.cos(az), top.y + d * math.sin(az), top.z + z)))
            for j in range(14):
                mb.tube(pts[j], pts[j + 1], 0.005, 2, seg=5)
            for j in range(2, 15):
                t = j / 14
                p = pts[j]
                for side in (-1, 1):
                    V, F = leaf_geom(0.24 * (1.05 - 0.6 * t), 0.035, nu=5, nv=1, droop=0.5, fold=0.1)
                    mb.add(V, F, 0 if (j + side) % 2 == 0 else 1, orient(p, az + side * math.radians(65), math.radians(-12)))
    mb.build(f"{name}_Fronds", [M["leaf"], M["leaf2"], M["stem"]])


def hanging_plant(name, x, y, zp, M, max_len=0.95):
    root_z = zp
    cyl(f"{name}_Pot", 0.1, 0.15, (x, y, root_z + 0.075), M["white"], r2=0.135, seg=32, bev=0.008)
    torus(f"{name}_Rim", 0.135, 0.01, (x, y, root_z + 0.15), M["gold"], s1=32, s2=8)
    hook = Vector((x, y, root_z + 0.6))
    for i in range(3):
        a = 2 * math.pi * i / 3
        rod(f"{name}_Cord_{i}", (x + 0.13 * math.cos(a), y + 0.13 * math.sin(a), root_z + 0.15), hook, 0.004, M["cream"], seg=6)
    rod(f"{name}_Cord_Top", hook, (x, y, ROOM_H), 0.005, M["cream"], seg=6)
    torus(f"{name}_Ring", 0.025, 0.006, tuple(hook), M["gold"], s1=16, s2=6)
    mb = MB()
    top = root_z + 0.14
    for i in range(9):  # sulur menjuntai
        a = 2 * math.pi * i / 9 + random.uniform(-0.2, 0.2)
        ln = random.uniform(0.45, max_len)
        prev = Vector((x + 0.12 * math.cos(a), y + 0.12 * math.sin(a), top))
        n = int(ln / 0.06)
        for j in range(1, n + 1):
            t = j / n
            out = 0.12 + 0.1 * math.sin(min(1, t * 2) * math.pi / 2)
            p = Vector((x + out * math.cos(a) + 0.02 * math.sin(t * 9), y + out * math.sin(a) + 0.02 * math.cos(t * 7), top - ln * t ** 1.2))
            mb.tube(prev, p, 0.003, 2, seg=4)
            V, F = leaf_geom(0.075, 0.06, nu=5, nv=2, droop=0.4, fold=0.2, base=0.15)
            mb.add(V, F, j % 2, orient(p, a + (1 if j % 2 else -1) * 0.9, math.radians(-35), random.uniform(-0.4, 0.4)))
            prev = p
    for i in range(12):  # rumpun atas
        a = i * 2.4
        V, F = leaf_geom(0.11, 0.08, nu=6, nv=2, droop=0.5, fold=0.2, base=0.15)
        mb.add(V, F, i % 2, orient((x + 0.04 * math.cos(a), y + 0.04 * math.sin(a), top), a, math.radians(random.uniform(20, 55))))
    mb.build(f"{name}_Vines", [M["leaf"], M["leaf2"], M["stem"]])


def build_decor(M):
    zone("08_Decor")
    pendant("Pendant_Lamp_Desk", -1.05, 0.85, 2.15, M)
    pendant("Pendant_Lamp_RoundTable", 2.0, -0.4, 2.05, M)
    pendant("Pendant_Lamp_FrontDesk", -2.4, -1.9, 2.2, M)
    # tirai teal di jendela + rel emas
    y = ROOM_Y - 0.14
    curtain("Curtain_Left", 0.52, 1.22, 0.7, 2.86, y, M["teal_fab"])
    curtain("Curtain_Right", 2.58, 3.28, 0.7, 2.86, y, M["teal_fab"])
    rod("Curtain_Rod", (0.4, y - 0.02, 2.9), (3.4, y - 0.02, 2.9), 0.014, M["gold"])
    for i, xx in enumerate((0.38, 3.42)):
        sphere(f"Curtain_Rod_Finial_{i}", 0.03, (xx, y - 0.02, 2.9), M["gold"], seg=16, rings=10)
    # kabinet rendah di bawah jendela
    boxmm("Credenza", 1.0, 2.8, 2.55, 2.98, 0.08, 0.62, M["pink"], bev=0.02)
    for i, xx in enumerate((1.3, 1.9, 2.5)):
        box(f"Credenza_Leg_{i}", (0.03, 0.03, 0.08), (xx, 2.6, 0.04), M["gold"])
        box(f"Credenza_Handle_{i}", (0.1, 0.012, 0.012), (xx, 2.545, 0.5), M["gold"])
    cyl("Credenza_Vase", 0.06, 0.22, (2.45, 2.77, 0.73), M["coral"], r2=0.035, seg=32)
    book("Credenza_Book_1", (0.25, 0.18, 0.035), (1.4, 2.76, 0.62), math.radians(8), M["teal"], M)
    book("Credenza_Book_2", (0.22, 0.16, 0.03), (1.42, 2.76, 0.655), math.radians(-6), M["cream_fab"], M)
    sphere("Credenza_Gold_Ball", 0.05, (1.9, 2.78, 0.67), M["gold"])
    # tanaman: monstera & palem di pot lantai, 2 tanaman gantung
    monstera("Monstera", (3.4, 1.85), (2.5, 3.95, 0.9, 2.7), M)
    palm("Palm", (-3.35, 2.35), (-3.95, -2.6, 1.65, 2.9), M)
    hanging_plant("Hanging_Plant_1", 3.62, 2.45, 2.2, M, max_len=0.6)
    hanging_plant("Hanging_Plant_2", -3.55, -2.45, 2.2, M)


# ================================================================ figur manusia (opsional, sederhana)
def seated_person(name, loc, face, seat_h, cols, M, hand_z=0.795, reach=0.46, floor_z=0.0):
    shirt, pants, skin, hair = cols
    Mx = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw_to(face), 4, "Z")
    mb, hz = MB(), seat_h + 0.07
    for sx in (-0.095, 0.095):
        knee = (sx * 1.05, 0.40, hz + 0.02)
        mb.capsule((sx, -0.02, hz), knee, 0.068, 1, Mx)
        mb.capsule(knee, (sx * 1.05, 0.44, floor_z + 0.1), 0.055, 1, Mx)
        mb.sphere((sx * 1.05, 0.5, floor_z + 0.04), 0.05, 4, Mx, scale=(0.9, 1.7, 0.75))
    mb.sphere((0, -0.03, hz + 0.27), 1.0, 0, Mx, scale=(0.18, 0.125, 0.3), seg=18, rings=12)
    mb.capsule((0, -0.01, hz + 0.52), (0, 0.0, hz + 0.6), 0.045, 2, Mx)
    mb.sphere((0, 0.02, hz + 0.7), 0.105, 2, Mx, seg=20, rings=12)
    mb.sphere((0, -0.012, hz + 0.728), 0.112, 3, Mx, scale=(1.0, 1.0, 0.95), seg=20, rings=12)
    for sx in (-0.036, 0.036):  # mata sederhana
        mb.sphere((sx, 0.115, hz + 0.705), 0.012, 4, Mx, seg=10, rings=6)
    for sx in (-1, 1):
        sh, el, hd = (sx * 0.17, -0.02, hz + 0.45), (sx * 0.21, 0.14, hz + 0.24), (sx * 0.14, reach, hand_z)
        mb.capsule(sh, el, 0.046, 0, Mx)
        mb.capsule(el, hd, 0.04, 0, Mx)
        mb.sphere(hd, 0.038, 2, Mx)
    return mb.build(name, [shirt, pants, skin, hair, M["dark"]])


def build_people(M):
    zone("09_People")
    skin1, skin2, skin3 = mat("Skin_1", "#E8B996", 0.55), mat("Skin_2", "#C48A62", 0.55), mat("Skin_3", "#8E5D3F", 0.55)
    hair1, hair2 = mat("Hair_Dark", "#2E221C", 0.5), mat("Hair_Brown", "#5A3A26", 0.5)
    navy, cream_p = mat("Pants_Navy", "#33415C", 0.7), mat("Pants_Cream", CREAM, 0.7)
    seated_person("Person_Workdesk", (-1.0, 0.15, 0), (0, 1), 0.51, (M["coral"], navy, skin1, hair1), M)
    seated_person("Person_RoundTable", (2.0 - 0.95 * math.sqrt(0.5), -0.4 + 0.95 * math.sqrt(0.5), 0),
                  (math.sqrt(0.5), -math.sqrt(0.5)), 0.518, (M["teal_fab"], cream_p, skin2, hair2), M,
                  reach=0.42, floor_z=0.013)
    seated_person("Person_Creator", (-2.4, -1.25, 0), (0, -1), 0.51, (M["pink"], navy, skin3, hair1), M)


# ================================================================ cahaya, world, kamera, render
def build_lighting():
    zone("02_Lighting")
    sun = bpy.data.lights.new("Sun_Skylight", "SUN")
    sun.energy, sun.angle, sun.color = SUN_ENERGY, math.radians(3.0), rgb("#FFE9C4")
    so = bpy.data.objects.new("Sun_Skylight", sun)
    so.rotation_euler = Vector(SUN_DIR).normalized().to_track_quat("-Z", "Y").to_euler()
    _link(so)

    def area(name, loc, size, power, target, spread=180.0):
        l = bpy.data.lights.new(name, "AREA")
        l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", size[0], size[1], power, rgb(WARM)
        l.spread = math.radians(spread)  # softbox: cahaya fokus ke zonanya, tidak menenggelamkan sinar skylight
        o = bpy.data.objects.new(name, l)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        o.visible_camera = False
        _link(o)

    area("Area_Warm_West", (-2.9, -0.5, 3.05), (2.0, 3.6), AREA_W, (-2.9, -0.5, 0), spread=95)
    area("Area_Warm_Back", (1.6, 2.35, 3.05), (3.2, 0.9), AREA_W * 0.6, (1.6, 2.35, 0), spread=110)
    area("Area_Warm_Fill", (4.0, -8.5, 4.0), (5.0, 3.0), AREA_W, (-0.5, 0.5, 1.0))

    w = bpy.data.worlds.new("World_WarmGray")
    bpy.context.scene.world = w
    if w.node_tree is None:
        w.use_nodes = True
    bg = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg is None:
        bg = w.node_tree.nodes.new("ShaderNodeBackground")
        out = w.node_tree.nodes.get("World Output") or w.node_tree.nodes.new("ShaderNodeOutputWorld")
        w.node_tree.links.new(bg.outputs[0], out.inputs["Surface"])
    bg.inputs["Color"].default_value = rgba("#EDE4D6")
    bg.inputs["Strength"].default_value = WORLD_STRENGTH
    # latar krem hangat hanya untuk sinar kamera (pencahayaan tetap dari bg di atas)
    nt = w.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_WORLD")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Color"].default_value = rgba(_env("SUKI_BGC", "#EBCDB4"))
    bg_cam.inputs["Strength"].default_value = float(_env("SUKI_BGS", 2.0))
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg.outputs[0], mix.inputs[1])
    nt.links.new(bg_cam.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])


def build_camera_and_render():
    zone("10_Camera")
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("Camera")
    cd.lens, cd.sensor_width, cd.clip_end = CAM_LENS, 36.0, 100.0
    cam = bpy.data.objects.new("Camera", cd)
    cam.location = CAM_LOC
    cam.rotation_euler = (Vector(CAM_TGT) - Vector(CAM_LOC)).to_track_quat("-Z", "Y").to_euler()
    _link(cam)
    sc.camera = cam
    r, cy = sc.render, sc.cycles
    r.engine = "CYCLES"
    cy.device = "CPU"
    cy.samples = 24 if FAST else 128
    cy.use_adaptive_sampling, cy.adaptive_threshold = True, 0.01
    cy.use_denoising = True
    try:
        cy.denoiser = "OPENIMAGEDENOISE"
    except TypeError:
        pass
    cy.max_bounces, cy.diffuse_bounces, cy.glossy_bounces = 8, 4, 4
    cy.transmission_bounces, cy.transparent_max_bounces = 8, 16
    cy.caustics_reflective = cy.caustics_refractive = False
    cy.blur_glossy = 1.0
    r.resolution_x, r.resolution_y = 1280, 720
    r.resolution_percentage = int(_env("SUKI_PCT", 50 if FAST else 100))
    r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGB"
    v = sc.view_settings
    v.view_transform = "AgX"
    try:
        v.look = LOOK
    except TypeError:
        pass
    v.exposure = EXPOSURE
    r.filepath = os.path.join(OUT, _env("SUKI_NAME", "preview_fast.png" if FAST else "preview.png"))


def main():
    clear_scene()
    M = build_materials()
    build_room(M)
    build_checklist(M)
    build_desk(M)
    build_printer_shelf(M)
    build_round_table(M)
    build_front_desk(M)
    build_decor(M)
    build_people(M)
    build_lighting()
    build_camera_and_render()
    for name, c in _COLL.items():
        print(f"  {name}: {len(c.objects)} objek")
    print("TOTAL OBJEK:", len(bpy.data.objects))
    blend = os.path.join(OUT, "suki_office.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print("Tersimpan:", blend)
    bpy.ops.render.render(write_still=True)
    print("Render:", bpy.context.scene.render.filepath)


main()
