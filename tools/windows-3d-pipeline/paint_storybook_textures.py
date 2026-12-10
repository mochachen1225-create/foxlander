"""
Fox Lander — Hand-Painted Storybook Gouache / Watercolor Texture Generator
--------------------------------------------------------------------------
Generates crisp, warm, painterly 1024x1024 seamless storybook textures inspired by
Cats & Soup: Fluffy Town (瑪琅鎮) for use in Blender crafted 3D buildings & foxes.
"""

import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(SCRIPT_DIR, "work_tmp", "storybook_tex")
os.makedirs(TEX_DIR, exist_ok=True)


def make_noise(size, scale=16, seed=42):
    rng = np.random.default_rng(seed)
    small = rng.random((scale, scale), dtype=np.float32)
    img = Image.fromarray((small * 255).astype(np.uint8), mode="L").resize((size, size), Image.BICUBIC)
    return np.asarray(img, dtype=np.float32) / 255.0


def fbm(size, octaves=(8, 24, 64), weights=(0.55, 0.30, 0.15), seed=42):
    acc = np.zeros((size, size), dtype=np.float32)
    for idx, (sc, w) in enumerate(zip(octaves, weights)):
        acc += make_noise(size, sc, seed + idx * 17) * w
    return acc


def save_rgb(arr, name):
    path = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    img.save(path, "PNG")
    return path


def paint_plaster(name, base_rgb, tint_rgb, seed=10):
    """Warm hand-painted gouache plaster with soft watercolor washes & subtle paper grain."""
    S = 1024
    n1 = fbm(S, (6, 18, 48), (0.6, 0.28, 0.12), seed=seed)
    n2 = fbm(S, (12, 36, 96), (0.5, 0.3, 0.2), seed=seed + 99)
    # Soft vertical warmth gradient (slightly warmer/richer near bottom for grounded cozy AO)
    grad_y = np.linspace(0.0, 1.0, S, dtype=np.float32)[:, None]
    mix = np.clip(n1 * 0.75 + grad_y * 0.22, 0.0, 1.0)[:, :, None]
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    tint = np.array(tint_rgb, dtype=np.float32)[None, None, :]
    col = base * (1.0 - mix * 0.45) + tint * (mix * 0.45)
    # Subtle painterly paper tooth
    col += (n2[:, :, None] - 0.5) * 14.0
    return save_rgb(col, name)


def paint_roof_tiles(name, base_rgb=(232, 128, 86), alt_rgb=(210, 102, 66), line_rgb=(128, 62, 42), seed=21):
    """Cozy storybook hand-painted rounded terracotta roof tiles with soft watercolor variation & ink edges."""
    S = 1024
    img = Image.new("RGB", (S, S), base_rgb)
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(seed)

    rows = 8
    cols = 6
    rh = S // rows
    cw = S // cols

    for r in range(rows + 1):
        y0 = r * rh
        offset = (cw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 2):
            x0 = c * cw + offset
            # Gentle pastel tile-to-tile variation
            t = float(rng.uniform(0.0, 1.0))
            jitter = rng.uniform(-10, 10, size=3)
            tile_col = tuple(
                int(np.clip(base_rgb[i] * (1 - t) + alt_rgb[i] * t + jitter[i], 0, 255))
                for i in range(3)
            )
            hi_col = tuple(min(255, v + 18) for v in tile_col)
            # Rounded storybook shingle tile
            pad = 4
            bbox = [x0 + pad, y0 - 10, x0 + cw - pad, y0 + rh + 6]
            draw.rounded_rectangle(bbox, radius=26, fill=tile_col, outline=line_rgb, width=5)
            # Soft top warm highlight stroke inside each tile
            draw.rounded_rectangle(
                [x0 + pad + 10, y0 + 4, x0 + cw - pad - 10, y0 + 28],
                radius=10,
                fill=hi_col,
            )

    # Blend subtle watercolor wash over tiles so it feels hand-painted, not vector flat
    arr = np.asarray(img.filter(ImageFilter.GaussianBlur(radius=0.7)), dtype=np.float32)
    wash = fbm(S, (8, 24, 64), (0.55, 0.30, 0.15), seed=seed + 5)[:, :, None]
    arr = arr * (0.90 + wash * 0.20)
    return save_rgb(arr, name)


