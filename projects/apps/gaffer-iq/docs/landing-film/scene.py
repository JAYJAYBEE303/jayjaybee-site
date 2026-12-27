"""Builds the landing intro as a studio set and renders it with Cycles.

  blender -b --factory-startup --python-exit-code 1 --python scene.py -- \
      --set desktop --time 10 --size 1920x1080 --samples 256 --out renders/still.png [--save x.blend]

World space: X right, Z up, the viewer at -Y. One unit is one tile width (--w). The set stands still and the
camera moves, which looks the same as the CSS (it turns the set) but keeps the lights and floor honest.
"""
import argparse, json, math, os, random, sys, time
import bpy, bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import timeline as tl, cues

FONTS = os.path.join(HERE, "../../assets/fonts")
FONT_FILES = {"Teko GQ": "teko-700-latin.woff2", "Oswald GQ": "oswald-600-latin.woff2"}
INK = {"green": "#3fb950", "orange": "#f0883e", "gold": "#ffc83d", "blue": "#58a6ff", "silver": "#f4f8fd", "text": "#e6edf3", "quiet": "#a7b0ba"}
UNLIT = "#0b0e13"                              # what a card or a digit looks like before any light reaches it
SWEEP_LEAN = -.21                              # the opening sweep leans 12 degrees
LAYERS = ("ink", "print", "mark")              # what grade.py needs of the print. ink: its page colour. print: how much of the pixel is ink, hairline, and the metal's value where that ink is fully lit. mark: scratches, and whether light may lift it past its colour
SWEPT = 88                                     # where the first card's paint is fully lit while the sweep is on it: high, so that the band keeps its edges on the number too
LEAF_SHADE = .62                               # how much of a flap's light a falling leaf takes
BLUR = .006                                    # seconds the shutter is open on a falling leaf; nothing else is blurred
SKIN, LEAF, GAP = .010, .007, .0012            # flap skin, leaf thickness, clearance
BEVEL = .0095
MIRROR, FOOT = .13, .10                         # floor reflection, in the open and right at a card's foot
CONTACT = .4                                   # how far a card darkens the floor around it
DEPTH = tl.T * .8
CSS2BL = Matrix(((1, 0, 0), (0, 0, -1), (0, -1, 0)))
HIDDEN = Vector((0, 60, -40))
FACE_ROUGH, GRAIN, ANISO = .19, .10, .55
KEY = 2.7
KEYPOOLS = [(.46, .56, .80, .66, .40), (.10, .15, 1.1, .9, .07)]      # on each card: x, z, half width and height on the softbox, level. High: lower than about -.3 a card mirrors the floor, not a light
RIM_D = .7                                     # how far the right-hand rims stand from the card
SPLIT, AXLE = .0088, .0045                     # half the gap between the flaps, and the axle seen in it


def lin(h, k=1.0):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(k * (x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1,)


def collection(o, parent=None):
    bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o


# ── Materials ──────────────────────────────────────────────────────────────
def material(name):
    m = bpy.data.materials.new(name)
    if not m.node_tree: m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]


def maths(n, l):
    """f("ADD", a, b) -> a socket; a and b are sockets or numbers."""
    def f(op, *args, clamp=False):
        k = n.new("ShaderNodeMath"); k.operation = op; k.use_clamp = clamp
        for i, v in enumerate(args):
            if isinstance(v, (int, float)): k.inputs[i].default_value = v
            else: l.new(v, k.inputs[i])
        return k.outputs[0]
    return f


def smooth(n, l, v, a, b):
    """0 at a, 1 at b, whichever is larger. a and b are numbers."""
    k = n.new("ShaderNodeMapRange"); k.interpolation_type = "SMOOTHSTEP"; k.inputs["From Min"].default_value, k.inputs["From Max"].default_value = min(a, b), max(a, b)
    k.inputs["To Min"].default_value, k.inputs["To Max"].default_value = (0, 1) if a < b else (1, 0); l.new(v, k.inputs["Value"]); return k.outputs[0]


def under_leaf(n, l, f, z, edge):
    """1 where a falling leaf keeps the light off the card behind it: from the axle to the height its shadow reaches."""
    return smooth(n, l, f("MULTIPLY", f("SIGN", z), f("SUBTRACT", edge, z)), -.07, .07)


def shadowed(n, l):
    """What the leaf's shadow leaves of a flap's light. The object's colour carries it: blue is the shadow's edge, halved and moved up by .5, alpha is 1 less its depth."""
    f = maths(n, l); info, sep, tc, xyz = (n.new("ShaderNode" + k) for k in ("ObjectInfo", "SeparateColor", "TexCoord", "SeparateXYZ"))
    l.new(info.outputs["Color"], sep.inputs[0]); l.new(tc.outputs["Object"], xyz.inputs[0]); edge = f("SUBTRACT", f("MULTIPLY", sep.outputs[2], 2), 1)
    return f("SUBTRACT", 1, f("MULTIPLY", under_leaf(n, l, f, xyz.outputs[2], edge), f("SUBTRACT", 1, info.outputs["Alpha"])))


def lit(n, l, b, tone, channel):
    """Scale a metal by the light level of the object it is on: red = edges and hinges, green = broad faces. A bare metal
    only reflects, so this is the same as dimming its lights. Below 1 the whole surface fades to the dark of the room, so an
    unlit card is not a black hole in the page (dimming the colour is not enough: metal reflects at grazing angles whatever
    its colour); above 1 the colour lifts."""
    def node(kind, op=None):
        k = n.new("ShaderNode" + kind)
        if op: k.operation = op
        return k
    if channel: channel_level = shadowed(n, l)
    info, sep, up, down, mix = node("ObjectInfo"), node("SeparateColor"), node("Math", "MAXIMUM"), node("Math", "MINIMUM"), node("VectorMath", "SCALE")
    l.new(info.outputs["Color"], sep.inputs[0])
    for m in (up, down): l.new(sep.outputs[channel], m.inputs[0]); m.inputs[1].default_value = 1
    l.new(up.outputs[0], mix.inputs["Scale"]); l.new(mix.outputs[0], b.inputs["Base Color"])
    if isinstance(tone, tuple): mix.inputs[0].default_value = tone[:3]
    else: l.new(tone, mix.inputs[0])
    dark, fade, out = node("Emission"), node("MixShader"), next(x for x in n if x.type == "OUTPUT_MATERIAL")
    level = down.outputs[0]
    if channel: under = node("Math", "MULTIPLY"); l.new(level, under.inputs[0]); l.new(channel_level, under.inputs[1]); level = under.outputs[0]
    dark.inputs[0].default_value = lin(UNLIT); l.new(level, fade.inputs[0]); l.new(dark.outputs[0], fade.inputs[1]); l.new(b.outputs[0], fade.inputs[2]); l.new(fade.outputs[0], out.inputs[0])


