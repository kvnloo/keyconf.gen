"""Optical blanks for the configurator. Estimated row-neutral studies, not tooling data."""
import sys
from pathlib import Path
import bpy, bmesh
sys.path.insert(0, str(Path(__file__).parent))
import render_round0_jellykeys as r

assert bpy.app.version[0] == 5
r.clear_scene()
ctx = bpy.context
material = bpy.data.materials.new('Optical blank')
for profile in ['Droplet', 'SA', 'Cherry', 'OEM', 'Cubic']:
    for width in [1, 1.25, 1.5, 1.75, 2, 2.25, 2.75, 6.25]:
        ob = r.build_keycap_shell(f'{profile}_{width:g}', width, profile, material, None)
        ctx.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.modifier_apply(modifier='Subsurf')
        # Compensate Catmull-Clark shrinkage at the shoulder, not in WebGL.
        sx = (width * r.PITCH - 0.00105) / ob.dimensions.x
        sy = 0.018 / ob.dimensions.y
        dz = 0.0028 - min(v.co.z for v in ob.data.vertices)
        for vertex in ob.data.vertices:
            vertex.co.x *= sx
            vertex.co.y *= sy
            vertex.co.z += dz
        ob.data.update()
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        assert all(e.is_manifold for e in bm.edges)
        assert all(len(f.verts) == 4 for f in bm.faces) and bm.calc_volume(signed=True) > 0
        bm.free()
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(island_margin=0.008)
        bpy.ops.object.mode_set(mode='OBJECT')
        ob.select_set(False)
assert len(ctx.scene.objects) == 40
bpy.ops.export_scene.gltf(filepath='/home/user/crowns.glb', export_format='GLB', export_draco_mesh_compression_enable=True, export_draco_position_quantization=15)
