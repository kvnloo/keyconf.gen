"""Cycles light transport on the exported UV set; join only after GLB export."""
import bpy


def bake(root, scene):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in root.children_recursive:
        if obj.type != 'MESH':
            continue
        if 'ResinShell' in obj.name:
            obj.cycles.is_caustics_caster = True
            continue
        assert obj.data.uv_layers.active
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    receiver = bpy.context.object
    receiver.cycles.is_caustics_receiver = True
    for lamp in bpy.data.lights:
        lamp.cycles.is_caustics_light = True
    mats = set(receiver.data.materials)
    targets = {}
    for mat in mats:
        tree = mat.node_tree
        targets[mat] = tree.nodes.new('ShaderNodeTexImage')
        tree.nodes.active = targets[mat]
    # Object normals survive the joined bake; tangent space on the same mesh is flat.
    scene.render.bake.normal_space = 'OBJECT'
    scene.render.bake.margin = 2
    scene.render.bake.margin_type = 'EXTEND'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    for kind in ['COMBINED', 'NORMAL', 'ROUGHNESS', 'DIFFUSE', 'EMIT', 'HEIGHT']:
        image = bpy.data.images.new(kind, width=1024, height=1024, alpha=False)
        if kind in ('NORMAL', 'ROUGHNESS', 'HEIGHT'):
            image.colorspace_settings.name = 'Non-Color'
        for mat, node in targets.items():
            node.image = image
            if kind == 'HEIGHT':
                tree = mat.node_tree
                pos = tree.nodes.new('ShaderNodeNewGeometry')
                xyz = tree.nodes.new('ShaderNodeSeparateXYZ')
                depth = tree.nodes.new('ShaderNodeMath')
                depth.operation = 'MULTIPLY_ADD'
                depth.inputs[1].default_value = -60
                depth.inputs[2].default_value = 1
                em = tree.nodes.new('ShaderNodeEmission')
                tree.links.new(pos.outputs['Position'], xyz.inputs[0])
                tree.links.new(xyz.outputs['Z'], depth.inputs[0])
                tree.links.new(depth.outputs[0], em.inputs[0])
                tree.links.new(em.outputs[0], tree.get_output_node('ALL').inputs[0])
                tree.nodes.active = node
        scene.cycles.samples = 24 if kind == 'COMBINED' else 1
        options = {'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {}
        assert 'FINISHED' in bpy.ops.object.bake(type='EMIT' if kind == 'HEIGHT' else kind, **options)
        image.filepath_raw = '/home/user/' + kind + '.png'
        image.file_format = 'PNG'
        image.save()
        print('BAKED', kind)