def paint_wood(name, base_rgb=(188, 134, 88), dark_rgb=(136, 88, 54), seed=33):
    """Warm hand-painted storybook timber with soft painterly wood planks & subtle grain."""
    S = 1024
    # Elongated noise along X for soft wood brush strokes
    rng = np.random.default_rng(seed)
    grain_small = rng.random((12, 96), dtype=np.float32)
    grain = np.asarray(
        Image.fromarray((grain_small * 255).astype(np.uint8), mode="L").resize((S, S), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0
    wash = fbm(S, (6, 20, 48), (0.6, 0.25, 0.15), seed=seed + 11)
    mix = np.clip(grain * 0.65 + wash * 0.35, 0.0, 1.0)[:, :, None]
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    dark = np.array(dark_rgb, dtype=np.float32)[None, None, :]
    col = base * (1.0 - mix * 0.42) + dark * (mix * 0.42)

    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    # Subtle hand-drawn plank seams
    for p in range(1, 6):
        y = int(p * S / 6)
        draw.line([(0, y), (S, y)], fill=(112, 72, 44), width=4)
        draw.line([(0, y + 4), (S, y + 4)], fill=(208, 156, 108), width=2)
    return save_rgb(np.asarray(img, dtype=np.float32), name)


def paint_stone(name, base_rgb=(198, 194, 184), shade_rgb=(156, 152, 142), seed=44):
    """Soft pastel cobblestone / river-stone gouache texture."""
    S = 1024
    n = fbm(S, (10, 28, 72), (0.55, 0.30, 0.15), seed=seed)[:, :, None]
    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    shade = np.array(shade_rgb, dtype=np.float32)[None, None, :]
    col = base * (1.0 - n * 0.38) + shade * (n * 0.38)
    return save_rgb(col, name)


def paint_fox_fur(name, main_rgb, warm_rgb, seed=55):
    """Soft hand-painted watercolor fox fur texture with gentle directional fur strokes."""
    S = 1024
    rng = np.random.default_rng(seed)
    # Soft vertical painterly fur strokes
    strokes = rng.random((48, 14), dtype=np.float32)
    st_arr = np.asarray(
        Image.fromarray((strokes * 255).astype(np.uint8), mode="L").resize((S, S), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0
    wash = fbm(S, (6, 18, 48), (0.6, 0.25, 0.15), seed=seed + 7)
    mix = np.clip(st_arr * 0.55 + wash * 0.45, 0.0, 1.0)[:, :, None]
    main = np.array(main_rgb, dtype=np.float32)[None, None, :]
    warm = np.array(warm_rgb, dtype=np.float32)[None, None, :]
    col = main * (1.0 - mix * 0.36) + warm * (mix * 0.36)
    return save_rgb(col, name)


def main():
    paint_plaster("plaster_cream.png", (252, 243, 224), (235, 214, 186), seed=10)
    paint_plaster("plaster_clay.png", (245, 186, 156), (222, 148, 118), seed=14)
    paint_roof_tiles("roof_terracotta.png", (234, 134, 92), (212, 106, 68), (132, 66, 44), seed=21)
    paint_roof_tiles("roof_barn.png", (226, 126, 84), (198, 98, 62), (124, 62, 42), seed=25)
    paint_wood("wood_warm.png", (192, 138, 92), (140, 92, 56), seed=33)
    paint_wood("wood_dark.png", (142, 96, 60), (98, 62, 38), seed=37)
    paint_stone("stone_cozy.png", (202, 198, 188), (158, 154, 144), seed=44)
    paint_fox_fur("fox_fur_p1.png", (244, 158, 90), (222, 118, 56), seed=55)
    paint_fox_fur("fox_fur_elder.png", (232, 174, 128), (206, 142, 98), seed=59)
    paint_fox_fur("fox_fur_p2.png", (134, 184, 236), (98, 148, 206), seed=63)
    paint_fox_fur("fox_cream.png", (255, 248, 236), (242, 228, 206), seed=67)
    print(f"[OK] Generated 11 hand-painted storybook gouache textures in {TEX_DIR}")


if __name__ == "__main__":
    main()
