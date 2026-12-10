"""
Fox Lander — Blender Fluffy Town Rich Storybook 3D Building Crafter (v2)
------------------------------------------------------------------------
Crafts richly detailed yet razor-clean beveled pastel storybook 3D buildings inspired by
Cats & Soup: Fluffy Town (瑪琅鎮):
  - Hand-painted 1024px gouache/watercolor textures mapped cleanly via UV projection
    (rounded terracotta roof tiles, warm cream/clay plaster, painterly wood & cobblestone)
  - Heart-melting cozy architectural details: wooden window shutters, pastel flower boxes
    with blooms, stone doorsteps, glowing hanging porch lanterns, gable timber braces,
    and barn warehouse crates + wooden barrel + plump flour sacks + loft pulley hook!
  - Signature SHALLOW LOW-RELIEF wooden medallion fox-head plaque on every front gable
    (just slightly raised, NOT a protruding 3D trophy!)
"""

import math
import os
import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets", "models", "buildings")
TEX_DIR = os.path.join(SCRIPT_DIR, "work_tmp", "storybook_tex")
os.makedirs(OUT_DIR, exist_ok=True)


def srgb_to_linear(hex_rgb):
    r = ((hex_rgb >> 16) & 255) / 255.0
    g = ((hex_rgb >> 8) & 255) / 255.0
    b = (hex_rgb & 255) / 255.0
    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (conv(r), conv(g), conv(b), 1.0)


