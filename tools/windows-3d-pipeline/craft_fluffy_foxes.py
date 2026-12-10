"""
Fox Lander — Blender Fluffy Town Rich Painterly Pure-Animal Fox Crafter (v3)
----------------------------------------------------------------------------
Upgrades the pure-animal Fluffy Town foxes with:
  - Hand-painted 1024px gouache fur textures (warm painterly fur strokes instead of plain plastic color!)
  - Richer storybook fur sculpting: layered fluffy cheek tufts, cute forehead hair tuft,
    cozy chest ruff, crisp dark-brown 'w' smile, sparkling dot eyes, flush pastel pink blush,
    seamless curved big white-tipped tail, and soft rounded cocoa paw pads!
"""

import math
import os
import bmesh
import bpy
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets", "models", "characters")
TEX_DIR = os.path.join(SCRIPT_DIR, "work_tmp", "storybook_tex")
os.makedirs(OUT_DIR, exist_ok=True)


def srgb_to_linear(hex_rgb):
    r = ((hex_rgb >> 16) & 255) / 255.0
    g = ((hex_rgb >> 8) & 255) / 255.0
    b = (hex_rgb & 255) / 255.0
    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (conv(r), conv(g), conv(b), 1.0)


def make_mat(name, hex_rgb=0xFFFFFF, tex_file=None, roughness=0.88, metallic=0.0, emission_strength=0.0):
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
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        col = srgb_to_linear(hex_rgb)
        bsdf.inputs["Base Color"].default_value = col
        if emission_strength > 0 and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = col
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def apply_spherical_uv(obj, scale=1.4):
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            u = (math.atan2(v.x, v.y) / (2 * math.pi) + 0.5) * scale
            w = (v.z + 0.5) * scale
            uv_layer[li].uv = (u, w)


def add_sphere(name, loc, scale, rot_deg=(0, 0, 0), mat=None, segs=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    apply_spherical_uv(obj)
    bpy.ops.object.shade_smooth()
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_seamless_tube(name, ring_specs, mat_a, mat_b=None, split_index=None, segs=20):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_a)
    if mat_b is not None:
        obj.data.materials.append(mat_b)

    bm = bmesh.new()
    rings = []
    n = len(ring_specs)
    for i, (center_xyz, rx, ry) in enumerate(ring_specs):
        c = Vector(center_xyz)
        if i == 0:
            tangent = (Vector(ring_specs[1][0]) - c).normalized()
        elif i == n - 1:
            tangent = (c - Vector(ring_specs[i - 1][0])).normalized()
        else:
            tangent = (Vector(ring_specs[i + 1][0]) - Vector(ring_specs[i - 1][0])).normalized()

        up_ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        side_x = up_ref.cross(tangent).normalized()
        side_y = tangent.cross(side_x).normalized()

        ring_verts = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            pt = c + side_x * (math.cos(ang) * rx) + side_y * (math.sin(ang) * ry)
            ring_verts.append(bm.verts.new(pt))
        rings.append(ring_verts)

    v_start = bm.verts.new(Vector(ring_specs[0][0]))
    v_end = bm.verts.new(Vector(ring_specs[-1][0]))

    for s in range(segs):
        ns = (s + 1) % segs
        f0 = bm.faces.new((v_start, rings[0][ns], rings[0][s]))
        f0.material_index = 0
        f1 = bm.faces.new((v_end, rings[-1][s], rings[-1][ns]))
        f1.material_index = 1 if (mat_b is not None and split_index is not None and (n - 1) >= split_index) else 0

    for i in range(n - 1):
        mat_idx = 1 if (mat_b is not None and split_index is not None and i >= split_index) else 0
        for s in range(segs):
            ns = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]))
            f.material_index = mat_idx

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Sub", "SUBSURF")
    mod.levels = 1
    bpy.ops.object.modifier_apply(modifier=mod.name)
    apply_spherical_uv(obj)
    bpy.ops.object.shade_smooth()
    return obj


def add_ear(name, side, head_loc, fur_mat, inner_mat, tip_mat):
    hx, hy, hz = head_loc
    base = Vector((hx + side * 0.132, hy + 0.015, hz + 0.135))
    mid = Vector((hx + side * 0.168, hy + 0.010, hz + 0.240))
    upper = Vector((hx + side * 0.188, hy + 0.005, hz + 0.312))
    tip = Vector((hx + side * 0.198, hy + 0.002, hz + 0.360))
    outer = add_seamless_tube(
        f"{name}_outer",
        [
            (base, 0.090, 0.048),
            (base.lerp(mid, 0.5), 0.084, 0.044),
            (mid, 0.068, 0.036),
            (upper, 0.042, 0.024),
            (tip, 0.014, 0.010),
        ],
        fur_mat,
        tip_mat,
        split_index=2,
        segs=18,
    )
    inner_base = Vector((hx + side * 0.130, hy - 0.022, hz + 0.155))
    inner_mid = Vector((hx + side * 0.160, hy - 0.022, hz + 0.232))
    inner_top = Vector((hx + side * 0.176, hy - 0.016, hz + 0.292))
    inner = add_seamless_tube(
        f"{name}_inner",
        [
            (inner_base, 0.054, 0.022),
            (inner_mid, 0.044, 0.018),
            (inner_top, 0.014, 0.010),
        ],
        inner_mat,
        segs=14,
    )
    return [outer, inner]


