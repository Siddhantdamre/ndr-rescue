# Models the things that stand and move on the 3D street: vehicles, people, trees and rooftop water tanks.
# Run: blender -b --factory-startup --python scripts/blender/models.py
# Writes public/world/art/models.bin (all vertices, packed) and models.json (what is where in it).
import json, math, os, random
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'world', 'art')
random.seed(11); bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 24; scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = .7
models = {}  # name -> list of (material on the page, positions, normals, colours, uvs, triangles)

# Colours are written into the vertices. The page multiplies them, so white parts can be tinted per person or per car.
WHITE, DARK, RUBBER, GLASS, STEEL = (.9, .9, .88), (.03, .032, .035), (.022, .022, .024), (.05, .07, .08), (.55, .57, .58)


def paint(name, colour):
    """`name` is the page's material: paint, plain, metal, glass, lamp. The colour goes with it."""
    key = f'{name}|{",".join(f"{c:.3f}" for c in colour)}'
    return bpy.data.materials.get(key) or bpy.data.materials.new(key)


def link(me, mat, bevel=0, smooth=True):
    o = bpy.data.objects.new('o', me); scene.collection.objects.link(o); me.materials.clear(); me.materials.append(mat)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 1 if bevel < .03 else 2 if bevel < .07 else 3; b.limit_method = 'ANGLE'; b.angle_limit = .5; b.harden_normals = False
    if smooth:
        for p in me.polygons: p.use_smooth = True
    w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return o


def box(mat, w, d, h, x, y, z, bevel=.01, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts); me = bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free()
    o = link(me, mat, bevel, bool(bevel)); o.location = (x, y, z); o.rotation_euler = rot; return o


def tube(mat, r1, r2, h, x, y, z, rot=(0, 0, 0), sides=20, bevel=0):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r1, radius2=r2, depth=h); me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); me.update()
    o = link(me, mat, bevel, False); o.location = (x, y, z); o.rotation_euler = rot
    for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    return o


def ball(mat, r, x, y, z, scale=(1, 1, 1), seg=16):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2 + 2), radius=r); me = bpy.data.meshes.new('s'); bm.to_mesh(me); bm.free(); o = link(me, mat); o.location = (x, y, z); o.scale = scale; return o