def make_mat(name, hex_rgb=0xFFFFFF, tex_file=None, uv_scale=1.0, roughness=0.88, metallic=0.0, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    tex_path = os.path.join(TEX_DIR, tex_file) if tex_file else None
    if tex_path and os.path.isfile(tex_path):
        img = bpy.data.images.load(tex_path, check_existing=True)
        img.pack()
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        if abs(uv_scale - 1.0) > 1e-3:
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
            nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            nt.links.new(mp.outputs["Vector"], tex_node.inputs["Vector"])
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        col = srgb_to_linear(hex_rgb)
        bsdf.inputs["Base Color"].default_value = col
        if emission_strength > 0 and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = col
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def apply_cube_uv(obj, scale=1.0):
    """Clean box-projected UVs in object space so hand-painted textures map evenly with zero stretching."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * scale, v.y * scale
            elif ax >= ay:
                u, w = v.y * scale, v.z * scale
            else:
                u, w = v.x * scale, v.z * scale
            uv_layer[li].uv = (u, w)


def add_bevel_box(name, loc, size, rot_deg=(0, 0, 0), bevel=0.024, mat=None, uv_scale=0.85):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = min(bevel, min(size) * 0.28)
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    apply_cube_uv(obj, scale=uv_scale)
    bpy.ops.object.shade_auto_smooth(angle=0.61) if hasattr(bpy.ops.object, "shade_auto_smooth") else bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_sphere(name, loc, scale, rot_deg=(0, 0, 0), mat=None, segs=16, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_cube_uv(obj, scale=1.0)
    bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_cylinder(name, loc, r1, r2, depth, rot_deg=(0, 0, 0), mat=None, verts=16, uv_scale=1.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=1.0, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    for v in obj.data.vertices:
        t = (v.co.z / max(depth, 1e-4)) + 0.5
        rad = r1 * (1.0 - t) + r2 * t
        v.co.x *= rad
        v.co.y *= rad
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    apply_cube_uv(obj, scale=uv_scale)
    bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_gable_prism(name, width_x, depth_y, height_z, base_z, mat, bevel=0.015):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    hw, hd = width_x * 0.5, depth_y * 0.5
    v0 = bm.verts.new((-hw, -hd, base_z))
    v1 = bm.verts.new((hw, -hd, base_z))
    v2 = bm.verts.new((0, -hd, base_z + height_z))
    v3 = bm.verts.new((-hw, hd, base_z))
    v4 = bm.verts.new((hw, hd, base_z))
    v5 = bm.verts.new((0, hd, base_z + height_z))
    bm.faces.new((v0, v1, v2))
    bm.faces.new((v4, v3, v5))
    bm.faces.new((v0, v3, v4, v1))
    bm.faces.new((v1, v4, v5, v2))
    bm.faces.new((v2, v5, v3, v0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    apply_cube_uv(obj, scale=0.85)
    bpy.ops.object.shade_auto_smooth(angle=0.61) if hasattr(bpy.ops.object, "shade_auto_smooth") else bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_pitched_roof(name, width_x, depth_y, roof_h, base_z, overhang_x, overhang_y, thickness, mats):
    """Rich hand-painted tiled beveled roof with cozy wooden trim, ridge beam & decorative eave fascia."""
    half_span = width_x * 0.5 + overhang_x
    slope_len = math.hypot(half_span, roof_h) + 0.04
    slope_ang = math.atan2(roof_h, half_span)
    roof_len_y = depth_y + overhang_y * 2.0

    for side in (-1, 1):
        cx = side * (half_span * 0.5)
        cz = base_z + roof_h * 0.5 + thickness * 0.35
        # Main tiled roof slab mapped cleanly with painted roof tiles!
        slab = add_bevel_box(
            f"{name}_Slab_{side}",
            (cx, 0, cz),
            (slope_len, roof_len_y, thickness),
            rot_deg=(0, side * math.degrees(slope_ang), 0),
            bevel=0.025,
            mat=mats["roof"],
            uv_scale=0.95,
        )
        # Rotate UVs on top face so tiles run cleanly down the roof slope
        uv_layer = slab.data.uv_layers.active.data
        for poly in slab.data.polygons:
            for li in poly.loop_indices:
                v = slab.data.vertices[slab.data.loops[li].vertex_index].co
                uv_layer[li].uv = (v.y * 0.85, v.x * side * 0.95)

    # Cozy rounded timber ridge beam + ornamental end caps
    add_bevel_box(f"{name}_Ridge", (0, 0, base_z + roof_h + thickness * 0.58), (0.12, roof_len_y + 0.08, 0.11), bevel=0.026, mat=mats["wood"])
    for fy in (-1, 1):
        y_pos = fy * (roof_len_y * 0.5 - 0.03)
        for side in (-1, 1):
            cx = side * (half_span * 0.5)
            cz = base_z + roof_h * 0.5 + thickness * 0.16
            add_bevel_box(
                f"{name}_Barge_{fy}_{side}",
                (cx, y_pos, cz),
                (slope_len + 0.05, 0.08, thickness * 0.92),
                rot_deg=(0, side * math.degrees(slope_ang), 0),
                bevel=0.018,
                mat=mats["wood_dark"],
            )


def add_shallow_fox_plaque(loc_xyz, scale, mats):
    """Shallow low-relief wooden medallion fox-head plaque mounted flush on front roof gable."""
    px, py, pz = loc_xyz
    s = scale

    # Warm wood outer medallion ring + cream wood inner disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.155 * s, depth=0.024 * s, location=(px, py - 0.012 * s, pz))
    disc = bpy.context.active_object
    disc.name = "FoxPlaque_Disc"
    disc.rotation_euler = (math.radians(90), 0, 0)
    mod = disc.modifiers.new("Bevel", "BEVEL")
    mod.width = 0.008 * s
    mod.segments = 2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    apply_cube_uv(disc, scale=2.0)
    bpy.ops.object.shade_smooth()
    disc.data.materials.append(mats["wood_dark"])

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.132 * s, depth=0.018 * s, location=(px, py - 0.018 * s, pz))
    inner_disc = bpy.context.active_object
    inner_disc.name = "FoxPlaque_Inner"
    inner_disc.rotation_euler = (math.radians(90), 0, 0)
    apply_cube_uv(inner_disc, scale=2.0)
    bpy.ops.object.shade_smooth()
    inner_disc.data.materials.append(mats["wood"])

    def flat_oval(name, dx, dy, dz, sx, sy, sz, mat):
        return add_sphere(name, (px + dx * s, py + dy * s, pz + dz * s), (sx * s, sy * s, sz * s), mat=mat, segs=18, rings=12)

    flat_oval("FoxPlaque_Head", 0, -0.030, 0.004, 0.102, 0.017, 0.082, mats["fox_orange"])
    flat_oval("FoxPlaque_Cheeks", 0, -0.036, -0.028, 0.098, 0.015, 0.046, mats["fox_cream"])
    flat_oval("FoxPlaque_Chin", 0, -0.040, -0.050, 0.044, 0.013, 0.026, mats["fox_cream"])

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(
            vertices=14, radius1=0.038 * s, radius2=0.007 * s, depth=0.092 * s,
            location=(px + side * 0.062 * s, py - 0.028 * s, pz + 0.092 * s),
        )
        ear = bpy.context.active_object
        ear.name = f"FoxPlaque_Ear_{side}"
        ear.scale = (1.0, 0.34, 1.0)
        ear.rotation_euler = (0, math.radians(side * 16), 0)
        apply_cube_uv(ear, scale=2.0)
        bpy.ops.object.shade_smooth()
        ear.data.materials.append(mats["fox_orange"])

        bpy.ops.mesh.primitive_cone_add(
            vertices=12, radius1=0.020 * s, radius2=0.005 * s, depth=0.040 * s,
            location=(px + side * 0.070 * s, py - 0.029 * s, pz + 0.122 * s),
        )
        tip = bpy.context.active_object
        tip.name = f"FoxPlaque_EarTip_{side}"
        tip.scale = (1.0, 0.34, 1.0)
        tip.rotation_euler = (0, math.radians(side * 16), 0)
        apply_cube_uv(tip, scale=2.0)
        bpy.ops.object.shade_smooth()
        tip.data.materials.append(mats["dark"])

        flat_oval(f"FoxPlaque_Eye_{side}", side * 0.040, -0.046, 0.004, 0.013, 0.008, 0.016, mats["dark"])
        flat_oval(f"FoxPlaque_Blush_{side}", side * 0.065, -0.045, -0.018, 0.020, 0.006, 0.012, mats["blush"])

    flat_oval("FoxPlaque_Nose", 0, -0.049, -0.034, 0.016, 0.009, 0.012, mats["dark"])


def add_cozy_window(name, loc, rot_z_deg, size_w, size_h, mats, with_flowers=True, with_shutters=True):
    """Glowing warm window with wood mullions, cozy shutters, and pastel flower box with blooms!"""
    x, y, z = loc
    ang = math.radians(rot_z_deg)

    def place_box(p_name, lx, ly, lz, sz, mat, bv=0.012):
        wx = x + lx * math.cos(ang) - ly * math.sin(ang)
        wy = y + lx * math.sin(ang) + ly * math.cos(ang)
        add_bevel_box(p_name, (wx, wy, z + lz), sz, rot_deg=(0, 0, rot_z_deg), bevel=bv, mat=mat, uv_scale=1.4)

    def place_sph(p_name, lx, ly, lz, sc, mat):
        wx = x + lx * math.cos(ang) - ly * math.sin(ang)
        wy = y + lx * math.sin(ang) + ly * math.cos(ang)
        add_sphere(p_name, (wx, wy, z + lz), sc, mat=mat, segs=12, rings=8)

    place_box(f"{name}_Frame", 0, 0, 0, (size_w + 0.06, 0.055, size_h + 0.06), mats["wood"])
    place_box(f"{name}_Sill", 0, -0.028, -size_h * 0.5 - 0.025, (size_w + 0.12, 0.095, 0.042), mats["wood_dark"])
    place_box(f"{name}_Glass", 0, -0.018, 0, (size_w, 0.032, size_h), mats["window"], bv=0.006)
    place_box(f"{name}_BarV", 0, -0.032, 0, (0.024, 0.020, size_h), mats["wood"], bv=0.005)
    place_box(f"{name}_BarH", 0, -0.032, 0, (size_w, 0.020, 0.024), mats["wood"], bv=0.005)

    if with_shutters:
        for s in (-1, 1):
            place_box(f"{name}_Shutter_{s}", s * (size_w * 0.5 + 0.075), -0.022, 0, (0.085, 0.032, size_h + 0.03), mats["shutter"], bv=0.010)

    if with_flowers:
        # Cozy pastel flower box sitting on windowsill!
        box_z = -size_h * 0.5 - 0.055
        place_box(f"{name}_FlowerBox", 0, -0.065, box_z, (size_w + 0.06, 0.095, 0.085), mats["wood"], bv=0.012)
        flower_mats = [mats["flower_pink"], mats["flower_yellow"], mats["flower_cream"]]
        for i in range(4):
            fx = -size_w * 0.36 + i * (size_w * 0.24)
            place_sph(f"{name}_Leaf_{i}", fx, -0.070, box_z + 0.055, (0.042, 0.036, 0.030), mats["leaf"])
            place_sph(f"{name}_Bloom_{i}", fx, -0.078, box_z + 0.078, (0.030, 0.028, 0.024), flower_mats[i % 3])


def add_porch_lantern(name, loc, mats):
    """Tiny glowing warm fairy-tale porch lantern hanging from a wooden bracket."""
    x, y, z = loc
    add_bevel_box(f"{name}_Bracket", (x, y - 0.03, z + 0.06), (0.032, 0.11, 0.032), bevel=0.006, mat=mats["wood_dark"])
    add_cylinder(f"{name}_Cap", (x, y - 0.07, z + 0.03), 0.045, 0.016, 0.035, mat=mats["dark"], verts=10)
    add_sphere(f"{name}_Glow", (x, y - 0.07, z - 0.015), (0.034, 0.034, 0.042), mat=mats["lantern"])
    add_cylinder(f"{name}_Base", (x, y - 0.07, z - 0.055), 0.032, 0.022, 0.018, mat=mats["dark"], verts=10)


def add_cozy_door(name, loc, width, height, mats, double=False, with_step=True):
    x, y, z = loc
    add_bevel_box(f"{name}_Frame", (x, y, z + height * 0.5), (width + 0.10, 0.08, height + 0.07), bevel=0.018, mat=mats["wood_dark"])
    add_bevel_box(f"{name}_Panel", (x, y - 0.016, z + height * 0.5), (width, 0.055, height), bevel=0.014, mat=mats["wood"], uv_scale=1.5)
    # Cozy stone porch doorstep
    if with_step:
        add_bevel_box(f"{name}_Step", (x, y - 0.11, z - 0.045), (width + 0.18, 0.18, 0.09), bevel=0.024, mat=mats["stone"])

    if double:
        add_bevel_box(f"{name}_Seam", (x, y - 0.042, z + height * 0.5), (0.020, 0.016, height - 0.02), bevel=0.004, mat=mats["wood_dark"])
        for s in (-1, 1):
            add_bevel_box(f"{name}_Handle_{s}", (x + s * 0.055, y - 0.050, z + height * 0.48), (0.026, 0.030, 0.068), bevel=0.008, mat=mats["dark"])
            for hz in (0.28, 0.72):
                add_bevel_box(f"{name}_Hinge_{s}_{hz}", (x + s * (width * 0.34), y - 0.045, z + height * hz), (width * 0.25, 0.016, 0.032), bevel=0.005, mat=mats["iron"])
    else:
        # Little warm glowing porthole window on cottage door + brass knob + decorative wood cross brace
        add_bevel_box(f"{name}_Brace", (x, y - 0.044, z + height * 0.28), (width - 0.04, 0.018, 0.042), bevel=0.006, mat=mats["wood_dark"])
        add_bevel_box(f"{name}_DoorWin", (x, y - 0.044, z + height * 0.72), (width * 0.44, 0.018, width * 0.44), bevel=0.008, mat=mats["window"])
        add_bevel_box(f"{name}_Knob", (x + width * 0.31, y - 0.050, z + height * 0.48), (0.036, 0.036, 0.036), bevel=0.012, mat=mats["gold"])


def make_common_mats(wall_tex, roof_tex, shutter_hex=0x88B89A):
    return {
        "wall": make_mat("Wall", tex_file=wall_tex, uv_scale=1.0, roughness=0.90),
        "roof": make_mat("Roof", tex_file=roof_tex, uv_scale=1.0, roughness=0.84),
        "wood": make_mat("Wood", tex_file="wood_warm.png", uv_scale=1.0, roughness=0.86),
        "wood_dark": make_mat("WoodDark", tex_file="wood_dark.png", uv_scale=1.0, roughness=0.88),
        "stone": make_mat("Stone", tex_file="stone_cozy.png", uv_scale=1.2, roughness=0.92),
        "stone_dark": make_mat("StoneDark", 0xA8A49A, roughness=0.92),
        "window": make_mat("WindowGlow", 0xFFE89E, roughness=0.30, emission_strength=0.55),
        "lantern": make_mat("LanternGlow", 0xFFDF85, roughness=0.25, emission_strength=0.90),
        "shutter": make_mat("Shutter", shutter_hex, roughness=0.86),
        "leaf": make_mat("Leaf", 0x7DC474, roughness=0.85),
        "flower_pink": make_mat("FlowerPink", 0xF8A6B8, roughness=0.82),
        "flower_yellow": make_mat("FlowerYellow", 0xFFE07D, roughness=0.82),
        "flower_cream": make_mat("FlowerCream", 0xFFFBF0, roughness=0.82),
        "fox_orange": make_mat("FoxOrange", tex_file="fox_fur_p1.png", uv_scale=1.2, roughness=0.86),
        "fox_cream": make_mat("FoxCream", tex_file="fox_cream.png", uv_scale=1.2, roughness=0.90),
        "blush": make_mat("Blush", 0xF7A6B2, roughness=0.90),
        "dark": make_mat("Dark", 0x453025, roughness=0.75),
        "iron": make_mat("Iron", 0x676B72, roughness=0.52, metallic=0.28),
        "gold": make_mat("Gold", 0xF2C666, roughness=0.40, metallic=0.22),
        "crate": make_mat("Crate", tex_file="wood_warm.png", uv_scale=1.8, roughness=0.86),
        "sack": make_mat("Sack", 0xF4E7CF, roughness=0.94),
    }


def finalize_and_export(name, out_path):
    bpy.ops.object.select_all(action="SELECT")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bbox = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_z = min(v.z for v in bbox)
    cx = (min(v.x for v in bbox) + max(v.x for v in bbox)) * 0.5
    cy = (min(v.y for v in bbox) + max(v.y for v in bbox)) * 0.5
    obj.location = (-cx, -cy, -min_z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=92,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[OK] Crafted rich Fluffy Town building: {out_path} ({len(obj.data.polygons)} faces, {kb:.1f} KB)")


def build_house():
    """1x1 Rich Cozy Wooden Fox Cottage with tiled roof, shutters, flower boxes, lantern & shallow fox plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats("plaster_cream.png", "roof_terracotta.png", shutter_hex=0x82B892)

    w, d, h = 1.04, 1.00, 0.72
    plinth_h = 0.14
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.12, d + 0.12, plinth_h), bevel=0.03, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.025, mat=mats["wall"])
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_bevel_box(f"Post_{sx}_{sy}", (sx * (w * 0.5), sy * (d * 0.5), plinth_h + h * 0.5), (0.095, 0.095, h + 0.02), bevel=0.018, mat=mats["wood"])
    add_bevel_box("EaveBeam", (0, -d * 0.5 - 0.01, plinth_h + h), (w + 0.08, 0.085, 0.075), bevel=0.016, mat=mats["wood"])
    # Decorative diagonal gable timber braces
    for sx in (-1, 1):
        add_bevel_box(f"GableBrace_{sx}", (sx * 0.23, -d * 0.5 - 0.008, plinth_h + h + 0.14), (0.055, 0.045, 0.28), rot_deg=(0, sx * 24, 0), bevel=0.010, mat=mats["wood"])

    roof_h = 0.58
    add_gable_prism("Gable", w, d, roof_h, plinth_h + h - 0.01, mats["wall"], bevel=0.015)
    add_pitched_roof("Roof", w, d, roof_h, plinth_h + h - 0.02, 0.16, 0.14, 0.09, mats)

    # Stone chimney with cozy collar trim
    add_bevel_box("Chimney", (0.30, 0.12, plinth_h + h + 0.44), (0.20, 0.20, 0.46), bevel=0.025, mat=mats["stone"])
    add_bevel_box("ChimneyCap", (0.30, 0.12, plinth_h + h + 0.68), (0.26, 0.26, 0.075), bevel=0.020, mat=mats["stone_dark"])

    add_cozy_door("Door", (-0.12, -d * 0.5 - 0.01, plinth_h), 0.30, 0.48, mats, double=False, with_step=True)
    add_porch_lantern("Lantern", (0.14, -d * 0.5 - 0.01, plinth_h + 0.48), mats)
    add_cozy_window("WinFront", (0.28, -d * 0.5 - 0.01, plinth_h + 0.36), 0, 0.22, 0.22, mats, with_flowers=True, with_shutters=False)
    add_cozy_window("WinL", (-w * 0.5 - 0.01, -0.02, plinth_h + 0.40), -90, 0.26, 0.24, mats, with_flowers=True, with_shutters=True)
    add_cozy_window("WinR", (w * 0.5 + 0.01, -0.02, plinth_h + 0.40), 90, 0.26, 0.24, mats, with_flowers=True, with_shutters=True)

    add_shallow_fox_plaque((0, -d * 0.5, plinth_h + h + 0.25), 0.96, mats)
    finalize_and_export("FluffyHouse", os.path.join(OUT_DIR, "house.glb"))