def brushed(name, tone, rough, grain):
    """Dark metal with a horizontal brush: long fine scratches that vary the gloss, and highlights that smear upright."""
    m, n, l, b = material(name)
    b.inputs["Metallic"].default_value = 1
    b.inputs["Anisotropic"].default_value = ANISO
    tc, info = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeObjectInfo"); marks = scratches(n, l, tc.outputs["Object"], info.outputs["Random"])

    def ramp(lo, hi, socket):
        r = n.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = .3, .7
        r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = lo, hi
        l.new(marks, r.inputs["Value"]); l.new(r.outputs[0], socket)

    ramp(rough - grain, rough + grain, b.inputs["Roughness"])
    val = n.new("ShaderNodeHueSaturation"); val.inputs["Color"].default_value = tone
    ramp(1 - grain * 2.2, 1 + grain * 2.2, val.inputs["Value"]); lit(n, l, b, val.outputs[0], 1)
    x = n.new("ShaderNodeVectorTransform"); x.vector_type = "VECTOR"; x.convert_from, x.convert_to = "OBJECT", "WORLD"
    x.inputs[0].default_value = (0, 0, 1); l.new(x.outputs[0], b.inputs["Tangent"])       # Cycles stretches the highlight along this
    bump = n.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = GRAIN; bump.inputs["Distance"].default_value = .004   # scratches tilt the metal, so a highlight breaks along them
    l.new(marks, bump.inputs["Height"]); l.new(bump.outputs[0], b.inputs["Normal"])
    return m


def metal(name, tone, rough):
    m, n, l, b = material(name)
    b.inputs["Metallic"].default_value = 1; b.inputs["Roughness"].default_value = rough; lit(n, l, b, tone, 0)
    return m


def printed(name):
    """Anything printed on a card. The camera sees straight through it to the metal, and the print goes into layers of its own (see LAYERS), so that
    grade.py can light it with exactly what the metal behind it reflects. f is maths(); show(layer, r, g, b) fills a layer, on the side facing the camera only."""
    m = bpy.data.materials.new("ink-" + name)
    if not m.node_tree: m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); f = maths(n, l)
    clear, out, geo = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeOutputMaterial"), n.new("ShaderNodeNewGeometry"); l.new(clear.outputs[0], out.inputs[0]); front = f("SUBTRACT", 1, geo.outputs["Backfacing"])
    def show(layer, *rgb):
        o, c = n.new("ShaderNodeOutputAOV"), n.new("ShaderNodeCombineColor"); o.aov_name = layer
        for i, v in enumerate(rgb): l.new(f("MULTIPLY", v, front), c.inputs[i])
        l.new(c.outputs[0], o.inputs["Color"])
    return m, n, l, f, show, clear, out


def seat():
    """The hairline each digit is let into."""
    m, *_, show, _, _ = printed("seat"); show("print", 0, 1, 0); return m


def object_random(name):
    """The number Cycles gives an object (Object Info, Random), from its name. The metal's scratches start from it, so the paint can carry the same ones."""
    M = 0xffffffff; h = 0; rot = lambda x, k: ((x << k) | (x >> (32 - k))) & M
    for ch in name.encode(): h = (h * 37 + ch) & M
    a = b = c = (0xdeadbeef + (2 << 2) + 13) & M; a = (a + h) & M
    c ^= b; c = (c - rot(b, 14)) & M; a ^= c; a = (a - rot(c, 11)) & M; b ^= a; b = (b - rot(a, 25)) & M; c ^= b; c = (c - rot(b, 16)) & M
    a ^= c; a = (a - rot(c, 4)) & M; b ^= a; b = (b - rot(a, 14)) & M; c ^= b; c = (c - rot(b, 24)) & M
    return c / M


def scratches(n, l, at, seed):
    """The brush marks of a card, 0 to 1, mostly between .3 and .7. seed: the card's object_random, or a socket with it."""
    add, sc = n.new("ShaderNodeVectorMath"), n.new("ShaderNodeVectorMath"); sc.operation = "SCALE"; sc.inputs[0].default_value = (17, 5, 31)
    if isinstance(seed, float): sc.inputs["Scale"].default_value = seed
    else: l.new(seed, sc.inputs["Scale"])
    l.new(at, add.inputs[0]); l.new(sc.outputs[0], add.inputs[1])
    def noise(sx, sz, detail):
        mp, nz = n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise")
        mp.inputs["Scale"].default_value = (sx, 1, sz); nz.inputs["Scale"].default_value = 1; nz.inputs["Detail"].default_value = detail
        l.new(add.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], nz.inputs["Vector"]); return nz.outputs[0]
    mix = n.new("ShaderNodeMix"); mix.inputs[0].default_value = .3                      # float mix: A=2, B=3
    l.new(noise(2.0, 260, 3), mix.inputs[2]); l.new(noise(.6, 60, 2), mix.inputs[3]); return mix.outputs[0]


def paint(name, hexc, root, body):
    """Printed paint on the card `body`, whose tile is `root`. Its light is not worked out here: grade.py takes it from the metal behind. relight() turns the named values."""
    m, n, l, f, show, clear, out = printed(name)
    def value(k, v): o = n.new("ShaderNodeValue"); o.name = k; o.outputs[0].default_value = v; return o.outputs[0]
    on_card, xyz, own, path = (n.new("ShaderNode" + k) for k in ("TexCoord", "SeparateXYZ", "TexCoord", "LightPath")); on_card.object = root; l.new(on_card.outputs["Object"], xyz.inputs[0])
    # before the opening sweep has uncovered it, a number is as dark as its card
    along = f("ADD", xyz.outputs[0], f("MULTIPLY", xyz.outputs[2], SWEEP_LEAN)); seen = f("MULTIPLY", value("level", 1), smooth(n, l, f("SUBTRACT", value("front", 9), along), 0, .32))
    tone, sep = n.new("ShaderNodeMix"), n.new("ShaderNodeSeparateColor"); tone.data_type = "RGBA"; l.new(seen, tone.inputs[0]); tone.inputs[6].default_value, tone.inputs[7].default_value = lin(UNLIT), lin(hexc); l.new(tone.outputs[2], sep.inputs[0])
    show("ink", *sep.outputs[:3]); show("print", 1, 0, value("white", 1)); show("mark", scratches(n, l, own.outputs["Object"], object_random(body)), value("lift", 0), 0)
    # the floor and the other cards still mirror it, the metal it lies on does not
    glow, mix = n.new("ShaderNodeEmission"), n.new("ShaderNodeMixShader"); l.new(tone.outputs[2], glow.inputs[0]); glow.inputs[1].default_value = .8
    through = f("MAXIMUM", f("MAXIMUM", path.outputs["Is Camera Ray"], path.outputs["Is Shadow Ray"]), f("LESS_THAN", path.outputs["Ray Length"], .02))
    l.new(through, mix.inputs[0]); l.new(glow.outputs[0], mix.inputs[1]); l.new(clear.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0]); return m


