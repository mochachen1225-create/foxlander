"""
Fox Lander — Blender Fluffy Town Cozy Minimalist 3D Building Crafter
--------------------------------------------------------------------
Procedurally crafts ultra-clean, crisp, beveled pastel storybook 3D buildings inspired by
Cats & Soup: Fluffy Town (瑪琅鎮):
  - Clean minimalist silhouettes (zero cluttered noisy shingles, zero blurry AI mesh warping)
  - Soft beveled edges on every timber, stone block, roof slab, door, and window frame
  - Warm pastel creamy walls, soft terracotta roofs, glowing honey-yellow windows
  - Signature SHALLOW LOW-RELIEF wooden fox-head plaque mounted flush on the front roof gable
    (slightly raised ~0.025–0.035 units, NOT a protruding 3D trophy head!)

Outputs into assets/models/buildings/:
  - house.glb      (1x1 Cozy Wooden Fox Cottage)
  - house_clay.glb (2x1 Cozy Pastel Clay-Brick Fox House)
  - warehouse.glb  (1x1 Cozy Village Storage Barn Warehouse)
"""

import math
import os
import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets", "models", "buildings")
os.makedirs(OUT_DIR, exist_ok=True)


def srgb_to_linear(hex_rgb):
    r = ((hex_rgb >> 16) & 255) / 255.0
    g = ((hex_rgb >> 8) & 255) / 255.0
    b = (hex_rgb & 255) / 255.0
    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (conv(r), conv(g), conv(b), 1.0)


