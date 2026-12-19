"""Run inside Boat. Design units mm, exported metres, centered at switch axis."""

import sys, os, random
from math import sin, cos, tau, pi
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
os.environ["JELLY_OUT_DIR"] = "/home/user"
import render_round0_jellykeys as r
import bpy, bmesh
from mathutils import Vector as V

k = int(sys.argv[-1])
random.seed(411 + k)
r.clear_scene()
scene = bpy.context.scene
r.configure_render_engine(scene)
scene.render.resolution_x = 960
scene.render.resolution_y = 720
origin = V((0, 0, 0))
width = 2.25 if k == 0 else 1
old = {
    0: r.build_zen_pond_keycap,
    2: r.build_dragons_of_eden_keycap,
    3: r.build_retro_tv_keycap,
}
if k in old:
    root = old[k](origin, width)
else:
    root = bpy.data.objects.new("Diorama", None)
    bpy.context.collection.objects.link(root)
    r.build_keycap_base(
        "Stone_Base",
        1,
        r.make_principled("Jade", (0.014, 0.055, 0.064), 0.24, 0.32),
        root,
    )
    r.build_keycap_shell(
        "ResinShell",
        1,
        "Droplet",
        r.make_optical_resin("Aquamarine", (0.85, 0.97, 0.98)),
        root,
    )
mat = r.make_principled
gold = mat("Gilt", (0.89, 0.45, 0.065), 0.22, 0.76)
pink = mat("Peony", (0.96, 0.055, 0.12), 0.28, coat=0.32)
blue = mat("Lagoon", (0.015, 0.31, 0.39), 0.21, 0.2)
ink = mat("Ink", (0.009, 0.014, 0.035), 0.32)
cream = mat("Ivory", (0.98, 0.74, 0.54))
mint = mat("Jadeite", (0.06, 0.56, 0.28))
wood = mat("Cedar", (0.23, 0.054, 0.016))
lit = mat("Firefly", (0.95, 0.54, 0.13), 0.25, 0, (1, 0.21, 0.023), 3)
ice = mat("Aurora", (0.04, 0.77, 0.98), 0.18, 0.16, (0.03, 0.57, 0.91), 1.8)


# Closed sweeps with varying anisotropic section, periodic fluting and support loops.
def loft(name, m, sections, n=10, flute=0, sub=1):
    points = []
    faces = []
    for j, (x, y, z, a, b) in enumerate(sections):
        for i in range(n):
            t = tau * i / n
            f = 1 + flute * cos(8 * t)
            points.append(
                ((x + a * cos(t) * f) * 0.001, (y + b * sin(t) * f) * 0.001, z * 0.001)
            )
            if j:
                u = j * n + i
                v = j * n + (i + 1) % n
                faces.append((u - n, v - n, v, u))
    faces.extend(
        [tuple(reversed(range(n))), tuple(range(len(points) - n, len(points)))]
    )
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = root
    mesh.materials.append(m)
    if sub:
        obj.modifiers.new("Silk", "SUBSURF").levels = sub
        r.set_smooth(obj)
    return obj


def bud(m, x, y, z, a, b, h, name="Petal", lean=0):
    return loft(
        name,
        m,
        [
            (x + lean * t, y, z + h * t, a * s, b * s)
            for t, s in [(0, 0.32), (0.14, 0.92), (0.45, 1.11), (0.81, 0.85), (1, 0.11)]
        ],
    )


def flare(m, x, y, z, a, b, h, name="Cornice", n=24):
    return loft(
        name,
        m,
        [
            (x, y, z + h * t, a * s, b * s)
            for t, s in [
                (0, 0.76),
                (0.08, 1),
                (0.26, 1.04),
                (0.79, 0.93),
                (0.96, 0.86),
                (1, 0.71),
            ]
        ],
        n,
        0.089,
    )


if k == 1:
    fish = r.add_sculpted_koi("Betta", root, V((0.001, 0, 0.008)), 0, 0.009, 0.001, blue, pink)
    # Round the planar fin tips and tuck the pectorals into the flank.
    fins = fish.children[0]
    for vertex in fins.data.vertices:
        if vertex.co.x > -0.002:
            vertex.co.y *= 0.72
            vertex.co.z += 0.00021
    for part in (fish, fins):
        sub = part.modifiers.new('Wet silhouette', 'SUBSURF')
        sub.levels = sub.render_levels = 2
    for i in range(-7, 8):
        loft(
            "Veil",
            pink if i % 3 else ice,
            [
                (
                    -3 - 3 * t,
                    0.55 * sin(i + t * 4) + t * i * 0.52,
                    8 + i * 0.54 * t,
                    0.22 + 0.6 * t,
                    0.11 + 0.49 * t,
                )
                for t in (0, 0.3, 0.65, 0.88, 1)
            ],
        )
