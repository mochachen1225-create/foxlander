"""
Fox Lander 2D -> 3D Preprocessor (No GPU Required)
--------------------------------------------------
Removes faint semi-transparent alpha edge noise (alpha < 200), flattens onto a pure
solid white background, and resizes to 1024x1024 PNG so TRELLIS produces clean 3D meshes
without floating black artifacts.

Usage:
  python tools/windows-3d-pipeline/preprocess_2d.py
  python tools/windows-3d-pipeline/preprocess_2d.py --input path/to/in --output path/to/out
"""

import argparse
import glob
import os
from pathlib import Path
from PIL import Image


def clean_to_white_bg(src_path: str, dst_path: str, max_size: int = 1024, alpha_threshold: int = 200) -> Image.Image:
    img = Image.open(src_path).convert("RGBA")
    pix = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = pix[x, y]
            if a < alpha_threshold:
                pix[x, y] = (255, 255, 255, 0)
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    flat = Image.alpha_composite(bg, img).convert("RGB")
    flat.thumbnail((max_size, max_size), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    flat.save(dst_path, "PNG")
    return flat


def main():
    script_dir = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description="Clean 2D art to pure white 1024x1024 PNG for TRELLIS 3D.")
    parser.add_argument("--input", default=str(script_dir / "input_2d"), help="Input folder of 2D images")
    parser.add_argument("--output", default=str(script_dir / "work_tmp" / "clean_2d"), help="Output folder")
    parser.add_argument("--size", type=int, default=1024, help="Max dimension (default: 1024)")
    parser.add_argument("--alpha-threshold", type=int, default=200, help="Alpha cutoff (default: 200)")
    args = parser.parse_args()

    os.makedirs(args.input, exist_ok=True)
    os.makedirs(args.output, exist_ok=True)

    img_paths = []
    for ext in ("*.png", "*.jpg", "*.jpeg", "*.webp"):
        img_paths.extend(glob.glob(os.path.join(args.input, ext)))
    img_paths = sorted(img_paths)

    if not img_paths:
        print(f"No images found in: {args.input}")
        print("Put 2D design images (e.g. house_clay.png, fox_adult_p1.png) into input_2d/ and re-run.")
        return

    print(f"Found {len(img_paths)} image(s) in {args.input}")
    for idx, src in enumerate(img_paths, 1):
        stem = Path(src).stem
        dst = os.path.join(args.output, f"{stem}.png")
        clean_to_white_bg(src, dst, max_size=args.size, alpha_threshold=args.alpha_threshold)
        print(f"[{idx}/{len(img_paths)}] Cleaned -> {dst}")

    print(f"\nDone! Clean white-background images saved to: {args.output}")


if __name__ == "__main__":
    main()