def side(mat, outline, width, bevel=.05, taper=None, y=0, cut=()):
    """A shape drawn from the side (x, z), pushed out to `width`. `taper(z)` narrows it, as cabins do. `cut` are wheel arches (x, z, r)."""
    bm = bmesh.new(); vs = [[bm.verts.new((x, y + s * width / 2 * (taper(z) if taper else 1), z)) for x, z in outline] for s in (-1, 1)]; n = len(outline)
    bm.faces.new(vs[0]); bm.faces.new(vs[1][::-1])
    for i in range(n): bm.faces.new((vs[0][i], vs[1][i], vs[1][(i + 1) % n], vs[0][(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new('side'); bm.to_mesh(me); bm.free()
    if cut:
        o = bpy.data.objects.new('cut', me); scene.collection.objects.link(o); knives = []
        for x, z, r in cut:
            k = tube(paint('plain', DARK), r, r, width * 2, x, y, z, (math.pi / 2, 0, 0), 28); m = o.modifiers.new('c', 'BOOLEAN'); m.object = k; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; knives.append(k)
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); [bpy.data.objects.remove(k) for k in [o, *knives]]; me = me2
    return link(me, mat, bevel)


def wheel(r, w, dish=STEEL):
    tube(paint('plain', RUBBER), r, r, w, 0, 0, 0, (math.pi / 2, 0, 0), 28, .025); tube(paint('metal', dish), r * .66, r * .66, w + .012, 0, 0, 0, (math.pi / 2, 0, 0), 24)
    for s in (-1, 1):
        tube(paint('plain', DARK), r * .52, r * .52, .012, 0, s * (w / 2 + .004), 0, (math.pi / 2, 0, 0), 24)
        for i in range(6): a = i * math.pi / 3; box(paint('metal', dish), r * .52, .02, r * .17, math.cos(a) * r * .32, s * (w / 2 + .01), math.sin(a) * r * .32, 0, (0, -a, 0))
        tube(paint('metal', dish), r * .17, r * .13, .04, 0, s * (w / 2 + .02), 0, (math.pi / 2, 0, 0), 14)


# ---------------------------------------------------------------- packing for the page
def shade(o):
    """How much open sky each corner sees, worked out by Cycles and kept in the vertices, so joints and undersides are darker."""
    a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER'); o.data.color_attributes.active_color = a


def done(name, ao=True, uv=False):
    objs = [o for o in scene.collection.objects if o.type == 'MESH']; deps = bpy.context.evaluated_depsgraph_get(); new = []
    for o in objs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); me.transform(o.matrix_world); q = bpy.data.objects.new('x', me); new.append(q)
        if o.matrix_world.determinant() < 0: me.flip_normals()
    for o in objs: bpy.data.objects.remove(o)
    for q in new: scene.collection.objects.link(q)
    with bpy.context.temp_override(active_object=new[0], selected_editable_objects=new, selected_objects=new): bpy.ops.object.join()
    o = new[0]; me = o.data
    if ao:
        shade(o); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        for m in me.materials: m.use_nodes = True
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    pack(name, me, ao); bpy.data.objects.remove(o)


def pack(name, me, ao):
    me.calc_loop_triangles(); nl, nt = len(me.loops), len(me.loop_triangles); parts = []
    get = lambda src, key, n, k, t=np.float32: (lambda a: (src.foreach_get(key, a), a.reshape(n, k) if k > 1 else a)[1])(np.empty(n * k, t))
    co = get(me.vertices, 'co', len(me.vertices), 3); vi = get(me.loops, 'vertex_index', nl, 1, np.int32); no = get(me.corner_normals, 'vector', nl, 3); tri = get(me.loop_triangles, 'loops', nt, 3, np.int32); mi = get(me.loop_triangles, 'material_index', nt, 1, np.int32)
    light = get(me.color_attributes['ao'].data, 'color', nl, 4)[:, 0] if ao else np.ones(nl)
    groups = {}
    for i, m in enumerate(me.materials): groups.setdefault(m.name.split('|')[0], []).append((i, [float(c) for c in m.name.split('|')[1].split(',')]))
    for mat, ids in groups.items():
        rows = []
        for i, colour in ids:
            l = tri[mi == i].ravel(); lum = np.clip(.32 + .68 * light[l] ** .8, 0, 1)[:, None]; rows.append(np.hstack([co[vi[l]], no[l], np.array(colour)[None] * lum]))
        r = np.vstack(rows) if rows else np.empty((0, 9)); write(name, mat, r[:, :3], r[:, 3:6], r[:, 6:9])


def write(name, mat, pos, nor, col, uv=None):
    """Blender's z is up; the page's y is up. Corners that are the same are stored once."""
    n = len(pos); rec = np.zeros(n, dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('c', 'u1', 3), ('u', '<u2', 2)])
    rec['p'] = np.round(np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], 1) * 1000); rec['n'] = np.round(np.stack([nor[:, 0], nor[:, 2], -nor[:, 1]], 1) * 126)
    rec['c'] = np.clip(np.sqrt(col) * 255, 0, 255)
    if uv is not None: rec['u'] = np.round(np.clip(uv, 0, 1) * 65535)
    u, inv = np.unique(rec, return_inverse=True); models.setdefault(name, []).append((mat, u, inv.astype('<u2' if len(u) < 65536 else '<u4')))