elif k == 2:
    for i in range(23):
        a = tau * i / 23
        bud(gold, 4 * cos(a), 4 * sin(a), 4, 0.3, 0.35, 1.3, "Rune", 0.36 * cos(a))
elif k == 4:
    for z, a, b, m, h in [
        (2.8, 5, 3, ink, 4),
        (6, 5, 3.6, pink, 1),
        (7, 4, 2.2, blue, 5),
        (11.7, 5, 2.7, gold, 1.2),
    ]:
        flare(m, 0, 1, z, a, b, h)
    bud(ice, 0, -1, 7.3, 3, 0.49, 3.9, "Screen")
    bud(cream, -2, -2, 6.5, 0.23, 0.24, 2)
    bud(pink, -2, -2, 8, 0.69, 0.65, 1.3, "Stick")
    for i in range(3):
        bud(lit, i, -2, 6.8, 0.42, 0.42, 0.42)
elif k == 5:
    for i in range(11):
        x = (i - 5) * 1.13
        h = random.randrange(2, 9)
        loft(
            "Tower",
            blue if i % 2 else ink,
            [(x, 1, z, 0.76, 1.35) for z in (2.7, 3, 2.8 + h, 3 + h)],
            4,
            0,
            0,
        )
        for j in range(h):
            bud(lit if j % 3 else ice, x, -0.19, 3 + j, 0.29, 0.16, 0.46, "Window")
    bud(pink, 3, 3, 8, 2.9, 0.49, 5, "Sun")
elif k in (6, 8):
    forest = k == 8
    for i in range(9):
        a = i * 2.4
        h = 5 + 4 * random.random()
        x = cos(a) * 5
        y = sin(a) * 4
        loft(
            "Branch",
            wood if forest else pink,
            [
                (
                    x * t * t + sin(6 * t + a) * t,
                    y * t,
                    2.7 + h * t,
                    1.3 - t,
                    1.02 - 0.8 * t,
                )
                for t in (0, 0.25, 0.52, 0.72, 0.94, 1)
            ],
        )
        for j in range(5):
            bud(
                (mint, blue, gold)[j % 3] if forest else (cream, pink, lit)[j % 3],
                x + cos(j * 3) * 0.88,
                y + sin(j * 3),
                h + 1.65,
                1.7 if forest else 0.36,
                1 if forest else 0.38,
                1.37 if forest else 2.1,
                "Leaf",
                cos(j) * 0.83,
            )
elif k == 7:
    for i in range(4):
        flare(blue if i % 2 else gold, 0, 0, 2.8 + i, 6 - i * 0.56, 5 - i * 0.56, 1)
    for i in range(6):
        bud(cream, 3 * cos(tau * i / 6), 3 * sin(tau * i / 6), 6, 0.53, 0.56, 5)
    flare(gold, 0, 0, 10.5, 4.9, 4.4, 1.2)
    bud(ice, 0, 0, 11.6, 1, 1, 2, "Relic")
elif k == 9:
    bud(blue, 0, 0, 4, 3.6, 3.6, 7, "Planet")
    for i in range(60):
        a = tau * i / 60
        bud(
            gold if i % 5 else lit,
            5.8 * cos(a),
            4 * sin(a),
            7.6 + 2 * cos(a),
            0.39,
            0.42,
            0.45,
            "Ring",
        )
    for i in range(6):
        bud(ice, -5 + i * 1.85, 3, 3, 0.72, 0.64, 2 + i * 0.5, "Shard")
elif k == 10:
    for i in range(9):
        x = 4.7 * cos(i * 2.4)
        y = 3.2 * sin(i * 2.4)
        h = 5 + 4 * random.random()
        for m, t, s in [(ink, 0, 1), (blue, 0.25, 0.81), (cream, 0.65, 0.43)]:
            loft(
                "Summit",
                m,
                [
                    (x + u, y, 2.8 + h * u, 2.7 * v, 2.9 * v)
                    for u, v in [(t, s), (0.87, 0.19), (1, 0.01)]
                ],
                7,
                0.26,
                0,
            )
        bud(lit, x, y - 2, 3, 0.19, 0.22, 2, "Fissure", 0.82)
