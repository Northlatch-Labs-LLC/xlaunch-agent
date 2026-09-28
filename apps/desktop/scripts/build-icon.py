#!/usr/bin/env python3
"""Generate the macOS app icon from the brand mark in apps/web/public/favicon.svg.

The favicon is a full-bleed 64-unit design (ink rounded square, green pixel-X
grid). macOS icons need a transparent margin around the squircle on a 1024
canvas, so the design is redrawn into the macOS icon grid rather than pasted.
Run from the repo (needs Pillow, present on the build machine):

    python3 apps/desktop/scripts/build-icon.py

Writes apps/desktop/assets/icon.iconset/ and apps/desktop/assets/icon.icns
(iconutil must be on PATH; it is on every macOS install).
"""

import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

DESKTOP = Path(__file__).resolve().parent.parent
ASSETS = DESKTOP / "assets"

# favicon.svg colors.
INK = (10, 15, 12, 255)        # #0a0f0c field
GREEN = (69, 197, 128, 255)    # #45c580 pixel-X

# favicon.svg geometry, in its 64-unit viewBox: field rx=14; the pixel-X is a
# 9x9 grid of 4.53-unit cells starting at 8.69 with pitch 5.2625 (derived from
# the SVG rect coordinates). The 30 filled cells, as (column, row) indices —
# two offset diagonal strokes per arm, the center cell (4,4) empty.
GRID_ORIGIN = 8.69
GRID_PITCH = 5.2625
CELL = 4.53
MARK_CELLS = [
    (0, 0), (8, 0), (0, 8), (8, 8),
    (0, 1), (1, 1), (7, 1), (8, 1),
    (1, 2), (2, 2), (6, 2), (7, 2),
    (2, 3), (3, 3), (5, 3), (6, 3),
    (3, 4), (5, 4),
    (2, 5), (3, 5), (5, 5), (6, 5),
    (1, 6), (2, 6), (6, 6), (7, 6),
    (0, 7), (1, 7), (7, 7), (8, 7),
    (0, 8), (8, 8),
]

# macOS icon grid: the squircle sits inside an 824px box on the 1024 canvas,
# leaving the system-recommended transparent margin on every side.
CANVAS = 1024
FIELD = 824

ICONSET_ENTRIES = [
    ("icon_16x16.png", 16), ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32), ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128), ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256), ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512), ("icon_512x512@2x.png", 1024),
]


def draw_master(scale: int) -> Image.Image:
    """Draw the design supersampled scale×, transparent macOS margin included."""
    size = CANVAS * scale
    field = FIELD * scale
    margin = (size - field) // 2
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    radius = round(14.0 / 64.0 * field)
    draw.rounded_rectangle(
        (margin, margin, margin + field, margin + field),
        radius=radius,
        fill=INK,
    )

    unit = field / 64.0
    for gx, gy in MARK_CELLS:
        x = margin + (GRID_ORIGIN + gx * GRID_PITCH) * unit
        y = margin + (GRID_ORIGIN + gy * GRID_PITCH) * unit
        draw.rectangle((x, y, x + CELL * unit, y + CELL * unit), fill=GREEN)

    # Soft contact shadow under the field, the way macOS icon assets carry it.
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sdraw.rounded_rectangle(
        (margin, margin + 6 * scale, margin + field, margin + field + 6 * scale),
        radius=radius,
        fill=(0, 0, 0, 70),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(10 * scale))
    return Image.alpha_composite(shadow, image)


def main() -> None:
    iconset = ASSETS / "icon.iconset"
    iconset.mkdir(parents=True, exist_ok=True)
    master = draw_master(scale=4)  # 4096px supersample
    for name, px in ICONSET_ENTRIES:
        master.resize((px, px), Image.LANCZOS).save(iconset / name)
    subprocess.run(
        ["iconutil", "-c", "icns", str(iconset), "-o", str(ASSETS / "icon.icns")],
        check=True,
    )
    print(f"icon.icns written to {ASSETS / 'icon.icns'}")


if __name__ == "__main__":
    main()