def slab(name, x0, x1, z0, z1, y0, y1, mats, parent=None, bevel=BEVEL, back_front=False):
    """A bevelled plate. Material 0 goes on the broad face(s), material 1 on edges and bevels."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(x1 - x0, y1 - y0, z1 - z0), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
    bevel = min(bevel, (y1 - y0) * .42)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=4, profile=.5, affect="EDGES")
    for f in bm.faces:
        broad = abs(f.normal.y) > .999 and f.calc_area() > .02
        f.material_index = 0 if broad and (f.normal.y < 0 or back_front) else 1
        f.smooth = not (abs(max(f.normal, key=abs)) > .999)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    return collection(bpy.data.objects.new(name, me), parent)


class Type:
    """Sets text glyph by glyph where the browser put it."""
    def __init__(self):
        self.fonts = {k: bpy.data.fonts.load(os.path.join(FONTS, f)) for k, f in FONT_FILES.items()}
        self.scale, self.box = {}, {}

    def mesh(self, fam, ch, size=1.0, raise_=0.0, grow=0.0):
        c = bpy.data.curves.new("glyph", "FONT"); c.body, c.font, c.size = ch, self.fonts[fam], size
        c.resolution_u = 10
        if raise_: c.extrude = raise_
        c.offset = grow
        o = bpy.data.objects.new("glyph", c); bpy.context.scene.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get(); dg.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); bpy.data.curves.remove(c)
        return me

    def metrics(self, fam, ch):
        if (fam, ch) not in self.box:
            me = self.mesh(fam, ch); xs, ys = [v.co.x for v in me.vertices], [v.co.y for v in me.vertices]
            self.box[fam, ch] = (min(xs), min(ys), max(xs), max(ys)); bpy.data.meshes.remove(me)
        return self.box[fam, ch]

    def bmesh(self, block, raise_, grow=0.0):
        """All glyphs of one text block as a bmesh in tile space: X right, Z up from the tile's centre, face at -Y."""
        fam = block["family"].strip('"'); out = bmesh.new()
        for g in block["glyphs"]:
            x0, y0, x1, y1 = self.metrics(fam, g["ch"])
            k = (g["a"] + g["d"]) / (y1 - y0)                              # Blender's size 1 is not one em
            size = block["size"] * k
            me = self.mesh(fam, g["ch"], size, raise_, grow)
            dx = -.5 + g["x"] + g["l"] * block["size"] - x0 * size
            dz = tl.H / 2 - g["base"] - g["d"] * block["size"] - y0 * size
            for v in me.vertices: v.co = (v.co.x + dx, -v.co.z, v.co.y + dz)
            out.from_mesh(me); bpy.data.meshes.remove(me)
        bmesh.ops.recalc_face_normals(out, faces=out.faces)
        return out

    def add(self, name, block, mat, parent, y=0.0, half=None, xf=None, raise_=.0009, grow=0.0):
        """half: 'top' or 'bottom' keeps that side of the split line, for flaps."""
        if not block: return None
        bm = self.bmesh(block, raise_, grow)
        if half:
            s = 1 if half == "top" else -1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, s * SPLIT), plane_no=(0, 0, s), clear_inner=True)
        if not bm.verts: bm.free(); return None
        for v in bm.verts: v.co.y += y - raise_ - .0003                   # clear of the metal: at the very same depth a ray through the print can miss the card behind it
        if xf: bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
        return collection(bpy.data.objects.new(name, me), parent)


def empty(name, parent=None):
    o = bpy.data.objects.new(name, None); o.empty_display_size = .1; return collection(o, parent)


def vary(i, *spread):
    """Small fixed differences between leaves: the same ones every render."""
    r = random.Random(1009 * i + 7); return [r.uniform(-v, v) for v in spread]


def build_leafed(name, i, M, parent, y=0.0):
    """One metal leaf, cut by hand rather than by formula: a little thinner, shorter or further over than the next."""
    dx, top, dy, thick = vary(i, .0050, .0045, .0024, .0040)
    return slab(name, -.5 + dx, .5 + dx, -tl.H / 2, tl.H / 2 - .003 + top, y + dy, y + dy + DEPTH - .004 + thick, (M["face"], M["edge"]), parent)


def build_plate(name, typ, M, label=None, num=None, i=0, tone="text"):
    root = empty(name)
    if i: build_leafed(name + "-body", i, M, root)
    else: slab(name + "-body", -.5, .5, -tl.H / 2, tl.H / 2, 0, DEPTH, (M["face"], M["edge"]), root)
    y = vary(i, .0050, .0045, .0024, .0040)[2] if i else 0
    typ.add(name + "-label", label, paint(name + "-label", INK[tone], root, name + "-body"), root, y=y)
    if num: typ.add(name + "-num", num, paint(name + "-num", tl.band(int("".join(g["ch"] for g in num["glyphs"]))), root, name + "-body"), root, y=y)
    return root


def rod(name, x0, x1, r, y, mat, parent, z=0.0, bevel=0.0):
    """A round bar along X."""
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=r, radius2=r, depth=x1 - x0)
    bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi / 2, 3, "Y"), verts=bm.verts); bmesh.ops.translate(bm, vec=((x0 + x1) / 2, y, z), verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.x - e.link_faces[1].normal.x) > .5], offset=bevel, segments=3, profile=.5, affect="EDGES")
    for f in bm.faces: f.smooth = abs(f.normal.x) < .95
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat); return collection(bpy.data.objects.new(name, me), parent)


def number(text, tile, digits):
    """A number set as the browser sets the scores: centred, two digits at the size of the final score, one at the size of the opening 2."""
    like = tile["num"] if len(text) > 1 else tile["single"]; size = like["size"]; x = .5 - sum(digits[ch]["w"] for ch in text) * size / 2; out = []
    for ch in text: out.append({**{k: digits[ch][k] for k in "lad"}, "ch": ch, "x": x, "base": like["glyphs"][0]["base"]}); x += digits[ch]["w"] * size
    return {**like, "glyphs": out}