elif k == 11:
    bud(wood, 1, 1, 3, 5.5, 4.7, 6, "Curl")
    bud(cream, -2, -1, 5, 3.8, 3, 5.6, "Face")
    for s in (-1, 1):
        bud(wood, -2 + 2 * s, -1, 9, 1.37, 1.1, 3, "Ear", s * 0.6)
        bud(ink, -2 + s * 1.46, -3.77, 7.5, 0.65, 0.24, 0.49, "Eye")
    bud(pink, -2, -4, 7, 0.47, 0.32, 0.57)
    bud(wood, 5, -1, 3, 1.5, 1.7, 3, "Tail", -4)
elif k == 12:
    flare(wood, 0, 0, 2.8, 6, 6, 3.9, n=48)
    flare(cream, 0, 0, 6, 5.7, 5.7, 1.76, n=48)
    for i in range(10):
        bud(
            pink if i % 2 else blue,
            3.5 * cos(tau * i / 10),
            3.5 * sin(tau * i / 10),
            7.2,
            1.1,
            1.1,
            2.5,
            "Berry",
        )
    for i in range(3):
        bud(mint, 0, i - 1, 7.45, 1, 0.52, 3, "Leaf", i - 1)
elif k == 13:
    for i in range(6):
        flare(
            (gold, blue, ink)[i % 3],
            0,
            0,
            2.8 + i,
            6 - i * 0.38,
            6 - i * 0.38,
            1.2,
            n=32,
        )
    loft(
        "Prism",
        ice,
        [(0, 0, z, a, a) for z, a in [(8, 0.1), (10, 3), (11, 2.7), (13, 0.1)]],
        8,
        0,
        0,
    )
for i in range(24):
    x, y, z = random.uniform(-6, 6), random.uniform(-6, 6), random.uniform(4, 11)
    a = random.uniform(0.044, 0.16)
    bud(ice if k in (1, 6, 9, 10) else lit, x, y, z, a, a, 2 * a, "Mote")
# Freeze subdivision before UV projection and retain the named motion groups.
bpy.ops.object.select_all(action="DESELECT")
ctx = bpy.context
for ob in list(root.children_recursive):
    if ob.type not in ("MESH", "CURVE"):
        continue
    ctx.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob.select_set(False)
    if "ResinShell" in ob.name:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        assert all(e.is_manifold for e in bm.edges) and all(
            len(f.verts) == 4 for f in bm.faces
        )
        bm.free()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(island_margin=0.002)
bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.export_scene.gltf(
    filepath="/home/user/key.glb",
    export_format="GLB",
    export_apply=True,
    export_draco_mesh_compression_enable=True,
)
bpy.ops.mesh.primitive_plane_add(size=1)
ctx.object.data.materials.append(mat("Velvet", (0.011, 0.026, 0.031), 0.32, 0.21))
target = V((0, 0, 0.007))
bpy.ops.object.camera_add()
cam = ctx.object
scene.camera = cam
cam.data.lens = 85
cam.data.clip_start = 0.001
cam.location = target + V((0.028, -0.062, 0.047)) * (1.8 if k == 0 else 1.21)
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.world = bpy.data.worlds.new("Marine")
scene.world.color = (0.08, 0.12, 0.16)
for idx, (pos, power, size, col) in enumerate(
    [
        ((-0.05, -0.054, 0.09), 0.16, 0.046, (1, 0.86, 0.68)),
        ((0.03, 0.064, 0.05), 0.29, 0.041, (0.42, 0.91, 1)),
        ((0.072, -0.023, 0.04), 0.065, 0.026, (1, 0.57, 0.29)),
    ]
):
    r.add_area_light("Strip" + str(idx), pos, target, power, size, col)
