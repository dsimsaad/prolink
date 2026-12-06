#!/usr/bin/env python3
"""Recolor ProLink green brand PNGs/icons to Lahore Blue (#2043C4).

Run inside a temporary virtualenv outside the project:
  python3 -m venv /tmp/prolink-recolor-venv
  /tmp/prolink-recolor-venv/bin/pip install pillow numpy
  /tmp/prolink-recolor-venv/bin/python web/scripts/recolor-logo.py
"""

from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

TARGET_RGB = np.array([0x20, 0x43, 0xC4], dtype=np.float32) / 255.0  # #2043C4
TARGET_HUE = 227.195  # degrees
TARGET_SAT = 0.8367
TARGET_VAL = 0.7686


def rgb_to_hsv_np(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    delta = maxc - minc

    h = np.zeros_like(maxc)
    mask = delta > 1e-6

    r_max = mask & (maxc == r)
    g_max = mask & (maxc == g) & ~r_max
    b_max = mask & (maxc == b) & ~r_max & ~g_max

    h[r_max] = (60.0 * (((g[r_max] - b[r_max]) / delta[r_max]) % 6.0))
    h[g_max] = (60.0 * (((b[g_max] - r[g_max]) / delta[g_max]) + 2.0))
    h[b_max] = (60.0 * (((r[b_max] - g[b_max]) / delta[b_max]) + 4.0))

    s = np.where(maxc > 1e-6, delta / np.maximum(maxc, 1e-6), 0.0)
    v = maxc
    return h, s, v


def hsv_to_rgb_np(h: np.ndarray, s: np.ndarray, v: np.ndarray) -> np.ndarray:
    h_mod = np.mod(h, 360.0) / 60.0
    i = np.floor(h_mod).astype(np.int32)
    f = h_mod - i
    p = v * (1.0 - s)
    q = v * (1.0 - s * f)
    t = v * (1.0 - s * (1.0 - f))

    r = np.zeros_like(v)
    g = np.zeros_like(v)
    b = np.zeros_like(v)

    for sector, (rv, gv, bv) in enumerate(
        [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    ):
        m = i == sector
        r[m], g[m], b[m] = rv[m], gv[m], bv[m]

    return np.stack([r, g, b], axis=-1)


def recolor_green_to_cobalt(img: Image.Image) -> tuple[Image.Image, dict[str, float]]:
    rgba = np.asarray(img.convert("RGBA"), dtype=np.float32) / 255.0
    rgb = rgba[..., :3]
    alpha = rgba[..., 3]

    h, s, v = rgb_to_hsv_np(rgb)

    # Identify green-range pixels, including subtle anti-aliased edge fringes
    green_mask = (alpha > 0.0) & (s > 0.015) & (h >= 60.0) & (h <= 195.0)
    strong_mask = (alpha > 0.7) & (s > 0.25) & (h >= 80.0) & (h <= 180.0)

    if not np.any(strong_mask):
        return img.copy(), {"rotated_pixels": 0.0}

    src_hue_median = float(np.median(h[strong_mask]))
    src_val_median = float(np.median(v[strong_mask]))
    src_sat_median = float(np.median(s[strong_mask]))

    # Rotate hue so the median primary green lands on #2043C4 (227.2 deg),
    # while keeping tonal variation between deep cobalt and bright cobalt-sky.
    hue_shift = TARGET_HUE - src_hue_median
    new_h = h.copy()
    new_s = s.copy()
    new_v = v.copy()

    # Keep relative hue variation tight in cobalt-sky range (216-228 deg) so
    # highlights land on crisp cobalt (#4F7BF2) without drifting toward periwinkle/indigo
    rel_h = (h[green_mask] - src_hue_median) * 0.35
    new_h[green_mask] = np.clip(TARGET_HUE + rel_h, 216.0, 228.5)

    # Calibrate value/saturation gently toward #2043C4 while preserving shading
    val_gain = np.clip(TARGET_VAL / max(src_val_median, 0.2), 0.9, 1.55)
    sat_gain = np.clip(TARGET_SAT / max(src_sat_median, 0.2), 0.85, 1.15)
    # Apply stronger calibration to solid interior pixels, gentler on near-white anti-aliased edges
    edge_weight = np.clip((s[green_mask] - 0.015) / 0.25, 0.0, 1.0)
    new_v[green_mask] = np.clip(
        v[green_mask] * (1.0 + (val_gain - 1.0) * edge_weight), 0.0, 1.0
    )
    new_s[green_mask] = np.clip(
        s[green_mask] * (1.0 + (sat_gain - 1.0) * edge_weight), 0.0, 1.0
    )

    out_rgb = hsv_to_rgb_np(new_h, new_s, new_v)
    out_rgba = np.concatenate([out_rgb, alpha[..., None]], axis=-1)
    out_u8 = np.clip(np.round(out_rgba * 255.0), 0, 255).astype(np.uint8)

    # Measure resulting median primary RGB on strong_mask
    med_rgb = np.median(out_u8[strong_mask, :3], axis=0)
    med_hex = "#{:02X}{:02X}{:02X}".format(int(med_rgb[0]), int(med_rgb[1]), int(med_rgb[2]))
    stats = {
        "src_hue_median": round(src_hue_median, 2),
        "hue_shift_deg": round(hue_shift, 2),
        "rotated_pixels": float(np.sum(green_mask)),
        "median_hex": med_hex,
    }
    return Image.fromarray(out_u8, mode="RGBA"), stats


def make_checkerboard(w: int, h: int, tile: int = 16) -> Image.Image:
    board = Image.new("RGBA", (w, h), (235, 238, 245, 255))
    draw = ImageDraw.Draw(board)
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(210, 216, 228, 255))
    return board


def build_qa_sheet(logo: Image.Image, icon: Image.Image, white_logo: Image.Image, out_path: Path) -> None:
    W, H = 1200, 760
    sheet = Image.new("RGBA", (W, H), (255, 255, 255, 255))

    panels = [
        ("Transparent", make_checkerboard(600, 380)),
        ("White #FFFFFF", Image.new("RGBA", (600, 380), (255, 255, 255, 255))),
        ("Tint #F3F6FF", Image.new("RGBA", (600, 380), (243, 246, 255, 255))),
        ("Footer Navy #0E1B3D", Image.new("RGBA", (600, 380), (14, 27, 61, 255))),
    ]

    for idx, (_, bg) in enumerate(panels):
        px = (idx % 2) * 600
        py = (idx // 2) * 380
        panel = bg.copy()
        if idx < 3:
            l_copy = logo.copy()
            l_copy.thumbnail((420, 140), Image.Resampling.LANCZOS)
            panel.alpha_composite(l_copy, (40, 60))

            i_copy = icon.copy()
            i_copy.thumbnail((140, 140), Image.Resampling.LANCZOS)
            panel.alpha_composite(i_copy, (40, 215))

            i_sm = icon.copy()
            i_sm.thumbnail((48, 48), Image.Resampling.LANCZOS)
            panel.alpha_composite(i_sm, (220, 260))
        else:
            wl = white_logo.copy()
            wl.thumbnail((440, 150), Image.Resampling.LANCZOS)
            panel.alpha_composite(wl, (60, 115))
        sheet.paste(panel, (px, py))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--qa-out", type=Path, default=None)
    args = parser.parse_args()

    web_dir = Path(__file__).resolve().parent.parent
    orig_dir = web_dir / "public" / "images" / "brand-original"

    # 1. Recolor wordmark logos at original sizes
    wordmark_targets = [
        (orig_dir / "logo.png", web_dir / "public" / "images" / "logo.png"),
        (orig_dir / "Prolink Logo.png", web_dir / "public" / "images" / "Prolink Logo.png"),
        (orig_dir / "logo-light.png", web_dir / "public" / "images" / "logo-light.png"),
    ]
    recolored_logo = None
    for src, dst in wordmark_targets:
        if not src.exists():
            continue
        img = Image.open(src)
        out, stats = recolor_green_to_cobalt(img)
        out.save(dst, format="PNG", optimize=True)
        print(f"Saved {dst.relative_to(web_dir)} ({out.size[0]}x{out.size[1]}): {stats}")
        if dst.name == "logo.png":
            recolored_logo = out

    # 2. Recolor circular icon mark and generate all icon / favicon sizes
    icon_src = orig_dir / "green-circular-logo.png"
    icon_img = Image.open(icon_src)
    recolored_icon, icon_stats = recolor_green_to_cobalt(icon_img)
    print(f"Recolored circular icon ({recolored_icon.size[0]}x{recolored_icon.size[1]}): {icon_stats}")

    # Full-size PNG icon copies
    for dst in [
        web_dir / "public" / "favicon.png",
        web_dir / "public" / "images" / "Prolink Fevicon.png",
        web_dir / "public" / "green-circular-logo.png",
        web_dir / "public" / "Green Circular P Logo-2.png",
    ]:
        recolored_icon.save(dst, format="PNG", optimize=True)

    # 512x512 app icon
    icon_512 = recolored_icon.resize((512, 512), Image.Resampling.LANCZOS)
    for dst in [web_dir / "public" / "icon.png", web_dir / "src" / "app" / "icon.png"]:
        icon_512.save(dst, format="PNG", optimize=True)

    # 180x180 Apple touch icon
    icon_180 = recolored_icon.resize((180, 180), Image.Resampling.LANCZOS)
    for dst in [web_dir / "public" / "apple-icon.png", web_dir / "src" / "app" / "apple-icon.png"]:
        icon_180.save(dst, format="PNG", optimize=True)

    # Multi-size favicon.ico
    for dst in [web_dir / "public" / "favicon.ico", web_dir / "src" / "app" / "favicon.ico"]:
        recolored_icon.save(
            dst,
            format="ICO",
            sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
        )

    print("Generated icon.png (512x512), apple-icon.png (180x180), and favicon.ico (16/32/48/64).")

    if args.qa_out and recolored_logo is not None:
        white_logo = Image.open(orig_dir / "logo-white.png")
        build_qa_sheet(recolored_logo, icon_512, white_logo, args.qa_out)
        print(f"Saved QA sheet to {args.qa_out}")


if __name__ == "__main__":
    main()