def build_tile(name, typ, M, copy, digits):
    """A split-flap: a body, a fixed top and bottom flap, and one leaf that turns on an axle you can see in the split. The leaf
    falls once for every number the counter rolls through; pose() shows the four halves each fall needs: the next number's top
    behind the leaf, this one's bottom below it, this one's top on its front and the next one's bottom on its back. Every number is in its own band's colour."""
    h, s = tl.H / 2, SPLIT
    root = empty(name)
    slab(name + "-body", -.497, .497, -h, h - .003, SKIN + .0005, DEPTH, (M["body"], M["edge"]), root)
    slab(name + "-shadow", -.49, .49, -.03, .03, SKIN * .6, SKIN + .001, (M["body"], M["body"]), root, bevel=.0005)
    flap = (M["face"], M["edge"])
    slab(name + "-top", -.5, .5, s, h, 0, SKIN, flap, root)
    slab(name + "-bottom", -.5, .5, -h, -s, 0, SKIN, flap, root)
    axis = -GAP - LEAF / 2
    leaf = empty(name + "-leaf", root); leaf.location = (0, axis, 0)
    slab(name + "-leaf-skin", -.5, .5, s, h, -LEAF / 2, LEAF / 2, flap, leaf, back_front=True)
    turn, grow = Matrix.Rotation(math.pi, 4, "X"), .0042
    inks = {}
    def ink_on(where, hexc):                                                # each flap has its own scratches, so its own paint
        k = f"{name}-{where}-{hexc[1:]}"
        if k not in inks: inks[k] = paint(k, hexc, root, f"{name}-{'leaf-skin' if where == 'leaf' else where}")
        return inks[k]
    nums, faces = tl.ROLL[name]["nums"], {k: {} for k in ("top", "bottom", "front", "back")}
    for i, v in enumerate(nums):
        block, first, last = number(str(v), copy, digits), i == 0, i == len(nums) - 1
        if last: assert "".join(g["ch"] for g in copy["num"]["glyphs"]) == str(v) and "".join(g["ch"] for g in copy["cap"]["glyphs"]) == tl.ROLL[name]["team"], "layout.json was measured for another fixture"
        if last: assert all(abs(g["x"] - c["x"]) < 2e-3 for g, c in zip(block["glyphs"], copy["num"]["glyphs"])), "the final score is not where the page sets it"
        for face, on, half, y, xf, used in (("top", root, "top", 0, None, not first), ("bottom", root, "bottom", 0, None, not last), ("front", leaf, "top", -LEAF / 2, None, not last), ("back", leaf, "bottom", -LEAF / 2, turn, not first)):
            if used: faces[face][i] = [typ.add(f"{name}-{face}-{v}", block, ink_on("leaf" if on is leaf else face, tl.tone(name, v)), on, y=y, half=half, xf=xf), typ.add(f"{name}-{face}-{v}-seat", block, M["seat"], on, y=y, half=half, xf=xf, raise_=.0004, grow=grow)]
    faces["cap"] = [typ.add(name + "-cap", copy["cap"], ink_on("top", INK["text"]), root)]
    faces["leaf-cap"] = [typ.add(name + "-leaf-cap", copy["cap"], ink_on("leaf", INK["text"]), leaf, y=-LEAF / 2)]
    if copy["oldCap"]: faces["front"][0].append(typ.add(name + "-old-cap", copy["oldCap"], ink_on("leaf", INK["text"]), leaf, y=-LEAF / 2))
    rod(name + "-axle", -.52, .52, AXLE, axis, M["axle"], root)
    for side in (-1, 1):                                                    # the hinges: a bracket on the card's edge and a barrel round the axle
        x0, x1 = sorted((side * .531, side * .489))
        slab(f"{name}-bracket{side}", x0, x1, -.068, .068, -.016, .030, (M["pin"], M["pin"]), root, bevel=.0075)
        x0, x1 = sorted((side * .546, side * .462)); rod(f"{name}-barrel{side}", x0, x1, .0225, axis - .002, M["pin"], root, bevel=.005)
    return root, leaf, faces


# ── Studio ─────────────────────────────────────────────────────────────────
def studio(M):
    """Floor sweeping up into a wall, so there is no horizon."""
    prof, z0, back, r = [], -tl.H / 2, 11.0, 5.0
    prof.append((-16, z0)); prof.append((back - r, z0))
    prof += [(back - r + r * math.sin(a), z0 + r - r * math.cos(a)) for a in [math.pi / 2 * i / 32 for i in range(1, 33)]]
    prof.append((back, 16))
    bm = bmesh.new(); rows = [[bm.verts.new((x, y, z)) for x in (-26, 26)] for y, z in prof]
    for a, b in zip(rows, rows[1:]):
        f = bm.faces.new((a[0], a[1], b[1], b[0])); f.smooth = True
    me = bpy.data.meshes.new("cyc"); bm.to_mesh(me); bm.free(); me.materials.append(M["floor"])
    return collection(bpy.data.objects.new("cyc", me))                      # the cards mirror it: that is what makes their feet dark


def floor_material(s):
    """Dark gloss, on the page's own #0d1117. The pool of light behind the stacks is placed in the picture, not in the
    room, so it stays behind them wherever the camera goes. Tone and mirror both die away where a card stands."""
    m = bpy.data.materials.new("floor")
    if not m.node_tree: m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    def math_(op, x, y=None):
        k = n.new("ShaderNodeMath"); k.operation = op
        for i, v in enumerate((x, y)):
            if v is None: continue
            if isinstance(v, (int, float)): k.inputs[i].default_value = v
            else: l.new(v, k.inputs[i])
        return k.outputs[0]
    ao = n.new("ShaderNodeAmbientOcclusion"); ao.samples = 16; ao.inputs["Distance"].default_value = CONTACT
    near = n.new("ShaderNodeMapRange"); near.interpolation_type = "SMOOTHSTEP"; near.inputs["From Min"].default_value, near.inputs["From Max"].default_value = .52, .90
    l.new(ao.outputs["AO"], near.inputs["Value"]); room = n.new("ShaderNodeValue"); room.name = "room"; room.outputs[0].default_value = 1   # the whole room's light level
    clear = math_("SUBTRACT", 1, math_("MULTIPLY", math_("SUBTRACT", 1, near.outputs[0]), math_("MINIMUM", math_("MULTIPLY", room.outputs[0], 1.6), 1)))                                          # 0 at a card's foot, 1 in the open
    def pool(name):
        tc, mp, ln = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping"), n.new("ShaderNodeVectorMath"); mp.name, mp.vector_type, ln.operation = name, "TEXTURE", "LENGTH"
        l.new(tc.outputs["Window"], mp.inputs[0]); l.new(mp.outputs[0], ln.inputs[0]); r = ln.outputs["Value"]; return math_("EXPONENT", math_("MULTIPLY", math_("MULTIPLY", r, r), -1))
    glow = n.new("ShaderNodeMix"); glow.data_type = "RGBA"; glow.inputs[6].default_value = lin("#0d1117"); glow.inputs[7].default_value = lin("#232d38"); l.new(math_("MULTIPLY", pool("pool"), room.outputs[0]), glow.inputs[0])
    em, di, gl, a1, a2, out = (n.new("ShaderNode" + k) for k in ("Emission", "BsdfDiffuse", "BsdfAnisotropic", "AddShader", "AddShader", "OutputMaterial"))
    l.new(glow.outputs[2], em.inputs["Color"]); l.new(math_("ADD", math_("MULTIPLY", clear, .92), .08), em.inputs["Strength"])
    tone = n.new("ShaderNodeMix"); tone.data_type = "RGBA"; tone.inputs[6].default_value = (0, 0, 0, 1); tone.inputs[7].default_value = (.052, .060, .073, 1)
    l.new(math_("MULTIPLY", math_("MULTIPLY", clear, pool("floor-pool")), room.outputs[0]), tone.inputs[0]); l.new(tone.outputs[2], di.inputs["Color"])
    mir = n.new("ShaderNodeMix"); mir.data_type = "RGBA"; mir.inputs[6].default_value = (FOOT,) * 3 + (1,); mir.inputs[7].default_value = (MIRROR,) * 3 + (1,); l.new(clear, mir.inputs[0])
    l.new(mir.outputs[2], gl.inputs["Color"]); gl.inputs["Roughness"].default_value = .25
    l.new(em.outputs[0], a1.inputs[0]); l.new(di.outputs[0], a1.inputs[1]); l.new(a1.outputs[0], a2.inputs[0]); l.new(gl.outputs[0], a2.inputs[1]); l.new(a2.outputs[0], out.inputs[0])
    return m


def set_pool(name, centre, radius):
    """centre and radius as fractions of the frame, y up."""
    mp = bpy.data.materials["floor"].node_tree.nodes[name]
    mp.inputs["Location"].default_value = (centre[0], centre[1], 0); mp.inputs["Scale"].default_value = (radius[0], radius[1], 1)


