#!/usr/bin/env python3
"""Slice 'Blue Gecko Pose Sticker Sheet.png' (3x5 grid) into 15 transparent PNGs.

Run inside a temporary virtualenv outside the project:
  python3 -m venv /tmp/prolink-mascot-venv
  /tmp/prolink-mascot-venv/bin/pip install pillow numpy
  /tmp/prolink-mascot-venv/bin/python web/scripts/slice-mascot.py
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

# Exact 3x5 layout matching GeckoMascot MascotPose order
GRID_POSES = [
    ["waving", "confident", "sitting", "thinking", "laptop"],
    ["celebrate", "search", "confused", "pointing", "checklist"],
    ["grateful", "sad", "sleeping", "running", "peeking"],
]


def find_split_indices(profile: np.ndarray, num_parts: int) -> list[int]:
    """Find cleanest white-gutter split coordinates dividing profile into num_parts."""
    length = len(profile)
    splits = [0]
    for i in range(1, num_parts):
        approx = int(round(length * i / num_parts))
        window = int(length * 0.06)
        lo = max(splits[-1] + 10, approx - window)
        hi = min(length - 10, approx + window)
        segment = profile[lo:hi]
        # Pick the minimum-ink index closest to approx
        min_val = segment.min()
        candidates = np.where(segment <= min_val + 0.002)[0] + lo
        best = int(candidates[np.argmin(np.abs(candidates - approx))])
        splits.append(best)
    splits.append(length)
    return splits


def remove_exterior_white_bg(cell_rgb: np.ndarray, extra_seeds: list[tuple[float, float]] | None = None) -> np.ndarray:
    """Flood-fill exterior white background and softly de-fringe anti-aliased edges."""
    h, w, _ = cell_rgb.shape
    rgb = cell_rgb.astype(np.float32)

    # Distance from pure white (255, 255, 255)
    # Keep threshold tight (13.0) so bright white cheek highlights stay 100% solid.
    white_dist = np.max(255.0 - rgb, axis=-1)
    is_near_white = white_dist < 13.0

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def try_seed(y: int, x: int) -> None:
        if 0 <= y < h and 0 <= x < w and is_near_white[y, x] and not visited[y, x]:
            visited[y, x] = True
            q.append((y, x))

    # Seed from all 4 borders of the cell
    for x in range(w):
        try_seed(0, x)
        try_seed(h - 1, x)
    for y in range(h):
        try_seed(y, 0)
        try_seed(y, w - 1)

    # Optional normalized (y_frac, x_frac) seeds for enclosed arm-on-hip holes
    if extra_seeds:
        for yf, xf in extra_seeds:
            cy, cx = int(round(yf * h)), int(round(xf * w))
            for dy in range(-6, 7):
                for dx in range(-6, 7):
                    try_seed(cy + dy, cx + dx)

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_near_white[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0.0, 255.0).astype(np.float32)

    # Softly feather 1px fringe bordering the transparent background to eliminate white halo
    bg_dilated_1 = visited.copy()
    bg_dilated_1[1:, :] |= visited[:-1, :]
    bg_dilated_1[:-1, :] |= visited[1:, :]
    bg_dilated_1[:, 1:] |= visited[:, :-1]
    bg_dilated_1[:, :-1] |= visited[:, 1:]

    fringe = bg_dilated_1 & ~visited
    fringe_a = np.clip((white_dist - 10.0) / 42.0, 0.0, 1.0)
    soft_fringe = fringe & (white_dist < 52.0)
    alpha[soft_fringe] = fringe_a[soft_fringe] * 255.0

    # Color decontamination (un-premultiply against white background on semi-transparent fringe)
    out_rgb = rgb.copy()
    semi = soft_fringe & (alpha > 8.0) & (alpha < 250.0)
    a_norm = np.maximum(alpha[semi] / 255.0, 0.08)[..., None]
    out_rgb[semi] = np.clip((rgb[semi] - 255.0 * (1.0 - a_norm)) / a_norm, 0.0, 255.0)

    rgba = np.concatenate([out_rgb, alpha[..., None]], axis=-1)
    return np.clip(np.round(rgba), 0, 255).astype(np.uint8)


def trim_rgba(rgba: np.ndarray, pad: int = 4) -> Image.Image:
    mask = rgba[..., 3] > 12
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return Image.fromarray(rgba, mode="RGBA")
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    return Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")


def build_qa_sheet(images: dict[str, Image.Image], out_path: Path) -> None:
    cell_w, cell_h = 260, 280
    W, H = cell_w * 5, cell_h * 3
    board = Image.new("RGBA", (W, H), (232, 238, 255, 255))
    draw = ImageDraw.Draw(board)
    tile = 20
    for y in range(0, H, tile):
        for x in range(0, W, tile):
            if ((x // tile) + (y // tile)) % 2 == 0:
                draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(214, 224, 248, 255))

    for r, row in enumerate(GRID_POSES):
        for c, pose in enumerate(row):
            im = images[pose].copy()
            im.thumbnail((cell_w - 28, cell_h - 40), Image.Resampling.LANCZOS)
            px = c * cell_w + (cell_w - im.width) // 2
            py = r * cell_h + (cell_h - 22 - im.height) // 2 + 6
            board.alpha_composite(im, (px, py))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    board.convert("RGB").save(out_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--qa-out", type=Path, default=None)
    args = parser.parse_args()

    web_dir = Path(__file__).resolve().parent.parent
    sheet_path = web_dir / "public" / "Blue Gecko Pose Sticker Sheet.png"
    out_dir = web_dir / "public" / "mascot"

    sheet = Image.open(sheet_path).convert("RGB")
    arr = np.asarray(sheet)

    # Ink density profile (fraction of non-white pixels per row)
    ink = (np.max(255 - arr, axis=-1) > 22).astype(np.float32)
    row_splits = find_split_indices(ink.mean(axis=1), 3)
    print("Row splits:", row_splits)

    # Tiny enclosed white background loops inside arm-on-hip poses
    extra_hole_seeds: dict[str, list[tuple[float, float]]] = {
        "search": [(0.62, 0.72)],
        "pointing": [(0.62, 0.30)],
    }

    results: dict[str, Image.Image] = {}
    for r, row_poses in enumerate(GRID_POSES):
        y0, y1 = row_splits[r], row_splits[r + 1]
        row_ink = ink[y0:y1, :].mean(axis=0)
        col_splits = find_split_indices(row_ink, 5)
        print(f"Row {r} col splits:", col_splits)
        for c, pose in enumerate(row_poses):
            x0, x1 = col_splits[c], col_splits[c + 1]
            cell = arr[y0:y1, x0:x1]
            rgba = remove_exterior_white_bg(cell, extra_hole_seeds.get(pose))
            trimmed = trim_rgba(rgba, pad=4)
            dst = out_dir / f"{pose}.png"
            trimmed.save(dst, format="PNG", optimize=True)
            results[pose] = trimmed
            print(f"  Saved {pose}.png ({trimmed.width}x{trimmed.height})")

    if args.qa_out:
        build_qa_sheet(results, args.qa_out)
        print(f"Saved mascot QA sheet to {args.qa_out}")


if __name__ == "__main__":
    main()