# ---------------------------------------------------------------- vehicles. They face +x and stand on z = 0.
def truck():
    body, green, yellow = paint('paint', WHITE), paint('paint', (.0, .19, .08)), paint('plain', (.85, .62, .05)); dark, glass, steel = paint('plain', DARK), paint('glass', GLASS), paint('metal', STEEL)
    side(body, [(.86, .42), (2.08, .42), (2.13, .62), (2.13, .98), (2.05, 1.17), (1.74, 1.86), (1.62, 1.95), (.86, 1.95)], 1.6, .07, lambda z: 1 - max(0, z - 1.15) * .13, cut=[(1.35, .33, .43)])
    side(glass, [(2.066, 1.2), (2.076, 1.215), (1.785, 1.83), (1.765, 1.82)], 1.33, .004)  # windscreen, lying in its slope
    for s in (-1, 1):
        side(glass, [(1.0, 1.2), (1.86, 1.2), (1.66, 1.72), (1.0, 1.72)], .012, .003, y=s * .795, taper=None).rotation_euler = (s * .055, 0, 0)
        for o in [scene.collection.objects[-1]]: o.location = (0, s * .062, 0)
        box(dark, .012, .012, .72, .95, s * .803, .85, .002); box(dark, .13, .03, .035, 1.12, s * .812, 1.08, .008)
        box(dark, .06, .13, .25, 1.93, s * .93, 1.38, .02); box(dark, .03, .2, .025, 1.9, s * .84, 1.3, .004)
        ball(paint('glass', (.75, .75, .72)), .12, 2.09, s * .6, .76, (.45, 1.15, .9)); box(paint('lamp', (.9, .4, .06)), .03, .07, .09, 2.12, s * .765, .78, .01)
        tube(dark, .43, .43, .5, 1.35, s * .56, .33, (math.pi / 2, 0, 0), 28)
        box(dark, .55, .03, .3, -.15, s * .72, .45, .01); box(dark, .7, .3, .03, -1.15, s * .74, .74, .01); box(dark, .02, .28, .26, -1.56, s * .74, .5, .004)
        box(paint('plain', (.5, .02, .02)), .03, .13, .17, -2.02, s * .74, .62, .01)
        box(yellow, 2.5, .006, .045, -.6, s * .893, .9, 0)
    box(dark, .12, 1.56, .2, 2.12, 0, .45, .04); box(dark, .02, .86, .14, 2.137, 0, .88, .01); [box(steel, .012, .82, .012, 2.15, 0, .84 + i * .035, .002) for i in range(3)]
    box(yellow, .012, .48, .12, 2.186, 0, .46, .003); [box(dark, .014, .035, .06, 2.187, -.18 + i * .052, .46, 0) for i in range(8)]
    for y in (-.3, .28): box(dark, .02, .5, .018, 2.07, y, 1.235, .004, (.12, 0, 0))
    box(dark, 3.6, .1, .13, -.2, .36, .48, .01); box(dark, 3.6, .1, .13, -.2, -.36, .48, .01); tube(steel, .05, .05, 1.2, -1.15, 0, .33, (math.pi / 2, 0, 0), 12); tube(dark, .17, .17, .7, .15, -.42, .42, (0, math.pi / 2, 0), 18)
    # The load box: a plain skin with raised ribs, corner posts, and two rear doors with their locking bars.
    box(body, 2.72, 1.74, 1.66, -.6, 0, 1.64, .02); box(green, 2.74, 1.77, .16, -.6, 0, .76, .012)
    for x in (-1.95, .75):
        for s in (-1, 1): box(steel, .06, .06, 1.7, x, s * .865, 1.64, .012)
    for s in (-1, 1):
        for z in (.86, 2.45): box(steel, 2.74, .05, .05, -.6, s * .87, z, .01)
        for i in range(12): box(body, .035, .018, 1.5, -1.8 + i * .218, s * .872, 1.655, .006) if not 3 < i < 0 else None
    box(steel, .02, .016, 1.6, -1.968, 0, 1.64, .002)
    for y in (-.62, -.2, .2, .62): tube(steel, .016, .016, 1.6, -1.985, y, 1.64, sides=10); box(steel, .03, .1, .05, -1.99, y, 1.3, .006); [box(dark, .03, .06, .035, -1.98, y, z, .004) for z in (.95, 2.33)]
    box(dark, .1, 1.6, .1, -2.02, 0, .5, .02); box(yellow, .012, .48, .12, -2.075, 0, .5, .003)
    done('truck')


def auto():
    green, yellow, dark, glass, steel = paint('paint', (.015, .13, .05)), paint('paint', (.85, .50, .02)), paint('plain', DARK), paint('glass', GLASS), paint('metal', STEEL)
    side(green, [(-1.2, .34), (.5, .34), (.62, .45), (.62, .5), (.2, .5), (.12, .92), (-1.16, 1.0), (-1.28, .8)], 1.26, .05, cut=[(-.75, .23, .32)])
    side(green, [(.5, .4), (1.0, .42), (1.14, .7), (1.05, .98), (.86, 1.06), (.62, .95)], .74, .09, lambda z: 1.15 - max(0, .75 - z) * .8, cut=[(.95, .2, .29)])
    side(yellow, [(-1.27, 1.0), (-1.14, 1.0), (-1.05, 1.6), (.72, 1.64), (.78, 1.69), (.62, 1.8), (-1.0, 1.8), (-1.2, 1.66)], 1.28, .06)
    side(glass, [(.93, 1.05), (.945, 1.05), (.775, 1.64), (.76, 1.64)], 1.0, .003)
    for s in (-1, 1):
        rod = side(yellow, [(.9, 1.0), (.95, 1.0), (.78, 1.68), (.73, 1.68)], .05, .008, y=s * .53); box(dark, .05, .05, .72, -.32, s * .6, 1.32, .01); box(green, .7, .03, .32, -.68, s * .62, 1.12, .01)
        box(steel, .5, .025, .025, .1, s * .6, 1.0, .006); tube(steel, .045, .045, .02, .8, s * .62, 1.24, (0, math.pi / 2, 0), 14); box(paint('plain', (.5, .02, .02)), .03, .09, .1, -1.27, s * .5, .8, .008)
    box(dark, .5, 1.1, .1, -.8, 0, .72, .04); box(dark, .1, 1.1, .42, -1.03, 0, 1.0, .04, (0, -.16, 0)); box(dark, .3, .5, .09, .22, 0, .72, .04); tube(dark, .02, .02, .62, .58, 0, 1.0, (math.pi / 2, 0, 0), 10)
    ball(paint('glass', (.8, .8, .76)), .09, 1.07, 0, .84, (.6, 1, 1)); box(paint('plain', (.85, .8, .7)), .012, .34, .09, 1.13, 0, .62, .003); box(dark, .012, .5, .12, -1.29, 0, .55, .003); tube(steel, .03, .03, .4, .98, .1, .42, (0, .35, 0), 10)
    done('auto')