def make_mat(name, hex_rgb, roughness=0.86, metallic=0.0, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    col = srgb_to_linear(hex_rgb)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_strength > 0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = col
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_bevel_box(name, loc, size, rot_deg=(0, 0, 0), bevel=0.025, mat=None):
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
    bpy.ops.object.shade_auto_smooth(angle=0.61) if hasattr(bpy.ops.object, "shade_auto_smooth") else bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_gable_prism(name, width_x, depth_y, height_z, base_z, mat, bevel=0.02):
    """Creates a clean symmetric triangular prism along Y (front gable faces -Y -> +Z in glTF)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    hw = width_x * 0.5
    hd = depth_y * 0.5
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
    bpy.ops.object.shade_auto_smooth(angle=0.61) if hasattr(bpy.ops.object, "shade_auto_smooth") else bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_pitched_roof(name, width_x, depth_y, roof_h, base_z, overhang_x, overhang_y, thickness, mats, panel_rows=3):
    """Creates clean, crisp, thick beveled pastel roof slabs + ridge beam (minimalist, zero noisy shingles!)."""
    half_span = width_x * 0.5 + overhang_x
    slope_len = math.hypot(half_span, roof_h) + 0.04
    slope_ang = math.atan2(roof_h, half_span)
    roof_len_y = depth_y + overhang_y * 2.0

    # Two big clean beveled roof planes (left & right)
    for side in (-1, 1):
        cx = side * (half_span * 0.5)
        cz = base_z + roof_h * 0.5 + thickness * 0.35
        add_bevel_box(
            f"{name}_Slab_{side}",
            (cx, 0, cz),
            (slope_len, roof_len_y, thickness),
            rot_deg=(0, side * math.degrees(slope_ang), 0),
            bevel=0.025,
            mat=mats["roof"],
        )
        # Just 2 subtle large decorative layered trim strips (clean minimalist storybook rhythm!)
        for r in range(1, panel_rows):
            frac = r / panel_rows
            px = side * (half_span * frac)
            pz = base_z + roof_h * (1.0 - frac) + thickness * 0.72
            add_bevel_box(
                f"{name}_Tier_{side}_{r}",
                (px, 0, pz),
                (slope_len / panel_rows * 0.88, roof_len_y - 0.02, thickness * 0.35),
                rot_deg=(0, side * math.degrees(slope_ang), 0),
                bevel=0.015,
                mat=mats["roof_alt"],
            )

    # Clean rounded wooden ridge beam along the top peak
    add_bevel_box(
        f"{name}_Ridge",
        (0, 0, base_z + roof_h + thickness * 0.55),
        (0.11, roof_len_y + 0.06, 0.10),
        bevel=0.025,
        mat=mats["wood"],
    )

    # Front & back gable wooden bargeboard trim beams
    for fy in (-1, 1):
        y_pos = fy * (roof_len_y * 0.5 - 0.03)
        for side in (-1, 1):
            cx = side * (half_span * 0.5)
            cz = base_z + roof_h * 0.5 + thickness * 0.15
            add_bevel_box(
                f"{name}_Barge_{fy}_{side}",
                (cx, y_pos, cz),
                (slope_len + 0.04, 0.075, thickness * 0.9),
                rot_deg=(0, side * math.degrees(slope_ang), 0),
                bevel=0.018,
                mat=mats["wood_dark"],
            )


def add_shallow_fox_plaque(loc_xyz, scale, mats):
    """
    Signature SHALLOW LOW-RELIEF wooden fox-head plaque mounted flush on front gable (-Y face).
    Barely raised (~0.035 total thickness) — cute clean rounded storybook crest, NOT a protruding 3D head!
    """
    px, py, pz = loc_xyz
    s = scale

    # 1) Thin rounded circular-ish wooden medallion backing (flush on wall)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.145 * s, depth=0.024 * s, location=(px, py - 0.012 * s, pz))
    disc = bpy.context.active_object
    disc.name = "FoxPlaque_Disc"
    disc.rotation_euler = (math.radians(90), 0, 0)
    mod = disc.modifiers.new("Bevel", "BEVEL")
    mod.width = 0.008 * s
    mod.segments = 2
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    disc.data.materials.append(mats["wood"])

    # 2) Cute shallow low-relief rounded fox face (flattened spheres -> barely raised ~0.024!)
    def flat_oval(name, dx, dy, dz, sx, sy, sz, rot=(0, 0, 0), mat=None):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=1.0, location=(px + dx * s, py + dy * s, pz + dz * s))
        o = bpy.context.active_object
        o.name = name
        o.scale = (sx * s, sy * s, sz * s)
        o.rotation_euler = tuple(math.radians(a) for a in rot)
        bpy.ops.object.shade_smooth()
        if mat:
            o.data.materials.append(mat)
        return o

    # Orange rounded fox head silhouette
    flat_oval("FoxPlaque_Head", 0, -0.026, 0.005, 0.105, 0.018, 0.085, mat=mats["fox_orange"])
    # Cream lower cheeks & gentle fox chin
    flat_oval("FoxPlaque_Cheeks", 0, -0.032, -0.030, 0.100, 0.016, 0.048, mat=mats["fox_cream"])
    flat_oval("FoxPlaque_Chin", 0, -0.036, -0.052, 0.045, 0.014, 0.028, mat=mats["fox_cream"])

    # Cute shallow pointed fox ears + dark tips + eyes + rosy blush
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cone_add(
            vertices=14, radius1=0.038 * s, radius2=0.007 * s, depth=0.095 * s,
            location=(px + side * 0.064 * s, py - 0.024 * s, pz + 0.095 * s),
        )
        ear = bpy.context.active_object
        ear.name = f"FoxPlaque_Ear_{side}"
        ear.scale = (1.0, 0.35, 1.0)
        ear.rotation_euler = (0, math.radians(side * 16), 0)
        bpy.ops.object.shade_smooth()
        ear.data.materials.append(mats["fox_orange"])

        bpy.ops.mesh.primitive_cone_add(
            vertices=12, radius1=0.020 * s, radius2=0.005 * s, depth=0.042 * s,
            location=(px + side * 0.072 * s, py - 0.025 * s, pz + 0.126 * s),
        )
        tip = bpy.context.active_object
        tip.name = f"FoxPlaque_EarTip_{side}"
        tip.scale = (1.0, 0.35, 1.0)
        tip.rotation_euler = (0, math.radians(side * 16), 0)
        bpy.ops.object.shade_smooth()
        tip.data.materials.append(mats["dark"])

        flat_oval(f"FoxPlaque_Eye_{side}", side * 0.042, -0.042, 0.004, 0.013, 0.008, 0.016, mat=mats["dark"])
        flat_oval(f"FoxPlaque_Blush_{side}", side * 0.066, -0.041, -0.018, 0.020, 0.006, 0.012, mat=mats["blush"])

    flat_oval("FoxPlaque_Nose", 0, -0.045, -0.034, 0.016, 0.009, 0.012, mat=mats["dark"])


def add_cozy_window(name, loc, rot_z_deg, size_w, size_h, mats):
    """Glowing warm honey-yellow rounded window with clean wood frame & cross bar."""
    x, y, z = loc
    ang = math.radians(rot_z_deg)
    # Create window parts in local frame then rotate around Z at loc
    def place(p_name, lx, ly, lz, sz, mat, bv=0.012):
        wx = x + lx * math.cos(ang) - ly * math.sin(ang)
        wy = y + lx * math.sin(ang) + ly * math.cos(ang)
        add_bevel_box(p_name, (wx, wy, z + lz), sz, rot_deg=(0, 0, rot_z_deg), bevel=bv, mat=mat)

    place(f"{name}_Frame", 0, 0, 0, (size_w + 0.06, 0.055, size_h + 0.06), mats["wood"])
    place(f"{name}_Sill", 0, -0.02, -size_h * 0.5 - 0.02, (size_w + 0.11, 0.085, 0.04), mats["wood_dark"])
    place(f"{name}_Glass", 0, -0.018, 0, (size_w, 0.032, size_h), mats["window"], bv=0.006)
    place(f"{name}_BarV", 0, -0.032, 0, (0.024, 0.020, size_h), mats["wood"], bv=0.005)
    place(f"{name}_BarH", 0, -0.032, 0, (size_w, 0.020, 0.024), mats["wood"], bv=0.005)


def add_cozy_door(name, loc, width, height, mats, double=False):
    x, y, z = loc
    add_bevel_box(f"{name}_Frame", (x, y, z + height * 0.5), (width + 0.09, 0.075, height + 0.06), bevel=0.018, mat=mats["wood_dark"])
    add_bevel_box(f"{name}_Panel", (x, y - 0.015, z + height * 0.5), (width, 0.055, height), bevel=0.014, mat=mats["wood"])
    if double:
        add_bevel_box(f"{name}_Seam", (x, y - 0.040, z + height * 0.5), (0.018, 0.015, height - 0.02), bevel=0.004, mat=mats["wood_dark"])
        for s in (-1, 1):
            add_bevel_box(f"{name}_Handle_{s}", (x + s * 0.055, y - 0.048, z + height * 0.48), (0.026, 0.028, 0.065), bevel=0.008, mat=mats["dark"])
            for hz in (0.28, 0.72):
                add_bevel_box(f"{name}_Hinge_{s}_{hz}", (x + s * (width * 0.34), y - 0.044, z + height * hz), (width * 0.24, 0.016, 0.032), bevel=0.005, mat=mats["iron"])
    else:
        add_bevel_box(f"{name}_Knob", (x + width * 0.30, y - 0.048, z + height * 0.48), (0.036, 0.036, 0.036), bevel=0.012, mat=mats["gold"])


def make_common_mats(wall_hex, roof_hex, roof_alt_hex):
    return {
        "wall": make_mat("Wall", wall_hex, roughness=0.90),
        "roof": make_mat("Roof", roof_hex, roughness=0.84),
        "roof_alt": make_mat("RoofAlt", roof_alt_hex, roughness=0.84),
        "wood": make_mat("Wood", 0xB88456, roughness=0.88),
        "wood_dark": make_mat("WoodDark", 0x8A5D3B, roughness=0.90),
        "stone": make_mat("Stone", 0xC6C4BC, roughness=0.92),
        "stone_dark": make_mat("StoneDark", 0xA8A69E, roughness=0.92),
        "window": make_mat("WindowGlow", 0xFFE699, roughness=0.35, emission_strength=0.45),
        "fox_orange": make_mat("FoxOrange", 0xF09252, roughness=0.86),
        "fox_cream": make_mat("FoxCream", 0xFFF7EA, roughness=0.90),
        "blush": make_mat("Blush", 0xF7A6B2, roughness=0.90),
        "dark": make_mat("Dark", 0x453025, roughness=0.75),
        "iron": make_mat("Iron", 0x6B6F75, roughness=0.55, metallic=0.25),
        "gold": make_mat("Gold", 0xF0C260, roughness=0.42, metallic=0.2),
        "crate": make_mat("Crate", 0xD4A26A, roughness=0.88),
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
        export_normals=True,
        export_materials="EXPORT",
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[OK] Crafted Fluffy Town building: {out_path} ({len(obj.data.polygons)} faces, {kb:.1f} KB)")


def build_house():
    """1x1 Cozy Pastel Wooden Fox Cottage with shallow fox-head plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats(wall_hex=0xFBF2E1, roof_hex=0xE6855E, roof_alt_hex=0xDD7851)

    w, d, h = 1.04, 1.00, 0.72
    plinth_h = 0.14
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.12, d + 0.12, plinth_h), bevel=0.03, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.025, mat=mats["wall"])
    # Corner timber posts
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_bevel_box(f"Post_{sx}_{sy}", (sx * (w * 0.5), sy * (d * 0.5), plinth_h + h * 0.5), (0.09, 0.09, h + 0.02), bevel=0.018, mat=mats["wood"])
    # Top horizontal timber trim
    add_bevel_box("EaveBeam", (0, -d * 0.5 - 0.01, plinth_h + h), (w + 0.08, 0.08, 0.07), bevel=0.016, mat=mats["wood"])

    roof_h = 0.58
    add_gable_prism("Gable", w, d, roof_h, plinth_h + h - 0.01, mats["wall"], bevel=0.015)
    add_pitched_roof("Roof", w, d, roof_h, plinth_h + h - 0.02, 0.15, 0.13, 0.09, mats, panel_rows=3)

    # Cozy stone chimney on right roof slope
    add_bevel_box("Chimney", (0.30, 0.12, plinth_h + h + 0.44), (0.20, 0.20, 0.46), bevel=0.025, mat=mats["stone"])
    add_bevel_box("ChimneyCap", (0.30, 0.12, plinth_h + h + 0.68), (0.25, 0.25, 0.07), bevel=0.020, mat=mats["stone_dark"])

    add_cozy_door("Door", (0, -d * 0.5 - 0.01, plinth_h), 0.30, 0.46, mats, double=False)
    add_cozy_window("WinL", (-w * 0.5 - 0.01, -0.02, plinth_h + 0.40), -90, 0.24, 0.24, mats)
    add_cozy_window("WinR", (w * 0.5 + 0.01, -0.02, plinth_h + 0.40), 90, 0.24, 0.24, mats)

    # Shallow low-relief fox plaque on front roof gable!
    add_shallow_fox_plaque((0, -d * 0.5, plinth_h + h + 0.24), 0.96, mats)

    finalize_and_export("FluffyHouse", os.path.join(OUT_DIR, "house.glb"))