def strip(name, at, look, w, h, power, tint=(1, 1, 1), soft=.5, camera=False, roll=0, grade_x=None, grade_y=None, banks=None):
    """A softbox: an emissive card, brightest down the middle, that only reflections and light can see."""
    m = bpy.data.materials.new(name)
    if not m.node_tree: m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    tc, sep = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"); l.new(tc.outputs["Generated"], sep.inputs[0])

    def edge(axis, s):                                                     # 0 at the rim, 1 inside
        a = n.new("ShaderNodeMath"); a.operation = "PINGPONG"; a.inputs[1].default_value = .5; l.new(sep.outputs[axis], a.inputs[0])
        r = n.new("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHERSTEP"; r.inputs["From Max"].default_value = max(s, .001) * .5
        l.new(a.outputs[0], r.inputs["Value"]); return r.outputs[0]

    mul = n.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; l.new(edge(0, soft), mul.inputs[0]); l.new(edge(1, soft * .7), mul.inputs[1])
    for axis, g in ((0, grade_x), (1, grade_y)):                           # (level at the low end, level at the high end)
        if not g: continue
        r = n.new("ShaderNodeMapRange"); r.name = f"grade{axis}"; r.interpolation_type = "SMOOTHSTEP"; r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = g; l.new(sep.outputs[axis], r.inputs["Value"])
        m0 = n.new("ShaderNodeMath"); m0.operation = "MULTIPLY"; l.new(mul.outputs[0], m0.inputs[0]); l.new(r.outputs[0], m0.inputs[1]); mul = m0
    if banks:                                                               # [(x, y, half width, half height, level)] in the light's own units: soft pools on one diffuser
        total = None
        for j, (bx, by, bw, bh, lv) in enumerate(banks):
            v = n.new("ShaderNodeCombineXYZ"); d = []
            for i, (c0, r0, span) in enumerate(((bx, bw, w), (by, bh, h))):
                k = n.new("ShaderNodeMath"); k.operation = "MULTIPLY_ADD"; k.name = f"bank{j}{i}"; k.inputs[1].default_value = span / r0; k.inputs[2].default_value = (-span / 2 - c0) / r0; l.new(sep.outputs[i], k.inputs[0]); l.new(k.outputs[0], v.inputs[i])
            ln = n.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"; l.new(v.outputs[0], ln.inputs[0])
            r = n.new("ShaderNodeMapRange"); r.name = f"bank{j}"; r.interpolation_type = "SMOOTHERSTEP"; r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = lv, 0; l.new(ln.outputs["Value"], r.inputs["Value"])
            if total is None: total = r
            else: add_ = n.new("ShaderNodeMath"); l.new(total.outputs[0], add_.inputs[0]); l.new(r.outputs[0], add_.inputs[1]); total = add_
        m0 = n.new("ShaderNodeMath"); m0.operation = "MULTIPLY"; l.new(mul.outputs[0], m0.inputs[0]); l.new(total.outputs[0], m0.inputs[1]); mul = m0
    geo, front = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeMath"); front.operation = "SUBTRACT"; front.inputs[0].default_value = 1
    l.new(geo.outputs["Backfacing"], front.inputs[1])
    lvl = n.new("ShaderNodeValue"); lvl.name = lvl.label = "level"; lvl.outputs[0].default_value = power
    m1, m2 = n.new("ShaderNodeMath"), n.new("ShaderNodeMath"); m1.operation = m2.operation = "MULTIPLY"
    l.new(mul.outputs[0], m1.inputs[0]); l.new(front.outputs[0], m1.inputs[1]); l.new(m1.outputs[0], m2.inputs[0]); l.new(lvl.outputs[0], m2.inputs[1])
    em, out = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial"); em.inputs[0].default_value = tuple(tint) + (1,)
    # light with no body: a solid strip would hide the ones behind it and show dark in the floor
    clear, both = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeAddShader"); l.new(clear.outputs[0], both.inputs[0]); l.new(em.outputs[0], both.inputs[1])
    l.new(m2.outputs[0], em.inputs[1]); l.new(both.outputs[0], out.inputs[0])
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=.5)
    bmesh.ops.scale(bm, vec=(w, h, 1), verts=bm.verts); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    o = collection(bpy.data.objects.new(name, me)); o.visible_camera = camera; o.visible_shadow = False
    aim(o, at, look, roll); return o


def aim(o, at, look, roll=0):
    """Face +Z at `look`, long side upright."""
    at, look = Vector(at), Vector(look); z = (look - at).normalized()
    up = Vector((0, 0, 1)) if abs(z.z) < .95 else Vector((0, 1, 0))
    x = up.cross(z).normalized(); y = z.cross(x)
    o.matrix_world = Matrix.Translation(at) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(math.radians(roll), 4, "Z")


# ── Camera and pose ────────────────────────────────────────────────────────
def camera_matrix(s, t):
    r, d = tl.cam_matrix(s, t)
    M = Matrix.Translation(CSS2BL @ Vector(d)) @ (CSS2BL @ Matrix(r) @ CSS2BL.inverted()).to_4x4()
    eye = tl.SETS[s]["eye"]
    rest = Matrix.Translation(CSS2BL @ Vector((eye[0], eye[1], tl.SETS[s]["persp"]))) @ Matrix.Rotation(math.pi / 2, 4, "X")
    return M.inverted() @ rest


def set_lens(cam, s, vw, vh, w):
    """The CSS perspective as a shifted lens: the page's own frame, in tile widths."""
    st = tl.SETS[s]; W, Hh = vw / w, vh / w; big = max(W, Hh)
    cam.sensor_fit = "AUTO"; cam.sensor_width = 36; cam.lens = 36 * st["persp"] / big
    cam.shift_x = ((.5 - st["anchor"][0]) * W - st["eye"][0]) / big
    cam.shift_y = -((.5 - st["anchor"][1]) * Hh - st["eye"][1]) / big
    cam.clip_end = 200


def bl(x, y, z): return Vector((x, -z, -y))


def pose(R, s, t):
    for k in range(1, 7): R[f"plate{k}"].location = bl(*tl.plate(s, k, t))
    for name in tl.ROLL:
        i, angle, down = tl.roll(name, t); R[name + "-leaf"].rotation_euler = (math.radians(angle), 0, 0)
        def show(objs, on):
            for o in objs: o.hide_render = not on
        for face, faces in R[name + "-faces"].items():                      # only the halves in play: self-lit digits leak through the seam from behind
            if face == "cap": show(faces, angle > 0 or i > 0)
            elif face == "leaf-cap": show(faces, i > 0 and not down)
            else:
                for j, objs in faces.items(): show(objs, (j == i and not down) if face in ("front", "bottom") else (j == i + 1 and (angle > 0 or down)))
    *p, sc, vis = tl.away(s, t)
    R["away"].location = bl(*p) if vis else HIDDEN; R["away"].scale = (sc,) * 3
    for k in range(1, 4):
        *p, sc, vis = tl.plate_in(s, k, t)
        R[f"in{k}"].location = bl(*p) if vis else HIDDEN; R[f"in{k}"].scale = (sc,) * 3
    R["cam"].matrix_world = camera_matrix(s, t)