def car(name, roof):
    body, dark, glass = paint('paint', WHITE), paint('plain', DARK), paint('glass', GLASS); L = 1.85
    side(body, [(-L, .34), (L - .1, .3), (L, .48), (L - .06, .66), (1.05, .86), (-L + .05, .92), (-L - .03, .6)], 1.62, .1, lambda z: 1 - abs(z - .6) * .12, cut=[(1.15, .31, .37), (-1.13, .31, .37)])
    cab = [(-L + .12, .88), (1.02, .84), (.42, 1.36), (.2, roof), (-1.2, roof), (-L + .3, 1.3)]; side(body, cab, 1.5, .09, lambda z: 1 - max(0, z - .85) * .28)
    g = 1.5
    side(glass, [(.965, .92), (.985, .92), (.455, 1.375), (.43, 1.365)], 1.2, .003, lambda z: 1 - max(0, z - .9) * .25)
    side(glass, [(-L + .13, .98), (-L + .15, .98), (-L + .335, 1.34), (-L + .31, 1.34)], 1.14, .003)
    for s in (-1, 1):
        for a, b, c, d in ((.82, .14, .16, .40), (.06, -.62, -.62, .06), (-.70, -1.42, -1.25, -.70)):
            pts = [(a, .93), (b, .93), (c, roof - .1), (d if d > .1 else d, roof - .1)] if a > .5 else [(a, .93), (b, .93), (c, roof - .1), (d, roof - .1)]
            o = side(glass, pts, .008, .002, y=0); o.rotation_euler = (s * .2, 0, 0); o.location = (0, s * .925, .015)
        box(dark, .16, .09, .1, .72, s * .86, .97, .03); box(paint('glass', (.8, .8, .77)), .16, .26, .11, L - .12, s * .6, .64, .04); box(paint('plain', (.45, .015, .015)), .08, .2, .2, -L + .02, s * .64, .78, .03)
        for x in (.12, -.66): box(dark, .008, .006, .5, x, s * .808, .66, 0); box(dark, .13, .02, .025, x - .14, s * .808, .8, .006)
        for x in (1.15, -1.13): tube(dark, .37, .37, .4, x, s * .55, .31, (math.pi / 2, 0, 0), 24); tube(paint('plain', RUBBER), .3, .3, .2, x, s * .7, .3, (math.pi / 2, 0, 0), 24, .03); tube(paint('metal', STEEL), .2, .2, .21, x, s * .702, .3, (math.pi / 2, 0, 0), 14, .02)
    box(dark, .05, 1.0, .12, L - .02, 0, .46, .02); box(paint('plain', (.85, .85, .8)), .012, .48, .11, L + .015, 0, .55, .003); box(paint('plain', (.85, .85, .8)), .012, .48, .11, -L - .055, 0, .62, .003)
    done(name)