def build_house_clay():
    """2x1 Cozy Pastel Clay-Peach House with rounded corner stones & shallow fox-head plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats(wall_hex=0xF3B79B, roof_hex=0xE27A54, roof_alt_hex=0xD86D47)

    # Footprint in Blender: wider along X (2x1), front gable faces -Y -> +Z in glTF
    #Wait: in game house_clay is 2x1 (wider along X, front door on +Z / -Y)!
    # Let's place gable facing -Y with cozy 2x1 proportions and front door + 2 warm windows!
    w, d, h = 1.72, 0.96, 0.72
    plinth_h = 0.14
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.14, d + 0.14, plinth_h), bevel=0.032, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.026, mat=mats["wall"])

    # Clean rounded corner stone quoins (just 3 chunky smooth stones per corner)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for k in range(3):
                sw = 0.16 if k % 2 == 0 else 0.12
                sd = 0.12 if k % 2 == 0 else 0.16
                add_bevel_box(
                    f"CornerStone_{sx}_{sy}_{k}",
                    (sx * (w * 0.5 - 0.02), sy * (d * 0.5 - 0.02), plinth_h + 0.12 + k * 0.23),
                    (sw, sd, 0.19),
                    bevel=0.024,
                    mat=mats["stone"] if k % 2 == 0 else mats["stone_dark"],
                )

    # Pitched roof running lengthwise along X + cute front center cross-gable for the shallow fox plaque!
    roof_h = 0.54
    # Main lengthwise gable prism (rotated 90 deg so ridge runs along X!)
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
    gobj.data.materials.append(mats["wall"])

    # Two clean main roof slopes (front -Y and back +Y)
    half_d = d * 0.5 + 0.14
    slope_len = math.hypot(half_d, roof_h) + 0.04
    slope_ang = math.atan2(roof_h, half_d)
    roof_w = w + 0.24
    thickness = 0.09
    for sy in (-1, 1):
        cy = sy * (half_d * 0.5)
        cz = bz + roof_h * 0.5 + thickness * 0.35
        add_bevel_box(
            f"MainRoof_{sy}",
            (0, cy, cz),
            (roof_w, slope_len, thickness),
            rot_deg=(-sy * math.degrees(slope_ang), 0, 0),
            bevel=0.026,
            mat=mats["roof"],
        )
        for r in range(1, 3):
            frac = r / 3.0
            py = sy * (half_d * frac)
            pz = bz + roof_h * (1.0 - frac) + thickness * 0.72
            add_bevel_box(
                f"MainTier_{sy}_{r}",
                (0, py, pz),
                (roof_w - 0.02, slope_len / 3.0 * 0.88, thickness * 0.35),
                rot_deg=(-sy * math.degrees(slope_ang), 0, 0),
                bevel=0.016,
                mat=mats["roof_alt"],
            )
    add_bevel_box("MainRidge", (0, 0, bz + roof_h + thickness * 0.55), (roof_w + 0.06, 0.11, 0.10), bevel=0.025, mat=mats["wood"])

    # Cute front center dormer gable positioned cleanly forward so roof never clips the fox plaque!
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
    add_bevel_box("DormerRidge", (0, dormer_y - 0.04, dormer_z + dh + 0.05), (0.08, dd + 0.16, 0.075), bevel=0.018, mat=mats["wood"])

    # Shallow fox plaque cleanly centered on the front dormer gable!
    add_shallow_fox_plaque((0, dormer_y - dd * 0.5 - 0.005, dormer_z + 0.18), 0.90, mats)

    # Cozy front door + 2 warm glowing windows + chimney
    add_cozy_door("Door", (0, -d * 0.5 - 0.01, plinth_h), 0.30, 0.46, mats, double=False)
    add_cozy_window("WinFL", (-0.52, -d * 0.5 - 0.01, plinth_h + 0.42), 0, 0.26, 0.24, mats)
    add_cozy_window("WinFR", (0.52, -d * 0.5 - 0.01, plinth_h + 0.42), 0, 0.26, 0.24, mats)
    add_bevel_box("Chimney", (0.56, 0.18, bz + 0.42), (0.20, 0.20, 0.46), bevel=0.025, mat=mats["stone"])
    add_bevel_box("ChimneyCap", (0.56, 0.18, bz + 0.66), (0.25, 0.25, 0.07), bevel=0.020, mat=mats["stone_dark"])

    finalize_and_export("FluffyHouseClay", os.path.join(OUT_DIR, "house_clay.glb"))


def build_warehouse():
    """1x1 Cozy Pastel Village Storage Barn with double doors, crates & shallow fox-head plaque."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_common_mats(wall_hex=0xF8EEDB, roof_hex=0xDE8056, roof_alt_hex=0xD47248)

    w, d, h = 1.06, 1.02, 0.68
    plinth_h = 0.15
    add_bevel_box("Plinth", (0, 0, plinth_h * 0.5), (w + 0.10, d + 0.10, plinth_h), bevel=0.03, mat=mats["stone"])
    add_bevel_box("Body", (0, 0, plinth_h + h * 0.5), (w, d, h), bevel=0.024, mat=mats["wall"])

    # Clean timber framing posts & beams (minimalist, zero busy plank noise)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_bevel_box(f"Post_{sx}_{sy}", (sx * (w * 0.5), sy * (d * 0.5), plinth_h + h * 0.5), (0.095, 0.095, h + 0.02), bevel=0.018, mat=mats["wood"])
    add_bevel_box("FrontBeam", (0, -d * 0.5 - 0.01, plinth_h + h), (w + 0.08, 0.085, 0.075), bevel=0.018, mat=mats["wood"])
    for side in (-1, 1):
        add_bevel_box(f"SidePost_{side}", (side * (w * 0.5), 0, plinth_h + h * 0.5), (0.07, 0.085, h), bevel=0.015, mat=mats["wood"])

    roof_h = 0.54
    add_gable_prism("Gable", w, d, roof_h, plinth_h + h - 0.01, mats["wall"], bevel=0.015)
    add_pitched_roof("Roof", w, d, roof_h, plinth_h + h - 0.02, 0.16, 0.13, 0.09, mats, panel_rows=3)

    # Wide double barn doors
    add_cozy_door("BarnDoors", (0, -d * 0.5 - 0.01, plinth_h), 0.54, 0.48, mats, double=True)

    # Shallow low-relief wooden fox plaque centered on front gable!
    add_shallow_fox_plaque((0, -d * 0.5, plinth_h + h + 0.23), 0.98, mats)

    # Two cute minimalist wooden crates beside the right wall
    for i, cy in enumerate((-0.18, 0.12)):
        cx = w * 0.5 + 0.15
        cz = 0.125
        add_bevel_box(f"Crate_{i}", (cx, cy, cz), (0.23, 0.23, 0.23), bevel=0.020, mat=mats["crate"])
        add_bevel_box(f"CrateTrim_{i}", (cx, cy, cz), (0.245, 0.04, 0.245), bevel=0.008, mat=mats["wood_dark"])

    finalize_and_export("FluffyWarehouse", os.path.join(OUT_DIR, "warehouse.glb"))


build_house()
build_house_clay()
build_warehouse()