scene.view_settings.exposure = -0.54
if "--indirect" in sys.argv:
    # Only secondary returns: primary transmission stays live in WebGL.
    assert k == 1
    indirect = {}
    for ob in root.children_recursive:
        if ob.type != 'MESH' or ob.name in ('ResinShell', 'Stone_Base'):
            continue
        for slot in ob.material_slots:
            src = slot.material
            if not src:
                continue
            if src not in indirect:
                mat = src.copy()
                mat.use_nodes = True
                tree = mat.node_tree
                out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
                original = out.inputs[0].links[0].from_socket
                mix = tree.nodes.new('ShaderNodeMixShader')
                clear = tree.nodes.new('ShaderNodeBsdfTransparent')
                path = tree.nodes.new('ShaderNodeLightPath')
                depth = tree.nodes.new('ShaderNodeMath')
                depth.operation = 'MAXIMUM'
                tree.links.new(path.outputs['Glossy Depth'], depth.inputs[0])
                tree.links.new(path.outputs['Diffuse Depth'], depth.inputs[1])
                tree.links.new(depth.outputs[0], mix.inputs[0])
                tree.links.new(clear.outputs[0], mix.inputs[1])
                tree.links.new(original, mix.inputs[2])
                tree.links.new(mix.outputs[0], out.inputs[0])
                indirect[src] = mat
            slot.material = indirect[src]
    scene.cycles.transparent_max_bounces = 64
    scene.render.resolution_percentage = 50
    scene.cycles.samples = 32
    bpy.ops.wm.save_as_mainfile(filepath='/home/user/indirect.blend')
    for i in range(64):
        root.rotation_euler.z = tau * i / 64
        scene.render.filepath = f'/home/user/return{i:02}.png'
        bpy.ops.render.render(write_still=True)
    sys.exit(0)
if "--transfer" in sys.argv:
    # Fourfold symmetric Droplet blank. No actors in this directional light field.
    assert k == 1
    for ob in root.children_recursive:
        ob.hide_render = ob.name not in ('ResinShell', 'Stone_Base')
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 96
    scene.render.filter_size = 0.85
    bpy.ops.wm.save_as_mainfile(filepath='/home/user/optical.blend')
    for i in range(16):
        root.rotation_euler.z = tau * i / 64
        scene.render.filepath = f'/home/user/field{i:02}.png'
        bpy.ops.render.render(write_still=True)
    sys.exit(0)
if "--orbit" in sys.argv:
    scene.render.resolution_percentage = 60
    scene.cycles.samples = 32
    for i in range(24):
        root.rotation_euler.z = tau * i / 24
        scene.render.filepath = f"/home/user/view{i:02}.png"
        bpy.ops.render.render(write_still=True)
    bpy.ops.wm.quit_blender()
    sys.exit(0)
scene.render.filepath = "/home/user/key.png"
bpy.ops.render.render(write_still=True)
if bpy.app.version >= (5, 0, 0):
    from bake_interior import bake
    bake(root, scene)
    sys.exit(0)
# Legacy 4.x screen-space material passes for the distant tray.
for ob in root.children_recursive:
    if "ResinShell" in ob.name:
        ob.hide_render = True
layer = ctx.view_layer
layer.use_pass_normal = True
layer.use_pass_z = True
layer.use_pass_diffuse_color = True
layer.use_pass_emit = True
layer.use_pass_glossy_direct = True
rough = layer.aovs.add()
rough.name = "Rough"
rough.type = "VALUE"
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    bs = m.node_tree.nodes.get("Principled BSDF")
    if bs:
        a = m.node_tree.nodes.new("ShaderNodeOutputAOV")
        a.aov_name = "Rough"
        a.inputs["Value"].default_value = bs.inputs["Roughness"].default_value
scene.use_nodes = True
tree = scene.node_tree
tree.nodes.clear()
src = tree.nodes.new("CompositorNodeRLayers")
scene.render.resolution_percentage = 40
scene.cycles.samples = 12
scene.view_settings.view_transform = "Raw"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0
for channel in ("Normal", "Depth", "DiffCol", "Emit", "GlossDir", "Rough"):
    out = tree.nodes.new("CompositorNodeOutputFile")
    out.base_path = "/home/user"
    out.file_slots[0].path = channel
    sock = src.outputs[channel]
    if channel in ("Normal", "Depth"):
        op = tree.nodes.new(
            "CompositorNodeNormalize" if channel == "Depth" else "CompositorNodeMixRGB"
        )
        if channel == "Normal":
            op.inputs[0].default_value = 0.5
            op.inputs[2].default_value = (1, 1, 1, 1)
        tree.links.new(sock, op.inputs[0 if channel == "Depth" else 1])
        sock = op.outputs[0]
    tree.links.new(sock, out.inputs[0])
bpy.ops.render.render()