def add_head(head_loc, head_pitch_deg, mats, is_elder=False):
    hx, hy, hz = head_loc
    parts = []

    parts.append(add_sphere("HeadMain", (hx, hy, hz), (0.242, 0.222, 0.205), mat=mats["fur"]))
    # Cute sculpted little fur tuft on top of forehead!
    parts.append(add_sphere("CrownTuftA", (hx - 0.018, hy - 0.035, hz + 0.198), (0.042, 0.048, 0.065), (-18, -14, 0), mat=mats["fur"]))
    parts.append(add_sphere("CrownTuftB", (hx + 0.024, hy - 0.020, hz + 0.194), (0.034, 0.042, 0.052), (-12, 18, 0), mat=mats["fur"]))

    # Layered fluffy side cheek tufts (classic Cats & Soup storybook fox fluff!)
    for s in (-1, 1):
        parts.append(add_sphere(f"CheekTuftMain_{s}", (hx + s * 0.162, hy - 0.062, hz - 0.048), (0.125, 0.112, 0.088), (0, s * -12, s * 16), mat=mats["cream"]))
        parts.append(add_sphere(f"CheekTuftTip_{s}", (hx + s * 0.245, hy - 0.045, hz - 0.060), (0.062, 0.055, 0.048), (0, s * -22, s * 18), mat=mats["cream"]))
        parts.append(add_sphere(f"CheekFurUpper_{s}", (hx + s * 0.215, hy - 0.032, hz - 0.012), (0.065, 0.055, 0.046), (0, s * -15, 0), mat=mats["fur"]))

    parts.append(add_sphere("LowerFace", (hx, hy - 0.088, hz - 0.058), (0.192, 0.152, 0.102), mat=mats["cream"]))

    snout_mat = mats["frost"] if is_elder else mats["cream"]
    parts.append(add_sphere("Snout", (hx, hy - 0.212, hz - 0.048), (0.092, 0.118, 0.068), (8, 0, 0), mat=snout_mat))
    parts.append(add_sphere("SnoutBridge", (hx, hy - 0.180, hz - 0.014), (0.070, 0.100, 0.050), (14, 0, 0), mat=mats["fur"]))
    parts.append(add_sphere("Nose", (hx, hy - 0.318, hz - 0.032), (0.032, 0.026, 0.023), mat=mats["dark"]))

    # Cute subtle 'w' smile curve under nose
    for s in (-1, 1):
        parts.append(add_sphere(f"SmileInner_{s}", (hx + s * 0.020, hy - 0.296, hz - 0.074), (0.022, 0.012, 0.010), (0, s * 22, 0), mat=mats["dark"]))
        parts.append(add_sphere(f"SmileOuter_{s}", (hx + s * 0.042, hy - 0.285, hz - 0.068), (0.018, 0.010, 0.009), (0, s * -18, 0), mat=mats["dark"]))

    for s in (-1, 1):
        parts.append(add_sphere(f"Eye_{s}", (hx + s * 0.102, hy - 0.194, hz + 0.028), (0.031, 0.024, 0.037), (0, 0, s * -18), mat=mats["eye"]))
        parts.append(add_sphere(f"EyeSparkle_{s}", (hx + s * 0.094, hy - 0.213, hz + 0.043), (0.010, 0.008, 0.011), mat=mats["sparkle"]))
        parts.append(add_sphere(f"Blush_{s}", (hx + s * 0.156, hy - 0.152, hz - 0.032), (0.046, 0.014, 0.026), (0, 0, s * -34), mat=mats["blush"]))
        if is_elder:
            parts.append(add_sphere(f"Brow_{s}", (hx + s * 0.098, hy - 0.186, hz + 0.088), (0.042, 0.016, 0.015), (0, s * -12, s * -15), mat=mats["frost"]))

    parts.extend(add_ear("EarL", 1, head_loc, mats["fur"], mats["ear_inner"], mats["sock"]))
    parts.extend(add_ear("EarR", -1, head_loc, mats["fur"], mats["ear_inner"], mats["sock"]))

    if abs(head_pitch_deg) > 0.1:
        pivot = Vector(head_loc)
        rot_m = Euler((math.radians(head_pitch_deg), 0, 0), "XYZ").to_matrix().to_4x4()
        for o in parts:
            offset = o.location - pivot
            o.location = pivot + (rot_m @ offset)
            o.rotation_euler.rotate(rot_m)

    return parts