def scooter():
    body, dark, steel = paint('paint', WHITE), paint('plain', DARK), paint('metal', STEEL)
    side(body, [(-.75, .5), (-.2, .42), (-.1, .62), (-.3, .74), (-.82, .72)], .3, .06); side(body, [(.38, .3), (.46, .3), (.62, .95), (.5, 1.0)], .36, .03); box(dark, .6, .26, .05, .1, 0, .3, .02); side(dark, [(-.8, .73), (-.1, .7), (-.14, .78), (-.5, .83), (-.85, .82)], .27, .04)
    ball(body, .1, .6, 0, .98, (.8, 1.2, .9)); ball(paint('glass', (.8, .8, .75)), .06, .67, 0, .97, (.5, 1, 1), 12); tube(dark, .016, .016, .66, .5, 0, 1.08, (math.pi / 2, 0, 0), 10); tube(steel, .025, .025, .5, .6, .06, .5, (0, -.25, 0), 10)
    for s in (-1, 1): tube(steel, .006, .006, .2, .5, s * .26, 1.18, (s * .3, 0, 0), 6); ball(dark, .05, .5, s * .3, 1.29, (.3, 1.2, .8), 10)
    side(body, [(.42, .42), (.86, .36), (.84, .46), (.62, .56)], .14, .03)
    for x in (.66, -.58): tube(paint('plain', RUBBER), .23, .23, .09, x, 0, .23, (math.pi / 2, 0, 0), 24, .025); tube(steel, .12, .12, .1, x, 0, .23, (math.pi / 2, 0, 0), 14)
    box(dark, .5, .08, .1, -.45, -.17, .28, .03); done('scooter')


def tank():
    black = paint('plain', (.028, .03, .034)); tube(black, .72, .7, 1.05, 0, 0, .62, sides=20); [tube(black, .745, .745, .05, 0, 0, z, sides=20) for z in (.3, .55, .8, 1.02)]
    tube(black, .7, .26, .26, 0, 0, 1.27, sides=20); tube(black, .27, .27, .1, 0, 0, 1.43, sides=14); tube(paint('plain', (.45, .45, .43)), .025, .025, 1.1, .78, 0, .55, sides=8); done('tank')


# ---------------------------------------------------------------- people, one piece per joint, so the page can walk them. They face -y here.
def flesh(name, mat, balls, detail=.02, faces=700, extra=None, squash=None, smooth=4):
    """A soft body from overlapping balls and rods: (x, y, z, r) or (x, y, z, r, x2, y2, z2, r2)."""
    mb = bpy.data.metaballs.new('m'); mb.resolution = detail; mb.threshold = .12; o = bpy.data.objects.new('m', mb); scene.collection.objects.link(o)
    for b in balls:
        steps = 1 if len(b) == 4 else max(2, round((Vector(b[4:7]) - Vector(b[:3])).length / .022))
        for i in range(steps):
            t = i / max(1, steps - 1); p = b[:4] if len(b) == 4 else [b[k] + (b[k + 4] - b[k]) * t for k in range(4)]; e = mb.elements.new(); e.co = p[:3]; e.radius = p[3] * 1.35; e.stiffness = 4
    deps = bpy.context.evaluated_depsgraph_get(); deps.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(deps)); bpy.data.objects.remove(o)
    if squash: me.transform(squash)
    q = link(me, mat); s = q.modifiers.new('s', 'SMOOTH'); s.iterations = smooth; s.factor = .4; q.modifiers.move(1, 0); n = len(me.polygons) * 2
    d = q.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, faces / max(1, n)); q.modifiers.move(2, 1)
    if extra: extra()
    done(name)