def blur(R, t):
    """Let the leaves turn while the shutter is open, and nothing else: BLUR seconds round t, each leaf kept within its own fall."""
    moving = False; r = bpy.context.scene.render
    for name in tl.ROLL:
        o = R[name + "-leaf"]; o.animation_data_clear(); i, a, down = tl.roll(name, t); lift, land, _ = tl.FLIPS[name][i]
        a0, a1 = (a, a) if down else (tl.roll(name, max(t + d, lift))[1] if t + d < land else 180 for d in (-BLUR / 2, BLUR / 2))
        if abs(a1 - a0) < .5: o.rotation_euler = (math.radians(a), 0, 0); continue
        moving = True
        for frame, v in ((.75, a0), (1.25, a1)): o.rotation_euler = (math.radians(v), 0, 0); o.keyframe_insert("rotation_euler", index=0, frame=frame)
    r.use_motion_blur, r.motion_blur_shutter = moving, .5


def mirror(R, p, n=(0, -1, 0)):
    """Direction in which a card at p, facing n, reflects the camera."""
    d = (Vector(p) - R["cam"].matrix_world.translation).normalized(); n = Vector(n); return d - 2 * d.dot(n) * n


# ── Set ────────────────────────────────────────────────────────────────────
def build(s):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    layout = json.load(open(os.path.join(HERE, "layout.json")))[s]
    M = dict(face=brushed("face", (.105, .114, .132, 1), FACE_ROUGH, .05), edge=metal("edge", (.36, .38, .42, 1), .30), pin=metal("pin", (.36, .38, .42, 1), .42),
             axle=metal("axle", (.42, .44, .48, 1), .25), body=metal("body", (.006, .006, .007, 1), .7), seat=seat(), floor=floor_material(s))
    typ, R, single = Type(), {}, layout["tiles"]["home"]["oldNum"]            # the away side starts on a 0 the page never shows: set like the home side's 2
    for i, p in enumerate(layout["plates"]):
        if p["in"]: R[f"in{p['k']}"] = build_plate(f"in{p['k']}", typ, M, p["label"], tone="quiet")
        else: R[f"plate{p['k']}"] = build_plate(f"plate{p['k']}", typ, M, p["label"], p["num"], i=i + 1)
    R["home"], R["home-leaf"], R["home-faces"] = build_tile("home", typ, M, {**layout["tiles"]["home"], "single": single}, layout["digits"])
    R["away"], R["away-leaf"], R["away-faces"] = build_tile("away", typ, M, {**layout["tiles"]["away"], "single": single}, layout["digits"])
    for k in range(1, 7):                                                   # the plates shut inside the away side's block
        build_leafed(f"away-block{k}", 20 + k, M, R["away"], k * tl.T)
    R["cyc"] = studio(M)
    cam = bpy.data.cameras.new("cam"); R["cam"] = collection(bpy.data.objects.new("cam", cam)); bpy.context.scene.camera = R["cam"]
    return R


def link(o, receivers=None, blockers=None):
    """Limit what a light falls on, and what may stand in its way."""
    for prop, objs in (("receiver_collection", receivers), ("blocker_collection", blockers)):
        if objs is None: continue
        c = bpy.data.collections.new(f"{o.name}-{prop}")
        for x in objs: c.objects.link(x)
        setattr(o.light_linking, prop, c)


def meshes(root): return [o for o in root.children_recursive if o.type == "MESH"]


LOOKS = {                                                                   # multipliers on the main still
    "main": dict(rim=1, fill=1, key=1, haze=0),
    "A": dict(rim=1.9, fill=.3, key=.8, haze=0),
    "B": dict(rim=1, fill=1, key=1, haze=1),
}


STAGE = {                                                                   # where the lights stand, per layout. pools: (centre, radius) as shares of the frame, y up
    "desktop": dict(key=(.62, .15, -.25), key_d=2, rear=(1.35, 2.2, 0), pool=[(1.3, (.70, .55)), (3.1, (.68, .58)), (4.8, (.68, .58)), (5.7, (.58, .57)), (9, (.60, .57))], pool_r=(.22, .33),
                    floor=[(1.3, (.70, .36)), (4.8, (.72, .36)), (9, (.74, .36))], floor_r=(.30, .27), haze=((-.2, 4.5, .05), (4.4, 2.4, 2.6)), back=(-2.2, .45), side=1, side_grade=(.92, 1), gap_rim=5.2, open=(.12, 2.3), left_d=5, lid=0, near=5, share=(.8, .80), rear_k=1, white=(50, 44, 40, 40)),
    "portrait": dict(key=(.58, 0, -.25), key_d=.9, rear=(.57, 1.5, .40), pool=[(1.3, (.5, .66)), (9, (.52, .70))], pool_r=(.36, .17),
                     floor=[(1.3, (.5, .50)), (9, (.54, .46))], floor_r=(.36, .11), haze=((.45, 3.2, .1), (2.5, 2.0, 2.0)), back=(-.9, 1.3), side=1.6, side_grade=(.55, 1), gap_rim=2.3, open=(.55, 2.3), left_d=1.2, lid=1.25,             # the phone's camera looks down: the lids mirror a light of their own
                     near=.55, share=(.8, .62), rear_k=0, white=(50, 42, 40, 11)),                                        # and the cards stand so close that the away side hides the home side's side light, unless it moves into the gap
}