def add_seamless_tail(base_loc, pose, mats):
    bx, by, bz = base_loc
    if pose == "stand":
        rings = [
            ((bx, by + 0.02, bz + 0.00), 0.055, 0.055),
            ((bx, by + 0.11, bz + 0.01), 0.094, 0.096),
            ((bx, by + 0.23, bz + 0.05), 0.128, 0.132),
            ((bx, by + 0.34, bz + 0.13), 0.124, 0.130),
            ((bx, by + 0.42, bz + 0.23), 0.094, 0.098),
            ((bx, by + 0.46, bz + 0.32), 0.046, 0.048),
            ((bx, by + 0.48, bz + 0.37), 0.014, 0.014),
        ]
    else:
        rings = [
            ((bx, by + 0.02, bz + 0.00), 0.055, 0.055),
            ((bx, by + 0.12, bz + 0.02), 0.096, 0.096),
            ((bx, by + 0.25, bz + 0.07), 0.130, 0.126),
            ((bx, by + 0.38, bz + 0.13), 0.124, 0.122),
            ((bx, by + 0.48, bz + 0.20), 0.092, 0.088),
            ((bx, by + 0.55, bz + 0.26), 0.044, 0.042),
            ((bx, by + 0.59, bz + 0.30), 0.014, 0.014),
        ]
    return add_seamless_tube("FluffyTail", rings, mats["fur"], mats["cream"], split_index=3, segs=22)