def people():
    w = paint('cloth', (1, 1, 1)); X = Matrix.Diagonal
    # Shirt: shoulders, chest, a waist that hangs loose over the trousers. Origin at the feet, like the page's figure.
    def collar():
        for s in (-1, 1): box(paint('cloth', (.8, .8, .8)), .075, .012, .05, s * .036, -.082, 1.435, .005, (-.5, 0, s * .5))
        box(paint('cloth', (.72, .72, .72)), .012, .004, .40, 0, -.138, 1.2, .001, (.03, 0, 0)); [ball(paint('plain', (.9, .9, .9)), .006, 0, -.142, z, seg=8) for z in (1.06, 1.14, 1.22, 1.30, 1.37)]; box(paint('cloth', (.84, .84, .84)), .085, .006, .09, .085, -.128, 1.25, .003, (.05, 0, .25))
    flesh('shirt', w, [(-.16, .01, 1.385, .062, .16, .01, 1.385, .062), (-.075, 0, 1.31, .115, .075, 0, 1.31, .115), (-.075, -.015, 1.24, .11, .075, -.015, 1.24, .11), (-.06, -.005, 1.12, .112, .06, -.005, 1.12, .112), (-.065, -.005, 1.0, .118, .065, -.005, 1.0, .118), (-.07, 0, .87, .124, .07, 0, .87, .124), (0, .015, 1.42, .06, 0, .01, 1.45, .056)], .022, 900)
    collar(); done('collar')
    flesh('hips', w, [(-.075, .005, .90, .092, .075, .005, .90, .092), (-.085, .005, .84, .094, .085, .005, .84, .094)], .024, 300)
    flesh('thigh', w, [(0, 0, 0, .088, 0, .004, -.2, .076), (0, .004, -.2, .076, 0, .006, -.44, .062)], .022, 320)
    flesh('shin', w, [(0, .004, 0, .062, 0, .016, -.14, .063), (0, .016, -.14, .063, 0, .01, -.36, .055), (0, .008, -.36, .058, 0, .004, -.385, .06)], .022, 320)
    shoe, sole = paint('cloth', (.9, .9, .9)), paint('plain', (.09, .08, .075))
    flesh('shoe', shoe, [(0, .02, -.40, .042, 0, -.03, -.41, .040), (0, -.03, -.415, .040, 0, -.13, -.428, .032)], .016, 300, lambda: box(sole, .088, .25, .022, 0, -.045, -.452, .01))
    flesh('sleeve', w, [(0, 0, .0, .064, 0, 0, -.1, .056), (0, 0, -.1, .056, 0, 0, -.2, .052)], .02, 260)
    # Bare arm below the sleeve, with a hand: palm, thumb and four fingers slightly curled.
    flesh('forearm', w, [(0, 0, .08, .042, 0, 0, 0, .040), (0, 0, 0, .040, 0, -.004, -.07, .040), (0, -.004, -.07, .040, 0, -.004, -.21, .026), (0, -.004, -.21, .026, 0, -.006, -.25, .027), (-.0, -.022, -.255, .018, 0, -.026, -.285, .020), (0, .012, -.255, .018, 0, .012, -.285, .018)]
          + [(0, y, -.262, .0155, -.006, y - .003, -.325, .0135) for y in (-.032, -.014, .004, .021)] + [(-.006, y - .003, -.325, .0135, -.022, y - .005, -.352, .012) for y in (-.032, -.014, .004, .021)] + [(0, -.026, -.235, .016, -.012, -.060, -.285, .013)], .011, 900)
    # Head: skull, cheeks, jaw, nose, lips, ears, brow. Origin where the neck meets it.
    def face():
        for s in (-1, 1):
            ball(paint('plain', (.72, .69, .65)), .0135, s * .030, -.0845, .107, (1.05, .7, .62), 14); ball(paint('plain', (.035, .016, .01)), .0075, s * .030, -.0915, .1065, (1, .45, 1), 12); box(paint('cloth', (.8, .76, .74)), .030, .012, .004, s * .030, -.0925, .1165, .002, (.1, s * .15, -s * .3))
            box(paint('plain', (.05, .03, .022)), .034, .008, .0055, s * .031, -.0965, .1295, .0025, (.1, s * .1, -s * .3))
        box(paint('cloth', (.95, .66, .62)), .034, .008, .005, 0, -.1055, .0405, .002)
    flesh('head', w, [(0, .012, .145, .086), (0, .026, .125, .084), (0, -.012, .12, .078), (0, -.03, .075, .058), (0, -.036, .035, .046), (0, -.062, .016, .024), (-.03, -.02, .045, .04, .03, -.02, .045, .04), (-.036, -.052, .078, .028), (.036, -.052, .078, .028), (0, -.086, .120, .013, 0, -.103, .081, .0135), (-.011, -.092, .076, .0115, .011, -.092, .076, .0115),
          (-.034, -.073, .131, .016, .034, -.073, .131, .016), (-.012, -.090, .047, .0135, .012, -.090, .047, .0135), (-.010, -.088, .034, .014, .010, -.088, .034, .014), (-.078, .008, .115, .013, -.082, .016, .085, .012), (.078, .008, .115, .013, .082, .016, .085, .012), (0, .02, -.02, .052, 0, .012, .03, .054), (0, .022, -.075, .05, 0, .02, -.02, .05)], .0095, 1500, face, X((.88, 1, 1.02, 1)), 2)
    flesh('hair', w, [(0, .022, .152, .088), (0, .040, .130, .088), (0, .048, .09, .074), (-.04, .012, .158, .056, .04, .012, .158, .056), (-.040, -.036, .184, .038, .040, -.036, .184, .038), (0, -.012, .192, .056), (0, .02, .185, .066), (-.070, .018, .12, .032), (.070, .018, .12, .032)], .013, 600, None, X((.90, 1, 1, 1)))
    flesh('bun', w, [(0, .115, .1, .046), (0, .095, .085, .03, 0, .075, .1, .04)], .014, 260)
    # Saree: skirt with pleats, and the end drawn across the chest and over the shoulder.
    bm = bmesh.new(); rings = []
    for i in range(12):
        t = i / 11; z = .98 - t * .95; a = .142 + t ** 1.2 * .098; ring = []
        for k in range(48):
            q = k * 2 * math.pi / 48; front = max(0, math.cos(q)) ** 3; r = a * (1 + .035 * t * math.sin(q * 11) + .11 * t * front * math.sin(q * 22)); ring.append(bm.verts.new((math.sin(q) * r * 1.03, -math.cos(q) * r * .84, z)))
        rings.append(ring)
    for p, q in zip(rings, rings[1:]):
        for k in range(48): bm.faces.new((p[k], q[k], q[(k + 1) % 48], p[(k + 1) % 48]))
    me = bpy.data.meshes.new('skirt'); bm.to_mesh(me); bm.free(); link(me, w)
    border = bpy.data.meshes.new('b'); box(w, .001, .001, .001, 0, 0, .5, 0); done('skirt')
    pts = [Vector(p) for p in ((-.17, -.09, .97), (-.10, -.165, 1.05), (-.01, -.190, 1.16), (.07, -.182, 1.28), (.112, -.120, 1.41), (.115, .01, 1.482), (.112, .135, 1.41), (.10, .165, 1.2), (.085, .165, 1.0), (.08, .175, .78), (.075, .185, .58))]
    bm = bmesh.new(); prev = None; dense = [pts[i].lerp(pts[i + 1], k / 4) for i in range(len(pts) - 1) for k in range(4)] + [pts[-1]]
    for i, p in enumerate(dense):
        d = (dense[min(i + 1, len(dense) - 1)] - dense[max(i - 1, 0)]).normalized(); out = Vector((p.x * .4, p.y, 0)).normalized() if i < 18 else Vector((0, 1, 0)); across = d.cross(out).normalized(); row = [bm.verts.new(p + across * (k / 8 - .5) * .17 + out * (.012 * math.sin(k * 2.4) + .006)) for k in range(9)]
        if prev: [bm.faces.new((prev[k], row[k], row[k + 1], prev[k + 1])) for k in range(8)]
        prev = row
    me = bpy.data.meshes.new('pallu'); bm.to_mesh(me); bm.free(); o = link(me, w); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .012; done('pallu')
    # Cap: the upper part of a ball, a peak that curves down at the sides, and the button on top.
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=.128); bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, -.01), plane_no=(0, 0, 1), clear_inner=True); me = bpy.data.meshes.new('crown'); bm.to_mesh(me); bm.free(); o = link(me, w); o.location = (0, .014, .142); o.scale = (.93, 1.02, .92); t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .006
    bm = bmesh.new(); prev = None
    for r in range(6):
        row = [bm.verts.new((math.sin(a) * (.116 + r * .002), .014 - math.cos(a) * .128 - r / 5 * .078 * math.cos(a) ** .7, .134 - r * .003 - (math.sin(a) ** 2) * .016)) for a in [(k / 14 - .5) * 2.3 for k in range(15)]]
        if prev: [bm.faces.new((prev[k], row[k], row[k + 1], prev[k + 1])) for k in range(14)]
        prev = row
    me = bpy.data.meshes.new('peak'); bm.to_mesh(me); bm.free(); o = link(me, paint('cloth', (.75, .75, .75))); t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .005; ball(w, .009, 0, .014, .262, seg=8); done('cap')
    box(w, .33, .19, .42, 0, .2, 1.16, .045); box(paint('cloth', (.6, .6, .6)), .25, .03, .2, 0, .305, 1.07, .02); box(paint('plain', (.85, .85, .8)), .26, .004, .02, 0, .322, 1.21, .001)
    # Straps follow the shoulder: down the chest, over the top, and into the bag.
    for s in (-1, 1):
        path = [Vector((s * x, y, z)) for x, y, z in ((.125, -.118, 1.02), (.115, -.150, 1.16), (.110, -.150, 1.30), (.110, -.095, 1.405), (.110, .0, 1.452), (.110, .09, 1.40), (.105, .13, 1.31))]
        for p, q in zip(path, path[1:]): d = q - p; o = box(paint('cloth', (.55, .55, .55)), .042, d.length + .012, .010, *((p + q) / 2), .003); o.rotation_euler = (math.atan2(d.z, d.y), 0, 0)
    done('bag')