def build_house_clay():
    """2x1 Rich Pastel Clay-Peach House with hand-painted clay plaster, shutters, flower boxes, porch awning & shallow fox plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats("plaster_clay.png", "roof_terracotta.png", shutter_hex=0x7EA8B8)

    w, d, h = 1.72, 0.96, 0.72
    plinth_h = 0.14
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.14, d + 0.14, plinth_h), bevel=0.032, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.026, mat=mats["wall"])

    for sx in (-1, 1):
        for sy in (-1, 1):
            for k in range(3):
                sw = 0.17 if k % 2 == 0 else 0.13
                sd = 0.13 if k % 2 == 0 else 0.17
                add_bevel_box(
                    f"CornerStone_{sx}_{sy}_{k}",
                    (sx * (w * 0.5 - 0.02), sy * (d * 0.5 - 0.02), plinth_h + 0.12 + k * 0.23),
                    (sw, sd, 0.19),
                    bevel=0.024,
                    mat=mats["stone"] if k % 2 == 0 else mats["stone_dark"],
                )

    roof_h = 0.54
    mesh = bpy.data.meshes.new("MainGable")
    gobj = bpy.data.objects.new("MainGable", mesh)
    bpy.context.collection.objects.link(gobj)
    bm = bmesh.new()
    hw, hd, bz = w * 0.5, d * 0.5, plinth_h + h - 0.01
    v0 = bm.verts.new((-hw, -hd, bz))
    v1 = bm.verts.new((-hw, hd, bz))
    v2 = bm.verts.new((-hw, 0, bz + roof_h))
    v3 = bm.verts.new((hw, -hd, bz))
    v4 = bm.verts.new((hw, hd, bz))
    v5 = bm.verts.new((hw, 0, bz + roof_h))
    bm.faces.new((v0, v1, v2))
    bm.faces.new((v4, v3, v5))
    bm.faces.new((v0, v3, v4, v1))
    bm.faces.new((v1, v4, v5, v2))
    bm.faces.new((v2, v5, v3, v0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    apply_cube_uv(gobj, scale=0.85)
    gobj.data.materials.append(mats["wall"])

    half_d = d * 0.5 + 0.15
    slope_len = math.hypot(half_d, roof_h) + 0.04
    slope_ang = math.atan2(roof_h, half_d)
    roof_w = w + 0.26
    thickness = 0.09
    for sy in (-1, 1):
        cy = sy * (half_d * 0.5)
        cz = bz + roof_h * 0.5 + thickness * 0.35
        slab = add_bevel_box(
            f"MainRoof_{sy}",
            (0, cy, cz),
            (roof_w, slope_len, thickness),
            rot_deg=(-sy * math.degrees(slope_ang), 0, 0),
            bevel=0.026,
            mat=mats["roof"],
            uv_scale=0.95,
        )
        uv_layer = slab.data.uv_layers.active.data
        for poly in slab.data.polygons:
            for li in poly.loop_indices:
                v = slab.data.vertices[slab.data.loops[li].vertex_index].co
                uv_layer[li].uv = (v.x * 0.82, v.y * sy * 0.95)
    add_bevel_box("MainRidge", (0, 0, bz + roof_h + thickness * 0.58), (roof_w + 0.06, 0.12, 0.11), bevel=0.025, mat=mats["wood"])

    # Front center dormer gable with clean tiled slopes + shallow fox plaque!
    dw, dd, dh = 0.72, 0.64, 0.44
    dormer_y = -d * 0.5 + dd * 0.24
    dormer_z = bz + 0.03
    add_gable_prism("FrontDormer", dw, dd, dh, dormer_z, mats["wall"], bevel=0.015)
    bpy.data.objects["FrontDormer"].location.y = dormer_y
    half_dw = dw * 0.5 + 0.09
    d_slope_len = math.hypot(half_dw, dh) + 0.03
    d_slope_ang = math.atan2(dh, half_dw)
    for sx in (-1, 1):
        add_bevel_box(
            f"DormerRoof_{sx}",
            (sx * (half_dw * 0.5), dormer_y - 0.04, dormer_z + dh * 0.5 + 0.03),
            (d_slope_len, dd + 0.14, 0.07),
            rot_deg=(0, sx * math.degrees(d_slope_ang), 0),
            bevel=0.018,
            mat=mats["roof"],
        )
    add_bevel_box("DormerRidge", (0, dormer_y - 0.04, dormer_z + dh + 0.05), (0.085, dd + 0.16, 0.08), bevel=0.018, mat=mats["wood"])
    add_shallow_fox_plaque((0, dormer_y - dd * 0.5 - 0.005, dormer_z + 0.18), 0.90, mats)

    # Cozy front door + glowing porch lantern + 2 shuttered flower-box windows + side windows + chimney
    add_cozy_door("Door", (0, -d * 0.5 - 0.01, plinth_h), 0.30, 0.48, mats, double=False, with_step=True)
    add_porch_lantern("Lantern", (0.24, -d * 0.5 - 0.01, plinth_h + 0.50), mats)
    add_cozy_window("WinFL", (-0.54, -d * 0.5 - 0.01, plinth_h + 0.42), 0, 0.24, 0.24, mats, with_flowers=True, with_shutters=True)
    add_cozy_window("WinFR", (0.54, -d * 0.5 - 0.01, plinth_h + 0.42), 0, 0.24, 0.24, mats, with_flowers=True, with_shutters=True)
    add_bevel_box("Chimney", (0.56, 0.18, bz + 0.42), (0.20, 0.20, 0.46), bevel=0.025, mat=mats["stone"])
    add_bevel_box("ChimneyCap", (0.56, 0.18, bz + 0.66), (0.26, 0.26, 0.075), bevel=0.020, mat=mats["stone_dark"])

    finalize_and_export("FluffyHouseClay", os.path.join(OUT_DIR, "house_clay.glb"))


def build_warehouse():
    """1x1 Rich Cozy Village Storage Barn with tiled roof, pulley beam, crates, barrel, flour sacks & shallow fox plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats("plaster_cream.png", "roof_barn.png", shutter_hex=0x8CB89C)

    w, d, h = 1.06, 1.02, 0.68
    plinth_h = 0.15
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.10, d + 0.10, plinth_h), bevel=0.03, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.024, mat=mats["wall"])

    # Hand-painted timber framing + decorative diagonal corner braces
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_bevel_box(f"Post_{sx}_{sy}", (sx * (w * 0.5), sy * (d * 0.5), plinth_h + h * 0.5), (0.095, 0.095, h + 0.02), bevel=0.018, mat=mats["wood"])
    add_bevel_box("FrontBeam", (0, -d * 0.5 - 0.01, plinth_h + h), (w + 0.08, 0.085, 0.075), bevel=0.018, mat=mats["wood"])
    for side in (-1, 1):
        add_bevel_box(f"SidePost_{side}", (side * (w * 0.5), 0, plinth_h + h * 0.5), (0.075, 0.085, h), bevel=0.015, mat=mats["wood"])
        add_bevel_box(f"GableDiag_{side}", (side * 0.24, -d * 0.5 - 0.008, plinth_h + h + 0.14), (0.055, 0.042, 0.26), rot_deg=(0, side * 26, 0), bevel=0.010, mat=mats["wood"])

    roof_h = 0.54
    add_gable_prism("Gable", w, d, roof_h, plinth_h + h - 0.01, mats["wall"], bevel=0.015)
    add_pitched_roof("Roof", w, d, roof_h, plinth_h + h - 0.02, 0.16, 0.14, 0.09, mats)

    # Cozy loft pulley beam sticking out slightly at the very top peak + iron pulley wheel
    add_bevel_box("PulleyBeam", (0, -d * 0.5 - 0.14, plinth_h + h + roof_h - 0.04), (0.07, 0.26, 0.07), bevel=0.015, mat=mats["wood_dark"])
    add_cylinder("PulleyWheel", (0, -d * 0.5 - 0.23, plinth_h + h + roof_h - 0.10), 0.042, 0.042, 0.026, rot_deg=(0, 90, 0), mat=mats["iron"], verts=14)

    # Wide double barn doors + glowing porch lantern + side window
    add_cozy_door("BarnDoors", (0, -d * 0.5 - 0.01, plinth_h), 0.54, 0.48, mats, double=True, with_step=True)
    add_porch_lantern("Lantern", (0.37, -d * 0.5 - 0.01, plinth_h + 0.49), mats)
    add_cozy_window("SideWin", (-w * 0.5 - 0.01, 0, plinth_h + 0.38), -90, 0.24, 0.20, mats, with_flowers=False, with_shutters=True)

    # Shallow low-relief wooden fox medallion centered on front gable
    add_shallow_fox_plaque((0, -d * 0.5, plinth_h + h + 0.22), 0.96, mats)

    # Cozy stacked supplies beside right wall: 2 crates + banded wooden barrel + 2 plump flour sacks!
    for i, (cx, cy, cz, sz) in enumerate([(w * 0.5 + 0.15, -0.18, 0.12, 0.23), (w * 0.5 + 0.15, 0.10, 0.11, 0.21), (w * 0.5 + 0.15, -0.05, 0.32, 0.19)]):
        add_bevel_box(f"Crate_{i}", (cx, cy, cz), (sz, sz, sz), rot_deg=(0, 0, i * 8), bevel=0.018, mat=mats["crate"], uv_scale=2.0)
        add_bevel_box(f"CrateBand_{i}", (cx, cy, cz), (sz + 0.014, 0.036, sz + 0.014), rot_deg=(0, 0, i * 8), bevel=0.006, mat=mats["wood_dark"])

    # Banded wooden barrel on front-left corner
    bx, by = -w * 0.5 - 0.14, -0.22
    add_cylinder("Barrel", (bx, by, 0.14), 0.10, 0.10, 0.26, mat=mats["wood"], verts=16)
    for hz in (0.07, 0.21):
        add_cylinder(f"BarrelRing_{hz}", (bx, by, hz), 0.106, 0.106, 0.022, mat=mats["iron"], verts=16)

    # Plump cozy cream flour sack leaning by barrel
    add_sphere("FlourSack", (bx, by + 0.20, 0.10), (0.10, 0.09, 0.11), (10, 0, 15), mat=mats["sack"])
    add_sphere("FlourSackTie", (bx, by + 0.20, 0.21), (0.045, 0.042, 0.032), mat=mats["sack"])

    finalize_and_export("FluffyWarehouse", os.path.join(OUT_DIR, "warehouse.glb"))


build_house()
build_house_clay()
build_warehouse()
