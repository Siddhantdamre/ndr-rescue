# Makes the pictures the 3D street is covered with: an Indian apartment front, a leafy twig, and the ground surfaces.
# Run: blender -b --factory-startup --python scripts/blender/surfaces.py
# Everything is modelled or computed here, so no picture comes from anybody else.
import math, os, random, sys
import bpy
import numpy as np
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'world', 'art')
BAY, FLOOR, N = 3.3, 3.2, 4  # metres; the front repeats after 4 bays and 4 floors, as city.js expects
random.seed(4)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = 32; s.cycles.use_denoising = True
    s.render.image_settings.file_format = 'WEBP'
    return s


def shot(name, size, quality=82, alpha=False, raw=False):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = size; s.render.resolution_percentage = 100
    s.render.film_transparent = alpha
    s.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    s.render.image_settings.quality = quality
    s.view_settings.view_transform = 'Raw' if raw else 'Standard'
    s.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- the apartment front
# Each material says how it looks, how much of the building's own paint it takes, and whether it lights up at night.
LOOK = {
    'wall': ((.86, .85, .82), .9, 1, 0), 'trim': ((.80, .79, .75), .9, .45, 0), 'frame': ((.23, .15, .10), .6, 0, 0), 'white': ((.78, .77, .74), .5, 0, 0),
    'glass': ((.035, .05, .06), .08, 0, 1), 'cloth': ((.45, .33, .24), .9, 0, 1), 'iron': ((.045, .05, .055), .5, 0, 0), 'pipe': ((.42, .42, .40), .6, 0, 0), 'fan': ((.03, .03, .03), .6, 0, 0),
    'red': ((.42, .06, .05), .9, 0, 0), 'blue': ((.07, .16, .36), .9, 0, 0), 'yellow': ((.55, .36, .07), .9, 0, 0), 'leaf': ((.05, .13, .03), .8, 0, 0), 'pot': ((.35, .12, .06), .9, 0, 0), 'door': ((.20, .10, .055), .6, 0, 0),
}


def material(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']; colour, rough, _, _ = LOOK[name]
    p.inputs['Base Color'].default_value = (*colour, 1); p.inputs['Roughness'].default_value = rough
    return m


PARTS = {}  # one mesh per material: thousands of separate Blender objects would take minutes


def add(mat, verts, faces):
    v, f = PARTS.setdefault(mat, ([], [])); n = len(v); v += [tuple(p) for p in verts]; f += [[i + n for i in q] for q in faces]


def box(mat, x, z, w, h, out, depth, bevel=0):
    """A box on the wall: x, z is its lower left corner, `out` how far its face stands in front of the wall. A bevel rounds its front edges."""
    y0, y1, e = -out, -out + depth, min(bevel, w / 4, h / 4, depth / 4)
    ring = lambda y, i: [(x + i, y, z + i), (x + w - i, y, z + i), (x + w - i, y, z + h - i), (x + i, y, z + h - i)]
    v = ring(y0, e) + ring(y0 + e, 0) + ring(y1, 0); add(mat, v, [[0, 1, 2, 3]] + [[k + i, k + 4 + i, k + 4 + (i + 1) % 4, k + (i + 1) % 4] for k in (0, 4) for i in range(4)])


def rod(mat, a, b, r, sides=8, r2=None):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); ring = [u * math.cos(i * 2 * math.pi / sides) + w * math.sin(i * 2 * math.pi / sides) for i in range(sides)]
    add(mat, [a + p * r for p in ring] + [b + p * (r if r2 is None else r2) for p in ring], [[i, (i + 1) % sides, sides + (i + 1) % sides, sides + i] for i in range(sides)] + [list(range(sides, 2 * sides)), list(range(sides))[::-1]])


def opening(x, z, w, h, curtain, holes):
    """A window or door set back 18 cm into the wall, with a frame, panes and a curtain."""
    holes.append((x, z, w, h))
    box('glass', x, z, w, h, -.12, .02, 0)
    if curtain: box('cloth', x + (.04 if curtain > 0 else w * .52), z + .05, w * .42, h - .1, -.115, .01, 0)
    f = .055
    for a in [(x, z, w, f), (x, z + h - f, w, f), (x, z, f, h), (x + w - f, z, f, h), (x + w / 2 - f / 2, z, f, h)]: box('white' if curtain else 'frame', *a, -.06, .07)