def light(R, s, t, look="main"):
    """One big graded softbox for the faces, narrow rims for the outlines, nothing else on the cards. Rims and softbox
    are linked to the metal alone: they never touch the floor, so it stays dark under its reflections."""
    K = R["look"] = LOOKS[look]; cool, white, st = (.86, .93, 1), (1, .985, .96), STAGE[s]
    metal_of = lambda root: [o for o in meshes(root) if not o.data.materials[0].name.startswith("ink")]
    plates = [metal_of(R[f"plate{k}"]) for k in range(1, 7)]; tile = metal_of(R["home"]); home = tile + sum(plates, [])
    away_, rear = metal_of(R["away"]), [metal_of(R[f"in{k}"]) for k in (1, 2, 3)]
    R["metal"] = {"home": tile, "away": away_, **{f"plate{k}": plates[k - 1] for k in range(1, 7)}, **{f"in{k}": rear[k - 1] for k in (1, 2, 3)}}
    speck = bpy.data.meshes.new("nothing"); speck.from_pydata([(0, 60, -40), (.01, 60, -40), (0, 60, -39.99)], [], [(0, 1, 2)])
    nothing = [collection(bpy.data.objects.new("nothing", speck))]         # needs real geometry: Cycles reads an empty blocker list as "everything blocks"
    R["probe"] = empty("probe")

    def add(name, at, look_, w, h, power, tint, to, block=None, **kw):
        R[name] = strip(name, at, look_, w, h, power, tint, **kw); R[name]["power"] = power; link(R[name], to, block); return R[name]

    # key: one softbox, front left, mirrored by both score cards at once. It is graded so that on each card the light
    # gathers high on the right and dies away down to the foot, which mirrors the dark floor. relight() keeps it in place.
    o, f = (0, -1, 0), (0, 0, 0)
    add("key", o, f, 5, 5, KEY * K["key"], cool, home + away_, nothing, soft=.2, banks=[(0, 0, bw, bh, lv) for _ in range(2) for _, _, bw, bh, lv in KEYPOOLS])
    add("key-rear", o, f, 4, 4, .55 * K["fill"], cool, sum(rear, []), nothing, soft=1)
    add("key-plates", o, f, 7, 4, .60 * K["fill"], cool, sum(plates, []), nothing, soft=1)
    add("sweep", o, f, .30, 4.5, 5.0, white, tile, nothing, soft=1)
    # the first card is seen square on, where the rims below miss its top and right: two more that go out as the camera swings
    add("first-top", Vector((0, .6, 5)), f, 5, 1.2, 9, white, tile, nothing, soft=.6); add("first-right", Vector((5, .8, 0)), f, 1.2, 5, 7, white, tile, nothing, soft=.6)
    # rims: hard left (left bevels), overhead from behind (lids and top bevels), back right (the leaves' ends)
    fwd = Vector((0, .1, 0)); R["sides"], R["lids"] = {}, {}
    for name, metal_, at, k in [("home", home, fwd, 1), ("away", away_, bl(*tl.SETS[s]["away"]) + fwd, .9)] + [(f"in{i}", rear[i - 1], bl(*tl.SETS[s]["into"](i)), .8) for i in (1, 2, 3)]:
        p = at + Vector((0, 0, .05)); R["sides"][name] = p + Vector((.5, 0, .1))
        ld = st["left_d"] if name == "home" else 5                              # a high camera needs the light close, or the floor hides it from the card's foot
        add(f"rim-left-{name}", p + Vector((-.98, .14, -.06)) * ld, p, 1.8 * ld / 5, 8 * ld / 5, 13 * k * K["rim"], white, metal_, nothing, soft=.6)
        add(f"rim-top-{name}", p + Vector((-.55, .05, .84)) * 5, p, 4.5, 1.4, 11 * k * K["rim"], white, metal_, nothing, soft=.6)
        add(f"rim-back-{name}", p + Vector((-.64, .76, .10)) * 5, p, 3.2, 1.2, 4.0 * k * K["rim"], cool, metal_, nothing, soft=.7)
        add(f"rim-right-{name}", o, f, 1.5, 6.5, (st["gap_rim"] if name == "home" else 1.35) * k * K["rim"] * st["side"], cool, metal_, nothing, soft=.7, grade_y=st["side_grade"])
        if st["lid"]: R["lids"][name] = at + Vector((0, .15, tl.H / 2)); add(f"rim-lid-{name}", o, f, 3.4, 1.8, st["lid"] * k * K["rim"], white, metal_, nothing, soft=1)
    # the floor's own light: broad and overhead, so every card leaves a soft shadow
    R["pool"] = strip("pool", (1.2, .2, 5.5), (1.2, .6, -.57), 6, 4.5, 2.6, cool, soft=1); R["pool"]["power"] = 2.6; link(R["pool"], [R["cyc"]])
    if K["haze"]: rear_haze(R, *st["haze"])
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w
    if not w.node_tree: w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = lin("#0d1117"); w.node_tree.nodes["Background"].inputs[1].default_value = .1 * K["fill"]
    relight(R, s, t)


def level(R, name, k):
    """Set a strip to k of its full power; at nothing it leaves the scene altogether."""
    o = R[name]; o.data.materials[0].node_tree.nodes["level"].outputs[0].default_value = o["power"] * k; o.hide_render = k <= 0


def relight(R, s, t):
    """Pose the set at t, bring every mirrored light back to where its card shows it, and apply the cues."""
    pose(R, s, t); q, st = cues.at(s, t), STAGE[s]
    # the key
    p = Vector(st["key"]); at = p + mirror(R, p) * st["key_d"]; aim(R["key"], at, p); aim(R["probe"], at, p); inv = R["probe"].matrix_world.inverted(); nodes = R["key"].data.materials[0].node_tree.nodes
    away_at = R["away"].location if tl.away(s, t)[-1] else bl(*tl.SETS[s]["away"])
    for c, (o, share) in enumerate(((Vector((0, 0, 0)), st["share"][0]), (away_at, st["share"][1] * q["away-face"]))):
        for j, (px, pz, bw, bh, lv) in enumerate(KEYPOOLS):
            x = o + Vector((px, 0, pz)); d, e = inv.to_3x3() @ mirror(R, x), inv @ x; u = e - d * (e.z / d.z); i = c * len(KEYPOOLS) + j      # where on the softbox the camera sees card point x
            for axis, r0 in ((0, bw), (1, bh)): nodes[f"bank{i}{axis}"].inputs[2].default_value = (-2.5 - u[axis]) / r0
            nodes[f"bank{i}"].inputs["To Min"].default_value = lv * share
    # the other lights the camera sees in the metal
    for name, p, dist in (("key-rear", Vector(st["rear"]), st["key_d"]), ("key-plates", Vector((0, 3.2 * tl.SETS[s]["gap"], .1)), st["key_d"]), ("sweep", Vector((q["sweep-x"] * .62, 0, -.05)), 2.6)):
        aim(R[name], p + mirror(R, p) * dist, p, 12 if name == "sweep" else 0)
    for name, side in R["sides"].items():
        d = RIM_D + (min(st["near"], RIM_D) - RIM_D) * cues.ease(t, 4.7, 5.5) if name == "home" else RIM_D      # close enough that it stands above the floor and still shows low on the card
        aim(R[f"rim-right-{name}"], side + mirror(R, side, (1, 0, 0)) * d, side); R[f"rim-right-{name}"].matrix_world @= Matrix.Diagonal((max(d / 5, .4), max(d / 5, .4), 1, 1))
    # the light on the stacks' right-hand ends: low while the cards stand open, where it would burn their edges white; up once the away side stands beside them and the home side's back edge needs it
    gap, (low, rim) = cues.ease(t, 5.6, 7.0), st["open"]
    for name in tl.ROLL: R[f"rim-right-{name}"].data.materials[0].node_tree.nodes["grade1"].inputs["To Min"].default_value = low + (st["side_grade"][0] - low) * gap
    level(R, "rim-right-home", (rim + (st["gap_rim"] - rim) * gap) / st["gap_rim"])
    if st["near"] < 5:                                                      # same for the away side's left edge: its light stands in the gap
        e = away_at + Vector((-.5, .02, 0)); aim(R["rim-left-away"], e + Vector((-.98, .14, -.03)) * .12, e); R["rim-left-away"].matrix_world @= Matrix.Diagonal((.05, .17, 1, 1))
        level(R, "rim-right-home", 1 - .62 * cues.ease(t, 4.7, 5.5))
    for name, lid in R["lids"].items(): aim(R[f"rim-lid-{name}"], lid + mirror(R, lid, (0, 0, 1)) * 5, lid)
    level(R, "key-plates", q["key-plates"]); level(R, "key-rear", st["rear_k"]); level(R, "sweep", q["sweep"]); level(R, "first-top", q["first"]); level(R, "first-right", q["first"]); level(R, "pool", q["room"])
    # each card's own level, the inks and the room
    for name, objs in R["metal"].items():
        edge = q.get(f"{name}-shadow", 1)                                   # how far down the falling leaf's shadow reaches; the leaf itself is out of it
        for o in objs: leaf = o.name.startswith(f"{name}-leaf-skin"); o.color = (q.get(f"{name}-edge", 1), q.get(f"{name}-face", 1) * (q[f"{name}-leaf"] if leaf else 1), edge / 2 + .5, 1 if leaf or name not in tl.ROLL else 1 - LEAF_SHADE)
    for m in bpy.data.materials:
        if not m.name.startswith("ink-") or m.name == "ink-seat": continue
        card, part = m.name[4:].split("-")[:2]; first = card == "home" and t < tl.ROLL["home"]["lift"]; v = m.node_tree.nodes; white = st["white"][("home", "away").index(card) if card in tl.ROLL else 2 if card.startswith("plate") else 3]
        if card == "home": white += (SWEPT - white) * q["swept"]
        for k, x in (("white", white), ("lift", max(q[f"{card}-lift"] if part == "leaf" and card in tl.ROLL else 0, q["sweep"] if card == "home" else 0)), ("front", q["old-front"] if first else 9), ("level", q.get(f"{card}-ink", 1))): v[k].outputs[0].default_value = x
    bpy.data.materials["floor"].node_tree.nodes["room"].outputs[0].default_value = q["room"]
    track = lambda keys: tl.track([(a, b, tl.EASE) for a, b in keys], t)
    set_pool("pool", track(st["pool"]), st["pool_r"]); set_pool("floor-pool", track(st["floor"]), st["floor_r"])
    if R["look"]["haze"]:
        R["beam"].data.energy = HAZE_BEAM * q["beam"]; R["beam"].hide_render = q["beam"] <= 0
        a, b = st["back"]; h = R["haze"].location; R["back"].location = (a + (b - a) * q["back-u"], h.y + .9, 1.9); R["back"].data.energy = BACK_BEAM * q["back"]; R["back"].hide_render = q["back"] <= 0


