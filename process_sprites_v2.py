import os
import numpy as np
from PIL import Image

SRC_DIR = r"C:\Users\denej\Desktop\GOATED\sprites_v2"
OUT_DIRS = [
    r"C:\Users\denej\Desktop\Vibecoding\GOATED\public\sprites",
    r"c:\Users\denej\Documents\antigravity\resilient-noether\goated\public\sprites",
]
for d in OUT_DIRS:
    os.makedirs(d, exist_ok=True)

CELL = 320
COLS = 4
ROWS = 4

def remove_green_chroma(img: Image.Image) -> Image.Image:
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    r, g, b, a = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2], rgba[:, :, 3]
    max_rb = np.maximum(r, b)
    green_excess = g - max_rb

    alpha = np.where(
        (green_excess > 60) & (g > 110),
        0.0,
        np.where(
            (green_excess > 20) & (g > 82),
            np.clip(1.0 - (green_excess - 20) / 40.0, 0.0, 1.0),
            1.0,
        ),
    )

    # Despill green fringe cleanly
    spill = (green_excess > 8) & (alpha > 0)
    g_out = np.where(spill, np.minimum(g, max_rb + 4), g)

    out = np.stack([r, g_out, b, alpha * 255.0], axis=-1)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")

def process_fighter(name: str):
    src_path = os.path.join(SRC_DIR, f"{name}.jpeg")
    im = Image.open(src_path).convert("RGBA")
    w, h = im.size
    cw, ch = w // COLS, h // ROWS

    # Pass 1: crop all 16 frames & measure idle height so ALL poses share true consistent scale
    cropped_frames = []
    for row in range(ROWS):
        for col in range(COLS):
            cell = im.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
            keyed = remove_green_chroma(cell)
            arr = np.array(keyed)
            ys, xs = np.where(arr[:, :, 3] > 28)
            if len(xs) == 0:
                cropped_frames.append(None)
                continue
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            cropped_frames.append(keyed.crop((x0, y0, x1, y1)))

    # Reference standing scale from idle frame 0 so crouch/sweep/KO stay true-to-size!
    ref_h = cropped_frames[0].size[1]
    base_scale = (CELL - 34) / ref_h

    atlas = Image.new("RGBA", (CELL * COLS, CELL * ROWS), (0, 0, 0, 0))
    for idx, frame in enumerate(cropped_frames):
        if frame is None:
            continue
        row, col = divmod(idx, COLS)
        bw, bh = frame.size
        # Keep true proportions; only clamp if a wide pose (e.g. sweep/KO) exceeds cell bounds
        scale = min(base_scale, (CELL - 12) / bw, (CELL - 14) / bh)
        nw = max(1, int(round(bw * scale)))
        nh = max(1, int(round(bh * scale)))
        resized = frame.resize((nw, nh), Image.Resampling.NEAREST)

        # Anchor bottom center firmly on the floor baseline
        dst_x = col * CELL + (CELL - nw) // 2
        dst_y = row * CELL + (CELL - 6 - nh)
        atlas.paste(resized, (dst_x, dst_y), resized)

    fid = name.lower()
    for d in OUT_DIRS:
        out_path = os.path.join(d, f"{fid}.png")
        atlas.save(out_path, "PNG")
        print(f"Saved 4x4 atlas: {out_path} ({atlas.size[0]}x{atlas.size[1]})")

if __name__ == "__main__":
    for name in ["Danya", "Dasha", "Karina", "Maxim", "Rustam", "Yulia"]:
        process_fighter(name)