def grille(x, z, w, h):
    for i in range(int(w / .13) + 1): rod('iron', (x + i * w / int(w / .13), -.03, z), (x + i * w / int(w / .13), -.03, z + h), .009)
    for t in (.08, .36, .64, .92): rod('iron', (x, -.035, z + h * t), (x + w, -.035, z + h * t), .010)


def cell(cx, cz, kind, holes):
    if kind == 'window':
        w, h, x, z = 1.5, 1.35, cx + .9, cz + .95
        opening(x, z, w, h, random.choice([0, 1, -1]), holes); grille(x, z, w, h)
        box('trim', x - .1, z - .09, w + .2, .09, .09, .12); box('trim', x - .22, z + h + .10, w + .44, .09, .45, .47)
    if kind == 'cooler':
        w, h, x, z = 1.2, 1.3, cx + .55, cz + 1.0
        opening(x, z, w, h, random.choice([0, 1]), holes); grille(x, z, w, h)
        box('trim', x - .1, z - .09, w + .2, .09, .09, .12); box('trim', x - .2, z + h + .10, w + .4, .09, .42, .44)
        ax, az = cx + 2.1, cz + .75; box('white', ax, az, .85, .58, .34, .30, .02)
        rod('fan', (ax + .31, -.33, az + .29), (ax + .31, -.355, az + .29), .21, 32)
        for i in range(9): rod('white', (ax + .1 + i * .0525, -.365, az + .08), (ax + .1 + i * .0525, -.365, az + .5), .005)
        box('iron', ax, az - .05, .85, .04, .32, .32, 0); rod('pipe', (ax + .8, -.03, az), (ax + .8, -.03, cz + .05), .018)
    if kind == 'balcony':
        opening(cx + .55, cz + .12, .95, 2.15, 0, holes); box('door', cx + .60, cz + .14, .42, 2.05, -.09, .02); opening(cx + 1.75, cz + 1.0, 1.0, 1.25, 1, holes); grille(cx + 1.75, cz + 1.0, 1.0, 1.25)
        box('trim', cx + .16, cz - .06, 2.98, .16, .95, .97, .012); box('trim', cx + .16, cz + 2.55, 2.98, .09, .5, .52)
        rod('iron', (cx + .2, -.92, cz + 1.05), (cx + 3.1, -.92, cz + 1.05), .024); rod('iron', (cx + .2, -.92, cz + .2), (cx + 3.1, -.92, cz + .2), .014)
        for i in range(25): rod('iron', (cx + .2 + i * 2.9 / 24, -.92, cz + .1), (cx + .2 + i * 2.9 / 24, -.92, cz + 1.05), .009)
        x = cx + 1.5
        for _ in range(random.randint(0, 3)):
            w = random.uniform(.25, .5); box(random.choice(['red', 'blue', 'yellow', 'white']), x, cz + .45, w, .62, .96, .02, 0); x += w + .06
        if random.random() < .7:
            px = cx + random.uniform(.4, .9); rod('pot', (px, -.75, cz + .1), (px, -.75, cz + .34), .09, 16, .13)
            for _ in range(40):
                a, r, up = random.uniform(0, 6.3), random.uniform(.02, .2), cz + random.uniform(.35, .75); c = Vector((px + math.cos(a) * r, -.75 + math.sin(a) * r * .6, up)); u = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-.4, 1))).normalized() * .08; w = u.orthogonal().normalized() * .03
                add('leaf', [c - u, c + w, c + u, c - w], [[0, 1, 2, 3]])
    if kind == 'bath':
        opening(cx + 1.3, cz + 1.75, .62, .55, 0, holes); box('trim', cx + 1.2, cz + 2.38, .82, .07, .28, .3)
        for i in range(5): box('white', cx + 1.32, cz + 1.79 + i * .1, .58, .02, -.02, .06, 0)
        for px in (2.35, 2.52): rod('pipe', (cx + px, -.07, cz), (cx + px, -.07, cz + FLOOR), .045)
        rod('pipe', (cx + 1.6, -.05, cz + 1.2), (cx + 2.35, -.05, cz + 1.05), .03)
        for z in (.4, 2.1): box('pipe', cx + 2.27, cz + z, .34, .05, .13, .13, 0)


