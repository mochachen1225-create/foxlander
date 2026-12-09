"""
Blender Headless Pure-Commercial Baker & GLB Exporter
-----------------------------------------------------
Takes a high-res vertex-colored .ply mesh from TRELLIS (MIT), decimates it to game-ready
low-poly, auto-unwraps UVs, bakes vertex colors to an image texture via Cycles EMIT, and
exports a clean matte .glb for Three.js (Fox Lander).

Invoked by run_batch_3d.py:
  blender --background --python blender_bake_glb.py -- <in_ply> <out_glb> <decimate_ratio> <tex_size>
"""

import os
import sys
import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
in_ply = os.path.abspath(argv[0])
out_glb = os.path.abspath(argv[1])
decimate_ratio = float(argv[2])
tex_size = int(argv[3])

os.makedirs(os.path.dirname(out_glb), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
if hasattr(bpy.ops.wm, "ply_import"):
    bpy.ops.wm.ply_import(filepath=in_ply)
else:
    bpy.ops.import_mesh.ply(filepath=in_ply)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError(f"No mesh found in {in_ply}")

hi_obj = meshes[0]
hi_obj.name = "HighRes"

color_attr_name = None
if hasattr(hi_obj.data, "color_attributes") and len(hi_obj.data.color_attributes) > 0:
    color_attr_name = hi_obj.data.color_attributes[0].name
elif hasattr(hi_obj.data, "vertex_colors") and len(hi_obj.data.vertex_colors) > 0:
    color_attr_name = hi_obj.data.vertex_colors[0].name

if not color_attr_name:
    raise RuntimeError(f"PLY has no vertex color attribute ({in_ply}); baking would produce a black texture.")
print(f"[INFO] Baking from vertex color attribute: {color_attr_name}")

# Ensure outward-facing normals on HighRes so Cycles Selected-to-Active rays never miss
bpy.ops.object.select_all(action="DESELECT")
hi_obj.select_set(True)
bpy.context.view_layer.objects.active = hi_obj
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode="OBJECT")

hi_mat = bpy.data.materials.new("HiMat")
hi_mat.use_nodes = True
nt = hi_mat.node_tree
nt.nodes.clear()
out_node = nt.nodes.new("ShaderNodeOutputMaterial")
emit_node = nt.nodes.new("ShaderNodeEmission")
vcol_node = nt.nodes.new("ShaderNodeVertexColor")
vcol_node.layer_name = color_attr_name
nt.links.new(vcol_node.outputs["Color"], emit_node.inputs["Color"])
nt.links.new(emit_node.outputs["Emission"], out_node.inputs["Surface"])
hi_obj.data.materials.clear()
hi_obj.data.materials.append(hi_mat)

lo_obj = hi_obj.copy()
lo_obj.data = hi_obj.data.copy()
lo_obj.name = "LowRes"
bpy.context.collection.objects.link(lo_obj)

bpy.ops.object.select_all(action="DESELECT")
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
if 0.01 < decimate_ratio < 0.99:
    mod = lo_obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = decimate_ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
bpy.ops.object.mode_set(mode="OBJECT")

bake_img = bpy.data.images.new("BakedColor", width=tex_size, height=tex_size, alpha=False)
lo_mat = bpy.data.materials.new("FoxLanderMat")
lo_mat.use_nodes = True
lnt = lo_mat.node_tree
bsdf = lnt.nodes.get("Principled BSDF")
if bsdf is not None:
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = 0.88
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0.0
tex_node = lnt.nodes.new("ShaderNodeTexImage")
tex_node.image = bake_img
if bsdf is not None:
    lnt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
lnt.nodes.active = tex_node
lo_obj.data.materials.clear()
lo_obj.data.materials.append(lo_mat)

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.02
scene.render.bake.max_ray_distance = 0.05
scene.render.bake.margin = 8

bpy.ops.object.select_all(action="DESELECT")
hi_obj.select_set(True)
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
bpy.ops.object.bake(type="EMIT")

bake_img.pack()
bpy.ops.object.select_all(action="DESELECT")
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format="GLB",
    use_selection=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
)
print(f"[OK] Blender baked & exported: {out_glb} (faces: {len(lo_obj.data.polygons)}, tex: {tex_size}px)")
