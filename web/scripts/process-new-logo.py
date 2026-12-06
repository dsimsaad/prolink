#!/usr/bin/env python3
"""Process 'web/public/new web logo.png' (native RGBA) into trimmed logos, dark-footer logo, and gecko-circle favicons.

Run in a temporary virtualenv outside project dependencies:
  python3 -m venv /tmp/prolink-logo-venv
  /tmp/prolink-logo-venv/bin/pip install pillow numpy
  /tmp/prolink-logo-venv/bin/python web/scripts/process-new-logo.py
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw


def trim_rgba(rgba: np.ndarray, pad: int = 6) -> np.ndarray:
    mask = rgba[..., 3] > 8
    ys, xs = np.where(mask)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def make_dark_bg_logo(trimmed_rgba: np.ndarray) -> np.ndarray:
    """Create footer variant: keep full-color gecko circle + bursts + coral i-dot, make 'ProLink' white."""
    out = trimmed_rgba.copy()
    h, w, _ = out.shape
    rgb = out[..., :3].astype(np.float32)
    alpha = out[..., 3]

    # Find horizontal gap separating the left gecko+bursts from the 'ProLink' wordmark
    col_has_ink = (alpha > 12).any(axis=0)
    search_start = int(w * 0.30)
    search_end = int(w * 0.45)
    empty_cols = np.where(~col_has_ink[search_start:search_end])[0] + search_start
    text_x0 = int(empty_cols[-1]) + 1 if len(empty_cols) > 0 else int(w * 0.37)

    sub_rgb = rgb[:, text_x0:, :]
    sub_a = alpha[:, text_x0:]

    # Coral i-dot has strong red > blue; keep it coral!
    is_coral = (sub_rgb[..., 0] - sub_rgb[..., 2]) > 35.0
    is_letter = (sub_a > 0) & ~is_coral

    sub_out = out[:, text_x0:, :].copy()
    sub_out[is_letter, 0] = 255
    sub_out[is_letter, 1] = 255
    sub_out[is_letter, 2] = 255
    out[:, text_x0:, :] = sub_out
    return out


def extract_gecko_circle(trimmed_rgba: np.ndarray) -> Image.Image:
    """Extract only the circular gecko emblem (largest component on the left, dropping the 3 detached bursts)."""
    h, w, _ = trimmed_rgba.shape
    col_has_ink = (trimmed_rgba[..., 3] > 12).any(axis=0)
    search_start = int(w * 0.30)
    search_end = int(w * 0.45)
    empty_cols = np.where(~col_has_ink[search_start:search_end])[0] + search_start
    left_w = int(empty_cols[0]) if len(empty_cols) > 0 else int(w * 0.37)

    mask = trimmed_rgba[:, :left_w, 3] > 20
    labels = np.zeros((h, left_w), dtype=np.int32)
    cur_label = 0
    best_label = 0
    best_size = 0

    for y in range(h):
        for x in range(left_w):
            if mask[y, x] and labels[y, x] == 0:
                cur_label += 1
                q: deque[tuple[int, int]] = deque([(y, x)])
                labels[y, x] = cur_label
                size = 0
                while q:
                    cy, cx = q.popleft()
                    size += 1
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < left_w and mask[ny, nx] and labels[ny, nx] == 0:
                            labels[ny, nx] = cur_label
                            q.append((ny, nx))
                if size > best_size:
                    best_size = size
                    best_label = cur_label

    # Dilate best_label by 2px so anti-aliased edge pixels stay completely smooth
    keep = labels == best_label
    for _ in range(2):
        d = keep.copy()
        d[1:, :] |= keep[:-1, :]
        d[:-1, :] |= keep[1:, :]
        d[:, 1:] |= keep[:, :-1]
        d[:, :-1] |= keep[:, 1:]
        keep = d

    circle_rgba = trimmed_rgba[:, :left_w, :].copy()
    circle_rgba[~keep, 3] = 0

    ys, xs = np.where(circle_rgba[..., 3] > 8)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    cropped = Image.fromarray(circle_rgba[y0:y1, x0:x1], mode="RGBA")

    side = int(round(max(cropped.width, cropped.height) * 1.04))
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    px = (side - cropped.width) // 2
    py = (side - cropped.height) // 2
    square.alpha_composite(cropped, (px, py))
    return square


def make_checker(w: int, h: int, tile: int = 16) -> Image.Image:
    board = Image.new("RGBA", (w, h), (235, 238, 245, 255))
    draw = ImageDraw.Draw(board)
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(212, 218, 232, 255))
    return board


def build_qa_sheet(logo: Image.Image, white_logo: Image.Image, icon: Image.Image, out_path: Path) -> None:
    sheet = Image.new("RGBA", (1200, 760), (255, 255, 255, 255))
    panels = [
        make_checker(600, 380),
        Image.new("RGBA", (600, 380), (255, 255, 255, 255)),
        Image.new("RGBA", (600, 380), (243, 246, 255, 255)),
        Image.new("RGBA", (600, 380), (14, 27, 61, 255)),
    ]
    for idx, bg in enumerate(panels):
        px, py = (idx % 2) * 600, (idx // 2) * 380
        panel = bg.copy()
        if idx < 3:
            l = logo.copy()
            l.thumbnail((480, 150), Image.Resampling.LANCZOS)
            panel.alpha_composite(l, (40, 36))

            i1 = icon.copy()
            i1.thumbnail((148, 148), Image.Resampling.LANCZOS)
            panel.alpha_composite(i1, (40, 206))

            i2 = icon.copy()
            i2.thumbnail((48, 48), Image.Resampling.LANCZOS)
            panel.alpha_composite(i2, (220, 256))

            i3 = icon.copy()
            i3.thumbnail((32, 32), Image.Resampling.LANCZOS)
            panel.alpha_composite(i3, (295, 264))
        else:
            wl = white_logo.copy()
            wl.thumbnail((480, 150), Image.Resampling.LANCZOS)
            panel.alpha_composite(wl, (40, 110))
        sheet.paste(panel, (px, py))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--qa-out", type=Path, default=None)
    args = parser.parse_args()

    web_dir = Path(__file__).resolve().parent.parent
    src_path = web_dir / "public" / "new web logo.png"
    src_rgba = np.asarray(Image.open(src_path).convert("RGBA"))

    trimmed_rgba = trim_rgba(src_rgba, pad=6)
    logo_img = Image.fromarray(trimmed_rgba, mode="RGBA")
    print(f"Processed transparent logo: {logo_img.width}x{logo_img.height}")

    for dst in [
        web_dir / "public" / "images" / "logo.png",
        web_dir / "public" / "images" / "Prolink Logo.png",
        web_dir / "public" / "images" / "logo-light.png",
    ]:
        logo_img.save(dst, format="PNG", optimize=True)

    white_rgba = make_dark_bg_logo(trimmed_rgba)
    white_img = Image.fromarray(white_rgba, mode="RGBA")
    white_img.save(web_dir / "public" / "images" / "logo-white.png", format="PNG", optimize=True)
    print(f"Saved footer logo-white.png: {white_img.width}x{white_img.height}")

    icon_sq = extract_gecko_circle(trimmed_rgba)
    print(f"Extracted gecko-circle icon: {icon_sq.width}x{icon_sq.height}")

    icon_512 = icon_sq.resize((512, 512), Image.Resampling.LANCZOS)
    icon_180 = icon_sq.resize((180, 180), Image.Resampling.LANCZOS)

    for dst in [
        web_dir / "public" / "icon.png",
        web_dir / "src" / "app" / "icon.png",
        web_dir / "public" / "favicon.png",
        web_dir / "public" / "images" / "Prolink Fevicon.png",
        web_dir / "public" / "green-circular-logo.png",
        web_dir / "public" / "Green Circular P Logo-2.png",
    ]:
        icon_512.save(dst, format="PNG", optimize=True)

    for dst in [
        web_dir / "public" / "apple-icon.png",
        web_dir / "src" / "app" / "apple-icon.png",
    ]:
        icon_180.save(dst, format="PNG", optimize=True)

    for dst in [
        web_dir / "public" / "favicon.ico",
        web_dir / "src" / "app" / "favicon.ico",
    ]:
        icon_sq.save(dst, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

    print("Saved icon.png (512x512), apple-icon.png (180x180), favicon.ico (16/32/48/64), and favicon.png.")

    if args.qa_out:
        build_qa_sheet(logo_img, white_img, icon_512, args.qa_out)
        print(f"Saved QA sheet to {args.qa_out}")


if __name__ == "__main__":
    main()