HAZE_BEAM, BACK_BEAM = 130, 70
def rear_haze(R, at, size):
    """A thin bank of haze that starts behind the last card, so it veils nothing: it only gives the rear three a lit ground."""
    m = bpy.data.materials.new("haze")
    if not m.node_tree: m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    v, o, tc, ln = n.new("ShaderNodeVolumeScatter"), n.new("ShaderNodeOutputMaterial"), n.new("ShaderNodeTexCoord"), n.new("ShaderNodeVectorMath")
    ln.operation = "LENGTH"; l.new(tc.outputs["Object"], ln.inputs[0]); r = n.new("ShaderNodeMapRange"); r.interpolation_type = "SMOOTHERSTEP"
    r.inputs["From Min"].default_value, r.inputs["From Max"].default_value, r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = 0, .5, .10, 0
    l.new(ln.outputs["Value"], r.inputs["Value"]); l.new(r.outputs[0], v.inputs["Density"]); v.inputs["Color"].default_value = (.82, .91, 1, 1); l.new(v.outputs[0], o.inputs["Volume"])
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); me = bpy.data.meshes.new("haze"); bm.to_mesh(me); bm.free(); me.materials.append(m)
    at = Vector(at); h = R["haze"] = collection(bpy.data.objects.new("haze", me)); h.scale, h.location = size, at
    h.visible_shadow = h.visible_glossy = False                             # else the floor's contact shading takes the haze for a wall and draws a line where they meet
    L = bpy.data.lights.new("beam", "AREA"); L.shape = "RECTANGLE"; L.size, L.size_y, L.energy, L.color = 3, 1, HAZE_BEAM, (.78, .89, 1)
    k = R["beam"] = collection(bpy.data.objects.new("beam", L)); k.visible_camera = False; up = at + Vector((-.3, .8, 3)); k.location = up
    k.rotation_euler = (at - up).to_track_quat("-Z", "Y").to_euler(); link(k, [h])
    # the travelling backlight: a small lamp just behind the bank, pointing down through it
    L = bpy.data.lights.new("back", "AREA"); L.shape = "DISK"; L.size, L.energy, L.color = .5, 0, (.84, .92, 1); L.spread = math.radians(110)
    k = R["back"] = collection(bpy.data.objects.new("back", L)); k.visible_camera = False; k.rotation_euler = Vector((0, -.9, -1.9)).to_track_quat("-Z", "Y").to_euler(); link(k, [h])


def gpu():
    p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.refresh_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    if not any(d.use for d in p.devices): raise RuntimeError("no OptiX GPU")


def setup(R, s, size, samples):
    sc = bpy.context.scene; r = sc.render; r.engine = "CYCLES"; gpu(); sc.cycles.device = "GPU"; sc.frame_set(1)
    vw, vh = size; w = min(.21 * vw, .38 * vh) if s == "desktop" else min(.58 * vw, .31 * vh)
    r.resolution_x, r.resolution_y, r.resolution_percentage = vw, vh, 100
    set_lens(R["cam"].data, s, vw, vh, w)
    c = sc.cycles; c.samples = samples; c.adaptive_threshold = .008; c.adaptive_min_samples = min(samples, 32); c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.denoising_use_gpu = True
    c.max_bounces = 6; c.transparent_max_bounces = 32; c.volume_bounces = 0; c.sample_clamp_indirect = 4; c.caustics_reflective = c.caustics_refractive = False
    sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
    r.image_settings.media_type = "MULTI_LAYER_IMAGE"; r.image_settings.file_format = "OPEN_EXR_MULTILAYER"; r.image_settings.color_depth = "16"
    for k in LAYERS: bpy.context.view_layer.aovs.add().name = k


def main():
    a = argparse.ArgumentParser(); A = a.add_argument
    A("--set", default="desktop", choices=tl.SETS); A("--time", type=float, default=10); A("--size", default="1920x1080")
    A("--samples", type=int, default=256); A("--look", default="B", choices=LOOKS); A("--out"); A("--save")
    A("--frames", help="first:last:step, or a comma list of seconds"); A("--fps", type=int, default=30); A("--dir")
    o = a.parse_args(sys.argv[sys.argv.index("--") + 1:])
    t0 = time.time(); R = build(o.set); light(R, o.set, o.time, o.look); blur(R, o.time); setup(R, o.set, tuple(map(int, o.size.split("x"))), o.samples)
    print(f"BUILT {time.time() - t0:.1f}s"); sc = bpy.context.scene
    if o.save: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(o.save))
    if o.out:
        sc.render.filepath = os.path.abspath(o.out); t1 = time.time(); bpy.ops.render.render(write_still=True)
        print(f"RENDERED {o.out} {time.time() - t1:.1f}s")
    if o.frames:
        sc.render.use_persistent_data = True; t1 = time.time()
        jobs = [(f"{i:04d}", i / o.fps) for i in range(*map(int, o.frames.split(":")))] if ":" in o.frames else [(f"t{float(x):05.2f}", float(x)) for x in o.frames.split(",")]
        for name, t in jobs:
            relight(R, o.set, t); blur(R, t); sc.cycles.adaptive_min_samples = min(o.samples, 128 if sc.render.use_motion_blur else 64)      # the print is not denoised: its edges need the samples, most of all when they are blurred
            sc.render.filepath = os.path.abspath(os.path.join(o.dir, name + ".exr")); bpy.ops.render.render(write_still=True)
        print(f"RENDERED {len(jobs)} frames, {(time.time() - t1) / len(jobs):.2f}s each")


if __name__ == "__main__": main()
