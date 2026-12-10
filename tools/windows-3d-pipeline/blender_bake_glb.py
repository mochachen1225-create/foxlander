"""
Blender Headless Pure-Commercial Baker & GLB Exporter (Anti-Black-Bake Edition)
-------------------------------------------------------------------------------
Takes a high-res vertex-colored .ply mesh from TRELLIS (MIT), fixes normals, decimates it
to game-ready low-poly, auto-unwraps UVs, bakes vertex colors to an image texture via
Cycles EMIT (with Standard color management + auto black-bake detection & self-bake
fallback), and exports a clean matte .glb for Three.js (Fox Lander).

Invoked by run_batch_3d.py / Colab notebook:
  blender --background --python blender_bake_glb.py -- <in_ply> <out_glb> <decimate_ratio> <tex_size>
"""

import os
import sys
import bpy


def ensure_outward_normals(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def build_vcolor_emit_material(name, color_attr_name, extra_target_img=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    emit_node = nt.nodes.new("ShaderNodeEmission")
    emit_node.inputs["Strength"].default_value = 1.0

    # ShaderNodeVertexColor reliably reads Blender 3.x/4.x Color Attributes in Cycles
    try:
        vc_node = nt.nodes.new("ShaderNodeVertexColor")
        vc_node.layer_name = color_attr_name or "Col"
        nt.links.new(vc_node.outputs["Color"], emit_node.inputs["Color"])
    except Exception:
        attr_node = nt.nodes.new("ShaderNodeAttribute")
        attr_node.attribute_name = color_attr_name or "Col"
        nt.links.new(attr_node.outputs["Color"], emit_node.inputs["Color"])

    nt.links.new(emit_node.outputs["Emission"], out_node.inputs["Surface"])

    if extra_target_img is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = extra_target_img
        nt.nodes.active = tex_node

    return mat


def compute_image_mean_rgb(img):
    px = list(img.pixels)
    if not px:
        return 0.0
    # Sample every 16th pixel for speed on 1024x1024 images
    step = 16 * 4
    total = 0.0
    count = 0
    for i in range(0, len(px), step):
        total += (px[i] + px[i + 1] + px[i + 2]) / 3.0
        count += 1
    return total / max(count, 1)


def sharpen_baked_image(img, amount=0.75):
    """Apply a fast vectorized 3x3 unsharp mask + gentle clarity boost so baked albedo looks crisp, not blurry."""
    try:
        import numpy as np
    except Exception:
        return
    w, h = img.size[0], img.size[1]
    if w < 8 or h < 8:
        return
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    rgba = arr.reshape((h, w, 4))
    rgb = rgba[:, :, :3]

    # 3x3 Gaussian-weighted blur
    p = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
    blur = (
        p[0:-2, 0:-2] + 2.0 * p[0:-2, 1:-1] + p[0:-2, 2:]
        + 2.0 * p[1:-1, 0:-2] + 4.0 * p[1:-1, 1:-1] + 2.0 * p[1:-1, 2:]
        + p[2:, 0:-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:]
    ) / 16.0

    # Unsharp mask + slight contrast crispness around midpoint
    sharp = rgb + amount * (rgb - blur)
    sharp = (sharp - 0.5) * 1.06 + 0.5
    rgba[:, :, :3] = np.clip(sharp, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    img.update()


argv = sys.argv[sys.argv.index("--") + 1:]
in_ply = os.path.abspath(argv[0])
out_glb = os.path.abspath(argv[1])
decimate_spec = float(argv[2])  # <= 1.0: ratio; > 1.0: target face count (e.g. 15000 for buildings, 20000 for foxes)
tex_size = int(argv[3])
shading_mode = argv[4].lower() if len(argv) > 4 else "auto"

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

# Ensure outward-facing normals (prevents Cycles selected_to_active rays from missing -> black bake)
ensure_outward_normals(hi_obj)

color_attr_name = None
if hasattr(hi_obj.data, "color_attributes") and len(hi_obj.data.color_attributes) > 0:
    hi_obj.data.color_attributes.active_color_index = 0
    color_attr_name = hi_obj.data.color_attributes[0].name
elif hasattr(hi_obj.data, "vertex_colors") and len(hi_obj.data.vertex_colors) > 0:
    color_attr_name = hi_obj.data.vertex_colors[0].name

print(f"[INFO] Imported {in_ply} | faces={len(hi_obj.data.polygons)} | color_attr={color_attr_name}")
if not color_attr_name:
    print("[WARN] No vertex color attribute found on imported PLY! Texture may bake black.")

hi_mat = build_vcolor_emit_material("HiMat", color_attr_name)
hi_obj.data.materials.clear()
hi_obj.data.materials.append(hi_mat)

lo_obj = hi_obj.copy()
lo_obj.data = hi_obj.data.copy()
lo_obj.name = "LowRes"
bpy.context.collection.objects.link(lo_obj)

bpy.ops.object.select_all(action="DESELECT")
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
hi_faces = max(len(lo_obj.data.polygons), 1)
if decimate_spec > 1.0:
    effective_ratio = min(0.98, decimate_spec / hi_faces)
else:
    effective_ratio = decimate_spec

if 0.0002 < effective_ratio < 0.99:
    mod = lo_obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = effective_ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)
print(f"[INFO] Decimated {hi_faces} -> {len(lo_obj.data.polygons)} faces (ratio={effective_ratio:.5f})")

ensure_outward_normals(lo_obj)

bpy.ops.object.select_all(action="DESELECT")
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
if shading_mode == "smooth":
    bpy.ops.object.shade_smooth()
elif shading_mode == "flat":
    bpy.ops.object.shade_flat()
else:
    # Auto-smooth by angle: keeps flat walls crisp and curved surfaces silky smooth
    if hasattr(bpy.ops.object, "shade_auto_smooth"):
        bpy.ops.object.shade_auto_smooth(angle=0.610865)  # 35 degrees
    else:
        bpy.ops.object.shade_flat()

if not lo_obj.data.uv_layers:
    lo_obj.data.uv_layers.new(name="UVMap")
lo_obj.data.uv_layers.active_index = 0

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=0.003)
bpy.ops.object.mode_set(mode="OBJECT")

bake_img = bpy.data.images.new("BakedColor", width=tex_size, height=tex_size, alpha=False)
bake_img.colorspace_settings.name = "sRGB"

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
scene.cycles.samples = 16
# Prevent AgX/Filmic tone-mapping from crushing/darkening baked albedo
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0

scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.03
scene.render.bake.max_ray_distance = 0.20
scene.render.bake.margin = 6

bpy.ops.object.select_all(action="DESELECT")
hi_obj.select_set(True)
lo_obj.select_set(True)
bpy.context.view_layer.objects.active = lo_obj
bpy.ops.object.bake(type="EMIT")

mean_rgb = compute_image_mean_rgb(bake_img)
print(f"[INFO] Selected-to-active bake mean RGB: {mean_rgb:.4f}")

# Self-healing fallback if selected_to_active baked black (e.g. ray miss / scale / normal quirk)
if mean_rgb < 0.015 and color_attr_name:
    print("[WARN] Selected-to-active bake looks BLACK! Falling back to direct self-bake from LowRes color attribute...")
    lo_color_attr = None
    if hasattr(lo_obj.data, "color_attributes") and len(lo_obj.data.color_attributes) > 0:
        lo_obj.data.color_attributes.active_color_index = 0
        lo_color_attr = lo_obj.data.color_attributes[0].name
    elif hasattr(lo_obj.data, "vertex_colors") and len(lo_obj.data.vertex_colors) > 0:
        lo_color_attr = lo_obj.data.vertex_colors[0].name

    self_mat = build_vcolor_emit_material("SelfBakeMat", lo_color_attr or color_attr_name, extra_target_img=bake_img)
    lo_obj.data.materials.clear()
    lo_obj.data.materials.append(self_mat)

    scene.render.bake.use_selected_to_active = False
    bpy.ops.object.select_all(action="DESELECT")
    lo_obj.select_set(True)
    bpy.context.view_layer.objects.active = lo_obj
    bpy.ops.object.bake(type="EMIT")

    mean_rgb = compute_image_mean_rgb(bake_img)
    print(f"[INFO] Direct self-bake mean RGB: {mean_rgb:.4f}")

    # Restore final PBR material with baked texture
    lo_obj.data.materials.clear()
    lo_obj.data.materials.append(lo_mat)

if mean_rgb < 0.015:
    raise RuntimeError(
        f"Baked texture is still black (mean_rgb={mean_rgb:.4f})! "
        f"Check whether input PLY ({in_ply}) contains valid non-zero vertex colors."
    )

sharpen_baked_image(bake_img, amount=0.45)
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
    export_image_format="AUTO",
)
print(f"[OK] Blender baked & exported: {out_glb} (faces: {len(lo_obj.data.polygons)}, tex: {tex_size}px lossless PNG, shading: {shading_mode}, mean_rgb: {mean_rgb:.3f})")
