import os
import numpy as np
from PIL import Image

RAW_DIR = r"C:\Users\denej\.gemini\antigravity\brain\053459fe-d7c6-4be9-9033-576b8772eb49"
OUT_DIR = r"c:\Users\denej\Documents\antigravity\resilient-noether\goated\public\sprites"
os.makedirs(OUT_DIR, exist_ok=True)

CELL_W = 320
CELL_H = 320
COLS = 4
ROWS = 2

def find_latest(prefix: str) -> str:
    matches = [
        os.path.join(RAW_DIR, f)
        for f in os.listdir(RAW_DIR)
        if f.startswith(prefix) and f.endswith((".jpg", ".png"))
    ]
    if not matches:
        raise FileNotFoundError(f"No file starting with {prefix} in {RAW_DIR}")
    matches.sort(key=os.path.getmtime, reverse=True)
    return matches[0]

def remove_green_chroma(img: Image.Image) -> Image.Image:
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    r, g, b, a = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2], rgba[:, :, 3]

    # Classic green-screen key with soft edge falloff + despill
    max_rb = np.maximum(r, b)
    green_excess = g - max_rb

    # Strong pure green -> fully transparent
    alpha = np.where(
        (green_excess > 60) & (g > 110),
        0.0,
        np.where(
            (green_excess > 22) & (g > 85),
            np.clip(1.0 - (green_excess - 22) / 38.0, 0.0, 1.0),
            1.0,
        ),
    )

    # Despill green fringe on semi-transparent & dark border pixels
    spill = (green_excess > 10) & (alpha > 0)
    g_out = np.where(spill, np.minimum(g, max_rb + 6), g)

    out = np.stack([r, g_out, b, alpha * 255.0], axis=-1)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")

def process_sheet(fighter_id: str):
    src = find_latest(f"{fighter_id}_spritesheet")
    print(f"Processing {fighter_id}: {src}")
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    cw, ch = w // COLS, h // ROWS

    atlas = Image.new("RGBA", (CELL_W * COLS, CELL_H * ROWS), (0, 0, 0, 0))

    for row in range(ROWS):
        for col in range(COLS):
            box = (col * cw, row * ch, (col + 1) * cw, (row + 1) * ch)
            cell = im.crop(box)
            keyed = remove_green_chroma(cell)
            arr = np.array(keyed)
            mask = arr[:, :, 3] > 28

            ys, xs = np.where(mask)
            if len(xs) == 0:
                print(f"  WARNING: empty cell ({row},{col}) for {fighter_id}")
                continue

            x0, x1 = xs.min(), xs.max() + 1
            y0, y1 = ys.min(), ys.max() + 1
            cropped = keyed.crop((x0, y0, x1, y1))

            # Fit inside CELL_W x CELL_H while keeping generous feet-aligned scale
            bw, bh = cropped.size
            max_h = CELL_H - 18
            max_w = CELL_W - 14
            scale = min(max_w / bw, max_h / bh)
            nw = max(1, int(round(bw * scale)))
            nh = max(1, int(round(bh * scale)))
            resized = cropped.resize((nw, nh), Image.Resampling.NEAREST)

            # Anchor bottom center so every pose stands firmly on the floor
            dst_x = col * CELL_W + (CELL_W - nw) // 2
            dst_y = row * CELL_H + (CELL_H - 6 - nh)
            atlas.paste(resized, (dst_x, dst_y), resized)

    out_path = os.path.join(OUT_DIR, f"{fighter_id}.png")
    atlas.save(out_path, "PNG")
    print(f"  Saved {out_path} ({atlas.size[0]}x{atlas.size[1]})")

if __name__ == "__main__":
    for fid in ["danya", "dasha", "karina", "maxim", "rustam", "yulia"]:
        process_sheet(fid)
