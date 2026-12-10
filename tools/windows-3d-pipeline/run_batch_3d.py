"""
Fox Lander — Local Pure-Commercial Batch 2D -> 3D (.glb) Runner (Windows / Linux)
---------------------------------------------------------------------------------
Pipeline:
  1. Clean 2D image (strip alpha < 200 noise, composite pure white bg, resize <= 1024)
  2. Microsoft TRELLIS (MIT, mesh-only — zero nvdiffrast / diff-gaussian-rasterization / kaolin)
  3. Blender headless decimate + Smart UV unwrap + Cycles EMIT bake -> matte .glb
  4. Auto-route output:
     - fox_*.png -> assets/models/characters/<stem>.glb (higher detail: 30% faces, 1024px tex)
     - others    -> assets/models/buildings/<stem>.glb  (rough low-poly: 15% faces, 512px tex)

Usage:
  tools\\windows-3d-pipeline\\.venv\\Scripts\\python.exe tools\\windows-3d-pipeline\\run_batch_3d.py
"""

import argparse
import gc
import glob
import os
import shutil
import subprocess
import sys
import time
import types
from pathlib import Path


def find_blender(explicit_path: str | None = None) -> str:
    if explicit_path and os.path.isfile(explicit_path):
        return explicit_path
    found = shutil.which("blender")
    if found:
        return found
    # Common Windows install paths
    win_candidates = sorted(
        glob.glob(r"C:\Program Files\Blender Foundation\Blender*\blender.exe"),
        reverse=True,
    )
    if win_candidates:
        return win_candidates[0]
    # Common macOS path
    mac_path = "/Applications/Blender.app/Contents/MacOS/Blender"
    if os.path.isfile(mac_path):
        return mac_path
    raise FileNotFoundError(
        "Blender executable not found. Please install Blender 4.x or pass --blender <path/to/blender.exe>"
    )


def install_kaolin_shim():
    """Lightweight shim so TRELLIS flexicubes.py runs without non-commercial NVIDIA kaolin."""
    kaolin = types.ModuleType("kaolin")
    kaolin_utils = types.ModuleType("kaolin.utils")
    kaolin_testing = types.ModuleType("kaolin.utils.testing")
    kaolin_testing.check_tensor = lambda *a, **kw: True
    sys.modules.update(
        {
            "kaolin": kaolin,
            "kaolin.utils": kaolin_utils,
            "kaolin.utils.testing": kaolin_testing,
        }
    )