def facade():
    s = fresh(); W, H = BAY * N, FLOOR * N; holes = []
    plan = [['window', 'balcony', 'cooler', 'window'], ['balcony', 'window', 'bath', 'balcony'], ['window', 'balcony', 'window', 'cooler'], ['cooler', 'window', 'bath', 'balcony']]
    for r in range(N):
        for c in range(N): cell(c * BAY, r * FLOOR, plan[r][c], holes)
        box('trim', -.01, r * FLOOR - .07, W + .02, .14, .05, .06, 0)
    # The wall is a grid of panels with real holes where the windows are, so the reveals cast real shade.
    xs = sorted({0, W, *[round(v, 4) for x, _, w, _ in holes for v in (x, x + w)]}); zs = sorted({0, H, *[round(v, 4) for _, z, _, h in holes for v in (z, z + h)]})
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
            if not any(x < mx < x + w and z < mz < z + h for x, z, w, h in holes): box('wall', x0, z0, x1 - x0, z1 - z0, 0, .2, 0)
    # Neighbours on every side, so that the shade at the edges joins up when the picture repeats.
    for mat, (v, f) in PARTS.items():
        me = bpy.data.meshes.new(mat); me.from_pydata(v, [], f); me.update(); me.materials.append(material(mat))
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1): o = bpy.data.objects.new(mat, me); o.location = (dx * W, 0, dz * H); s.collection.objects.link(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W, H); cam.location = (W / 2, -20, H / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    size = (2048, round(2048 * H / W))
    # Light from an even sky only: the sun is added live, for whatever hour the scene shows.
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes['Background']
    grad, ramp, geo = t.nodes.new('ShaderNodeSeparateXYZ'), t.nodes.new('ShaderNodeMapRange'), t.nodes.new('ShaderNodeTexCoord')
    t.links.new(geo.outputs['Generated'], grad.inputs[0]); t.links.new(grad.outputs['Z'], ramp.inputs['Value']); ramp.inputs['From Min'].default_value = -1; ramp.inputs['To Min'].default_value = .12; ramp.inputs['To Max'].default_value = 1.25
    t.links.new(ramp.outputs['Result'], bg.inputs['Strength']); bg.inputs['Color'].default_value = (1, 1, 1, 1)
    shot('front.webp', size)
    # The same view twice more: which way each point faces, and what takes paint (green) or lights up (red).
    bg.inputs['Strength'].default_value = 0; [t.links.remove(l) for l in list(bg.inputs['Strength'].links)]
    s.cycles.samples = 16; s.cycles.use_denoising = False
    for m in list(bpy.data.materials):
        n = m.node_tree; em = n.nodes.new('ShaderNodeEmission'); n.links.new(em.outputs[0], n.nodes['Material Output'].inputs['Surface'])
        g, sep, com = n.nodes.new('ShaderNodeNewGeometry'), n.nodes.new('ShaderNodeSeparateXYZ'), n.nodes.new('ShaderNodeCombineXYZ'); n.links.new(g.outputs['Normal'], sep.inputs[0])
        for src, dst, k in (('X', 'X', .5), ('Z', 'Y', .5), ('Y', 'Z', -.5)):
            a = n.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = k; a.inputs[2].default_value = .5; n.links.new(sep.outputs[src], a.inputs[0]); n.links.new(a.outputs[0], com.inputs[dst])
        n.links.new(com.outputs[0], em.inputs['Color'])
    shot('front-relief.webp', (1024, size[1] // 2), 88, raw=True)
    for m in list(bpy.data.materials):
        em = next(n for n in m.node_tree.nodes if n.type == 'EMISSION'); [m.node_tree.links.remove(l) for l in list(em.inputs['Color'].links)]
        _, _, paint, lit = LOOK[m.name]; em.inputs['Color'].default_value = (lit * (.55 if m.name == 'cloth' else 1), paint, 0, 1)
    shot('front-parts.webp', (1024, size[1] // 2), 88, raw=True)


# ---------------------------------------------------------------- a twig with leaves
def twig():
    s = fresh(); random.seed(9)
    def leaf(at, angle, size, tone):
        n = 7; v, f = [], []
        for i in range(n):
            t = i / (n - 1); w = math.sin(min(1, t * 1.25) * math.pi * .8 + .12) * .19 * (1 - t ** 5); bend = -.18 * t * t
            v += [(t, -w, bend + w * .28), (t, 0, bend), (t, w, bend + w * .28)]
        for i in range(n - 1):
            for k in (0, 1): a = i * 3 + k; f.append((a, a + 1, a + 4, a + 3))
        me = bpy.data.meshes.new('leaf'); me.from_pydata(v, [], f); me.update(); o = bpy.data.objects.new('leaf', me); s.collection.objects.link(o)
        o.location = at; o.scale = (size,) * 3; o.rotation_euler = (random.uniform(-.6, .6), random.uniform(-.35, .35), angle)
        for p in me.polygons: p.use_smooth = True
        m = bpy.data.materials.new('l'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = (.075 * tone, .155 * tone, .028 * tone, 1); p.inputs['Roughness'].default_value = .45; me.materials.append(m)
    bark = bpy.data.materials.new('bark'); bark.use_nodes = True; bark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .08, .05, 1)
    for b in range(11):
        a = b * 2 * math.pi / 11 + random.uniform(-.2, .2); L = random.uniform(.62, .86); d = Vector((math.cos(a), math.sin(a), 0)); z = random.uniform(-.2, .2)
        bpy.ops.mesh.primitive_cylinder_add(radius=.008, depth=L, location=(*(d * L / 2).xy, z - .03), rotation=(0, math.pi / 2, a)); bpy.context.object.data.materials.append(bark)
        for i in range(12):
            t = (i + 1.5) / 13
            leaf((*(d * L * t).xy, z + random.uniform(-.04, .04)), a + (1 if i % 2 else -1) * random.uniform(.5, 1.05), random.uniform(.2, .3), random.uniform(.65, 1.55))
        leaf((*(d * L).xy, z), a, .24, 1.3)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.14; cam.location = (0, 0, 5)
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.5
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 1.2; sun.rotation_euler = (.5, .3, 0); s.collection.objects.link(sun)
    shot('twig.webp', (512, 512), 86, alpha=True)


# ---------------------------------------------------------------- ground surfaces, computed so that every edge joins up
rng = np.random.default_rng(3)
def noise(n, low, high, power=1.0):
    """Cloudy noise between two sizes of detail (in waves per picture). Made from waves, so it repeats without a seam."""
    f = np.fft.fftfreq(n) * n; r = np.hypot(*np.meshgrid(f, f)); amp = np.where((r >= low) & (r <= high), 1 / np.maximum(r, 1) ** power, 0)
    v = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * amp).real; return np.clip(v / (v.std() * 5) + .5, 0, 1)
def cells(n, count, jitter=1.0):
    """Distance to the nearest and second nearest of scattered points, and which one it is."""
    g = np.arange(count); px, py = np.meshgrid(g, g); pts = np.stack([(px + .5 + (rng.random((count,) * 2) - .5) * jitter), (py + .5 + (rng.random((count,) * 2) - .5) * jitter)], -1)
    y, x = np.mgrid[0:n, 0:n] * count / n; best, second, who = np.full((n, n), 9.), np.full((n, n), 9.), np.zeros((n, n), int); cx, cy = x.astype(int), y.astype(int)
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            i, j = (cx + dx) % count, (cy + dy) % count; p = pts[j, i]; ox, oy = (cx + dx) - i, (cy + dy) - j; d = np.hypot(p[..., 0] + ox - x, p[..., 1] + oy - y)
            near = d < best; second = np.where(near, best, np.minimum(second, d)); who = np.where(near, j * count + i, who); best = np.minimum(best, d)
    return best, second, who
def relief(h, strength):
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; l = np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([-dx / l * .5 + .5, -dy / l * .5 + .5, .5 / l + .5], -1)
def save(name, rgb, quality=80):
    h, w = rgb.shape[:2]; im = bpy.data.images.new(name, w, h); im.colorspace_settings.name = 'Non-Color'; px = np.ones((h, w, 4), np.float32); px[..., :3] = np.clip(rgb, 0, 1); im.pixels.foreach_set(px.ravel())
    im.filepath_raw = os.path.join(OUT, name + '.webp'); im.file_format = 'WEBP'; im.save(quality=quality)
def tint(v, dark, light): v = v[..., None]; return np.array(dark) * (1 - v) + np.array(light) * v

def ground():
    n = 1024
    # Asphalt: stones of many greys pressed into tar, some worn bright, with fine cracks.
    d, e, who = cells(n, 150); grey = rng.random(150 * 150)[who]; stone = np.clip((e - d) * 2.2, 0, 1); tar = noise(n, 2, 60, 1.1)
    d2, e2, _ = cells(n, 7); wander = noise(n, 6, 80, 1.3); crack = np.clip(1 - np.abs((e2 - d2) + (wander - .5) * .5) * 30, 0, 1) * (noise(n, 1, 6) > .56)
    v = (.50 + (grey - .5) * .42 * stone + (tar - .5) * .12) * (1 - crack * .4); save('asphalt', tint(np.clip(v, 0, 1), (.30, .30, .31), (.86, .85, .83)))
    save('asphalt-relief', relief(stone * (.4 + grey * .6) - crack * 1.5 + tar * .5, 1.6), 62)
    # Footpath: interlocked grey pavers, each a little lifted, tilted and stained.
    y, x = np.mgrid[0:n, 0:n] / n; rows, cols = 8, 4; r = (y * rows).astype(int); u = x * cols + (r % 2) * .5; c = np.floor(u).astype(int) % cols; fx, fy = u % 1, (y * rows) % 1
    edge = np.minimum(np.minimum(fx, 1 - fx) * 2, np.minimum(fy, 1 - fy)); joint = np.clip((edge - .035) / .05, 0, 1); each = rng.random((rows, cols)); lift = each[r, c]; grain = noise(n, 20, 400, .4); stain = noise(n, 1, 12, 1.2)
    v = (.62 + (lift - .5) * .22 + (grain - .5) * .35 + (stain - .5) * .2) * (.5 + .5 * joint); save('paver', tint(np.clip(v, 0, 1), (.26, .23, .20), (.95, .92, .87)))
    save('paver-relief', relief(joint * 3 + lift * .6 + (fx - .5) * (each[c % rows, r % cols] - .5) + grain * .5, 1.7), 62)
    # Plaster: trowel sweeps, pinholes and hair cracks.
    sweep, fine = noise(n, 2, 30, 1.4), noise(n, 60, 480, .3); d, e, _ = cells(n, 5); hair = np.clip(1 - np.abs((e - d) + (noise(n, 4, 90, 1.2) - .5) * .7) * 60, 0, 1) * (noise(n, 1, 5) > .6)
    v = .9 + (sweep - .5) * .07 + (fine - .5) * .1 - hair * .1; save('plaster', np.repeat(np.clip(v, 0, 1)[..., None], 3, -1)); save('plaster-relief', relief(sweep * 1.5 + fine * .5 - hair * .5, 1.5), 62)
    # Open ground: dust, pebbles and thin dry grass, as empty plots look in Gurugram in winter.
    dust, big = noise(n, 3, 200, 1), noise(n, 1, 6, 1); d, e, who = cells(n, 90); peb = (rng.random(8100)[who] > .86) * np.clip(1 - d * 3.2, 0, 1); blades = noise(n, 90, 500, .1); grass = np.clip((noise(n, 2, 40, 1) - .5) * 5, 0, 1) * np.clip((blades - .42) * 4, 0, 1)
    rgb = tint(np.clip(dust * .8 + big * .2, 0, 1), (.42, .37, .30), (.78, .72, .62)) + peb[..., None] * .12; rgb = rgb * (1 - grass[..., None] * .7) + tint(blades, (.20, .22, .08), (.50, .49, .22)) * grass[..., None] * .7; save('soil', rgb)
    # Park grass.
    a, b = noise(n, 100, 500, .1), noise(n, 2, 40, 1); save('grass', tint(np.clip(a * .75 + b * .35 - .05, 0, 1), (.17, .21, .09), (.52, .55, .30)))
    # Roof: grey screed, water stains, patched waterproofing.
    a, b = noise(n, 1, 9, 1), noise(n, 30, 400, .5); d, e, who = cells(n, 4); patch = rng.random(16)[who]; v = .66 + (a - .5) * .3 + (b - .5) * .2 + (patch - .5) * .16 - np.clip(1 - (e - d) * 40, 0, 1) * .12; save('roof', tint(np.clip(v, 0, 1), (.34, .32, .29), (.93, .90, .85)))


want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['facade', 'twig', 'ground']
os.makedirs(OUT, exist_ok=True)
for w in want: globals()[w]()
