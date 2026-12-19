"""Photorealistic Jelly Key Round-0 Lookdev & Sculpted Hero Builder (Blender 4.0+/4.3+/5.x).

Follows GPT-6.3 Astra's optical resin specification:
- Real millimeter scale (1 BU = 1 m, 1u pitch = 19.05 mm)
- Closed manifold dielectric resin domes (IOR 1.54, Beer-Lambert Volume Absorption)
- Sculpted miniature hero dioramas (Zen Pond Koi, Dragons of Eden, Retro TV CRT)
- Matched 85mm f/8 macro studio framing across 3 Round-0 themes (A, B, C)
- Exports clean .glb meshes + AgX Cycles OIDN PNG plates
"""
from __future__ import annotations

import math
import os
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

OUT_DIR = Path(os.environ.get("JELLY_OUT_DIR", "/tmp/jelly_round0"))
OUT_DIR.mkdir(parents=True, exist_ok=True)
SAMPLES = int(os.environ.get("JELLY_SAMPLES", "96"))
RES_X = int(os.environ.get("JELLY_RES_X", "1280"))
RES_Y = int(os.environ.get("JELLY_RES_Y", "720"))

MM = 0.001
PITCH = 19.05 * MM


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def make_principled(
    name: str,
    color=(0.8, 0.8, 0.8),
    roughness: float = 0.35,
    metallic: float = 0.0,
    emission=None,
    emission_strength: float = 0.0,
    coat: float = 0.0,
    subsurface: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if subsurface > 0 and "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = subsurface
    if emission is not None and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_optical_resin(
    name: str,
    transmittance_rgb=(0.72, 0.91, 0.96),
    ref_depth_mm: float = 8.0,
    roughness: float = 0.028,
    coat: float = 0.08,
    ior: float = 1.54,
) -> bpy.types.Material:
    """Astra Beer-Lambert dielectric resin (IOR 1.54 + Volume Absorption)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    out = nodes["Material Output"]
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 1.0
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 1.0
    bsdf.inputs["IOR"].default_value = ior
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.5
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.018
        bsdf.inputs["Coat IOR"].default_value = 1.46

    # Beer-Lambert sigma_a = -ln(T_ref) / d_ref
    d_m = max(ref_depth_mm, 1.0) * MM
    sigma = [-math.log(max(t, 0.02)) / d_m for t in transmittance_rgb]
    density = max(sigma)
    vol_color = tuple(max(0.0, min(1.0, 1.0 - s / max(density, 1e-5))) for s in sigma)

    vol = nodes.new("ShaderNodeVolumeAbsorption")
    vol.inputs["Color"].default_value = (*vol_color, 1.0)
    vol.inputs["Density"].default_value = density
    links.new(vol.outputs["Volume"], out.inputs["Volume"])
    return mat


def rounded_rect_ring(w: float, d: float, r: float, z: float, segs_per_corner: int = 8) -> list[tuple[float, float, float]]:
    r = min(r, w * 0.45, d * 0.45)
    pts = []
    corners = [
        (w / 2 - r, d / 2 - r, 0.0),
        (-w / 2 + r, d / 2 - r, 90.0),
        (-w / 2 + r, -d / 2 + r, 180.0),
        (w / 2 - r, -d / 2 + r, 270.0),
    ]
    for cx, cy, start in corners:
        for i in range(segs_per_corner):
            a = math.radians(start + (90.0 * i) / segs_per_corner)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return pts


def build_keycap_shell(
    name: str,
    width_u: float,
    profile: str,
    resin_mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Closed manifold sculpted optical-resin dome (Droplet / SA / Cherry)."""
    w0 = PITCH * width_u - 1.05 * MM
    d0 = 18.00 * MM
    specs = {
        "Droplet": dict(h=15.5 * MM, inset=2.0 * MM, dish=-1.1 * MM, r=3.2 * MM),
        "SA": dict(h=16.0 * MM, inset=2.7 * MM, dish=1.05 * MM, r=1.8 * MM),
        "Cherry": dict(h=10.5 * MM, inset=2.1 * MM, dish=0.65 * MM, r=1.4 * MM),
        "OEM": dict(h=12.7 * MM, inset=2.35 * MM, dish=0.85 * MM, r=1.65 * MM),
        "Cubic": dict(h=14 * MM, inset=1.25 * MM, dish=0.38 * MM, r=1.15 * MM),
    }
    sp = specs.get(profile, specs["Droplet"])
    h = sp["h"]
    inset = sp["inset"]
    r0 = sp["r"]

    # Loft rings from z=2.8mm (top of wooden/stone base) up to dome top
    z_base = 2.8 * MM
    levels = [
        (0.00, 0.00, r0 * 0.80, z_base),
        (0.06, 0.03, r0 * 0.85, z_base + (h - z_base) * 0.08),
        (0.28, 0.20, r0 * 0.92, z_base + (h - z_base) * 0.35),
        (0.62, 0.55, r0 * 1.00, z_base + (h - z_base) * 0.72),
        (0.86, 0.86, r0 * 1.05, z_base + (h - z_base) * 0.93),
        (0.95, 0.96, r0 * 1.00, h - 0.15 * MM),
        (1.00, 1.00, r0 * 0.80, h if sp["dish"] < 0 else h - sp["dish"] * 0.35),
    ]
    rings = []
    for t_w, t_d, rad, z in levels:
        cw = w0 - 2.0 * inset * t_w
        cd = d0 - 2.0 * inset * t_d
        rings.append(rounded_rect_ring(cw, cd, rad, z, segs_per_corner=8))

    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(bm_rings[0])
    for j in range(len(bm_rings) - 1):
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new((bm_rings[j][k], bm_rings[j][k1], bm_rings[j + 1][k1], bm_rings[j + 1][k]))

    # Smooth quad-filled top cap (NO triangle-fan pinch under Subsurf!)
    top_center_z = h + 1.05 * MM if sp["dish"] < 0 else h - sp["dish"]
    # Add two concentric smooth inner rings before grid-fill so reflection stays glass-smooth
    inner_rings = []
    for frac, zf in ((0.62, 0.65), (0.28, 0.92)):
        cw = (w0 - 2.0 * inset) * frac
        cd = (d0 - 2.0 * inset) * frac
        rz = levels[-1][3] + (top_center_z - levels[-1][3]) * zf
        pts = rounded_rect_ring(cw, cd, max(0.3 * MM, r0 * 0.5 * frac), rz, segs_per_corner=8)
        inner_rings.append([bm.verts.new(p) for p in pts])
    prev = bm_rings[-1]
    for nxt in inner_rings:
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new((prev[k], prev[k1], nxt[k1], nxt[k]))
        prev = nxt
    bm.faces.new(prev)

    # Close bottom of resin volume cleanly (manifold dielectric!)
    bm.faces.new(list(reversed(bm_rings[0])))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(resin_mat)
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    set_smooth(obj)
    return obj


def build_keycap_base(
    name: str,
    width_u: float,
    base_mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    """Sculpted wood/slate/obsidian artisan base plinth with chamfered walls."""
    w0 = PITCH * width_u - 1.05 * MM
    d0 = 18.00 * MM
    rings = [
        rounded_rect_ring(w0, d0, 1.5 * MM, 0.0, 8),
        rounded_rect_ring(w0, d0, 1.5 * MM, 2.55 * MM, 8),
        rounded_rect_ring(w0 - 0.5 * MM, d0 - 0.5 * MM, 1.3 * MM, 2.85 * MM, 8),
    ]
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(bm_rings[0])
    for j in range(len(bm_rings) - 1):
        for k in range(n):
            k1 = (k + 1) % n
            bm.faces.new((bm_rings[j][k], bm_rings[j][k1], bm_rings[j + 1][k1], bm_rings[j + 1][k]))
    v_top = bm.verts.new((0.0, 0.0, 2.85 * MM))
    v_bot = bm.verts.new((0.0, 0.0, 0.0))
    for k in range(n):
        bm.faces.new((bm_rings[-1][k], bm_rings[-1][(k + 1) % n], v_top))
        bm.faces.new((bm_rings[0][(k + 1) % n], bm_rings[0][k], v_bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(base_mat)
    set_smooth(obj)
    return obj


def add_sculpted_koi(
    name: str,
    parent: bpy.types.Object,
    center: Vector,
    yaw: float,
    length: float,
    curve_amp: float,
    body_mat: bpy.types.Material,
    fin_mat: bpy.types.Material,
) -> bpy.types.Object:
    """Organic lofted koi body + sweeping pectoral, dorsal, and bifurcated caudal fins."""
    bm = bmesh.new()
    segs = 18
    rad_segs = 12
    rings = []
    for i in range(segs + 1):
        t = i / segs  # 0=nose, 1=tail base
        # Authentic koi fusiform girth profile
        if t < 0.25:
            profile = math.sin((t / 0.25) * math.pi * 0.5)
        else:
            profile = math.pow(max(0.04, 1.0 - ((t - 0.25) / 0.75)), 1.25)
        rx = length * 0.145 * profile
        rz = length * 0.165 * profile
        x = (0.5 - t) * length
        y_off = math.sin(t * math.pi * 1.45) * curve_amp * length
        z_off = math.sin(t * math.pi) * 0.04 * length
        ring = []
        for j in range(rad_segs):
            a = 2.0 * math.pi * j / rad_segs
            ring.append(bm.verts.new((x, y_off + rx * math.cos(a), z_off + rz * math.sin(a))))
        rings.append(ring)

    for i in range(segs):
        for j in range(rad_segs):
            j1 = (j + 1) % rad_segs
            bm.faces.new((rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]))

    # Cap nose and tail
    vn = bm.verts.new((0.5 * length + 0.02 * length, 0.0, 0.0))
    vt = bm.verts.new((-0.5 * length - 0.01 * length, math.sin(1.45 * math.pi) * curve_amp * length, 0.0))
    for j in range(rad_segs):
        j1 = (j + 1) % rad_segs
        bm.faces.new((rings[0][j1], rings[0][j], vn))
        bm.faces.new((rings[-1][j], rings[-1][j1], vt))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()

    koi = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(koi)
    koi.parent = parent
    koi.location = center
    koi.rotation_euler = Euler((0.0, 0.0, yaw), "XYZ")
    koi.data.materials.append(body_mat)
    set_smooth(koi)

    # Flowing caudal tail fin + dual pectoral fins
    bmf = bmesh.new()
    tail_x = -0.5 * length
    tail_y = math.sin(1.45 * math.pi) * curve_amp * length
    # Forked flowing tail ribbons
    for sign in (-1.0, 1.0):
        v0 = bmf.verts.new((tail_x, tail_y, 0.0))
        v1 = bmf.verts.new((tail_x - 0.24 * length, tail_y + sign * 0.14 * length, sign * 0.09 * length))
        v2 = bmf.verts.new((tail_x - 0.34 * length, tail_y + sign * 0.22 * length, sign * 0.15 * length))
        v3 = bmf.verts.new((tail_x - 0.17 * length, tail_y + sign * 0.05 * length, 0.0))
        bmf.faces.new((v0, v1, v2, v3))
    # Pectoral fins
    for sign in (-1.0, 1.0):
        px = 0.16 * length
        py = math.sin(0.34 * math.pi * 1.45) * curve_amp * length
        v0 = bmf.verts.new((px, py + sign * 0.10 * length, -0.04 * length))
        v1 = bmf.verts.new((px - 0.12 * length, py + sign * 0.28 * length, -0.07 * length))
        v2 = bmf.verts.new((px - 0.22 * length, py + sign * 0.21 * length, -0.05 * length))
        v3 = bmf.verts.new((px - 0.10 * length, py + sign * 0.09 * length, -0.03 * length))
        bmf.faces.new((v0, v1, v2, v3))

    bmesh.ops.recalc_face_normals(bmf, faces=bmf.faces)
    fmesh = bpy.data.meshes.new(name + "_fins")
    bmf.to_mesh(fmesh)
    bmf.free()
    fins = bpy.data.objects.new(name + "_fins", fmesh)
    bpy.context.collection.objects.link(fins)
    fins.parent = koi
    fins.data.materials.append(fin_mat)
    sol = fins.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.08 * MM
    set_smooth(fins)
    return koi


def add_lily_pad(parent: bpy.types.Object, loc: Vector, radius: float, yaw: float, mat: bpy.types.Material) -> None:
    bm = bmesh.new()
    segs = 20
    vc = bm.verts.new((0.0, 0.0, 0.0))
    ring = []
    # Leave a real botanical V-notch in the lily pad
    for i in range(segs):
        a = math.radians(16.0 + (328.0 * i) / (segs - 1))
        r = radius * (0.94 + 0.06 * math.sin(a * 5.0))
        ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), 0.12 * MM * math.sin(a * 2.0))))
    for i in range(segs - 1):
        bm.faces.new((vc, ring[i], ring[i + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("lily_pad")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("lily_pad", mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = Euler((0.0, 0.0, yaw), "XYZ")
    obj.data.materials.append(mat)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.18 * MM
    set_smooth(obj)


def add_river_rock(parent: bpy.types.Object, loc: Vector, scale: tuple[float, float, float], seed: int, mat: bpy.types.Material) -> None:
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    for v in bm.verts:
        n = (
            math.sin(v.co.x * 3.1 + seed) * math.cos(v.co.y * 2.7 - seed)
            + 0.45 * math.sin(v.co.z * 5.3 + seed * 1.7)
        )
        f = 1.0 + 0.18 * n + rng.uniform(-0.04, 0.04)
        v.co.x *= scale[0] * f
        v.co.y *= scale[1] * f
        v.co.z *= scale[2] * f
        if v.co.z < -scale[2] * 0.4:
            v.co.z = -scale[2] * 0.4
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"rock_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"rock_{seed}", mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.data.materials.append(mat)
    set_smooth(obj)


def add_micro_bubbles(parent: bpy.types.Object, width_u: float, count: int, seed: int, bubble_mat: bpy.types.Material) -> None:
    rng = random.Random(seed)
    w = (PITCH * width_u - 5.5 * MM) * 0.5
    d = 5.5 * MM
    bm = bmesh.new()
    for _ in range(count):
        r = rng.uniform(0.14, 0.38) * MM
        pos = Vector((rng.uniform(-w, w), rng.uniform(-d, d), rng.uniform(4.2, 11.8) * MM))
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        for v in ret["verts"]:
            v.co += pos
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"bubbles_{seed}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"bubbles_{seed}", mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(bubble_mat)
    set_smooth(obj)


def build_zen_pond_keycap(location: Vector, width_u: float = 2.25) -> bpy.types.Object:
    root = bpy.data.objects.new("JellyKey_ZenPond", None)
    bpy.context.collection.objects.link(root)
    root.location = location

    wood_mat = make_principled("ZP_WalnutBase", (0.14, 0.085, 0.052), roughness=0.42, coat=0.25)
    pond_floor = make_principled("ZP_PondBed", (0.045, 0.14, 0.15), roughness=0.72)
    slate_mat = make_principled("ZP_SlateRock", (0.12, 0.14, 0.13), roughness=0.68)
    sand_mat = make_principled("ZP_SandPebble", (0.58, 0.49, 0.36), roughness=0.75)
    moss_mat = make_principled("ZP_Moss", (0.10, 0.28, 0.13), roughness=0.82)
    lily_mat = make_principled("ZP_LilyPad", (0.13, 0.36, 0.16), roughness=0.38, subsurface=0.25)
    lotus_mat = make_principled("ZP_LotusPetal", (0.95, 0.48, 0.56), roughness=0.32, subsurface=0.4)
    koi_orange = make_principled("ZP_KoiVermilion", (0.94, 0.24, 0.06), roughness=0.24, coat=0.35, subsurface=0.25)
    koi_gold = make_principled("ZP_KoiYamabuki", (0.96, 0.72, 0.12), roughness=0.22, coat=0.35, subsurface=0.25)
    koi_ivory = make_principled("ZP_KoiShiro", (0.96, 0.94, 0.89), roughness=0.24, coat=0.35, subsurface=0.2)
    fin_mat = make_principled("ZP_KoiFin", (0.98, 0.82, 0.68), roughness=0.2, subsurface=0.5)
    bubble_mat = make_optical_resin("ZP_Bubble", (0.98, 0.99, 1.0), ref_depth_mm=2.0, roughness=0.01, coat=0.0, ior=1.05)
    resin_mat = make_optical_resin("ZP_OpticalResin", (0.70, 0.92, 0.96), ref_depth_mm=8.5, roughness=0.024, coat=0.09, ior=1.54)

    build_keycap_base("ZP_Base", width_u, wood_mat, root)

    # Recessed pond floor
    w_in = PITCH * width_u - 4.0 * MM
    d_in = 14.2 * MM
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=20, y_segments=12, size=0.5)
    for v in bm.verts:
        v.co.x *= w_in
        v.co.y *= d_in
        v.co.z = 3.05 * MM + 0.35 * MM * math.sin(v.co.x * 260.0) * math.cos(v.co.y * 240.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pmesh = bpy.data.meshes.new("ZP_BedMesh")
    bm.to_mesh(pmesh)
    bm.free()
    bed = bpy.data.objects.new("ZP_Bed", pmesh)
    bpy.context.collection.objects.link(bed)
    bed.parent = root
    bed.data.materials.append(pond_floor)
    set_smooth(bed)

    # Riverbed rocks + moss accents
    rock_specs = [
        ((-12.5 * MM, 3.2 * MM, 3.8 * MM), (3.8 * MM, 2.6 * MM, 2.2 * MM), 11, slate_mat),
        ((-9.0 * MM, -3.6 * MM, 3.5 * MM), (3.2 * MM, 2.2 * MM, 1.8 * MM), 12, slate_mat),
        ((11.5 * MM, -2.5 * MM, 4.0 * MM), (4.2 * MM, 2.8 * MM, 2.6 * MM), 13, slate_mat),
        ((8.2 * MM, 3.8 * MM, 3.4 * MM), (2.7 * MM, 2.0 * MM, 1.5 * MM), 14, sand_mat),
        ((-2.0 * MM, 4.1 * MM, 3.3 * MM), (2.2 * MM, 1.6 * MM, 1.2 * MM), 15, sand_mat),
        ((-11.8 * MM, 2.8 * MM, 5.2 * MM), (1.7 * MM, 1.3 * MM, 0.7 * MM), 16, moss_mat),
        ((10.8 * MM, -2.1 * MM, 5.8 * MM), (1.8 * MM, 1.4 * MM, 0.8 * MM), 17, moss_mat),
    ]
    for loc, sc, sd, mt in rock_specs:
        add_river_rock(root, Vector(loc), sc, sd, mt)

    # Sculpted koi trio swimming in an S-curve around the pond
    add_sculpted_koi("Koi_Kohaku", root, Vector((-3.5 * MM, 0.8 * MM, 8.6 * MM)), 0.35, 11.2 * MM, 0.14, koi_orange, fin_mat)
    add_sculpted_koi("Koi_Yamabuki", root, Vector((4.8 * MM, -1.2 * MM, 7.2 * MM)), -2.65, 9.6 * MM, -0.13, koi_gold, fin_mat)
    add_sculpted_koi("Koi_Shiro", root, Vector((1.2 * MM, 2.6 * MM, 10.1 * MM)), -0.55, 7.8 * MM, 0.12, koi_ivory, fin_mat)

    # Lily pads + floating sculpted lotus blossom
    add_lily_pad(root, Vector((-10.5 * MM, -1.5 * MM, 10.6 * MM)), 2.5 * MM, 0.7, lily_mat)
    add_lily_pad(root, Vector((9.5 * MM, 2.4 * MM, 10.9 * MM)), 2.2 * MM, 2.5, lily_mat)
    add_lily_pad(root, Vector((-6.2 * MM, -3.5 * MM, 9.8 * MM)), 1.7 * MM, 4.1, lily_mat)
    # Multi-petal lotus flower
    for ring_i, (n_petals, tilt, rad) in enumerate([(8, 0.55, 1.7 * MM), (6, 0.95, 1.15 * MM)]):
        for p in range(n_petals):
            a = (2.0 * math.pi * p) / n_petals + ring_i * 0.35
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
            for v in bm.verts:
                v.co.x *= 0.55 * MM
                v.co.y *= 1.35 * MM
                v.co.z *= 0.22 * MM
            pm = bpy.data.meshes.new(f"lotus_{ring_i}_{p}")
            bm.to_mesh(pm)
            bm.free()
            po = bpy.data.objects.new(f"lotus_{ring_i}_{p}", pm)
            bpy.context.collection.objects.link(po)
            po.parent = root
            po.location = Vector((-10.4 * MM + rad * 0.45 * math.cos(a), -1.4 * MM + rad * 0.45 * math.sin(a), 11.15 * MM + ring_i * 0.35 * MM))
            po.rotation_euler = Euler((tilt, 0.0, a - math.pi / 2), "XYZ")
            po.data.materials.append(lotus_mat)
            set_smooth(po)

    add_micro_bubbles(root, width_u, 22, 101, bubble_mat)
    build_keycap_shell("ZP_ResinShell", width_u, "Droplet", resin_mat, root)
    return root


def build_dragons_of_eden_keycap(location: Vector, width_u: float = 1.0) -> bpy.types.Object:
    """Dragons of Eden: coiled horned serpentine dragon + glowing rune rock inside emerald-amber resin."""
    root = bpy.data.objects.new("JellyKey_DragonsOfEden", None)
    bpy.context.collection.objects.link(root)
    root.location = location

    base_mat = make_principled("DE_ObsidianBase", (0.04, 0.045, 0.05), roughness=0.32, metallic=0.15, coat=0.3)
    rock_mat = make_principled("DE_Basalt", (0.09, 0.085, 0.095), roughness=0.74)
    dragon_mat = make_principled("DE_JadeScale", (0.14, 0.62, 0.48), roughness=0.22, metallic=0.35, coat=0.45)
    horn_mat = make_principled("DE_GoldHorn", (0.92, 0.70, 0.24), roughness=0.20, metallic=0.88)
    ember_mat = make_principled("DE_EmberRune", (1.0, 0.45, 0.08), roughness=0.15, emission=(1.0, 0.38, 0.06), emission_strength=6.5)
    resin_mat = make_optical_resin("DE_OpticalResin", (0.76, 0.94, 0.80), ref_depth_mm=9.0, roughness=0.025, coat=0.09, ior=1.54)

    build_keycap_base("DE_Base", width_u, base_mat, root)
    add_river_rock(root, Vector((0.0, 0.0, 4.3 * MM)), (4.5 * MM, 4.2 * MM, 2.2 * MM), 301, rock_mat)

    # Coiled helical dragon body lofted around the basalt spire
    bm = bmesh.new()
    segs = 44
    rsegs = 10
    rings = []
    for i in range(segs + 1):
        t = i / segs
        ang = t * math.pi * 2.55 - 0.5
        rad = (4.6 - 1.6 * t) * MM
        z = (4.4 + 6.8 * t) * MM
        girth = (0.45 + 1.15 * math.sin(t * math.pi * 0.88)) * MM
        if t > 0.88:
            girth *= 1.35  # sculpted dragon head swell
        cx = rad * math.cos(ang)
        cy = rad * math.sin(ang)
        tangent = Vector((-math.sin(ang), math.cos(ang), 0.25)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        side = tangent.cross(up).normalized()
        up2 = side.cross(tangent).normalized()
        ring = []
        for j in range(rsegs):
            a = 2.0 * math.pi * j / rsegs
            spike = 1.32 if j == 2 and i % 2 == 0 else 1.0
            pt = Vector((cx, cy, z)) + side * (math.cos(a) * girth) + up2 * (math.sin(a) * girth * spike)
            ring.append(bm.verts.new(pt))
        rings.append(ring)
    for i in range(segs):
        for j in range(rsegs):
            j1 = (j + 1) % rsegs
            bm.faces.new((rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    dmesh = bpy.data.meshes.new("DE_DragonBody")
    bm.to_mesh(dmesh)
    bm.free()
    dragon = bpy.data.objects.new("DE_DragonBody", dmesh)
    bpy.context.collection.objects.link(dragon)
    dragon.parent = root
    dragon.data.materials.append(dragon_mat)
    set_smooth(dragon)

    # Golden horns & glowing ember orbs suspended around dragon head
    rng = random.Random(42)
    for sign in (-1.0, 1.0):
        bmh = bmesh.new()
        bmesh.ops.create_cone(bmh, cap_ends=True, segments=8, radius1=0.28 * MM, radius2=0.04 * MM, depth=2.1 * MM)
        hm = bpy.data.meshes.new(f"DE_Horn_{sign}")
        bmh.to_mesh(hm)
        bmh.free()
        ho = bpy.data.objects.new(f"DE_Horn_{sign}", hm)
        bpy.context.collection.objects.link(ho)
        ho.parent = root
        ho.location = Vector((-1.9 * MM + sign * 0.65 * MM, -1.6 * MM, 11.7 * MM))
        ho.rotation_euler = Euler((0.45, sign * 0.5, 0.2), "XYZ")
        ho.data.materials.append(horn_mat)
        set_smooth(ho)

    bme = bmesh.new()
    for _ in range(18):
        p = Vector((rng.uniform(-4.5, 4.5) * MM, rng.uniform(-4.5, 4.5) * MM, rng.uniform(5.0, 12.2) * MM))
        ret = bmesh.ops.create_icosphere(bme, subdivisions=2, radius=rng.uniform(0.18, 0.36) * MM)
        for v in ret["verts"]:
            v.co += p
    em = bpy.data.meshes.new("DE_Embers")
    bme.to_mesh(em)
    bme.free()
    eo = bpy.data.objects.new("DE_Embers", em)
    bpy.context.collection.objects.link(eo)
    eo.parent = root
    eo.data.materials.append(ember_mat)
    set_smooth(eo)

    build_keycap_shell("DE_ResinShell", width_u, "SA", resin_mat, root)
    return root


def build_retro_tv_keycap(location: Vector, width_u: float = 1.0) -> bpy.types.Object:
    """Retro TV — Second Signal: miniature vintage CRT TV with glowing diorama screen inside resin."""
    root = bpy.data.objects.new("JellyKey_RetroTV", None)
    bpy.context.collection.objects.link(root)
    root.location = location

    base_mat = make_principled("TV_WalnutBase", (0.19, 0.11, 0.06), roughness=0.45, coat=0.2)
    casing_mat = make_principled("TV_BakeliteCream", (0.76, 0.68, 0.54), roughness=0.32, coat=0.25)
    bezel_mat = make_principled("TV_DarkBezel", (0.06, 0.07, 0.08), roughness=0.35)
    brass_mat = make_principled("TV_BrassDial", (0.86, 0.68, 0.28), roughness=0.22, metallic=0.92)
    screen_mat = make_principled("TV_CRTPhosphor", (0.12, 0.72, 0.88), roughness=0.12, emission=(0.18, 0.82, 0.96), emission_strength=3.8)
    planet_mat = make_principled("TV_MiniSunset", (0.98, 0.44, 0.22), roughness=0.2, emission=(1.0, 0.42, 0.18), emission_strength=4.5)
    resin_mat = make_optical_resin("TV_OpticalResin", (0.92, 0.94, 0.96), ref_depth_mm=9.0, roughness=0.022, coat=0.10, ior=1.54)

    build_keycap_base("TV_Base", width_u, base_mat, root)

    def add_box(name, dims, loc, mat, bevel=0.35 * MM):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= dims[0]
            v.co.y *= dims[1]
            v.co.z *= dims[2]
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=3, affect="EDGES")
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = bpy.data.meshes.new(name)
        bm.to_mesh(m)
        bm.free()
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        o.parent = root
        o.location = Vector(loc)
        o.data.materials.append(mat)
        set_smooth(o)
        return o

    # Retro TV housing tilted slightly upward toward viewer
    tv_holder = bpy.data.objects.new("TV_Cabinet", None)
    bpy.context.collection.objects.link(tv_holder)
    tv_holder.parent = root
    tv_holder.location = Vector((0.0, 0.0, 7.2 * MM))
    tv_holder.rotation_euler = Euler((0.38, 0.0, 0.0), "XYZ")

    def add_tv_part(obj):
        obj.parent = tv_holder
        return obj

    add_tv_part(add_box("TV_Body", (11.2 * MM, 7.8 * MM, 8.2 * MM), (0, 0, 0), casing_mat, 0.9 * MM))
    add_tv_part(add_box("TV_Bezel", (7.6 * MM, 1.2 * MM, 6.2 * MM), (-1.1 * MM, -3.5 * MM, 0.1 * MM), bezel_mat, 0.4 * MM))
    add_tv_part(add_box("TV_Screen", (6.5 * MM, 0.8 * MM, 5.1 * MM), (-1.1 * MM, -3.8 * MM, 0.1 * MM), screen_mat, 0.25 * MM))

    # Glowing sunset disc on CRT screen
    bms = bmesh.new()
    bmesh.ops.create_uvsphere(bms, u_segments=16, v_segments=12, radius=1.25 * MM)
    for v in bms.verts:
        v.co.y *= 0.25
    sm = bpy.data.meshes.new("TV_Sun")
    bms.to_mesh(sm)
    bms.free()
    sun = bpy.data.objects.new("TV_Sun", sm)
    bpy.context.collection.objects.link(sun)
    sun.parent = tv_holder
    sun.location = Vector((-1.1 * MM, -4.15 * MM, 0.55 * MM))
    sun.data.materials.append(planet_mat)
    set_smooth(sun)

    # Two brass rotary tuning dials + bunny-ear antennas
    for idx, dz in enumerate((1.6 * MM, -0.4 * MM)):
        bmc = bmesh.new()
        bmesh.ops.create_cone(bmc, cap_ends=True, segments=16, radius1=0.72 * MM, radius2=0.68 * MM, depth=0.9 * MM)
        cm = bpy.data.meshes.new(f"TV_Dial_{idx}")
        bmc.to_mesh(cm)
        bmc.free()
        co = bpy.data.objects.new(f"TV_Dial_{idx}", cm)
        bpy.context.collection.objects.link(co)
        co.parent = tv_holder
        co.location = Vector((3.85 * MM, -3.9 * MM, dz))
        co.rotation_euler = Euler((math.pi / 2, 0.0, 0.0), "XYZ")
        co.data.materials.append(brass_mat)
        set_smooth(co)

    for sign in (-1.0, 1.0):
        bma = bmesh.new()
        bmesh.ops.create_cone(bma, cap_ends=True, segments=10, radius1=0.14 * MM, radius2=0.07 * MM, depth=3.0 * MM)
        am = bpy.data.meshes.new(f"TV_Ant_{sign}")
        bma.to_mesh(am)
        bma.free()
        ao = bpy.data.objects.new(f"TV_Ant_{sign}", am)
        bpy.context.collection.objects.link(ao)
        ao.parent = tv_holder
        ao.location = Vector((sign * 0.9 * MM, 0.4 * MM, 5.1 * MM))
        ao.rotation_euler = Euler((0.0, sign * 0.52, 0.0), "XYZ")
        ao.data.materials.append(brass_mat)
        set_smooth(ao)

    build_keycap_shell("TV_ResinShell", width_u, "SA", resin_mat, root)
    return root


def configure_render_engine(scene: bpy.types.Scene) -> None:
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = min(16, os.cpu_count() or 8)
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.cycles.max_bounces = 18
    scene.cycles.transmission_bounces = 12
    scene.cycles.glossy_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.volume_bounces = 2
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 8.0
    scene.render.resolution_x = RES_X
    scene.render.resolution_y = RES_Y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0


def add_area_light(name: str, loc: tuple[float, float, float], target: Vector, energy: float, size: float, color=(1, 1, 1)) -> None:
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    lobj.rotation_euler = (target - lobj.location).to_track_quat("-Z", "Y").to_euler()


def build_theme_scene(theme_id: str, export_glbs: bool = False) -> Path:
    clear_scene()
    scene = bpy.context.scene
    configure_render_engine(scene)

    # Assemble identical hero trio composition completely inside frame (Zen Pond 2.25u center, Dragons 1u left, Retro TV 1u right)
    zp = build_zen_pond_keycap(Vector((0.0, 0.0, 0.0)), width_u=2.25)
    de = build_dragons_of_eden_keycap(Vector((-34.0 * MM, 4.0 * MM, 0.0)), width_u=1.0)
    tv = build_retro_tv_keycap(Vector((34.0 * MM, 4.0 * MM, 0.0)), width_u=1.0)

    if export_glbs:
        glb_dir = OUT_DIR / "glb"
        glb_dir.mkdir(parents=True, exist_ok=True)
        for obj, fname in [(zp, "jelly-zen-pond-2.25u.glb"), (de, "jelly-dragons-of-eden-1u.glb"), (tv, "jelly-retro-tv-1u.glb")]:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            for child in obj.children_recursive:
                child.select_set(True)
            bpy.ops.export_scene.gltf(
                filepath=str(glb_dir / fname),
                export_format="GLB",
                use_selection=True,
                export_yup=True,
                export_apply=True,
                export_draco_mesh_compression_enable=True,
            )

    # Physically calibrated macro area lights (0.25-1.4W at 18-26cm — ZERO blowout!)
    # Oblique grazing strip lights sculpt resin edges without reflecting a white square on top faces.
    themes = {
        "theme_a_museum_glass": dict(
            floor=(0.24, 0.22, 0.195), floor_rough=0.52, floor_metal=0.0,
            world=(0.045, 0.044, 0.042), world_str=0.32,
            exposure=-0.35,
            lights=[
                ((-0.24, -0.06, 0.14), 1.35, 0.14, (1.0, 0.96, 0.90)),
                ((0.26, -0.04, 0.10), 0.72, 0.12, (0.90, 0.95, 1.0)),
                ((0.0, 0.24, 0.09), 1.10, 0.18, (1.0, 0.91, 0.76)),
            ],
        ),
        "theme_b_midnight_biolum": dict(
            floor=(0.014, 0.020, 0.024), floor_rough=0.26, floor_metal=0.18,
            world=(0.004, 0.010, 0.015), world_str=0.22,
            exposure=-0.25,
            lights=[
                ((-0.25, -0.04, 0.12), 0.95, 0.09, (0.36, 0.88, 1.0)),
                ((0.25, -0.05, 0.09), 0.78, 0.08, (1.0, 0.72, 0.34)),
                ((0.0, 0.23, 0.075), 1.25, 0.12, (0.28, 0.90, 0.85)),
            ],
        ),
        "theme_c_japanese_workshop": dict(
            floor=(0.085, 0.052, 0.030), floor_rough=0.42, floor_metal=0.0,
            world=(0.022, 0.018, 0.014), world_str=0.28,
            exposure=-0.30,
            lights=[
                ((-0.26, -0.05, 0.13), 1.45, 0.15, (1.0, 0.86, 0.64)),
                ((0.24, -0.03, 0.11), 0.55, 0.14, (0.78, 0.92, 0.84)),
                ((0.02, 0.25, 0.09), 0.95, 0.16, (1.0, 0.80, 0.52)),
            ],
        ),
    }
    cfg = themes[theme_id]
    scene.view_settings.exposure = cfg["exposure"]

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=4, y_segments=4, size=0.6)
    fmesh = bpy.data.meshes.new("StudioFloor")
    bm.to_mesh(fmesh)
    bm.free()
    floor = bpy.data.objects.new("StudioFloor", fmesh)
    bpy.context.collection.objects.link(floor)
    floor.data.materials.append(make_principled("FloorMat", cfg["floor"], roughness=cfg["floor_rough"], metallic=cfg["floor_metal"]))

    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*cfg["world"], 1.0)
    bg.inputs[1].default_value = cfg["world_str"]

    target = Vector((0.0, 0.002, 0.0085))
    for i, (loc, energy, size, col) in enumerate(cfg["lights"]):
        add_area_light(f"KeyLight_{i}", loc, target, energy, size, col)

    # Locked 85mm macro camera framing all 3 hero keycaps completely with crisp f/10 depth
    cam_pos = Vector((0.0, -0.205, 0.142))
    cam_data = bpy.data.cameras.new("Macro85mm")
    cam_data.lens = 85.0
    cam_data.sensor_width = 36.0
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = (cam_pos - target).length
    cam_data.dof.aperture_fstop = 10.0
    cam_obj = bpy.data.objects.new("Macro85mm", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    out_png = OUT_DIR / f"{theme_id}.png"
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    return out_png


def main() -> None:
    themes = ["theme_a_museum_glass", "theme_b_midnight_biolum", "theme_c_japanese_workshop"]
    only = os.environ.get("JELLY_THEME", "").strip()
    if only:
        themes = [only]
    for idx, t in enumerate(themes):
        png = build_theme_scene(t, export_glbs=(idx == 0))
        print(f"RENDERED: {png} ({png.stat().st_size} bytes)", flush=True)


if __name__ == "__main__":
    main()