def main():
    script_dir = Path(__file__).resolve().parent
    repo_root = script_dir.parent.parent

    parser = argparse.ArgumentParser(description="Fox Lander local TRELLIS + Blender batch 2D -> 3D (.glb) runner")
    parser.add_argument("--input", default=str(script_dir / "input_2d"), help="Input folder of 2D images")
    parser.add_argument("--models-root", default=str(repo_root / "assets" / "models"), help="Output assets/models root")
    parser.add_argument("--building-faces", type=int, default=5000, help="Target face count for buildings (default: 5000)")
    parser.add_argument("--character-faces", type=int, default=6000, help="Target face count for foxes (default: 6000)")
    parser.add_argument("--building-tex", type=int, default=1024, choices=[256, 512, 1024, 2048], help="Texture size for buildings")
    parser.add_argument("--character-tex", type=int, default=1024, choices=[256, 512, 1024, 2048], help="Texture size for foxes")
    parser.add_argument("--seed", type=int, default=42, help="TRELLIS random seed (default: 42)")
    parser.add_argument("--only", default=None, help="Only process a single stem (e.g. house_clay or fox_adult_p1)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing .glb files")
    parser.add_argument("--blender", default=None, help="Path to blender executable")
    args = parser.parse_args()

    # Check TRELLIS directory
    trellis_dir = script_dir / "TRELLIS"
    if not trellis_dir.is_dir():
        raise FileNotFoundError(
            f"TRELLIS not found at {trellis_dir}. Please run setup_windows.ps1 first."
        )

    blender_exe = find_blender(args.blender)
    print(f"[OK] Blender: {blender_exe}")

    # Import heavy ML libs after CLI checks
    import numpy as np
    import torch
    import trimesh
    from huggingface_hub import snapshot_download

    sys.path.insert(0, str(script_dir))
    from preprocess_2d import clean_to_white_bg

    if not torch.cuda.is_available():
        raise RuntimeError(
            "CUDA GPU not available in PyTorch. TRELLIS requires an NVIDIA CUDA GPU.\n"
            "If this Windows PC has no NVIDIA GPU, run preprocess_2d.py locally and use docs/trellis_batch_3d.ipynb on Colab."
        )

    print(f"[OK] CUDA GPU: {torch.cuda.get_device_name(0)}")

    os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "max_split_size_mb:128")
    os.environ["ATTN_BACKEND"] = "xformers"
    os.environ["SPCONV_ALGO"] = "native"
    sys.path.insert(0, str(trellis_dir))
    install_kaolin_shim()

    from trellis.pipelines import TrellisImageTo3DPipeline

    # Gather input images
    img_paths = []
    for ext in ("*.png", "*.jpg", "*.jpeg", "*.webp"):
        img_paths.extend(glob.glob(os.path.join(args.input, ext)))
    img_paths = sorted(img_paths)

    if args.only:
        img_paths = [p for p in img_paths if Path(p).stem == args.only]

    if not img_paths:
        print(f"No matching 2D images found in: {args.input}")
        return

    work_tmp = script_dir / "work_tmp"
    clean_dir = work_tmp / "clean_2d"
    raw_ply_dir = work_tmp / "raw_ply"
    ckpt_dir = script_dir / "trellis_ckpt"
    clean_dir.mkdir(parents=True, exist_ok=True)
    raw_ply_dir.mkdir(parents=True, exist_ok=True)
    ckpt_dir.mkdir(parents=True, exist_ok=True)

    buildings_out = Path(args.models_root) / "buildings"
    characters_out = Path(args.models_root) / "characters"
    buildings_out.mkdir(parents=True, exist_ok=True)
    characters_out.mkdir(parents=True, exist_ok=True)

    if not (ckpt_dir / "pipeline.json").is_file():
        print("Loading microsoft/TRELLIS-image-large (first run downloads weights into trellis_ckpt/) ...")
        snapshot_download("microsoft/TRELLIS-image-large", local_dir=str(ckpt_dir))
    else:
        print(f"[OK] Using cached local TRELLIS weights at {ckpt_dir}")
    pipeline = TrellisImageTo3DPipeline.from_pretrained(str(ckpt_dir))
    pipeline.cuda()
    print("[OK] TRELLIS model loaded on GPU!")

    bake_script = str(script_dir / "blender_bake_glb.py")

    def export_raw_vertex_color_ply(mesh_result, gs_result, out_ply: str):
        from scipy.spatial import cKDTree

        verts = mesh_result.vertices.detach().cpu().numpy()
        faces = mesh_result.faces.detach().cpu().numpy()
        vcolors = None

        # 1) Check if mesh itself already has non-black vertex_attrs (auto-handle [-1, 1] or [0, 255])
        if getattr(mesh_result, "vertex_attrs", None) is not None:
            attrs = mesh_result.vertex_attrs.detach().cpu().numpy()
            rgb = attrs[:, :3].astype(np.float32)
            rmin, rmax = float(rgb.min()), float(rgb.max())
            print(f"    [INFO] vertex_attrs shape={attrs.shape}, rgb range=[{rmin:.3f}, {rmax:.3f}]")
            if rmin < -0.05 and rmax <= 1.5:
                rgb = (rgb + 1.0) * 0.5
            elif rmax > 2.0:
                rgb = rgb / 255.0
            rgb = np.clip(rgb, 0.0, 1.0)
            if float(rgb.max()) > 0.02:
                alpha = np.ones((rgb.shape[0], 1), dtype=np.float32)
                vcolors = (np.concatenate([rgb, alpha], axis=1) * 255).astype(np.uint8)
                print(f"    [Color] Using mesh vertex_attrs (mean RGB: {rgb.mean(axis=0).round(3)})")

        # 2) TRELLIS v1 stores real color in outputs['gaussian'][0] (pure MIT, zero nvdiffrast/rasterizer!)
        if vcolors is None and gs_result is not None:
            gs_xyz = gs_result.get_xyz.detach().cpu().numpy()
            fdc = gs_result._features_dc.detach().cpu().numpy()
            if fdc.ndim == 3:
                dc_rgb = fdc[:, :, 0] if fdc.shape[1] == 3 else fdc[:, 0, :]
            else:
                dc_rgb = fdc[:, :3]
            SH_C0 = 0.28209479177387814
            gs_rgb = np.clip(dc_rgb * SH_C0 + 0.5, 0.0, 1.0)

            gs_opa = gs_result.get_opacity.detach().cpu().numpy().reshape(-1)
            mask = gs_opa > 0.1
            if int(mask.sum()) >= 64:
                gs_xyz = gs_xyz[mask]
                gs_rgb = gs_rgb[mask]
                gs_opa = gs_opa[mask]

            k = min(8, len(gs_xyz))
            tree = cKDTree(gs_xyz)
            dists, idxs = tree.query(verts, k=k, workers=-1)
            if k == 1:
                dists = dists[:, None]
                idxs = idxs[:, None]
            weights = (gs_opa[idxs] / (dists + 1e-4)).astype(np.float32)
            weights /= np.maximum(weights.sum(axis=1, keepdims=True), 1e-8)
            rgb = np.sum(gs_rgb[idxs] * weights[:, :, None], axis=1)
            rgb = np.clip(rgb, 0.0, 1.0)
            alpha = np.ones((rgb.shape[0], 1), dtype=np.float32)
            vcolors = (np.concatenate([rgb, alpha], axis=1) * 255).astype(np.uint8)
            print(f"    [Color] Sampled from TRELLIS Gaussian (k={k}, mean RGB: {rgb.mean(axis=0).round(3)})")

        if vcolors is None:
            raise RuntimeError("No vertex colors found in mesh or gaussian output; aborting to avoid black texture.")

        # Keep TRELLIS native Z-up coordinates so Blender (Z-up) imports upright
        # and Blender's glTF exporter performs the single Z-up -> Y-up conversion.
        tm = trimesh.Trimesh(vertices=verts, faces=faces, vertex_colors=vcolors, process=False)
        tm.export(out_ply)

    done, skipped, failed = 0, 0, []
    print(f"\nProcessing {len(img_paths)} asset(s)...")

    for idx, src in enumerate(img_paths, 1):
        stem = Path(src).stem
        is_character = stem.lower().startswith("fox_")
        out_dir = characters_out if is_character else buildings_out
        target_faces = args.character_faces if is_character else args.building_faces
        tex_size = args.character_tex if is_character else args.building_tex
        out_glb = str(out_dir / f"{stem}.glb")

        if (not args.force) and os.path.exists(out_glb):
            print(f"[{idx}/{len(img_paths)}] SKIP (exists): {out_glb}")
            skipped += 1
            continue

        t0 = time.time()
        try:
            clean_path = str(clean_dir / f"{stem}_clean.png")
            raw_ply = str(raw_ply_dir / f"{stem}_raw.ply")

            img = clean_to_white_bg(src, clean_path, max_size=1024)
            with torch.inference_mode():
                outputs = pipeline.run(img, seed=args.seed, formats=["mesh", "gaussian"])
            export_raw_vertex_color_ply(outputs["mesh"][0], outputs["gaussian"][0], raw_ply)
            del outputs
            gc.collect()
            torch.cuda.empty_cache()

            cmd = [
                blender_exe,
                "--background",
                "--python",
                bake_script,
                "--",
                raw_ply,
                out_glb,
                str(target_faces),
                str(tex_size),
                "smooth" if is_character else "flat",
            ]
            res = subprocess.run(cmd, capture_output=True, text=True)
            if res.stdout:
                for line in res.stdout.splitlines():
                    if any(k in line for k in ("[INFO]", "[WARN]", "[OK]")):
                        print("   ", line)
            if res.returncode != 0 or not os.path.exists(out_glb):
                raise RuntimeError((res.stderr or res.stdout)[-500:])

            mb = os.path.getsize(out_glb) / (1024 * 1024)
            kind = "character" if is_character else "building"
            print(f"[{idx}/{len(img_paths)}] OK [{kind}]: {stem}.glb ({mb:.2f} MB, {time.time() - t0:.1f}s)")
            done += 1
        except Exception as ex:
            print(f"[{idx}/{len(img_paths)}] FAIL: {stem} -> {ex}")
            failed.append((stem, str(ex)))

    print(f"\n=== Batch Complete: {done} generated | {skipped} skipped | {len(failed)} failed ===")
    if failed:
        for stem, err in failed:
            print(f"  - {stem}: {err}")


if __name__ == "__main__":
    main()