def build_fox(pose, palette, is_elder, out_path):
    bpy.ops.wm.read_factory_settings(use_empty=True)

    mats = {
        "fur": make_mat("Fur", tex_file=palette["fur_tex"], roughness=0.88),
        "cream": make_mat("Cream", tex_file="fox_cream.png", roughness=0.90),
        "frost": make_mat("Frost", 0xFFFFFF, roughness=0.90),
        "sock": make_mat("Sock", palette["sock"], roughness=0.82),
        "blush": make_mat("Blush", 0xF7A6B2, roughness=0.92),
        "ear_inner": make_mat("EarInner", 0xFCE6D4, roughness=0.92),
        "dark": make_mat("Dark", 0x2F221C, roughness=0.45),
        "eye": make_mat("Eye", 0x1E1613, roughness=0.14),
        "sparkle": make_mat("Sparkle", 0xFFFFFF, roughness=0.1, emission_strength=0.65),
    }

    if pose == "stand":
        add_sphere("Torso", (0, 0.01, 0.35), (0.165, 0.155, 0.235), (-4, 0, 0), mat=mats["fur"])
        add_sphere("Belly", (0, -0.068, 0.34), (0.125, 0.112, 0.205), (-4, 0, 0), mat=mats["cream"])
        # Cozy layered chest ruff fluff
        add_sphere("ChestFluff", (0, -0.095, 0.490), (0.125, 0.095, 0.095), (10, 0, 0), mat=mats["cream"])
        for s in (-1, 1):
            add_sphere(f"ChestRuffSide_{s}", (s * 0.088, -0.078, 0.505), (0.062, 0.062, 0.058), mat=mats["cream"])
        add_sphere("Neck", (0, -0.01, 0.555), (0.112, 0.108, 0.092), mat=mats["fur"])

        for s in (-1, 1):
            add_seamless_tube(
                f"ForePaw_{s}",
                [
                    ((s * 0.125, -0.040, 0.475), 0.048, 0.048),
                    ((s * 0.130, -0.088, 0.425), 0.044, 0.044),
                    ((s * 0.122, -0.135, 0.370), 0.040, 0.040),
                    ((s * 0.114, -0.158, 0.335), 0.032, 0.032),
                ],
                mats["fur"],
                mats["sock"],
                split_index=1,
                segs=16,
            )

        for s in (-1, 1):
            add_sphere(f"Haunch_{s}", (s * 0.102, 0.015, 0.215), (0.088, 0.102, 0.112), mat=mats["fur"])
            add_seamless_tube(
                f"HindLeg_{s}",
                [
                    ((s * 0.096, 0.018, 0.210), 0.056, 0.056),
                    ((s * 0.096, 0.014, 0.135), 0.046, 0.046),
                    ((s * 0.096, 0.002, 0.055), 0.042, 0.044),
                    ((s * 0.096, -0.030, 0.025), 0.046, 0.058),
                ],
                mats["fur"],
                mats["sock"],
                split_index=1,
                segs=16,
            )
            add_sphere(f"HindPawPad_{s}", (s * 0.096, -0.042, 0.026), (0.048, 0.068, 0.028), mat=mats["sock"])

        add_head((0, -0.03, 0.715), 4, mats, is_elder=is_elder)
        add_seamless_tail((0, 0.11, 0.21), "stand", mats)
    else:
        add_sphere("Torso", (0, 0.04, 0.335), (0.148, 0.262, 0.140), (4, 0, 0), mat=mats["fur"])
        add_sphere("Chest", (0, -0.142, 0.355), (0.130, 0.142, 0.132), (-10, 0, 0), mat=mats["cream"])
        add_sphere("ChestFluff", (0, -0.220, 0.330), (0.098, 0.096, 0.088), mat=mats["cream"])
        for s in (-1, 1):
            add_sphere(f"ChestWalkRuff_{s}", (s * 0.080, -0.195, 0.350), (0.056, 0.060, 0.054), mat=mats["cream"])
        add_sphere("Belly", (0, 0.03, 0.275), (0.110, 0.205, 0.082), mat=mats["cream"])
        add_sphere("Neck", (0, -0.182, 0.455), (0.102, 0.106, 0.112), (-22, 0, 0), mat=mats["fur"])

        for s in (-1, 1):
            add_seamless_tube(
                f"FrontLeg_{s}",
                [
                    ((s * 0.086, -0.135, 0.300), 0.052, 0.052),
                    ((s * 0.086, -0.148, 0.200), 0.042, 0.042),
                    ((s * 0.086, -0.156, 0.105), 0.038, 0.038),
                    ((s * 0.086, -0.168, 0.038), 0.038, 0.044),
                    ((s * 0.086, -0.180, 0.020), 0.036, 0.046),
                ],
                mats["fur"],
                mats["sock"],
                split_index=1,
                segs=16,
            )
            add_sphere(f"FrontPawPad_{s}", (s * 0.086, -0.184, 0.022), (0.040, 0.052, 0.024), mat=mats["sock"])

        for s in (-1, 1):
            add_sphere(f"HindHaunch_{s}", (s * 0.092, 0.190, 0.275), (0.068, 0.096, 0.102), (-12, 0, 0), mat=mats["fur"])
            add_seamless_tube(
                f"HindLeg_{s}",
                [
                    ((s * 0.088, 0.205, 0.255), 0.052, 0.054),
                    ((s * 0.088, 0.228, 0.165), 0.040, 0.042),
                    ((s * 0.088, 0.218, 0.085), 0.037, 0.038),
                    ((s * 0.088, 0.202, 0.034), 0.038, 0.044),
                    ((s * 0.088, 0.192, 0.020), 0.036, 0.046),
                ],
                mats["fur"],
                mats["sock"],
                split_index=1,
                segs=16,
            )
            add_sphere(f"HindWalkPawPad_{s}", (s * 0.088, 0.188, 0.022), (0.040, 0.052, 0.024), mat=mats["sock"])

        add_head((0, -0.242, 0.575), 2, mats, is_elder=is_elder)
        add_seamless_tail((0, 0.265, 0.345), "walk", mats)

    bpy.ops.object.select_all(action="SELECT")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    fox = bpy.context.active_object
    fox.name = f"FluffyFox_{pose}"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bbox = [fox.matrix_world @ Vector(c) for c in fox.bound_box]
    min_z = min(v.z for v in bbox)
    cx = (min(v.x for v in bbox) + max(v.x for v in bbox)) * 0.5
    cy = (min(v.y for v in bbox) + max(v.y for v in bbox)) * 0.5
    fox.location = (-cx, -cy, -min_z)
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
    print(f"[OK] Crafted rich painterly Fluffy Town fox: {out_path} ({len(fox.data.polygons)} faces, {kb:.1f} KB)")


PALETTES = {
    "p1": {"fur_tex": "fox_fur_p1.png", "sock": 0x573B2E},
    "p1_elder": {"fur_tex": "fox_fur_elder.png", "sock": 0x6A4F40},
    "p2": {"fur_tex": "fox_fur_p2.png", "sock": 0x3D5570},
}

TARGETS = [
    ("stand", PALETTES["p1"], False, os.path.join(OUT_DIR, "fox_adult_p1.glb")),
    ("walk", PALETTES["p1"], False, os.path.join(OUT_DIR, "fox_adult_p1_walk.glb")),
    ("stand", PALETTES["p1_elder"], True, os.path.join(OUT_DIR, "fox_elder_p1.glb")),
    ("walk", PALETTES["p1_elder"], True, os.path.join(OUT_DIR, "fox_elder_p1_walk.glb")),
    ("stand", PALETTES["p2"], False, os.path.join(OUT_DIR, "fox_adult_p2.glb")),
    ("walk", PALETTES["p2"], False, os.path.join(OUT_DIR, "fox_adult_p2_walk.glb")),
]

for pose, pal, is_elder, path in TARGETS:
    build_fox(pose, pal, is_elder, path)