# ---------------------------------------------------------------- trees: a branching trunk, and leafy twigs (twig.webp) on flat cards
def tree(name, height, spread, cards, sides):
    pos, nor, col = [], [], []; tips = []
    def limb(a, b, r1, r2):
        d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); ring = [u * math.cos(i * 2 * math.pi / sides) + w * math.sin(i * 2 * math.pi / sides) for i in range(sides)]
        for i in range(sides):
            p, q = ring[i], ring[(i + 1) % sides]
            for v, n in ((a + p * r1, p), (a + q * r1, q), (b + q * r2, q), (a + p * r1, p), (b + q * r2, q), (b + p * r2, p)): pos.append(v); nor.append(n); col.append((.23, .175, .125))
    def grow(a, d, length, r, level):
        for k in range(2):
            b = a + d * length / 2; limb(a, b, r, r * .82); a, r = b, r * .82; d = (d + Vector((random.uniform(-.2, .2), random.uniform(-.2, .2), .06))).normalized()
        if level == 0: tips.append((a, d)); return
        n = random.choice([2, 3]) if level < 3 else 4; turn = random.uniform(0, 6.3)
        for i in range(n):
            q = turn + i * 2 * math.pi / n + random.uniform(-.35, .35); lean = random.uniform(.5, .95); grow(a, (d * (1 - lean * .4) + Vector((math.cos(q), math.sin(q), .22)) * lean * spread).normalized(), length * random.uniform(.62, .8), r * .62, level - 1)
    grow(Vector((0, 0, -.1)), Vector((.03, .02, 1)), height * .3, height * .026, 3 if cards > 200 else 2)
    n = len(pos); write(name, 'plaster', np.array(pos), np.array(nor), np.array(col))
    c = sum((t for t, _ in tips), Vector()) / len(tips); R = max((t - c).length for t, _ in tips) + .5; pos, nor, col, uv = [], [], [], []
    for i in range(cards):
        t, d = tips[i % len(tips)]; p = t + Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, .8))) * height * .055; out = (p - c); far = min(1, out.length / R); out = (out.normalized() + Vector((0, 0, .45))).normalized()
        face = (out * .7 + Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))) * .5).normalized(); u = face.orthogonal().normalized(); a = random.uniform(0, 6.3); u, w = u * math.cos(a) + face.cross(u) * math.sin(a), face.cross(u) * math.cos(a) - u * math.sin(a); s = height * (.13 if cards > 200 else .22) * random.uniform(.75, 1.2)
        dark = (.35 + .65 * far ** 1.4) * (.72 + .28 * max(0, min(1, (p.z - c.z) / R + .6))); tone = random.uniform(.82, 1.08)
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, -1), (1, 1), (-1, 1)): pos.append(p + (u * x + w * y) * s); nor.append((out + face * .25).normalized()); col.append((dark * tone, dark, dark * tone * .92)); uv.append(((x + 1) / 2, (y + 1) / 2))
    write(name, 'leaf', np.array(pos), np.array(nor), np.array(col), np.array(uv))


truck(); wheel(.33, .19); done('wheel'); auto(); wheel(.21, .11, (.75, .5, .05)); done('smallwheel'); car('car', 1.5); car('suv', 1.66); scooter(); tank(); people()
for i in (1, 2, 3): tree(f'tree{i}', 6.4, [1, .8, 1.2][i - 1], 520, 9)
for i in (1, 2): tree(f'far{i}', 6.4, 1, 64, 4)

blob, index = bytearray(), {}
for name, parts in models.items():
    index[name] = []
    for mat, verts, tri in parts:
        blob.extend(b'\0' * (-len(blob) % 4)); at = len(blob); blob.extend(verts.tobytes()); blob.extend(b'\0' * (-len(blob) % 4)); index[name].append([mat, at, len(verts), len(blob), len(tri), tri.itemsize]); blob.extend(tri.tobytes())
    print('MODEL', name, sum(len(t) // 3 for _, _, t in parts), 'triangles')
open(os.path.join(OUT, 'models.bin'), 'wb').write(blob); json.dump(index, open(os.path.join(OUT, 'models.json'), 'w'), separators=(',', ':')); print('BYTES', len(blob))
